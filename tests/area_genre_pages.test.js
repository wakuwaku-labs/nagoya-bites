'use strict';

/**
 * scripts/lib/area_genre_pages.js の単体テスト。
 * 条件13軸の述語（実データの文字列パターン）・決定性・エリア/ジャンル正規化・
 * 価格帯パースを検証する。stores/area/ の生成器自体（scripts/gen_area_genre_pages.js）は
 * 実データ規模の統合テストのため、ここではプランナー/述語のみをユニットテストする。
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  loadPolicy, normalizeArea, areaSlugsOf, normalizeGenre, storeMatchesCondition,
  parsePriceBand, planPages,
} = require('../scripts/lib/area_genre_pages.js');

test('loadPolicy: 閾値・エリア・ジャンル・条件がすべて定義されている', () => {
  const policy = loadPolicy();
  assert.equal(typeof policy.hubMinStores, 'number');
  assert.equal(typeof policy.conditionMinStores, 'number');
  assert.ok(policy.areas.length >= 5);
  assert.ok(policy.genres.length >= 5);
  assert.ok(policy.conditions.length >= 5);
});

test('normalizeArea / normalizeGenre: 既知の原文を正しいslugに解決する', () => {
  const policy = loadPolicy();
  assert.equal(normalizeArea('栄', policy).slug, 'sakae');
  assert.equal(normalizeArea('名古屋駅', policy).slug, 'meieki');
  assert.equal(normalizeArea('存在しないエリア', policy), null);
  assert.equal(normalizeGenre('居酒屋', policy).slug, 'izakaya');
  assert.equal(normalizeGenre('焼肉・ホルモン', policy).slug, 'yakiniku');
  assert.equal(normalizeGenre('存在しないジャンル', policy), null);
});

test('条件述語: 深夜営業（翌1時以降）は翌0時台を含まず翌1〜12時のみ true', () => {
  assert.equal(storeMatchesCondition({ '営業時間': '17:00～翌0:00' }, 'lateNight'), false);
  assert.equal(storeMatchesCondition({ '営業時間': '17:00～翌1:00' }, 'lateNight'), true);
  assert.equal(storeMatchesCondition({ '営業時間': '17:00～翌12:00' }, 'lateNight'), true);
  assert.equal(storeMatchesCondition({ '営業時間': '11:00～22:00' }, 'lateNight'), false);
  assert.equal(storeMatchesCondition({}, 'lateNight'), false);
});

test('条件述語: 日曜営業は「日」を含む定休日をfalse、年中無休/なし/無休をtrueにする', () => {
  assert.equal(storeMatchesCondition({ '定休日': '日' }, 'sunday'), false);
  assert.equal(storeMatchesCondition({ '定休日': '日、祝日' }, 'sunday'), false);
  assert.equal(storeMatchesCondition({ '定休日': '不定休' }, 'sunday'), false);
  assert.equal(storeMatchesCondition({ '定休日': 'なし' }, 'sunday'), true);
  assert.equal(storeMatchesCondition({ '定休日': '年中無休' }, 'sunday'), true);
  assert.equal(storeMatchesCondition({ '定休日': '無休' }, 'sunday'), true);
  assert.equal(storeMatchesCondition({ '定休日': '月、火' }, 'sunday'), true);
  assert.equal(storeMatchesCondition({ '定休日': '' }, 'sunday'), false);
});

test('条件述語: 個室/飲み放題/食べ放題/駐車場/ランチは「あり」始まりのみtrue', () => {
  assert.equal(storeMatchesCondition({ '個室': 'あり' }, 'koshitsu'), true);
  assert.equal(storeMatchesCondition({ '個室': 'あり ：応相談' }, 'koshitsu'), true);
  assert.equal(storeMatchesCondition({ '個室': 'なし' }, 'koshitsu'), false);
  assert.equal(storeMatchesCondition({}, 'koshitsu'), false);
});

test('条件述語: 禁煙区分（全面禁煙/禁煙席なし/一部禁煙/未確認）', () => {
  assert.equal(storeMatchesCondition({ '禁煙': '全面禁煙' }, 'nonSmoking'), true);
  assert.equal(storeMatchesCondition({ '禁煙': '禁煙席なし' }, 'nonSmoking'), false);
  assert.equal(storeMatchesCondition({ '禁煙': '禁煙席なし' }, 'smokingOk'), true);
  assert.equal(storeMatchesCondition({ '禁煙': '一部禁煙' }, 'smokingOk'), true);
  assert.equal(storeMatchesCondition({ '禁煙': '未確認' }, 'smokingOk'), false);
  assert.equal(storeMatchesCondition({ '禁煙': '未確認' }, 'nonSmoking'), false);
});

test('条件述語: 宴会収容30名以上', () => {
  assert.equal(storeMatchesCondition({ '宴会収容': '30' }, 'group30'), true);
  assert.equal(storeMatchesCondition({ '宴会収容': '29' }, 'group30'), false);
  assert.equal(storeMatchesCondition({ '宴会収容': 'なし' }, 'group30'), false);
});

test('条件述語: 駅徒歩3分以内はアクセス文字列の最初の「徒歩N分」だけを見る', () => {
  assert.equal(storeMatchesCondition({ 'アクセス': '栄駅から徒歩3分' }, 'walk3'), true);
  assert.equal(storeMatchesCondition({ 'アクセス': '栄駅から徒歩約2分' }, 'walk3'), true);
  assert.equal(storeMatchesCondition({ 'アクセス': '栄駅から徒歩4分' }, 'walk3'), false);
  assert.equal(storeMatchesCondition({ 'アクセス': '' }, 'walk3'), false);
});

test('parsePriceBand: 価格帯の上限/下限を取り出す（実データの全角チルダ表記）', () => {
  assert.deepEqual(parsePriceBand('2001～3000円'), { lo: 2001, hi: 3000 });
  assert.deepEqual(parsePriceBand('～500円'), { lo: null, hi: 500 });
  assert.deepEqual(parsePriceBand('30001円～'), { lo: 30001, hi: null });
  assert.deepEqual(parsePriceBand('10001円以上'), { lo: 10001, hi: null });
  assert.equal(parsePriceBand(''), null);
});

test('条件述語: 予算3,000円以下 / 5,001円以上', () => {
  assert.equal(storeMatchesCondition({ '価格帯': '2001～3000円' }, 'budget3000'), true);
  assert.equal(storeMatchesCondition({ '価格帯': '3001～4000円' }, 'budget3000'), false);
  assert.equal(storeMatchesCondition({ '価格帯': '5001～7000円' }, 'budget5000plus'), true);
  assert.equal(storeMatchesCondition({ '価格帯': '4001～5000円' }, 'budget5000plus'), false);
});

test('planPages: 実データに対して決定的（同一入力→同一出力）', () => {
  const policy = loadPolicy();
  const { loadStores } = require('../scripts/lib/load_stores.js');
  const stores = loadStores();
  const r1 = planPages(stores, policy);
  const r2 = planPages(stores, policy);
  assert.equal(r1.pages.length, r2.pages.length);
  const urls1 = r1.pages.map(p => p.url).sort();
  const urls2 = r2.pages.map(p => p.url).sort();
  assert.deepEqual(urls1, urls2);
});

test('planPages: 閾値未満のセルはページを作らない', () => {
  const policy = loadPolicy();
  const stores = [
    { '店名': 'A', 'エリア': '栄', 'ジャンル': '居酒屋', '営業ステータス': 'OPERATIONAL' },
    { '店名': 'B', 'エリア': '栄', 'ジャンル': 'ラーメン', '営業ステータス': 'OPERATIONAL' },
  ];
  const { pages } = planPages(stores, policy);
  // 栄×居酒屋・栄×ラーメンともに1店舗のみ（閾値10未満）なのでgenreページは作られない
  assert.equal(pages.filter(p => p.type === 'genre').length, 0);
  assert.equal(pages.filter(p => p.type === 'condition').length, 0);
});

test('planPages: 閉店（CLOSED_TEMPORARILY/CLOSED_PERMANENTLY）は対象外', () => {
  const policy = loadPolicy();
  const stores = Array.from({ length: 12 }, (_, i) => ({
    '店名': `店${i}`, 'エリア': '栄', 'ジャンル': '居酒屋',
    '営業ステータス': i < 11 ? 'CLOSED_TEMPORARILY' : 'OPERATIONAL',
  }));
  const { pages } = planPages(stores, policy);
  const genrePage = pages.find(p => p.type === 'genre');
  assert.equal(genrePage, undefined, '11/12件が休業中で開店中は1件のみ→閾値未満でページ無し');
});

test('生成済みページに font-size 床未満のリテラル・:root 再定義が無い（デザインシステム床チェックの簡易版）', () => {
  const areaDir = path.join(__dirname, '..', 'stores', 'area');
  if (!fs.existsSync(areaDir)) return; // 生成前の環境ではスキップ
  const DS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'design_system.json'), 'utf8'));
  const files = [];
  (function walk(dir) {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.html')) files.push(p);
    }
  })(areaDir);
  assert.ok(files.length > 0, 'stores/area/ にページが無い（先に node scripts/gen_area_genre_pages.js を実行）');
  const sample = files.filter((_, i) => i % 40 === 0); // 全数だと重いので間引きサンプル
  for (const file of sample) {
    const html = fs.readFileSync(file, 'utf8');
    assert.ok(!/:root\s*{[^}]*--bg\s*:/.test(html), `${file}: :root 再定義がある`);
    const blocks = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]);
    for (const css of blocks) {
      for (const [, raw] of css.matchAll(/font-size\s*:\s*([^;]+);/g)) {
        const r = raw.trim();
        if (r.startsWith('var(') || r.startsWith('clamp(')) continue;
        const remM = r.match(/^([\d.]+)rem$/);
        const pxM = r.match(/^([\d.]+)px$/);
        const px = remM ? parseFloat(remM[1]) * 16 : (pxM ? parseFloat(pxM[1]) : null);
        if (px !== null) assert.ok(px >= DS.floorPx, `${file}: font-size ${r} = ${px}px は床(${DS.floorPx}px)未満`);
      }
    }
  }
});

test('sitemap.xml: stores/area/ のURLが重複なく含まれる', () => {
  const sitemapPath = path.join(__dirname, '..', 'sitemap.xml');
  if (!fs.existsSync(sitemapPath)) return;
  const xml = fs.readFileSync(sitemapPath, 'utf8');
  const locs = [...xml.matchAll(/<loc>([^<]*\/stores\/area\/[^<]*)<\/loc>/g)].map(m => m[1]);
  const unique = new Set(locs);
  assert.equal(locs.length, unique.size, 'stores/area/ のURLがsitemap内で重複している');
});

test('sitemap.xml をコミットするワークフローは build.yml だけ（stores/area/ の消失防止）', () => {
  // build.js 単体の sitemap は stores/area/ を含まない。build.js だけを回す別ワークフローが
  // sitemap.xml をコミットすると、本番 sitemap からエリア×ジャンルページが消える
  // （2026-09 に daily-trending5.yml が毎晩これを起こしていた）。
  const dir = path.join(__dirname, '..', '.github', 'workflows');
  if (!fs.existsSync(dir)) return;
  const offenders = fs.readdirSync(dir)
    .filter(f => /\.ya?ml$/.test(f) && f !== 'build.yml')
    .filter(f => {
      const src = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\\\n/g, ' ');
      return src.split('\n').some(line => !/^\s*#/.test(line) && /git add\b.*\bsitemap\.xml\b/.test(line));
    });
  assert.deepEqual(offenders, [], `build.yml 以外が sitemap.xml を git add している: ${offenders.join(', ')}`);
});

// ── 住所で所属する群（P-430）──────────────────────────────────────────────
test('areaSlugsOf: 原文の群に加えて、住所に addressMatch の語を含む群にも入る（群「栄」は住所の「中区栄」でも決まる）', () => {
  const policy = loadPolicy();
  const sakae = policy.areas.find(a => a.slug === 'sakae');
  assert.ok(sakae && sakae.addressMatch.includes('中区栄'), '群「栄」は住所の「中区栄」でも決める');
  // HotPepper の栄（ミナミ）の店: 原文は別の群・住所は中区栄 → 両方
  assert.deepEqual(areaSlugsOf({ 'エリア': '栄(ミナミ)/矢場町/大須/上前津', '住所': '愛知県名古屋市中区栄３-１-１' }, policy), ['yabacho-osu', 'sakae']);
  // 原文が「栄」の手動登録店: 住所が無くても栄（重複して 2 回入れない）
  assert.deepEqual(areaSlugsOf({ 'エリア': '栄' }, policy), ['sakae']);
  assert.deepEqual(areaSlugsOf({ 'エリア': '栄', '住所': '愛知県名古屋市中区栄３-１-１' }, policy), ['sakae']);
  // 「中区新栄」「東区新栄」は中区栄ではない・錦は栄ではない
  assert.deepEqual(areaSlugsOf({ 'エリア': '名古屋市中区錦', '住所': '愛知県名古屋市中区錦３-１' }, policy), ['nishiki-fushimi']);
  assert.deepEqual(areaSlugsOf({ 'エリア': '栄ｷﾀ錦/伏見丸の内/泉/東桜/新栄', '住所': '愛知県名古屋市東区新栄１-１' }, policy), ['nishiki-fushimi']);
  assert.deepEqual(areaSlugsOf({ 'エリア': '存在しない', '住所': '愛知県名古屋市中区栄１-１' }, policy), ['sakae'], '原文が群に入らなくても、住所で入る');
  // 住所が無い・文字列でない・空は、原文だけで決まる。どこにも入らなければ空
  [undefined, null, '', 123, {}].forEach(a => assert.deepEqual(areaSlugsOf({ 'エリア': '名古屋駅', '住所': a }, policy), ['meieki']));
  assert.deepEqual(areaSlugsOf({ 'エリア': '存在しない' }, policy), []);
  assert.deepEqual(areaSlugsOf({}, policy), []);
});

test('areaSlugsOf: 店ごとの単一の群の名前（normalizeArea）は住所では変わらない（店舗ページのエリア表示などはこちら）', () => {
  const policy = loadPolicy();
  const s = { 'エリア': '栄(ミナミ)/矢場町/大須/上前津', '住所': '愛知県名古屋市中区栄３-１-１' };
  assert.equal(normalizeArea(s['エリア'], policy).slug, 'yabacho-osu');
});

test('planPages: 住所が中区栄の店は、栄のハブにも数えられる（原文が別の群でも。両方のハブに載る）', () => {
  const policy = loadPolicy();
  const mk = (i, area, addr) => ({ '店名': 'テスト店' + i, 'エリア': area, '住所': addr, 'ジャンル': '居酒屋', '公開フラグ': 'TRUE', '個室': 'あり' });
  const stores = [];
  for (let i = 0; i < 12; i++) stores.push(mk(i, '栄(ミナミ)/矢場町/大須/上前津', '愛知県名古屋市中区栄３-' + (i + 1)));
  const { byArea, byCell } = planPages(stores, policy);
  assert.equal((byArea.get('yabacho-osu') || []).length, 12);
  assert.equal((byArea.get('sakae') || []).length, 12, '栄の群にも数える');
  assert.equal((byCell.get('sakae::izakaya') || []).length, 12);
});

// ── 群の範囲の外の店を載せない（#3852）──────────────────────────────────────
test('areaSlugsOf: 住所が群の範囲の外なら外し、住所の区の群へ移す', () => {
  const policy = loadPolicy();
  const of = (area, address) => areaSlugsOf({ 'エリア': area, '住所': address }, policy);
  assert.deepEqual(of('名古屋駅', '愛知県名古屋市中川区高畑１-１'), ['nakagawa-minato']);
  assert.deepEqual(of('栄(ミナミ)/矢場町/大須/上前津', '愛知県名古屋市中区錦３丁目１-１'), ['nishiki-fushimi']);
  assert.deepEqual(of('栄', '愛知県名古屋市中区大須４-１-３'), ['yabacho-osu']);
  assert.deepEqual(of('栄', '愛知県名古屋市東区東桜１-２-４'), ['sakae'], '栄駅前の東桜1丁目は栄');
  assert.deepEqual(of('緑区・南区・天白区・瑞穂区', '愛知県名古屋市昭和区桜山町５-９８'), ['tsurumai-yagoto']);
});

test('areaSlugsOf: 名古屋市外の店はどの群にも入れない。ビル名の「愛知県」は市外にしない', () => {
  const policy = loadPolicy();
  const of = (address) => areaSlugsOf({ 'エリア': '栄', '住所': address }, policy);
  assert.deepEqual(of('愛知県一宮市栄３-１'), []);
  assert.deepEqual(of('愛知県北名古屋市鹿田栄９９'), []);
  assert.deepEqual(of('愛知県知多郡東浦町緒川１'), []);
  assert.deepEqual(of('愛知県名古屋市中区栄４-４-３８ 愛知県産業労働センター'), ['sakae']);
  assert.deepEqual(of('２丁目-４-25 栄 中区 名古屋市 愛知県 460-0008 日本'), ['sakae']);
});

test('areaSlugsOf: 住所が無い店は storeAddresses で判定する（空文字は名古屋市外）', () => {
  const policy = loadPolicy();
  const of = (id) => areaSlugsOf({ 'エリア': '栄', 'ホットペッパーID': id }, policy);
  assert.deepEqual(of('J004558641'), [], '豊川市の店（国府駅）');
  assert.deepEqual(of('J003717005'), []);
  assert.deepEqual(of('J999999999'), ['sakae'], '確かめていない店は原文のまま');
});
