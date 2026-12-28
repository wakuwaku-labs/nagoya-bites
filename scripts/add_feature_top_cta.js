#!/usr/bin/env node
/**
 * add_feature_top_cta.js
 *
 * 特集記事の**冒頭**に「店舗詳細＋予約」を一体化した CTA ブロックを冪等付与する（SEO-042）。
 *
 * ============================================================================
 * 背景
 * ============================================================================
 * SEO-036（特集冒頭に「店舗詳細を見る」3件以上）と SEO-013（人気特集本文冒頭に予約導線）は
 * **設置面も対象店も同じ**だったため統合した（→ SEO-042）。別々に実装すると同じ位置に
 * 2種類のボタン群が二重に生えるか、後から実装した側が先の設置を上書きしてしまう。
 *
 * 既存の scripts/add_feature_reservation_cta.js は「各店舗ブロックの直下」に予約リンクを足す。
 * 本スクリプトはそれとは設置面が異なり、**記事を開いた直後に見える位置**に上位3店への
 * 導線をまとめて置く。GA4 で 1訪問あたり 1.26 ページ・店舗詳細オープンが極小という
 * 状態に対し、「読む前に行動できる入口」を作るのが狙い。
 *
 * ============================================================================
 * 実在保証（CLAUDE.md 架空店ブロック）
 * ============================================================================
 * 掲載店は記事の ItemList JSON-LD（全特集で形式が統一されている）から取る。さらに
 *   - stores/JXXXXXXXX.html がリポジトリに実在すること
 *   - data/closed_stores.json に載っていないこと
 * を満たした店だけを CTA に出す。3店に満たない特集はスキップする（水増ししない）。
 *
 * ============================================================================
 * 冪等性と月次ロスターとの共存
 * ============================================================================
 * ブロックは TOP_CTA マーカーで囲み、再実行時は中身を作り直す。
 * 挿入位置は `<section class="art-body">` の直前＝ refresh_feature_rosters.js が
 * 差し替える `.store-list` コンテナの**外側**なので、月次の掲載店入替で消えない。
 * 掲載店が入れ替わったら本スクリプトを再実行すれば CTA も追従する
 * （build.yml のロスター更新ステップの後段で実行する想定）。
 *
 * 使い方:
 *   node scripts/add_feature_top_cta.js            # 閲覧上位の特集に付与
 *   node scripts/add_feature_top_cta.js --all      # ItemList を持つ全特集に付与
 *   node scripts/add_feature_top_cta.js --check    # 差分を出さず現状を報告（CI 用）
 *   node scripts/add_feature_top_cta.js --slug nagoya-hitsumabushi
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { reserveExitOnclick, featureStoreOnclick, withReserveAsk, storeNameById } = require('./lib/feature_tracking');
const { isRedirectStub } = require('./lib/store_orphans');
const { isDeadHotpepper } = require('./lib/dead_links');
const { noNetReserve, reserveLabel } = require('./lib/net_reserve');

const ROOT = path.join(__dirname, '..');
const FEATURES_DIR = path.join(ROOT, 'features');
const STORES_DIR = path.join(ROOT, 'stores');
const CLOSED_PATH = path.join(ROOT, 'data', 'closed_stores.json');
const SITE_METRICS = path.join(ROOT, 'data', 'site_metrics.json');
const GSC_METRICS = path.join(ROOT, 'data', 'gsc_metrics.json');

const START = '<!-- SEO-042:TOP-CTA:START -->';
const END = '<!-- SEO-042:TOP-CTA:END -->';
const CTA_STORE_COUNT = 3;

const closedRaw = fs.existsSync(CLOSED_PATH) ? fs.readFileSync(CLOSED_PATH, 'utf8') : '';

function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function isLinkable(jcode) {
  const file = path.join(STORES_DIR, jcode + '.html');
  if (!fs.existsSync(file)) return false;
  if (closedRaw.includes(jcode)) return false;
  // 誘導ページ（ISSUE-102・同じ店の新しいページへ移した古い ID）は店のページとして数えない。
  // 数えると冒頭の「店舗詳細」が誘導ページを、「今すぐ予約」が古い ID の HotPepper を指す（ISSUE-153 で発見）
  if (isRedirectStub(fs.readFileSync(file, 'utf8'))) return false;
  return true;
}

/**
 * 閲覧上位の特集 slug を実データから決める（決め打ちにしない）。
 * GA4 の topPages と GSC の topPages を合わせて features/*.html を拾う。
 */
