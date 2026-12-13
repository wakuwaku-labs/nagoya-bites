'use strict';
// SNS-003: X 自動投稿の文面づくり・検査・投稿（scripts/lib/x_post.js・scripts/post_journal_to_x.js）。
// 計画書 docs/x-auto-posting-plan-2026-10.md。X には通信しない（fetch は差し替える）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const X = require('../scripts/lib/x_post');
const { run, effectiveMode } = require('../scripts/post_journal_to_x');

const REAL_ROOT = path.resolve(__dirname, '..');
const policy = X.loadPolicy(REAL_ROOT);
const entry = { slug: '2026-10-12-nakagawa-test', date: '2026-10-12', title: '中川区「なかがわ 街仲食堂」開店、おむすび550円と3時間営業を業界人が読む', published_at: '2026-10-12T08:00:00+09:00' };

test('X の数え方: 英数字=1・日本語=2・URL は長さに関係なく23', () => {
  assert.strictEqual(X.weightedLength('abc'), 3);
  assert.strictEqual(X.weightedLength('名古屋'), 6);
  assert.strictEqual(X.weightedLength('https://nagoya-bites.com/journal/' + 'a'.repeat(200) + '.html'), 23);
  assert.strictEqual(X.weightedLength('見て https://example.com/x'), 2 + 2 + 1 + 23);
});

test('OAuth 1.0a の署名が X（旧 Twitter）の公式の例と一致する', () => {
  const header = X.oauthHeader({
    method: 'POST', url: 'https://api.twitter.com/1.1/statuses/update.json',
    params: { include_entities: 'true', status: 'Hello Ladies + Gentlemen, a signed OAuth request!' },
    consumerKey: 'xvz1evFS4wEEPTGEFPHBog', consumerSecret: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw',
    token: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb', tokenSecret: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE',
    nonce: 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg', timestamp: 1318622958,
  });
  assert.match(header, /oauth_signature="hCtSmYh%2BiHYCEqBWrE7C7hYmtUk%3D"/);
  assert.ok(!/include_entities|status=/.test(header), '署名に使った値はヘッダーに出さない');
});

test('定型の文面: UTM 付きリンク・地名のハッシュタグ・「業界人が読む」の置き換え', () => {
  const b = X.buildTemplatePost(entry, policy);
  assert.ok(b.ok);
  assert.ok(b.text.includes('?utm_source=x&utm_medium=social&utm_campaign=2026-10-12-nakagawa-test'));
  assert.deepStrictEqual(b.hashtags, ['#名古屋グルメ']);
  assert.ok(!b.text.includes('業界人'));
  assert.ok(b.text.includes('3時間営業を読む'));
  assert.deepStrictEqual(X.wordingViolations(b.text, REAL_ROOT), []);
});

test('地名は長い語から照合し、「」の中の店名は数えない', () => {
  assert.strictEqual(X.areaHashtag('名東区に新店', policy), '#名東区');
  assert.strictEqual(X.areaHashtag('新栄町「ちひろ菓子店」', policy), '#新栄');
  assert.strictEqual(X.areaHashtag('「栄寿司」が開店', policy), null);
});

test('長すぎる題名は、ハッシュタグ→見出しの順に削り、題名は切らない。それでも超えれば送らない', () => {
  const long = { ...entry, title: 'あ'.repeat(120) };
  const b = X.buildTemplatePost(long, policy);
  assert.ok(b.ok);
  assert.ok(b.text.includes('あ'.repeat(120)));
  assert.ok(b.weighted <= 280);
  assert.strictEqual(X.buildTemplatePost({ ...entry, title: 'あ'.repeat(140) }, policy).reason, 'too_long');
});

test('文面の数字は記事の本文にあるものだけ（全角・桁区切りはそろえて比べる）', () => {
  const article = '飲み放題3,500円、おむすび５５０円、11時〜14時';
  assert.deepStrictEqual(X.numbersMissingFromArticle('飲み放題3500円とおむすび550円', article), []);
  assert.deepStrictEqual(X.numbersMissingFromArticle('ランチ999円 https://x.com/1234 #名古屋2026', article), ['999']);
  assert.deepStrictEqual(X.numbersMissingFromArticle('35円', article), ['35']);
});

