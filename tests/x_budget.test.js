'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../scripts/x_budget');
const X = require('../scripts/lib/x_post');
const C = require('../scripts/lib/x_credits');
const S = require('../scripts/post_second_to_x');
const H = require('../scripts/check_x_post_health');
const K = require('../scripts/fetch_x_competitors');

const ROOT = path.resolve(__dirname, '..');
const DAY = 86400000;
const T = (s) => Date.parse(`${s}+09:00`);
const NOW = T('2027-01-10T09:30:00');
const env = { X_API_KEY: 'k', X_API_SECRET: 'secret-a' };
const policy = { burnWindowDays: 14, minMeasuredDays: 3, minHorizonDays: 7, releaseMarginDays: 2, urgentDays: 4 };
/** 1日 burn ドルずつ減って、今日 usd になる n+1 日分の記録 */
const line = (usd, burn, n = 5, now = NOW) => Array.from({ length: n + 1 }, (_, i) => ({ at: now - (n - i) * DAY, usd: usd + burn * (n - i) }));
const fc = (samples, over = {}) => B.forecast({ samples, nowMs: NOW, policy, ...over });
function api(usd, { token = 200, credits = 200 } = {}) {
  const calls = [];
  const f = async (url, o) => {
    calls.push({ url, method: o.method || 'GET' });
    const [status, body] = url === C.TOKEN_URL ? [token, { access_token: 'tok' }] : [credits, { data: { total_balance: usd } }];
    return { status, text: async () => JSON.stringify(body) };
  };
  f.calls = calls; return f;
}
function setup(budget = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-xb-'));
  fs.mkdirSync(path.join(root, 'data'));
  const p = X.loadPolicy(ROOT);
  X.writeJson('data/x_post_policy.json', { ...p, mode: 'live', budget: { ...p.budget, enabled: true, ...budget } }, root);
  return root;
}

test('見込み: 月末まで足りれば休まない・足りなければ休む（境目）', () => {
  // 1/10 から月末まで 22 日分
  assert.deepStrictEqual([fc(line(22, 1)).status, fc(line(22, 1)).hold, fc(line(22, 1)).days_needed], ['ok', false, 22]);
  const s = fc(line(21.5, 1));
  assert.deepStrictEqual([s.status, s.hold, s.limit, s.days_left, s.runs_out_on, s.urgent, s.burn_source], ['short', true, 'balance', 21, '2027-01-31', false, 'measured']);
  assert.strictEqual(fc(line(3.9, 1)).urgent, true);
  assert.strictEqual(fc(line(4, 1)).urgent, false);
  assert.strictEqual(fc(line(0, 1)).days_left, 0);
  // 足りない状態から戻すには 2 日の余裕が要る
  assert.strictEqual(fc(line(23, 1), { wasShort: true }).hold, true);
  assert.strictEqual(fc(line(24, 1), { wasShort: true }).hold, false);
});

test('見込み: 月末の日でも 7 日先まで見る。JST の日付で数える', () => {
  const now = T('2027-01-31T09:30:00');
  assert.strictEqual(B.forecast({ samples: line(6, 1, 5, now), nowMs: now, policy }).hold, true);
  assert.strictEqual(B.forecast({ samples: line(7, 1, 5, now), nowMs: now, policy }).hold, false);
  const early = T('2027-02-01T05:10:00'); // UTC ではまだ 1/31
  assert.strictEqual(B.forecast({ samples: line(40, 1, 5, early), nowMs: early, policy }).days_needed, 28);
});

test('減り方: 買い足した区間は数えない・短いうちは見積もり・見積もりも無ければ測るだけ', () => {
  const o = { nowMs: NOW, windowDays: 14, minDays: 3 };
  const top = [{ at: NOW - 5 * DAY, usd: 5 }, { at: NOW - 3 * DAY, usd: 3 }, { at: NOW - 2 * DAY, usd: 27 }, { at: NOW, usd: 25 }];
  assert.strictEqual(B.dailyBurn(top, o), 1);
  assert.strictEqual(B.dailyBurn(line(5, 1, 2), o), null);
  assert.strictEqual(B.dailyBurn(line(5, 0), o), null);
  assert.strictEqual(B.dailyBurn([], o), null);
  const one = [{ at: NOW, usd: 10 }];
  assert.deepStrictEqual(fc(one), { status: 'measuring', hold: false });
  const e = fc(one, { config: { dailyUsd: 1 } });
  assert.deepStrictEqual([e.status, e.days_left, e.burn_source], ['short', 10, 'estimate']);
});

