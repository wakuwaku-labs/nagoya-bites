'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../scripts/post_second_to_x');
const W = require('../scripts/write_x_second');
const X = require('../scripts/lib/x_post');
const R = require('../scripts/x_post_retry');
const D = require('../scripts/x_post_days');
const H = require('../scripts/check_x_post_health');

const ROOT = path.resolve(__dirname, '..');
const DATE = '2026-12-22';
const SLUG = '2026-12-22-sakae-udon';
const env = { X_API_KEY: 'k', X_API_SECRET: 's', X_ACCESS_TOKEN: 't', X_ACCESS_TOKEN_SECRET: 'ts' };
const Q = '山本屋で待ち合わせ、と言われたらどの店に行く？';
const BODY = `${Q}\n\n「山本屋本店」と「山本屋総本家」は別の会社です。\n店の名前と住所まで伝えておくと迷いません。`;
const EV = ['「山本屋本店」と「山本屋総本家」は、名前は似ていますが別の会社です。'];
const HTML = `<html><body><article><h1>栄のうどん</h1><p>${EV[0]}</p><p>営業は11時から21時までです。</p></article></body></html>`;
const draftOf = (over = {}) => ({ version: 1, date: DATE, slug: SLUG, body: BODY, evidence: EV, ...over });
const at = (hm, date = DATE) => () => new Date(`${date}T${hm}:00+09:00`);
const second = (over = {}) => ({ kind: 'second', date: DATE, slug: `x-second-${DATE}`, article_slug: SLUG, status: 'posted', tweet_id: '1', posted_at: `${DATE}T03:00:10.000Z`, ...over });

function setup({ draft = draftOf(), posts = [], entry = {}, policy = {}, mainPolicy = {}, html = HTML } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-xs-'));
  for (const d of ['data/x_second_drafts', 'data/x_post_drafts', 'journal', 'docs']) fs.mkdirSync(path.join(root, d), { recursive: true });
  for (const f of ['data/selection_wording_policy.json', 'docs/x-second-prompt.md']) fs.copyFileSync(path.join(ROOT, f), path.join(root, f));
  const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/x_post_policy.json'), 'utf8'));
  Object.assign(p, { mode: 'live' }, mainPolicy);
  p.secondPost = { ...p.secondPost, enabled: true, since: '2026-12-22', slot: '12:00', until: '15:00', ...policy };
  X.writeJson('data/x_post_policy.json', p, root);
  X.writeJson('data/journal_published.json', { entries: [{ date: DATE, slug: SLUG, title: '栄のうどん', ...entry }] }, root);
  X.writeJson('data/x_post_log.json', { version: 1, posts }, root);
  if (draft) X.writeJson(`data/x_second_drafts/${DATE}.json`, draft, root);
  if (html) fs.writeFileSync(path.join(root, 'journal', `${SLUG}.html`), html);
  return root;
}
/** X の代わり。reply を関数にすると例外も投げられる */
function fakeX(reply = () => [201, { data: { id: '777' } }]) {
  const calls = [];
  const f = async (url, o) => { calls.push({ url, body: JSON.parse(o.body) }); const [status, body] = reply(); return { status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) }; };
  f.calls = calls; return f;
}
const okPull = () => ({ ok: true });
const go = (root, f, over = {}) => S.run({ root, env, live: true, now: at('12:01'), fetchImpl: f, pull: okPull, sleep: async () => {}, ...over });
const check = (over, ctx = {}) => {
  const root = setup();
  return S.checkSecond(draftOf(over), { entry: { slug: SLUG, title: '栄のうどん' }, policy: X.loadPolicy(root), root, articleText: X.htmlToText(HTML), ...ctx });
};
const has = (list, re) => assert.ok(list.some((x) => re.test(x)), `${re} が無い: ${list}`);

test('検査: ふつうの文面は通る。リンク・ドメイン・@・タグ・お願いは止める', () => {
  assert.deepStrictEqual(check({}), []);
  for (const [add, want] of [
    ['https://example.com/a', /has_link/], ['www.example', /has_link/], ['nagoya-bites.com', /has_link/], ['nagoya-bites．com', /has_link/], ['nagoya-bites . com', /has_link/],
    ['@abc', /has_mention/], ['＠abc', /has_mention/], ['#栄', /has_hashtag/], ['＃栄', /has_hashtag/],
    ['いいねして', /asks_for_reaction/], ['コメントで教えて', /asks_for_reaction/], ['プロフィールから', /asks_for_reaction/],
  ]) has(check({ body: `${BODY}\n${add}` }), want);
});