test('検査: 言い方・リンク先・UTM・重複を見る', () => {
  const b = X.buildTemplatePost(entry, policy);
  const articleText = entry.title;
  const ok = X.validatePost(b.text, { entry, policy, articleText, root: REAL_ROOT });
  assert.deepStrictEqual(ok, []);
  assert.ok(X.validatePost(b.text + ' 業界人', { entry, policy, articleText, root: REAL_ROOT }).some((f) => f.startsWith('wording:')));
  assert.ok(X.validatePost(b.text.replace('utm_source=x', 'utm_source=tw'), { entry, policy, articleText, root: REAL_ROOT }).includes('utm_missing'));
  assert.ok(X.validatePost(b.text.replace('nakagawa-test.html', 'other.html'), { entry, policy, articleText, root: REAL_ROOT }).includes('url_not_article'));
  assert.ok(X.validatePost(b.text, { entry, policy, articleText, root: REAL_ROOT, recentTexts: [b.text] }).includes('duplicate_recent'));
});

test('X の失敗の分類', () => {
  assert.strictEqual(X.classifyError(403, { detail: 'You are not allowed to create a Tweet with duplicate content.' }), 'duplicate');
  assert.strictEqual(X.classifyError(401, { title: 'Unauthorized' }), 'auth');
  assert.strictEqual(X.classifyError(403, { title: 'Forbidden' }), 'forbidden');
  assert.strictEqual(X.classifyError(402, {}), 'payment');
  assert.strictEqual(X.classifyError(403, { detail: 'Your account does not have enough credits' }), 'payment');
  assert.strictEqual(X.classifyError(429, {}), 'rate');
  assert.strictEqual(X.classifyError(503, ''), 'server');
});

test('mode: off は何もしない・--dry-run は live でも送らない・--force-live は dry-run でも送る', () => {
  assert.strictEqual(effectiveMode('off', { forceLive: true }), 'off');
  assert.strictEqual(effectiveMode('live', { dryRun: true }), 'dry-run');
  assert.strictEqual(effectiveMode('dry-run', { forceLive: true }), 'live');
  assert.strictEqual(effectiveMode('dry-run', {}), 'dry-run');
  assert.strictEqual(effectiveMode('unknown', {}), 'dry-run');
});

// ── run() を仮のリポジトリで通す ──────────────────────────────────────
function fixture({ mode = 'live', withEntry = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xpost-'));
  fs.mkdirSync(path.join(root, 'data'));
  fs.mkdirSync(path.join(root, 'journal'));
  fs.writeFileSync(path.join(root, 'data/x_post_policy.json'), JSON.stringify({ ...policy, mode, livePage: { attempts: 2, intervalSeconds: 0 } }));
  fs.copyFileSync(path.join(REAL_ROOT, 'data/selection_wording_policy.json'), path.join(root, 'data/selection_wording_policy.json'));
  fs.writeFileSync(path.join(root, 'data/journal_published.json'), JSON.stringify({ entries: withEntry ? [entry] : [] }));
  fs.writeFileSync(path.join(root, `journal/${entry.slug}.html`), `<html><head><meta property="og:image" content="https://img.example/a.jpg"></head><body><h1>${entry.title}</h1></body></html>`);
  return root;
}

function fakeFetch({ page = 200, tweet = { status: 201, body: { data: { id: '123', text: 'x' } } } } = {}) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url.startsWith('https://api.x.com/2/tweets')) {
      return { status: tweet.status, text: async () => JSON.stringify(tweet.body), headers: new Map() };
    }
    if (url.startsWith('https://img.example/')) {
      return { status: 200, headers: { get: () => 'image/jpeg' }, body: null };
    }
    const html = fs.readFileSync(path.join(fn.root, `journal/${entry.slug}.html`), 'utf8');
    return { status: page, text: async () => html, headers: { get: () => 'text/html' } };
  };
  fn.calls = calls;
  return fn;
}

