'use strict';
// Ondine #3756: ホットペッパーの掲載が終わった店（台帳 data/external_links_dead.json の dead）の予約ボタンと、
// 404 の食べログのボタンを、ページを書き出すすべての所で出さない。店そのものと ID は残す。
// 台帳は data/ を触らず、dead_links の判定関数を差し替えて「台帳に1件入れた状態」を作る。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('node:vm');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DEAD_ID = 'J000099001';
const LIVE_ID = 'J000099002';
const DEAD_TB = 'https://tabelog.com/aichi/A2301/A230101/23099999/';

// 台帳に1件入れた状態（生成元が require する前に差し替える）
const deadLinks = require(path.join(ROOT, 'scripts', 'lib', 'dead_links.js'));
deadLinks.isDeadHotpepper = (id) => String(id || '').trim().toUpperCase() === DEAD_ID;
deadLinks.isDeadUrl = (u) => !!u && String(u).indexOf('23099999') >= 0;

const HP_RE = /hotpepper\.jp\/str/;
const mk = (id, over) => Object.assign({
  '店名': 'テスト酒場', 'エリア': '栄', 'ジャンル': '居酒屋', '住所': '愛知県名古屋市中区栄1-1-1',
  'おすすめポイント': '炭火の焼き鳥が看板。', 'ホットペッパーID': id, '価格帯': '3000円', 'アクセス': '栄駅徒歩3分',
}, over || {});

test('店舗ページ: 掲載終了の店は hotpepper.jp/str を1つも書かず、生きている店は今までどおり書く', () => {
  const { renderStorePage } = require(path.join(ROOT, 'gen-store-pages.js'));
  const dead = renderStorePage(mk(DEAD_ID), 'dead-slug', [], []);
  const live = renderStorePage(mk(LIVE_ID), 'live-slug', [], []);
  assert.ok(!HP_RE.test(dead), '掲載終了の店に hotpepper.jp/str が残っていない');
  assert.ok(HP_RE.test(live), '台帳に無い店は今までどおり書く');
});

test('店舗ページ: 掲載終了で食べログのある店は「食べログで予約・確認」、どちらも無ければ地図', () => {
  const { renderStorePage } = require(path.join(ROOT, 'gen-store-pages.js'));
  const tb = renderStorePage(mk(DEAD_ID, { '食べログURL': 'https://tabelog.com/aichi/A2301/A230101/23000001/' }), 'dead-tb', [], []);
  assert.match(tb, /nb-bar-reserve[^>]*>[^<]*食べログで予約・確認/);
  assert.ok(!HP_RE.test(tb));
  const none = renderStorePage(mk(DEAD_ID), 'dead-none', [], []);
  assert.ok(!/nb-bar-reserve/.test(none), '予約ボタンは出ない');
  assert.match(none, /nb-bar-primary nb-bar-map/, '地図が主ボタンになる');
});

test('店舗ページ: 404 の食べログは出さない（掲載終了と合わせると地図だけ）', () => {
  const { renderStorePage } = require(path.join(ROOT, 'gen-store-pages.js'));
  const html = renderStorePage(mk(DEAD_ID, { '食べログURL': DEAD_TB }), 'dead-both', [], []);
  assert.ok(!html.includes('23099999'), '台帳の食べログ URL を書かない');
  assert.ok(!/nb-bar-reserve/.test(html));
  const liveTb = renderStorePage(mk(LIVE_ID, { '食べログURL': DEAD_TB }), 'live-tb', [], []);
  assert.ok(!liveTb.includes('23099999'), 'ホットペッパーが生きていても、404 の食べログは出さない');
  assert.ok(HP_RE.test(liveTb));
});

test('エリア・ジャンルのハブ: 掲載終了の店に予約ボタンを出さない', () => {
  const hubs = require(path.join(ROOT, 'scripts', 'gen_area_genre_pages.js'));
  const ctx = hubs.prepare();
  const call = (id) => hubs.storeCard(mk(id, { '店舗ID': id }), 0, 3, ctx.TRUST_POLICY, []);
  assert.ok(!HP_RE.test(call(DEAD_ID)));
  assert.ok(HP_RE.test(call(LIVE_ID)));
});

