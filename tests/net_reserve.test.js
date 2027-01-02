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

// ── Ondine #4223 ──

const R = require('../scripts/lib/net_reserve');
const C = require('../scripts/check_hotpepper_net_reserve');

const NONE_ID = Object.keys(R.loadLedger().stores)[0];

test('ページの判定: 受付なしの欄があって予約のボタンが無いときだけ「受けない」', () => {
  const refused = '<p class="noReserveText">現在ネット予約を受け付けていません</p>';
  const button = '<button class="seatConfirmReserveBtn jscOpenReserveModalTrigger">';
  assert.strictEqual(R.classifyReservePage(refused), 'none');
  assert.strictEqual(R.classifyReservePage(refused.replace('ネット', '通常')), 'none');
  assert.strictEqual(R.classifyReservePage(button), 'ok');
  assert.strictEqual(R.classifyReservePage(refused + button), 'unknown');
  assert.strictEqual(R.classifyReservePage('<html>エラー</html>'), 'unknown');
  assert.strictEqual(R.classifyReservePage('<h1 class="shopName">店</h1>'), 'none');
});

test('台帳の更新: 受付を始めた店は外し、判定できない回は前の記録を残す', () => {
  const ledger = { stores: {}, reservable: {} };
  C.applyResult(ledger, 'J000000001', 'none', '2027-01-02');
  C.applyResult(ledger, 'J000000001', 'unknown', '2027-01-03');
  C.applyResult(ledger, 'J000000001', 'gone', '2027-01-03');
  assert.deepStrictEqual(ledger.stores, { J000000001: '2027-01-02' });
  C.applyResult(ledger, 'J000000001', 'ok', '2027-01-04');
  assert.deepStrictEqual(ledger, { stores: {}, reservable: { J000000001: 1 } });
  // ページが消えた店は、受け付けていた店でも「予約」と書かない
  C.applyResult(ledger, 'J000000001', 'gone', '2027-01-05');
  assert.deepStrictEqual(ledger, { stores: { J000000001: '2027-01-05' }, reservable: {} });
});

test('検査が止まったら知らせる', () => {
  const now = new Date('2027-01-10T00:00:00Z');
  assert.strictEqual(C.healthProblems({ lastRun: { at: '2027-01-09T00:00:00Z' } }, now).length, 0);
  assert.strictEqual(C.healthProblems({ lastRun: { at: '2027-01-01T00:00:00Z' } }, now).length, 1);
  assert.strictEqual(C.healthProblems({}, now).length, 1);
});

test('書き出し済みのリンク: 受けない店だけ「予約」を外す（矢印・アフィリエイト・aria-label も）', () => {
  const none = (id) => id === 'J000000001';
  const a = (id, text, extra = '') => `<a class="x" href="https://www.hotpepper.jp/str${id}/"${extra}>${text}</a>`;
  assert.strictEqual(R.relabelHtml(a('J000000001', '予約はこちら →'), none), a('J000000001', 'ホットペッパーで見る →'));
  assert.strictEqual(R.relabelHtml(a('J000000001', '予約・空席確認', ' aria-label="Aを予約"'), none), a('J000000001', 'ホットペッパーで見る', ' aria-label="ホットペッパーで見る"'));
  assert.ok(R.relabelHtml('<a href="https://ck.jp/?vc_url=https%3A%2F%2Fwww.hotpepper.jp%2FstrJ000000001%2F">今すぐ予約</a>', none).includes('>ホットペッパーで見る<'));
  assert.strictEqual(R.relabelHtml(a('J000000002', '今すぐ予約'), none), a('J000000002', '今すぐ予約'));
  assert.strictEqual(R.relabelHtml(a('J000000001', '店の公式情報'), none), a('J000000001', '店の公式情報'));
});

test('店舗ページ: ネット予約を受けない店は、帯・リンク欄・構造化データで「予約」と言わない', () => {
  const { renderStorePage } = require('../gen-store-pages.js');
  const s = { '店名': 'テスト店', 'ジャンル': '居酒屋', 'エリア': '栄', '都道府県': '愛知県', 'ホットペッパーID': NONE_ID };
  const html = renderStorePage(s, 'no-net', [], []);
  assert.ok(html.includes('>ホットペッパーで見る</a>'));
  assert.ok(!html.includes('ホットペッパーで予約'));
  assert.ok(!html.includes('acceptsReservations'));
  assert.ok(!html.includes('<h2>予約・'));
});

test('作り直されない古い店のページ: 見出し・構造化データ・読み上げ名からも「予約」を外す', () => {
  const old = '<meta name="description" content="栄の居酒屋。予約・地図・口コミを1ページで確認できます。">{"url": "x",\n    "acceptsReservations": true,\n    "a": 1}<h2>予約・情報を確認</h2><div class="nb-action-bar" role="region" aria-label="店の予約・電話・地図">';
  const next = R.relabelStorePage(old);
  assert.ok(!next.includes('予約'), next);
  assert.ok(!next.includes('acceptsReservations'));
});

test('食べログのボタンは「予約」と書かない。出典の記事の題は変えない', () => {
  const button = '<a class="store-link" href="https://tabelog.com/aichi/A2301/1/" target="_blank">食べログで詳細・予約を確認</a>';
  assert.ok(R.relabelTabelog(button).endsWith('>食べログで見る</a>'));
  const source = '<a href="https://tabelog.com/matome/658/">食べログ「名古屋市内の予約が難しいお店」まとめ</a>';
  assert.strictEqual(R.relabelTabelog(source), source);
});

test('毎日の自動実行は全店を開く（受付を止めた店を翌日には拾う）', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'external-links.yml'), 'utf8');
  assert.match(yml, /check_hotpepper_net_reserve\.js --all --write/);
});