const ENV = { X_API_KEY: 'k', X_API_SECRET: 's', X_ACCESS_TOKEN: 't', X_ACCESS_TOKEN_SECRET: 'ts' };
const NOW = new Date('2026-10-12T03:00:00Z');

test('live: 投稿して台帳と心拍を書き、2回目は送らない', async () => {
  const root = fixture();
  const f = fakeFetch(); f.root = root;
  const r = await run({}, { root, env: ENV, fetchImpl: f, now: NOW });
  assert.strictEqual(r.result, 'posted');
  assert.strictEqual(r.tweetId, '123');
  const post = f.calls.find((c) => c.url.startsWith('https://api.x.com'));
  assert.match(post.opts.headers.authorization, /^OAuth /);
  assert.strictEqual(JSON.parse(post.opts.body).text, r.text);
  const log = JSON.parse(fs.readFileSync(path.join(root, 'data/x_post_log.json'), 'utf8'));
  assert.strictEqual(log.posts[0].status, 'posted');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(root, 'data/x_post_health.json'), 'utf8')).last_run.result, 'posted');

  const f2 = fakeFetch(); f2.root = root;
  const r2 = await run({}, { root, env: ENV, fetchImpl: f2, now: NOW });
  assert.strictEqual(r2.result, 'already_posted');
  assert.strictEqual(f2.calls.length, 0);
});

test('dry-run: X に送らず、台帳も心拍も書かない', async () => {
  const root = fixture({ mode: 'dry-run' });
  const f = fakeFetch(); f.root = root;
  const r = await run({}, { root, env: ENV, fetchImpl: f, now: NOW });
  assert.strictEqual(r.result, 'dry_run_ok');
  assert.ok(!f.calls.some((c) => c.url.startsWith('https://api.x.com')));
  assert.ok(!fs.existsSync(path.join(root, 'data/x_post_log.json')));
  assert.ok(!fs.existsSync(path.join(root, 'data/x_post_health.json')));
});

test('ジャーナルが無い日は送らず、何も書かない', async () => {
  const root = fixture({ withEntry: false });
  const f = fakeFetch(); f.root = root;
  const r = await run({}, { root, env: ENV, fetchImpl: f, now: NOW });
  assert.strictEqual(r.result, 'no_journal');
  assert.strictEqual(f.calls.length, 0);
  assert.ok(!fs.existsSync(path.join(root, 'data/x_post_health.json')));
});

test('本番の記事がまだ出ていなければ送らず、次の回に回す', async () => {
  const root = fixture();
  const f = fakeFetch({ page: 404 }); f.root = root;
  const r = await run({}, { root, env: ENV, fetchImpl: f, now: NOW });
  assert.strictEqual(r.result, 'page_not_live');
  assert.strictEqual(r.exitCode, 0);
  assert.ok(!f.calls.some((c) => c.url.startsWith('https://api.x.com')));
});

test('鍵が無い・401 は失敗として理由を残し、X の重複は届いた印として扱う', async () => {
  let root = fixture();
  let f = fakeFetch(); f.root = root;
  let r = await run({}, { root, env: {}, fetchImpl: f, now: NOW });
  assert.strictEqual(r.result, 'failed');
  assert.strictEqual(r.reason, 'no_credentials');

  root = fixture();
  f = fakeFetch({ tweet: { status: 401, body: { title: 'Unauthorized' } } }); f.root = root;
  r = await run({}, { root, env: ENV, fetchImpl: f, now: NOW });
  assert.strictEqual(r.errorClass, 'auth');
  assert.strictEqual(r.exitCode, 1);
  const health = JSON.parse(fs.readFileSync(path.join(root, 'data/x_post_health.json'), 'utf8'));
  assert.strictEqual(health.last_run.error_class, 'auth');

  root = fixture();
  f = fakeFetch({ tweet: { status: 403, body: { detail: 'You are not allowed to create a Tweet with duplicate content.' } } }); f.root = root;
  r = await run({}, { root, env: ENV, fetchImpl: f, now: NOW });
  assert.strictEqual(r.result, 'duplicate');
  const f2 = fakeFetch(); f2.root = root;
  assert.strictEqual((await run({}, { root, env: ENV, fetchImpl: f2, now: NOW })).result, 'already_posted');
});

