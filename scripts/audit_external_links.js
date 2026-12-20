#!/usr/bin/env node
'use strict';
/**
 * scripts/audit_external_links.js（Ondine #3756）
 *
 * 公開ページから外部サイトへのリンクを実際に開き、「ページが無い」ものを見つけて台帳
 * （data/external_links_dead.json）に書き、結果を data/external_links_report.json に残し、記事・特集の HTML からリンクを外す。
 * サイト内のリンクは audit_internal_links.js、別の店を指していないかは audit_store_link_identity.js が見る。
 * 2026-12-20 まで、外部サイトの記事が消えて 404 になっても数える検査が無く、32種類が切れたまま公開されていた。
 *
 * 1回で全部は開かない。URL を7つの組に分け、1日1組（--slice auto）。1週間で全部を1周する。
 * 1回目に見つけた物は candidates（画面はそのまま）。20時間以上空けた次の回も無ければ dead にする。
 * 相手のサイトの不調で全部が 404 に見えた時に予約ボタンを一斉に消さないよう、1つのサイトで
 * 切れが --mass-limit 件（既定 60）かつ開いた数の3割を超えたら、そのサイトの分は台帳に書かず警告にする。
 *
 * 使い方:
 *   node scripts/audit_external_links.js --count                # 開かずに、種類ごとの件数だけ
 *   node scripts/audit_external_links.js --summary [--list]     # 開かずに、これまでの記録の合計（切れ・断られた数など）
 *   node scripts/audit_external_links.js --slice auto --write   # 今日の組と候補を開き、台帳と結果を書く（毎日の自動実行）
 *   node scripts/audit_external_links.js --slice all            # 全部開く（書かない）
 *   node scripts/audit_external_links.js --host tabelog.com     # 1つのサイトだけ
 *   node scripts/audit_external_links.js --exclude-host tabelog.com
 *   node scripts/audit_external_links.js --import a.jsonl,b.jsonl --write   # 別に測った結果（1行1件の JSON）を取り込む
 *   node scripts/audit_external_links.js --retry --write        # 断られた・つながらなかった物だけを開き直す（Mac の定期実行。GitHub からだけ開けないサイトがある）
 *   node scripts/audit_external_links.js --sweep [--dry-run]    # 台帳に載ったリンクを記事・特集・旧店舗ページの HTML から外す（外部へは問い合わせない）
 *   node scripts/audit_external_links.js --health               # 検査が止まっていないか・外せずに残っていないか（あれば exit 1・外部へは問い合わせない）
 *   node scripts/audit_external_links.js --check                # 台帳に載ったリンクが公開ページに残っていれば exit 1（外部へは問い合わせない）
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { listPublishedPages, DEFAULT_ROOT } = require('./lib/published_pages');
const L = require('./lib/external_links');
const D = require('./lib/dead_links');
const { sweepHtml } = require('./lib/dead_link_sweep');

const SLICES = 7;
const CONFIRM_AFTER_MS = 20 * 3600 * 1000;
const MASS_RATIO = 0.3;
const STALE_DAYS = 14;
const LEFT_DAYS = 3;
const REPORT_PATH = path.join(DEFAULT_ROOT, 'data', 'external_links_report.json');
const ORPHANS_PATH = path.join(DEFAULT_ROOT, 'data', 'store_page_orphans.json');

function sliceOf(url, n = SLICES) {
  return parseInt(crypto.createHash('md5').update(D.linkKey(url)).digest('hex').slice(0, 8), 16) % n;
}

/** 日付（日本時間）→ 今日の組 */
function sliceToday(now = new Date(), n = SLICES) {
  return Math.floor((now.getTime() + 9 * 3600 * 1000) / 86400000) % n;
}

/**
 * 開いた結果を台帳に反映する（外部へは問い合わせない・入力を変えない）。
 * @returns {{ ledger, newlyDead: string[], revived: string[], massHosts: {host,broken,checked}[] }}
 */
