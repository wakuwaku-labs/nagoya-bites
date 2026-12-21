#!/usr/bin/env node
'use strict';
/**
 * 動画つきの投稿を X に1本出す（手動だけ・Ondine #3874・docs/decisions/0094）。.github/workflows/x-video.yml が呼ぶ。
 *
 *   node scripts/post_video_to_x.js --dir <荷物> --slug <slug> --package <manifest の sha256> --out <行.json>       # 試運転（既定）
 *   node scripts/post_video_to_x.js … --live --approval <本人が承認したカードの番号>                              # X に送る
 *   node scripts/post_video_to_x.js --record <行.json>                                                           # 台帳に書く
 *
 * - 荷物は scripts/x_video_package.js が作る（video.mp4・post.txt・manifest.json）。package が合わなければ止まる
 * - リポジトリも実行ログも公開なので、文面・動画の中身は出さない（字数・ハッシュ・合否だけ）
 * - アップロードと X 側の処理が終わるまで投稿しない。投稿の応答が通信の失敗・5xx のときは「届いたか不明」（unknown）と書き、
 *   自動でも手動でも送り直さない（X の画面で確かめ、出ていなければ台帳のその行を消してから出し直す）
 * - 毎日の記事の投稿（18:00 JST）と重ならないよう、17:50〜18:20 は送らない
 * 鍵（GitHub Secrets）: X_API_KEY / X_API_SECRET / X_ACCESS_TOKEN / X_ACCESS_TOKEN_SECRET
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const X = require('./lib/x_post');
const { credentials } = require('./delete_x_post');

const TWEET_URL = 'https://api.x.com/2/tweets';
const MEDIA_URL = 'https://api.x.com/2/media/upload';
const CHUNK = 4 * 1024 * 1024;
const MAX_BYTES = 512 * 1024 * 1024;
const MAX_WEIGHT = 4000; // 毎日の長文投稿は 1,400 前後で通っている。これを超える文面は間違いとみなす
const MAX_WAIT_MS = 10 * 60000;
const FILES = { video: 'video.mp4', text: 'post.txt', manifest: 'manifest.json' };
const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,59}$/;
// URL は投稿の料金が13倍（$0.015 → $0.200）になる。http が無くても X が自動でリンクにする形も止める
const LINK_RE = /https?:\/\/|\b[a-z0-9-]+\.(?:com|net|org|jp|io|co|me|tv|app|dev|info|shop|tokyo|nagoya)\b/i;

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const ledgerSlug = (slug) => `video-${slug}`;
const jst = (now) => new Date(now.getTime() + 9 * 3600000).toISOString();

function buildManifest({ dir, slug, madeWithAi }) {
  const video = fs.readFileSync(path.join(dir, FILES.video));
  const text = fs.readFileSync(path.join(dir, FILES.text));
  return {
    version: 1, slug, made_with_ai: Boolean(madeWithAi), weighted: X.weightedLength(text.toString('utf8')),
    video: { sha256: sha256(video), bytes: video.length }, text: { sha256: sha256(text) },
  };
}

/** 荷物の問題の一覧（空なら合格）。文面そのものは返さない */
function packageIssues({ dir, slug, pkg, root = X.ROOT }) {
  if (!SLUG_RE.test(slug || '')) return ['bad_slug'];
  let raw, m, video, text;
  try {
    raw = fs.readFileSync(path.join(dir, FILES.manifest));
    video = fs.readFileSync(path.join(dir, FILES.video));
    text = fs.readFileSync(path.join(dir, FILES.text));
    m = JSON.parse(raw);
  } catch (e) { return [`unreadable:${e.code || e.name}`]; }
  const issues = [];
  if (!/^[0-9a-f]{64}$/.test(pkg || '') || sha256(raw) !== pkg) issues.push('package_mismatch');
  if (m.slug !== slug) issues.push('slug_mismatch');
  if (!m.video || sha256(video) !== m.video.sha256) issues.push('video_mismatch');
  if (!m.text || sha256(text) !== m.text.sha256) issues.push('text_mismatch');
  if (video.length < 1000 || video.subarray(4, 8).toString('latin1') !== 'ftyp') issues.push('not_mp4');
  if (video.length > MAX_BYTES) issues.push('too_big');
  const t = text.toString('utf8');
  if (!t.trim()) issues.push('empty_text');
  if (X.weightedLength(t) > MAX_WEIGHT) issues.push('text_too_long');
  if (LINK_RE.test(t)) issues.push('has_link');
  for (const id of X.wordingViolations(t, root)) issues.push(`wording:${id}`);
  return issues;
}

