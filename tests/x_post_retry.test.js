'use strict';
// Ondine #3697: 利用上限で失敗した日の出し直しと、投稿できた日の記録。X には通信しない
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const X = require('../scripts/lib/x_post');
const R = require('../scripts/x_post_retry');
const D = require('../scripts/x_post_days');
const { run: post } = require('../scripts/post_journal_to_x');

const REAL_ROOT = path.resolve(__dirname, '..');
const policy = X.loadPolicy(REAL_ROOT);
const entry = { slug: '2026-12-15-test', date: '2026-12-15', title: '中川区の街仲食堂を読む', published_at: '2026-12-15T09:00:00+09:00' };
const ENV = { X_API_KEY: 'k', X_API_SECRET: 's', X_ACCESS_TOKEN: 't', X_ACCESS_TOKEN_SECRET: 'ts' };
const SLOT = '2026-12-15T18:00:00+09:00';
const CAP = { status: 403, body: { detail: 'Your monthly spend cap has been reached.', title: 'Forbidden' } };
const OK = { status: 201, body: { data: { id: '999' } } };

function fixture(extra = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xretry-'));
  fs.mkdirSync(path.join(root, 'data'));
  fs.mkdirSync(path.join(root, 'journal'));
  fs.writeFileSync(path.join(root, 'data/x_post_policy.json'), JSON.stringify({ ...policy, mode: 'live', livePage: { attempts: 1, intervalSeconds: 0 }, ...extra }));
  fs.copyFileSync(path.join(REAL_ROOT, 'data/selection_wording_policy.json'), path.join(root, 'data/selection_wording_policy.json'));
  fs.writeFileSync(path.join(root, 'data/journal_published.json'), JSON.stringify({ entries: [entry] }));
  fs.writeFileSync(path.join(root, `journal/${entry.slug}.html`), `<html><body><h1>${entry.title}</h1></body></html>`);
  return root;
}

/** 送信の応答を順に返す fetch */
function fakeFetch(root, answers) {
  const sent = [];
  const fn = async (url, opts = {}) => {
    if (url.startsWith('https://api.x.com/2/tweets')) {
      const a = answers[Math.min(sent.length, answers.length - 1)];
      sent.push(JSON.parse(opts.body));
      return { status: a.status, text: async () => JSON.stringify(a.body), headers: new Map() };
    }
    const html = fs.readFileSync(path.join(root, `journal/${entry.slug}.html`), 'utf8');
    return { status: 200, text: async () => html, headers: { get: () => 'text/html' } };
  };
  fn.sent = sent;
  return fn;
}

function clock(iso) {
  let t = Date.parse(iso);
  return { now: () => new Date(t), sleep: async (ms) => { t += ms; } };
}

async function failOnce(root, answer = CAP) {
  await post({}, { root, env: ENV, fetchImpl: fakeFetch(root, [answer]), now: new Date(SLOT) });
}
const rows = (root) => X.readLog(root).posts;
const retry = (root, f, extra = {}) => R.run({ root, ...clock(SLOT), pull: () => ({ ok: true }), env: ENV, fetchImpl: f, log: () => {}, ...extra });

test('上限で失敗した日は、戻った回に1回だけ出して、失敗の記録を残す', async () => {
  const root = fixture();
  await failOnce(root);
  const f = fakeFetch(root, [CAP, CAP, OK]); // 1回目の出し直しは長いポストとスレッドの両方が断られる
  const r = await retry(root, f);
  assert.strictEqual(r.result, 'posted');
  assert.strictEqual(rows(root).length, 1);
  assert.strictEqual(rows(root)[0].status, 'posted');
  assert.strictEqual(rows(root)[0].retry, true);
  assert.strictEqual(rows(root)[0].failures[0].error_class, 'payment');
  // もう一度呼んでも送らない
  const f2 = fakeFetch(root, [OK]);
  assert.strictEqual((await retry(root, f2)).reason, 'already_posted');
  assert.strictEqual(f2.sent.length, 0);
});

