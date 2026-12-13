'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const lib = require('../scripts/lib/ga4_daily_series');
const { excludeForeignDirect, FOREIGN_DIRECT_FILTER } = require('../scripts/lib/ga4_foreign_direct');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function loadGas() {
  const ctx = { Logger: { log() {} }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) }, console };
  vm.createContext(ctx);
  vm.runInContext(read('.gas-deploy/Code.js') + `
;globalThis.__g = { detectDirectSpike, DIRECT_SPIKE_BASELINE_DAYS, DIRECT_SPIKE_RATIO, DIRECT_SPIKE_MIN_EXTRA, SETTLED_LAG_DAYS };`, ctx);
  return ctx.__g;
}

// GA4 の返事の形。rows: [[日付, ...数]]
const res = (rows) => ({ data: { rows: rows.map(([d, ...m]) => ({
  dimensionValues: [{ value: d.replace(/-/g, '') }], metricValues: m.map(v => ({ value: String(v) })),
})) } });

function client(directRows, totalRows) {
  const calls = [];
  const raw = { properties: {
    getMetadata: async () => ({}),
    runReport: async (p) => {
      calls.push(p.requestBody);
      return res(p.requestBody.metrics.length === 1 ? directRows : totalRows);
    },
  } };
  return { calls, analyticsdata: excludeForeignDirect(raw) };
}

// 直前14日は直接アクセス 15〜21 回
const usual = () => Array.from({ length: 14 }, (_, i) => [lib.shiftDate('2026-11-11', -(i + 1)), 15 + (i % 7)]);

test('定数と急増の判定は LINE レポート（GAS）と同じ', () => {
  const g = loadGas();
  for (const k of ['DIRECT_SPIKE_BASELINE_DAYS', 'DIRECT_SPIKE_RATIO', 'DIRECT_SPIKE_MIN_EXTRA', 'SETTLED_LAG_DAYS']) {
    assert.equal(lib[k], g[k], k);
  }
  // 中央値 18 → しきい値 118。境目の前後と、普段の値が大きい（3倍が効く）場合も一致する
  for (const [base, today] of [[null, 117], [null, 118], [null, 692], [100, 299], [100, 300], [0, 99], [0, 100]]) {
    const days = base === null ? usual() : usual().map(([d]) => [d, base]);
    const gasRows = [...days, ['2026-11-11', today]].map(([d, n]) => ({ dimensions: [d.replace(/-/g, '')], metrics: [String(n)] }));
    assert.equal(lib.isDirectSpike(new Map([...days, ['2026-11-11', today]]), '2026-11-11'),
      g.detectDirectSpike(gasRows, '2026-11-11').spiking, `base=${base} today=${today}`);
  }
});

test('D-2 は JST で数える', () => {
  assert.equal(lib.settledDate(new Date('2026-12-13T14:59:00Z')), '2026-12-11');
  assert.equal(lib.settledDate(new Date('2026-12-13T15:00:00Z')), '2026-12-12');
});

test('急増の日は、その日の直接アクセスを除いて数える。行の無い日は出さない', async () => {
  const { calls, analyticsdata } = client(
    [...usual(), ['2026-11-11', 692]],
    [['2026-11-11', 134, 170], ['2026-11-09', 120, 150]],
  );
  const out = await lib.fetchDailySeries(analyticsdata, '1', { from: '2026-11-09', to: '2026-11-11' });
  assert.deepEqual(out, { from: '2026-11-09', to: '2026-11-11', rows: [
    { date: '2026-11-09', sessions: 120, pageViews: 150 },
    { date: '2026-11-11', sessions: 134, pageViews: 170 },
  ] });
  assert.deepEqual(calls[0].dateRanges, [{ startDate: '2026-10-26', endDate: '2026-11-11' }], '判定は14日前から');
  assert.deepEqual(calls[1].dateRanges, [{ startDate: '2026-11-09', endDate: '2026-11-11' }]);
  assert.match(JSON.stringify(calls[1].dimensionFilter), /"inListFilter":\{"values":\["20261111"\]\}/);
  for (const c of calls) {
    const s = JSON.stringify(c.dimensionFilter);
    assert.match(s, /"value":"nagoya-bites\.com"/);
    assert.ok(s.includes(JSON.stringify({ notExpression: FOREIGN_DIRECT_FILTER })), '海外の直接も除く');
  }
});

test('急増の無い期間は、日付で直接アクセスを除かない', async () => {
  const { calls, analyticsdata } = client(usual(), [['2026-11-09', 120, 150]]);
  await lib.fetchDailySeries(analyticsdata, '1', { from: '2026-11-09', to: '2026-11-10' });
  assert.doesNotMatch(JSON.stringify(calls[1].dimensionFilter), /inListFilter/);
});

test('1行も返らないときは失敗にする（前回の列を空で上書きしない）', async () => {
  const { analyticsdata } = client([], []);
  await assert.rejects(lib.fetchDailySeries(analyticsdata, '1', { from: '2026-11-09', to: '2026-11-10' }), /0件/);
});

test('fetch_ga4_views.js は dailySeries を書き、失敗時は前回の値を残す', () => {
  const src = read('scripts/fetch_ga4_views.js');
  assert.match(src, /dailySeries = await fetchDailySeries\(analyticsdata, PROPERTY\)/);
  assert.match(src, /dailySeries = JSON\.parse\(fs\.readFileSync\(METRICS_OUT_PATH, 'utf8'\)\)\.dailySeries/);
  assert.match(src, /dailyReference,\n\s+dailySeries,/);
});
