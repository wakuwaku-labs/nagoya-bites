'use strict';
const { renderWhy, loadWhyData } = require('./lib/why_section');
/**
 * scripts/gen_area_genre_pages.js
 *
 * エリア×ジャンル×条件 静的一覧ページ（stores/area/配下）の生成器。
 * data/area_genre_pages_policy.json（唯一の情報源）に沿って
 * scripts/lib/area_genre_pages.js のプランナーが計算したページ一覧を
 * 決定的に HTML 化する。手書き禁止・閾値変更はポリシーJSONで行う（CLAUDE.md 制約10）。
 *
 * 使い方:
 *   node scripts/gen_area_genre_pages.js              # 生成 + sitemap.xml 更新 + manifest 出力
 *   node scripts/gen_area_genre_pages.js --dry-run     # 書き込みなし・件数のみ表示
 *   node scripts/gen_area_genre_pages.js --check       # ディスク状態が計画と一致するか検査（CI向け・exit 1）
 *   node scripts/gen_area_genre_pages.js --limit N     # 先頭N件のみ生成（テスト用）
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const siteChrome = require('./lib/site_chrome');
const { loadStores } = require('./lib/load_stores');
const { isDeadHotpepper } = require('./lib/dead_links');
const { reserveLabel } = require('./lib/net_reserve');
const {
  loadPolicy, planPages, parsePriceBand, accessSummary, areaSlugsOf, openStores, normalizeGenre,
} = require('./lib/area_genre_pages');
const trustDisplay = require('./lib/trust_display');
const ratingDisplay = require('./lib/rating_display');
const { gaSnippet } = require('./lib/ga_snippet');
const { editorReasonOf, visitStatusLabel, visitStatusRank } = require('./lib/editor_reason');
const { firstAichiStation } = require('./lib/station_names');
const { jsq } = require('./lib/feature_tracking');

const ROOT = path.resolve(__dirname, '..');
const BASE_URL = 'https://nagoya-bites.com';
const SITEMAP_PATH = path.join(ROOT, 'sitemap.xml');
const MANIFEST_PATH = path.join(ROOT, 'data', 'area_genre_pages_manifest.json');

const args = process.argv.slice(2);
const CHECK = args.includes('--check');
// --check は apply_site_chrome.js --check と同じ意味（純粋な読み取り専用の差分検査）。
// ディスクに書き込まずに「計画どおりか」だけを判定する。実際に生成・更新したいときは
// フラグ無し（CI の日次生成ステップ）または --dry-run（書き込まず件数だけ見る）を使う。
const DRY_RUN = args.includes('--dry-run') || CHECK;
const limitIdx = args.indexOf('--limit');
const LIMIT = limitIdx >= 0 ? parseInt(args[limitIdx + 1], 10) : null;

function esc(s) { return siteChrome.esc(s); }

// ================================================================
// 集計ヘルパー（すべて実データからの決定的な集計。推測は含まない・制約10）
// ================================================================

function priceModeStat(stores) {
  const counts = new Map();
  for (const s of stores) {
    const p = (s['価格帯'] || '').trim();
    if (!p) continue;
    counts.set(p, (counts.get(p) || 0) + 1);
  }
  let best = null, bestN = 0;
  for (const [p, n] of counts) if (n > bestN) { best = p; bestN = n; }
  const withPrice = [...counts.values()].reduce((a, b) => a + b, 0);
  return best ? { band: best, count: bestN, coverage: withPrice } : null;
}

// 最寄り駅の集計。アクセス文の最初の「愛知県内の駅名」だけを数える（data/station_names.json・SEO-120 の判定器）。
// 「JR名古屋駅」と「名古屋駅」は同じ駅として数え、県外の駅名・バス停・アクセス文の切れ端は数えない（SEO-124）
function topStations(stores, n) {
  const counts = new Map();
  let withStation = 0;
  for (const s of stores) {
    const st = typeof s['アクセス'] === 'string' ? firstAichiStation(s['アクセス']) : null;
    if (!st) continue;
    withStation++;
    counts.set(`${st}駅`, (counts.get(`${st}駅`) || 0) + 1);
  }
  if (withStation < stores.length * 0.5) return [];
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

// 文字列の並び（ICU の照合順に依存させない。CI と手元で同じ順にして内容ハッシュを揺らさない）
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 予算帯の分布（実データの価格帯の表記のまま・下限の安い順。表記の無い店は数えない）
function priceBandRows(stores) {
  const counts = new Map();
  for (const s of stores) {
    const p = (s['価格帯'] || '').trim();
    if (p) counts.set(p, (counts.get(p) || 0) + 1);
  }
  const lo = p => { const b = parsePriceBand(p); return b ? (b.lo == null ? 0 : b.lo) : Infinity; };
  return [...counts.entries()].sort((a, b) => lo(a[0]) - lo(b[0]) || byCodeUnit(a[0], b[0]));
}

// 選定理由がある店（SEO-124）。判定は店舗ページと同じ scripts/lib/editor_reason.js。
// 根拠の強い順（訪問済→店主取材済→業界内で評判→公開情報）、同じ根拠なら一覧と同じ機械的な順（徒歩分数→店名）。一覧の並びは動かさない
function editorPicks(stores, max) {
  const order = new Map(sortForDisplay(stores).map((s, i) => [s, i]));
  return stores.filter(s => editorReasonOf(s))
    .sort((a, b) => visitStatusRank(a) - visitStatusRank(b) || order.get(a) - order.get(b))
    .slice(0, max);
}

function countHighRating(stores) {
  return stores.filter(s => {
    const score = parseFloat(s['Google評価']);
    const reviews = parseInt(s['口コミ数'], 10);
    return Number.isFinite(score) && score >= 4.0 && Number.isFinite(reviews) && reviews >= 5;
  }).length;
}

// 一覧の並び（ADR 0069 決定1・基本方針 段階5 S5-4）: 評価（★・口コミ数・点数）に依らない。
// 最寄り駅からの徒歩の分数が短い順、徒歩の記載が無い店は末尾、同じなら店名（コード順＝環境に依らず決定的）。
// 旧: Google評価の高い順に 1,2,3 と番号を振っていた（口コミ10件の★5が1位になる）。番号は出さない。
function walkMinutesOf(s) {
  const m = /徒歩\s*(\d+)\s*分/.exec(accessSummary(s['アクセス']) || '');
  return m ? parseInt(m[1], 10) : Infinity;
}
function sortForDisplay(stores) {
  return [...stores].sort((a, b) => {
    const wa = walkMinutesOf(a), wb = walkMinutesOf(b);
    if (wa !== wb) return wa < wb ? -1 : 1;
    return byCodeUnit(a['店名'] || '', b['店名'] || '');
  });
}

// 店舗ページのスラグの決め方は gen-store-pages.js の toSlug と同じ（ホットペッパーID → 英語名 → 店名の英数字 → 店名の16進）。
function baseSlugOf(s) {
  if (s['ホットペッパーID']) return s['ホットペッパーID'];
  const dash = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (s['英語名']) return dash(s['英語名']);
  const ascii = dash((s['店名'] || '').replace(/[^\x00-\x7F]/g, '').trim());
  if (ascii.length >= 3) return ascii;
  return 'store-' + Buffer.from(s['店名'] || '', 'utf8').toString('hex').slice(0, 16);
}

// gen-store-pages.js は同じスラグが先に使われていると -2・-3 を付ける（stores.json の並び順・店名のある店だけ）。
// 同じ順で数えて、同名の店のリンクが先の店のページを指さないようにする（旧実装は先の店と同じスラグを返していた）。
function buildSlugMap(stores) {
  const map = new Map();
  const seen = new Set();
  for (const s of stores) {
    if (!s['店名']) continue;
    const base = baseSlugOf(s);
    let slug = base;
    let n = 2;
    while (seen.has(slug)) slug = `${base}-${n++}`;
    seen.add(slug);
    map.set(s, slug);
  }
  return map;
}
let SLUG_MAP = new Map();

function storeSlug(s) {
  return SLUG_MAP.get(s) || baseSlugOf(s);
}

// ================================================================
// ページタイトル・要約
// ================================================================

function pageName(page) {
  if (page.type === 'root') return 'stores/area/index.html';
  return page.url;
}

function titleFor(page) {
  if (page.type === 'root') return 'エリア×ジャンルで探す｜NAGOYA BITES 店舗一覧';
  if (page.type === 'area') return `${page.area.label}の飲食店 ${page.stores.length}軒｜NAGOYA BITES`;
  const seasonal = seasonalSuffix(page);
  if (page.type === 'genre') return `${page.area.label}の${page.genre.label} ${page.stores.length}軒｜予算・個室・深夜で比較${seasonal} | NAGOYA BITES`;
  return `${page.area.label}の${page.genre.label}で${page.cond.label} ${page.stores.length}軒${seasonal} | NAGOYA BITES`;
}

function seasonalSuffix(page, policy) {
  const p = policy || GLOBAL_POLICY;
  if (!p || !p.seasonal) return '';
  const month = new Date().getMonth() + 1;
  if (!p.seasonal.months.includes(month)) return '';
  const genreOk = page.genre && p.seasonal.applyToGenres.includes(page.genre.slug);
  const condOk = page.cond && p.seasonal.applyToConditions.includes(page.cond.slug);
  if (page.type === 'genre' && genreOk) return p.seasonal.titleSuffix;
  if (page.type === 'condition' && genreOk && condOk) return p.seasonal.titleSuffix;
  return '';
}

let GLOBAL_POLICY = null;

function descriptionFor(page) {
  const n = page.stores.length;
  const priceStat = priceModeStat(page.stores);
  const priceStr = priceStat ? `予算は${priceStat.band}が最多（${priceStat.count}軒）。` : '';
  if (page.type === 'area') {
    return `${page.area.label}の飲食店${n}軒。${priceStr}Google評価（件数と取得時点つき）を並べて整理。予約・地図は各店ページへ。`;
  }
  const condStr = page.type === 'condition' ? `${page.cond.label}の店だけを${n}軒に絞りました。` : `${n}軒を掲載。`;
  return `${page.area.label}の${page.genre.label}${condStr}${priceStr}広告掲載料ゼロ・PR記事ゼロの独立編集で選定順位を操作していません。`;
}

// ================================================================
// FAQ生成（すべて集計値から。自由記述の断定はしない）
// ================================================================

function buildFaq(page) {
  const stores = page.stores;
  const n = stores.length;
  const faqs = [];
  const priceStat = priceModeStat(stores);
  if (priceStat) {
    faqs.push({
      q: `${page.area.label}の${page.genre ? page.genre.label : '飲食店'}の予算相場は？`,
      a: `掲載${n}軒のうち最も多い価格帯は「${priceStat.band}」（${priceStat.count}軒）です。店によって幅があるため、各店ページの価格帯表示も合わせてご確認ください。`,
    });
  }
  const lateNight = stores.filter(s => require('./lib/area_genre_pages').storeMatchesCondition(s, 'lateNight')).length;
  if (lateNight > 0) {
    faqs.push({
      q: '深夜まで営業している店はありますか？',
      a: `翌1時以降まで営業している店が${lateNight}軒あります。詳しい営業時間は各店ページでご確認ください。`,
    });
  }
  const koshitsu = stores.filter(s => require('./lib/area_genre_pages').storeMatchesCondition(s, 'koshitsu')).length;
  if (koshitsu > 0) {
    faqs.push({ q: '個室のある店はありますか？', a: `個室ありの店が${koshitsu}軒あります。人数や用途に応じて各店ページで詳細をご確認ください。` });
  } else {
    const sunday = stores.filter(s => require('./lib/area_genre_pages').storeMatchesCondition(s, 'sunday')).length;
    if (sunday > 0) faqs.push({ q: '日曜に営業している店はありますか？', a: `日曜営業の店が${sunday}軒あります。定休日は店により異なるため各店ページでご確認ください。` });
  }
  return faqs.slice(0, 3);
}

// ================================================================
// 店カード
// ================================================================

function trustBadge(s, TRUST_POLICY) {
  const rt = s.reviewTrust;
  if (!rt || !rt.t) return '';
  const tierDef = rt.t === TRUST_POLICY.na.id ? TRUST_POLICY.na : (TRUST_POLICY.tiers.find(t => t.id === rt.t) || TRUST_POLICY.na);
  const D = trustDisplay.displayOf(TRUST_POLICY);
  // 記号（SS〜D）は出さない（ADR 0069 決定1）。言葉の助言だけ。policy が記号を許す設定のときだけ従来の形
  if (D.showTierId) return `<span class="ccs-badge" title="${esc(TRUST_POLICY.name)} ${esc(rt.t)}：${esc(tierDef.label)}">${esc(TRUST_POLICY.name)}<span class="ccs-tier ${esc(tierDef.cssClass)}">${esc(rt.t)}</span></span>`;
  return `<span class="ccs-badge" title="${esc(TRUST_POLICY.name)}：${esc(tierDef.label)}">${esc(D.label)}：<span class="ccs-tier ${esc(tierDef.cssClass)}">${esc(trustDisplay.shortAdviceOf(rt.t, TRUST_POLICY))}</span></span>`;
}

/**
 * ハブの「ホットペッパーで予約」の計測（I-08）。ほかのページと同じ予約送客の cta_click
 * （語彙は scripts/lib/reservation_exits.js）で、location=hub。以前は hub_store_click を送っており、
 * 予約送客の集計（EXIT_EVENTS）に入らなかった。hub は押したハブのパス（元の hub_store_click と同じ値）。
 * nbReserveExit は予約申告プロンプトのあるページだけが定義するので、無いページは trackEvent で送る。
 */
