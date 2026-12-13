'use strict';
/**
 * サイトの訪問の日ごとの列（data/site_metrics.json の dailySeries・Ondine #3619）。
 * Ondine の目標管理の「サイトの訪問」が読み、過去に積んだ値を置き換える。
 *
 * 数え方は LINE の日次レポート（.gas-deploy/Code.js）と同じ。変えるときは両方を変える:
 *   - hostName = nagoya-bites.com だけを数える
 *   - 海外の直接アクセスを除く（呼び出し側が excludeForeignDirect を通したクライアントを渡す）
 *   - 日本からの直接アクセスが急増の日（直前14日の中央値の3倍以上かつ中央値＋100回以上）は、
 *     その日の直接アクセス分も除く
 *
 * 利用側: scripts/fetch_ga4_views.js、tests/ga4_daily_series.test.js。
 */

const SERIES_FROM = '2026-10-25';
const SETTLED_LAG_DAYS = 2;
const DIRECT_SPIKE_BASELINE_DAYS = 14;
const DIRECT_SPIKE_RATIO = 3;
const DIRECT_SPIKE_MIN_EXTRA = 100;

const exact = (fieldName, value) => ({ filter: { fieldName, stringFilter: { matchType: 'EXACT', value } } });
const HOST = exact('hostName', 'nagoya-bites.com');
const DIRECT = exact('sessionSource', '(direct)');

/** 'YYYY-MM-DD' を days 日ずらす */
function shiftDate(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** JST の今日から SETTLED_LAG_DAYS 日前（GA4 が確定した日） */
function settledDate(now = new Date()) {
  return shiftDate(new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10), -SETTLED_LAG_DAYS);
}

const fromGaDate = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

/** directByDate: 日付 → 直接アクセスの訪問回数（行の無い日は 0 回と数える） */
function isDirectSpike(directByDate, date) {
  if (!directByDate.has(date)) return false;
  const base = [];
  for (let i = 1; i <= DIRECT_SPIKE_BASELINE_DAYS; i++) base.push(directByDate.get(shiftDate(date, -i)) || 0);
  base.sort((a, b) => a - b);
  const mid = base.length / 2;
  const median = base.length % 2 ? base[Math.floor(mid)] : (base[mid - 1] + base[mid]) / 2;
  return directByDate.get(date) >= Math.max(median * DIRECT_SPIKE_RATIO, median + DIRECT_SPIKE_MIN_EXTRA);
}

async function fetchDailySeries(analyticsdata, property, { from = SERIES_FROM, to = settledDate() } = {}) {
  const run = async (startDate, metrics, dimensionFilter) => {
    const res = await analyticsdata.properties.runReport({
      property: `properties/${property}`,
      requestBody: {
        dateRanges: [{ startDate, endDate: to }],
        dimensions: [{ name: 'date' }],
        metrics: metrics.map(name => ({ name })),
        dimensionFilter,
        limit: '10000',
      },
    });
    return (res.data.rows || []).map(row => ({
      date: fromGaDate(row.dimensionValues[0].value),
      values: row.metricValues.map(v => parseInt(v.value, 10) || 0),
    }));
  };

  // 急増の判定には、from の14日前からの直接アクセスが要る
  const directRows = await run(shiftDate(from, -DIRECT_SPIKE_BASELINE_DAYS), ['sessions'],
    { andGroup: { expressions: [HOST, DIRECT] } });
  const direct = new Map(directRows.map(r => [r.date, r.values[0]]));
  const spikes = [...direct.keys()].filter(d => d >= from && isDirectSpike(direct, d)).sort();

  const filter = spikes.length
    ? { andGroup: { expressions: [HOST, { notExpression: { andGroup: { expressions: [
      DIRECT,
      { filter: { fieldName: 'date', inListFilter: { values: spikes.map(d => d.replace(/-/g, '')) } } },
    ] } } }] } }
    : HOST;
  const rows = (await run(from, ['sessions', 'screenPageViews'], filter))
    .map(r => ({ date: r.date, sessions: r.values[0], pageViews: r.values[1] }))
    .sort((a, b) => a.date.localeCompare(b.date));
  // 期間全体で1行も返らないのは取得の失敗とみなし、前回の列を空で上書きしない
  if (!rows.length) throw new Error('GA4 の日ごとの行が0件');
  return { from, to, rows };
}

module.exports = {
  SERIES_FROM, SETTLED_LAG_DAYS, DIRECT_SPIKE_BASELINE_DAYS, DIRECT_SPIKE_RATIO, DIRECT_SPIKE_MIN_EXTRA,
  shiftDate, settledDate, isDirectSpike, fetchDailySeries,
};
