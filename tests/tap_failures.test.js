'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { compare, failedNames } = require('../scripts/lib/tap_failures');

test('main でも同じ試験だけが落ちていれば合格（番号の違いは無視する）', () => {
  assert.strictEqual(compare('ok 1 - a\nnot ok 44 - 写真なしの店\n', 'not ok 41 - 写真なしの店\nnot ok 50 - 別の件\n').ok, true);
});
test('PR だけで落ちた試験が1つでもあれば不合格', () => {
  const r = compare('not ok 1 - a\nnot ok 2 - b\n', 'not ok 1 - a\n');
  assert.deepStrictEqual([r.ok, r.onlyInPr], [false, ['b']]);
});
test('落ちた試験の名前を読めない（途中で止まった）ときは不合格', () => {
  assert.strictEqual(compare('Segmentation fault\n', 'not ok 1 - a\n').ok, false);
});
test('入れ子の試験も数え、SKIP・TODO は数えない', () => {
  assert.deepStrictEqual([...failedNames('    not ok 3 - 中\nnot ok 4 - x # TODO 後で\nnot ok 5 - y # SKIP\n')], ['中']);
});