function topFeatureSlugs() {
  const slugs = [];
  const push = (p) => {
    const m = String(p || '').match(/features\/([a-z0-9-]+)\.html/i);
    if (m && m[1] !== 'index' && !slugs.includes(m[1])) slugs.push(m[1]);
  };
  try {
    const ga = JSON.parse(fs.readFileSync(SITE_METRICS, 'utf8'));
    (ga.topPages || []).forEach(p => push(p.path));
  } catch (_) {}
  try {
    const gsc = JSON.parse(fs.readFileSync(GSC_METRICS, 'utf8'));
    (gsc.topPages || []).forEach(p => push(p.page));
    (gsc.pages || []).forEach(p => push(p.page));
  } catch (_) {}
  return slugs;
}

/**
 * 手書きの特集の ItemList の項目名は「店名（エリア）— ひとこと」の形のものがある。
 * 冒頭の区画に出す店名は、店カードと同じ店名だけにする（「（エリア）— ひとこと」を落とす）。
 * 「（アオノ）名古屋駅店」のように店名の途中にある括弧は、ダッシュで続かないので落とさない
 */
function stripListNote(name) {
  return String(name).replace(/\s*[（(][^）)]*[）)]\s*[—–]\s*.*$/, '').trim();
}

/** 記事の ItemList JSON-LD から掲載店（順位つき）を取り出す */
function storesFromItemList(html) {
  const out = [];
  const re = /"@type":"ListItem","position":(\d+),"name":"((?:[^"\\]|\\.)*)","url":"[^"]*\/stores\/(J\d+)\.html"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    out.push({ position: parseInt(m[1], 10), name: stripListNote(JSON.parse('"' + m[2] + '"')), jcode: m[3] });
  }
  return out.sort((a, b) => a.position - b.position);
}

/**
 * ItemList JSON-LD に URL が無い特集向けのフォールバック。
 * HTML 本文の .shop-name + ../stores/J*.html リンクのペアから掲載店を取り出す。
 *
 * パターン（全 17 対象特集で確認済み）:
 *   <div class="shop-name">店名</div>
 *   ... (数行以内) ...
 *   <a href="../stores/J004067962.html" ...>詳細ページを見る</a>
 *
 * position は DOM 出現順（1始まり）で付与する。
 */
function storesFromHtmlLinks(html) {
  const out = [];
  // .shop-name の位置とテキストを列挙
  const nameRe = /<div class="shop-name">([^<]*)<\/div>/g;
  const names = [];
  let nm;
  while ((nm = nameRe.exec(html)) !== null) {
    names.push({ pos: nm.index, name: nm[1].trim() });
  }
  if (names.length === 0) return out;

  // stores/J*.html リンクの位置と Jcode を列挙
  const linkRe = /href="\.\.\/stores\/(J\d+)\.html"/g;
  const links = [];
  let lm;
  while ((lm = linkRe.exec(html)) !== null) {
    links.push({ pos: lm.index, jcode: lm[1] });
  }
  if (links.length === 0) return out;

  // 各リンクに最近接の前方 .shop-name を対応付ける。
  // 特集の構造は「shop-name → (説明文) → 店舗リンク → 次の shop-name → …」で一貫しており、
  // リンク直前の shop-name が必ずその店のものになる。距離制限を設けない。
  const usedJcodes = new Set();
  for (const link of links) {
    if (usedJcodes.has(link.jcode)) continue;
    let best = null;
    for (const n of names) {
      if (n.pos < link.pos) {
        if (!best || n.pos > best.pos) best = n;
      }
    }
    if (best) {
      out.push({ position: out.length + 1, name: best.name, jcode: link.jcode });
      usedJcodes.add(link.jcode);
    }
  }
  return out;
}

