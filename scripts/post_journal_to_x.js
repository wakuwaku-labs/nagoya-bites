#!/usr/bin/env node
'use strict';
/**
 * 日次ジャーナルを X に投稿する（SNS-001・計画書 docs/x-auto-posting-plan-2026-10.md）。
 *
 * 動き方は data/x_post_policy.json の mode で決まる:
 *   off     … 何もしない
 *   dry-run … 送る予定の文面を作って検査し、結果を出すだけ（X に送らない・台帳も書かない）
 *   live    … X に送り、台帳 data/x_post_log.json と心拍 data/x_post_health.json を書く
 *
 * 使い方:
 *   node scripts/post_journal_to_x.js                 # 今日（JST）の記事。mode はポリシーのとおり
 *   node scripts/post_journal_to_x.js --date 2026-10-12
 *   node scripts/post_journal_to_x.js --dry-run       # ポリシーが live でも送らない
 *   node scripts/post_journal_to_x.js --force-live    # ポリシーが dry-run でも送る（初回の手動投稿用。off のときは送らない）
 *   node scripts/post_journal_to_x.js --skip-live-check  # 本番 URL の確認を省く（手元の試し用・live では使えない）
 *   node scripts/post_journal_to_x.js --json
 *
 * 鍵（GitHub Secrets）: X_API_KEY / X_API_SECRET / X_ACCESS_TOKEN / X_ACCESS_TOKEN_SECRET
 *
 * 終了コード: 0 = 送った・送る必要が無かった・試運転（試運転は検査に落ちても 0）/ 1 = live で送れなかった（理由は出力と心拍に書く）
 *
 * 二重投稿を防ぐ仕組み:
 *   1. 台帳に posted / duplicate があれば送らない
 *   2. ワークフローは同時に1つだけ動く（concurrency）
 *   3. 送った直後に落ちて台帳が残らなかった場合も、文面は同じ記事から同じものが作られるので、
 *      次の回は X が「重複」として拒む → それを届いた印として台帳に duplicate と書く（もう送らない）
 */
const fs = require('fs');
const path = require('path');
const X = require('./lib/x_post');
const IC = require('./lib/x_image_card');
const SP = require('./lib/x_store_photo');
const FC = require('./lib/x_food_card');

const TWEET_URL = 'https://api.x.com/2/tweets';

function todayJst(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
}

function parseArgs(argv) {
  const a = { date: null, dryRun: false, forceLive: false, skipLiveCheck: false, json: false, extraLong: false, cardTag: '' };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--date') a.date = argv[++i];
    else if (k === '--dry-run') a.dryRun = true;
    else if (k === '--force-live') a.forceLive = true;
    else if (k === '--skip-live-check') a.skipLiveCheck = true;
    else if (k === '--json') a.json = true;
    // 手動の追加の長いポスト（ADR 0082・2026-11-23 本人「今本番投稿をしたい」）。data/x_post_drafts/<date>-long.json を
    // 長いポストだけで1回送る。その日の投稿が済んでいても送り、断られてもスレッドには戻さない
    else if (k === '--extra-long') a.extraLong = true;
    // リンクカードの写真を X に読み直させる目印（ADR 0084・2026-11-23 本人「A」）。URL に v=<目印> を足す。
    // X はリンクごとに最初に読んだ写真を覚えるので、記事の写真を直した後に出し直すときだけ使う
    else if (k === '--card-tag') a.cardTag = argv[++i];
    else throw new Error(`知らない引数: ${k}`);
  }
  if (a.date && !/^\d{4}-\d{2}-\d{2}$/.test(a.date)) throw new Error('--date は YYYY-MM-DD');
  if (a.cardTag && !/^[a-z0-9-]{1,16}$/.test(a.cardTag)) throw new Error('--card-tag は英小文字・数字・- で16文字まで');
  return a;
}

function effectiveMode(policyMode, args) {
  if (policyMode === 'off') return 'off';
  if (args.dryRun) return 'dry-run';
  if (args.forceLive) return 'live';
  return policyMode === 'live' ? 'live' : 'dry-run';
}

function findEntry(date, root) {
  const pub = JSON.parse(fs.readFileSync(path.join(root, 'data/journal_published.json'), 'utf8'));
  const list = (pub.entries || []).filter((e) => e.date === date && e.slug && e.title);
  // 同じ日に2本ある（やり直しで差し替えた等）ときは、最後に公開したものを使う
  list.sort((x, y) => String(x.published_at || '').localeCompare(String(y.published_at || '')));
  return list[list.length - 1] || null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 本番の記事 URL が 200 を返すまで待つ。返り値: { ok, status, html, attempts } */
async function waitForLivePage(url, { attempts, intervalSeconds, fetchImpl = fetch }) {
  let last = { ok: false, status: 0, html: '', attempts: 0 };
  attempts = Math.max(1, Number(attempts) || 1);
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetchImpl(url, { redirect: 'follow', headers: { 'cache-control': 'no-cache' } });
      const html = res.status === 200 ? await res.text() : '';
      last = { ok: res.status === 200, status: res.status, html, attempts: i };
      if (last.ok) return last;
    } catch (e) {
      last = { ok: false, status: 0, html: '', attempts: i, error: String(e.message || e) };
    }
    if (i < attempts) await sleep(intervalSeconds * 1000);
  }
  return last;
}

