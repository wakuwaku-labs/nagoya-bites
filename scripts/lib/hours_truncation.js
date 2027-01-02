'use strict';
/**
 * 途中で切れた営業時間の検出と補正（SEO-165）。
 *
 * 背景: スプレッドシート由来の営業時間が60字で切れて入っている店があり（「…日: 17:0」）、店舗ページ・モーダル・
 * 構造化データに切れた断片がそのまま出ていた。時間を推測で補わない（制約10）ため、次の2段で扱う。
 *   1. 同じホットペッパーID の API の open が、切れた断片で始まっているときだけ API の値で埋める（前方一致が確認の証跡）
 *   2. 埋められない店は、最後まで読める部分だけ残し、続きは店の掲載ページで確認と分かる形にする
 */
const LIMIT = 60;
const NOTE = '（続きは店の掲載ページで確認）';
const RANGE_END = /\d{1,2}:\d{2}[～〜~-](?:翌)?\d{1,2}:\d{2}/g;

// 60字ちょうどで、文として終わっていない営業時間だけを「切れている」とみなす。
// 終わりが「）」か「12:30」のような完全な時刻なら、たまたま60字で終わった正しい値として触らない。
function isTruncatedHours(h) {
  const s = String(h || '');
  if (s.length !== LIMIT) return false;
  if (/[）)]$/.test(s)) return false;
  if (/[～〜~-](?:翌)?\d{1,2}:\d{2}$/.test(s)) return false;
  return true;
}

// 最後まで読める部分: 最後の「）」か、最後の完全な時間帯（開始～終了）までで切る
function readablePart(h) {
  const s = String(h || '');
  let end = Math.max(s.lastIndexOf('）'), s.lastIndexOf(')'));
  end = end >= 0 ? end + 1 : 0;
  let m;
  RANGE_END.lastIndex = 0;
  while ((m = RANGE_END.exec(s))) end = Math.max(end, m.index + m[0].length);
  return s.slice(0, end).trim();
}

function hasNote(h) { return String(h || '').endsWith(NOTE); }

// API の open が切れた断片で始まっていれば、その全文を返す（無ければ null）
function completeFromApi(cut, apiOpen) {
  const a = String(apiOpen || '').trim();
  const c = String(cut || '');
  if (a.length > c.length && a.startsWith(c)) return a;
  return null;
}

// 切れた営業時間を直す。{ hours, action: 'keep'|'filled'|'trimmed' } を返す
function fixHours(h, apiOpen) {
  if (!isTruncatedHours(h)) return { hours: h, action: 'keep' };
  const full = completeFromApi(h, apiOpen);
  if (full) return { hours: full, action: 'filled' };
  const part = readablePart(h);
  return { hours: part ? part + NOTE : '', action: 'trimmed' };
}

// 構造化データ・機械判定に使ってよい営業時間か（切れた断片の注記つきは使わない）
function isCompleteHours(h) { return !!h && !hasNote(h); }

module.exports = { LIMIT, NOTE, isTruncatedHours, readablePart, completeFromApi, fixHours, hasNote, isCompleteHours };