function applyResults(ledger, results, { massLimit = 60, confirmAfterMs = CONFIRM_AFTER_MS } = {}) {
  const next = { ...ledger, dead: { ...ledger.dead }, candidates: { ...ledger.candidates } };
  const perHost = new Map();
  for (const r of results) {
    if (!['ok', 'broken', 'suspect'].includes(r.verdict)) continue;
    const h = L.hostOf(r.url);
    const s = perHost.get(h) || { host: h, checked: 0, broken: 0 };
    s.checked++;
    if (r.verdict === 'broken' && !ledger.dead[r.url]) s.broken++;
    perHost.set(h, s);
  }
  const massHosts = [...perHost.values()].filter((s) => s.broken >= massLimit && s.broken / s.checked > MASS_RATIO);
  const mass = new Set(massHosts.map((s) => s.host));
  const newlyDead = [];
  const revived = [];
  for (const r of results) {
    if (!r.checkedAt || mass.has(L.hostOf(r.url))) continue;
    if (r.verdict === 'broken') {
      const day = r.checkedAt;
      if (next.dead[r.url]) { next.dead[r.url] = { ...next.dead[r.url], lastChecked: day }; continue; }
      const c = next.candidates[r.url];
      if (c && Date.parse(day) - Date.parse(c.firstSeen) >= confirmAfterMs) {
        next.dead[r.url] = { reason: r.reason, firstSeen: c.firstSeen, confirmedAt: day, lastChecked: day };
        delete next.candidates[r.url];
        newlyDead.push(r.url);
      } else if (!c) {
        next.candidates[r.url] = { reason: r.reason, firstSeen: day };
      }
    } else if (r.verdict === 'ok') {
      if (next.dead[r.url]) { delete next.dead[r.url]; revived.push(r.url); }
      delete next.candidates[r.url];
    }
    // refused・error・suspect は、切れているとも直ったとも言えないので台帳を変えない
  }
  return { ledger: next, newlyDead, revived, massHosts };
}

function countBy(list, f) {
  const o = {};
  for (const x of list) { const k = f(x); o[k] = (o[k] || 0) + 1; }
  return o;
}

/** 公開ページに残っている、台帳に載ったリンク */
function remaining(links) {
  return links.filter((l) => D.isDeadUrl(l.url)).map((l) => ({ url: l.url, pages: l.pages }));
}

/** 掲載データから外れて、日次の生成で作り直されない旧店舗ページ（noindex で公開は続く）の名前 */
function orphanSlugs(file = ORPHANS_PATH) {
  return new Set(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).orphanSlugs || [] : []);
}

/** HTML から直接リンクを外すページか。掲載中の店のページ・トップは次の生成で消える（後で開けたらボタンが戻る）ので触らない */
function sweepTarget(page, orphans) {
  if (page.section === 'journal' || page.section === 'features') return true;
  return page.section === 'stores' && orphans.has(path.basename(page.rel, '.html'));
}

function sweep(pages, { dryRun }) {
  const changed = [];
  const orphans = orphanSlugs();
  for (const p of pages) {
    if (!sweepTarget(p, orphans)) continue;
    const html = fs.readFileSync(p.abs, 'utf8');
    const r = sweepHtml(html, (u) => D.isDeadUrl(u));
    if (!r.changes.length) continue;
    if (!dryRun) fs.writeFileSync(p.abs, r.html);
    for (const c of r.changes) changed.push({ page: p.rel, ...c });
  }
  return changed;
}

function argValue(args, name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
}

function readJsonl(files) {
  return files.split(',').flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
}