test('失敗の行は同じ記事の最新1行だけ残す', async () => {
  const root = fixture();
  for (let i = 0; i < 3; i++) {
    const f = fakeFetch({ tweet: { status: 503, body: 'down' } }); f.root = root;
    await run({}, { root, env: ENV, fetchImpl: f, now: NOW });
  }
  const log = JSON.parse(fs.readFileSync(path.join(root, 'data/x_post_log.json'), 'utf8'));
  assert.strictEqual(log.posts.length, 1);
  assert.strictEqual(log.posts[0].error_class, 'server');
});

// ── 見張り役（scripts/check_x_post_health.js）──────────────────────────
const { check } = require('../scripts/check_x_post_health');

function watchFixture({ mode = 'live', posts = [], health = null, liveSince = null }) {
  const root = fixture({ mode });
  const pol = JSON.parse(fs.readFileSync(path.join(root, 'data/x_post_policy.json'), 'utf8'));
  fs.writeFileSync(path.join(root, 'data/x_post_policy.json'), JSON.stringify({ ...pol, liveSince }));
  fs.writeFileSync(path.join(root, 'data/x_post_log.json'), JSON.stringify({ posts }));
  if (health) fs.writeFileSync(path.join(root, 'data/x_post_health.json'), JSON.stringify({ last_run: health }));
  return root;
}

test('見張り役: live でないときは鳴らさない', () => {
  const r = check({ root: watchFixture({ mode: 'dry-run' }), now: new Date('2026-10-12T12:00:00Z') });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.status, 'not_live');
});

test('見張り役: 猶予の間は鳴らさず、過ぎても投稿が無ければ鳴らす。投稿済みなら鳴らさない', () => {
  const early = check({ root: watchFixture({}), now: new Date('2026-10-12T01:00:00Z') }); // 公開から2時間
  assert.strictEqual(early.ok, true);
  // 投稿枠 18:00 の前と直後は、公開から6時間を過ぎていても鳴らさない（ADR 0088）
  assert.strictEqual(check({ root: watchFixture({}), now: new Date('2026-10-12T08:30:00Z') }).ok, true); // 17:30 JST
  assert.strictEqual(check({ root: watchFixture({}), now: new Date('2026-10-12T14:30:00Z') }).ok, true); // 23:30 JST
  const late = check({ root: watchFixture({ liveSince: '2026-10-12' }), now: new Date('2026-10-12T15:30:00Z') }); // 翌日 0:30 JST＝枠から6時間半
  assert.strictEqual(late.ok, false);
  assert.strictEqual(late.problems[0].kind, 'missing_post');
  const posted = check({ root: watchFixture({ posts: [{ slug: entry.slug, status: 'posted' }] }), now: new Date('2026-10-12T12:00:00Z') });
  assert.strictEqual(posted.ok, true);
});

test('見張り役: 鍵の失効などは猶予を待たずに鳴らし、直し方を本文に書く。試運転中の記事は数えない', () => {
  const r = check({
    root: watchFixture({ posts: [{ slug: entry.slug, status: 'failed', error_class: 'auth', reason: 'http_401' }] }),
    now: new Date('2026-10-11T23:30:00Z'),
  });
  assert.strictEqual(r.problems[0].kind, 'human_action');
  assert.match(require('../scripts/check_x_post_health').issueBody(r), /Access Token を作り直し/);
  const before = check({ root: watchFixture({ liveSince: '2026-10-13' }), now: new Date('2026-10-12T12:00:00Z') });
  assert.strictEqual(before.ok, true);
});