test('検査: 1行目の問いかけ・字数・根拠・数字・記事に無い名前', () => {
  has(check({ body: BODY.replace('？', '。') }), /first_line_not_question/);
  has(check({ body: 'どこに行く？' }), /length:/);
  has(check({ body: `${BODY}${'あ'.repeat(40)}` }), /length:/);
  has(check({ body: '' }), /body_empty/);
  has(check({ body: undefined }), /body_empty/);
  has(check({ slug: 'other' }), /slug_mismatch/);
  has(check({ evidence: [] }), /evidence_count/);
  has(check({ evidence: '文字列' }), /evidence_count/);
  has(check({ evidence: ['記事のどこにも書いていない引用です。'] }), /evidence_not_in_article/);
  has(check({ body: BODY.replace('店の名前と住所', '創業80年の店') }), /numbers_not_in_evidence/);
  has(check({ body: BODY.replace('山本屋総本家', '山田屋') }), /quoted_not_in_article:山田屋/);
  has(check({}, { mainBody: `${Q}\n\nほかの文。` }), /same_first_line_as_main/);
  assert.deepStrictEqual(S.checkSecond(null, {}), ['draft_missing']);
});

test('検査: 字数の境目（全角51〜80字）', () => {
  const lengthOf = (n) => check({ body: `${'あ'.repeat(9)}？\n${'い'.repeat(n - 10)}` }).some((x) => /^length:/.test(x));
  assert.deepStrictEqual([50, 51, 80, 81].map(lengthOf), [true, false, false, true]);
  assert.strictEqual(S.zenkaku('ab あ\nい'), 3);
});