async function main() {
  const args = process.argv.slice(2);
  const has = (n) => args.includes(n);
  const pages = listPublishedPages();

  if (has('--sweep')) {
    const changed = sweep(pages, { dryRun: has('--dry-run') });
    changed.forEach((c) => console.log(`  - [${c.where}] ${c.page} 「${c.label}」 ${c.url}`));
    console.log(`切れたリンクを外した${has('--dry-run') ? '（試し・書いていない）' : ''}: ${changed.length}本・${new Set(changed.map((c) => c.page)).size}ページ`);
    return;
  }

  const { total, links } = L.collect(pages);
  const kinds = countBy(links, (l) => l.kind);
  const left = remaining(links);

  if (has('--check')) {
    left.forEach((x) => console.log(`  - ${x.url}（${x.pages.length}ページ: ${x.pages.slice(0, 3).join(', ')}）`));
    console.log(left.length ? `❌ 切れていると確かめたリンクが公開ページに ${left.length}種類残っている（node scripts/audit_external_links.js --sweep／掲載中の店のページは次の生成で消える）`
      : '✅ 切れていると確かめた外部リンクは、公開ページに残っていない');
    process.exit(left.length ? 1 : 0);
  }

  console.log(`外部リンク ${total}本・${links.length}種類（開いて確かめる ${(kinds.fetch || 0) + (kinds['x-post'] || 0)}／検索結果へのリンク ${kinds.search || 0}／機械で確かめられない ${kinds.manual || 0}）`);
  if (has('--count')) return;
  if (has('--health')) {
    const report = fs.existsSync(REPORT_PATH) ? JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8')) : {};
    const problems = healthProblems(report, summarize(report, links), left, D.loadLedger());
    problems.forEach((p) => console.log('  - ' + p));
    console.log(problems.length ? `❌ 知らせること ${problems.length}件` : '✅ 外部リンクの検査は動いていて、切れは残っていない');
    if (argValue(args, '--json')) fs.writeFileSync(argValue(args, '--json'), JSON.stringify({ ok: !problems.length, problems }));
    process.exit(problems.length ? 1 : 0);
  }
  if (has('--summary')) {
    const report = fs.existsSync(REPORT_PATH) ? JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8')) : {};
    const s = printSummary(report, links);
    if (has('--list')) s.notOk.forEach((x) => console.log(`  - ${x.verdict} ${x.reason} ${x.url}`));
    if (has('--json')) fs.writeFileSync(argValue(args, '--json'), JSON.stringify(s));
    return;
  }

  const ledger = D.loadLedger();
  let results;
  let plannedSlices = null; // null = 全部の組
  if (argValue(args, '--import')) {
    const known = new Set(links.map((l) => l.url));
    results = readJsonl(argValue(args, '--import')).filter((r) => known.has(r.url) || ledger.dead[r.url]);
  } else if (has('--retry')) {
    plannedSlices = new Set(); // 一部だけを開くので、組の記録は書き換えない（開けた物は opened に控える）
    const list = retryTargets(fs.existsSync(REPORT_PATH) ? JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8')) : {}, links);
    console.log(`開き直す: ${list.length}種類`);
    results = [...(await L.checkAll(list, { hostDelayMs: Number(argValue(args, '--delay') || 3000) })).values()];
  } else {
    const slice = argValue(args, '--slice') || 'auto';
    const only = argValue(args, '--host');
    const exclude = (argValue(args, '--exclude-host') || '').split(',').filter(Boolean);
    const n = slice === 'auto' ? sliceToday() : Number(slice);
    if (slice !== 'all' && !(n >= 0 && n < SLICES)) { console.error('--slice は auto / all / 0〜' + (SLICES - 1)); process.exit(2); }
    if (slice !== 'all') plannedSlices = new Set([n]);
    const onHost = (u, h) => L.hostOf(u) === h || L.hostOf(u).endsWith('.' + h);
    const urls = new Set(links
      .filter((l) => l.kind === 'fetch' || l.kind === 'x-post')
      .filter((l) => slice === 'all' || sliceOf(l.url) === n)
      .map((l) => l.url));
    for (const u of Object.keys(ledger.candidates)) urls.add(u); // 候補は毎回確かめ直す
    for (const u of Object.keys(ledger.dead)) if (slice === 'all' || sliceOf(u) === n) urls.add(u); // 復活していないか
    const list = [...urls].filter((u) => (!only || onHost(u, only)) && !exclude.some((h) => onHost(u, h)));
    console.log(`今回開く: ${list.length}種類`);
    results = [...(await L.checkAll(list, { hostDelayMs: Number(argValue(args, '--delay') || 1200) })).values()];
  }

  const r = applyResults(ledger, results, {
    massLimit: Number(argValue(args, '--mass-limit') || 60),
    confirmAfterMs: argValue(args, '--confirm-hours') ? Number(argValue(args, '--confirm-hours')) * 3600 * 1000 : CONFIRM_AFTER_MS,
  });
  const verdicts = countBy(results, (x) => x.verdict);
  console.log('結果: ' + Object.entries(verdicts).map(([k, v]) => `${k} ${v}`).join('・'));
  for (const x of results) if (x.verdict === 'broken' || x.verdict === 'suspect') console.log(`  - ${x.verdict} ${x.reason} ${x.url}${x.title ? '（' + x.title + '）' : ''}`);
  console.log(`新しく切れと確定 ${r.newlyDead.length}・復活 ${r.revived.length}・候補 ${Object.keys(r.ledger.candidates).length}・台帳 ${Object.keys(r.ledger.dead).length}`);
  r.massHosts.forEach((h) => console.log(`⚠ ${h.host}: ${h.checked}件中 ${h.broken}件が一度に切れに見えた。相手のサイトの不調の疑いがあるので台帳に書かない`));

  if (has('--write')) {
    D.saveLedger(r.ledger);
    const prev = fs.existsSync(REPORT_PATH) ? JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8')) : {};
    const report = {
      _comment: '外部リンクを実際に開いた結果。scripts/audit_external_links.js が書く（手で書かない）。合計は --summary で出す',
      links: total,
      unique: links.length,
      kinds,
      // CI（食べログ以外）と Mac（食べログ）が別々に書くので、今回開かなかった種類の警告は残す
      massHosts: [...(prev.massHosts || []).filter((h) => has('--retry') || !results.some((x) => groupOf(x.url) === groupOf('https://' + h.host + '/'))), ...r.massHosts],
      slices: recordSlices(prev.slices || {}, results, plannedSlices),
    };
    report.opened = recordOpened(prev.opened, retryTargets(report, links), results);
    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 1) + '\n');
    printSummary(report, links);
  }
}

