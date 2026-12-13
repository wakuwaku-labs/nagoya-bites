'use strict';
// Ondine #3593: 配信終了の台帳に入った写真でも、_480 が配信されていれば戻す
const test = require('node:test');
const assert = require('node:assert/strict');
const { revive } = require('../scripts/revive_dead_photo_urls');
const { deadIdsOf, replacementFor } = require('../scripts/lib/dead_photo_urls');

const base = 'https://imgfp.hotp.jp/IMGH/00/00/P000000001/P000000001';
const entry = () => ({ assetId: 'P000000001', url: `${base}_480.jpg` });
const judge = (verdict, status) => async () => ({ verdict, status });

test('_480 が 200 なら戻し、写真なしの対象から外れ、どの大きさの URL も _480 になる', async () => {
  const entries = [entry()];
  assert.deepEqual(await revive(entries, judge('ok', 200), '2026-12-13'), { revived: 1, lost: 0 });
  assert.equal(entries[0].replacement, `${base}_480.jpg`);
  assert.equal(deadIdsOf(entries).size, 0);
  assert.equal(replacementFor(`${base}.jpg`, entries), `${base}_480.jpg`);
});

test('404・403・タイムアウトでは戻さない', async () => {
  for (const [v, s] of [['dead', 404], ['ok', 403], ['unknown', undefined]]) {
    const entries = [entry()];
    await revive(entries, judge(v, s), '2026-12-13');
    assert.ok(!entries[0].replacement);
    assert.equal(deadIdsOf(entries).size, 1);
  }
});

test('戻した写真がまた終了したら外す。判定できないときは残す', async () => {
  const entries = [{ ...entry(), replacement: `${base}_480.jpg` }];
  await revive(entries, judge('unknown'), '2026-12-13');
  assert.ok(entries[0].replacement);
  assert.deepEqual(await revive(entries, judge('dead', 404), '2026-12-13'), { revived: 0, lost: 1 });
  assert.equal(deadIdsOf(entries).size, 1);
});