function hubReserveOnclick(name, hpId) {
  return `(window.nbReserveExit||trackEvent)('cta_click',{store_name:'${jsq(name)}',store_id:'${jsq(hpId)}',link_domain:'www.hotpepper.jp',location:'hub',hub:location.pathname})`;
}

function storeCard(s, idx, depth, TRUST_POLICY, applicableConditions) {
  const name = s['店名'] || '';
  const slug = storeSlug(s);
  // 星は件数と取得時点を添えた統一形（S2-3）。件数か時点が取れない店は星を出さない
  const ratingText = ratingDisplay.formatStoreRating(s);
  const access = accessSummary(s['アクセス']);
  const price = s['価格帯'] || '';
  const summary = (s.editorReason || s['おすすめポイント'] || '').split(/[。\n]/)[0].slice(0, 80);
  const hpId = s['ホットペッパーID'];
  const hpUrl = (hpId && !isDeadHotpepper(hpId)) ? `https://www.hotpepper.jp/str${hpId}/` : ''; // 掲載終了の店は出さない（#3756）
  const metaParts = [access, price].filter(Boolean);
  if (ratingText) metaParts.push(`<span class="score">${esc(ratingText)}</span>`);
  const condTags = applicableConditions
    .filter(c => require('./lib/area_genre_pages').storeMatchesCondition(s, c.rule))
    .map(c => c.label).slice(0, 2);
  const prefix = siteChrome.prefix(depth);
  return `        <li class="store-card">
          <div>
            <p class="store-name"><a href="${prefix}stores/${esc(slug)}.html">${esc(name)}</a></p>
            <p class="store-meta">${metaParts.join(' ・ ')}${trustBadge(s, TRUST_POLICY)}</p>
            ${condTags.length ? `<p class="store-meta">${condTags.map(t => `<span class="hero-tag">${esc(t)}</span>`).join(' ')}</p>` : ''}
            ${summary ? `<p class="store-desc">${esc(summary)}</p>` : ''}
            <div class="store-cta-row">
              <a class="store-link" href="${prefix}stores/${esc(slug)}.html">詳細を見る</a>
              ${hpUrl ? `<a class="store-link store-link-reserve" href="${hpUrl}" target="_blank" rel="noopener noreferrer" onclick="${hubReserveOnclick(name, hpId)}">${reserveLabel(hpId, 'ホットペッパーで予約')}</a>` : ''}
            </div>
          </div>
        </li>`;
}

