'use strict';
// ISSUE-182: 特集・ジャーナル・エリア×ジャンルのページ・トップから誘導ページ（古い ID）へのリンクを数える
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findStubLinks, renderRedirectStub } = require('../scripts/lib/store_orphans');
const { buildHrefFor, loadDetailPageSet, repointStubHrefs } = require('../scripts/inject_store_links');

function site() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stub-links-'));
  const w = (rel, body) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), body); };
  w('stores/J000000001.html', renderRedirectStub('J000000002', '新しい店'));
  w('stores/J000000002.html', '<!DOCTYPE html><html><body><h1>新しい店</h1></body></html>');
  w('features/a.html', [
    '<a href="../stores/J000000001.html">詳細</a><a href="../stores/J000000001.html">もう一度</a>',
    '<script type="application/ld+json">{"url":"https://nagoya-bites.com/stores/J000000001.html"}</script>',
    '<a href="../stores/J000000002.html">今の店</a>',
    '<a href="https://jouhou.nagoya/J000000001-coffee/">出典</a>',
  ].join('\n'));
  w('journal/b.html', '<a class="store-link" href="../stores/J000000001.html">店舗ページを見る</a>');
  w('stores/area/sakae/izakaya.html', '<a href="../../J000000001.html">店</a><a href="../../J000000002.html">店</a>');
  w('index.html', '<a href="stores/J000000002.html">店</a>');
  return root;
}

test('誘導ページへのリンクを、ページと ID ごとに数える（相対・絶対の両方・外部の URL は数えない）', () => {
  const root = site();
  const r = findStubLinks(root);
  assert.strictEqual(r.pages, 4);
  const rows = Object.fromEntries(r.found.map((x) => [x.page, x]));
  assert.deepStrictEqual(Object.keys(rows).sort(), ['features/a.html', 'journal/b.html', 'stores/area/sakae/izakaya.html']);
  assert.strictEqual(rows['features/a.html'].count, 3);
  assert.strictEqual(rows['features/a.html'].target, 'J000000002');
  assert.strictEqual(rows['journal/b.html'].count, 1);
  assert.strictEqual(rows['stores/area/sakae/izakaya.html'].slug, 'J000000001');
  assert.deepStrictEqual(r.kept, []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('確かめて残すと決めた組は数えずに別枠へ。誘導先が変わった組は数え直す', () => {
  const root = site();
  const keep = { page: 'journal/b.html', slug: 'J000000001', target: 'J000000002', decision: 'keep', reason: '住所が別の店', issue: 'ISSUE-181' };
  const r = findStubLinks(root, { reviewed: [keep] });
  assert.ok(!r.found.some((x) => x.page === 'journal/b.html'));
  assert.deepStrictEqual(r.kept.map((x) => [x.page, x.slug, x.reason]), [['journal/b.html', 'J000000001', '住所が別の店']]);
  // 誘導先が記録と違えば数える
  const moved = findStubLinks(root, { reviewed: [Object.assign({}, keep, { target: 'J000000009' })] });
  assert.ok(moved.found.some((x) => x.page === 'journal/b.html'));
  // decision が keep でない記録は効かない
  const other = findStubLinks(root, { reviewed: [Object.assign({}, keep, { decision: 'undecided' })] });
  assert.ok(other.found.some((x) => x.page === 'journal/b.html'));
  fs.rmSync(root, { recursive: true, force: true });
});

test('公開中のページに、確かめていない誘導ページへのリンクが無い', () => {
  const root = path.join(__dirname, '..');
  const { loadReviewed } = require('../scripts/audit_stub_links');
  const r = findStubLinks(root, { reviewed: loadReviewed(path.join(root, 'data', 'stub_link_reviewed.json')) });
  assert.deepStrictEqual(r.found, []);
});

test('全店舗一覧は誘導ページではなく現役の店舗ページへリンクする', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'store-index-links-'));
  fs.mkdirSync(path.join(root, 'stores'), { recursive: true });
  fs.writeFileSync(path.join(root, 'stores', 'J000000001.html'), renderRedirectStub('J000000002', '現役店'));
  fs.writeFileSync(path.join(root, 'stores', 'J000000003.html'), renderRedirectStub('J000000009', '移動先なし'));
  fs.writeFileSync(path.join(root, 'stores', 'J000000002.html'), '<!doctype html><h1>現役店</h1>');
  const pages = loadDetailPageSet(root);
  assert.strictEqual(buildHrefFor({ 'ホットペッパーID': 'J000000001', '店名': '旧スラグ店' }, pages), 'stores/J000000002.html');
  assert.strictEqual(buildHrefFor({ 'ホットペッパーID': 'J000000002', '店名': '現役店' }, pages), 'stores/J000000002.html');
  assert.strictEqual(buildHrefFor({ 'ホットペッパーID': 'J000000003', '店名': '検索対象店' }, pages), 'index.html#q=%E6%A4%9C%E7%B4%A2%E5%AF%BE%E8%B1%A1%E5%BA%97');
  assert.strictEqual(buildHrefFor({ '店名': '' }, loadDetailPageSet(path.join(root, 'missing'))), 'index.html#q=');
  fs.rmSync(root, { recursive: true, force: true });
});

test('トップのどの区画でも、誘導ページへのリンクは移り先へ付け替える（移り先が無いものは残す）', () => {
  const pages = { active: new Set(['lamian', 'J000000002']), redirects: new Map([['lamian-2', 'lamian'], ['old', 'missing']]) };
  const html = '<a class="tp-card" href="stores/lamian-2.html">店</a><a href="stores/old.html">店</a><a href="stores/J000000002.html">店</a>';
  const r = repointStubHrefs(html, pages);
  assert.strictEqual(r.count, 1);
  assert.strictEqual(r.html, html.replace('lamian-2', 'lamian'));
  assert.strictEqual(repointStubHrefs(r.html, pages).count, 0);
});
