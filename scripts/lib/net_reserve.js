'use strict';
/**
 * scripts/lib/net_reserve.js — ネット予約を受け付けていない店のボタンの言葉（SEO-162・Ondine #4003・#4223）
 *
 * ホットペッパーにページがあっても、ネット予約を受けない店がある。その店のリンクに「今すぐ予約」と書くと、
 * 押した先で予約できない。台帳（data/hotpepper_no_net_reserve.json）に載っている店だけ言葉を変える。
 * 台帳を書くのは scripts/check_hotpepper_net_reserve.js（手で書かない）。
 */
const fs = require('fs');
const path = require('path');

const LEDGER_PATH = path.join(__dirname, '..', '..', 'data', 'hotpepper_no_net_reserve.json');
const VIEW_LABEL = 'ホットペッパーで見る';
const COMMENT = 'ホットペッパーの店のページでネット予約を受け付けていない店・ページが消えた店（stores: 店のID → 初めて確かめた日）。公開ページのボタンは「予約」と書かず「ホットペッパーで見る」にする。reservable は受け付けていると確かめた店。書くのは scripts/check_hotpepper_net_reserve.js（手で書かない）';

const sortKeys = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

function loadLedger(file = LEDGER_PATH) {
  // 壊れた JSON は黙って空にしない（空にすると「予約」のボタンが全部戻る）
  const raw = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  return { stores: raw.stores || {}, reservable: raw.reservable || {}, lastRun: raw.lastRun || null };
}

function saveLedger(ledger, file = LEDGER_PATH) {
  const out = { _comment: COMMENT, lastRun: ledger.lastRun, stores: sortKeys(ledger.stores), reservable: sortKeys(ledger.reservable) };
  fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
}

/**
 * ホットペッパーの店のページの HTML から 'none'（ネット予約を受けない）/ 'ok' / 'unknown' を返す。
 * none は予約を始めるボタンが1つも無く、かつ「受け付けていません」の欄があるか、空席の欄そのものが無い店のページ
 */
function classifyReservePage(html) {
  const s = String(html || '');
  const refused = /class="noReserveText">現在[^<]*予約を受け付けていません/.test(s);
  const button = /jscOpenReserveModalTrigger|jscInputReserveConditionModalTrigger/.test(s);
  if (refused) return button ? 'unknown' : 'none';
  if (button) return 'ok';
  // 空席の欄が無い形の店のページ（掲載だけの店）。店のページだと分かる目印があるときに限る
  return /class="shopName/.test(s) && !/reservationStatus/.test(s) ? 'none' : 'unknown';
}

let cached = null;
function noNetReserve(jcode) {
  if (!cached) cached = new Set(Object.keys(loadLedger().stores));
  return cached.has(String(jcode || '').toUpperCase());
}

/** ボタンの言葉。ネット予約を受けない店だけ「ホットペッパーで見る」にする */
function reserveLabel(jcode, label) {
  return noNetReserve(jcode) ? VIEW_LABEL : label;
}

// 生の URL と、アフィリエイト経由の URL エンコードされた形の両方
const ANCHOR = /<a\b([^>]*?href="[^"]*hotpepper\.jp(?:\/|%2[Ff])str(J\d+)[^"]*"[^>]*)>([^<]*)<\/a>/g;

/**
 * 書き出し済みの HTML の、ネット予約を受けない店へのリンクから「予約」の言葉を外す（純関数）。
 * 生成器が作り直さないページ（手書きの特集・過去の記事）はこれで直す
 */
function relabelHtml(html, isNone = noNetReserve) {
  return String(html).replace(ANCHOR, (m, attrs, id, text) => {
    if (!isNone(id) || !/予約|空席/.test(text)) return m;
    const arrow = /\s*→\s*$/.exec(text);
    const fixed = attrs.replace(/(aria-label|title)="[^"]*(予約|空席)[^"]*"/g, `$1="${VIEW_LABEL}"`);
    return `<a${fixed}>${VIEW_LABEL}${arrow ? ' →' : ''}</a>`;
  });
}

// 食べログは受付を確かめられないので、自分のボタン（「食べログで…予約…」）は「食べログで見る」にする。出典として引く記事の題は触らない
const TABELOG_BUTTON = /(<a\b[^>]*?href="https:\/\/tabelog\.com\/[^"]*"[^>]*>)食べログで[^<]*予約[^<]*(<\/a>)/g;
function relabelTabelog(html) {
  return String(html).replace(TABELOG_BUTTON, '$1食べログで見る$2');
}

/**
 * 受けない店の、店のページそのもの（stores/<ID>.html）の見出し・説明文・読み上げ名・構造化データからも「予約」を外す。
 * 一覧から外れた古い店のページは gen-store-pages.js が作り直さないので、ここで直す
 */
function relabelStorePage(html, site = 'ホットペッパー') {
  return String(html)
    .replace(/,\s*"acceptsReservations": true(?=\s*[,}])/g, '')
    .replace(/"acceptsReservations": true,\s*/g, '')
    .replace('<h2>予約・情報を確認</h2>', '<h2>情報を確認</h2>')
    .replace(/(class="nb-action-bar" role="region" aria-label="[^"]*の)予約・/, `$1${site}・`)
    .replace(/(content="[^"]*)予約・(地図・口コミを1ページで確認できます)/g, '$1$2');
}

module.exports = { relabelTabelog, relabelStorePage, noNetReserve, reserveLabel, classifyReservePage, relabelHtml, loadLedger, saveLedger, VIEW_LABEL, LEDGER_PATH };