// ================================================================
// HTMLテンプレート
// ================================================================

const HUB_STYLE = `
<style>
.container{max-width:var(--container-mid);margin:0 auto;padding:var(--sp-5) var(--sp-4) var(--sp-7);}
.container > .breadcrumb,.container .nb-section-head{padding-left:0;padding-right:0;}
.hub-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:var(--sp-3);margin:var(--sp-5) 0;padding:var(--sp-4);background:var(--bg2);border:1px solid var(--border);border-radius:var(--r-md);}
.hub-stats dt{font-size:var(--fs-xs);color:var(--dim);margin-bottom:.2rem;}
.hub-stats dd{font-size:var(--fs-xl);font-family:var(--font-display);color:var(--ink);margin:0;}
.hub-more{margin:var(--sp-5) 0;}
.hub-more summary{cursor:pointer;font-size:var(--fs-sm);color:var(--gold);min-height:var(--tap-min);display:flex;align-items:center;}
.hub-more ul{list-style:none;padding:0;margin:var(--sp-3) 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:.4rem .8rem;}
.hub-more li a{font-size:var(--fs-sm);color:var(--muted);text-decoration:none;}
.hub-more li a:hover{color:var(--gold);}
.hub-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:var(--sp-3);margin:var(--sp-5) 0;}
.hub-grid a{display:block;padding:var(--sp-4);background:var(--card);border:1px solid var(--card-border);border-radius:var(--r-md);text-decoration:none;color:inherit;transition-property:border-color,box-shadow,transform;transition-duration:var(--dur-base);transition-timing-function:var(--ease-out);-webkit-tap-highlight-color:transparent;}
.hub-grid a:hover{border-color:var(--gold);}
.hub-grid a:active{transform:scale(.985);box-shadow:inset 0 0 0 100vmax rgba(0,0,0,.16);transition-duration:var(--dur-instant);}
.hub-grid .hg-label{font-size:var(--fs-lg);font-weight:600;color:var(--ink);}
.hub-grid .hg-count{font-size:var(--fs-xs);color:var(--dim);}
.faq-section{max-width:880px;margin:var(--sp-6) auto var(--sp-5);}
.faq-list{margin-top:var(--sp-3);}
.faq-item{border-top:1px solid var(--border);padding:var(--sp-4) 0;}
.faq-item:last-child{border-bottom:1px solid var(--border);}
.faq-q{font-weight:600;font-size:var(--fs-md);line-height:1.6;margin:0 0 .4rem;}
.faq-q::before{content:"Q. ";color:var(--gold);font-weight:700;}
.faq-a{font-size:var(--fs-md);line-height:1.85;margin:0;color:var(--muted);}
.faq-a::before{content:"A. ";color:var(--gold);font-weight:500;}
.hub-method{font-size:var(--fs-xs);color:var(--dim);margin-top:var(--sp-2);}
.hub-guide-title,.hub-picks-note{font-size:var(--fs-xs);color:var(--dim);margin:0 0 .5rem;}
.hub-guide p:not(.hub-guide-title){font-size:var(--fs-md);line-height:var(--lh-body);margin:0 0 .5rem;}
.hub-picks{margin:var(--sp-5) 0;}
.hub-picks ul{list-style:none;padding:0;margin:var(--sp-3) 0 0;}
.hub-picks li{border-top:1px solid var(--border);padding:var(--sp-4) 0;}
.hub-picks li:last-child{border-bottom:1px solid var(--border);}
.hub-picks .store-name{margin:0 0 .3rem;}
.hub-pick-reason{font-size:var(--fs-md);line-height:var(--lh-body);margin:0;}
.hub-pick-meta{font-size:var(--fs-xs);color:var(--dim);margin:.3rem 0 0;}
.hub-tables{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));align-items:start;gap:var(--sp-5);margin:var(--sp-3) 0 var(--sp-5);}
.hub-table{width:100%;border-collapse:collapse;font-size:var(--fs-sm);}
.hub-table caption{text-align:left;font-size:var(--fs-xs);color:var(--dim);padding-bottom:var(--sp-2);}
.hub-table th,.hub-table td{padding:.5rem .25rem;border-bottom:1px solid var(--border);text-align:left;}
.hub-table th{font-weight:600;color:var(--muted);}
.hub-table th:last-child,.hub-table td:last-child{text-align:right;font-variant-numeric:tabular-nums;}
</style>`;