/** 記事の og:image が画像として取れるか（取れなくても投稿はする。カードの画像が出ないだけ）。 */
async function checkOgImage(html, fetchImpl = fetch) {
  const m = String(html).match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
    || String(html).match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  if (!m) return { ok: false, reason: 'og_image_missing' };
  const url = m[1];
  if (/\.svg(\?|$)/i.test(url)) return { ok: false, url, reason: 'og_image_svg' };
  try {
    const res = await fetchImpl(url, { method: 'GET', redirect: 'follow' });
    const type = res.headers.get('content-type') || '';
    if (res.body && res.body.cancel) await res.body.cancel().catch(() => {});
    if (res.status !== 200) return { ok: false, url, reason: `og_image_http_${res.status}` };
    if (!/^image\//i.test(type) || /svg/i.test(type)) return { ok: false, url, reason: `og_image_type_${type || 'unknown'}` };
    return { ok: true, url };
  } catch (e) {
    return { ok: false, url, reason: 'og_image_fetch_error' };
  }
}

function credentials(env) {
  const c = {
    consumerKey: env.X_API_KEY, consumerSecret: env.X_API_SECRET,
    token: env.X_ACCESS_TOKEN, tokenSecret: env.X_ACCESS_TOKEN_SECRET,
  };
  return Object.values(c).every((v) => v && String(v).trim()) ? c : null;
}

const CREDENTIAL_NAMES = ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_TOKEN_SECRET'];

/**
 * 鍵が入っているかだけを返す（値は返さない・出さない）。
 * 試運転の要約に出して、送らずに登録を確かめるため。
 * Access Token は「数字-英数字」の形（X のユーザー ID で始まる）なので、形が違えば別の欄の値を貼った疑い。
 */
function credentialStatus(env) {
  const st = {};
  for (const name of CREDENTIAL_NAMES) {
    const v = env[name] == null ? '' : String(env[name]).trim();
    if (!v) st[name] = 'empty';
    else if (name === 'X_ACCESS_TOKEN') st[name] = /^\d+-[A-Za-z0-9]+$/.test(v) ? 'set' : 'bad_format';
    // OAuth 1.0a の残りの3つは英数字だけ。「数字-英数字」は Access Token を別の名前に貼った印
    else if (/^\d+-[A-Za-z0-9]+$/.test(v)) st[name] = 'looks_access_token';
    else if (!/^[A-Za-z0-9]+$/.test(v)) st[name] = 'bad_format';
    else st[name] = 'set';
  }
  // 同じ値を2つの名前に貼ったときも、値を出さずに知らせる
  const seen = new Map();
  for (const name of CREDENTIAL_NAMES) {
    const v = env[name] == null ? '' : String(env[name]).trim();
    if (!v) continue;
    if (seen.has(v)) { st[name] = 'duplicate'; st[seen.get(v)] = 'duplicate'; } else seen.set(v, name);
  }
  return st;
}

/**
 * 形が合わない鍵の「形」だけを言葉にする（値は出さない）。長さ・ハイフンの位置・先頭の数字の桁数・英数字以外の記号の種類だけ。
 * 例: 「長さ 50・ハイフン 1 個（11 文字目）・先頭の数字 10 桁・英数字以外: なし」
 */
function credentialShape(value) {
  const v = value == null ? '' : String(value);
  const t = v.trim();
  const hy = [];
  for (let i = 0; i < t.length; i++) if (t[i] === '-') hy.push(i + 1);
  const lead = (t.match(/^\d*/) || [''])[0].length;
  const names = { ' ': '空白', '\t': 'タブ', '\n': '改行', '\r': '改行', '\u3000': '全角の空白' };
  const others = [...new Set([...t].filter((c) => !/[A-Za-z0-9-]/.test(c)))]
    .map((c) => names[c] || (/[\x21-\x7e]/.test(c) ? `「${c}」` : '全角などの文字'));
  const parts = [`長さ ${t.length}`, hy.length ? `ハイフン ${hy.length} 個（${hy.join('・')} 文字目）` : 'ハイフンなし', `先頭の数字 ${lead} 桁`, `英数字以外: ${others.length ? [...new Set(others)].join('') : 'なし'}`];
  if (v.length !== t.length) parts.push('前後に空白・改行あり（読むときに外している）');
  return parts.join('・');
}

async function sendTweet(text, cred, fetchImpl = fetch, replyToId = null, mediaId = null) {
  const auth = X.oauthHeader({ method: 'POST', url: TWEET_URL, ...cred });
  const res = await fetchImpl(TWEET_URL, {
    method: 'POST',
    headers: { authorization: auth, 'content-type': 'application/json' },
    body: JSON.stringify({ text, ...(replyToId ? { reply: { in_reply_to_tweet_id: replyToId } } : {}), ...(mediaId ? { media: { media_ids: [String(mediaId)] } } : {}) }),
  });
  let body;
  const raw = await res.text();
  try { body = JSON.parse(raw); } catch (_) { body = raw; }
  return { status: res.status, body };
}

/** 台帳に残す題材の実験（保存した文面を使い、指定を守れた日だけ。定型に落ちた日・守れなかった日は付けない）。 */
function topicExpOf(built) {
  const t = built && built.mode === 'draft' && built.topic_experiment;
  return t && typeof t === 'object' && t.followed !== false ? t : null;
}

/** 結果を台帳・心拍に書く（live のときだけ呼ぶ）。 */
function record(root, { date, entry, result, reason, text, textMode, draftReason, tweetId, errorClass, status, thread, experiment, plan, media, topicExp, longPost, extraLong, retry }) {
  const now = new Date().toISOString();
  if (status) {
    const log = X.readLog(root);
    log.posts = log.posts || [];
    const row = {
      date, slug: entry.slug, status, text,
      ...(textMode ? { text_mode: textMode } : {}),
      ...(draftReason ? { draft_reason: draftReason } : {}),
      attempted_at: now,
      ...(tweetId ? { tweet_id: tweetId, tweet_url: `https://x.com/i/web/status/${tweetId}`, posted_at: now } : {}),
      ...(errorClass ? { error_class: errorClass } : {}),
      ...(reason ? { reason } : {}),
      ...(thread ? { thread } : {}),
      ...(longPost ? { long_post: longPost } : {}),
      ...(extraLong ? { extra_long: true } : {}),
      ...(retry ? { retry: true } : {}),
      ...(experiment ? { experiment: experiment.experiment, url_variant: experiment.url_variant } : {}),
      ...(media ? { media: media.variant, media_reason: media.reason, ...(media.id ? { media_id: media.id } : {}) } : {}),
      ...(topicExp && topicExp.experiment_id ? { topic_experiment: topicExp.experiment_id, ...(experiment ? {} : { experiment: topicExp.experiment_id }) } : {}),
      ...(plan && plan.cell_id ? { plan_cell: plan.cell_id } : {}),
      ...(plan && plan.experiment_id ? { plan_experiment: plan.experiment_id } : {}),
      ...(plan && typeof plan.followed === 'boolean' ? { plan_followed: plan.followed } : {}),
      ...(plan && plan.followed_axes ? { plan_followed_axes: plan.followed_axes } : {}),
      ...(plan && plan.actual_kind ? { plan_actual_kind: plan.actual_kind } : {}),
    };
    // 同じ記事の未完了の行（failed・blocked）は最新の1行に置き換える（台帳が失敗で膨らまないように）
    // ただし置き換える前の失敗は failures に残す（出し直して届いた日も、失敗があったことを後から数えられるように）
    const before = log.posts.filter((p) => p.slug === entry.slug && (p.status === 'failed' || p.status === 'blocked'));
    const failures = before.flatMap((p) => [
      ...(p.failures || []),
      { attempted_at: p.attempted_at, ...(p.error_class ? { error_class: p.error_class } : {}), ...(p.reason ? { reason: String(p.reason).slice(0, 200) } : {}) },
    ]).slice(-6);
    if (failures.length) row.failures = failures;
    log.posts = log.posts.filter((p) => !(p.slug === entry.slug && (p.status === 'failed' || p.status === 'blocked')));
    log.posts.push(row);
    log.posts = log.posts.slice(-400);
    X.writeJson(X.LOG_REL, log, root);
  }
  X.writeJson(X.HEALTH_REL, {
    _comment: 'X 自動投稿の最後の実行結果（scripts/post_journal_to_x.js が live のときに書く）。見張り役は .github/workflows/x-post-watchdog.yml',
    last_run: {
      date, slug: entry ? entry.slug : null, result, reason: reason || null,
      ...(errorClass ? { error_class: errorClass } : {}),
      ...(tweetId ? { tweet_id: tweetId } : {}),
      ...(thread ? { replies_posted: thread.replies.length, ...(thread.failed_reason ? { replies_failed: thread.failed_reason } : {}) } : {}),
      recorded_at: now,
    },
  }, root);
}

async function run(args, { root = X.ROOT, env = process.env, fetchImpl = fetch, now = new Date() } = {}) {
  const policy = X.loadPolicy(root);
  const mode = effectiveMode(policy.mode, args);
  const date = args.date || todayJst(now);
  const out = { date, mode, policyMode: policy.mode };
  // 出し直し（scripts/x_post_retry.js）の回は台帳の行に retry: true を付ける
  const rec = (r, o) => record(r, { ...o, retry: !!args.retry });
  out.credentials = credentialStatus(env);
  out.credentialShapes = {};
  for (const n of CREDENTIAL_NAMES) if (!['set', 'empty'].includes(out.credentials[n])) out.credentialShapes[n] = credentialShape(env[n]);

  if (mode === 'off') return { ...out, result: 'off', exitCode: 0 };
  if (mode === 'live' && args.skipLiveCheck) throw new Error('--skip-live-check は live では使えません');

  const found = findEntry(date, root);
  const entry = found && args.cardTag ? { ...found, cardTag: args.cardTag } : found;
  if (!entry) {
    // ジャーナルが休みの日は送らない（代わりの投稿を作らない）。心拍も書かない（休みの警報は journal-watchdog の役目）
    return { ...out, result: 'no_journal', exitCode: 0 };
  }
  out.slug = entry.slug;

  const log = X.readLog(root);
  // 追加の長いポストは、同じ文面を送り済みのときだけ止める（文面を作り直した出し直しは送る・2026-11-23 本人「新しい形で今日の分を出し直して」）。
  // 文面の比較は下で長いポストの文面を作ってから行う
  if (!args.extraLong && X.alreadyPosted(log, entry.slug)) return { ...out, result: 'already_posted', exitCode: 0 };

  const articlePath = path.join(root, 'journal', `${entry.slug}.html`);
  if (!fs.existsSync(articlePath)) {
    if (mode === 'live') rec(root, { date, entry, result: 'failed', reason: 'article_html_missing' });
    return { ...out, result: 'failed', reason: 'article_html_missing', exitCode: 1 };
  }
  const articleHtml = fs.readFileSync(articlePath, 'utf8');
  const articleText = X.htmlToText(articleHtml);

  // 文面の候補（保存した文面 → 題名＋ポイント → 題名だけ）を順に検査し、通った最初のものを使う。
  // どれも同じ記事・同じファイルから作るので、やり直しの回でも同じ文面になる（X の重複拒否が効く）
  const recent = X.recentTexts(log, date, policy.duplicateWindowDays || 30);
  const rejected = [];
  let built = null;
  // URL あり／なしの実験（既定オフ。オフのときは variant が null で、下の分岐は何も変えない）
  const variant = X.urlVariantFor(date, policy);
  if (variant) out.experiment = variant;
  const noUrl = !!variant && variant.url_variant === 'no_url';
  for (const c0 of X.postCandidates({ entry, policy, date: args.extraLong ? `${date}-long` : date, html: articleHtml, root })) {
    if (args.extraLong && c0.mode !== 'draft') continue; // 追加の長いポストは保存した文面だけ
    const c = noUrl && c0.text ? { ...c0, text: X.stripUrl(c0.text), weighted: X.weightedLength(X.stripUrl(c0.text)) } : c0;
    const failures = c.failures || X.validatePost(c.text, { entry, policy, articleText, root, recentTexts: recent, allowNoUrl: noUrl });
    if (!failures.length) { built = c; break; }
    rejected.push({ mode: c.mode, reason: failures.join(' / '), ...(c.text ? { text: c.text } : {}) });
  }
  if (rejected.length) out.rejected = rejected.map(({ mode: m, reason }) => ({ mode: m, reason }));
  // 保存した文面を使わなかった理由（見張り役が「続けて使われていない」ときに原因として出す）
  const draftReason = (rejected.find((x) => x.mode === 'draft') || {}).reason;
  if (!built) {
    // 最後の候補（題名だけの定型）が落ちた理由を書く
    const last = rejected[rejected.length - 1] || { reason: 'no_candidate' };
    if (mode === 'live') rec(root, { date, entry, result: 'blocked', reason: last.reason, text: last.text, status: 'blocked' });
    return { ...out, result: 'blocked', reason: last.reason, ...(last.text ? { text: last.text } : {}), exitCode: 1 };
  }
  if (args.extraLong && !X.longPostText(built, policy)) {
    if (mode === 'live') rec(root, { date, entry, result: 'blocked', reason: 'extra_long_not_available', text: built.text, status: 'blocked', extraLong: true });
    return { ...out, result: 'blocked', reason: 'extra_long_not_available', exitCode: 1 };
  }
  if (args.extraLong) {
    const longText = X.longPostText(built, policy);
    if ((log.posts || []).some((p) => p.slug === entry.slug && p.extra_long && p.status === 'posted' && p.text === longText)) return { ...out, result: 'already_posted', exitCode: 0 };
  }
  out.text = built.text;
  out.weighted = built.weighted;
  out.textMode = built.mode;
  if (built.replies) out.replies = built.replies;
  if (built.type) out.draftType = built.type;
  if (built.plan) out.plan = built.plan;
  if (topicExpOf(built)) out.topic_experiment = topicExpOf(built);

  // 本番の記事が出ているか（出ていないページを貼るとリンクカードが壊れる）
  if (!args.skipLiveCheck) {
    const lp = policy.livePage || {};
    const live = await waitForLivePage(X.articleUrl(entry, policy), {
      attempts: mode === 'live' ? (lp.attempts ?? 20) : 1,
      intervalSeconds: lp.intervalSeconds ?? 30,
      fetchImpl,
    });
    out.livePage = { ok: live.ok, status: live.status, attempts: live.attempts };
    if (!live.ok) {
      // 次の起動でやり直す。失敗としては扱わない（見張り役が猶予の後で判断する）
      if (mode === 'live') rec(root, { date, entry, result: 'page_not_live', reason: `http_${live.status}` });
      return { ...out, result: 'page_not_live', reason: `http_${live.status}`, exitCode: 0 };
    }
    out.ogImage = await checkOgImage(live.html, fetchImpl);
  }

  // 画像カード（自前の PNG）。付ける日かどうかは Mac 側で決めて記録済み（scripts/make_x_image_card.js）。ここでは読むだけ
  const card = IC.loadCard(date, policy, root);
  out.media = { variant: card.attach ? 'image' : 'none', reason: card.reason, ...(card.attach ? { bytes: card.bytes } : {}) };
  // 料理のイメージ写真（店の写真が無い日・scripts/lib/x_food_card.js）: 画像に「イメージ」が焼き込んである。CC の作者表示の行を本文に足し、280 を超える日は付けない
  let foodText = null;
  if (card.attach && card.source === 'food') {
    foodText = card.food ? FC.withCredit(built.text, card.food, X.weightedLength) : null;
    if (foodText) out.media = { variant: 'food', reason: card.reason, bytes: card.bytes, credit: foodText.slice(foodText.lastIndexOf('\n') + 1) };
    else { card.attach = false; out.media = { variant: 'none', reason: 'food_credit_too_long' }; }
  }
  // 店の実物写真（docs/decisions/0062）。カードを付けない日に、記事に許諾つきの写真（既定はプレスリリース）があれば付ける。
  // クレジットの行を足すと 280 を超える日は付けない（リンクカードで見せる）
  let photo = null;
  let photoText = null;
  if (!card.attach) {
    photo = SP.pickPhoto(articleHtml, policy);
    photoText = photo ? SP.withCredit(built.text, photo, X.weightedLength) : null;
    if (photo && photoText) out.media = { variant: 'photo', reason: `store_photo_${photo.source}`, src: photo.src, credit: photoText.slice(photoText.lastIndexOf('\n') + 1) };
    else if (photo) out.media = { variant: 'none', reason: 'photo_credit_too_long' };
    else if ((policy.storePhoto || {}).enabled === true) out.media = { variant: 'none', reason: 'no_store_photo' };
  }

  if (mode === 'dry-run') return { ...out, result: 'dry_run_ok', exitCode: 0 };

  const cred = credentials(env);
  if (!cred) {
    rec(root, { date, entry, result: 'failed', reason: 'no_credentials', errorClass: 'auth', text: built.text, textMode: built.mode, experiment: out.experiment, plan: built.plan, topicExp: topicExpOf(built), draftReason, status: 'failed' });
    return { ...out, result: 'failed', reason: 'no_credentials', errorClass: 'auth', exitCode: 1 };
  }

  // 画像を上げる。失敗しても止めない（画像なしで投稿を続け、理由を台帳に残す）
  const baseText = built.text;
  let media = { variant: 'none', reason: out.media.reason };
  if (card.attach) {
    const up = await IC.uploadImage(card.file, cred, fetchImpl);
    if (up.ok) {
      media = { variant: foodText ? 'food' : 'image', reason: card.reason, id: up.id, via: up.via, ...(foodText ? { credit: out.media.credit } : {}) };
      if (foodText) { built = { ...built, text: foodText }; out.text = foodText; }
    } else media = { variant: 'none', reason: `upload_failed: ${up.reason}`.slice(0, 300) };
  } else if (photo && photoText) {
    const dl = await SP.downloadPhoto(photo.src, fetchImpl);
    const up = dl.ok ? await IC.uploadImage(dl.buf, cred, fetchImpl, { type: dl.type, name: dl.type === 'image/jpeg' ? 'photo.jpg' : 'photo.png' }) : dl;
    if (up.ok) {
      media = { variant: 'photo', reason: `store_photo_${photo.source}`, id: up.id, via: up.via, credit: out.media.credit };
      // 写真を付けるときだけクレジットの行を足した文面で送る（台帳にも送った文面が残る）
      built = { ...built, text: photoText };
      out.text = photoText;
    } else media = { variant: 'none', reason: `photo_failed: ${up.reason}`.slice(0, 300) };
  }
  out.media = media;
  // 写真つきが断られて写真なしで送り直すときは、クレジットの行も外す
  const textWithoutPhoto = baseText;

  // 出し直し（--extra-long）は「先に消してから出す」。その日の既存の投稿を消せたときだけ長いポストを送る。
  // 消せなければ何も送らず失敗で止める（2026-11-25 消す前に出して長短2つが残った・Ondine #2690）
  if (args.extraLong) {
    const DEL = require('./delete_x_post');
    const targets = (X.readLog(root).posts || []).filter((p) => p.slug === entry.slug && p.date === date && p.status === 'posted' && p.tweet_id && !p.deleted_at);
    for (const t of targets) {
      const d = await DEL.run({ id: t.tweet_id, reason: '出し直し（長いポストに置き換え）', yes: true, root, env, fetchImpl, now });
      if (!d.ok) {
        const reason = `delete_before_extra_long_failed:${d.code}${d.status ? `_http_${d.status}` : ''}`;
        const errorClass = d.kind || 'unknown';
        rec(root, { date, entry, result: 'failed', reason, errorClass, text: built.text, textMode: built.mode, status: 'failed', extraLong: true });
        return { ...out, result: 'failed', reason, errorClass, deleteFailed: { id: t.tweet_id, code: d.code, status: d.status }, exitCode: 1 };
      }
    }
  }

  // 長いポスト（X プレミアム・data/x_post_policy.json の longPost）。本文と続きを1つにまとめて先に送る。
  // 断られたら（未契約・API が長文を受け付けない等）下の今までどおりのスレッドで送り直す。重複の拒否は届いている印なので送り直さない
  let longPost = null;
  const longText = X.longPostText(built, policy);
  if (longText) {
    let lr;
    try {
      lr = await sendTweet(longText, cred, fetchImpl, null, media.id);
    } catch (e) {
      // 届いたか分からないので、スレッドで送り直さず失敗にする（次の起動でやり直す）
      const reason = `network:${e.message || e}`;
      rec(root, { date, entry, result: 'failed', reason, errorClass: 'server', text: longText, textMode: built.mode, experiment: out.experiment, plan: built.plan, topicExp: topicExpOf(built), draftReason, media, status: 'failed', longPost: { tried: true, ok: false, reason } });
      return { ...out, result: 'failed', reason, errorClass: 'server', longPost: { tried: true, ok: false, reason }, exitCode: 1 };
    }
    const lid = lr.body && lr.body.data && lr.body.data.id;
    if ((lr.status === 201 || lr.status === 200) && lid) {
      // head = タイムラインで「さらに表示」の前に見える本文（SNS分析ツールが先頭の文字数・1行目を数えるのに使う）
      longPost = { tried: true, ok: true, sections: built.replies.length, weighted: X.weightedLength(longText), head: built.body };
      out.text = longText;
      out.longPost = longPost;
      delete out.replies; // 続きは本文の中に入れた
      rec(root, { date, entry, result: 'posted', text: longText, textMode: built.mode, experiment: out.experiment, plan: built.plan, topicExp: topicExpOf(built), draftReason, media, tweetId: lid, status: 'posted', longPost, extraLong: args.extraLong });
      return { ...out, result: 'posted', tweetId: lid, tweetUrl: `https://x.com/i/web/status/${lid}`, exitCode: 0 };
    }
    const ld = typeof lr.body === 'string' ? lr.body.slice(0, 200) : JSON.stringify(lr.body).slice(0, 200);
    longPost = { tried: true, ok: false, reason: `http_${lr.status}: ${ld}`.slice(0, 300) };
    out.longPost = longPost;
    if (args.extraLong) {
      const errorClass = X.classifyError(lr.status, lr.body);
      rec(root, { date, entry, result: 'failed', reason: longPost.reason, errorClass, text: longText, textMode: built.mode, draftReason, media, status: 'failed', longPost, extraLong: true });
      return { ...out, result: 'failed', reason: longPost.reason, errorClass, exitCode: 1 };
    }
    if (X.classifyError(lr.status, lr.body) === 'duplicate') {
      rec(root, { date, entry, result: 'duplicate', reason: longPost.reason, errorClass: 'duplicate', text: longText, textMode: built.mode, experiment: out.experiment, plan: built.plan, topicExp: topicExpOf(built), draftReason, media, status: 'duplicate', longPost });
      return { ...out, result: 'duplicate', reason: longPost.reason, errorClass: 'duplicate', exitCode: 0 };
    }
  }
  // スレッドで送るときの続きは draft.maxReplies 件まで（長いポストの日に多めに書かせた分は送らない）
  if (built.replies && built.replies.length > ((policy.draft || {}).maxReplies ?? 3)) {
    built = { ...built, replies: built.replies.slice(0, (policy.draft || {}).maxReplies ?? 3) };
    out.replies = built.replies;
  }

  let res;
  try {
    res = await sendTweet(built.text, cred, fetchImpl, null, media.id);
  } catch (e) {
    const reason = `network:${e.message || e}`;
    rec(root, { date, entry, result: 'failed', reason, errorClass: 'server', text: built.text, textMode: built.mode, experiment: out.experiment, plan: built.plan, topicExp: topicExpOf(built), draftReason, media, status: 'failed', longPost });
    return { ...out, result: 'failed', reason, errorClass: 'server', exitCode: 1 };
  }
  // 画像つきの投稿が受け付けられなかったら、画像なしでもう1回だけ送る（重複の拒否は届いている印なのでそのまま扱う）
  if (media.id && [400, 403, 422].includes(res.status) && !((res.status === 201 || res.status === 200) && res.body && res.body.data && res.body.data.id) && X.classifyError(res.status, res.body) !== 'duplicate') {
    const d = typeof res.body === 'string' ? res.body.slice(0, 120) : JSON.stringify(res.body).slice(0, 120);
    media = { variant: 'none', reason: `tweet_with_media_rejected: http_${res.status} ${d}`.slice(0, 300) };
    out.media = media;
    if (textWithoutPhoto !== built.text) { built = { ...built, text: textWithoutPhoto }; out.text = textWithoutPhoto; }
    try { res = await sendTweet(built.text, cred, fetchImpl, null, null); } catch (e) {
      const reason = `network:${e.message || e}`;
      rec(root, { date, entry, result: 'failed', reason, errorClass: 'server', text: built.text, textMode: built.mode, experiment: out.experiment, plan: built.plan, topicExp: topicExpOf(built), draftReason, media, status: 'failed', longPost });
      return { ...out, result: 'failed', reason, errorClass: 'server', exitCode: 1 };
    }
  }
  const id = res.body && res.body.data && res.body.data.id;
  if ((res.status === 201 || res.status === 200) && id) {
    // 続きの返信（前の投稿にぶら下げる）。途中で失敗しても本文は届いているので、台帳は posted のまま残し、
    // 続きだけ送れなかったことを thread に書く（再実行で本文を二重に送らない）
    let thread = null;
    if (built.replies && built.replies.length) {
      thread = { replies: [] };
      let parent = id;
      for (const t of built.replies) {
        let rr;
        try {
          rr = await sendTweet(t, cred, fetchImpl, parent);
        } catch (e) {
          thread.failed_reason = `network:${e.message || e}`;
          break;
        }
        const rid = rr.body && rr.body.data && rr.body.data.id;
        if ((rr.status === 201 || rr.status === 200) && rid) {
          thread.replies.push({ tweet_id: rid, text: t });
          parent = rid;
        } else {
          const d = typeof rr.body === 'string' ? rr.body.slice(0, 200) : JSON.stringify(rr.body).slice(0, 200);
          thread.failed_reason = `http_${rr.status}: ${d}`;
          break;
        }
      }
    }
    rec(root, { date, entry, result: 'posted', text: built.text, textMode: built.mode, experiment: out.experiment, plan: built.plan, topicExp: topicExpOf(built), draftReason, media, tweetId: id, status: 'posted', thread, longPost });
    return { ...out, result: 'posted', tweetId: id, tweetUrl: `https://x.com/i/web/status/${id}`, ...(thread ? { repliesPosted: thread.replies.length, ...(thread.failed_reason ? { repliesFailed: thread.failed_reason } : {}) } : {}), exitCode: 0 };
  }
  const errorClass = X.classifyError(res.status, res.body);
  const detail = typeof res.body === 'string' ? res.body.slice(0, 300) : JSON.stringify(res.body).slice(0, 300);
  const reason = `http_${res.status}: ${detail}`;
  if (errorClass === 'duplicate') {
    // 同じ文面が既に X にある＝前の回で届いていた。もう送らない
    rec(root, { date, entry, result: 'duplicate', reason, errorClass, text: built.text, textMode: built.mode, experiment: out.experiment, plan: built.plan, topicExp: topicExpOf(built), draftReason, media, status: 'duplicate', longPost });
    return { ...out, result: 'duplicate', reason, errorClass, exitCode: 0 };
  }
  rec(root, { date, entry, result: 'failed', reason, errorClass, text: built.text, textMode: built.mode, experiment: out.experiment, plan: built.plan, topicExp: topicExpOf(built), draftReason, media, status: 'failed', longPost });
  return { ...out, result: 'failed', reason, errorClass, exitCode: 1 };
}

const RESULT_JA = {
  off: '停止中（mode=off）', no_journal: '今日のジャーナルが無いので送らない', already_posted: '投稿済み',
  failed: '送れなかった', blocked: '文面の検査に落ちたので送らない', page_not_live: '本番の記事がまだ出ていない（次の回でやり直す）',
  dry_run_ok: '試運転: 文面の検査を通過（X には送っていない）', posted: '投稿した', duplicate: '同じ文面が既に X にある（前の回で届いていた）',
};

const TEXT_MODE_JA = { draft: '保存した文面（Mac 側の Claude が書いたもの）', 'template-point': '題名＋記事のポイント1項目', template: '題名だけの定型' };

function summaryMarkdown(r) {
  const lines = [`## X 自動投稿 ${r.date}`, '', `- 結果: **${RESULT_JA[r.result] || r.result}**`, `- mode: \`${r.mode}\`（ポリシー: \`${r.policyMode}\`）`];
  if (r.slug) lines.push(`- 記事: \`${r.slug}\``);
  if (r.reason) lines.push(`- 理由: ${r.reason}`);
  if (r.textMode) lines.push(`- 文面の作り方: ${TEXT_MODE_JA[r.textMode] || r.textMode}${r.draftType ? `（型: ${r.draftType}）` : ''}`);
  for (const x of r.rejected || []) lines.push(`  - 使わなかった候補: ${TEXT_MODE_JA[x.mode] || x.mode} … ${x.reason}`);
  if (r.weighted) lines.push(`- 文字数（X の数え方）: ${r.weighted} / 280`);
  if (r.livePage) lines.push(`- 本番の記事: HTTP ${r.livePage.status}（${r.livePage.attempts} 回目）`);
  if (r.media) lines.push(`- 画像: ${r.media.variant === 'image' ? '画像カードを付ける' : r.media.variant === 'food' ? `料理のイメージ写真を付ける（${r.media.credit || ''}）` : r.media.variant === 'photo' ? `店の写真を付ける（${r.media.credit || ''}）` : '付けない（リンクカードで見せる）'}（${r.media.reason}）`);
  if (r.ogImage) lines.push(`- リンクカードの画像: ${r.ogImage.ok ? 'OK' : `出ない見込み（${r.ogImage.reason}）`}`);
  if (r.tweetUrl) lines.push(`- 投稿: ${r.tweetUrl}`);
  if (r.longPost) lines.push(`- 長いポスト: ${r.longPost.ok ? `1つにまとめて送った（続き ${r.longPost.sections} 件）` : `断られたのでスレッドで送り直した（${r.longPost.reason}）`}`);
  if (r.replies) lines.push(`- 返信（続き）: ${r.repliesPosted != null ? `${r.repliesPosted} / ` : ''}${r.replies.length} 件${r.repliesFailed ? `（途中で止まった: ${r.repliesFailed}）` : ''}`);
  if (r.credentials) {
    const ja = { set: '登録済み', empty: '空（未登録）', bad_format: '形が違う（別の欄の値の疑い）', looks_access_token: 'Access Token の値が入っている疑い', duplicate: 'ほかの名前と同じ値' };
    lines.push(`- 鍵（値は出さない）: ${CREDENTIAL_NAMES.map((n) => `${n}=${ja[r.credentials[n]]}`).join('・')}`);
    for (const [n, shape] of Object.entries(r.credentialShapes || {})) lines.push(`  - ${n} の形: ${shape}`);
  }
  if (r.text) lines.push('', '### 文面', '', '```', r.text, '```');
  (r.replies || []).forEach((t, i) => lines.push('', `### 返信 ${i + 1}`, '', '```', t, '```'));
  return lines.join('\n') + '\n';
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const r = await run(args);
  // 試運転では検査に落ちても終了コードは 0（結果は要約に出す。試運転の間に毎日ジョブの失敗メールを出さない）
  if (r.mode !== 'live') r.exitCode = 0;
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summaryMarkdown(r));
  if (args.json) console.log(JSON.stringify(r, null, 2));
  else process.stdout.write(summaryMarkdown(r));
  process.exitCode = r.exitCode;
}

if (require.main === module) {
  main().catch((e) => { console.error(e.stack || String(e)); process.exitCode = 1; });
}

module.exports = { run, parseArgs, effectiveMode, findEntry, todayJst, waitForLivePage, checkOgImage, credentials, credentialStatus, credentialShape, summaryMarkdown };