test('既定は試運転: X に送らない', async () => {
  const f = fakeX(); const r = await S.run({ root: setup(), date: DATE, env, now: at('09:00'), fetchImpl: f });
  assert.strictEqual(r.code, 'dry_run'); assert.ok(!r.row); assert.strictEqual(f.calls.length, 0); assert.match(r.text, /#名古屋グルメ$/);
});

test('本番: 文だけを1回送り、記事と別の slug で台帳の行を返す', async () => {
  const f = fakeX(); const r = await go(setup(), f);
  assert.strictEqual(r.code, 'posted'); assert.strictEqual(f.calls.length, 1);
  assert.deepStrictEqual(Object.keys(f.calls[0].body), ['text']);
  assert.ok(!/https?:/.test(f.calls[0].body.text));
  assert.strictEqual(r.row.kind, 'second'); assert.strictEqual(r.row.slug, `x-second-${DATE}`); assert.strictEqual(r.row.article_slug, SLUG); assert.strictEqual(r.row.tweet_id, '777');
});

test('送らない: 時間の外・送信済み・不明の後・停止・取り下げ・文面なし・検査落ち', async () => {
  const cases = [
    [{}, { now: at('11:59') }, 'before_slot'], [{}, { now: at('15:01') }, 'window_passed'], [{}, { now: at('15:01'), wait: true }, 'window_passed'],
    [{ posts: [second()] }, {}, 'already_sent'], [{ posts: [second({ status: 'unknown' })] }, {}, 'already_sent'], [{ posts: [second({ status: 'duplicate' })] }, {}, 'already_sent'],
    [{ policy: { enabled: false } }, {}, 'off'], [{ policy: { since: '2026-12-23' } }, {}, 'off'], [{ mainPolicy: { mode: 'off' } }, {}, 'off'],
    [{ entry: { status: 'withdrawn' } }, {}, 'withdrawn'], [{ entry: { date: '2026-12-21' } }, {}, 'no_journal'], [{ draft: null }, {}, 'draft_missing'],
    [{ draft: draftOf({ body: `${BODY}\nhttps://a.jp` }) }, {}, 'blocked'], [{ html: null }, {}, 'article_html_missing'],
    [{}, { date: '2026-12-23' }, 'not_today'], [{}, { env: {} }, 'no_credentials'],
  ];
  for (const [s, o, want] of cases) { const f = fakeX(); const r = await go(setup(s), f, o); assert.strictEqual(r.code, want); assert.strictEqual(f.calls.length, 0, want); }
  // 前の日の行と、同じ日に失敗した行は妨げない
  for (const row of [second({ date: '2026-12-21' }), second({ status: 'failed' })]) assert.strictEqual((await go(setup({ posts: [row] }), fakeX())).code, 'posted');
});

test('待つ: 12:00 まで待ってから取り込み直し、止めた・送信済み・取り込めないなら送らない', async () => {
  const run = async (pullDo) => {
    const root = setup(); const f = fakeX(); let t = at('09:30')().getTime(); const slept = [];
    const r = await go(root, f, { wait: true, now: () => new Date(t), sleep: async (ms) => { slept.push(ms); t += ms; }, pull: () => pullDo(root) || { ok: true } });
    return { r, f, slept };
  };
  const ok = await run(() => {});
  assert.strictEqual(ok.r.code, 'posted'); assert.deepStrictEqual(ok.slept, [150 * 60000]);
  const edit = (rel, fn) => (root) => { const p = path.join(root, rel); const d = JSON.parse(fs.readFileSync(p, 'utf8')); fn(d); fs.writeFileSync(p, JSON.stringify(d)); };
  for (const [fn, want] of [
    [edit('data/x_post_policy.json', (d) => { d.secondPost.enabled = false; }), 'off'],
    [edit('data/x_post_log.json', (d) => { d.posts.push(second()); }), 'already_sent'],
    [edit('data/journal_published.json', (d) => { d.entries[0].status = 'withdrawn'; }), 'withdrawn'],
    [() => ({ ok: false }), 'pull_failed'],
  ]) { const x = await run(fn); assert.strictEqual(x.r.code, want); assert.strictEqual(x.f.calls.length, 0); }
});

test('応答: 断られたら失敗、5xx・通信の失敗・読めない応答は「不明」。どれも送り直さない', async () => {
  for (const [reply, status] of [
    [() => [402, { detail: 'credits' }], 'failed'], [() => [403, { detail: 'You are not allowed to create a Tweet with duplicate content.' }], 'duplicate'],
    [() => [503, {}], 'unknown'], [() => { throw new Error('socket'); }, 'unknown'], [() => [201, 'not json'], 'unknown'],
  ]) { const f = fakeX(reply); const r = await go(setup(), f); assert.strictEqual(r.row.status, status); assert.strictEqual(f.calls.length, 1); assert.strictEqual(r.ok, status === 'duplicate'); }
});

test('台帳: 最後の行の1つ前に入れ、同じ日は1行だけ。失敗の行は置き換える', () => {
  const main = (d) => ({ date: d, slug: `m-${d}`, status: 'posted' });
  const log = { version: 1, posts: [main('2026-12-20'), main('2026-12-21')] };
  const a = S.insertRow(log, second());
  assert.deepStrictEqual(a.posts.map((p) => p.slug), ['m-2026-12-20', `x-second-${DATE}`, 'm-2026-12-21']);
  assert.strictEqual(S.insertRow(a, second({ tweet_id: '2' })).posts.length, 3);
  const failed = S.insertRow(log, second({ status: 'failed' }));
  const fixed = S.insertRow(failed, second());
  assert.strictEqual(fixed.posts.length, 3); assert.strictEqual(fixed.posts[1].status, 'posted');
  assert.strictEqual(S.insertRow({ version: 1, posts: [] }, second()).posts.length, 1);
});

test('18:00 の投稿は止まらない: 投稿済みの判定・再送・1日の数え方・見張り', () => {
  const posts = [second({ tweet_id: '55' })];
  assert.strictEqual(X.alreadyPosted({ posts }, SLUG), false);
  const failed = { date: DATE, slug: SLUG, status: 'failed', error_class: 'payment', attempted_at: `${DATE}T09:00:00.000Z` };
  const policy = X.loadPolicy(setup());
  assert.notStrictEqual(R.eligibility({ policy, log: { posts: [...posts, failed] }, entry: { date: DATE, slug: SLUG }, date: DATE }).reason, 'daily_limit');
  const mainRow = { date: DATE, slug: SLUG, status: 'posted', tweet_id: '66', posted_at: `${DATE}T09:00:00.000Z` };
  const metrics = { snapshots: [{ at: `${DATE}T23:00:00.000Z`, posts: [{ id: '55', impressions: 30 }, { id: '66', impressions: 10 }] }] };
  const days = D.build({ log: { posts: [...posts, mainRow] }, metrics });
  const row = days.days.filter((d) => d.date === DATE);
  assert.strictEqual(row.length, 1); assert.strictEqual(row[0].impressions, 10); assert.strictEqual(row[0].second_impressions, 30);
  assert.strictEqual(days.summary.second_impressions_avg, 30); assert.strictEqual(days.summary.impressions_avg_success_days, 10);
  const draftPolicy = { draft: { generate: true, useInPost: true, alertAfterDays: 1 } };
  assert.strictEqual(H.draftUnused(draftPolicy, { posts: [second({ text_mode: 'second' })] }, '2026-12-01'), null);
});

test('見張り: 3日続けて出ない時だけ知らせる（今日の分・取り下げの日は数えない）', () => {
  const policy = { secondPost: { enabled: true, since: '2026-12-22', alertAfterDays: 3 } };
  const pub = (days, over = {}) => ({ entries: days.map((date) => ({ date, slug: `s-${date}`, ...(over[date] || {}) })) });
  const d3 = ['2026-12-22', '2026-12-23', '2026-12-24'];
  const p = H.secondUnsent(policy, pub(d3), { posts: [second({ status: 'failed', reason: 'http_402' })] }, '2026-12-25');
  assert.strictEqual(p.kind, 'second_unsent'); assert.match(p.reason, /http_402/); assert.match(p.reason, /記録なし/);
  assert.match(H.issueBody({ mode: 'live', today: '2026-12-25', problems: [p] }), /secondPost\.enabled/);
  assert.strictEqual(H.secondUnsent(policy, pub(d3), { posts: [] }, '2026-12-24'), null);
  assert.strictEqual(H.secondUnsent(policy, pub(d3), { posts: [second({ date: '2026-12-23' })] }, '2026-12-25'), null);
  assert.strictEqual(H.secondUnsent(policy, pub(d3, { '2026-12-23': { status: 'withdrawn' } }), { posts: [] }, '2026-12-25'), null);
  assert.strictEqual(H.secondUnsent({ secondPost: { ...policy.secondPost, enabled: false } }, pub(d3), { posts: [] }, '2026-12-25'), null);
  assert.strictEqual(H.secondUnsent({}, pub(d3), { posts: [] }, '2026-12-25'), null);
});

test('文面づくり: 通った文面だけ保存し、落ちたら理由を添えて1回だけ書き直す', async () => {
  const reply = (d) => ({ ok: true, out: JSON.stringify({ body: d.body, evidence: d.evidence }) });
  const bad = draftOf({ body: BODY.replace('？', '。') });
  const run = async (replies, args = {}, s = { draft: null }) => {
    const root = setup(s); const prompts = [];
    const r = await W.run({ date: DATE, claudeBin: 'x', ...args }, { root, now: at('09:10')(), call: async (_b, p) => { prompts.push(p); return replies[prompts.length - 1]; } });
    return { r, prompts, file: S.draftFile(DATE, root) };
  };
  const a = await run([reply(bad), reply(draftOf())]);
  assert.strictEqual(a.r.result, 'written'); assert.match(a.prompts[1], /first_line_not_question/);
  assert.strictEqual(JSON.parse(fs.readFileSync(a.file, 'utf8')).body, BODY);
  for (const [replies, want] of [[[reply(bad), reply(bad)], 'rejected'], [[{ ok: false, reason: 'timeout' }, { ok: false, reason: 'timeout' }], 'rejected'], [[{ ok: false, reason: 'auth' }], 'failed'], [[{ ok: true, out: 'ごめんなさい' }, { ok: true, out: '' }], 'rejected']]) {
    const x = await run(replies); assert.strictEqual(x.r.result, want); assert.ok(!fs.existsSync(x.file)); assert.strictEqual(x.prompts.length, replies.length);
  }
  const dry = await run([reply(draftOf())], { dryRun: true }); assert.strictEqual(dry.r.result, 'dry_run_ok'); assert.ok(!fs.existsSync(dry.file));
  assert.strictEqual((await run([], {}, {})).r.result, 'exists');
  assert.strictEqual((await run([], {}, { draft: null, policy: { enabled: false } })).r.result, 'off');
});

test('引数と、本物の設定・ワークフロー・毎朝の実行のつながり', () => {
  assert.throws(() => S.parseArgs(['--date', '12/22'])); assert.throws(() => S.parseArgs(['--x']));
  assert.deepStrictEqual(S.parseArgs(['--live', '--wait', '--out', 'r.json']), { live: true, wait: true, out: 'r.json' });
  const c = X.loadPolicy(ROOT).secondPost;
  assert.strictEqual(c.slot, '12:00'); assert.strictEqual(c.until, '15:00'); assert.ok(c.minChars < c.maxChars);
  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/x-second.yml'), 'utf8');
  assert.match(yml, /group: x-second\n/); assert.match(yml, /\[skip actions\]/); assert.match(yml, /default: 'true'/);
  const sh = fs.readFileSync(path.join(ROOT, 'scripts/run_journal_local.sh'), 'utf8');
  assert.ok(sh.indexOf('node scripts/write_x_second.js') > sh.indexOf('node scripts/write_x_draft.js'));
  assert.match(sh, /data\/x_second_drafts\/\$\{TODAY_JST\}\.json/);
});
