'use strict';

/**
 * gen-store-pages.js の accessSummary・buildDescription(Part5) のユニットテスト。
 * SEO-158: 括弧なし駅名のブラケット除去・長いポイントの句点切り（読点で切らない）修正を検証する。
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');

// accessSummary と buildDescription は gen-store-pages.js 内のローカル関数のため、
// テスト用に同じロジックをインライン再定義して検証する。
// （スクリプト全体が Node.js module として export していないため）

function accessSummary(access) {
  const raw = String(access || '').trim();
  if (!raw) return '';
  const flat = raw.replace(/[（(][^）)]*[）)]/g, '');
  const m = flat.match(/([^\s，,／/｜|]{1,8})駅[^。]{0,20}?徒歩(?:約)?\s*(\d+)\s*分/);
  if (m) {
    if (parseInt(m[2], 10) > 15) return '';
    const station = (m[1].replace(/^.*(?:本線|線|バス|地下鉄|鉄道|ＪＲ|JR|名鉄|近鉄)/, '') || m[1]).replace(/^[「「""']+|[」」""']+$/g, '');
    return `${station}駅から徒歩${m[2]}分`;
  }
  const head = flat.split(/[｜|／/]/)[0].trim();
  return head.length > 24 ? '' : head;
}

// Part5 logic only (extracted from buildDescription)
function applyPointPart5(point) {
  if (!point) return null;
  if (point.length <= 60) return point;
  const sentences = point.split('。').filter(s => s.trim());
  const first = sentences[0];
  if (first && first.length <= 60) return first + '。';
  return null;
}

// accessSummary テスト
test('accessSummary: 通常の駅名はそのまま返す', () => {
  assert.equal(accessSummary('地下鉄栄駅から徒歩3分'), '栄駅から徒歩3分');
});

test('accessSummary: 先頭の全角「を除去する', () => {
  const result = accessSummary('「名古屋駅から徒歩5分');
  assert.equal(result, '名古屋駅から徒歩5分');
});

test('accessSummary: 半角｢はデータ品質問題のため除去しない（buildStoreGlance 側で弾く）', () => {
  // 半角｢ U+FF62 はそのまま返す。walkOf が stationNames で弾くため最初の画面には出ない
  const result = accessSummary('｢栄駅から徒歩3分');
  assert.equal(result, '｢栄駅から徒歩3分');
});

test('accessSummary: 両端の「」を除去する（「伏見」駅形式）', () => {
  // flat: 「伏見」駅から徒歩4分 → station candidate: 「伏見」→ strip → 伏見
  const result = accessSummary('「伏見」駅から徒歩4分');
  assert.equal(result, '伏見駅から徒歩4分');
});

test('accessSummary: 路線名プレフィックスを除去してさらにブラケットも除去', () => {
  // 「名鉄名古屋本線「左京山」駅から徒歩2分」→「左京山駅から徒歩2分」
  const result = accessSummary('名鉄名古屋本線「左京山」駅から徒歩2分');
  assert.equal(result, '左京山駅から徒歩2分');
});

test('accessSummary: 徒歩16分超は空文字列を返す', () => {
  assert.equal(accessSummary('栄駅から徒歩20分'), '');
});

test('accessSummary: 徒歩表記なしの短い先頭セグメントをそのまま返す', () => {
  const result = accessSummary('栄エリア｜地下鉄栄駅すぐ');
  assert.equal(result, '栄エリア');
});

test('accessSummary: 空文字入力は空文字列を返す', () => {
  assert.equal(accessSummary(''), '');
  assert.equal(accessSummary(null), '');
});

// buildDescription Part5 テスト
test('Part5: 60字以下のポイントはそのまま通す', () => {
  const point = '2024年6月オープンの新店で予約困難が続く';
  assert.ok(point.length <= 60);
  assert.equal(applyPointPart5(point), point);
});

test('Part5: 60字超・句点あり → 最初の文だけ使う', () => {
  // 61字以上を確実に超える文字列（day1からの長い説明）
  const point = '2026年6月にオープンしたばかりの新店で、オープン直後から予約が取りにくいほどの人気店になっている。ランチは11時から14時まで通し営業で便利。';
  assert.ok(point.length > 60, `length=${point.length}`);
  const result = applyPointPart5(point);
  assert.equal(result, '2026年6月にオープンしたばかりの新店で、オープン直後から予約が取りにくいほどの人気店になっている。');
});

test('Part5: 60字超・読点のみ区切り → nullを返す（点なし切り捨て）', () => {
  // 読点だけで区切られた70字超の文（句点なし）
  const point = '2026年6月にオープンした新店で既に人気があり、ランチは通し営業、個室完備、接待利用可能、飲み放題コースも充実していて地元で高評価';
  assert.ok(point.length > 60, `length=${point.length}`);
  const result = applyPointPart5(point);
  // 句点がないので sentences[0] は全文=60字超 → null
  assert.equal(result, null);
});

test('Part5: 60字超・第1文自体が60字超 → nullを返す', () => {
  const longSentence = 'あ'.repeat(61) + '。次の文。';
  const result = applyPointPart5(longSentence);
  assert.equal(result, null);
});

test('Part5: null/空は nullを返す', () => {
  assert.equal(applyPointPart5(null), null);
  assert.equal(applyPointPart5(''), null);
});