function renderShell({ depth, active, breadcrumb, title, desc, canonicalPath, jsonLdList, bodyHtml, styleExtra, robots }) {
  const p = siteChrome.prefix(depth);
  const canonical = `${BASE_URL}/${canonicalPath}`;
  const jsonLd = jsonLdList.map(j => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n');
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
${gaSnippet()}
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
${robots ? `<meta name="robots" content="${esc(robots)}">` : ''}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${BASE_URL}/icons/og-default.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<link rel="icon" href="${p}icons/icon-192.png">
<link rel="manifest" href="${p}manifest.json">
<meta name="theme-color" content="#0d0d0d">
<link rel="stylesheet" href="${p}assets/css/nb.css">
${jsonLd}
${styleExtra || ''}
</head>
<body>
${siteChrome.renderHeader({ depth, active: 'top' })}
<div class="container">
  ${siteChrome.renderBreadcrumb(breadcrumb, { depth })}
${bodyHtml}
</div>
${siteChrome.renderFooter({ depth, credit: 'api' })}
${siteChrome.chromeScript()}
</body>
</html>`;
}

/**
 * ジャンル別の一覧ページ（エリア×ジャンル）に載らない店へ、静的なリンクで届く入口の区画。
 * 載らない理由は2つ: そのエリアで同じジャンルの店が hubMinStores 軒未満（一覧ページを作らない）／ジャンルが一覧の分類に
 * 当てはまらない。閾値は下げず（中身の薄いページを増やさない）、既に在るエリアのページから店舗ページへ直接リンクする。
 * 並びはジャンル名→店名の順（決定的）。リンクだけを出す（他の一覧と同じ hub-more の形・新しい CSS は足さない）。
 */
function otherStoresSection(stores, policy, { heading, lead, summary, depth }) {
  if (!stores.length) return '';
  const label = (s) => {
    const g = normalizeGenre(s['ジャンル'], policy);
    return g ? g.label : (s['ジャンル'] || '');
  };
  const sorted = stores.slice().sort((a, b) =>
    label(a).localeCompare(label(b), 'ja') || (a['店名'] || '').localeCompare(b['店名'] || '', 'ja'));
  return `  <section class="hub-others" aria-label="${esc(heading)}">
    <h2 class="nb-section-head"><span>${esc(heading)}</span></h2>
    <p class="hub-picks-note">${esc(lead)}</p>
    <details class="hub-more">
      <summary>${esc(summary.replace('{n}', String(sorted.length)))}</summary>
      <ul>
${sorted.map(s => `        <li><a href="${siteChrome.prefix(depth)}stores/${esc(storeSlug(s))}.html">${esc(s['店名'])}</a></li>`).join('\n')}
      </ul>
    </details>
  </section>`;
}

function renderRootPage(rootResult, policy) {
  const { pages } = rootResult;
  const areaPages = pages.filter(p => p.type === 'area').sort((a, b) => b.stores.length - a.stores.length);
  const genrePages = pages.filter(p => p.type === 'genre').sort((a, b) => b.stores.length - a.stores.length).slice(0, 24);

  const areaGrid = areaPages.map(p => `    <a href="${p.area.slug}/index.html">
      <div class="hg-label">${esc(p.area.label)}</div>
      <div class="hg-count">${p.stores.length}軒</div>
    </a>`).join('\n');
  const genreList = genrePages.map(p => `      <li><a href="${p.area.slug}/${p.genre.slug}.html">${esc(p.area.label)}の${esc(p.genre.label)}（${p.stores.length}軒）</a></li>`).join('\n');

  const whyData = loadWhyData();
  const whyRoot = renderWhy(whyData.areas._root, 'hub', { areas: areaPages.length, hubMin: policy.hubMinStores });
  if (!whyRoot) console.warn('WARN: data/why_sections.json に _root の「なぜ」の節が無い（audit_why_sections.js が FAIL にする）');
  const body = `  <p class="art-eyebrow">店舗データベース — エリア×ジャンルで探す</p>
  <h1 class="art-title">名古屋の飲食店を、<em>エリア×ジャンル</em>で絞り込む</h1>
  <div class="art-lead"><p>NAGOYA BITES 掲載店を、主要${areaPages.length}エリア×代表ジャンルの一覧に整理しました。各ページはGoogle評価・予算・営業時間などの実データだけで構成し、広告や掲載料による順位操作は一切行っていません。</p></div>
  ${whyRoot}
  <h2 class="nb-section-head"><span>エリアから探す</span></h2>
  <div class="hub-grid">
${areaGrid}
  </div>
  <details class="hub-more" open>
    <summary>よく見られているエリア×ジャンル一覧</summary>
    <ul>
${genreList}
    </ul>
  </details>
${otherStoresSection(UNGROUPED, policy, {
    heading: 'エリアの一覧に分類していない店',
    lead: '所在地の書き方が上のエリアのどれにも当てはまらず、エリア別の一覧に入れていない店です。店名から各店のページへ進めます。',
    summary: '{n}軒の店舗ページを見る',
    depth: 2,
  })}`;

  const jsonLd = [{
    '@context': 'https://schema.org', '@type': 'CollectionPage',
    name: 'エリア×ジャンルで探す | NAGOYA BITES',
    url: `${BASE_URL}/stores/area/index.html`,
  }];

  return renderShell({
    depth: 2, active: 'top',
    breadcrumb: [{ href: 'index.html', label: 'トップ' }, { label: 'エリア×ジャンルで探す' }],
    title: titleFor({ type: 'root' }),
    desc: `名古屋の飲食店をエリア×ジャンルで絞り込めるページ一覧。${areaPages.length}エリア・実データのみで構成。`,
    canonicalPath: 'stores/area/index.html',
    jsonLdList: jsonLd,
    bodyHtml: body,
    styleExtra: HUB_STYLE,
  });
}

function renderAreaPage(page, allPages, policy) {
  const genrePages = allPages.filter(p => p.type === 'genre' && p.area.slug === page.area.slug).sort((a, b) => b.stores.length - a.stores.length);
  const priceStat = priceModeStat(page.stores);
  const stations = topStations(page.stores, 3);

  const grid = genrePages.map(p => `    <a href="${p.genre.slug}.html">
      <div class="hg-label">${esc(p.genre.label)}</div>
      <div class="hg-count">${p.stores.length}軒</div>
    </a>`).join('\n');

  // ジャンル別の一覧に載っていない店（同じジャンルが少ない・ジャンルが分類に当てはまらない）
  const inGenrePages = new Set();
  for (const p of genrePages) for (const st of p.stores) inGenrePages.add(st);
  const othersHtml = otherStoresSection(page.stores.filter(st => !inGenrePages.has(st)), policy, {
    heading: 'ジャンル別の一覧がない店',
    lead: `${page.area.label}の掲載店のうち、同じジャンルの店が${policy.hubMinStores}軒に満たず、ジャンル別の一覧を作っていない店です。店名から各店のページへ進めます。`,
    summary: 'ほか{n}軒の店舗ページを見る',
    depth: 3,
  });

  const statCells = [
    ['掲載軒数', `${page.stores.length}軒`],
    priceStat ? ['最多価格帯', priceStat.band] : null,
    stations.length ? ['最寄り駅', stations.map(([st]) => st).join('・')] : null,
  ].filter(Boolean);

  const whyArea = renderWhy(loadWhyData().areas[page.area.slug], 'hub', { n: page.stores.length, g1: genrePages[0] && genrePages[0].genre.label, g1n: genrePages[0] && genrePages[0].stores.length });
  if (!whyArea) console.warn(`WARN: data/why_sections.json に ${page.area.slug} の「なぜ」の節が無い（audit_why_sections.js が FAIL にする）`);
  const body = `  <p class="art-eyebrow">店舗データベース — ${esc(page.area.label)}</p>
  <h1 class="art-title">${esc(page.area.label)}の<em>飲食店</em></h1>
  <div class="art-lead"><p>${esc(page.area.label)}に掲載中の飲食店${page.stores.length}軒をジャンル別に整理。並び順は各ジャンルページで最寄り駅からの徒歩分数の順に統一しています（評価・口コミ数には依りません）。編集部推薦や広告で順番は動かしていません。</p></div>
  ${whyArea}
  <dl class="hub-stats">
${statCells.map(([k, v]) => `    <div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('\n')}
  </dl>
  <h2 class="nb-section-head"><span>ジャンルから探す</span></h2>
  <div class="hub-grid">
${grid}
  </div>
${othersHtml}
  <div class="related-wrap">
    <p class="related-title">エリア一覧に戻る</p>
    <div class="related-links">
      <a class="related-link" href="index.html">← エリア×ジャンルで探す TOP</a>
      ${page.area.feature ? `<a class="related-link" href="${siteChrome.prefix(3)}${page.area.feature}">${esc(page.area.label)}の特集記事</a>` : ''}
    </div>
  </div>
`;

  const jsonLd = [
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: titleFor(page), url: `${BASE_URL}/${page.url}` },
    breadcrumbLd([{ name: 'NAGOYA BITES', item: `${BASE_URL}/` }, { name: 'エリア×ジャンルで探す', item: `${BASE_URL}/stores/area/index.html` }, { name: page.area.label, item: `${BASE_URL}/${page.url}` }]),
  ];

  return renderShell({
    depth: 3, active: 'top',
    breadcrumb: [{ href: 'index.html', label: 'トップ' }, { href: 'stores/area/index.html', label: 'エリア×ジャンルで探す' }, { label: page.area.label }],
    title: titleFor(page), desc: descriptionFor(page), canonicalPath: page.url,
    jsonLdList: jsonLd, bodyHtml: body, styleExtra: HUB_STYLE,
  });
}

function breadcrumbLd(items) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.item })),
  };
}