test('特集の掲載店の入れ替え: 掲載終了の店に「予約はこちら」を出さない', () => {
  const rosters = require(path.join(ROOT, 'scripts', 'refresh_feature_rosters.js'));
  const card = (id) => rosters.renderStoreCard({ store: mk(id, { '写真URL': 'https://example.com/a.jpg', 'Google評価': '4.2' }), isNew: false }, 1, 'banquet');
  const dead = card(DEAD_ID);
  assert.ok(!HP_RE.test(dead));
  assert.ok(dead.includes('stores/' + DEAD_ID + '.html'), '店の詳細ページへのリンクは残す');
  assert.ok(HP_RE.test(card(LIVE_ID)));
});

test('特集の冒頭の注目店: 掲載終了の店に「今すぐ予約」を出さない', () => {
  const { buildCta } = require(path.join(ROOT, 'scripts', 'add_feature_top_cta.js'));
  const html = buildCta([{ jcode: DEAD_ID, name: '終了店' }, { jcode: LIVE_ID, name: '現役店' }], 'banquet');
  assert.ok(!html.includes('hotpepper.jp/str' + DEAD_ID));
  assert.ok(html.includes('hotpepper.jp/str' + LIVE_ID));
  assert.ok(html.includes('stores/' + DEAD_ID + '.html'), '店舗詳細は残す');
});

test('build_features: 予約先の URL は、掲載終了の店では地図になる', () => {
  const { getStoreUrl } = require(path.join(ROOT, 'build_features.js'));
  assert.ok(!HP_RE.test(getStoreUrl({ '店名': 'A', 'ホットペッパーID': DEAD_ID })));
  assert.match(getStoreUrl({ '店名': 'A', 'ホットペッパーID': DEAD_ID }), /google\.com\/maps/);
  assert.match(getStoreUrl({ '店名': 'A', 'ホットペッパーID': LIVE_ID }), /hotpepper\.jp\/str/);
});

test('日次記事の店カード: 掲載終了の店に予約ボタンを出さない', () => {
  const stores = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'stores.json'), 'utf8'));
  const rec = stores.find((s) => s['ホットペッパーID']);
  const id = rec['ホットペッパーID'];
  const run = (dead) => spawnSync(process.execPath, ['-e', `
    ${dead ? `const d=require(${JSON.stringify(path.join(ROOT, 'scripts', 'lib', 'dead_links.js'))});d.isDeadHotpepper=(x)=>x===${JSON.stringify(id)};` : ''}
    const g=require(${JSON.stringify(path.join(ROOT, 'scripts', 'generate_daily_draft.js'))});
    process.stdout.write(g.buildStores([{id:${JSON.stringify(id)},name:${JSON.stringify(rec['店名'])},area:'栄'}]));
  `], { encoding: 'utf8' });
  const live = run(false), dead = run(true);
  assert.equal(live.status, 0, live.stderr);
  assert.ok(HP_RE.test(live.stdout), '台帳に無ければ今までどおり');
  assert.equal(dead.status, 0, dead.stderr);
  assert.ok(!HP_RE.test(dead.stdout));
});

