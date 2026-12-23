'use strict';
/**
 * 住所の二重表記を直す（FB-004・2026-12-23）。
 * Hot Pepper の住所欄は「愛知県名古屋市守山区脇田町」+「愛知県名古屋市守山区脇田町-121」のように、
 * 町名までの文字列と詳しい住所が続けて入ることがある。後ろの詳しい方だけを残す。
 * 後ろが前の続き（同じ町名で始まる）と確かめられた場合だけ直す。「愛知県水産会館」のような
 * 建物名は町名が続かないので触らない（検証できる事実だけで判定する）。
 */
const nfkc = (s) => String(s).normalize('NFKC');
const stripPrefCity = (s) => nfkc(s).replace(/^\s+/, '').replace(/^愛知県/, '').replace(/^名古屋市/, '').replace(/\s+/g, '');

function dedupAddress(address) {
  const s = String(address == null ? '' : address);
  if (!s.startsWith('愛知県名古屋市')) return s;
  for (let i = 7; i < s.length; i++) {
    if (!(s.startsWith('愛知県', i) || s.startsWith('名古屋市', i))) continue;
    const head = s.slice(0, i).trim();
    const tail = s.slice(i).trim();
    const headTown = stripPrefCity(head).replace(/[0-9]+$/, '');
    const tailTown = stripPrefCity(tail);
    if (headTown.length >= 3 && tailTown.startsWith(headTown)) {
      return '愛知県名古屋市' + tail.replace(/^愛知県/, '').replace(/^名古屋市/, '');
    }
  }
  return s;
}
module.exports = { dedupAddress };