test('月の上限額: 切り替わりの日まで足りるかを見る', () => {
  assert.deepStrictEqual(B.cycleOf('2027-01-13', 14), { start: '2026-12-14', next: '2027-01-14' });
  assert.deepStrictEqual(B.cycleOf('2027-01-14', 14), { start: '2027-01-14', next: '2027-02-14' });
  assert.deepStrictEqual(B.cycleOf('2026-12-20', 14), { start: '2026-12-14', next: '2027-01-14' });
  // 残高は十分。12/14 から約 27 日 × $1 使った見込みなので、上限 28 なら約 1 日しか残らず、切り替わりまでの 4 日に足りない
  const c = (capUsd) => fc(line(100, 1), { config: { capUsd, cycleDay: 14 } });
  assert.deepStrictEqual([c(28).status, c(28).limit, c(28).urgent], ['short', 'cap', true]);
  assert.strictEqual(c(40).status, 'ok');
  assert.match(B.issueOf(c(28)).body, /Spending limit/);
});

test('設定: 壊れた値は使わない', () => {
  const none = { capUsd: null, cycleDay: null, dailyUsd: null };
  for (const raw of [undefined, '', 'x', 'null', '{"capUsd":-1,"cycleDay":31,"dailyUsd":"1"}']) assert.deepStrictEqual(B.parseConfig(raw), none);
  assert.deepStrictEqual(B.parseConfig('{"capUsd":9,"cycleDay":14,"dailyUsd":0.5}'), { capUsd: 9, cycleDay: 14, dailyUsd: 0.5 });
});

test('残高の記録は暗号化し、別の鍵・壊れた値では空から始める', () => {
  const v = [{ at: 1, usd: 12.34 }];
  const t = B.seal(v, 'a');
  assert.deepStrictEqual(B.unseal(t, 'a'), v);
  for (const [x, k] of [[t, 'b'], ['zz', 'a'], [null, 'a'], [B.seal({}, 'a'), 'a']]) assert.deepStrictEqual(B.unseal(x, k), []);
});

test('実行: 記録がたまり、金額はどこにも出ない。投稿の窓口は呼ばない', async () => {
  const root = setup();
  const f = api(0);
  let out;
  for (let i = 5; i >= 0; i--) out = await B.run({ root, env, write: true, now: new Date(NOW - i * DAY), fetchImpl: api(9.8765 + i) });
  assert.deepStrictEqual([out.status, out.days_left, out.burn_source], ['short', 9, 'measured']);
  const raw = fs.readFileSync(path.join(root, B.REL), 'utf8');
  assert.ok(!/9\.87|usd|balance"?\s*:/i.test(raw.replace(/"history_enc": "[^"]+"/, '')), raw);
  assert.ok(!/\$|ドル/.test(JSON.stringify(B.issueOf(out))));
  await B.run({ root, env, now: new Date(NOW), fetchImpl: f });
  assert.deepStrictEqual(f.calls, [{ url: C.TOKEN_URL, method: 'POST' }, { url: C.CREDITS_URL, method: 'GET' }]);
});

test('実行: 読めない日は休まず、前の記録と最後に読めた時刻を残す', async () => {
  const root = setup();
  await B.run({ root, env, write: true, now: new Date(NOW - DAY), fetchImpl: api(5) });
  const before = B.read(root);
  for (const [f, re] of [[api(1, { token: 403 }), /^token:http_403/], [api(1, { credits: 500 }), /^credits:http_500/], [api('x'), /no_balance/], [async () => { throw new Error('secret-a'); }, /^token:network$/]]) {
    const r = await B.run({ root, env, write: true, now: new Date(NOW), fetchImpl: f });
    assert.deepStrictEqual([r.status, r.hold, r.last_ok_at, r.history_enc], ['unknown', false, before.last_ok_at, before.history_enc]);
    assert.match(r.reason, re);
    assert.strictEqual(B.issueOf(r), null);
  }
  assert.strictEqual((await B.run({ root, env: {}, now: new Date(NOW), fetchImpl: api(1) })).reason, 'no_credentials');
  assert.strictEqual((await B.run({ root: setup({ enabled: false }), env, now: new Date(NOW), fetchImpl: api(1) })).status, 'off');
});

