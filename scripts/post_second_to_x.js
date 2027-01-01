#!/usr/bin/env node
'use strict';
/**
 * X の昼の投稿（1日の2本目・リンクなし）を送る（docs/decisions/0095-x-second-post.md）。
 * 実行は .github/workflows/x-second.yml。設定は data/x_post_policy.json の secondPost。
 *
 * 本人の承認（2026-12-21）は「リンクなしで1日1本足す（月約70円）」まで。この範囲をコードで守る:
 *   - リンク・ドメイン・画像つきは送らない（リンク付きは1本 $0.20 で13倍かかる）
 *   - 1日1本まで。届いたか分からない日も送り直さない
 *   - slot〜until（JST）の間だけ送る。遅れた日は出さない（18:00 の投稿と続けて出さない・翌日に2本出さない）
 *   - 保存した文面が無い・検査に落ちた日は出さない（定型の文面を作らない）
 *
 * 台帳の行は kind: 'second'、slug は x-second-<date>。記事の slug と同じにすると、18:00 の投稿が「投稿済み」で止まる。
 *
 * 使い方:
 *   node scripts/post_second_to_x.js [--date YYYY-MM-DD]      # 試運転（X に送らない・既定）
 *   node scripts/post_second_to_x.js --live [--wait] [--out row.json]
 *   node scripts/post_second_to_x.js --record row.json        # 台帳に1行足すだけ
 * 終了コード: 0 = 送った・送る必要が無い・試運転 / 1 = 送れなかった
 */
const fs = require('fs');
const path = require('path');
const X = require('./lib/x_post');
const { credentials, findEntry, todayJst } = require('./post_journal_to_x');
const { gitPull } = require('./x_post_wait');
const { holdToday } = require('./x_budget');

const TWEET_URL = 'https://api.x.com/2/tweets';
const DRAFT_DIR = 'data/x_second_drafts';
const MAX_WAIT_MS = 330 * 60000; // x-second.yml の timeout-minutes 350 から送る時間を引いた値
// X は「https://」が無くてもドメインをリンクにする（リンク付きの料金になる）ので、形だけで止める
const DOMAIN_RE = /[A-Za-z0-9-]+\s*[.．]\s*[A-Za-z]{2,}/;
const BAIT_RE = /(いいね|リポスト|リツイート|RT|フォロー)(して|を?お願い|よろしく)|コメントで教えて|プロフィール(から|の)|詳しくは/;

const ledgerSlug = (date) => `x-second-${date}`;
const draftFile = (date, root = X.ROOT) => path.join(root, DRAFT_DIR, `${date}.json`);
const compact = (s) => X.normalizeDigits(String(s || '').normalize('NFKC')).replace(/\s+/g, '');
const firstLine = (s) => compact(String(s || '').trim().split('\n')[0]);
/** 全角の字数（改行・空白は数えず、半角は0.5字）。write_x_draft.js の bodyLengthBand と同じ数え方 */
const zenkaku = (s) => [...String(s || '').replace(/\s/g, '')].reduce((a, c) => a + (/[\x20-\x7e\uff61-\uff9f]/.test(c) ? 0.5 : 1), 0);

function readDraft(date, root) {
  try { return JSON.parse(fs.readFileSync(draftFile(date, root), 'utf8')); } catch (_) { return null; }
}

function buildText(draft, policy) {
  const tags = (policy.baseHashtags || []).slice(0, 1);
  return [String(draft.body || '').trim(), ...(tags.length ? ['', tags.join(' ')] : [])].join('\n');
}

