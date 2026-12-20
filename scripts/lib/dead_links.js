'use strict';
/**
 * scripts/lib/dead_links.js — 「ページが無い」と確かめた外部リンクの台帳の読み書き（Ondine #3756）
 *
 * 台帳は data/external_links_dead.json。書くのは scripts/audit_external_links.js だけ（手で書かない）。
 *   dead       別の日に2回以上、ページが無い（404・410・ドメイン無し）と確かめた URL。画面に出さない
 *   candidates 1回だけ見つけた URL。次の回にもう一度開いて、まだ無ければ dead に移す。画面には出したまま
 *
 * ホットペッパーの掲載終了は「掲載の契約が終わった」だけで、閉店とは限らない（scripts/audit_store_link_identity.js の
 * closures と同じ扱い）。だから店は残し、開けない予約ボタンだけを出さない。
 */

const fs = require('fs');
const path = require('path');

const LEDGER_PATH = path.join(__dirname, '..', '..', 'data', 'external_links_dead.json');
const COMMENT = '外部サイトのうち「ページが無い」と確かめたリンク。scripts/audit_external_links.js が書く（手で書かない）。dead=別の日に2回確かめた物（画面に出さない）／candidates=1回だけ見つけた物（次の回に確かめ直す）。docs/decisions/0092';

function emptyLedger() {
  return { _comment: COMMENT, dead: {}, candidates: {} };
}

function loadLedger(file = LEDGER_PATH) {
  if (!fs.existsSync(file)) return emptyLedger();
  // 壊れた JSON は黙って空にしない（空にすると切れたボタンが全部戻る）
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { ...emptyLedger(), ...raw, dead: raw.dead || {}, candidates: raw.candidates || {} };
}

function sortKeys(o) {
  return Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
}

function saveLedger(ledger, file = LEDGER_PATH) {
  const out = { _comment: COMMENT, dead: sortKeys(ledger.dead), candidates: sortKeys(ledger.candidates) };
  fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
}

/** 比べるための形。https/http・www・末尾の / と、ホットペッパーの ?vos= などの計測用の印の違いを無視する */
function linkKey(url) {
  const s = String(url || '').trim().replace(/&amp;/gi, '&');
  const hp = /^https?:\/\/(?:www\.)?hotpepper\.jp\/str(J\d+)\/?(?:[?#].*)?$/i.exec(s);
  if (hp) return 'hotpepper:' + hp[1].toUpperCase();
  return s.replace(/^https?:\/\/(www\.)?/i, '').replace(/#.*$/, '').replace(/\/$/, '');
}

let cached = null;
function deadKeys(file = LEDGER_PATH) {
  const mtime = fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0;
  if (!cached || cached.file !== file || cached.mtime !== mtime) {
    cached = { file, mtime, keys: new Set(Object.keys(loadLedger(file).dead).map(linkKey)) };
  }
  return cached.keys;
}

/** その URL は「ページが無い」と確かめた物か */
function isDeadUrl(url, file = LEDGER_PATH) {
  return !!url && deadKeys(file).has(linkKey(url));
}

/** ホットペッパーの店のページ（strJ…）が掲載終了か。id は 'J001234567' */
function isDeadHotpepper(id, file = LEDGER_PATH) {
  return /^J\d+$/i.test(String(id || '').trim()) && deadKeys(file).has('hotpepper:' + String(id).trim().toUpperCase());
}

module.exports = { LEDGER_PATH, emptyLedger, loadLedger, saveLedger, linkKey, isDeadUrl, isDeadHotpepper };