/**
 * 同一ブランドの別店舗が CTA に並ぶのを避ける。
 *
 * ItemList の上位はしばしば同じ看板の支店で埋まる（実例: ひつまぶし特集の1〜3位が
 * 「備長」3店舗、手羽先特集の1〜3位が「むつみ」3店舗）。記事を開いて最初に見える
 * 「注目店 3軒」がチェーン1社の支店一覧では、読者が店を選ぶ助けにならない。
 * 正規化した店名の先頭 BRAND_KEY_LEN 文字を看板とみなし、重複を飛ばして次点を繰り上げる。
 * 重複除外の結果 3 軒に届かない場合のみ、除外した店を順位順に戻す（欠番にしない）。
 */
/**
 * 店名から「支店名」を落として看板だけを取り出す。
 *
 * 店名は概ね「看板 支店名」の分かち書きで、支店名は末尾が「店」で終わる
 * （住吉店 / 栄本町通店 / 大名古屋ビルヂング店 …）。末尾から「店」で終わるトークンを
 * 落として残りを連結したものを看板とみなし、**完全一致**で同一ブランドを判定する。
 *
 * 文字数による前方一致では判定できない。長さの閾値を4文字にすると
 * 「手羽先むつみ 住吉店」と「手羽先むつみ 本店」（看板の実体は3文字の"むつみ"）を
 * 取りこぼし、3文字にすると「山本屋総本家」と「山本屋本店」を同一視してしまう
 * （この2つは別会社で、サイトには両者の違いを解説した特集がある）。
 * 支店名を落とす方式ならどちらも正しく分かれる。
 */
function brandOf(name) {
  const tokens = String(name || '').normalize('NFKC').split(/[\s　]+/).filter(Boolean);
  const kept = tokens.slice();
  // 末尾から「〜店」トークンを落とす。ただし全部は落とさない（看板が消えるため）
  while (kept.length > 1 && /店$/.test(kept[kept.length - 1])) kept.pop();
  return kept.join('');
}

function sameBrand(a, b) {
  const ba = brandOf(a), bb = brandOf(b);
  return !!ba && ba === bb;
}

function pickDiverse(stores, want) {
  const picked = [];
  const skipped = [];
  for (const s of stores) {
    if (picked.some(p => sameBrand(p.name, s.name))) { skipped.push(s); continue; }
    picked.push(s);
    if (picked.length >= want) return picked;
  }
  // 多様性を優先した結果 3軒に満たないときは、飛ばした店を順位順に戻す
  for (const s of skipped) {
    if (picked.length >= want) break;
    picked.push(s);
  }
  return picked.sort((a, b) => a.position - b.position);
}

/**
 * CTA の挿入位置を決める。特集のテンプレートは3系統ある:
 *   1. `<section class="art-body">` を持つ型（nagoya-hitsumabushi 等）
 *   2. `<main>` 直下に lead-box を置く型（nagoya-solo-dining 等）
 *   3. `<div class="content">` に直接本文を置く季節特集型（nagoya-summer-2026 等）
 * いずれも「本文の最初の <h2> の直前」＝導入文の後・本編の前、という共通位置に寄せる。
 * どの入れ物も見つからない場合は h1 の後ろから最初の <h2> を探す。
 */
function insertionIndex(html) {
  const candidates = [
    html.indexOf('<section class="art-body">'),
    html.indexOf('<main'),
    html.indexOf('<div class="content">')
  ].filter(i => i >= 0);
  let from = candidates.length ? Math.min(...candidates) : -1;
  if (from < 0) {
    const h1 = html.indexOf('</h1>');
    from = h1 >= 0 ? h1 : -1;
  }
  if (from < 0) return -1;
  return html.indexOf('<h2', from);
}

