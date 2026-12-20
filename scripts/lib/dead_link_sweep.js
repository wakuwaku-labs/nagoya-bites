'use strict';
/**
 * scripts/lib/dead_link_sweep.js — 手書き・日次生成の HTML（記事・特集）から、台帳に載った切れたリンクを外す（Ondine #3756）
 *
 * - 情報源欄（.source-note）: リンクだけを外し、出典の名前と掲載日は残して「公開終了」と書く。
 *   出典が消えた事実も読者に見せる（出典そのものを無かったことにしない）。
 * - 予約・公式などのボタン（class に link / btn / reserve / cta を含む <a>）: ボタンごと外す（押しても開けないため）。
 * - 本文の中のリンク: 文字を残してリンクだけを外す。
 * 2回流しても結果は同じ（冪等）。
 */

const { classifyHref } = require('./internal_links');
const { normalizeUrl } = require('./external_links');

const ANCHOR = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
const ENDED = '<span class="source-date">（公開終了）</span>';

function attr(attrs, name) {
  const m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(attrs);
  return m ? (m[1] !== undefined ? m[1] : m[2]) : null;
}

function isButton(attrs) {
  return /(^|[\s_-])(link|btn|button|reserve|cta)([\s_-]|$)/i.test(attr(attrs, 'class') || '');
}

/** 触ってはいけない範囲（script・style・コメント）の位置 */
function skipRanges(html) {
  const out = [];
  const re = /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>/gi;
  let m;
  while ((m = re.exec(html))) out.push([m.index, m.index + m[0].length]);
  return out;
}

function sourceRanges(html) {
  const out = [];
  const re = /<div class="source-note">[\s\S]*?<\/div>/gi;
  let m;
  while ((m = re.exec(html))) out.push([m.index, m.index + m[0].length]);
  return out;
}

const within = (ranges, i) => ranges.some(([a, b]) => i >= a && i < b);

/**
 * @param {string} html
 * @param {(url: string) => boolean} isDead
 * @returns {{ html: string, changes: { url: string, where: 'source'|'button'|'text', label: string }[] }}
 */
function sweepHtml(html, isDead) {
  const skips = skipRanges(html);
  const sources = sourceRanges(html);
  const changes = [];
  const out = html.replace(ANCHOR, (all, attrs, inner, offset) => {
    if (within(skips, offset)) return all;
    const href = attr(attrs, 'href');
    if (!href) return all;
    const raw = href.replace(/&amp;/gi, '&');
    const c = classifyHref(raw, 'index.html');
    if (c.kind !== 'skip' || c.reason !== 'external') return all;
    const url = normalizeUrl(raw);
    if (!isDead(url)) return all;
    const label = inner.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    if (within(sources, offset)) {
      changes.push({ url, where: 'source', label });
      return inner + ENDED;
    }
    if (isButton(attrs)) {
      changes.push({ url, where: 'button', label });
      return '';
    }
    changes.push({ url, where: 'text', label });
    return inner;
  });
  return { html: out, changes };
}

module.exports = { sweepHtml };