/** 台帳から見て、もう送ってはいけない理由。無ければ null */
function ledgerBlock(log, slug, videoSha) {
  for (const p of log.posts || []) {
    if (p.kind !== 'video' || (p.slug !== ledgerSlug(slug) && p.video_sha256 !== videoSha)) continue;
    if (p.status === 'posted' || p.status === 'duplicate') return 'already_posted';
    if (p.status === 'unknown') return 'unknown_before';
  }
  return null;
}

/** 毎日の投稿の時間帯か（17:50〜18:20 JST） */
function inDailySlot(now) {
  const hm = jst(now).slice(11, 16);
  return hm >= '17:50' && hm < '18:20';
}

class StepError extends Error {
  constructor(step, status, body) {
    const b = body && typeof body === 'object' ? body.detail || body.title || (body.errors && JSON.stringify(body.errors)) || '' : '';
    super(`${step}: ${status ? `HTTP ${status}` : '通信の失敗'} ${String(b).slice(0, 200)}`.trim());
    this.kind = status ? X.classifyError(status, body) : 'network';
  }
}

async function uploadVideo({ video, cred, fetchImpl, sleep }) {
  /** tries > 1 は、同じ物をもう一度送っても結果が変わらない所（区切りの送信・状況の確認）だけ */
  async function call(step, method, url, { params = {}, json, form, tries = 1 } = {}) {
    const query = Object.keys(params).length ? `?${new URLSearchParams(params)}` : '';
    for (let n = 1; ; n++) {
      let status = 0, body = null;
      try {
        const headers = { authorization: X.oauthHeader({ method, url, params, ...cred }) };
        if (json) headers['content-type'] = 'application/json';
        const res = await fetchImpl(url + query, { method, headers, body: json ? JSON.stringify(json) : form ? form() : undefined, signal: AbortSignal.timeout(120000) });
        status = res.status;
        const raw = await res.text();
        try { body = JSON.parse(raw); } catch (_) { body = null; }
        if (status >= 200 && status < 300) return (body && body.data) || {};
      } catch (_) { status = 0; }
      if (n >= tries || (status && status < 500 && status !== 429)) throw new StepError(step, status, body);
      await sleep(n * 5000);
    }
  }

  const init = await call('initialize', 'POST', `${MEDIA_URL}/initialize`, { json: { media_type: 'video/mp4', total_bytes: video.length, media_category: 'tweet_video' } });
  const id = String(init.id || '');
  if (!/^\d+$/.test(id)) throw new StepError('initialize', 200, { detail: 'ID がありません' });
  for (let i = 0; i * CHUNK < video.length; i++) {
    await call(`append ${i}`, 'POST', `${MEDIA_URL}/${id}/append`, {
      tries: 3,
      form: () => {
        const f = new FormData();
        f.append('segment_index', String(i));
        f.append('media', new Blob([video.subarray(i * CHUNK, (i + 1) * CHUNK)], { type: 'video/mp4' }), 'video.mp4');
        return f;
      },
    });
  }
  let info = (await call('finalize', 'POST', `${MEDIA_URL}/${id}/finalize`)).processing_info;
  let waited = 0;
  while (info && info.state !== 'succeeded') {
    if (info.state === 'failed') throw new StepError('processing', 200, { detail: JSON.stringify(info.error || {}) });
    const ms = Math.min(Math.max(Number(info.check_after_secs) || 5, 1), 60) * 1000;
    if (waited + ms > MAX_WAIT_MS) throw new StepError('processing', 200, { detail: '10分待っても終わりませんでした' });
    await sleep(ms);
    waited += ms;
    info = (await call('status', 'GET', MEDIA_URL, { params: { command: 'STATUS', media_id: id }, tries: 3 })).processing_info;
  }
  return id;
}

