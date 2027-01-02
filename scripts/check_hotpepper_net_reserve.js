#!/usr/bin/env node
'use strict';
/**
 * scripts/check_hotpepper_net_reserve.js — ホットペッパーの店のページを開き、ネット予約を受けない店を台帳に載せる（Ondine #4223）
 *
 * 見分け方: ページに「現在ネット予約を受け付けていません」などの欄（noReserveText）があり、予約のボタンが1つも無い。
 * ページが消えた店（404・410）も台帳に載せる。どちらとも言えないページ（形が変わった・つながらない）は、前の記録を変えない。
 *
 * 台帳 data/hotpepper_no_net_reserve.json は公開ページの「予約」の言葉を決める（scripts/lib/net_reserve.js）。
 * 毎日の自動実行は全店を開く（--all）。1/7 ずつだと、受付を止めた店が最大1週間「予約」のまま残った（2027-01-02）。
 * --all を付けないときは「まだ一度も確かめていない店」と「今日の組（1/7）」だけを開く（手で軽く回す用）。
 *
 * 使い方:
 *   node scripts/check_hotpepper_net_reserve.js --all --write    # 全店（毎日の自動実行）
 *   node scripts/check_hotpepper_net_reserve.js --write          # 今日の組だけ
 *   node scripts/check_hotpepper_net_reserve.js --only J001,J002 # 指定の店を開いて結果を表示
 *   node scripts/check_hotpepper_net_reserve.js --health         # 検査が止まっていれば exit 1（外部へは問い合わせない）
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const R = require('./lib/net_reserve');
const { listPublishedPages, DEFAULT_ROOT } = require('./lib/published_pages');
const { isDeadHotpepper } = require('./lib/dead_links');

const SLICES = 7;
const STALE_DAYS = 3;
// 開いた店のうち、判定できない割合がこれを超えたら、ページの形が変わったとみなして失敗させる
const UNKNOWN_LIMIT = 0.3;
// 「受けない」が急に多いときも形の変化を疑う（2027-01-02 の全店の実測は 28%）
const NONE_LIMIT = 0.6;
const UA = 'Mozilla/5.0 (compatible; NagoyaBitesLinkCheck/1.0)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const sliceOf = (id) => crypto.createHash('md5').update(id).digest()[0] % SLICES;
const sliceToday = () => Math.floor((Date.now() + 9 * 3600e3) / 86400e3) % SLICES;

/** 公開ページがホットペッパーの店のページを指している ID と、店の一覧の ID */
function linkedIds(root = DEFAULT_ROOT) {
  const ids = new Set();
  for (const p of listPublishedPages({ root })) {
    for (const m of fs.readFileSync(p.abs, 'utf8').matchAll(/hotpepper\.jp(?:\/|%2f)str(J\d+)/gi)) ids.add(m[1].toUpperCase());
  }
  const raw = JSON.parse(fs.readFileSync(path.join(root, 'data', 'stores.json'), 'utf8'));
  for (const s of Array.isArray(raw) ? raw : raw.stores) {
    if (/^J\d+$/.test(s['ホットペッパーID'] || '')) ids.add(s['ホットペッパーID']);
  }
  return [...ids].filter((id) => !isDeadHotpepper(id)).sort();
}

async function fetchState(id) {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch(`https://www.hotpepper.jp/str${id}/`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(25000) });
      if (res.ok) return R.classifyReservePage(await res.text());
      if (res.status === 404 || res.status === 410) return 'gone';
    } catch (_) { /* もう一度 */ }
    await sleep(3000);
  }
  return 'unknown';
}

/** 1店ずつの結果を台帳に当てる（純関数） */
function applyResult(ledger, id, state, date) {
  // ページが消えた店（gone）も予約はできない。ページが戻って受付を確かめられたら 'ok' で外れる
  if (state === 'none' || state === 'gone') {
    if (!ledger.stores[id]) ledger.stores[id] = date;
    delete ledger.reservable[id];
  } else if (state === 'ok') {
    delete ledger.stores[id];
    ledger.reservable[id] = 1;
  }
}

function healthProblems(ledger, now = new Date()) {
  const last = ledger.lastRun && ledger.lastRun.at;
  if (!last) return ['ネット予約の受付の確認が一度も記録されていない'];
  const days = Math.floor((now - new Date(last)) / 86400e3);
  return days > STALE_DAYS ? [`ネット予約の受付の確認が ${days}日止まっている`] : [];
}

async function main() {
  const args = process.argv.slice(2);
  const has = (f) => args.includes(f);
  const value = (f, d) => (args.includes(f) ? args[args.indexOf(f) + 1] : d);
  const ledger = R.loadLedger();

  if (has('--health')) {
    const problems = healthProblems(ledger);
    problems.forEach((p) => console.error(p));
    process.exit(problems.length ? 1 : 0);
  }

  let ids;
  if (value('--only')) ids = value('--only').split(',');
  else {
    ids = linkedIds();
    if (!has('--all')) {
      const n = sliceToday();
      ids = ids.filter((id) => sliceOf(id) === n || (!ledger.stores[id] && !ledger.reservable[id]));
    }
  }
  const workers = Number(value('--workers', 2));
  const delay = Number(value('--delay', 700));
  const count = { none: 0, ok: 0, gone: 0, unknown: 0 };
  const date = today();
  // 全店（--all）は途中でも保存する。毎日の分は、形の変化を疑う結果なら書かないよう最後にだけ書く
  const save = () => { if (has('--write')) R.saveLedger(ledger); };
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (next < ids.length) {
      const id = ids[next++];
      const state = await fetchState(id);
      count[state]++;
      applyResult(ledger, id, state, date);
      if (value('--only')) console.log(id, state);
      if (++done % 100 === 0) { if (has('--all')) save(); console.log(`${done}/${ids.length} ${JSON.stringify(count)}`); }
      await sleep(delay);
    }
  }));
  const broken = ids.length >= 100 && (count.unknown / ids.length > UNKNOWN_LIMIT || count.none / ids.length > NONE_LIMIT);
  if (!broken && !value('--only')) ledger.lastRun = { at: new Date().toISOString(), checked: ids.length, ...count };
  if (!broken) save();
  console.log(`確認 ${ids.length}店: 予約を受けない ${count.none} / 受ける ${count.ok} / ページ無し ${count.gone} / 判定できない ${count.unknown}。台帳の合計 ${Object.keys(ledger.stores).length}店`);
  if (broken) {
    console.error('判定できない店か「予約を受けない」店が多すぎます。ホットペッパーのページの形が変わった可能性があります（台帳は書き換えていません）');
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { linkedIds, applyResult, healthProblems, sliceOf };
