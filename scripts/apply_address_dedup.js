'use strict';
/**
 * 住所の二重表記を data/stores.json と生成済みの店舗ページ・トップへ反映する（FB-004）。
 * build.js は Hot Pepper API キーが無いと全件を作り直せないため、既存の出力へ決定的に当てる。
 * 冪等。使い方: node scripts/apply_address_dedup.js [--check]
 */
const fs = require('fs');
const path = require('path');
const { dedupAddress } = require('./lib/address_dedup');
const root = path.join(__dirname, '..');
const check = process.argv.includes('--check');
const file = path.join(root, 'data', 'stores.json');
const raw = fs.readFileSync(file, 'utf8');
const stores = JSON.parse(raw);
const changes = [];
for (const s of stores) {
  const before = s['住所'];
  if (typeof before !== 'string') continue;
  const after = dedupAddress(before);
  if (after !== before) { changes.push({ id: s['ホットペッパーID'] || s.id, name: s['店名'], before, after }); s['住所'] = after; }
}
changes.forEach((c) => console.log(`${c.name}: ${c.before} → ${c.after}`));
console.log(`二重の住所: ${changes.length}件`);
if (check) process.exit(changes.length ? 1 : 0);
if (!changes.length) process.exit(0);
const indent = raw.startsWith('[\n') ? 2 : 0;
fs.writeFileSync(file, JSON.stringify(stores, null, indent || undefined) + (raw.endsWith('\n') ? '\n' : ''));
const targets = [path.join(root, 'index.html')];
for (const c of changes) if (c.id) targets.push(path.join(root, 'stores', `${c.id}.html`));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
for (const t of targets) {
  if (!fs.existsSync(t)) continue;
  let h = fs.readFileSync(t, 'utf8'); const o = h;
  for (const c of changes) {
    for (const [a, b] of [[c.before, c.after], [esc(c.before), esc(c.after)], [encodeURIComponent(c.before), encodeURIComponent(c.after)], [JSON.stringify(c.before).slice(1, -1), JSON.stringify(c.after).slice(1, -1)]]) h = h.split(a).join(b);
  }
  if (h !== o) { fs.writeFileSync(t, h); console.log('更新:', path.relative(root, t)); }
}
