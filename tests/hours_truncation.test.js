'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const H = require('../scripts/lib/hours_truncation');
const { fixTruncatedHours } = require('../build.js');

const CUT = '月～金: 17:00～翌0:00 （料理L.O. 23:00 ドリンクL.O. 23:30）土、日、祝日: 16:00～';
test('60字で途中で終わる値を切れていると判定する', () => {
  assert.strictEqual(CUT.length, 60);
  assert.ok(H.isTruncatedHours(CUT));
  assert.ok(H.isTruncatedHours('月～金: 17:00～23:00 （料理L.O. 22:30 ドリンクL.O. 22:30）土、日、祝日、祝前日: 16:00～翌0:00 日: 17:0'.slice(0, 60)));
  assert.ok(!H.isTruncatedHours('月～金: 17:00～23:00 日: 17:0')); // 60字でなければ対象外
});
test('60字でたまたま文が終わっている値は触らない', () => {
  const ok = '月～日、祝日: 11:30～14:00 （料理L.O. 13:30）17:00～22:00 （料理L.O. 21:30）';
  assert.strictEqual(ok.length, 60);
  assert.ok(!H.isTruncatedHours(ok));
  assert.ok(!H.isTruncatedHours('月～木: 17:00～23:00 （料理L.O. 22:30 ドリンクL.O. 22:30）金: 17:00～23:30'));
  assert.ok(!H.isTruncatedHours('短い値'));
});
test('API の値が断片で始まるときだけ埋める。推測で補わない', () => {
  const full = CUT + '翌0:00';
  assert.strictEqual(H.fixHours(CUT, full).hours, full);
  assert.strictEqual(H.fixHours(CUT, full).action, 'filled');
  const r = H.fixHours(CUT, '別の時間: 10:00～20:00');
  assert.strictEqual(r.action, 'trimmed');
  assert.ok(r.hours.endsWith(H.NOTE));
  assert.ok(!r.hours.includes('土、日、祝日'));
});
test('fixTruncatedHours は店名が一致する API の値だけで埋める', () => {
  const full = CUT + '翌0:00';
  const stores = [{ '店名': 'テスト酒場', 'ホットペッパーID': 'J1', '営業時間': CUT }, { '店名': '別の店', 'ホットペッパーID': 'J2', '営業時間': CUT }];
  const r = fixTruncatedHours(stores, [{ id: 'J1', name: 'テスト酒場', open: full }, { id: 'J2', name: '全然違う名前', open: full }]);
  assert.strictEqual(stores[0]['営業時間'], full);
  assert.ok(stores[1]['営業時間'].endsWith(H.NOTE));
  assert.deepStrictEqual(r, { cut: 2, filled: 1, trimmed: 1 });
});
test('注記つきの値は構造化データに使わない', () => {
  assert.ok(!H.isCompleteHours('月: 17:00～22:00（続きは店の掲載ページで確認）'));
  assert.ok(H.isCompleteHours('月: 17:00～22:00'));
});
test('data/stores.json に切れたままの営業時間が残っていない', () => {
  const f = path.join(__dirname, '..', 'data', 'stores.json');
  const L = JSON.parse(fs.readFileSync(f, 'utf8'));
  const bad = L.filter(s => H.isTruncatedHours(s['営業時間']));
  assert.strictEqual(bad.length, 0, `切れた営業時間 ${bad.length}店: ${bad.slice(0, 3).map(s => s['店名']).join('、')}`);
});