/** 書くとき（Mac）と送るとき（CI）の共通の検査。返り値は落ちた理由の配列（空なら通過） */
function checkSecond(draft, { entry, policy, articleText, root = X.ROOT, recentTexts = [], mainBody = '' }) {
  if (!draft || typeof draft !== 'object') return ['draft_missing'];
  const cfg = policy.secondPost || {};
  const f = [];
  if (!entry || draft.slug !== entry.slug) f.push('slug_mismatch');
  const body = typeof draft.body === 'string' ? draft.body.trim() : '';
  if (!body) return [...f, 'body_empty'];
  if (/https?:|www\./i.test(body) || DOMAIN_RE.test(body)) f.push('has_link');
  if (/[@＠]/.test(body)) f.push('has_mention');
  if (/[#＃]/.test(body)) f.push('has_hashtag');
  if (BAIT_RE.test(body)) f.push('asks_for_reaction');
  if (!/[？?]$/.test(body.split('\n')[0].trim())) f.push('first_line_not_question');
  const n = zenkaku(body);
  if (n < (cfg.minChars || 51) || n > (cfg.maxChars || 80)) f.push(`length:${n}`);
  if (mainBody && firstLine(mainBody) === firstLine(body)) f.push('same_first_line_as_main');
  const raw = Array.isArray(draft.evidence) ? draft.evidence : [];
  const ev = raw.filter((x) => typeof x === 'string' && x.trim());
  if (!ev.length || ev.length > 4 || ev.length !== raw.length) f.push(`evidence_count:${ev.length}`);
  const article = compact(articleText);
  ev.forEach((e, i) => {
    const len = [...e.trim()].length;
    if (len < 10 || len > 160) f.push(`evidence_length:${i}`);
    else if (!article.includes(compact(e))) f.push(`evidence_not_in_article:${i}`);
  });
  const missing = X.numbersMissingFromArticle(body, ev.join(' \n '));
  if (missing.length) f.push(`numbers_not_in_evidence:${missing.join(',')}`);
  // 「」の中の店名・品名は、記事にそのまま出てくるものだけ
  for (const m of body.matchAll(/「([^」]+)」/g)) if (!article.includes(compact(m[1]))) f.push(`quoted_not_in_article:${m[1]}`);
  f.push(...X.validatePost(buildText(draft, policy), { entry, policy, articleText, recentTexts, root, allowNoUrl: true }));
  return f;
}

const at = (date, hm) => Date.parse(`${date}T${String(hm).padStart(5, '0')}:00+09:00`);

/** 今日もう出した（か、届いたか分からない）2本目があるか */
function sentToday(log, date) {
  return (log.posts || []).some((p) => p.kind === 'second' && p.date === date && ['posted', 'duplicate', 'unknown'].includes(p.status));
}

async function run({ date: argDate, live = false, wait = false, root = X.ROOT, env = process.env, fetchImpl = fetch, now = () => new Date(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pull = gitPull } = {}) {
  const date = argDate || todayJst(now());
  let policy = X.loadPolicy(root);
  let cfg = policy.secondPost || {};
  const off = () => cfg.enabled !== true || policy.mode !== 'live' || (cfg.since && date < cfg.since);
  const done = (code, more = {}) => ({ ok: true, code, date, ...more });
  if (off()) return done('off');
  if (live && date !== todayJst(now())) return { ok: false, code: 'not_today', date };
  if (live && now().getTime() > at(date, cfg.until)) return done('window_passed');
  if (live && sentToday(X.readLog(root), date)) return done('already_sent');

  if (live && wait) {
    const ms = Math.min(at(date, cfg.slot) - now().getTime(), MAX_WAIT_MS);
    if (ms > 0) await sleep(ms);
    // 待っている間に止めた・記事を取り下げた・台帳が進んだ、を取り込む。取り込めなければ二重になりうるので送らない
    const p = pull(root);
    if (!p.ok) return { ok: false, code: 'pull_failed', date };
    policy = X.loadPolicy(root);
    cfg = policy.secondPost || {};
    if (off()) return done('off');
    if (sentToday(X.readLog(root), date)) return done('already_sent');
  }
  if (live) {
    const t = now().getTime();
    if (t < at(date, cfg.slot)) return done('before_slot');
    if (t > at(date, cfg.until)) return done('window_passed');
    // 月末まで利用枠が足りない見込みの日は休み、18:00 の投稿に残す（docs/decisions/0098）
    if (holdToday(root, date)) {
      return done('budget_hold', { row: { date, slug: ledgerSlug(date), kind: 'second', status: 'held', text: '', reason: 'budget_hold', attempted_at: now().toISOString() } });
    }
  }

  const entry = findEntry(date, root);
  if (!entry) return done('no_journal');
  if (entry.status === 'withdrawn') return done('withdrawn');
  const html = path.join(root, 'journal', `${entry.slug}.html`);
  if (!fs.existsSync(html)) return { ok: false, code: 'article_html_missing', date };
  const draft = readDraft(date, root);
  if (!draft) return done('draft_missing');
  const main = X.loadDraft(date, root).draft;
  const log = X.readLog(root);
  const failures = checkSecond(draft, {
    entry, policy, root, articleText: X.htmlToText(fs.readFileSync(html, 'utf8')),
    recentTexts: X.recentTexts(log, date, policy.duplicateWindowDays || 30), mainBody: main && main.body,
  });
  if (failures.length) return { ok: false, code: 'blocked', reason: failures.join(' / '), date };
  const text = buildText(draft, policy);
  if (!live) return done('dry_run', { text, weighted: X.weightedLength(text) });
  const cred = credentials(env);
  if (!cred) return { ok: false, code: 'no_credentials', date };

  const base = { date, slug: ledgerSlug(date), kind: 'second', article_slug: entry.slug, text, text_mode: 'second', attempted_at: now().toISOString(), media: 'none' };
  let status = 0;
  let body = null;
  try {
    const res = await fetchImpl(TWEET_URL, {
      method: 'POST',
      headers: { authorization: X.oauthHeader({ method: 'POST', url: TWEET_URL, ...cred }), 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(60000),
    });
    status = res.status;
    const raw = await res.text();
    try { body = JSON.parse(raw); } catch (_) { body = raw; }
  } catch (_) { /* 届いたか分からない。下で unknown にして、今日は送り直さない */ }
  const id = body && body.data && body.data.id;
  if ((status === 200 || status === 201) && id) {
    const url = `https://x.com/i/web/status/${id}`;
    return done('posted', { tweet_url: url, row: { ...base, status: 'posted', tweet_id: String(id), tweet_url: url, posted_at: now().toISOString() } });
  }
  const reason = (status ? `http_${status}: ${typeof body === 'string' ? body : JSON.stringify(body)}` : 'network').slice(0, 300);
  if (status >= 400 && status < 500) {
    const errorClass = X.classifyError(status, body);
    if (errorClass === 'duplicate') return done('duplicate', { row: { ...base, status: 'duplicate', error_class: errorClass, reason } });
    return { ok: false, code: 'failed', reason, date, row: { ...base, status: 'failed', error_class: errorClass, reason } };
  }
  return { ok: false, code: 'unknown', reason, date, row: { ...base, status: 'unknown', reason } };
}

/** 台帳に足す。毎日の投稿は末尾に足すので、衝突しないよう最後の行の1つ前に入れる。同じ日の失敗・休みの行は置き換える */
function insertRow(log, row) {
  const posts = (log.posts || []).filter((p) => !(p.kind === 'second' && p.date === row.date && ['failed', 'held'].includes(p.status)));
  if (sentToday({ posts }, row.date)) return { ...log, posts };
  posts.splice(Math.max(posts.length - 1, 0), 0, row);
  return { ...log, posts };
}

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--date') a.date = argv[++i];
    else if (k === '--live') a.live = true;
    else if (k === '--wait') a.wait = true;
    else if (k === '--out') a.out = argv[++i];
    else if (k === '--record') a.record = argv[++i];
    else throw new Error(`知らない引数: ${k}`);
  }
  if (a.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(a.date)) throw new Error('--date は YYYY-MM-DD');
  return a;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.record) {
    X.writeJson(X.LOG_REL, insertRow(X.readLog(), JSON.parse(fs.readFileSync(a.record, 'utf8'))));
    return;
  }
  const { row, ...shown } = await run(a);
  if (row && a.out) fs.writeFileSync(a.out, JSON.stringify(row));
  console.log(JSON.stringify(shown, null, 2));
  process.exitCode = shown.ok ? 0 : 1;
}

if (require.main === module) {
  main().catch((e) => { console.error(`失敗: ${e.message}`); process.exitCode = 1; });
}

module.exports = { run, checkSecond, buildText, insertRow, sentToday, parseArgs, draftFile, ledgerSlug, zenkaku, DRAFT_DIR };
