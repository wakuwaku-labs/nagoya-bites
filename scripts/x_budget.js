#!/usr/bin/env node
'use strict';
/**
 * X の利用枠（前払いの残高と、月の上限額）が月末まで足りるかを毎朝見込む（Ondine #4287・docs/decisions/0098-x-budget-forecast.md）。
 * 実行は .github/workflows/x-budget.yml。結果は data/x_budget.json。
 *
 * 足りない見込みの日は hold: true になり、その日だけ
 *   - 昼の2本目（scripts/post_second_to_x.js）を休む
 *   - 競合の数字の取得（scripts/fetch_x_competitors.js）を休む
 * 18:00 の投稿は休まない・変えない。増やすこともしない。読めなかった日は hold にしない（ふだんどおり出す）。
 *
 * 公開リポジトリなので、金額は data/x_budget.json にもログにも出さない（出すのは「あと何日」だけ）。
 * 1日の減り方を測るための残高の記録は、X_API_SECRET から作った鍵で暗号化して history_enc に置く。
 *
 * 環境変数: X_API_KEY / X_API_SECRET、X_BUDGET_CONFIG（任意の JSON。{"capUsd":月の上限額,"cycleDay":上限が切り替わる日,"dailyUsd":測れるまでの1日の見積もり}）
 * 使い方: node scripts/x_budget.js [--write]
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const X = require('./lib/x_post');
const { fetchBalance } = require('./lib/x_credits');

const REL = 'data/x_budget.json';
const DAY_MS = 86400000;
const KEEP_DAYS = 45;
const COMMENT = 'X の利用枠の見込み（scripts/x_budget.js が毎朝書く）。hold が true の日は昼の2本目と競合の数字の取得を休む。金額は公開しないため、残高の記録は暗号化してある';
const jstDay = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
const positive = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

const keyOf = (secret) => crypto.scryptSync(String(secret), 'nagoya-bites/x-budget', 32);
function seal(value, secret) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyOf(secret), iv);
  const body = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
/** 鍵を替えた・壊れたときは空から測り直す */
function unseal(text, secret) {
  try {
    const b = Buffer.from(String(text), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', keyOf(secret), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const v = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    return Array.isArray(v) ? v.filter((s) => s && Number.isFinite(s.at) && Number.isFinite(s.usd)) : [];
  } catch (_) { return []; }
}

function parseConfig(raw) {
  let c = {};
  try { c = JSON.parse(raw || '{}') || {}; } catch (_) { /* 壊れていれば無いのと同じ */ }
  const day = Number.isInteger(c.cycleDay) && c.cycleDay >= 1 && c.cycleDay <= 28 ? c.cycleDay : null;
  return { capUsd: positive(c.capUsd), cycleDay: day, dailyUsd: positive(c.dailyUsd) };
}

/** 1日に減る額。買い足し（残高が増えた区間）は数えない。測れた長さが minDays に届かなければ null */
function dailyBurn(samples, { nowMs, windowDays, minDays }) {
  const s = samples.filter((x) => nowMs - x.at <= windowDays * DAY_MS);
  let usd = 0;
  let ms = 0;
  for (let i = 1; i < s.length; i++) {
    const drop = s[i - 1].usd - s[i].usd;
    if (drop < 0) continue;
    usd += drop;
    ms += s[i].at - s[i - 1].at;
  }
  return ms >= minDays * DAY_MS && usd > 0 ? usd / (ms / DAY_MS) : null;
}

function cycleOf(today, day) {
  const [y, m, d] = today.split('-').map(Number);
  const iso = (yy, mm) => new Date(Date.UTC(yy, mm, day)).toISOString().slice(0, 10);
  return d >= day ? { start: iso(y, m - 1), next: iso(y, m) } : { start: iso(y, m - 2), next: iso(y, m - 1) };
}

/** この回の上限額のうち使った額。測っていない区間と買い足しの区間は、1日の減り方で埋める */
function cycleSpent(samples, startMs, nowMs, burn) {
  const s = samples.filter((x) => x.at >= startMs);
  let usd = 0;
  let known = 0;
  for (let i = 1; i < s.length; i++) {
    const drop = s[i - 1].usd - s[i].usd;
    if (drop < 0) continue;
    usd += drop;
    known += s[i].at - s[i - 1].at;
  }
  return usd + burn * Math.max(0, (nowMs - startMs - known) / DAY_MS);
}

/** 見込み（純粋関数）。返り値に金額は入れない */
function forecast({ samples, nowMs, config = {}, policy = {}, wasShort = false }) {
  const today = jstDay(nowMs);
  const last = samples[samples.length - 1];
  const measured = dailyBurn(samples, { nowMs, windowDays: policy.burnWindowDays || 14, minDays: policy.minMeasuredDays || 3 });
  const burn = measured || config.dailyUsd;
  if (!last || !burn) return { status: 'measuring', hold: false };
  const [y, m] = today.split('-').map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  // 月末が近い日も、翌月の頭で切れるのを見逃さないよう最低 minHorizonDays 日先まで見る
  const needDays = Math.max(daysBetween(today, monthEnd) + 1, policy.minHorizonDays || 7);
  const limits = [{ kind: 'balance', days: Math.max(0, last.usd / burn), need: needDays }];
  if (config.capUsd && config.cycleDay) {
    const c = cycleOf(today, config.cycleDay);
    const spent = cycleSpent(samples, Date.parse(`${c.start}T00:00:00Z`), nowMs, burn);
    // 上限額は次の切り替えの日に戻るので、そこまで持てばよい
    limits.push({ kind: 'cap', days: Math.max(0, (config.capUsd - spent) / burn), need: daysBetween(today, c.next) });
  }
  // 境目で休み・再開と知らせが毎日入れ替わらないよう、足りない状態から戻すときだけ余裕を求める
  const margin = wasShort ? (policy.releaseMarginDays ?? 2) : 0;
  const short = limits.filter((l) => l.days < l.need + margin).sort((a, b) => a.days - b.days);
  const tight = short[0] || limits.slice().sort((a, b) => (a.days - a.need) - (b.days - b.need))[0];
  const daysLeft = Math.floor(tight.days);
  return {
    status: short.length ? 'short' : 'ok',
    hold: short.length > 0,
    urgent: short.length > 0 && tight.days < (policy.urgentDays || 4),
    limit: tight.kind,
    days_left: daysLeft,
    days_needed: tight.need,
    runs_out_on: short.length ? addDays(today, daysLeft) : null,
    burn_source: measured ? 'measured' : 'estimate',
  };
}

function read(root = X.ROOT) {
  try { return JSON.parse(fs.readFileSync(path.join(root, REL), 'utf8')) || {}; } catch (_) { return {}; }
}

/** その日に休むか。今日の見込みでなければ休まない（古い記録で止め続けない） */
function holdToday(root, date) {
  let policy;
  try { policy = X.loadPolicy(root).budget || {}; } catch (_) { return false; } // 設定を読めないときは休まない
  const b = read(root);
  return policy.enabled === true && b.hold === true && b.date === date;
}

async function run({ root = X.ROOT, env = process.env, fetchImpl = fetch, now = new Date(), write = false } = {}) {
  const policy = X.loadPolicy(root).budget || {};
  if (policy.enabled !== true) return { status: 'off', hold: false };
  const nowMs = now.getTime();
  const prev = read(root);
  const base = { version: 1, _comment: COMMENT, date: jstDay(nowMs), checked_at: now.toISOString() };
  const r = await fetchBalance({ env, fetchImpl });
  let out;
  if (!r.ok) {
    out = { ...base, status: 'unknown', hold: false, reason: r.reason, last_ok_at: prev.last_ok_at || null, history_enc: prev.history_enc || null };
  } else {
    const samples = unseal(prev.history_enc, env.X_API_SECRET).filter((s) => s.at < nowMs && nowMs - s.at <= KEEP_DAYS * DAY_MS);
    samples.push({ at: nowMs, usd: r.balance });
    out = { ...base, ...forecast({ samples, nowMs, config: parseConfig(env.X_BUDGET_CONFIG), policy, wasShort: prev.status === 'short' }), last_ok_at: now.toISOString(), history_enc: seal(samples, env.X_API_SECRET) };
  }
  if (write) X.writeJson(REL, out, root);
  return out;
}

const md = (d) => d.split('-').slice(1).map(Number).join('/');
/** 知らせる文。足りる見込み・測っている途中・読めなかった日は null（読めない日が続いたら x-post-watchdog が知らせる） */
function issueOf(b) {
  if (!b || b.status !== 'short') return null;
  const what = b.limit === 'cap' ? '月の上限額' : '前払いの残高';
  return {
    title: `${b.urgent ? '🔴' : '🟡'} X の利用枠が足りない見込みです（${what}・${md(b.runs_out_on)} ごろまで）`,
    body: [
      `X の${what}は、今の使い方だとあと約 ${b.days_left} 日（${md(b.runs_out_on)} ごろ）で無くなる見込みです。必要なのは ${b.days_needed} 日分です。`,
      '',
      '**自動でしていること**: 18:00 の投稿を優先し、足りる見込みに戻るまで昼の2本目と競合の数字の取得を休みます。18:00 の投稿は変わりません。',
      '',
      '**続けるために要ること**: 休むだけで延びるのは数日です。月末まで出し続けるには、次の操作が要ります。',
      b.limit === 'cap'
        ? '- https://console.x.com → 左メニュー「クレジット」で、月の上限額（Spending limit）を上げる'
        : '- https://console.x.com → 左メニュー「クレジット」で、残高を買い足す（料金がかかります）',
      '- 何もしない場合: 無くなった日から 18:00 の投稿も出なくなります',
      '',
      `1日の減り方は${b.burn_source === 'measured' ? '直近の残高の実測' : '見積もり（実測は数日分たまると切り替わります）'}です。金額は公開の場所なので書いていません。`,
      '',
      '---',
      '足りる見込みに戻ると、この Issue は自動で閉じます（x-budget.yml・docs/decisions/0098-x-budget-forecast.md）。止めるときは data/x_post_policy.json の budget.enabled を false にします。',
    ].join('\n'),
  };
}

if (require.main === module) {
  run({ write: process.argv.includes('--write') }).then((b) => {
    const { history_enc: _h, _comment: _c, ...shown } = b;
    console.log(JSON.stringify(shown));
    process.exitCode = b.status === 'unknown' ? 1 : 0;
  }).catch((e) => { console.error(`失敗: ${e.name}`); process.exitCode = 1; });
}

module.exports = { run, forecast, dailyBurn, cycleOf, cycleSpent, seal, unseal, parseConfig, holdToday, issueOf, read, REL };
