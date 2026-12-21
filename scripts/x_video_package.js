#!/usr/bin/env node
'use strict';
/**
 * X に動画つきで出す1本分の荷物を作り、GitHub の下書きリリースに置く（Mac で実行・Ondine #3874・docs/decisions/0094）。
 * X には何も送らない。送るのは .github/workflows/x-video.yml（手動起動・試運転が既定）。
 *
 *   node scripts/x_video_package.js --slug midori-queue --post <post.md> --video <reel.mp4> [--made-with-ai] [--replace] [--upload]
 *
 * - 文面は post.md の「## X 投稿文」の節をそのまま使う
 * - --upload が無ければ検査だけ（下書きリリースも作らない）
 * - 最後に出す package（manifest.json の sha256）を x-video.yml に渡す。動画・文面・AI ラベルのどれが変わっても値が変わるので、
 *   承認した物と違う物は送れない
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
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
    else throw new Error(`知らない指定です: ${k}`);
  }
  return a;
}

function main(argv) {
  const a = parseArgs(argv);
  if (!V.SLUG_RE.test(a.slug || '') || !a.post || !a.video) throw new Error('--slug（英小文字・数字・ハイフン）・--post・--video が要ります');
  const text = extractPostText(fs.readFileSync(a.post, 'utf8'));
  if (!text) throw new Error('post.md の「## X 投稿文」の節が1つに決まらないか、空です');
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

module.exports = { extractPostText, videoIssues, parseArgs };
