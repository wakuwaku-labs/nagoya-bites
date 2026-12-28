'use strict';
// SEO-162（Ondine #4003）: ネット予約を受けていない店のボタンに「予約」と書かない
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { reserveLabel, noNetReserve, VIEW_LABEL } = require('../scripts/lib/net_reserve');
const { addCorrectionLog } = require('../scripts/journal_correct');

const ROOT = path.join(__dirname, '..');

test('台帳に載っている店だけ言葉が変わり、ほかの店と ID の無い店は元のまま', () => {
  assert.strictEqual(reserveLabel('J001221057', '今すぐ予約'), VIEW_LABEL);
  assert.strictEqual(reserveLabel('j001221057', '今すぐ予約'), VIEW_LABEL);
  assert.strictEqual(reserveLabel('J999999999', '今すぐ予約'), '今すぐ予約');
  assert.strictEqual(reserveLabel(undefined, '予約はこちら'), '予約はこちら');
});

test('味噌煮込みの特集は、毎日の作り直しを通しても予約のボタンに戻らない', () => {
  const slug = 'nagoya-miso-nikomi-udon';
  const html = fs.readFileSync(path.join(ROOT, 'features', `${slug}.html`), 'utf8');
  const { applyToHtml } = require('../scripts/add_feature_top_cta');
  const next = applyToHtml(html, slug).next || html;
  for (const m of next.matchAll(/hotpepper\.jp\/str(J\d+)\/"[^>]*>([^<]*)<\/a>/g)) {
    if (noNetReserve(m[1])) assert.strictEqual(m[2], VIEW_LABEL, m[1]);
  }
  assert.ok(!next.includes('軒の詳細と予約はこちらから'));
});

test('訂正の履歴の日付は日本時間（深夜の訂正が前の日にならない）', () => {
  const out = addCorrectionLog('<article>x</article>', { at: '2026-12-28T15:50:07.000Z', kind: 'correction', summary: 's' });
  assert.ok(out.includes('datetime="2026-12-29">2026年12月29日'), out);
});