function buildCta(stores, slug) {
  // 計測は生成時に書く（ISSUE-153）。後から add_feature_tracking.js で足すと、この区画を作り直す
  // 次の実行で消える。文字列は scripts/lib/feature_tracking.js の1本
  const items = stores.map(s => `
    <li class="topcta-item">
      <span class="topcta-name">${esc(s.name)}</span>
      <span class="topcta-actions">
        <a class="store-link" href="../stores/${s.jcode}.html" onclick="${featureStoreOnclick(s.jcode, slug)}">店舗詳細</a>
${isDeadHotpepper(s.jcode) ? '' : `        <a class="store-link" href="https://www.hotpepper.jp/str${s.jcode}/" target="_blank" rel="noopener" onclick="${reserveExitOnclick(storeNameById(s.jcode) || s.name, s.jcode, slug)}">${reserveLabel(s.jcode, '今すぐ予約')}</a>\n`}      </span>
    </li>`).join('');

  // DSN-003: 見た目は assets/css/nb.css の .topcta 一式が所有する。
  // ここではマークアップのみを返す（ページごとの <style> 埋め込みはしない）。
  return `${START}
<aside class="topcta" aria-label="この特集の注目店">
  <div class="topcta-head">この特集の注目店</div>
  <div class="topcta-sub">本文を読む前に動きたい方へ。この特集の先頭の${stores.length}軒の詳細${stores.every((s) => noNetReserve(s.jcode)) ? '' : 'と予約'}はこちらから。</div>
  <ul class="topcta-list">${items}
  </ul>
</aside>
${END}`;
}

/** 1本の特集の HTML に区画を入れた結果を返す（純関数）。next が無いときは書き換えない */
function applyToHtml(html, slug, opts = {}) {
  let all = storesFromItemList(html);
  const source = all.length > 0 ? 'itemlist' : 'html_links';
  if (all.length === 0) all = storesFromHtmlLinks(html);
  if (all.length === 0) return { status: 'no_itemlist' };

  const real = all.filter(s => isLinkable(s.jcode));
  if (real.length < CTA_STORE_COUNT) {
    // 実在確認できる店が3件に満たない場合は付けない（水増しも架空店も出さない）
    return { status: 'insufficient_real_stores', found: real.length, listed: all.length };
  }
  const usable = pickDiverse(real, CTA_STORE_COUNT);

  const block = buildCta(usable, slug);
  const hasBlock = html.includes(START) && html.includes(END);
  let next;
  if (hasBlock) {
    const re = new RegExp(START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    next = html.replace(re, block);
  } else {
    const at = insertionIndex(html);
    if (at < 0) return { status: 'no_anchor' };
    next = html.slice(0, at) + block + '\n\n' + html.slice(at);
  }
  // 予約導線を入れたページには予約申告プロンプトも入れる（冪等・ISSUE-153）
  next = withReserveAsk(next);

  const changed = next !== html;
  return {
    status: hasBlock ? (changed ? 'updated' : 'unchanged') : (opts.check ? 'would_add' : 'added'),
    source,
    stores: usable.map(s => `${s.jcode}:${s.name}`),
    next,
  };
}

function applyTo(slug, opts) {
  const file = path.join(FEATURES_DIR, slug + '.html');
  if (!fs.existsSync(file)) return { slug, status: 'missing_file' };
  const html = fs.readFileSync(file, 'utf8');
  const { next, ...r } = applyToHtml(html, slug, opts);
  if (next !== undefined && next !== html && !opts.check) fs.writeFileSync(file, next);
  return { slug, ...r };
}

function main() {
  const args = process.argv.slice(2);
  const opts = { check: args.includes('--check'), all: args.includes('--all') };
  const slugArg = args.indexOf('--slug') >= 0 ? args[args.indexOf('--slug') + 1] : null;

  let slugs;
  if (slugArg) slugs = [slugArg];
  else if (opts.all) {
    slugs = fs.readdirSync(FEATURES_DIR).filter(f => f.endsWith('.html')).map(f => f.replace(/\.html$/, ''));
  } else {
    slugs = topFeatureSlugs();
    if (slugs.length === 0) {
      console.log(JSON.stringify({ ok: false, error: 'topPages から特集を特定できない（GA4/GSC 未取得）。--all か --slug を使う' }, null, 2));
      process.exit(1);
    }
  }

  const results = slugs.map(s => applyTo(s, opts));
  const counts = {};
  results.forEach(r => { counts[r.status] = (counts[r.status] || 0) + 1; });
  console.log(JSON.stringify({
    ok: true, mode: opts.check ? 'check' : 'apply', targets: slugs.length, counts,
    results: results.filter(r => r.status !== 'no_itemlist' && r.status !== 'missing_file')
  }, null, 2));
}

if (require.main === module) main();

module.exports = { stripListNote, storesFromItemList, storesFromHtmlLinks, buildCta, applyToHtml, sameBrand, pickDiverse, START, END };
