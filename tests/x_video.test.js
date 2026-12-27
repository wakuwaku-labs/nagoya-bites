'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const V = require('../scripts/post_video_to_x');
const P = require('../scripts/x_video_package');
const R = require('../scripts/x_post_retry');
const D = require('../scripts/x_post_days');
const H = require('../scripts/check_x_post_health');

const ROOT = path.resolve(__dirname, '..');
const env = { X_API_KEY: 'k', X_API_SECRET: 's', X_ACCESS_TOKEN: 't', X_ACCESS_TOKEN_SECRET: 'ts' };
const TEXT = '栄の寿司店の話。\n\n#名古屋グルメ';
const NOON = () => new Date('2026-12-22T03:00:00Z');
const noSleep = async () => {};

/** 荷物と、台帳だけを持つ仮の作業フォルダ */
function setup({ text = TEXT, size = 5000, posts = [], madeWithAi = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-xv-'));
  const dir = path.join(root, 'pkg');
  fs.mkdirSync(dir); fs.mkdirSync(path.join(root, 'data'));
  fs.copyFileSync(path.join(ROOT, 'data/selection_wording_policy.json'), path.join(root, 'data/selection_wording_policy.json'));
  fs.writeFileSync(path.join(root, 'data/x_post_log.json'), JSON.stringify({ version: 1, posts }));
  const video = Buffer.alloc(size, 7); video.write('ftyp', 4, 'latin1');
  fs.writeFileSync(path.join(dir, V.FILES.video), video);
  fs.writeFileSync(path.join(dir, V.FILES.text), text);
  const m = JSON.stringify(V.buildManifest({ dir, slug: 'midori', madeWithAi }));
  fs.writeFileSync(path.join(dir, V.FILES.manifest), m);
  return { root, dir, slug: 'midori', pkg: V.sha256(m), env, now: NOON, sleep: noSleep, videoSha: V.sha256(video) };
}

/** X の代わり。step ごとに応答を差し替えられる */
function fakeX(over = {}) {
  const calls = [];
  const res = (status, body) => ({ status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  const f = async (url, o) => {
    const step = url.endsWith('/initialize') ? 'init' : url.endsWith('/append') ? 'append' : url.endsWith('/finalize') ? 'finalize' : url.includes('command=STATUS') ? 'status' : 'tweet';
    const n = calls.filter((c) => c.step === step).length;
    calls.push({ step, url, o });
    if (over[step]) { const r = over[step](n); if (r) return res(...r); }
    return {
      init: () => res(200, { data: { id: '900' } }), append: () => res(200, {}),
      finalize: () => res(200, { data: { id: '900', processing_info: { state: 'pending', check_after_secs: 1 } } }),
      status: () => res(200, { data: { processing_info: { state: 'succeeded' } } }),
      tweet: () => res(201, { data: { id: '777' } }),
    }[step]();
  };
  f.calls = calls; f.count = (s) => calls.filter((c) => c.step === s).length;
  return f;
}
const live = { live: true, approval: '130' };

test('既定は試運転: X に何も送らず、台帳の行も作らない', async () => {
  const s = setup(); const f = fakeX();
  const r = await V.run({ ...s, fetchImpl: f });
  assert.strictEqual(r.code, 'dry_run'); assert.ok(r.ok); assert.ok(!r.row); assert.strictEqual(f.calls.length, 0);
  assert.ok(!JSON.stringify(r).includes('寿司'), '公開のログに文面を出さない');
  assert.strictEqual((await V.run({ ...s, env: {}, fetchImpl: f })).code, 'no_credentials');
});

test('本番: 分割して上げ、処理が終わってから1回だけ投稿する', async () => {
  const s = setup({ size: V.CHUNK + 5000 }); const f = fakeX();
  const r = await V.run({ ...s, ...live, fetchImpl: f });
  assert.strictEqual(r.code, 'posted');
  assert.deepStrictEqual(f.calls.map((c) => c.step), ['init', 'append', 'append', 'finalize', 'status', 'tweet']);
  assert.strictEqual(JSON.parse(f.calls[0].o.body).total_bytes, V.CHUNK + 5000);
  assert.strictEqual(f.calls[2].o.body.get('segment_index'), '1');
  assert.strictEqual(f.calls[1].o.body.get('media').size + f.calls[2].o.body.get('media').size, V.CHUNK + 5000);
  assert.deepStrictEqual(JSON.parse(f.calls[5].o.body), { text: TEXT, media: { media_ids: ['900'] } });
  assert.strictEqual(r.row.kind, 'video'); assert.strictEqual(r.row.slug, 'video-midori'); assert.strictEqual(r.row.tweet_id, '777');
  assert.strictEqual(r.row.date, '2026-12-22'); assert.strictEqual(r.row.approval, '130');
});

test('AI ラベルは荷物の指定のとおりに付く', async () => {
  const f = fakeX();
  await V.run({ ...setup({ madeWithAi: true }), ...live, fetchImpl: f });
  assert.strictEqual(JSON.parse(f.calls.at(-1).o.body).made_with_ai, true);
});

test('承認の番号が無い・毎日の投稿の時間帯なら送らない', async () => {
  const s = setup(); const f = fakeX();
  assert.strictEqual((await V.run({ ...s, live: true, fetchImpl: f })).code, 'no_approval');
  assert.strictEqual((await V.run({ ...s, live: true, approval: 'OK', fetchImpl: f })).code, 'no_approval');
  assert.strictEqual((await V.run({ ...s, ...live, now: () => new Date('2026-12-22T09:00:00Z'), fetchImpl: f })).code, 'daily_slot');
  assert.strictEqual(f.calls.length, 0);
  assert.ok(!V.inDailySlot(new Date('2026-12-22T08:49:00Z'))); assert.ok(V.inDailySlot(new Date('2026-12-22T08:50:00Z')));
  assert.ok(!V.inDailySlot(new Date('2026-12-22T09:20:00Z')));
});

test('荷物の中身がハッシュと違えば送らない', async () => {
  for (const [file, want] of [[V.FILES.text, 'text_mismatch'], [V.FILES.video, 'video_mismatch'], [V.FILES.manifest, 'package_mismatch']]) {
    const s = setup(); const f = fakeX();
    fs.appendFileSync(path.join(s.dir, file), ' ');
    const r = await V.run({ ...s, ...live, fetchImpl: f });
    assert.strictEqual(r.code, 'bad_package'); assert.ok(r.issues.includes(want), `${file}: ${r.issues}`); assert.strictEqual(f.calls.length, 0);
  }
  const s = setup();
  assert.deepStrictEqual(V.packageIssues({ ...s, slug: 'other' }), ['slug_mismatch']);
  assert.deepStrictEqual(V.packageIssues({ ...s, slug: '../x' }), ['bad_slug']);
  assert.deepStrictEqual(V.packageIssues({ ...s, dir: '/nonexistent' }), ['unreadable:ENOENT']);
});

test('文面: リンク・空・長すぎは止める', () => {
  const issues = (text) => V.packageIssues(setup({ text }));
  assert.deepStrictEqual(issues('見て https://example.com/a'), ['has_link']);
  assert.deepStrictEqual(issues('詳しくは nagoya-bites.com で'), ['has_link']);
  assert.deepStrictEqual(issues(' \n'), ['empty_text']);
  assert.deepStrictEqual(issues('あ'.repeat(2001)), ['text_too_long']);
  assert.deepStrictEqual(issues('営業は11時〜21時（L.O.20:30）。10/31オープン、3,630円'), []);
});

test('台帳: 投稿済み・届いたか不明なら送らない。名前を変えても同じ動画は止める。失敗の後は出し直せる', async () => {
  for (const [row, want] of [
    [{ slug: 'video-midori', status: 'posted' }, 'already_posted'], [{ slug: 'video-midori', status: 'unknown' }, 'unknown_before'],
    [{ slug: 'video-midori', status: 'failed' }, 'dry_run'],
  ]) assert.strictEqual((await V.run({ ...setup({ posts: [{ kind: 'video', ...row }] }), fetchImpl: fakeX() })).code, want);
  const { videoSha } = setup();
  assert.strictEqual((await V.run({ ...setup({ posts: [{ kind: 'video', slug: 'video-old', status: 'posted', video_sha256: videoSha }] }), fetchImpl: fakeX() })).code, 'already_posted');
});

test('アップロードの失敗: 投稿せずに止まり、台帳の失敗の行に文面を入れない', async () => {
  const cap = fakeX({ init: () => [403, { detail: 'Your monthly spend cap has been reached.' }] });
  const r = await V.run({ ...setup(), ...live, fetchImpl: cap });
  assert.strictEqual(r.code, 'upload_failed'); assert.strictEqual(r.kind, 'payment'); assert.strictEqual(cap.count('tweet'), 0);
  assert.strictEqual(r.row.status, 'failed'); assert.ok(!('text' in r.row));
  const bad = fakeX({ status: () => [200, { data: { processing_info: { state: 'failed', error: { name: 'InvalidMedia' } } } }] });
  const r2 = await V.run({ ...setup(), ...live, fetchImpl: bad });
  assert.match(r2.detail, /InvalidMedia/); assert.strictEqual(bad.count('tweet'), 0);
  const slow = fakeX({ status: () => [200, { data: { processing_info: { state: 'in_progress', check_after_secs: 60 } } }] });
  const r3 = await V.run({ ...setup(), ...live, fetchImpl: slow });
  assert.match(r3.detail, /10分/); assert.strictEqual(slow.count('tweet'), 0);
});

test('区切りの送信は一時的な失敗だけやり直す', async () => {
  const once = fakeX({ append: (n) => (n === 0 ? [503, {}] : null) });
  assert.strictEqual((await V.run({ ...setup(), ...live, fetchImpl: once })).code, 'posted'); assert.strictEqual(once.count('append'), 2);
  const denied = fakeX({ append: () => [400, {}] });
  assert.strictEqual((await V.run({ ...setup(), ...live, fetchImpl: denied })).code, 'upload_failed'); assert.strictEqual(denied.count('append'), 1);
});

test('投稿: 断られたら失敗、5xx・通信の失敗・読めない応答は「届いたか不明」。どれも送り直さない', async () => {
  const go = async (tweet) => { const f = fakeX({ tweet }); const r = await V.run({ ...setup(), ...live, fetchImpl: f }); assert.strictEqual(f.count('tweet'), 1); assert.ok(!('text' in r.row)); return r; };
  assert.strictEqual((await go(() => [403, { detail: 'forbidden' }])).row.status, 'failed');
  assert.strictEqual((await go(() => [503, {}])).row.status, 'unknown');
  assert.strictEqual((await go(() => { throw new Error('socket'); })).row.status, 'unknown');
  assert.strictEqual((await go(() => [201, 'not json'])).row.status, 'unknown');
});

test('台帳の行は最後の1つ前に入り、毎日の投稿の追記と git で衝突しない', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-xv-git-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
  const file = path.join(dir, 'log.json');
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const write = (d) => fs.writeFileSync(file, JSON.stringify(d, null, 2) + '\n');
  git('init', '-q', '-b', 'main');
  const real = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/x_post_log.json'), 'utf8'));
  write(real); git('add', '.'); git('commit', '-qm', 'base');
  git('checkout', '-qb', 'video');
  write(V.insertRow(read(), { kind: 'video', slug: 'video-midori', status: 'posted', text: TEXT })); git('commit', '-qam', 'video');
  git('checkout', '-q', 'main');
  const d = read(); d.posts.push({ slug: 'next-day', status: 'posted' }); write(d); git('commit', '-qam', 'daily');
  git('rebase', '-q', 'video');
  const got = read().posts.map((p) => p.slug);
  assert.strictEqual(got.length, real.posts.length + 2);
  assert.deepStrictEqual(got.slice(-3), ['video-midori', real.posts.at(-1).slug, 'next-day']);
});

test('insertRow: 同じ動画の失敗の行は置き換え、空の台帳でも動く', () => {
  const row = { kind: 'video', slug: 'video-a', status: 'posted' };
  assert.deepStrictEqual(V.insertRow({ posts: [] }, row).posts, [row]);
  const out = V.insertRow({ version: 1, posts: [{ slug: 'x' }, { kind: 'video', slug: 'video-a', status: 'failed' }, { slug: 'y' }] }, row);
  assert.deepStrictEqual(out.posts.map((p) => p.slug), ['x', 'video-a', 'y']); assert.strictEqual(out.posts[1].status, 'posted'); assert.strictEqual(out.version, 1);
});

test('動画の行は、毎日の投稿の出し直し・日ごとの記録・文面の見張りに数えない', () => {
  const video = { kind: 'video', slug: 'video-a', status: 'posted', date: '2026-12-22', posted_at: '2026-12-22T03:00:00Z', attempted_at: '2026-12-22T03:00:00Z', tweet_id: '1' };
  const failed = { slug: 'j', status: 'failed', error_class: 'payment', date: '2026-12-22', attempted_at: '2026-12-22T09:00:00Z' };
  const policy = { mode: 'live', retry: { enabled: true, errorClasses: ['payment'] } };
  assert.deepStrictEqual(R.eligibility({ policy, log: { posts: [video, failed] }, entry: { slug: 'j' }, date: '2026-12-22' }), { ok: true, reason: 'retry' });
  // 動画しか無い日は「毎日の投稿の記録が無い日」（no_post）になり、投稿できた日には数えない
  const days = D.build({ log: { posts: [video] }, metrics: null, since: '2026-12-22', now: new Date('2026-12-23T03:00:00Z') });
  assert.deepStrictEqual([days.summary.success_days, days.days.map((d) => d.outcome)], [0, ['no_post']]);
  const daily = ['20', '21'].map((d) => ({ slug: d, status: 'posted', date: `2026-12-${d}`, text_mode: 'title' }));
  assert.ok(H.draftUnused({ draft: { generate: true, useInPost: true, alertAfterDays: 2, since: '2026-12-01' } }, { posts: [...daily, video] }));
});

test('post.md から X の文面だけを取り出す', () => {
  const md = '# t\n## Instagram キャプション\nIG\n## X 投稿文（長め・URLなし）\n\n本文1\n\n#名古屋グルメ\n\n## カバー\n1.6 秒';
  assert.strictEqual(P.extractPostText(md), '本文1\n\n#名古屋グルメ');
  assert.strictEqual(P.extractPostText(md.replace(/\n/g, '\r\n')), '本文1\n\n#名古屋グルメ');
  assert.strictEqual(P.extractPostText('## X 投稿文\n```\n本文\n```\n'), '本文');
  assert.strictEqual(P.extractPostText('## 別\nx'), null);
  assert.strictEqual(P.extractPostText('## X 投稿文\na\n## X 投稿文\nb'), null);
});

test('動画の検査', () => {
  const v = { codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p', width: 1080, height: 1920, avg_frame_rate: '30/1' };
  const a = { codec_type: 'audio', codec_name: 'aac' };
  const probe = (o = {}, sec = '27.0', streams = null) => ({ streams: streams || [{ ...v, ...o }, a], format: { duration: sec } });
  assert.deepStrictEqual(P.videoIssues(probe()), []);
  assert.deepStrictEqual(P.videoIssues(probe({ codec_name: 'hevc', pix_fmt: 'yuv420p10le' })), ['codec:hevc', 'pix_fmt:yuv420p10le']);
  assert.deepStrictEqual(P.videoIssues(probe({}, '141')), ['duration:141']);
  assert.deepStrictEqual(P.videoIssues(probe({}, '27', [v])), ['no_audio']);
  assert.deepStrictEqual(P.videoIssues(probe({}, '27', [a])), ['no_video']);
});

test('x-video.yml: 手動だけ・試運転が既定・毎日の投稿と別の組・入力を式のまま実行しない', () => {
  const y = fs.readFileSync(path.join(ROOT, '.github/workflows/x-video.yml'), 'utf8');
  assert.ok(!/^\s+(push|schedule|pull_request):/m.test(y));
  assert.match(y, /dry_run:[\s\S]*?default: 'true'/); assert.match(y, /group: x-video/);
  assert.match(y, /"\$DRY_RUN" = "false"/);
  for (const block of y.split(/\n\s+run: \|/).slice(1)) assert.ok(!/\$\{\{/.test(block.split(/\n {6}- /)[0]));
});

// ---- Instagram と同じ形では出さない（docs/decisions/0096） ----
const REWRITE_OK = '## X 向けの作り替え\n- 冒頭1〜2秒を、店の外観から「肉の断面」の寄りに変えた\n- 長さを30秒から18秒に縮め、画面の文字は大きく1行にした\n';

test('作り替えの節: 無い・空・「なし」だけ・雛形のままは止め、中身があれば通す', () => {
  assert.strictEqual(P.rewriteIssues('## X 投稿文\n本文\n').length, 1);
  assert.match(P.rewriteIssues('## X 投稿文\n本文\n')[0], /X 向けの作り替え/);
  assert.strictEqual(P.rewriteIssues('## X 向けの作り替え\n\n## X 投稿文\n本文').length, 1);
  for (const w of ['なし', '同じ', '変更なし', '特になし', '- なし', 'TODO']) assert.strictEqual(P.rewriteIssues(`## X 向けの作り替え\n${w}\n`).length, 1, w);
  assert.strictEqual(P.rewriteIssues('## X 向けの作り替え\n- 冒頭1〜2秒: ◯◯\n- 長さ: ◯◯\n- 画面の文字: ◯◯\n- 投稿文: ◯◯\n').length, 1);
  assert.strictEqual(P.rewriteIssues('## X 向けの作り替え\n<!-- 冒頭・長さ・画面の文字・投稿文で何を変えたか書く -->\n').length, 1);
  assert.strictEqual(P.rewriteIssues('## X 向けの作り替え\n変えた\n').length, 1, '短すぎる');
  assert.deepStrictEqual(P.rewriteIssues(REWRITE_OK + '\n## X 投稿文\n本文'), []);
  assert.deepStrictEqual(P.rewriteIssues('## X 向けの作り替え\nX だけに出す（Instagram には出さない）\n'), []);
});

const IG = '栄の老舗で食べる、とろける和牛寿司！\n1貫ずつ炙りたてで出てきます。\n営業時間 11:00-22:00 / 住所 名古屋市中区栄1-2-3\n#名古屋グルメ #栄ランチ https://example.com/a';

test('X 投稿文: 記号・タグ・URL・全角半角の違いだけなら同じとみなして止める', () => {
  assert.strictEqual(P.captionIssues(IG, IG).length, 1);
  const noisy = '栄の老舗で食べる とろける和牛寿司 ！！ １貫ずつ炙りたてで出てきます\n営業時間　１１：００－２２：００／住所　名古屋市中区栄１‐２‐３ #別タグ';
  assert.strictEqual(P.captionIssues(noisy, IG).length, 1);
  assert.strictEqual(P.captionIssues(IG.replace('！', '。'), IG).length, 1);
  assert.match(P.captionIssues(IG, IG)[0], /ほぼ同じ.*書き直して/);
});

test('X 投稿文: 書き出し（最初の1文）が同じなら、続きが違っても止める', () => {
  const x = '栄の老舗で食べる、とろける和牛寿司。\n実は店の奥に、予約でしか出ない一皿があります。知らないと損です。\n#名古屋グルメ';
  const r = P.captionIssues(x, IG);
  assert.strictEqual(r.length, 1); assert.match(r[0], /書き出し/);
});

test('X 投稿文: 事実（住所・営業時間）が共通なだけの別の文、短い別の文は止めない', () => {
  const facts = '平日の昼でも並ばず入れた、と先週よく聞きました。\n営業時間 11:00-22:00 / 住所 名古屋市中区栄1-2-3';
  assert.deepStrictEqual(P.captionIssues(facts, IG), []);
  assert.deepStrictEqual(P.captionIssues('肉が主役。', '寿司が主役。'), []);
  assert.deepStrictEqual(P.captionIssues('栄のランチ', '栄の夜'), []);
  assert.deepStrictEqual(P.captionIssues('本文', null), [], 'Instagram キャプションが無ければ比べない');
  // 短い文でも、全く同じなら止める
  assert.strictEqual(P.captionIssues('栄のランチ', '栄のランチ！ #a').length, 1);
  assert.ok(P.similarity(P.normalizeForCompare(facts), P.normalizeForCompare(IG)) < 0.8);
});

test('post.md から Instagram キャプションを取り出す', () => {
  assert.strictEqual(P.extractInstagramCaption('## Instagram キャプション\n本文A\n## X 投稿文\nB'), '本文A');
  assert.strictEqual(P.extractInstagramCaption('## X 投稿文\nB'), null);
  assert.strictEqual(P.extractRewrite(REWRITE_OK + '## X 投稿文\nB').startsWith('- 冒頭'), true);
});

function inboxOf(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-igbox-'));
  for (const [rel, buf] of Object.entries(files)) { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); }
  return root;
}
function videoFile(buf) { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nb-vid-')), 'reel.mp4'); fs.writeFileSync(f, buf); return f; }

test('受け箱: 本体・投稿済み・保留の動画と同じハッシュなら止め、大きさが違う・中身が違う物は通す', () => {
  const a = Buffer.alloc(3000, 1); const same = Buffer.alloc(3000, 1); const diffSameSize = Buffer.alloc(3000, 2);
  const video = videoFile(a);
  for (const rel of ['x.mp4', '投稿済み/x.mp4', '保留/x.mov']) {
    const box = inboxOf({ [rel]: same });
    const r = P.inboxDuplicateCheck({ video, inboxDir: box });
    assert.strictEqual(r.issues.length, 1, rel); assert.match(r.issues[0], /同じファイル/); assert.deepStrictEqual(r.warnings, []);
  }
  const other = inboxOf({ 'a.mp4': diffSameSize, '投稿済み/b.mp4': Buffer.alloc(10, 1), 'メモ.txt': a });
  assert.deepStrictEqual(P.inboxDuplicateCheck({ video, inboxDir: other }), { issues: [], warnings: [] });
});

test('受け箱: 無い・iCloud 未ダウンロード・読めないときは黙って通さず警告し、止めはしない', () => {
  const video = videoFile(Buffer.alloc(100, 1));
  const none = P.inboxDuplicateCheck({ video, inboxDir: path.join(os.tmpdir(), 'nb-igbox-none-' + process.pid) });
  assert.deepStrictEqual(none.issues, []); assert.strictEqual(none.warnings.length, 1); assert.match(none.warnings[0], /見つからない/);
  const ic = inboxOf({ '.old.mp4.icloud': 'x' });
  const r = P.inboxDuplicateCheck({ video, inboxDir: ic });
  assert.deepStrictEqual(r.issues, []); assert.match(r.warnings.join(), /iCloud/);
  const bad = inboxOf({ 'a.mp4': Buffer.alloc(100, 1), '保留/b.mp4': Buffer.alloc(100, 1) });
  fs.chmodSync(path.join(bad, '保留'), 0o000);
  try {
    const r2 = P.inboxDuplicateCheck({ video, inboxDir: bad });
    assert.strictEqual(r2.issues.length, 1, '読める方では同じ動画を見つける');
    if (process.getuid && process.getuid() !== 0) assert.match(r2.warnings.join(), /読めず/);
  } finally { fs.chmodSync(path.join(bad, '保留'), 0o755); }
});

test('受け箱の場所は引数 > 環境変数 > ホームから組んだ既定で、個人のパスを書かない', () => {
  assert.strictEqual(P.defaultInboxDir('/a'), '/a');
  const old = process.env.NB_IG_INBOX;
  try {
    process.env.NB_IG_INBOX = '/b'; assert.strictEqual(P.defaultInboxDir(), '/b');
    delete process.env.NB_IG_INBOX; assert.ok(P.defaultInboxDir().startsWith(os.homedir()));
    assert.ok(P.defaultInboxDir().endsWith(path.join('Instagram投稿', 'nagoya_bites')));
  } finally { if (old === undefined) delete process.env.NB_IG_INBOX; else process.env.NB_IG_INBOX = old; }
  assert.strictEqual(P.parseArgs(['--ig-inbox', '/c']).igInbox, '/c');
});
