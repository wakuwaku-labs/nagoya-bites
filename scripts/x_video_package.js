#!/usr/bin/env node
'use strict';
/**
 * X に動画つきで出す1本分の荷物を作り、GitHub の下書きリリースに置く（Mac で実行・Ondine #3874・docs/decisions/0094）。
 * X には何も送らない。送るのは .github/workflows/x-video.yml（手動起動・試運転が既定）。
 *
 *   node scripts/x_video_package.js --slug midori-queue --post <post.md> --video <reel.mp4> [--made-with-ai] [--replace] [--upload]
 *
 * - 文面は post.md の「## X 投稿文」の節をそのまま使う
 * - Instagram と同じ形では出さない: 「## X 向けの作り替え」の節・Instagram キャプションとの違い・受け箱の動画との重複を検査（--ig-inbox か環境変数 NB_IG_INBOX で受け箱を差し替え）
 * - --upload が無ければ検査だけ（下書きリリースも作らない）
 * - 最後に出す package（manifest.json の sha256）を x-video.yml に渡す。動画・文面・AI ラベルのどれが変わっても値が変わるので、
 *   承認した物と違う物は送れない
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const V = require('./post_video_to_x');

const REPO = 'wakuwaku-labs/nagoya-bites';

/** post.md から「## X 投稿文…」の節の中身を取り出す。1つに決まらなければ null */
function extractPostText(md) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const heads = lines.map((l, i) => (/^##\s*X\s*投稿文/.test(l) ? i : -1)).filter((i) => i >= 0);
  if (heads.length !== 1) return null;
  const rest = lines.slice(heads[0] + 1);
  const end = rest.findIndex((l) => /^##\s/.test(l));
  let body = (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
  const fence = body.match(/^```[^\n]*\n([\s\S]*?)\n```$/);
  if (fence) body = fence[1].trim();
  return body || null;
}

/** ffprobe の JSON を、X に出せる動画かどうかの問題の一覧にする（空なら合格） */
function videoIssues(probe) {
  const v = (probe.streams || []).find((s) => s.codec_type === 'video');
  const a = (probe.streams || []).find((s) => s.codec_type === 'audio');
  const issues = [];
  if (!v) return ['no_video'];
  if (v.codec_name !== 'h264') issues.push(`codec:${v.codec_name}`);
  if (v.pix_fmt !== 'yuv420p') issues.push(`pix_fmt:${v.pix_fmt}`);
  if (!a) issues.push('no_audio');
  else if (a.codec_name !== 'aac') issues.push(`audio:${a.codec_name}`);
  const [n, d] = String(v.avg_frame_rate || '0/1').split('/').map(Number);
  const fps = d ? n / d : 0;
  if (!(fps > 0 && fps <= 60)) issues.push(`fps:${fps}`);
  const sec = Number((probe.format || {}).duration);
  if (!(sec >= 0.5 && sec <= 140)) issues.push(`duration:${sec}`);
  // 1080x1920 は公式の目安（720x1280）より大きいが、@bide_taro の投稿で通っている（2026-10-25）
  if (Math.min(v.width, v.height) < 32 || Math.max(v.width, v.height) > 1920) issues.push(`size:${v.width}x${v.height}`);
  return issues;
}

/** post.md の「## <見出し>」の節の中身。見出しが1つに決まらなければ null（後ろの `## ` までを取る） */
function extractSection(md, headRe) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const heads = lines.map((l, i) => (headRe.test(l) ? i : -1)).filter((i) => i >= 0);
  if (heads.length !== 1) return null;
  const rest = lines.slice(heads[0] + 1);
  const end = rest.findIndex((l) => /^##\s/.test(l));
  let body = (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
  const fence = body.match(/^```[^\n]*\n([\s\S]*?)\n```$/);
  if (fence) body = fence[1].trim();
  return body || null;
}
const extractRewrite = (md) => extractSection(md, /^##\s*X\s*向けの作り替え/);
const extractInstagramCaption = (md) => extractSection(md, /^##\s*Instagram\s*キャプション/);

/** 比べる前に落とす物: URL・ハッシュタグ・空白・記号。全角半角は NFKC でそろえる */
function normalizeForCompare(s) {
  return String(s).normalize('NFKC').toLowerCase()
    .replace(/https?:\/\/\S+/g, '').replace(/[#＃]\S+/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}
function bigrams(t) { const m = new Map(); for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; }
/** 文字2つ組の Dice 係数（0〜1）。順序の入れ替えや語尾の違いにはある程度強い */
function similarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a); const B = bigrams(b);
  let hit = 0; for (const [g, n] of A) hit += Math.min(n, B.get(g) || 0);
  const total = Math.max(a.length - 1, 0) + Math.max(b.length - 1, 0);
  return total ? (2 * hit) / total : 0;
}
/** 1文目（。！？や改行まで）。ハッシュタグ・URL だけの行は飛ばす */
function firstSentence(s) {
  for (const part of String(s).replace(/\r\n/g, '\n').split(/[。！？!?\n]+/)) {
    const n = normalizeForCompare(part);
    if (n) return n;
  }
  return '';
}
const SAME_RATIO = 0.8; // 0.8 以上で止める。事実（店名・住所・時間）だけが共通の別の文は 0.5 前後に収まる
const MIN_LEN_FOR_RATIO = 20; // これより短い文は割合で止めず、完全一致と書き出し一致だけで止める
const MIN_LEN_FOR_OPENING = 6; // 書き出しがこれより短いと、たまたまの一致が多いので止めない

/** X の文面が Instagram キャプションとほぼ同じかの検査。問題の文の一覧（空なら合格） */
function captionIssues(xText, igCaption) {
  if (!igCaption) return [];
  const x = normalizeForCompare(xText); const ig = normalizeForCompare(igCaption);
  if (!x || !ig) return [];
  const out = [];
  const longEnough = Math.min(x.length, ig.length) >= MIN_LEN_FOR_RATIO;
  const ratio = similarity(x, ig);
  const contained = longEnough && (x.includes(ig) || ig.includes(x));
  if (x === ig || contained || (longEnough && ratio >= SAME_RATIO)) {
    out.push(`X の投稿文が Instagram キャプションとほぼ同じです（似ている度合い ${Math.round(Math.max(ratio, contained ? 1 : 0) * 100)}%）。X 用に書き出しと言い回しを書き直してください`);
  }
  const o1 = firstSentence(xText); const o2 = firstSentence(igCaption);
  if (!out.length && o1 && o1 === o2 && o1.length >= MIN_LEN_FOR_OPENING) {
    out.push('X の投稿文の書き出し（最初の1文）が Instagram キャプションと同じです。X で伸びる別の書き出しに変えてください');
  }
  return out;
}

const REWRITE_WORDS = /冒頭|フック|長さ|構成|画面|文字|テロップ|投稿文|書き出し|秒/;
const X_ONLY = /X\s*(だけ|のみ|専用)/i;
const NOT_FILLED = /^(なし|無し|同じ|変更なし|変えない|特になし|未定|tbd|todo|n\/a|-|—|…)[。.\s]*$/i;
/** 「## X 向けの作り替え」の節の検査。無い・実質空・雛形のままなら文を返す（空なら合格） */
function rewriteIssues(md) {
  const sec = extractRewrite(md);
  const how = '冒頭1〜2秒・長さや構成・画面の文字・投稿文のうち、Instagram 版から何を変えたかを書いてください（X だけに出す動画なら「X だけに出す」と書く）';
  if (!sec) return [`post.md に「## X 向けの作り替え」の節がありません。${how}`];
  const stripped = sec.replace(/<!--[\s\S]*?-->/g, '').trim();
  const plain = stripped.replace(/[\s\-*・>「」『』（）()]/g, '');
  const xOnly = X_ONLY.test(stripped);
  if (!plain || NOT_FILLED.test(plain)) return [`「## X 向けの作り替え」の中身が「${plain || '空'}」だけです。${how}`];
  if (/[◯○〇]{2,}|<[^>]+>|\bTODO\b|ここに書く|を書く[。）)]?$|^（?例/i.test(stripped) && !xOnly) return [`「## X 向けの作り替え」が雛形のままです。${how}`];
  if (!xOnly && (plain.length < 30 || !REWRITE_WORDS.test(stripped))) return [`「## X 向けの作り替え」が短すぎるか、何を変えたか読み取れません（30字以上で、冒頭・長さ・構成・画面の文字・投稿文のどれかに触れてください）。${how}`];
  return [];
}

/** Instagram の受け箱の場所。引数 > 環境変数 NB_IG_INBOX > 既定（ホームから組む） */
function defaultInboxDir(arg) {
  return arg || process.env.NB_IG_INBOX || path.join(os.homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs', 'Instagram投稿', 'nagoya_bites');
}
const VIDEO_EXT = /\.(mp4|mov|m4v)$/i;
/**
 * 動画が Instagram の受け箱（本体と、投稿済み・保留などの下位フォルダ）の物と同じハッシュなら issues に入れる。
 * 受け箱が無い・読めない（iCloud 未ダウンロードなど）ときは warnings に書いて通す。読むだけで動かさない。
 */
function inboxDuplicateCheck({ video, inboxDir }) {
  const issues = []; const warnings = [];
  let st;
  try { st = fs.statSync(inboxDir); } catch { st = null; }
  if (!st || !st.isDirectory()) {
    warnings.push(`Instagram の受け箱が見つからないため、同じ動画かの検査はできていません（${inboxDir}）。手元の Mac で実行すれば検査されます`);
    return { issues, warnings };
  }
  const size = fs.statSync(video).size;
  const dirs = [inboxDir];
  try { for (const e of fs.readdirSync(inboxDir, { withFileTypes: true })) if (e.isDirectory()) dirs.push(path.join(inboxDir, e.name)); } catch (e) { warnings.push(`受け箱の中を読めません（${e.code || e.message}）。同じ動画かの検査はできていません`); }
  let mine = null; let unread = 0; let missing = 0;
  for (const d of dirs) {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { unread++; continue; }
    for (const e of ents) {
      if (/^\..+\.(mp4|mov|m4v)\.icloud$/i.test(e.name)) { missing++; continue; }
      if (!e.isFile() || !VIDEO_EXT.test(e.name)) continue;
      const f = path.join(d, e.name);
      try {
        if (fs.statSync(f).size !== size) continue; // 大きさが違えば別の動画。ハッシュは計算しない
        mine = mine || crypto.createHash('sha256').update(fs.readFileSync(video)).digest('hex');
        if (crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') === mine) {
          issues.push(`動画が Instagram の受け箱の「${path.relative(inboxDir, f) || e.name}」と同じファイルです。Instagram 用とは別に、X 用に冒頭や構成を作り替えた動画を使ってください`);
        }
      } catch (err) { unread++; }
    }
  }
  if (missing) warnings.push(`受け箱の動画 ${missing} 本が iCloud からまだ落ちていないため、その分は同じ動画かの検査ができていません（brctl download で落とせます）`);
  if (unread) warnings.push(`受け箱の ${unread} か所が読めず（iCloud 未ダウンロードなど）、その分は同じ動画かの検査ができていません`);
  return { issues, warnings };
}

function parseArgs(argv) {
  const a = { madeWithAi: false, replace: false, upload: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--slug') a.slug = argv[++i];
    else if (k === '--post') a.post = argv[++i];
    else if (k === '--video') a.video = argv[++i];
    else if (k === '--made-with-ai') a.madeWithAi = true;
    else if (k === '--replace') a.replace = true;
    else if (k === '--upload') a.upload = true;
    else if (k === '--ig-inbox') a.igInbox = argv[++i];
    else throw new Error(`知らない指定です: ${k}`);
  }
  return a;
}

function main(argv) {
  const a = parseArgs(argv);
  if (!V.SLUG_RE.test(a.slug || '') || !a.post || !a.video) throw new Error('--slug（英小文字・数字・ハイフン）・--post・--video が要ります');
  const md = fs.readFileSync(a.post, 'utf8');
  const text = extractPostText(md);
  if (!text) throw new Error('post.md の「## X 投稿文」の節が1つに決まらないか、空です');
  // 媒体ごとに作り替える決まり（docs/decisions/0096）。Instagram と同じ冒頭・文・動画は出さない
  const inbox = inboxDuplicateCheck({ video: a.video, inboxDir: defaultInboxDir(a.igInbox) });
  for (const w of inbox.warnings) console.error(`警告: ${w}`);
  const own = [...rewriteIssues(md), ...captionIssues(text, extractInstagramCaption(md)), ...inbox.issues];
  if (own.length) throw new Error(`Instagram と同じ形のままです。直してください:\n- ${own.join('\n- ')}`);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', a.video], { encoding: 'utf8' }));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-x-video-'));
  try {
    fs.copyFileSync(a.video, path.join(dir, V.FILES.video));
    fs.writeFileSync(path.join(dir, V.FILES.text), text);
    const manifest = V.buildManifest({ dir, slug: a.slug, madeWithAi: a.madeWithAi });
    fs.writeFileSync(path.join(dir, V.FILES.manifest), JSON.stringify(manifest, null, 2) + '\n');
    const pkg = V.sha256(fs.readFileSync(path.join(dir, V.FILES.manifest)));
    const issues = [...videoIssues(probe), ...V.packageIssues({ dir, slug: a.slug, pkg })];
    if (issues.length) throw new Error(`X に出せない点があります: ${issues.join(' / ')}`);

    const tag = `x-video-${a.slug}`;
    if (a.upload) {
      const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const found = JSON.parse(gh(['release', 'list', '-R', REPO, '--limit', '100', '--json', 'tagName,isDraft'])).filter((r) => r.tagName === tag);
      if (found.some((r) => !r.isDraft)) throw new Error(`${tag} は下書きではないリリースとして存在します。触りません`);
      if (found.length && !a.replace) throw new Error(`${tag} の下書きがもうあります。置き換えるなら --replace を付けてください`);
      for (let i = 0; i < found.length; i++) gh(['release', 'delete', tag, '-R', REPO, '--yes']);
      gh(['release', 'create', tag, '-R', REPO, '--draft', '--title', tag, '--notes', 'X に出す動画の受け渡し用（公開しない）',
        ...Object.values(V.FILES).map((f) => path.join(dir, f))]);
    }
    console.log(JSON.stringify({ ok: true, uploaded: a.upload, tag, slug: a.slug, package: pkg, weighted: manifest.weighted, bytes: manifest.video.bytes, made_with_ai: manifest.made_with_ai }, null, 2));
    console.log(`試運転: gh workflow run x-video.yml -R ${REPO} -f slug=${a.slug} -f package=${pkg}`);
    console.log(`本番（本人の承認の後だけ）: 上に -f dry_run=false -f approval=<承認カードの番号> を足す`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(`止めました: ${e.message}`); process.exitCode = 1; }
}

module.exports = { extractPostText, extractSection, extractRewrite, extractInstagramCaption, normalizeForCompare, similarity, captionIssues, rewriteIssues, inboxDuplicateCheck, defaultInboxDir, videoIssues, parseArgs };
