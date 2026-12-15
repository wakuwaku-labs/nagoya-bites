'use strict';
// SEO-158: accessSummary（括弧除去）・buildDescription（読点切れ防止）の回帰テスト
const test = require('node:test');
const assert = require('node:assert');
const { accessSummary, buildDescription } = require('../gen-store-pages');

test('accessSummary: 丸括弧内の読み仮名は除去されて駅名だけが残る', () => {
  assert.strictEqual(accessSummary('名古屋市営地下鉄東山線栄(名古屋)駅13出口より徒歩約5分'), '栄駅から徒歩5分');
});

test('accessSummary: 駅名前後の隅付き括弧（「」）を除く（SEO-158）', () => {
  const result = accessSummary('「名古屋」駅より徒歩3分');
  assert.ok(!result.includes('「'), `「 が残っている: ${result}`);
  assert.ok(!result.includes('」'), `」 が残っている: ${result}`);
  assert.match(result, /名古屋駅から徒歩3分/);
});

test('accessSummary: 閉じた形の隅付き括弧（「伏見」駅）も除く（SEO-158）', () => {
  const result = accessSummary('「伏見」駅2番出口より徒歩2分');
  assert.ok(!result.includes('「'), `「 が残っている: ${result}`);
  assert.ok(!result.includes('」'), `」 が残っている: ${result}`);
});

test('buildDescription: 60字以内のポイントはそのまま使う', () => {
  const store = { エリア: '名古屋駅', ジャンル: '居酒屋', おすすめポイント: 'コスパ抜群の一軒。' };
  const desc = buildDescription(store);
  assert.ok(desc.includes('コスパ抜群の一軒'), `ポイントが入っていない: ${desc}`);
});

test('buildDescription: 60字超のポイントは句点で終わる文だけを使い、読点切れしない（SEO-158）', () => {
  // 最初の句点文が21字、全体は75字以上（読点が前半にある）
  const longPoint = 'おすすめポイントの先頭に句点で終わる短い文。続きの長い文章が続いているため全体では六十字を超えているのに読点で途中切れしないかの確認用テストデータです。';
  assert.ok(longPoint.length > 60, `テスト用ポイントが60字以下: ${longPoint.length}`);
  const store = { エリア: '名古屋駅', ジャンル: '居酒屋', おすすめポイント: longPoint };
  const desc = buildDescription(store);
  // 最初の句点文「おすすめポイントの先頭に句点で終わる短い文。」が含まれているはず
  assert.ok(desc.includes('おすすめポイントの先頭に句点で終わる短い文。'), `句点文が含まれていない: ${desc}`);
  // 読点で途中切れした断片（「〜文。続き〜」の「続き〜」以降）が入っていないことも確認
  assert.ok(!desc.includes('続きの長い文章'), `読点切れ後の断片が入っている: ${desc}`);
});

test('buildDescription: 60字超で句点文が60字を超えるポイントは載せない（SEO-158）', () => {
  // 最初の句点文が64字（60字超）のため不採用になるべき
  const longNoShortSentence = 'これは七十字以上ある長い一文でありながら読点が前の方に入っており句点で区切られた最初の文が六十字を超えているため掲載すべきでない。次の文。';
  assert.ok(longNoShortSentence.split(/。/)[0].length > 60, `最初の句点文が60字以下: ${longNoShortSentence.split(/。/)[0].length}`);
  assert.ok(longNoShortSentence.length > 60, `テスト用ポイントが60字以下: ${longNoShortSentence.length}`);
  const store = { エリア: '名古屋駅', ジャンル: '居酒屋', おすすめポイント: longNoShortSentence };
  const desc = buildDescription(store);
  assert.ok(!desc.includes('七十字以上ある'), `採用されてしまっている: ${desc}`);
});
