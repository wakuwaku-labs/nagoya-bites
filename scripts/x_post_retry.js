#!/usr/bin/env node
'use strict';
/**
 * X の自動投稿が利用上限で失敗した日に、同じ日のうちに出し直す（Ondine #3697・docs/decisions/0091）。
 * .github/workflows/x-post.yml の retry ジョブが、投稿のジョブが失敗したときだけ呼ぶ。
 *
 * data/x_post_policy.json の retry.times（JST）まで眠り → main を取り込み → 条件を確かめ → 投稿する。
 * 送る条件（全部そろうとき）: mode が live・retry.enabled・今日の記事が retry.errorClasses の失敗で残っている・
 * 今日まだ1本も出ていない。届いた時点で終わる。上限が戻っていなければ X が断るだけで投稿は出ないので、次の時刻を待つ。
 * 日付が変わった分は出し直さない（翌日に出すと1日2本になる）。
 *
 * 使い方: node scripts/x_post_retry.js
 * 終了コード: 0 = 出し直して届いた・対象が無い / 1 = 出し直しても送れなかった
 */
const fs = require('fs');
const { execFileSync } = require('child_process');
const X = require('./lib/x_post');
const { run: post, findEntry, todayJst, summaryMarkdown } = require('./post_journal_to_x');
const { gitPull } = require('./x_post_wait');

// 1回のジョブで待てる長さ（x-post.yml の retry の timeout-minutes 345 から投稿の時間を引いた値）
const MAX_RUN_MS = 325 * 60000;

/** 前の回がこの作業フォルダに書いた台帳の変更を戻してから取り込む（残すと pull --ff-only が止まる） */
function refresh(root) {
  if (process.env.GITHUB_ACTIONS) {
    for (const f of [X.LOG_REL, X.HEALTH_REL]) {
      try { execFileSync('git', ['checkout', '--', f], { cwd: root, stdio: 'pipe' }); } catch (_) { /* 追跡していなければ何もしない */ }
    }
  }
  return gitPull(root);
}

/** 出し直してよいかを決める（純粋関数）。返り値: { ok, reason } */
function eligibility({ policy, log, entry, date }) {
  const r = policy.retry || {};
  if (policy.mode !== 'live') return { ok: false, reason: 'not_live' };
  if (!r.enabled) return { ok: false, reason: 'disabled' };
  if (!entry) return { ok: false, reason: 'no_journal' };
  if (X.alreadyPosted(log, entry.slug)) return { ok: false, reason: 'already_posted' };
  const jstDay = (iso) => todayJst(new Date(iso));
  // 手動で出した動画（kind: 'video'）は、毎日の1本に数えない
  if ((log.posts || []).some((p) => p.kind !== 'video' && (p.status === 'posted' || p.status === 'duplicate') && !p.extra_long && jstDay(p.posted_at || p.attempted_at) === date)) {
    return { ok: false, reason: 'daily_limit' };
  }
  const row = (log.posts || []).filter((p) => p.slug === entry.slug && p.status === 'failed').pop();
  if (!row) return { ok: false, reason: 'no_failure' };
  if (!(r.errorClasses || []).includes(row.error_class)) return { ok: false, reason: `not_limit:${row.error_class || 'unknown'}` };
  return { ok: true, reason: 'retry' };
}

/** 今日の times のうち、これから来る時刻（ミリ秒）。deadline より後は入れない */
function retryTimes(times, date, nowMs, deadlineMs) {
  return (times || [])
    .map((t) => Date.parse(`${date}T${String(t).padStart(5, '0')}:00+09:00`))
    .filter((ms) => Number.isFinite(ms) && ms > nowMs && ms <= deadlineMs)
    .sort((a, b) => a - b);
}

const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 返り値: { result, attempts, reason? }。sleep / pull / now / postImpl は差し替えられる（テスト用） */
async function run({ root = X.ROOT, now = () => new Date(), sleep = realSleep, pull = refresh, postImpl = post, env = process.env, fetchImpl = fetch, log = (m) => console.log(m) } = {}) {
  const date = todayJst(now());
  const started = now().getTime();
  const check = () => eligibility({ policy: X.loadPolicy(root), log: X.readLog(root), entry: findEntry(date, root), date });
  const out = { date, attempts: 0 };

  let c = check();
  if (!c.ok) { log(`出し直しの対象ではありません（${c.reason}）`); return { ...out, result: 'skipped', reason: c.reason }; }
  const times = retryTimes(X.loadPolicy(root).retry.times, date, started, started + MAX_RUN_MS);
  if (!times.length) { log('今日の出し直しの時刻はもうありません'); return { ...out, result: 'skipped', reason: 'no_time_left' }; }

  let last = null;
  for (const at of times) {
    const ms = at - now().getTime();
    if (ms > 0) { log(`出し直しまで ${Math.ceil(ms / 60000)} 分待ちます`); await sleep(ms); }
    if (todayJst(now()) !== date) return { ...out, result: 'gave_up', reason: 'date_changed' };
    const p = pull(root);
    // 台帳が最新でないまま送ると二重になりうるので、この回は送らない
    if (!p.ok) { log(`警告: git pull に失敗したので、この回は送りません（${p.error || '理由不明'}）`); continue; }
    c = check();
    if (!c.ok) { log(`出し直しをやめます（${c.reason}）`); return { ...out, result: 'skipped', reason: c.reason }; }
    out.attempts++;
    last = await postImpl({ date, retry: true }, { root, env, fetchImpl, now: now() });
    if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `### 出し直し ${out.attempts} 回目\n\n${summaryMarkdown(last)}`);
    log(`出し直し ${out.attempts} 回目: ${last.result}${last.reason ? `（${last.reason}）` : ''}`);
    if (last.result === 'posted' || last.result === 'duplicate') return { ...out, result: last.result };
  }
  return { ...out, result: 'gave_up', reason: (last && last.reason) || 'not_sent' };
}

async function main() {
  const r = await run();
  console.log(JSON.stringify(r));
  process.exitCode = r.result === 'gave_up' ? 1 : 0;
}

if (require.main === module) {
  main().catch((e) => { console.error(e.stack || String(e)); process.exitCode = 1; });
}

module.exports = { run, eligibility, retryTimes, refresh };
