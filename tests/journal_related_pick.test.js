'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { pickRelated, isHidden } = require('../scripts/refresh_journal_related');

const posts = ['f', 'e', 'd', 'c', 'b', 'a']; // 新しい順
const meta = (over = {}) => Object.fromEntries(posts.map(p => [p, { topics: new Set(), area: null, hidden: false, ...over[p] }]));

test('話題とエリアが合う記事を先に選ぶ', () => {
  const t = () => new Set(['ramen']);
  const m = meta({ d: { topics: t(), area: 'sakae' }, a: { topics: t(), area: 'sakae' }, b: { topics: t() }, f: { area: 'sakae' } });
  assert.deepStrictEqual(pickRelated('d', posts, m), ['a', 'b', 'f']);
});

test('関連が無ければ次に古い記事から順（末尾は最新に戻る）', () => {
  assert.deepStrictEqual(pickRelated('d', posts, meta()), ['c', 'b', 'a']);
  assert.deepStrictEqual(pickRelated('a', posts, meta()), ['f', 'e', 'd']);
});

test('どの記事にもリンクが届く', () => {
  const linked = new Set(posts.flatMap(p => pickRelated(p, posts, meta())));
  assert.strictEqual(linked.size, posts.length);
});

test('自分・転送ページ・noindex は出さない', () => {
  const m = meta({ c: { hidden: true } });
  assert.deepStrictEqual(pickRelated('d', posts, m), ['b', 'a', 'f']);
  assert.ok(isHidden('<meta http-equiv="refresh" content="0;url=x">'));
  assert.ok(isHidden('<meta name="robots" content="noindex,follow">'));
  assert.ok(!isHidden('<meta name="robots" content="index,follow">'));
});