test('上限が戻らなければ決めた回数で終わり、翌日は送らない', async () => {
  const root = fixture();
  await failOnce(root);
  const r = await retry(root, fakeFetch(root, [CAP]));
  assert.strictEqual(r.result, 'gave_up');
  assert.strictEqual(r.attempts, policy.retry.times.length);
  assert.strictEqual(rows(root)[0].status, 'failed');
  const f = fakeFetch(root, [OK]);
  assert.strictEqual((await retry(root, f, clock('2026-12-16T01:00:00+09:00'))).result, 'skipped');
  assert.strictEqual(f.sent.length, 0);
});

test('上限以外の失敗・停止中・今日すでに1本出ている・取り込み失敗のときは送らない', async () => {
  let root = fixture();
  await failOnce(root, { status: 401, body: { title: 'Unauthorized' } });
  assert.strictEqual((await retry(root, fakeFetch(root, [OK]))).reason, 'not_limit:auth');

  root = fixture({ retry: { ...policy.retry, enabled: false } });
  await failOnce(root);
  assert.strictEqual((await retry(root, fakeFetch(root, [OK]))).reason, 'disabled');

  root = fixture();
  await failOnce(root);
  const log = X.readLog(root);
  log.posts.push({ date: '2026-12-09', slug: 'old', status: 'posted', posted_at: '2026-12-15T10:00:00Z' });
  X.writeJson(X.LOG_REL, log, root);
  assert.strictEqual((await retry(root, fakeFetch(root, [OK]))).reason, 'daily_limit');

  root = fixture();
  await failOnce(root);
  const f = fakeFetch(root, [OK]);
  assert.strictEqual((await retry(root, f, { pull: () => ({ ok: false }) })).result, 'gave_up');
  assert.strictEqual(f.sent.length, 0);
});

test('投稿できた日と出なかった日を分け、表示回数は出た日だけに付ける', () => {
  const out = D.build({
    since: '2026-12-10', now: new Date('2026-12-14T12:00:00Z'),
    log: { posts: [
      { date: '2026-12-10', status: 'posted', posted_at: '2026-12-10T09:00:00Z', tweet_id: '1', thread: { replies: [{ tweet_id: '2' }] } },
      { date: '2026-12-11', status: 'failed', error_class: 'payment' },
      { date: '2026-12-12', status: 'posted', posted_at: '2026-12-12T12:00:00Z', failures: [{ error_class: 'payment' }] },
      { date: '2026-12-09', status: 'posted', posted_at: '2026-12-10T10:00:00Z', tweet_id: '3' },
      { date: '2026-12-13', status: 'posted', posted_at: '2026-12-14T09:00:00Z' },
    ] },
    metrics: { snapshots: [
      { posts: [{ id: '1', created_at: '2026-12-10T09:00:00Z', impressions: 1 }] },
      { posts: [{ id: '1', created_at: '2026-12-10T09:00:00Z', impressions: 30 }, { id: '2', created_at: '2026-12-10T09:00:05Z', impressions: 10 }, { id: '3', impressions: 500 }] },
    ] },
  });
  assert.deepStrictEqual(out.days.map((d) => d.outcome), ['posted', 'failed', 'recovered', 'late']);
  assert.strictEqual(out.days[0].impressions, 40);
  assert.strictEqual(out.days[2].impressions, null);
  assert.strictEqual(out.summary.success_days, 2);
  assert.strictEqual(out.summary.missed_days, 2);
  assert.strictEqual(out.summary.impressions_avg_success_days, 40);
});

test('workflow: 失敗したときだけ出し直しと知らせが動き、同時に1つの組を使う', () => {
  const y = fs.readFileSync(path.join(REAL_ROOT, '.github/workflows/x-post.yml'), 'utf8');
  assert.match(y, /exit: \$\{\{ steps\.post\.outputs\.exit \}\}/);
  assert.match(y, /gh workflow run x-post-watchdog\.yml/);
  assert.match(y, /node scripts\/x_post_retry\.js/);
  assert.strictEqual((y.match(/group: x-post/g) || []).length, 2);
  // 出し直しが失敗で終わっても、台帳の保存と知らせは動く
  assert.strictEqual((y.split('node scripts/x_post_retry.js')[1].match(/if: \$\{\{ !cancelled\(\) \}\}/g) || []).length, 2);
});
