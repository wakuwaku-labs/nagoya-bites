#!/usr/bin/env node
'use strict';
/**
 * X の数字の取得（x-metrics.yml）の見張り。data/x_metrics.json を見て、止まっていれば issue_body つきで --json に出す。
 *   ・最後の成功（最新スナップショット）が 36 時間より古い
 *   ・last_run が error / budget のまま、最後の成功から 24 時間以上たっている
 *   ・直近 14 日に、投稿できたのに3日目の数字が無い日が 2 日以上（取り直しでも埋まっていない。Ondine #4177）
 * 実行: node scripts/check_x_metrics_health.js --json
 */
const fs = require('fs');
const path = require('path');

const X = require('./lib/x_post');
const { build } = require('./x_post_days');

const GAP_WINDOW_DAYS = 14;
const GAP_LIMIT = 2;
const STALE_H = 36;
const FAIL_H = 24;

function check(root, now = new Date()) {
  let d = null;
  try { d = JSON.parse(fs.readFileSync(path.join(root, 'data/x_metrics.json'), 'utf8')); } catch (_) { /* 無い */ }
  const snaps = d && Array.isArray(d.snapshots) ? d.snapshots : [];
  const lastOk = snaps.length ? new Date(snaps[snaps.length - 1].at) : null;
  const ageH = lastOk && !isNaN(lastOk) ? (now - lastOk) / 3600e3 : Infinity;
  const lr = (d && d.last_run) || {};
  const problems = [];
  if (ageH > STALE_H) problems.push(`最後の成功が ${STALE_H} 時間より古い（${lastOk ? lastOk.toISOString() : '成功の記録なし'}）`);
  if ((lr.result === 'error' || lr.result === 'budget') && ageH >= FAIL_H) problems.push(`直近の実行が ${lr.result} のまま（${lr.at || '?'}）: ${lr.reason || '理由なし'}`);
  const stopped = problems.length > 0;
  const since = new Date(now.getTime() - GAP_WINDOW_DAYS * 86400000).toISOString().slice(0, 10);
  const gaps = build({ log: X.readLog(root), metrics: d, since, now }).days.filter((x) => x.record === 'missing').map((x) => x.date);
  if (gaps.length >= GAP_LIMIT) problems.push(`投稿できたのに3日目の表示回数が無い日が、直近 ${GAP_WINDOW_DAYS} 日に ${gaps.length} 日ある（${gaps.join('・')}）`);
  const ok = problems.length === 0;
  const issue_title = stopped ? '🔴 X の数字の取得が止まっています' : '🔴 X の数字に欠けがあります';
  const issue_body = ok ? '' : [
    'X の数字の毎日の取得（.github/workflows/x-metrics.yml）に問題があります。', '',
    ...problems.map((p) => `- ${p}`), '',
    '直し方: Actions の「NAGOYA BITES — X の数字の取得」の最新の実行ログを見る。鍵の失効（401/403）は Secrets の X_API_* を作り直し、',
    'budget は今月の使用額（data/x_metrics.json の budget）を確認する。直ったら次の見張りで自動で閉じます。',
  ].join('\n');
  return { ok, problems, last_ok: lastOk ? lastOk.toISOString() : null, last_run: lr, gaps, issue_title, issue_body };
}

if (require.main === module) {
  const r = check(path.resolve(__dirname, '..'));
  if (process.argv.includes('--json')) console.log(JSON.stringify(r));
  else console.log(r.ok ? 'OK' : r.issue_body);
}
module.exports = { check };