function renderListingPage(page, siblingConditions, policy, TRUST_POLICY, indexable) {
  const isCondition = page.type === 'condition';
  const sorted = sortForDisplay(page.stores);
  const shown = sorted.slice(0, policy.maxCards);
  const rest = sorted.slice(policy.maxCards);
  const applicableConditions = siblingConditions.filter(c => c.slug !== (page.cond && page.cond.slug));

  const cardsHtml = shown.map((s, i) => storeCard(s, i, 3, TRUST_POLICY, page.type === 'genre' ? siblingConditions : [])).join('\n');
  const moreHtml = rest.length ? `  <details class="hub-more">
    <summary>ほか${rest.length}軒をすべて見る</summary>
    <ul>
${rest.map(s => `      <li><a href="${siteChrome.prefix(3)}stores/${esc(storeSlug(s))}.html">${esc(s['店名'])}</a></li>`).join('\n')}
    </ul>
  </details>` : '';

  const condChips = isCondition ? '' : siblingConditions
    .filter(c => allPagesHasCondition(policy, page, c))
    .map(c => `<a class="hero-tag" href="${page.genre.slug}-${c.slug}.html">${esc(c.label)}</a>`).join(' ');

  const faqs = buildFaq(page);
  const faqHtml = faqs.length ? `  <section class="faq-section" aria-label="よくある質問">
    <h2 class="nb-section-head"><span>よくある質問</span></h2>
    <div class="faq-list">
${faqs.map(f => `      <div class="faq-item"><p class="faq-q">${esc(f.q)}</p><p class="faq-a">${esc(f.a)}</p></div>`).join('\n')}
    </div>
  </section>` : '';

  const relatedGenres = REGISTRY.byArea.get(page.area.slug).filter(g => g.genre.slug !== page.genre.slug).sort((a, b) => b.stores.length - a.stores.length).slice(0, 6);
  const sameGenreOtherAreas = REGISTRY.byGenre.get(page.genre.slug).filter(g => g.area.slug !== page.area.slug).sort((a, b) => b.stores.length - a.stores.length).slice(0, 6);
  const featureLinks = [page.genre.feature, page.cond && page.cond.feature, page.area.feature].filter(Boolean);

  const relatedLinks = [
    ...relatedGenres.map(g => `<a class="related-link" href="${g.genre.slug}.html">${esc(page.area.label)}の${esc(g.genre.label)}</a>`),
    ...sameGenreOtherAreas.map(g => `<a class="related-link" href="${siteChrome.prefix(3)}stores/area/${g.area.slug}/${g.genre.slug}.html">${esc(g.area.label)}の${esc(page.genre.label)}</a>`),
    ...[...new Set(featureLinks)].map(f => `<a class="related-link" href="${siteChrome.prefix(3)}${f}">関連特集を見る</a>`),
    isCondition ? `<a class="related-link" href="${page.genre.slug}.html">${esc(page.area.label)}の${esc(page.genre.label)}すべて見る</a>` : '',
  ].filter(Boolean).join('\n      ');

  // トップの絞り込みへは、このハブと同じ群（area=）と条件（cond=）のまま渡す（P-429）。
  // 旧 ward= は区全体（中区なら錦・大須・栄をまとめて）に広がり、ハブの件数と食い違っていた。
  const topFilterHash = `#genre=${encodeURIComponent(policyGenreIndexName(page.genre))}&area=${encodeURIComponent(page.area.slug)}${isCondition ? `&cond=${encodeURIComponent(page.cond.slug)}` : ''}`;

  const priceStat = priceModeStat(page.stores);
  const stations = topStations(page.stores, 3);
  const highRating = countHighRating(page.stores);
  const leadFacts = [
    `${page.stores.length}軒`,
    priceStat ? `予算は「${priceStat.band}」が最多（${priceStat.count}軒）` : null,
    stations.length ? `最寄り駅は${stations.map(([st, c]) => `${st}（${c}軒）`).join('・')}` : null,
    highRating > 0 ? `Google★4.0以上・口コミ5件以上の店が${highRating}軒` : null,
  ].filter(Boolean);

  // 編集部の見分け方（data/area_genre_pages_policy.json の guide を決定的に合成・SEO-124）
  const guides = [page.genre.guide, isCondition && page.cond.guide].filter(Boolean);
  const guideHtml = guides.length ? `  <section class="insider-box hub-guide" aria-label="編集部の見分け方">
    <p class="hub-guide-title">編集部の見分け方</p>
${guides.map(g => `    <p>${esc(g)}</p>`).join('\n')}
  </section>` : '';

  const picks = editorPicks(page.stores, (policy.editorPicks && policy.editorPicks.max) || 0);
  const picksHtml = picks.length ? `  <section class="hub-picks" aria-label="選定理由がある店">
    <h2 class="nb-section-head"><span>選定理由がある店</span></h2>
    <p class="hub-picks-note">下の一覧の並び順とは別に、選定理由がある店を先に示します。選定の根拠は各店の下に書いています（一覧の並びは動かしていません）。</p>
    <ul>
${picks.map(s => {
    const label = visitStatusLabel(s);
    return `      <li>
        <p class="store-name"><a href="${siteChrome.prefix(3)}stores/${esc(storeSlug(s))}.html">${esc(s['店名'])}</a></p>
        <p class="hub-pick-reason">${esc(editorReasonOf(s))}</p>${label ? `
        <p class="hub-pick-meta">選定の根拠：${esc(label)}</p>` : ''}
      </li>`;
  }).join('\n')}
    </ul>
  </section>` : '';

  // 予算帯と最寄り駅の表（実データの集計だけ・推測は含まない）
  const bandRows = priceBandRows(page.stores);
  const bandTotal = bandRows.reduce((a, [, n]) => a + n, 0);
  const stationRows = topStations(page.stores, (policy.tables && policy.tables.stationTop) || 5);
  const table = (caption, head, rows) => `      <table class="hub-table">
        <caption>${esc(caption)}</caption>
        <thead><tr><th scope="col">${esc(head)}</th><th scope="col">軒数</th></tr></thead>
        <tbody>
${rows.map(([k, n]) => `          <tr><td>${esc(k)}</td><td>${n}</td></tr>`).join('\n')}
        </tbody>
      </table>`;
  const tablesHtml = (bandRows.length || stationRows.length) ? `  <section class="hub-data" aria-label="この一覧のデータ">
    <h2 class="nb-section-head"><span>データで見る</span></h2>
    <div class="hub-tables">
${[
    bandRows.length ? table(`予算帯（価格帯の表示がある${bandTotal}軒）`, '予算帯', bandRows) : '',
    stationRows.length ? table(`最寄り駅（上位${stationRows.length}駅）`, '最寄り駅', stationRows) : '',
  ].filter(Boolean).join('\n')}
    </div>
  </section>` : '';

  const h1 = isCondition ? `${page.area.label}の${page.genre.label} — <em>${page.cond.label}</em>` : `${page.area.label}の<em>${page.genre.label}</em>`;

  const body = `  <p class="art-eyebrow">店舗データベース — ${esc(page.area.label)} × ${esc(page.genre.label)}${isCondition ? ' × ' + esc(page.cond.label) : ''}</p>
  <h1 class="art-title">${h1}</h1>
  <div class="art-lead"><p>${leadFacts.map(esc).join('。')}。並び順は最寄り駅からの徒歩分数の順で、評価・口コミ数には依りません（徒歩の記載が無い店は末尾）。編集部推薦や広告で順番は動かしていません。</p></div>
  ${condChips ? `<div class="hero-tags">${condChips}</div>` : ''}
${guideHtml}
${picksHtml}
  <ul class="store-list">
${cardsHtml}
  </ul>
${moreHtml}
${tablesHtml}
${faqHtml}
  <div class="related-wrap">
    <p class="related-title">絞り込む・関連情報</p>
    <div class="related-links">
      ${relatedLinks}
      <a class="related-link" href="${siteChrome.prefix(3)}index.html${topFilterHash}">もっと絞る（全店検索）</a>
    </div>
  </div>
  <p class="hub-method source-note">データ更新日 ${new Date().toISOString().slice(0, 10)}・出典 HotPepper グルメ / Google Places・掲載料ゼロ。<a href="${siteChrome.prefix(3)}features/integrity-method.html">算定方法</a></p>
`;

  const itemListLd = {
    '@context': 'https://schema.org', '@type': 'ItemList',
    itemListElement: shown.slice(0, 60).map((s, i) => ({
      '@type': 'ListItem', position: i + 1, name: s['店名'],
      url: `${BASE_URL}/stores/${storeSlug(s)}.html`,
    })),
  };
  const bcItems = [
    { name: 'NAGOYA BITES', item: `${BASE_URL}/` },
    { name: 'エリア×ジャンルで探す', item: `${BASE_URL}/stores/area/index.html` },
    { name: page.area.label, item: `${BASE_URL}/stores/area/${page.area.slug}/index.html` },
    { name: page.genre.label, item: `${BASE_URL}/stores/area/${page.area.slug}/${page.genre.slug}.html` },
  ];
  if (isCondition) bcItems.push({ name: page.cond.label, item: `${BASE_URL}/${page.url}` });
  // FAQPage の構造化データは出さない（Google は 2026-05-07 から FAQ のリッチリザルトを表示しない・SEO-124）。画面の FAQ は残す
  const jsonLdList = [itemListLd, breadcrumbLd(bcItems)];

  const breadcrumb = [
    { href: 'index.html', label: 'トップ' },
    { href: 'stores/area/index.html', label: 'エリア×ジャンルで探す' },
    { href: `stores/area/${page.area.slug}/index.html`, label: page.area.label },
  ];
  if (isCondition) breadcrumb.push({ href: `stores/area/${page.area.slug}/${page.genre.slug}.html`, label: page.genre.label }, { label: page.cond.label });
  else breadcrumb.push({ label: page.genre.label });

  return renderShell({
    depth: 3, active: 'top', breadcrumb,
    title: titleFor(page), desc: descriptionFor(page), canonicalPath: page.url,
    jsonLdList, bodyHtml: body, styleExtra: HUB_STYLE,
    robots: indexable === false ? 'noindex,follow' : undefined,
  });
}