test('休む印は今日の見込みだけに効く', () => {
  const root = setup();
  assert.strictEqual(B.holdToday(root, '2027-01-10'), false);
  X.writeJson(B.REL, { date: '2027-01-10', hold: true }, root);
  assert.strictEqual(B.holdToday(root, '2027-01-10'), true);
  assert.strictEqual(B.holdToday(root, '2027-01-11'), false);
  const off = setup({ enabled: false });
  X.writeJson(B.REL, { date: '2027-01-10', hold: true }, off);
  assert.strictEqual(B.holdToday(off, '2027-01-10'), false);
});

test('昼の2本目: 足りない見込みの日は X を呼ばずに休みを記録し、足りる日は今までどおり先へ進む', async () => {
  const root = setup();
  const date = '2027-01-10';
  X.writeJson('data/journal_published.json', { entries: [] }, root);
  const never = async () => { throw new Error('X を呼んだ'); };
  const go = () => S.run({ root, env, live: true, now: () => new Date(T(`${date}T12:01:00`)), fetchImpl: never });
  assert.strictEqual((await go()).code, 'no_journal');
  X.writeJson(B.REL, { date, hold: true }, root);
  const r = await go();
  assert.deepStrictEqual([r.ok, r.code, r.row.status, r.row.kind], [true, 'budget_hold', 'held', 'second']);
  const main = { date: '2027-01-09', slug: 'm', status: 'posted' };
  const once = S.insertRow({ posts: [main] }, r.row);
  const twice = S.insertRow(once, r.row);
  assert.deepStrictEqual(twice.posts.map((p) => p.status), ['held', 'posted']);
  // 休んだ後に枠が戻れば、その日のうちなら出せる
  assert.strictEqual(S.sentToday(twice, date), false);
  assert.ok(X.isSidePost(r.row));
});

test('競合の数字の取得: 足りない見込みの日は X を呼ばない', async () => {
  const root = setup();
  fs.copyFileSync(path.join(ROOT, 'data/x_competitors_config.json'), path.join(root, 'data/x_competitors_config.json'));
  X.writeJson(B.REL, { date: '2027-01-10', hold: true }, root);
  let calls = 0;
  const fetchImpl = async () => { calls++; return { status: 500, text: async () => '{}' }; };
  const keys = { ...env, X_ACCESS_TOKEN: 't', X_ACCESS_TOKEN_SECRET: 'u' };
  const r = await K.run({ root, env: keys, fetchImpl, now: new Date(NOW), log() {} });
  assert.deepStrictEqual([r.result, calls], ['budget', 0]);
  await K.run({ root, env: keys, fetchImpl, now: new Date(NOW + DAY), log() {} });
  assert.ok(calls > 0);
});

test('見張り: 休んだ日は「昼の投稿が出ていない」に数えない。48時間読めなければ知らせる', () => {
  const p = X.loadPolicy(ROOT);
  const days = ['2027-01-07', '2027-01-08', '2027-01-09'];
  const pub = { entries: days.map((date) => ({ date, slug: date })) };
  const held = days.map((date) => ({ kind: 'second', date, status: 'held' }));
  assert.strictEqual(H.secondUnsent(p, pub, { posts: held }, '2027-01-10'), null);
  assert.ok(H.secondUnsent(p, pub, { posts: [] }, '2027-01-10'));
  const c = { budget: { enabled: true, since: '2027-01-02', staleHours: 48 } };
  const ok = (h) => ({ last_ok_at: new Date(NOW - h * 3600000).toISOString() });
  assert.strictEqual(H.budgetStale(c, ok(47), new Date(NOW)), null);
  const bad = H.budgetStale(c, { ...ok(49), reason: 'token:http_403' }, new Date(NOW));
  assert.match(H.issueBody({ today: '2027-01-10', problems: [bad] }), /http_403[\s\S]*投稿はふだんどおり/);
  assert.ok(H.budgetStale(c, {}, new Date(NOW)));
  assert.strictEqual(H.budgetStale(c, {}, new Date(T('2027-01-03T09:00:00'))), null);
  assert.strictEqual(H.budgetStale({}, {}, new Date(NOW)), null);
});

test('ワークフロー: 記事の公開でも動き、昼の投稿より前に済む。鍵の名前がそろっている', () => {
  const y = fs.readFileSync(path.join(ROOT, '.github/workflows/x-budget.yml'), 'utf8');
  assert.match(y, /paths: \['data\/journal_published\.json'\]/);
  for (const k of ['X_API_KEY', 'X_API_SECRET', 'X_BUDGET_CONFIG']) assert.ok(y.includes(`secrets.${k} `));
  assert.match(y, /x_budget\.js --write/);
  assert.strictEqual(X.loadPolicy(ROOT).budget.enabled, true);
});
