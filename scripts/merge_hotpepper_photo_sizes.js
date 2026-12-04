#!/usr/bin/env node
'use strict';
/**
 * scripts/merge_hotpepper_photo_sizes.js — data/hotpepper_photo_sizes.json 専用の git マージドライバ
 *
 * なぜ要るか（2026-12-03・12-04 に日次ジャーナルが2日止まった）:
 *   写真の幅の台帳は2か所が書く。毎朝のビルド（build.yml の measure_hotpepper_photo_sizes.js）と、
 *   ジャーナルの生成（generate_daily_draft.js のリンク画像選び・ADR 0083）。並び順の隣どうしに
 *   別々の写真を足すだけで、git は行の衝突と見なす。ジャーナル側の未コミットの追記が
 *   pull --rebase --autostash の戻しで衝突し、以後の実行が「未解決の衝突」で毎朝止まった。
 *   中身は「写真ID → 幅」の表なので、両方の追記を残すのが正解（agent-backlog.md の union と同じ考え）。
 *
 * 使い方（git が呼ぶ）: node scripts/merge_hotpepper_photo_sizes.js <base> <ours> <theirs>
 *   .gitattributes の `data/hotpepper_photo_sizes.json merge=hpsizes` と、各クローンで
 *   `git config merge.hpsizes.driver "node scripts/merge_hotpepper_photo_sizes.js %O %A %B"`（run_journal_local.sh が登録）。
 *   結果は <ours> に書く。写真ごとに3方向で決める: 片方だけ変えたらその値、両方が違う値に変えたら <ours>
 *   （rebase・stash の戻しでは <ours> が取り込んだ origin 側＝先に測った値）。消したものは消す。
 *   JSON として読めないときは何も書かず 1 で終わる（git は従来どおり衝突として残す＝黙って壊さない）。
 */

const fs = require('fs');

function readJson(file, { allowMissing = false } = {}) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (allowMissing) return null;
    throw e;
  }
  if (allowMissing && text.trim() === '') return null; // 片方で新規に作られたとき base は空
  return JSON.parse(text);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** 3方向で写真ごとに合わせる。base は null 可。 */
function mergeSizes(base, ours, theirs) {
  const b = (base && base.sizes) || {};
  const o = (ours && ours.sizes) || {};
  const t = (theirs && theirs.sizes) || {};
  const out = {};
  for (const k of new Set([...Object.keys(o), ...Object.keys(t), ...Object.keys(b)])) {
    const inB = k in b; const inO = k in o; const inT = k in t;
    const oChanged = inO !== inB || (inO && !same(o[k], b[k]));
    const tChanged = inT !== inB || (inT && !same(t[k], b[k]));
    let pick; // [存在するか, 値]
    if (oChanged) pick = [inO, o[k]];
    else if (tChanged) pick = [inT, t[k]];
    else pick = [inO, o[k]];
    if (pick[0]) out[k] = pick[1];
  }
  const doc = { ...(theirs || {}), ...(ours || {}) };
  doc.sizes = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
  return doc;
}

function main(argv) {
  const [basePath, oursPath, theirsPath] = argv;
  if (!oursPath || !theirsPath) {
    console.error('使い方: node scripts/merge_hotpepper_photo_sizes.js <base> <ours> <theirs>');
    return 2;
  }
  let base; let ours; let theirs;
  try {
    base = basePath ? readJson(basePath, { allowMissing: true }) : null;
    ours = readJson(oursPath);
    theirs = readJson(theirsPath);
  } catch (e) {
    console.error(`hotpepper_photo_sizes のマージ: JSON を読めないので衝突のまま残します（${e.message}）`);
    return 1;
  }
  const doc = mergeSizes(base, ours, theirs);
  fs.writeFileSync(oursPath, JSON.stringify(doc, null, 1) + '\n');
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { mergeSizes, main };