function policyGenreIndexName(genre) {
  // index.html 側の #genre= はジャンルの原文(HP表記)を使う。policy.genres[].match[0] が代表原文。
  return (genre.match && genre.match[0]) || genre.label;
}

function allPagesHasCondition(policy, genrePage, cond) {
  return REGISTRY.conditionKeys.has(`${genrePage.area.slug}::${genrePage.genre.slug}::${cond.slug}`);
}

let REGISTRY = null;
// どのエリア群にも入らない開店中の店（エリア原文も住所も policy の対応表に無い）。prepare() が決める
let UNGROUPED = [];

function buildRegistry(pages) {
  const byArea = new Map(); // areaSlug -> genre pages[]
  const byGenre = new Map(); // genreSlug -> genre pages[]
  const conditionKeys = new Set();
  for (const p of pages) {
    if (p.type === 'genre') {
      if (!byArea.has(p.area.slug)) byArea.set(p.area.slug, []);
      byArea.get(p.area.slug).push(p);
      if (!byGenre.has(p.genre.slug)) byGenre.set(p.genre.slug, []);
      byGenre.get(p.genre.slug).push(p);
    } else if (p.type === 'condition') {
      conditionKeys.add(`${p.area.slug}::${p.genre.slug}::${p.cond.slug}`);
    }
  }
  return { byArea, byGenre, conditionKeys };
}

