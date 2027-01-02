#!/usr/bin/env node
'use strict';
/**
 * scripts/apply_net_reserve_labels.js — 公開ページのボタンから、ネット予約を受けない店の「予約」を外す（Ondine #4223）
 *   node scripts/apply_net_reserve_labels.js          # 書き換える（冪等）
 *   node scripts/apply_net_reserve_labels.js --check  # 残っていれば exit 1
 */
const fs = require('fs');
const { relabelHtml, relabelTabelog, relabelStorePage, noNetReserve } = require('./lib/net_reserve');
const { listPublishedPages } = require('./lib/published_pages');

const check = process.argv.includes('--check');
const changed = [];
for (const p of listPublishedPages()) {
  const html = fs.readFileSync(p.abs, 'utf8');
  const store = /^stores\/([^/]+)\.html$/.exec(p.rel);
  let next = relabelTabelog(relabelHtml(html));
  if (store && noNetReserve(store[1])) next = relabelStorePage(next);
  // 食べログだけの古い店のページも、見出しなどから「予約」を外す
  else if (store && relabelTabelog(html) !== html) next = relabelStorePage(next, '食べログ');
  if (next === html) continue;
  changed.push(p.rel);
  if (!check) fs.writeFileSync(p.abs, next);
}
console.log(`${check ? '「予約」が残っているページ' : '言葉を直したページ'}: ${changed.length}件`);
if (check && changed.length) {
  changed.slice(0, 20).forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