test('鍵の登録状況は値を出さずに「登録済み・空・形が違う」だけを返す', () => {
  const { credentialStatus, summaryMarkdown } = require('../scripts/post_journal_to_x.js');
  const st = credentialStatus({ X_API_KEY: 'abcDEF123', X_API_SECRET: '  ', X_ACCESS_TOKEN: 'not-a-token!', X_ACCESS_TOKEN_SECRET: 'zzz' });
  assert.deepStrictEqual(st, { X_API_KEY: 'set', X_API_SECRET: 'empty', X_ACCESS_TOKEN: 'bad_format', X_ACCESS_TOKEN_SECRET: 'set' });
  assert.strictEqual(credentialStatus({ X_ACCESS_TOKEN: '1234567890-AbCdEf123' }).X_ACCESS_TOKEN, 'set');
  const md = summaryMarkdown({ mode: 'dry-run', result: 'dry_run_ok', credentials: st });
  assert.ok(md.includes('X_API_SECRET=空（未登録）'));
  assert.ok(!md.includes('abcDEF123') && !md.includes('zzz'));
});

test('Access Token を別の名前に貼った・同じ値を2つに貼った・記号まじりの値を、値を出さずに見分ける', () => {
  const { credentialStatus, summaryMarkdown } = require('../scripts/post_journal_to_x.js');
  const st = credentialStatus({ X_API_KEY: '1234567890-AbCdEf123', X_API_SECRET: 'abc_def-ghi', X_ACCESS_TOKEN: 'abcDEF123', X_ACCESS_TOKEN_SECRET: 'zzz' });
  assert.deepStrictEqual(st, { X_API_KEY: 'looks_access_token', X_API_SECRET: 'bad_format', X_ACCESS_TOKEN: 'bad_format', X_ACCESS_TOKEN_SECRET: 'set' });
  const dup = credentialStatus({ X_API_KEY: 'sameValue1', X_API_SECRET: 'other2', X_ACCESS_TOKEN: '1-Abc', X_ACCESS_TOKEN_SECRET: ' sameValue1 ' });
  assert.strictEqual(dup.X_API_KEY, 'duplicate');
  assert.strictEqual(dup.X_ACCESS_TOKEN_SECRET, 'duplicate');
  assert.strictEqual(dup.X_API_SECRET, 'set');
  assert.strictEqual(dup.X_ACCESS_TOKEN, 'set');
  const md = summaryMarkdown({ mode: 'dry-run', result: 'dry_run_ok', credentials: st });
  assert.ok(md.includes('X_API_KEY=Access Token の値が入っている疑い'));
  assert.ok(!md.includes('1234567890') && !md.includes('abc_def'));
});

test('形が合わない鍵は、値を出さずに長さ・ハイフン・記号の種類だけを Summary に出す', () => {
  const { credentialShape, summaryMarkdown } = require('../scripts/post_journal_to_x.js');
  assert.strictEqual(credentialShape('1234567890-AbCd'), '長さ 15・ハイフン 1 個（11 文字目）・先頭の数字 10 桁・英数字以外: なし');
  assert.strictEqual(credentialShape(' abc_d e\n'), '長さ 7・ハイフンなし・先頭の数字 0 桁・英数字以外: 「_」空白・前後に空白・改行あり（読むときに外している）');
  const md = summaryMarkdown({ mode: 'dry-run', result: 'dry_run_ok', credentials: { X_API_KEY: 'set', X_API_SECRET: 'set', X_ACCESS_TOKEN: 'bad_format', X_ACCESS_TOKEN_SECRET: 'set' }, credentialShapes: { X_ACCESS_TOKEN: credentialShape('secretValue_1') } });
  assert.ok(md.includes('X_ACCESS_TOKEN の形: 長さ 13'));
  assert.ok(!md.includes('secretValue'));
});

// ── URL あり／なしの実験（docs/decisions/0058・既定オフ）────────────────────
function withExperiment(root, cfg) {
  const f = path.join(root, 'data/x_post_policy.json');
  const pol = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (cfg === undefined) delete pol.urlExperiment; else pol.urlExperiment = cfg;
  fs.writeFileSync(f, JSON.stringify(pol));
}