const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 返り値: { ok, code, row? }。row があるときは台帳に書く。文面は投稿できたときの row にだけ入れる */
async function run({ dir, slug, pkg, live = false, approval = '', root = X.ROOT, env = process.env, fetchImpl = fetch, sleep = realSleep, now = () => new Date() }) {
  const issues = packageIssues({ dir, slug, pkg, root });
  if (issues.length) return { ok: false, code: 'bad_package', issues };
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, FILES.manifest), 'utf8'));
  const info = { slug, weighted: manifest.weighted, bytes: manifest.video.bytes, made_with_ai: manifest.made_with_ai };
  const block = ledgerBlock(X.readLog(root), slug, manifest.video.sha256);
  if (block) return { ok: false, code: block, ...info };
  const cred = credentials(env);
  if (!live) return { ok: Boolean(cred), code: cred ? 'dry_run' : 'no_credentials', ...info };
  if (!/^#?\d{1,8}$/.test(String(approval))) return { ok: false, code: 'no_approval', ...info };
  if (!cred) return { ok: false, code: 'no_credentials', ...info };
  if (inDailySlot(now())) return { ok: false, code: 'daily_slot', ...info };

  const attempted = now();
  const base = {
    date: jst(attempted).slice(0, 10), slug: ledgerSlug(slug), kind: 'video', attempted_at: attempted.toISOString(),
    media: 'video', video_sha256: manifest.video.sha256, made_with_ai: manifest.made_with_ai, approval: String(approval).replace('#', ''),
  };
  let mediaId;
  try {
    mediaId = await uploadVideo({ video: fs.readFileSync(path.join(dir, FILES.video)), cred, fetchImpl, sleep });
  } catch (e) {
    if (!(e instanceof StepError)) throw e;
    return { ok: false, code: 'upload_failed', kind: e.kind, detail: e.message, ...info, row: { ...base, status: 'failed', error_class: e.kind, reason: e.message } };
  }

  const text = fs.readFileSync(path.join(dir, FILES.text), 'utf8');
  let status = 0, body = null;
  try {
    const res = await fetchImpl(TWEET_URL, {
      method: 'POST',
      headers: { authorization: X.oauthHeader({ method: 'POST', url: TWEET_URL, ...cred }), 'content-type': 'application/json' },
      body: JSON.stringify({ text, media: { media_ids: [mediaId] }, ...(manifest.made_with_ai ? { made_with_ai: true } : {}) }),
      signal: AbortSignal.timeout(120000),
    });
    status = res.status;
    body = JSON.parse(await res.text());
  } catch (_) { /* 下で「届いたか不明」にする */ }
  const id = body && body.data && String(body.data.id || '');
  if (status >= 200 && status < 300 && /^\d+$/.test(id || '')) {
    const row = { ...base, status: 'posted', text, tweet_id: id, tweet_url: `https://x.com/i/web/status/${id}`, posted_at: now().toISOString(), media_id: mediaId };
    return { ok: true, code: 'posted', tweet_url: row.tweet_url, ...info, row };
  }
  if (status >= 400 && status < 500) {
    const e = new StepError('tweet', status, body);
    return { ok: false, code: 'post_rejected', kind: e.kind, detail: e.message, ...info, row: { ...base, status: 'failed', error_class: e.kind, reason: e.message } };
  }
  return { ok: false, code: 'unknown', ...info, row: { ...base, status: 'unknown', media_id: mediaId, reason: status ? `HTTP ${status}` : '通信の失敗' } };
}

/**
 * 台帳に動画の行を入れる。末尾ではなく最後の行の1つ前に入れる
 * （毎日の投稿は末尾に足すので、同じ所を触ると git の取り込みで衝突する）。同じ動画の失敗の行は置き換える。
 */
function insertRow(log, row) {
  const posts = (log.posts || []).filter((p) => !(p.kind === 'video' && p.slug === row.slug && p.status === 'failed'));
  posts.splice(Math.max(posts.length - 1, 0), 0, row);
  return { ...log, posts };
}

function parseArgs(argv) {
  const a = { live: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--live') a.live = true;
    else if (k === '--dir') a.dir = argv[++i];
    else if (k === '--slug') a.slug = argv[++i];
    else if (k === '--package') a.pkg = argv[++i];
    else if (k === '--approval') a.approval = argv[++i];
    else if (k === '--out') a.out = argv[++i];
    else if (k === '--record') a.record = argv[++i];
    else throw new Error(`知らない指定です: ${k}`);
  }
  return a;
}

async function main(argv) {
  const a = parseArgs(argv);
  if (a.record) {
    X.writeJson(X.LOG_REL, insertRow(X.readLog(), JSON.parse(fs.readFileSync(a.record, 'utf8'))));
    return;
  }
  const { row, ...shown } = await run(a);
  if (row && a.out) fs.writeFileSync(a.out, JSON.stringify(row));
  console.log(JSON.stringify(shown));
  process.exitCode = shown.ok ? 0 : 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => { console.error(`失敗: ${e.message}`); process.exitCode = 1; });
}

module.exports = { run, buildManifest, packageIssues, ledgerBlock, inDailySlot, insertRow, parseArgs, sha256, ledgerSlug, FILES, SLUG_RE, CHUNK };
