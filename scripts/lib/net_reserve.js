'use strict';
/**
 * scripts/lib/net_reserve.js — ネット予約を受け付けていない店のボタンの言葉（SEO-162・Ondine #4003）
 *
 * ホットペッパーにページがあっても、ネット予約を受けない店がある。その店のリンクに「今すぐ予約」と書くと、
 * 押した先で予約できない。台帳（data/hotpepper_no_net_reserve.json）に載っている店だけ言葉を変える。
 */
const fs = require('fs');
const path = require('path');

const LEDGER_PATH = path.join(__dirname, '..', '..', 'data', 'hotpepper_no_net_reserve.json');
const VIEW_LABEL = 'ホットペッパーで見る';

let cached = null;
function noNetReserve(jcode) {
  if (!cached) cached = new Set(Object.keys(JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8')).stores));
  return cached.has(String(jcode || '').toUpperCase());
}

/** ボタンの言葉。ネット予約を受けない店だけ「ホットペッパーで見る」にする */
function reserveLabel(jcode, label) {
  return noNetReserve(jcode) ? VIEW_LABEL : label;
}

module.exports = { noNetReserve, reserveLabel, VIEW_LABEL, LEDGER_PATH };
