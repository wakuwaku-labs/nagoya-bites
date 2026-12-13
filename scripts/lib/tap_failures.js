#!/usr/bin/env node
'use strict';
/**
 * npm test（node --test の TAP 出力）2つを比べ、PR だけで落ちた試験があるかを判定する（docs/decisions/0089）。
 *
 * 使い方: node scripts/lib/tap_failures.js <PR の出力> <main の出力>
 *   終了コード 0 = PR の失敗はすべて main でも落ちている / 1 = PR だけで落ちた試験がある・失敗の名前を読めない
 * 使う所: .github/workflows/routine-pr-automerge.yml（データだけのルーチンPR）
 */
const fs = require('fs');

/** TAP の出力から、落ちた試験の名前の集合を返す（番号は PR と main でずれるので捨てる） */
function failedNames(tap) {
  const names = new Set();
  for (const line of String(tap).split(/\r?\n/)) {
    const m = line.match(/^\s*not ok \d+ - (.+?)\s*$/);
    // "# SKIP" と "# TODO" は失敗に数えない（TAP の決まり）
    if (m && !/\s#\s*(SKIP|TODO)\b/i.test(m[1])) names.add(m[1]);
  }
  return names;
}

/** @returns {{ok:boolean, onlyInPr:string[], shared:string[], reason:string|null}} */
function compare(prTap, mainTap) {
  const pr = failedNames(prTap);
  const main = failedNames(mainTap);
  if (pr.size === 0) return { ok: false, onlyInPr: [], shared: [], reason: 'PR の出力から落ちた試験の名前を読めない（試験が途中で止まった可能性）' };
  const onlyInPr = [...pr].filter((n) => !main.has(n));
  const shared = [...pr].filter((n) => main.has(n));
  return { ok: onlyInPr.length === 0, onlyInPr, shared, reason: onlyInPr.length ? 'PR だけで落ちた試験がある' : null };
}

module.exports = { failedNames, compare };

if (require.main === module) {
  const [a, b] = process.argv.slice(2);
  if (!a || !b) { console.error('使い方: tap_failures.js <PR の出力> <main の出力>'); process.exit(1); }
  const r = compare(fs.readFileSync(a, 'utf8'), fs.readFileSync(b, 'utf8'));
  for (const n of r.shared) console.log(`main でも落ちている: ${n}`);
  for (const n of r.onlyInPr) console.log(`❌ PR だけで落ちた: ${n}`);
  console.log(r.ok ? '✅ PR が原因の失敗はありません' : `❌ ${r.reason}`);
  process.exit(r.ok ? 0 : 1);
}