// ================================================================
// sitemap.xml 冪等書き換え（既存の /stores/area/ 区間だけ差し替える）
// ================================================================
// SEO-121: lastmod は manifest の updated（内容ハッシュが変わった日）。旧実装は全ハブに当日を書いていた
function rewriteSitemap(pages, policy, updatedByPath = new Map()) {
  if (!fs.existsSync(SITEMAP_PATH)) return { updated: false, reason: 'sitemap.xml not found' };
  let xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  const today = new Date().toISOString().slice(0, 10);
  const { clampToday, lastmodLine } = require('./lib/sitemap_lastmod');
  const urlBlockRe = /<url>\s*<loc>[^<]*<\/loc>[\s\S]*?<\/url>\s*/g;
  xml = xml.replace(urlBlockRe, block => (/\/stores\/area\//.test(block) ? '' : block));
  const newBlocks = pages
    .filter(p => p.type !== 'root' || true)
    .map(p => {
      const priority = p.type === 'condition' ? policy.sitemap.conditionPriority : policy.sitemap.hubPriority;
      const lastmod = clampToday(updatedByPath.get(p.url), today) || today;
      return `  <url>\n    <loc>${BASE_URL}/${p.url}</loc>${lastmodLine(lastmod)}\n    <changefreq>${policy.sitemap.changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>\n`;
    }).join('');
  xml = xml.replace(/<\/urlset>\s*$/, newBlocks + '</urlset>');
  fs.writeFileSync(SITEMAP_PATH, xml, 'utf8');
  return { updated: true, added: pages.length };
}

// ================================================================
// メイン
// ================================================================
function contentHashOf(page, html) {
  // 日付（データ更新日・generatedAt相当）を除いた本文でハッシュ化し、
  // 内容が変わらない日は同一ハッシュになるようにする。
  const stripped = html.replace(/データ更新日\s*\d{4}-\d{2}-\d{2}/, 'データ更新日 DATE')
    .replace(/<lastmod>[^<]*<\/lastmod>/g, '');
  return crypto.createHash('sha256').update(stripped).digest('hex').slice(0, 16);
}

/** 生成の前提（方針・全店・ページの計画・ページ間の索引）をそろえる。main とテストが共有する */
function prepare() {
  const policy = loadPolicy();
  GLOBAL_POLICY = policy;
  const stores = loadStores();
  SLUG_MAP = buildSlugMap(stores);
  UNGROUPED = openStores(stores).filter(s => areaSlugsOf(s, policy).length === 0);
  const { pages } = planPages(stores, policy);
  REGISTRY = buildRegistry(pages);
  return { policy, stores, pages, TRUST_POLICY: trustDisplay.loadPolicy() };
}

/** 1ページ分の HTML（種類で書き分ける）。prepare() の後に呼ぶ */
function renderHubPage(page, pages, policy, TRUST_POLICY, indexable) {
  if (page.type === 'root') return renderRootPage({ pages }, policy);
  if (page.type === 'area') return renderAreaPage(page, pages, policy);
  return renderListingPage(page, policy.conditions, policy, TRUST_POLICY, indexable);
}

/**
 * 条件ページのインデックス可否を判定する（SEO-126）。
 * (i) count < noindex.minStores
 * (ii) 親ジャンルページ上位 maxCards 店との重複 >= noindex.parentOverlapThreshold
 * (iii) 公開 >= noindex.minDaysBeforeImpressionCheck 日かつ GSC 表示 0
 * いずれかを満たすと false（noindex,follow）。条件ページ以外は常に true。
 * @returns {boolean}
 */
function computeIndexable(page, genreStoresByKey, gscImpressionsByPath, prevManifestByPath, today, policy) {
  if (page.type !== 'condition') return true;
  const ni = policy.noindex;
  if (!ni) return true;

  // (i) 軒数不足
  if (page.stores.length < ni.minStores) return false;

  // (ii) 親ジャンルページ上位との重複率
  const genreStores = genreStoresByKey.get(`${page.area.slug}::${page.genre.slug}`) || [];
  if (genreStores.length > 0 && page.stores.length > 0) {
    const topSet = new Set(sortForDisplay(genreStores).slice(0, policy.maxCards));
    const inTop = page.stores.filter(s => topSet.has(s)).length;
    if (inTop / page.stores.length >= ni.parentOverlapThreshold) return false;
  }

  // (iii) 公開 60 日以上かつ GSC 表示 0
  const prev = prevManifestByPath.get(page.url);
  const firstPublished = prev && prev.firstPublished;
  if (firstPublished) {
    const ageDays = (today - new Date(firstPublished)) / 86400000;
    if (ageDays >= ni.minDaysBeforeImpressionCheck) {
      const impressions = gscImpressionsByPath.get(page.url) || 0;
      if (impressions === 0) return false;
    }
  }

  return true;
}

function main() {
  const { policy, pages, TRUST_POLICY } = prepare();
  const limited = LIMIT ? pages.slice(0, LIMIT) : pages;

  const prevManifest = fs.existsSync(MANIFEST_PATH) ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) : { pages: [] };
  const prevBySlug = new Map((prevManifest.pages || []).map(p => [p.path, p]));

  // SEO-126: noindex 判定の材料
  const GSC_PATH = path.join(ROOT, 'data', 'gsc_metrics.json');
  const gscImpressionsByPath = new Map();
  if (fs.existsSync(GSC_PATH)) {
    const gsc = JSON.parse(fs.readFileSync(GSC_PATH, 'utf8'));
    for (const hp of (gsc.hubPages || [])) {
      const p = hp.page.replace(/^https?:\/\/nagoya-bites\.com\//, '');
      gscImpressionsByPath.set(p, hp.impressions || 0);
    }
  }
  const genreStoresByKey = new Map();
  for (const p of pages) {
    if (p.type === 'genre') genreStoresByKey.set(`${p.area.slug}::${p.genre.slug}`, p.stores);
  }
  const today = new Date();

  const manifestPages = [];
  let written = 0, unchanged = 0;
  let noindexCount = 0, indexableCount = 0;
  const onDiskExpected = new Set();

  for (const page of limited) {
    const indexable = computeIndexable(page, genreStoresByKey, gscImpressionsByPath, prevBySlug, today, policy);
    if (page.type === 'condition') {
      if (indexable) indexableCount++; else noindexCount++;
    }
    let html = renderHubPage(page, pages, policy, TRUST_POLICY, indexable);

    const absPath = path.join(ROOT, page.url);
    onDiskExpected.add(page.url);
    const hash = contentHashOf(page, html);
    const prev = prevBySlug.get(page.url);
    // データ更新日は manifest の updated（内容が変わった日）にそろえる。ハッシュは日付を除いて計算するので影響しない
    const pageUpdated = (prev && prev.contentHash === hash) ? prev.updated : new Date().toISOString().slice(0, 10);
    html = html.replace(/データ更新日\s*\d{4}-\d{2}-\d{2}/, `データ更新日 ${pageUpdated}`);
    const entry = {
      path: page.url, type: page.type,
      count: page.stores ? page.stores.length : null,
      contentHash: hash,
      firstPublished: (prev && prev.firstPublished) || new Date().toISOString().slice(0, 10),
      updated: pageUpdated,
      status: 'active',
      ...(page.type === 'condition' ? { indexable } : {}),
    };
    manifestPages.push(entry);

    const needsWrite = !prev || prev.contentHash !== hash || !fs.existsSync(absPath);
    if (needsWrite) {
      written++;
      if (!DRY_RUN) {
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, html, 'utf8');
      }
    } else {
      unchanged++;
    }
  }

  // 閾値割れ・削除対象の掃除: manifest にあったが今回のplanに無いページを stub 化 → 保持期限超過で削除
  const nowStr = new Date().toISOString().slice(0, 10);
  const stubbed = [];
  const removed = [];
  for (const prev of prevManifest.pages || []) {
    if (onDiskExpected.has(prev.path)) continue;
    const absPath = path.join(ROOT, prev.path);
    if (prev.status === 'active') {
      // 直近まで有効だったページ → stub化（初回のstub化日を記録）
      const stubEntry = { ...prev, status: 'stub', stubbedAt: nowStr };
      manifestPages.push(stubEntry);
      stubbed.push(prev.path);
      if (!DRY_RUN && fs.existsSync(absPath)) {
        const parentUrl = '../index.html'; // 条件ページ/ジャンルページはどちらも同階層に親がある前提
        const stubHtml = `<!DOCTYPE html><html lang="ja"><head><meta charset="UTF-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${parentUrl}"><link rel="canonical" href="${BASE_URL}/${prev.path.replace(/\/[^/]+$/, '/index.html')}"><title>移動しました | NAGOYA BITES</title></head><body>このページは閉鎖されました。<a href="${parentUrl}">親ページへ</a></body></html>`;
        fs.writeFileSync(absPath, stubHtml, 'utf8');
      }
      continue;
    }
    // 既にstub → 保持期限を確認
    const stubbedAt = new Date(prev.stubbedAt || prev.updated);
    const days = (Date.now() - stubbedAt.getTime()) / 86400000;
    if (days >= policy.stubRetentionDays) {
      removed.push(prev.path);
      if (!DRY_RUN && fs.existsSync(absPath)) fs.unlinkSync(absPath);
    } else {
      manifestPages.push(prev);
    }
  }

  const manifest = { generated: new Date().toISOString(), policyVersion: policy.version, pages: manifestPages };
  if (!DRY_RUN) fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 1) + '\n', 'utf8');

  let sitemapResult = { updated: false };
  if (!DRY_RUN && !LIMIT) {
    const updatedByPath = new Map(manifestPages.map(m => [m.path, m.updated]));
    // noindex ページは sitemap から除外する（SEO-126）
    sitemapResult = rewriteSitemap(
      limited.filter(p => {
        const m = manifestPages.find(m => m.path === p.url && m.status === 'active');
        return m && m.indexable !== false;
      }),
      policy, updatedByPath,
    );
  }

  console.log(JSON.stringify({
    ok: true, dry_run: DRY_RUN, planned: pages.length, written, unchanged,
    stubbed: stubbed.length, removed: removed.length, sitemap: sitemapResult,
    noindex: { condition_noindex: noindexCount, condition_indexable: indexableCount },
  }, null, 1));

  if (CHECK) {
    // ディスク状態が計画と一致するか（新規/更新が無ければ0のはず）
    if (written > 0) {
      console.error(`area_genre_pages --check failed: ${written}件のページが計画と一致しません（未生成/更新漏れ）`);
      process.exit(1);
    }
  }
}

if (require.main === module) main();

module.exports = { sortForDisplay, priceBandRows, editorPicks, topStations, contentHashOf, storeCard, hubReserveOnclick, prepare, renderHubPage, buildSlugMap, baseSlugOf };
