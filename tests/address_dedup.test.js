'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { dedupAddress } = require('../scripts/lib/address_dedup');
test('町名の二重を後ろの詳しい住所に直す', () => {
  assert.strictEqual(dedupAddress('愛知県名古屋市守山区脇田町愛知県名古屋市守山区脇田町-121'), '愛知県名古屋市守山区脇田町-121');
  assert.strictEqual(dedupAddress('愛知県名古屋市千種区山門町１愛知県名古屋市千種区山門町1丁目12-6山門九六六1-C'), '愛知県名古屋市千種区山門町1丁目12-6山門九六六1-C');
  assert.strictEqual(dedupAddress('愛知県名古屋市中区栄４名古屋市中区栄４丁目5―22はとビル 2F'), '愛知県名古屋市中区栄４丁目5―22はとビル 2F');
  assert.strictEqual(dedupAddress('愛知県名古屋市西区名駅２愛知県西区名駅２丁目８－７'), '愛知県名古屋市西区名駅２丁目８－７');
});
test('建物名や正常な住所は変えない', () => {
  for (const a of ['愛知県名古屋市中区丸の内３丁目4-31愛知県水産会館地下1F', '愛知県名古屋市中村区名駅４丁目4-38  愛知県産業労働センター（ウィンクあいち）地下1階', '愛知県名古屋市中区栄3丁目15-20', '', '東京都渋谷区1-1']) {
    assert.strictEqual(dedupAddress(a), a);
  }
});
