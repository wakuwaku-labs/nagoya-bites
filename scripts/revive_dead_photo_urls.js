#!/usr/bin/env node
/**
 * 配信終了の台帳（data/dead_photo_urls.json）の写真を毎回確かめ直す（Ondine #3593）。
 *
 * 2026-12-06 に台帳へ入った19件のうち9件は、1週間後には _480 が配信されていた（CDN の一時的な 404 か、
 * 一部の大きさだけの終了）。台帳は項目を消さないので、そのままでは写真が永久に戻らない。
 *   _480 が 200 … 項目に replacement（その URL）を付ける。build.js はこの URL を使う
 *   replacement が 404/410 を2回連続 … replacement を外して写真なしに戻す
 *   それ以外（タイムアウト・5xx 等） … 変えない
 * _238 だけ残る写真は戻さない（小さく、引き伸ばすと粗くなるため）。
 *
 *   node scripts/revive_dead_photo_urls.js            # 台帳を書き換える
 *   node scripts/revive_dead_photo_urls.js --dry-run  # 件数だけ表示
 */
'use strict';

const fs = require('fs');
const { REGISTRY_PATH, loadRegistry } = require('./lib/dead_photo_urls');
const { judgeLiveness, mapWithConcurrency } = require('./lib/photo_url_liveness');

const url480 = (url) => String(url || '').replace(/(?:_\d+)?\.jpg$/, '_480.jpg');

/** 台帳の項目を確かめ直して書き換える。judge は URL → { verdict, status }。 */
async function revive(entries, judge, today) {
  let revived = 0;
  let lost = 0;
  await mapWithConcurrency(entries, 8, async (e) => {
    const url = e.replacement || url480(e.url);
    const r = await judge(url);
    if (!e.replacement && r.verdict === 'ok' && r.status === 200) {
      e.replacement = url;
      e.revivedAt = today;
      revived++;
    } else if (e.replacement && r.verdict === 'dead') {
      delete e.replacement;
      delete e.revivedAt;
      lost++;
    }
  });
  return { revived, lost };
}

async function main() {
  const registry = loadRegistry();
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const { revived, lost } = await revive(registry.entries, judgeLiveness, today);
  const total = registry.entries.filter((e) => e.replacement).length;
  console.log(`配信終了の台帳 ${registry.entries.length}件: 今回戻した ${revived}件 / 今回また終了 ${lost}件 / 戻っている写真 ${total}件`);
  if ((revived || lost) && !process.argv.includes('--dry-run')) {
    fs.writeFileSync(REGISTRY_PATH, JSON.stringify(registry, null, 2) + '\n', 'utf8');
  }
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { revive, url480 };