function groupOf(url) {
  const h = L.hostOf(url);
  if (h === 'tabelog.com' || h.endsWith('.tabelog.com')) return 'tabelog';
  if (h === 'hotpepper.jp' || h.endsWith('.hotpepper.jp')) return 'hotpepper';
  return 'other';
}

/** 結果を「サイトの種類:組」ごとに記録する。全部を開いた組だけを書き換える（候補だけを開き直した組は変えない） */
function recordSlices(prev, results, planned) {
  const by = new Map();
  for (const x of results) {
    const key = groupOf(x.url) + ':' + sliceOf(x.url);
    if (planned && !planned.has(sliceOf(x.url))) continue;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(x);
  }
  const next = { ...prev };
  for (const [key, list] of by) {
    if (!list.some((x) => x.verdict === 'ok')) continue; // 全部断られた・通信できなかった回は、前の記録を残す
    const at = list.map((x) => x.checkedAt).filter(Boolean).sort().pop();
    next[key] = {
      at,
      checked: list.length,
      ok: list.filter((x) => x.verdict === 'ok').length,
      notOk: list.filter((x) => x.verdict !== 'ok').map((x) => ({ url: x.url, verdict: x.verdict, reason: x.reason })).sort((a, b) => (a.url < b.url ? -1 : 1)),
    };
  }
  return Object.fromEntries(Object.keys(next).sort().map((k) => [k, next[k]]));
}

/** 断られた・つながらなかった物のうち、今の公開ページに載っている物（開き直す対象） */
function retryTargets(report, links) {
  const live = new Set(links.map((l) => l.url));
  return Object.values(report.slices || {}).flatMap((s) => s.notOk)
    .filter((x) => (x.verdict === 'refused' || x.verdict === 'error') && live.has(x.url)).map((x) => x.url);
}

const isFresh = (at, now) => !!at && now - Date.parse(at) <= STALE_DAYS * 86400000;

/**
 * 断られた・つながらなかった物が、開き直したら開けた時刻の控え。GitHub からは断られ Mac からは開けるサイトがあり、
 * 控えが無いと、同じページが「開けた」と「確かめられない」の間を行き来して数字が揺れる。14日たったら使わない。
 */
function recordOpened(prev, targets, results, now = new Date()) {
  const want = new Set(targets);
  const next = {};
  for (const [u, at] of Object.entries(prev || {})) if (want.has(u) && isFresh(at, now)) next[u] = at;
  for (const x of results) if (x.verdict === 'ok' && want.has(x.url)) next[x.url] = x.checkedAt;
  return Object.fromEntries(Object.keys(next).sort().map((k) => [k, next[k]]));
}

