#!/usr/bin/env node
'use strict';
/**
 * 「X に投稿できた日」と「その日の表示回数」を分けて日ごとに記録する（Ondine #3697）。
 * 投稿の欠けの影響と、文面の型の影響を混ぜないため。合否の判定はしない（数えるだけ）。
 *
 * 入力: data/x_post_log.json（台帳）・data/x_metrics.json（X の数字）／出力: data/x_post_days.json
 *   outcome: posted = 1回で届いた / recovered = 失敗の後、同じ日に届いた / late = 失敗して別の日に届いた（記事の日は失敗） / failed
 *            / no_post = 台帳に投稿の記録が無い日（行を抜かさず、欠けと分かるように書く。Ondine #4177）
 *   record: measured = 3日目以降の値がある / provisional = まだ3日目の前（1日目の値だけ・または未取得） / missing = 投稿できたのに3日目の値が無い（記録の欠け）
 *           / post_failed = その日に投稿が出なかった / no_post = 投稿の記録が無い。後ろの2つの impressions は 0 ではなく null
 *   measured_age_days: その値を投稿から何日後に測ったか。late の行の delivered_* は、別の日に届いた投稿の日付と表示回数
 *   impressions: その日の記事の投稿（返信を含む）の表示回数の合計。取れていなければ null（0 と区別する）
 *
 * 使い方: node scripts/x_post_days.js [--write]（--write が無ければ出すだけ）
 */
const fs = require('fs');
const path = require('path');
const X = require('./lib/x_post');

const OUT_REL = 'data/x_post_days.json';
const SINCE = '2026-12-01';
const jstDay = (iso) => new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10);
const DAY_MS = 86400000;
const MEASURED_DAYS = 3;        // この日数以降に測った値を確定とみなす
const MISSING_AFTER_DAYS = 4.5; // fetch_x_metrics.js の節目3日＋猶予1.5日。ここまでに3日目の値が無ければ欠け
const nextDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);

function build({ log, metrics, since = SINCE, now = new Date() }) {
  // 投稿ごとの表示回数は、いちばん新しいスナップショットの値を使う
  const byId = new Map();
  const measuredAt = new Map(); // 投稿ID → 最後に実際に測った時刻（写しの carried は数えない）
  for (const s of (metrics && metrics.snapshots) || []) {
    for (const p of s.posts || []) {
      if (!p.id) continue;
      byId.set(p.id, p);
      if (!p.carried && typeof p.impressions === 'number' && Number.isFinite(Date.parse(s.at))) measuredAt.set(p.id, Date.parse(s.at));
    }
  }
  // その日の投稿（本文と返信）の id だけを足す。後から出した別の日の記事を混ぜない
  const impressionsOf = (row) => {
    const ids = [row.tweet_id, ...(((row.thread || {}).replies) || []).map((r) => r.tweet_id)];
    const found = ids.map((id) => byId.get(id)).filter((p) => p && typeof p.impressions === 'number');
    return found.length ? found.reduce((n, p) => n + p.impressions, 0) : null;
  };
  const recordOf = (row) => {
    const posted = Date.parse(row.posted_at || row.attempted_at);
    const at = measuredAt.get(row.tweet_id);
    const age = at == null ? null : (at - posted) / DAY_MS;
    const record = age != null && age >= MEASURED_DAYS ? 'measured' : (now.getTime() - posted) / DAY_MS < MISSING_AFTER_DAYS ? 'provisional' : 'missing';
    return { record, ...(age == null ? {} : { measured_age_days: Math.round(age * 10) / 10 }) };
  };
  // 昼の2本目（kind: 'second'）は本編と分けて数える（docs/decisions/0095 の見直しに使う）
  const second = (log.posts || []).filter((p) => p.kind === 'second' && p.status === 'posted' && p.date >= since);
  const secondOf = (date) => { const r = second.find((p) => p.date === date); return r ? { second_impressions: impressionsOf(r) } : {}; };
  const days = [];
  for (const row of (log.posts || []).filter((p) => !p.extra_long && !X.isSidePost(p) && p.date >= since).sort((a, b) => a.date.localeCompare(b.date))) {
    const sent = row.status === 'posted' || row.status === 'duplicate';
    const sentDay = sent ? jstDay(row.posted_at || row.attempted_at) : null;
    const failed = !sent || (row.failures || []).length > 0;
    const outcome = !sent ? 'failed' : sentDay !== row.date ? 'late' : failed ? 'recovered' : 'posted';
    const errorClass = row.error_class || ((row.failures || []).slice(-1)[0] || {}).error_class || null;
    const okDay = outcome === 'posted' || outcome === 'recovered';
    days.push({
      date: row.date, outcome,
      ...(outcome !== 'posted' && errorClass ? { error_class: errorClass } : {}),
      impressions: okDay ? impressionsOf(row) : null,
      ...(okDay ? recordOf(row) : { record: 'post_failed' }),
      ...(outcome === 'late' ? { delivered_on: sentDay, delivered_impressions: impressionsOf(row) } : {}),
      ...secondOf(row.date),
    });
  }
  // 行の無い日を埋める（昨日まで。今日はまだ投稿の前かもしれない）
  const have = new Set(days.map((d) => d.date));
  const today = jstDay(now.toISOString());
  for (let d = since; d < today; d = nextDay(d)) {
    if (!have.has(d)) days.push({ date: d, outcome: 'no_post', impressions: null, record: 'no_post', ...secondOf(d) });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  const ok = days.filter((d) => d.outcome === 'posted' || d.outcome === 'recovered');
  return {
    _comment: 'X に投稿できた日と、その日の表示回数（scripts/x_post_days.js が x-metrics.yml の中で毎日書く）。late・failed はその日に出なかった日、no_post は投稿の記録が無い日（どちらも 0 ではなく null）。record が missing の日は投稿できたのに3日目の値が無い',
    since,
    summary: {
      days: days.length,
      success_days: ok.length,
      recovered_days: days.filter((d) => d.outcome === 'recovered').length,
      missed_days: days.filter((d) => d.record === 'post_failed').length,
      no_post_days: days.filter((d) => d.outcome === 'no_post').length,
      missing_record_days: ok.filter((d) => d.record === 'missing').length,
      impressions_avg_measured_days: avg(ok.filter((d) => d.record === 'measured').map((d) => d.impressions).filter((v) => v !== null)),
      impressions_avg_success_days: avg(ok.map((d) => d.impressions).filter((v) => v !== null)),
      ...(second.length ? { second_days: second.length, second_impressions_avg: avg(second.map(impressionsOf).filter((v) => v !== null)) } : {}),
      success_days_without_impressions: ok.filter((d) => d.impressions === null).length,
    },
    days,
  };
}

if (require.main === module) {
  const read = (rel, fb) => { try { return JSON.parse(fs.readFileSync(path.join(X.ROOT, rel), 'utf8')); } catch (_) { return fb; } };
  const out = build({ log: X.readLog(X.ROOT), metrics: read('data/x_metrics.json', null) });
  if (process.argv.includes('--write')) X.writeJson(OUT_REL, out, X.ROOT);
  console.log(JSON.stringify(out.summary));
}

module.exports = { build, OUT_REL };