test('実験: 本物の設定は 2026-11-08〜11-21 だけ有効（期間の外は自動でオフ）。2 日分の割り当てに URL あり・なしの両方が出る', () => {
  const real = JSON.parse(fs.readFileSync(path.join(REAL_ROOT, 'data/x_post_policy.json'), 'utf8'));
  assert.strictEqual(real.urlExperiment.enabled, true);
  assert.strictEqual(real.urlExperiment.since, '2026-11-08');
  assert.strictEqual(real.urlExperiment.until, '2026-11-21');
  assert.strictEqual(X.urlVariantFor('2026-11-07', real), null);
  assert.strictEqual(X.urlVariantFor('2026-11-22', real), null);
  assert.strictEqual(X.urlVariantFor('2026-12-31', real), null);
  const all = [];
  for (let d = 8; d <= 21; d++) all.push(X.urlVariantFor(`2026-11-${String(d).padStart(2, '0')}`, real).url_variant);
  assert.ok(all.includes('url') && all.includes('no_url'), all.join());
  console.log('割り当て:', all.map((v, i) => `11-${8 + i}=${v}`).join(' '));
});

test('実験: オフ・設定なし・期間外では出力が完全に同じ（URL 必須のまま）', async () => {
  const outs = [];
  for (const cfg of [undefined, { enabled: false, id: 'e', noUrlShare: 1 }, { enabled: true, id: 'e', noUrlShare: 1, since: '2027-01-01' }]) {
    const root = fixture({ mode: 'dry-run' });
    withExperiment(root, cfg);
    const f = fakeFetch(); f.root = root;
    outs.push(JSON.stringify(await run({}, { root, env: ENV, fetchImpl: f, now: NOW })));
  }
  assert.strictEqual(outs[0], outs[1]);
  assert.strictEqual(outs[0], outs[2]);
  assert.ok(!outs[0].includes('experiment'));
  assert.ok(/https:\/\/nagoya-bites\.com\/journal\//.test(JSON.parse(outs[0]).text));
});

test('実験: 割り当ては日付と ID から決まり（再実行で同じ）、share 0 と 1 の端を守る', () => {
  const pol = { urlExperiment: { enabled: true, id: 'exp-a', noUrlShare: 0.5 } };
  const days = Array.from({ length: 60 }, (_, i) => `2026-11-${String((i % 28) + 1).padStart(2, '0')}-${i}`);
  const a = days.map((d) => X.urlVariantFor(d, pol).url_variant);
  assert.deepStrictEqual(a, days.map((d) => X.urlVariantFor(d, pol).url_variant));
  const n = a.filter((v) => v === 'no_url').length;
  assert.ok(n > 15 && n < 45, `偏りすぎ: ${n}/60`);
  assert.strictEqual(X.urlVariantFor('2026-11-08', pol).experiment, 'exp-a');
  assert.ok(days.every((d) => X.urlVariantFor(d, { urlExperiment: { enabled: true, id: 'x', noUrlShare: 0 } }).url_variant === 'url'));
  assert.ok(days.every((d) => X.urlVariantFor(d, { urlExperiment: { enabled: true, id: 'x', noUrlShare: 1 } }).url_variant === 'no_url'));
  assert.strictEqual(X.urlVariantFor('2026-11-08', { urlExperiment: { enabled: true, id: 'x', until: '2026-11-01' } }), null);
});

test('実験: validatePost は allowNoUrl のときだけ URL なしを許し、他の検査（数字・言い方・重複・リンク先）は通す', () => {
  const root = REAL_ROOT;
  const b = X.buildTemplatePost(entry, policy);
  const body = X.stripUrl(b.text);
  assert.ok(!/https?:/.test(body));
  const art = `${entry.title} 2026 10 12`;
  assert.deepStrictEqual(X.validatePost(body, { entry, policy, articleText: art, root }), ['url_count:0']);
  assert.deepStrictEqual(X.validatePost(body, { entry, policy, articleText: art, root, allowNoUrl: true }), []);
  assert.deepStrictEqual(X.validatePost(`${body} 999円`, { entry, policy, articleText: art, root, allowNoUrl: true }), ['numbers_not_in_article:999']);
  assert.ok(X.validatePost(body, { entry, policy, articleText: art, root, allowNoUrl: true, recentTexts: [body] }).includes('duplicate_recent'));
  assert.ok(X.validatePost('あ'.repeat(200), { entry, policy, articleText: art, root, allowNoUrl: true }).some((f) => f.startsWith('too_long')));
  // 他の記事へのリンクは allowNoUrl でも落とす／URL が 2 本は落とす（URL ありの検査は変えない）
  assert.ok(X.validatePost(`${body}\nhttps://example.com/x`, { entry, policy, articleText: art, root, allowNoUrl: true }).includes('url_not_article'));
  assert.ok(X.validatePost(`${b.text}\n${b.text}`, { entry, policy, articleText: art, root, allowNoUrl: true }).some((f) => f.startsWith('url_count:2')));
});

test('実験オン: no_url の日は本文からリンクを外して投稿し、台帳に experiment・url_variant が付く。URL ありの日は今までと同じ', async () => {
  const cfg = { enabled: true, id: 'exp-t', noUrlShare: 1 };
  const root = fixture(); withExperiment(root, cfg);
  const f = fakeFetch(); f.root = root;
  const r = await run({}, { root, env: ENV, fetchImpl: f, now: NOW });
  assert.strictEqual(r.result, 'posted');
  assert.ok(!/https?:/.test(r.text));
  const sent = JSON.parse(f.calls.find((c) => c.url.startsWith('https://api.x.com')).opts.body).text;
  assert.strictEqual(sent, r.text);
  const row = JSON.parse(fs.readFileSync(path.join(root, 'data/x_post_log.json'), 'utf8')).posts[0];
  assert.deepStrictEqual([row.experiment, row.url_variant, row.status], ['exp-t', 'no_url', 'posted']);

  const root2 = fixture(); withExperiment(root2, { ...cfg, noUrlShare: 0 });
  const f2 = fakeFetch(); f2.root = root2;
  const r2 = await run({}, { root: root2, env: ENV, fetchImpl: f2, now: NOW });
  assert.ok(/https:\/\/nagoya-bites\.com\/journal\//.test(r2.text));
  const row2 = JSON.parse(fs.readFileSync(path.join(root2, 'data/x_post_log.json'), 'utf8')).posts[0];
  assert.deepStrictEqual([row2.experiment, row2.url_variant], ['exp-t', 'url']);
  // 二重投稿防止: 2 回目は送らない
  const f3 = fakeFetch(); f3.root = root;
  assert.strictEqual((await run({}, { root, env: ENV, fetchImpl: f3, now: NOW })).result, 'already_posted');
  assert.strictEqual(f3.calls.length, 0);
});

test('実験の dry-run（本物の期間設定）: 11-08 は URL なし・11-10 は URL あり。X には送らず台帳も書かない', async () => {
  const real = JSON.parse(fs.readFileSync(path.join(REAL_ROOT, 'data/x_post_policy.json'), 'utf8'));
  const root = fixture({ mode: 'dry-run' });
  withExperiment(root, real.urlExperiment);
  const mk = (date) => ({ ...entry, slug: `${date}-nakagawa-test`, date });
  const es = [mk('2026-11-08'), mk('2026-11-10')];
  fs.writeFileSync(path.join(root, 'data/journal_published.json'), JSON.stringify({ entries: es }));
  for (const e of es) fs.copyFileSync(path.join(root, `journal/${entry.slug}.html`), path.join(root, `journal/${e.slug}.html`));
  const got = {};
  for (const e of es) {
    const f = fakeFetch(); f.root = root;
    // 記事ページの確認は偽物が entry.slug のファイルを返す
    const r = await run({ date: e.date }, { root, env: ENV, fetchImpl: f, now: new Date(`${e.date}T03:00:00Z`) });
    assert.strictEqual(r.result, 'dry_run_ok', JSON.stringify(r));
    assert.ok(!f.calls.some((c) => c.url.startsWith('https://api.x.com')));
    got[e.date] = [r.experiment.url_variant, /https?:/.test(r.text)];
  }
  console.log('dry-run:', JSON.stringify(got));
  assert.deepStrictEqual(got['2026-11-08'], ['no_url', false]);
  assert.deepStrictEqual(got['2026-11-10'], ['url', true]);
  assert.ok(!fs.existsSync(path.join(root, 'data/x_post_log.json')));
});

// ── 出し直し（--extra-long）は「先に消してから出す」（Ondine #2690）──────────────
function extraLongFixture() {
  const root = fixture();
  const sentence = '街仲食堂のおむすびは具が大きく、朝から夜まで続けて開いています。';
  fs.writeFileSync(path.join(root, `journal/${entry.slug}.html`), `<html><head><meta property="og:image" content="https://img.example/a.jpg"></head><body><h1>${entry.title}</h1><p>${sentence}</p></body></html>`);
  fs.mkdirSync(path.join(root, 'data/x_post_drafts'));
  const type = Object.keys((policy.draft || {}).types || {})[0];
  fs.writeFileSync(path.join(root, `data/x_post_drafts/2026-10-12-long.json`), JSON.stringify({
    version: 1, date: '2026-10-12', slug: entry.slug, type,
    body: '街仲食堂のおむすびは具が大きく、朝から夜まで続けて開いています。',
    evidence: [sentence], replies: ['街仲食堂のおむすびは具が大きく、朝から夜まで続けて開いています。'],
  }));
  fs.writeFileSync(path.join(root, 'data/x_post_log.json'), JSON.stringify({ version: 1, posts: [
    { date: '2026-10-12', slug: entry.slug, status: 'posted', tweet_id: '1111111111', text: '短い投稿' },
  ] }));
  return root;
}
const readLogOf = (root) => JSON.parse(fs.readFileSync(path.join(root, 'data/x_post_log.json'), 'utf8'));

test('出し直し: 消すのが 402 で失敗したら、新しい投稿を送らず終了コード1・台帳は未削除のまま・原因は payment', async () => {
  const root = extraLongFixture();
  const f = fakeFetch({ tweet: { status: 402, body: { title: 'CreditsDepleted', detail: 'credits depleted' } } }); f.root = root;
  const r = await run({ extraLong: true }, { root, env: ENV, fetchImpl: f, now: NOW });
  assert.strictEqual(r.result, 'failed', JSON.stringify(r));
  assert.strictEqual(r.exitCode, 1);
  assert.strictEqual(r.errorClass, 'payment');
  const apiCalls = f.calls.filter((c) => c.url.startsWith('https://api.x.com'));
  assert.ok(apiCalls.length >= 1 && apiCalls.every((c) => c.opts.method === 'DELETE'), '送ったのは削除だけ（POST なし）');
  assert.ok(!readLogOf(root).posts[0].deleted_at);
});

test('出し直し: 消せたときだけ長いポストを送り、消した行に deleted_at が付く', async () => {
  const root = extraLongFixture();
  const calls = [];
  const f = async (url, opts = {}) => {
    calls.push({ url, method: opts.method });
    if (url.startsWith('https://api.x.com/2/tweets/')) return { status: 200, text: async () => JSON.stringify({ data: { deleted: true } }), headers: new Map() };
    if (url.startsWith('https://api.x.com/2/tweets')) return { status: 201, text: async () => JSON.stringify({ data: { id: '999' } }), headers: new Map() };
    if (url.startsWith('https://img.example/')) return { status: 200, headers: { get: () => 'image/jpeg' }, body: null };
    return { status: 200, text: async () => fs.readFileSync(path.join(root, `journal/${entry.slug}.html`), 'utf8'), headers: { get: () => 'text/html' } };
  };
  const r = await run({ extraLong: true }, { root, env: ENV, fetchImpl: f, now: NOW });
  assert.strictEqual(r.result, 'posted', JSON.stringify(r));
  const api = calls.filter((c) => c.url.startsWith('https://api.x.com'));
  assert.deepStrictEqual(api.map((c) => c.method), ['DELETE', 'POST']);
  assert.ok(readLogOf(root).posts.find((p) => p.tweet_id === '1111111111').deleted_at);
});