test('ジャーナルの店カード CTA: 掲載終了の店に予約ボタンを足さない', () => {
  const stores = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'stores.json'), 'utf8'));
  const rec = stores.find((s) => s['ホットペッパーID']);
  const id = rec['ホットペッパーID'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dead3756-'));
  const body = `<div class="store-card" data-store-id="${id}"><div class="store-info"><h3 class="store-name">${rec['店名']}</h3><p>紹介</p></div>\n      </div>`;
  const script = path.join(ROOT, 'scripts', 'add_journal_store_cta.js');
  const fl = path.join(dir, 'live.html');
  fs.writeFileSync(fl, '<html><body>' + body + '</body></html>');
  const rl = spawnSync(process.execPath, [script, fl], { encoding: 'utf8' });
  const patch = path.join(dir, 'patch.js');
  fs.writeFileSync(patch, `const d=require(${JSON.stringify(path.join(ROOT, 'scripts', 'lib', 'dead_links.js'))});d.isDeadHotpepper=(x)=>x===${JSON.stringify(id)};\n`);
  const f = path.join(dir, 'dead.html');
  fs.writeFileSync(f, '<html><body>' + body + '</body></html>');
  const rd = spawnSync(process.execPath, ['-r', patch, script, f], { encoding: 'utf8' });
  assert.ok(HP_RE.test(fs.readFileSync(fl, 'utf8')), '台帳に無ければ予約ボタンを足す: ' + rl.stdout + rl.stderr);
  assert.equal(rd.status, 0, rd.stderr);
  assert.ok(!HP_RE.test(fs.readFileSync(f, 'utf8')));
});

test('特集の予約リンク補完: 掲載終了の店には足さない（isLinkable が弾く）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'add_feature_reservation_cta.js'), 'utf8');
  assert.match(src, /function isLinkable[\s\S]*?isDeadHotpepper\(jcode\)[\s\S]*?return true/);
});

test('トップ（index.html）: 掲載終了の店は予約ボタンもホットペッパーのリンクも出さず、ID はそのまま', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const grab = (name) => { const m = html.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n}\\n')); assert.ok(m, name); return m[0]; };
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(grab('hpAlive') + grab('hotpepperUrl') + 'function cleanStoreName(s){return s}', ctx);
  const live = { 'ホットペッパーID': LIVE_ID, '店名': 'A' };
  const dead = { 'ホットペッパーID': DEAD_ID, '店名': 'A', 'ホットペッパー掲載終了': '1' };
  assert.equal(ctx.hpAlive(live), true);
  assert.equal(ctx.hpAlive(dead), false);
  assert.equal(ctx.hotpepperUrl(dead), '', '掲載終了の店は、検索ページのリンクも作らない');
  assert.match(ctx.hotpepperUrl(live), /strJ000099002/);
  assert.match(ctx.hotpepperUrl({ '店名': 'B' }), /keyword_/, 'ID の無い店は今までどおり');
  // 予約ボタン・モーダルの予約ボタン・媒体リンク・JSON-LD の url が、印で出し分けられている
  assert.match(html, /\(hpAlive\(r\) \? '<div class="card-cta">/);
  assert.match(html, /var hpBtnHtml = hpAlive\(r\) \?/);
  assert.match(html, /r\['ホットペッパー掲載終了'\] \? null : \{url:hpUrl/);
  assert.match(html, /'url': hpAlive\(r\) \?/);
  // 店の ID として使う所は変えない
  assert.match(html, /function nbStoreHref\(r\) \{\n  var id = String\(\(r && r\['ホットペッパーID'\]\) \|\| ''\);/);
  assert.ok(!/=>|\blet\b|\bconst\b/.test(grab('hpAlive') + grab('hotpepperUrl')), 'ES5（アロー・let・const を使わない）');
});

test('build.js: 台帳の反映が、キャッシュの埋め戻しより後・書き出しより前にある', () => {
  const src = fs.readFileSync(path.join(ROOT, 'build.js'), 'utf8');
  const apply = src.indexOf("s['ホットペッパー掲載終了'] = '1'");
  const tbl = src.indexOf('食べログURLマージ:');
  const write = src.indexOf("const storesJsonPath = path.join(__dirname, 'data', 'stores.json')");
  assert.ok(apply > tbl && apply < write, '埋め戻し → 台帳の反映 → 書き出し の順');
  assert.match(src, /isDeadHotpepper\(s\['ホットペッパーID'\]\)/);
  assert.match(src, /else delete s\['ホットペッパー掲載終了'\]/);
  assert.ok(!/s\['ホットペッパーID'\]\s*=/.test(src.slice(apply - 300, apply + 600)), 'ID は書き換えない');
});
