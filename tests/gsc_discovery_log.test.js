const test = require('node:test');
const assert = require('node:assert');
const { appendSnapshot, weekKey } = require('../scripts/lib/gsc_discovery_log');

const R = (q, i = 10, c = 1, p = 3.04) => ({ query: q, impressions: i, clicks: c, position: p });

test('語・表示・クリック・順位を残す', () => {
  const l = appendSnapshot(null, { startDate: '2026-11-16', endDate: '2026-12-13' }, [R('名古屋 一人飲み', 283, 35, 3.74)]);
  assert.deepStrictEqual(l.snapshots[0].rows[0], ['名古屋 一人飲み', 283, 35, 3.7]);
  assert.strictEqual(l.snapshots[0].date, '2026-12-13');
});

test('同じ週は最新1件だけ残る', () => {
  let l = appendSnapshot(null, { startDate: 'x', endDate: '2026-12-14' }, [R('a')]);
  l = appendSnapshot(l, { startDate: 'x', endDate: '2026-12-18' }, [R('b')]);
  assert.strictEqual(l.snapshots.length, 1);
  assert.strictEqual(l.snapshots[0].rows[0][0], 'b');
});

test('直近8週で打ち切る', () => {
  let l = null;
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(2026, 8, 7 + i * 7)).toISOString().slice(0, 10);
    l = appendSnapshot(l, { startDate: d, endDate: d }, [R('q' + i)]);
  }
  assert.strictEqual(l.snapshots.length, 8);
  assert.strictEqual(l.snapshots[7].rows[0][0], 'q11');
});

test('weekKey は月曜に揃える', () => {
  assert.strictEqual(weekKey('2026-12-13'), '2026-12-07');
  assert.strictEqual(weekKey('2026-12-14'), '2026-12-14');
});