/** 記録を足し上げる。今の公開ページに載っているリンクだけを数える */
function summarize(report, links, isDead = (u) => D.isDeadUrl(u), now = new Date()) {
  const live = new Set(links.map((l) => l.url));
  const sum = { checkable: 0, ok: 0, broken: 0, suspect: 0, refused: 0, error: 0, unchecked: 0, oldestAt: {}, notOk: [] };
  const bad = new Map();
  for (const [key, s] of Object.entries(report.slices || {})) {
    const g = key.split(':')[0];
    if (!sum.oldestAt[g] || s.at < sum.oldestAt[g]) sum.oldestAt[g] = s.at;
    for (const x of s.notOk) bad.set(x.url, x);
  }
  for (const l of links) {
    if (l.kind !== 'fetch' && l.kind !== 'x-post') continue;
    sum.checkable++;
    const x = bad.get(l.url);
    if (isDead(l.url)) { sum.broken++; sum.notOk.push({ url: l.url, verdict: 'broken', reason: 'ledger' }); continue; }
    if (x && (x.verdict === 'refused' || x.verdict === 'error') && isFresh((report.opened || {})[l.url], now)) { sum.ok++; continue; }
    if (x) { sum[x.verdict]++; sum.notOk.push(x); continue; }
    if (!(report.slices || {})[groupOf(l.url) + ':' + sliceOf(l.url)]) { sum.unchecked++; continue; }
    sum.ok++;
  }
  sum.onPage = live.size;
  return sum;
}

/**
 * 人に知らせること。検査が止まっている（1周は7日。14日より古い組がある）・自動で外せずに残っている切れ・行き先が変わった疑いだけ。
 * 店のページ・トップは次の build.yml で消えるので、確定から3日たっても残っているときだけ知らせる。
 */
function healthProblems(report, sum, left, ledger, now = new Date()) {
  const problems = [];
  const names = { other: '記事の出典などの一般サイト', hotpepper: 'ホットペッパー', tabelog: '食べログ（Mac の定期実行の分）' };
  for (const g of Object.keys(names)) {
    const at = sum.oldestAt[g];
    if (!at) { problems.push(`${names[g]}を一度も確かめられていない`); continue; }
    const days = Math.floor((now - Date.parse(at)) / 86400000);
    if (days > STALE_DAYS) problems.push(`${names[g]}の検査が止まっている（一番古い組の確認が ${days}日前・${at.slice(0, 10)}）`);
  }
  const deadByKey = new Map(Object.entries(ledger.dead).map(([u, e]) => [D.linkKey(u), e]));
  for (const x of left) {
    const e = deadByKey.get(D.linkKey(x.url));
    const since = e && (e.confirmedAt || e.lastChecked);
    if (since && now - Date.parse(since) > LEFT_DAYS * 86400000) problems.push(`切れたリンクが ${LEFT_DAYS}日より長く残っている: ${x.url}（${x.pages.slice(0, 3).join('・')}）`);
  }
  // 行き先が変わった・乗っ取られた疑い。自動では外さない（正しい行き先を人か AI が調べて直す）
  const odd = (sum.notOk || []).filter((x) => x.verdict === 'suspect' || /CERT|ISSUER|SELF_SIGNED/.test(x.reason || ''));
  for (const x of odd.slice(0, 10)) problems.push(`行き先が変わったか、安全に開けない疑い（${x.reason}）: ${x.url}`);
  if (odd.length > 10) problems.push(`行き先が変わったか、安全に開けない疑いが、ほかに ${odd.length - 10}件`);
  for (const h of report.massHosts || []) problems.push(`${h.host} で ${h.checked}件中 ${h.broken}件が一度に切れに見えた。相手のサイトの不調か、URL の作りの変更の疑い（台帳には書いていない）`);
  return problems;
}

function printSummary(report, links) {
  const s = summarize(report, links);
  console.log(`合計: 開いて確かめる ${s.checkable}種類 = 開けた ${s.ok}・切れ ${s.broken}・要確認 ${s.suspect}・相手が機械を断った ${s.refused}・時間切れなど ${s.error}・まだ ${s.unchecked}`);
  for (const [g, at] of Object.entries(s.oldestAt)) console.log(`  一番古い確認 ${g}: ${at}`);
  return s;
}

module.exports = { sweepTarget, retryTargets, recordOpened, sliceOf, sliceToday, applyResults, recordSlices, summarize, healthProblems, groupOf, SLICES };

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
