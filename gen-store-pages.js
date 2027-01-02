'use strict';
/**
 * gen-store-pages.js
 * Google Sheets CSV から各店舗の静的HTMLページを生成する
 *
 * 出力先: stores/{hotpepper-id}.html  (HP IDがない場合は sanitized-name)
 * 実行方法: node gen-store-pages.js
 *
 * これにより Google が 1 ページではなく 1000+ ページとしてインデックスできる
 */

const https = require('https');
const fs    = require('fs');
const path  = require('path');
const { titleAreaLabel } = require('./scripts/lib/area_label');
const siteChrome = require('./scripts/lib/site_chrome');
const areaGenrePages = require('./scripts/lib/area_genre_pages');
const stationNames = require('./scripts/lib/station_names');
const { buildRelatedStores } = require('./scripts/lib/related_stores');
const { loadPolicy: loadIgPostPolicy } = require('./scripts/lib/ig_post_policy');
const { relabelForSlug } = require('./scripts/lib/feature_counts');
const storeListings = require('./scripts/lib/store_listings');
const { editorReasonOf, visitStatusLabel } = require('./scripts/lib/editor_reason');
const operatingNotice = require('./scripts/lib/operating_notice');
const { renderPhotoCredit, PHOTO_CREDIT_CSS } = require('./scripts/lib/photo_credit');
const { isDeadPhotoUrl } = require('./scripts/lib/dead_photo_urls');
const { canShowCallButton } = require('./scripts/lib/phone_link');
const { nbMapUrl, nbMapLinkKind } = require('./scripts/lib/map_link');
const { isDeadHotpepper, isDeadUrl } = require('./scripts/lib/dead_links');
const { noNetReserve, reserveLabel } = require('./scripts/lib/net_reserve');
const { CALL_SCRIPT } = require('./scripts/lib/call_button_snippet');
const IG_MAX_POSTS_PER_STORE = (loadIgPostPolicy().thresholds && loadIgPostPolicy().thresholds.maxPostsPerStore) || 1;

// SEO-094: エリア×ジャンル一覧（stores/area/）のURL索引。「もっと見る」導線・パンくず・
// JSON-LD が、生成済みハブが実在する店だけそこへリンクできるようにする（死にリンク回避）。
// ハブの実在判定は data/stores.json 基準の plan（scripts/gen_area_genre_pages.js と同一の
// プランナー・同一の閾値）で行う。 CSV 補完前の生データではなく stores.json を使うのは、
// stores/area/ の生成元と完全に同じ集合で判定するため（食い違いによる死にリンクを防ぐ）。
let __hubIndex = null;
let __areaHubIndex = null;
let __hubPolicy = null;
function hubIndex() {
  if (__hubIndex) return __hubIndex;
  __hubIndex = new Map();
  __areaHubIndex = new Map();
  try {
    const { loadStores } = require('./scripts/lib/load_stores');
    __hubPolicy = areaGenrePages.loadPolicy();
    const { pages } = areaGenrePages.planPages(loadStores(), __hubPolicy);
    for (const p of pages) {
      if (p.type === 'genre') __hubIndex.set(`${p.area.slug}::${p.genre.slug}`, p.url);
      else if (p.type === 'area') __areaHubIndex.set(p.area.slug, { url: p.url, label: p.area.label });
    }
  } catch (e) {
    // ポリシー/プランナー未整備の環境（テスト等）では索引を空のまま返す（フォールバックのみ使う）
  }
  return __hubIndex;
}
function hubUrlFor(area, genre) {
  hubIndex(); // __hubPolicy を確実に埋める（初回呼び出し時に1回だけ policy+plan を計算・キャッシュ）
  if (!__hubPolicy) return null;
  const a = areaGenrePages.normalizeArea(area, __hubPolicy);
  const g = areaGenrePages.normalizeGenre(genre, __hubPolicy);
  if (!a || !g) return null;
  const url = __hubIndex.get(`${a.slug}::${g.slug}`);
  return url || null;
}

// I-17（U-34）: エリア×ジャンルのハブが無い店（そのジャンルの店数が閾値に満たない・ジャンル名がハブの区分に当たらない）は、
// パンくずと「もっと見る」が ../#area=…（トップは area を読まないのでエリアの条件が消える）へ行っていた。
// エリアのハブ（stores/area/<slug>/index.html）が実在するなら、そこへ送る。実在判定は hubUrlFor と同じ plan。
function areaHubFor(area) {
  hubIndex(); // __hubPolicy・__areaHubIndex を確実に埋める
  if (!__hubPolicy) return null;
  const a = areaGenrePages.normalizeArea(area, __hubPolicy);
  if (!a) return null;
  return __areaHubIndex.get(a.slug) || null;
}

// I-14e（U-33）: 店舗ページに見えるエリア名・ジャンル名を、行き先のハブ（stores/area/）の見出しと同じ名前にそろえる。
// 元のエリア名はホットペッパーの表記のまま出ていて（「栄ｷﾀ錦/伏見丸の内/泉/東桜/新栄」「大曽根･千種･今池･池下･守山区」など、
// 半角カナや長い並びが全体の約 26%）、パンくず・「もっと見る」・基本情報の 3 か所が、行き先のハブの見出しと違う名前だった。
// 名前の表はハブの生成器と同じ areaGenrePages.normalizeArea / normalizeGenre の 1 本（ここに別の表を持たない）。
// ハブの区分に当たらない店（約 1%）は null を返し、呼ぶ側が元の表記のまま出す。
// <title>・説明文のエリア名（scripts/lib/area_label.js）は検索結果での見え方のために別に整えてあるので、ここでは触らない。
const WARD_LEVEL_AREA = /^名古屋市|^[^・･\/／()（）]+区$/;
function hubLabelsFor(area, genre) {
  hubIndex(); // __hubPolicy を確実に埋める
  if (!__hubPolicy) return { area: null, genre: null };
  const a = areaGenrePages.normalizeArea(area, __hubPolicy);
  const g = areaGenrePages.normalizeGenre(genre, __hubPolicy);
  return { area: a ? a.label : null, genre: g ? g.label : null };
}

// 口コミ信頼度の内訳。語彙・段階は data/trust_display_policy.json（唯一の情報源）、判定は
// scripts/lib/trust_display.js。crosscheck.json はホットペッパーID をキーに 8 軸の
// score/max/reason/observed と reviewTrust（段階・見出し・検証カバー率）を持つ。
const trustDisplay = require('./scripts/lib/trust_display');
const { placesKey } = require('./scripts/lib/places_key');
const sitemapLastmod = require('./scripts/lib/sitemap_lastmod');
const { gaSnippet } = require('./scripts/lib/ga_snippet');
const storeLinkTracking = require('./scripts/lib/store_link_tracking');
const { RESERVE_ASK_SCRIPT } = require('./scripts/lib/reservation_ask_snippet');
const { basicFacts } = require('./scripts/lib/store_facts');
const { conditionRows, acquiredText } = require('./scripts/lib/store_conditions');

// 来店前に確かめたいこと（S2-2・docs/decisions/0070）。ホットペッパー掲載の文を原文のまま、出所と取得日つきで出す。
// 分類・要約・料金の抜き出しはしない（規約が加工を禁じる）。欄が1つも無い店は何も出さない
function buildPrecheck(s) {
  const rows = conditionRows(s);
  if (!rows.length) return '';
  // info-cell（基本情報の表）とは別の形で出す＝基本情報の並びを変えない（tests/store_facts.test.js）
  const cells = rows.map(r => `\n    <p class="store-facts"><strong>${escapeHtml(r.label)}</strong>：${escapeHtml(r.value)}</p>`).join('');
  const when = acquiredText(s);
  return `
  <div class="links-section">
    <h2>来店前に確かめたいこと</h2>
${cells}
    <p class="source-note">出所: ホットペッパー グルメの掲載文をそのまま表示しています${when ? `（${when}）` : ''}。最新の内容は店に確認してください。</p>
  </div>`;
}
const TRUST_POLICY = trustDisplay.loadPolicy();
// 段階の記号・0-100の点数・検証項目ごとの点数を出すか（ADR 0069 決定1: 既定は出さない＝言葉の助言だけ）
const TRUST_DISPLAY = trustDisplay.displayOf(TRUST_POLICY);
const CROSSCHECK = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'crosscheck.json'), 'utf8'));
  } catch (e) {
    return {};
  }
})();

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

// 2026-10-11 → 2026年10月11日（日付として読めなければ空文字）
function jaDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[1]}年${Number(m[2])}月${Number(m[3])}日` : '';
}

// onclick="f('…')" の JS 文字列に入れる値。属性の中では &#39; が ' に戻るため、先に JS 側で ' と \ を逃がす
function jsAttr(str) {
  return escapeHtml(String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
}

// 予約送客の onclick（ISSUE-149・語彙は scripts/lib/reservation_exits.js）
function reserveExitAttr(eventName, name, storeId, linkDomain, location = 'store_page') {
  return `nbReserveExit('${eventName}',{store_name:'${jsAttr(name)}',store_id:'${jsAttr(storeId)}',link_domain:'${linkDomain}',location:'${location}'})`;
}

// 地図ボタンの計測（MEO-006・計画書 8.2 節）。イベント名は変えず、どの店のどの形のリンクかを送る。
// store_id は店舗ページの ID（URL の stores/<ID>.html）、link_kind は place_id つきか検索だけか（scripts/lib/map_link.js）
function mapClickAttr(name, slug, gmUrl, location = 'store_page') {
  return `trackEvent('cta_gmap_click',{link_url:this.href,store_id:'${jsAttr(slug || '')}',store_name:'${jsAttr(name)}',location:'${location}',link_kind:'${nbMapLinkKind(gmUrl)}'})`;
}

// ── 行動バー（I-14b・スマホの画面の下に固定する予約・電話・地図）──
// ネット予約を受けない店（ホットペッパー）と、受付を確かめられない食べログは「予約」と書かない（Ondine #4223）。
// 出すボタンは計画 7.3 節の表のとおり、店の種類で4通り。一番手（塗り）は、予約先があれば予約、無ければ電話
// （出せる店だけ）、どちらも無ければ地図。予約先はホットペッパーを先に、無ければ食べログ。行き先をボタンに書く。
// 押しても何も起きないボタンは作らない: 電話は callOk（紐付けを確かめられた店・scripts/lib/phone_link.js）の店だけ。
// 本文のリンク欄（.links-section）にも同じリンクを残すので、帯を出さない画面（PC）の操作は変わらない。
// 置く場所は <body> の直下のフッターの後（position:sticky の帯は、自分を含む箱の中でしか貼り付かない。<main> の中に置くと
// 本文の終わりで貼り付きが切れる）。ランドマークの外に出る内容を作らないよう role="region" と名前を付ける。
// 計測は本文と同じ語彙で、location だけを store_page_bar にして帯から押された分を分ける（docs/reservation-measurement.md）。
const BAR_LOCATION = 'store_page_bar';
const BAR_PHONE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1-9.4 0-17-7.6-17-17 0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.5.1.4 0 .8-.2 1L6.6 10.8z"/></svg>';
const BAR_MAP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>';

function buildActionBar({ name, slug, hpId, hpUrl, tbUrl, placeId, callOk, gmUrl }) {
  const nameAttr = escapeHtml(name);
  const reserve = hpUrl
    ? { href: hpUrl, label: reserveLabel(hpId, 'ホットペッパーで予約'), domain: 'www.hotpepper.jp', storeId: hpId }
    : tbUrl
      ? { href: tbUrl, label: '食べログで見る', domain: 'tabelog.com', storeId: hpId || placeId }
      : null;
  const cls = (primary) => `nb-bar-btn ${primary ? 'nb-bar-primary' : 'nb-bar-sub'}`;
  const tel = (primary) => `<button type="button" class="${cls(primary)} nb-bar-tel" data-call-loc="${BAR_LOCATION}" onclick="nbCallStore(event,'${jsAttr(placeId)}','${jsAttr(name)}',this)" aria-label="${nameAttr}に電話する">${BAR_PHONE_ICON}<span>電話する</span></button>`;
  const map = (primary) => `<a class="${cls(primary)} nb-bar-map" href="${escapeHtml(gmUrl)}" target="_blank" rel="noopener noreferrer" onclick="${mapClickAttr(name, slug, gmUrl, BAR_LOCATION)}" aria-label="${nameAttr}の地図をGoogleマップで開く">${BAR_MAP_ICON}<span>${primary ? '地図を開く' : '地図'}</span></a>`;
  const parts = [];
  if (reserve) {
    parts.push(`<a class="${cls(true)} nb-bar-reserve" href="${escapeHtml(reserve.href)}" target="_blank" rel="noopener noreferrer" onclick="${reserveExitAttr('cta_click', name, reserve.storeId, reserve.domain, BAR_LOCATION)}">${reserve.label}</a>`);
    if (callOk) parts.push(tel(false));
    parts.push(map(false));
  } else if (callOk) {
    parts.push(tel(true), map(false));
  } else {
    parts.push(map(true));
  }
  // 電話の結果（番号が無い・閉業・上限など）を出す行。ボタンと同じ親の中に置く（nbCallStore がそこへ書く）。読み上げのため先に空で置く
  if (callOk) parts.push('<p class="nb-call-status" role="status"></p>');
  // 読み上げの名前は、実際に出すボタンだけを並べる（電話が出ない店に「電話」を名乗らせない）
  const barNames = [reserve ? (reserve.label.includes('予約') ? '予約' : reserve.label.replace('で見る', '')) : '', callOk ? '電話' : '', '地図'].filter(Boolean).join('・');
  return `<div class="nb-action-bar" role="region" aria-label="${nameAttr}の${barNames}">\n  ${parts.join('\n  ')}\n</div>`;
}

// 店舗ページに「なぜこの段階なのか」を検証項目ごとの観測事実付きで表示する。
// 自己申告値ではなく crosscheck.json（scripts/lib/cross_check.js が算出した検証可能な事実）
// をそのまま出す（CLAUDE.md 制約10）。reviewTrust が無い旧形式でも例外を投げない。
function buildTrustBreakdown(cc, rt) {
  if (!cc || !rt || !rt.tier) return '';
  const P = TRUST_POLICY;
  const compactK = {};
  if (cc.reviewTrust && Array.isArray(cc.reviewTrust.k)) for (const k of cc.reviewTrust.k) compactK[k[0]] = k;
  const rows = P.checks.map(chk => {
    const axis = cc[chk.axis];
    if (!axis) return '';
    let node = axis;
    if (chk.part) node = Array.isArray(axis.parts) ? axis.parts.find(x => x.id === chk.part) : null;
    if (!node) return '';
    const k = compactK[chk.id];
    // 旧形式（observed 無し・CI ビルド前）は観測状態が分からないので注記なしで点数だけ出す
    const known = !!k || typeof node.observed === 'boolean';
    const observed = k ? !!k[1] : (known ? !!node.observed : true);
    const sc = k ? k[2] : node.score, mx = k ? k[3] : node.max;
    return `      <div class="trust-axis-row${observed ? '' : ' trust-axis-unobserved'}">
        <span class="trust-axis-name">${escapeHtml(chk.label)}</span>
        <span class="trust-axis-score">${observed ? (TRUST_DISPLAY.showCheckPoints ? `${sc}/${mx}点` : escapeHtml(TRUST_DISPLAY.checkedLabel)) : '—'}</span>
        <span class="trust-axis-reason">${escapeHtml(node.reason || '')}${observed ? '' : `（${escapeHtml(P.notObservedLabel)}・採点に含めません）`}</span>
      </div>`;
  }).filter(Boolean).join('\n');
  const metaRows = (P.meta || []).map(m => {
    const axis = cc[m.axis];
    if (!axis) return '';
    return `      <div class="trust-axis-row trust-axis-meta">
        <span class="trust-axis-name">${escapeHtml(m.label)}</span>
        <span class="trust-axis-score">${TRUST_DISPLAY.showCheckPoints ? `${axis.score}/${axis.max}点` : ''}</span>
        <span class="trust-axis-reason">${escapeHtml(axis.reason || '')}</span>
      </div>`;
  }).filter(Boolean).join('\n');
  if (!rows) return '';
  const tierDef = rt.tier === P.na.id ? P.na : (P.tiers.find(t => t.id === rt.tier) || P.na);
  const scoreTxt = typeof rt.score === 'number' ? `${rt.score}` : '—';
  const metaLine = P.coverageLabel.replace('{observed}', rt.coverage.observed).replace('{total}', rt.coverage.total);
  return `
  <div class="trust-breakdown">
    <h2>${escapeHtml(P.name)}</h2>
    <p class="trust-headline">${TRUST_DISPLAY.showTierId ? `<span class="trust-tier ${tierDef.cssClass}">${escapeHtml(rt.tier)}</span>` : ''}${TRUST_DISPLAY.showScore ? `<span class="trust-score">${scoreTxt} / 100</span> — ` : ''}${escapeHtml(rt.headline || '')}</p>
    <p class="trust-meta-line">${escapeHtml(metaLine)}</p>
    <details class="trust-details">
      <summary>内訳を見る（${P.checks.length}つの検証項目）</summary>
      <p class="trust-breakdown-intro">${escapeHtml(P.name)}は「${escapeHtml(P.question)}」を、観測できた検証項目だけで機械的に採点した参考指標です。店の良し悪しを評価するものではなく、広告料による順位操作はありません。<a href="../features/review-trust.html">読み方 →</a> <a href="../features/integrity-method.html">算定方法の詳細 →</a></p>
${rows}
      <p class="trust-meta-heading">${escapeHtml(P.metaHeading)}</p>
${metaRows}
    </details>
  </div>`;
}

const CSV_URL     = 'https://docs.google.com/spreadsheets/d/1VUk4bRTPoIc7pHywzIJTwZr9WyUX7ioxlZzbxQHsjCQ/export?format=csv&gid=415662614';
const BASE_URL    = 'https://nagoya-bites.com';
const OUT_DIR     = path.join(__dirname, 'stores');
const SITEMAP_OUT = path.join(__dirname, 'sitemap.xml');
const ORPHANS_OUT = path.join(__dirname, 'data', 'store_page_orphans.json');

// ================================================================
// HTTP 取得
// ================================================================
function fetchUrlOnce(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchUrlOnce(res.headers.location).then(resolve).catch(reject);
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', c => data += c);
      res.on('end', () => resolve(data));
    }).on('error', reject);
    req.setTimeout(20000, () => { req.destroy(); reject(new Error(`タイムアウト: ${url}`)); });
  });
}

async function fetchUrl(url, retries = 2) {
  try {
    return await fetchUrlOnce(url);
  } catch (e) {
    if (retries <= 0) throw e;
    return fetchUrl(url, retries - 1);
  }
}

// ================================================================
// CSV パース
// ================================================================
function parseCSV(text) {
  const lines = text.trim().split('\n');
  const headers = parseLine(lines[0]);
  const stores = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cols = parseLine(lines[i]);
    if (!cols[0]) continue;
    const store = {};
    headers.forEach((h, j) => { store[h] = (cols[j] || '').trim(); });
    stores.push(store);
  }
  return stores;
}

function parseLine(line) {
  const cols = [];
  let cur = '', inQ = false;
  for (const ch of line) {
    if (ch === '"') { inQ = !inQ; }
    else if (ch === ',' && !inQ) { cols.push(cur.trim().replace(/^"|"$/g, '')); cur = ''; }
    else { cur += ch; }
  }
  cols.push(cur.trim().replace(/^"|"$/g, ''));
  return cols;
}

// ================================================================
// スラグ生成
// ================================================================
function toSlug(store) {
  if (store['ホットペッパーID']) return store['ホットペッパーID'];
  // 英語名があればそれを使う
  if (store['英語名']) {
    return store['英語名'].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  // 店名をローマ字風に変換（ASCII文字だけ抽出 + ホットペッパーIDでフォールバック）
  const ascii = store['店名'].replace(/[^\x00-\x7F]/g, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (ascii.length >= 3) return ascii;
  // 最終手段: 店名のUnicode codepoint
  return 'store-' + Buffer.from(store['店名'], 'utf8').toString('hex').slice(0, 16);
}

// ================================================================
// 価格帯を Schema.org priceRange シンボルにマップ
// ================================================================
function mapPriceToSchemaRange(price) {
  if (!price) return '';
  const nums = price.match(/(\d{3,6})/g);
  if (!nums) return '';
  const max = Math.max(...nums.map(Number));
  if (max >= 15000) return '¥¥¥¥';
  if (max >= 8000)  return '¥¥¥';
  if (max >= 3500)  return '¥¥';
  return '¥';
}

// ================================================================
// タグ/エリア → 関連特集ページの逆引きマッピング
// ISSUE-047: タグベース → ジャンルフォールバック → エリアフォールバック → catch-all の 4 層構造
// ================================================================
// ISSUE-047: related-features 充足率を 68% → 95% に引き上げ。
// 既存のタグベース照合に加え、エリア・ジャンルのフォールバックを追加し、
// HP API 由来でタグが薄い店舗でも 1本以上の関連特集が引き当たるようにする。
// I-15: これは「店のタグ・ジャンル・エリアに近い特集」を案内する推定で、その店がその特集に載っているわけではない。
// ページでは「あわせて読みたい特集」と呼び、「この店が載っている特集・記事」（実際の掲載・store_listings.js と
// feature_store_match.js）とは別の区画に分ける。見出しで載っていると言わない。
const TAG_TO_FEATURES = [
  // ─── 1. タグ直接マッチ（最優先） ───────────────────────────────
  { match: s => (s['タグ']||'').includes('個室'),
    file: 'private-room.html', label: '個室のある名古屋グルメ10選' },
  { match: s => (s['タグ']||'').includes('接待'),
    file: 'settai-guide.html', label: '接待で失敗しない名古屋の店選び完全マニュアル' },
  { match: s => /30〜|40〜|50〜|60〜|70〜|80〜|90〜|100名/.test(s['タグ']||'') || (s['タグ']||'').includes('忘年会') || (s['タグ']||'').includes('歓送迎会') || (s['タグ']||'').includes('飲み放題'),
    file: 'banquet.html', label: '名古屋の宴会・忘年会15選' },
  { match: s => (s['タグ']||'').includes('100名') || /70〜|80〜|90〜/.test(s['タグ']||''),
    file: 'large-group.html', label: '名古屋・大人数宴会20人以上10選' },
  { match: s => (s['タグ']||'').includes('誕生日・記念日') || /誕生日|記念日|サプライズ/.test(s['おすすめポイント']||''),
    file: 'birthday.html', label: '名古屋・誕生日/記念日ディナー10選' },
  { match: s => (s['タグ']||'').includes('女子会'),
    file: 'girls-party.html', label: '名古屋・女子会ランチ&ディナー10選' },
  { match: s => /テラス|テラス席|屋外/.test(s['タグ']||''),
    file: 'spring-terrace.html', label: '名古屋 テラス席・屋外グルメ10選' },

  // ─── 2. 名古屋めし・ジャンル直接マッチ ──────────────────────────
  { match: s => /ひつまぶし|鰻|うなぎ/.test((s['タグ']||'') + (s['ジャンル']||'') + (s['おすすめポイント']||'')),
    file: 'nagoya-hitsumabushi.html', label: '名古屋ひつまぶし完全ガイド' },
  { match: s => /手羽先|からあげ/.test((s['タグ']||'') + (s['ジャンル']||'') + (s['おすすめポイント']||'')),
    file: 'nagoya-tebasaki.html', label: '名古屋 手羽先完全ガイド' },
  { match: s => /味噌煮込み/.test((s['タグ']||'') + (s['ジャンル']||'') + (s['おすすめポイント']||'')),
    file: 'nagoya-miso-nikomi-udon.html', label: '名古屋 味噌煮込みうどん完全ガイド' },

  // ─── 3. ジャンルフォールバック（HP-only 店舗向け） ──────────────
  // 新ガイド（より具体的なマッチを先に置く）
  { match: s => /寿司|鮨|カウンター寿司|江戸前/.test(s['ジャンル']||''),
    file: 'nagoya-sushi-guide.html', label: '名古屋で本当に美味しい鮨8選【2026年版】' },
  { match: s => /イタリアン|パスタ|ピッツァ|リストランテ|トラットリア|オステリア/.test(s['ジャンル']||''),
    file: 'nagoya-italian-guide.html', label: '名古屋のイタリアン10選【2026年版】' },
  { match: s => /フレンチ|フランス料理|ビストロ/.test(s['ジャンル']||''),
    file: 'nagoya-french-guide.html', label: '名古屋のフレンチ8選【2026年版】' },
  { match: s => /バー|ワインバー|ウイスキーバー|スピークイージー/.test(s['ジャンル']||''),
    file: 'nagoya-bar-guide.html', label: '名古屋のバー・ワインバー10選【2026年版】' },
  // 新ガイド追加（2026-05-14）
  { match: s => /ラーメン|らーめん|つけ麺|台湾まぜそば|担々麺|ちゃんぽん/.test(s['ジャンル']||''),
    file: 'nagoya-ramen.html', label: '名古屋ラーメン おすすめ12選【2026年版】' },
  { match: s => /とんかつ|トンカツ|カツ丼|味噌かつ/.test(s['ジャンル']||''),
    file: 'nagoya-tonkatsu.html', label: '名古屋とんかつ・味噌かつ おすすめ10選【2026年版】' },
  { match: s => /焼き鳥|焼鳥|串焼き|鳥料理/.test(s['ジャンル']||''),
    file: 'nagoya-yakitori.html', label: '名古屋焼き鳥 おすすめ10選【2026年版】' },
  { match: s => /カフェ|珈琲|コーヒー|喫茶|スイーツ|パティスリー|ケーキ/.test(s['ジャンル']||''),
    file: 'nagoya-cafe.html', label: '名古屋カフェ おすすめ10選【2026年版】' },
  // 既存フォールバック
  { match: s => /イタリアン|フレンチ|ダイニングバー|バル|創作料理|ビストロ/.test(s['ジャンル']||''),
    file: 'date.html', label: '名古屋・デートディナー10選' },
  { match: s => /居酒屋|焼き鳥|焼鳥|串焼き/.test(s['ジャンル']||''),
    file: 'banquet.html', label: '名古屋の宴会・忘年会15選' },
  { match: s => /カフェ|スイーツ|パティスリー|ケーキ/.test(s['ジャンル']||''),
    file: 'girls-party.html', label: '名古屋・女子会ランチ&ディナー10選' },
  { match: s => /和食|割烹|日本料理|寿司|鮨|うどん|そば/.test(s['ジャンル']||''),
    file: 'nagoya-lunch-washoku.html', label: '名古屋ランチ 和食おすすめ10選' },
  { match: s => /焼肉|ホルモン|鉄板焼|ステーキ/.test(s['ジャンル']||''),
    file: 'nagoya-yakiniku.html', label: '名古屋 焼肉おすすめ 2026' },
  { match: s => /居酒屋|焼き鳥|焼鳥|バー|バル/.test(s['ジャンル']||'') && (s['価格帯']||'').match(/[〜～](\d+)/) && parseInt((s['価格帯']||'').match(/[〜～](\d+)/)?.[1]||'9999') <= 5000,
    file: 'nagoya-solo-dining.html', label: '名古屋 一人飲み完全ガイド 2026' },
  { match: s => /韓国料理|コリアン/.test(s['ジャンル']||''),
    file: 'nagoya-korean.html', label: '名古屋 韓国料理おすすめ 2026' },
  { match: s => /海鮮|魚介|寿司|鮨/.test(s['ジャンル']||''),
    file: 'nagoya-seafood.html', label: '名古屋 海鮮・魚介おすすめ 2026' },
  { match: s => /中華|チャイニーズ|台湾料理|点心|餃子|担々麺|麻婆|上海|四川/.test(s['ジャンル']||''),
    file: 'nagoya-chinese-guide.html', label: '名古屋 中華料理おすすめ 2026' },
  { match: s => /焼き鳥|焼鳥|やきとり/.test(s['ジャンル']||'') || /焼き鳥|焼鳥|やきとり/.test(s['店名']||''),
    file: 'nagoya-yakitori.html', label: '名古屋焼き鳥 おすすめ10選【2026年版】' }, // nagoya-yakitori-guide は nagoya-yakitori に統合（S5-3・0077）
  { match: s => /フレンチ|鉄板焼|日本料理|割烹/.test(s['ジャンル']||''),
    file: 'settai-guide.html', label: '接待で失敗しない名古屋の店選び完全マニュアル' },

  // ─── 4. エリアフォールバック ─────────────────────────────────────
  { match: s => /名古屋駅|名駅|中村区|西区/.test(s['エリア']||''),
    file: 'meieki.html', label: '名駅グルメ15選' },
  { match: s => /栄|錦|矢場町|東桜|新栄/.test(s['エリア']||''),
    file: 'sakae.html', label: '栄グルメ15選' },
  { match: s => /大須|鶴舞|上前津/.test(s['エリア']||''),
    file: 'osu-food-walk.html', label: '大須 食べ歩きおすすめ10選' },
  { match: s => /覚王山|本山|千種|藤が丘|東山|今池/.test(s['エリア']||''),
    file: 'nagoya-gourmet-guide.html', label: '名古屋グルメ完全ガイド' },

  // ─── 5. 全店キャッチオール（エリア・ジャンル不問） ──────────────
  { match: () => true,
    file: 'nagoya-gourmet-guide.html', label: '名古屋グルメ完全ガイド' },
];

// excludeFiles: すでに「載っている特集」として出す特集（'banquet.html' の形）。繰り返さず、残りの規則で埋める
function buildRelatedFeatures(store, excludeFiles) {
  const hits = [];
  const seen = new Set(excludeFiles || []);
  for (const entry of TAG_TO_FEATURES) {
    if (seen.has(entry.file)) continue;
    if (entry.match(store)) {
      // SEO-147: ラベルの「N選」はリンク先の特集の確かめられる掲載数に合わせる（数えられなければそのまま）
      hits.push({ ...entry, label: relabelForSlug(entry.label, entry.file.replace(/\.html$/, '')) });
      seen.add(entry.file);
    }
    if (hits.length >= 3) break;
  }
  return hits;
}

// ================================================================
// 関連店舗（似た店）— SEO-065 → I-16
// ================================================================
// 選び方の本体は scripts/lib/related_stores.js の1本（トップのクイックビューも同じ判定を使う）。
// 同じエリア群・同じジャンル（ハブと同じ判定）の店だけを、予算帯が近い順・最寄り駅が同じ順に並べ、最大6軒。
// 評価の高い順にはしない（どのページも同じ人気店を指して一部の店にリンクが集まるため）。足りなければ数を減らし、埋めない。
// 戻り値: { label, note, basis, items: [{ name, slug, reasons[] }] }（items が空なら区画ごと出さない）

// ================================================================
// メタ説明文生成
// ================================================================
// アクセス文を「〇〇駅から徒歩N分」の一行に正規化する。
// 元データは「名古屋市営地下鉄東山線，名古屋市営地下鉄名城線，空港バス栄(名古屋)駅１３出口より徒歩約5分」の
// ように路線名が前置きされるため、そのまま出すと説明文の先頭が路線名で埋まる。
// 駅名の直前に付く路線・バス表記（〜線 / 〜バス / 地下鉄 / JR 等）は落として駅名だけを残す。
function accessSummary(access) {
  const raw = String(access || '').trim();
  if (!raw) return '';
  // 括弧内は駅名判定のノイズになるので除去（「栄(名古屋)駅」→「栄駅」）
  const flat = raw.replace(/[（(][^）)]*[）)]/g, '');
  const m = flat.match(/([^\s，,／/｜|]{1,8})駅[^。]{0,20}?徒歩(?:約)?\s*(\d+)\s*分/);
  if (m) {
    // 徒歩15分超は「最寄り駅」として役に立たない情報なので、説明文ではエリア名に譲る
    // （店舗ページ本文には元のアクセス文をそのまま掲載しているので情報は失われない）
    if (parseInt(m[2], 10) > 15) return '';
    // 「名鉄名古屋本線左京山」→「左京山」、「空港バス栄」→「栄」
    // 駅名の前後に残る括弧（「伏見」→伏見、「名古屋→名古屋）を除く（SEO-158）
    const rawStation = m[1].replace(/^.*(?:本線|線|バス|地下鉄|鉄道|ＪＲ|JR|名鉄|近鉄)/, '') || m[1];
    const station = rawStation.replace(/[「『【〔「\[」』】〕」\]]/g, '') || rawStation;
    return `${station}駅から徒歩${m[2]}分`;
  }
  // 徒歩表記が無い店は先頭セグメントだけを短く使う
  const head = flat.split(/[｜|／/]/)[0].trim();
  return head.length > 24 ? '' : head;
}

// SEO-095: 営業時間文字列から「翌1時以降営業」かどうかを判定する。
// GSC28日実測で navigational（店名指名検索）は表示19,958（全体70.5%）に対しCTR0.35%しかなく、
// 店名を知っている読者への意思決定材料が乏しいことが原因と特定。深夜営業の有無は
// 「今夜行けるか」を左右する事実のため、L.O.（ラストオーダー）表記も含めて全ての
// 「翌N:MM」を走査し、最大時刻が翌1時以降なら true とする。
// 「翌0:00（＝日付が変わった直後に閉店）」だけの店は対象外（実質的な深夜営業とは言えない）。
function isLateNightOpen(hoursStr) {
  if (!hoursStr) return false;
  let maxHour = -1;
  const re = /翌(\d{1,2}):\d{2}/g;
  let m;
  while ((m = re.exec(hoursStr))) {
    const h = parseInt(m[1], 10);
    if (Number.isFinite(h) && h > maxHour) maxHour = h;
  }
  return maxHour >= 1;
}

// SEO-095: title/description 用の口コミ信頼度・段階IDだけを取り出す軽量版。
// フル情報（見出し・内訳等）は renderStorePage 側の rtSlim/rt ロジックが別途持つ。
// 判定材料不足（TRUST_POLICY.na.id）の店は「取り繕わない」方針により出さない（制約10）。
function reviewTrustTier(s) {
  const rtSlim = (s.reviewTrust && s.reviewTrust.t) ? s.reviewTrust : null;
  if (!rtSlim) return null;
  if (rtSlim.t === TRUST_POLICY.na.id) return null;
  return rtSlim.t;
}

// I-18（U-73）: 構造化データの geo は、店の本当の座標だけを出す。
// data/stores.json の 緯度・経度 は、build.js がエリアの中心点（座標精度=area）で埋めた値で、
// 同じエリアの店が全部同じ点になる（4,939ページで39通り）。検索エンジンと生成AIに事実と違う位置を伝えるので出さない。
// 個別の座標（座標精度=exact）か、緯度・経度が数として読めるときだけ出す。記録の無い店は出さない（推測しない）。
function buildGeo(s) {
  if (s['座標精度'] !== 'exact') return null;
  const lat = parseFloat(s['緯度']);
  const lng = parseFloat(s['経度']);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { '@type': 'GeoCoordinates', 'latitude': s['緯度'], 'longitude': s['経度'] };
}

// SEO-095: <title> に添える情報型サフィックス（予算・Google評価・深夜営業）。
// 優先度順に積み、文字数上限で打ち切る（店名の長さがまちまちなため、短い店名の店ほど
// 多くの事実が乗り、長い店名の店は自然に絞られる＝店名を削ってまで詰め込まない）。
function buildTitleFacts(s) {
  const price   = s['価格帯'] || '';
  const score   = s['Google評価'] || '';
  const reviews = parseInt(s['口コミ数'] || '', 10);
  const hours   = s['営業時間'] || '';
  const facts = [];
  if (price) facts.push(`予算${price}`);
  if (score && Number.isFinite(reviews) && reviews >= 5) facts.push(`Google★${score}`);
  if (isLateNightOpen(hours)) facts.push('翌1時以降営業');

  const LIMIT = 28;
  let out = '';
  for (const f of facts) {
    const next = out ? `${out}・${f}` : f;
    if (next.length > LIMIT) break;
    out = next;
  }
  return out;
}

function buildDescription(s) {
  const point = (s['おすすめポイント'] || '').trim().replace(/[。．]+$/, '');
  const genre = s['ジャンル'] || '';
  const area  = s['エリア'] || '';
  const price = s['価格帯'] || '';
  const score = s['Google評価'] || '';
  const reviews = parseInt(s['口コミ数'] || '', 10);
  const tags  = (s['タグ'] || '').split(',').map(t => t.trim()).filter(Boolean);
  const hours = s['営業時間'] || '';
  const parts = [];

  // ── 並び順の根拠（SEO-050 / GSC 2026-08-05、SEO-095 / GSC 2026-09-14）──────
  // 店舗ページは店名の指名検索で 8〜10 位に出るが CTR 0〜1.5%。
  // 旧説明文は「個室経営効率を重視した店舗設計」のような “経営者向けの分析” が
  // 先頭に来ており、店名で検索した消費者が知りたい「場所・予算・評価」が
  // SERP の可視領域（モバイル約120字）から押し出されていた。
  // よって「どこ・いくら・評価」を先に置き、店のポイントの文は後ろに回す。
  // SEO-095: GSC28日実測で navigational（店名指名検索）は表示19,958（全体70.5%）に対し
  // CTR0.35%。店名を知っている読者が最後にためらう「今夜営業しているか／評価は信じてよいか」
  // を埋めるため、口コミ信頼度・深夜営業の有無を事実ベースで追加する（推測・煽り文言は禁止）。

  // Part1: 最寄り駅 + ジャンル（無ければエリア + ジャンル）
  const access = accessSummary(s['アクセス']);
  const place  = access || titleAreaLabel(area) || area;
  if (place && genre) parts.push(`${place}の${genre}`);
  else if (place || genre) parts.push(place || genre);

  // Part2: 予算
  if (price) parts.push(`予算${price}`);

  // Part3: Google評価
  // 口コミ5件未満の平均点は統計的に無意味（★1＝口コミ1件 のような値が混ざる）ため出さない。
  // 隠蔽ではなく、母数が保証できない数字を代表値として掲げないという判断。
  // ページ本文側では実データをそのまま表示している。
  // SEO-107: GSC実測で「<店名> レビュー」型のクエリ（評価を知りたい検索）が一定数あるのに、
  // 説明文が「口コミ」としか書いておらず「レビュー」という語と一度も一致していなかった。
  // 特定1店の決め打ちではなく、口コミ件数を持つ全店で共通して「レビュー」を含める。
  if (score && Number.isFinite(reviews) && reviews >= 5) {
    parts.push(`Google★${score}（口コミレビュー${reviews}件）`);
  }

  // Part3b（SEO-095）: 口コミ信頼度。既存の trust_display.js が算出した段階（SS〜D）を
  // そのまま出す（新規のスコアリングは実装しない）。判定材料不足（—）の店は出さない。
  const trustTier = reviewTrustTier(s);
  if (trustTier) parts.push(TRUST_DISPLAY.showTierId ? `口コミ信頼度${trustTier}` : `★の見方は「${trustDisplay.shortAdviceOf(trustTier, TRUST_POLICY)}」`);

  // Part3c（SEO-095）: 翌1時以降営業。「営業時間」フィールドから機械判定できる場合のみ出す
  // （欠損店は無理に埋めず自然に省略＝取り繕わない）。
  if (isLateNightOpen(hours)) parts.push('翌1時以降営業');

  // Part4: 有用タグ（最大2件）
  const usefulTags = ['個室', '貸切', '飲み放題', '食べ放題', '女子会', '接待', 'テラス'].filter(t => tags.includes(t));
  if (usefulTags.length) parts.push(usefulTags.slice(0, 2).join('・') + '対応');

  // Part5: この店のポイントのひとこと（60字超は句点で終わる文だけ使い、収まる文が無ければ載せない・SEO-158）
  if (point) {
    if (point.length <= 60) {
      parts.push(point);
    } else {
      const segs = point.split(/。/);
      if (segs.length > 1 && segs[0].length <= 60) parts.push(segs[0] + '。');
    }
  }

  // Part6: 複数媒体を1ページで見比べられる価値（尺が余ったときだけ）
  const tail = `${noNetReserve(s['ホットペッパーID']) ? '' : '予約・'}地図・口コミを1ページで確認できます`;

  // 説明文はモバイル SERP で約120字に切られる。中途半端な「…」を出さないよう
  // 文の区切りで積み上げ、上限（130字）を超える手前で止める。
  const LIMIT = 130;
  let desc = '';
  for (const p of parts.concat(tail)) {
    const next = desc ? `${desc}${p}。` : `${p}。`;
    if (next.length > LIMIT) break;
    desc = next;
  }
  // 全滅した場合の最終フォールバック（parts が空 = データ欠損店）
  if (!desc) desc = `${titleAreaLabel(area) || '名古屋'}の${genre || '飲食店'}。${tail}。`;

  return desc;
}

// ================================================================
// HTML テンプレート
// ================================================================
// SEO-143: 選定理由（editorReason）を店舗ページの本文に出す。
// トップのカードとモーダルでは出しているのに、店舗ページは「おすすめポイント」しか出しておらず、
// editorReason を持つ店の大半でこの文がどの URL の本文にも無かった（検索・AI から読めない）。
// おすすめポイントと同じ文なら二重に出さない。選定の根拠（visitStatus）はモーダルと同じ語で添える。
// insiderNote は、オーナーが書いたか確かめたという記録が無いため出さない（SEO-143 達成条件2）。
function buildEditorReason(s) {
  const reason = editorReasonOf(s);
  if (!reason) return '';
  const label = visitStatusLabel(s);
  return `<section class="editor-reason">
    <h2>選定理由</h2>
    <p>${escapeHtml(reason)}</p>${label ? `
    <p class="editor-reason-meta">選定の根拠：${escapeHtml(label)}</p>` : ''}
  </section>`;
}

// I-14a（計画書 W6）: 最初の画面で「どんな店か・行けるか」が分かる要約。★に出典と口コミ件数を添え、駅からの距離と予算を 1 行に、
// データのある条件を最大 4 つのラベルにする。どれも data/stores.json の項目から決める事実だけで、推測しない（制約10）。
// 条件の判定と語はハブ（stores/area/）と同じ（scripts/lib/area_genre_pages.js の述語と data/area_genre_pages_policy.json の label）なので、
// ハブの絞り込みと食い違わない。並びは「その店を選ぶ決め手になりやすい順」（計画書の例は 個室・飲み放題・30名以上）。
// 戻り値: { note: '（Google・39件）' | '', facts: ['清水駅から徒歩3分', '予算3001～4000円'], chips: ['個室あり', …] }（無いものは空）
const GLANCE_CHIP_ORDER = ['koshitsu', 'nomihodai', 'group30', 'lateNight', 'lunch', 'sunday', 'parking', 'nonSmoking', 'tabehodai', 'smokingOk'];
const GLANCE_CHIP_MAX = 4;
let __glanceLabels = null;
function glanceConditionLabels() {
  if (__glanceLabels) return __glanceLabels;
  __glanceLabels = new Map();
  try {
    for (const c of areaGenrePages.loadPolicy().conditions || []) __glanceLabels.set(c.rule, c.label);
  } catch (e) {
    // ポリシーが読めない環境ではラベルを出さない（条件のラベルを推測で作らない）
  }
  return __glanceLabels;
}
// 駅からの距離。accessSummary の「○○駅から徒歩N分」のうち、○○が愛知県内の駅名リスト（data/station_names.json）にそのまま載っているものだけを出す。
// 8 文字で切れた「ゴヤドーム前矢田」、「｢栄」のような記号つき、地名が混ざった抽出結果は出さない（間違った駅名を最初の画面に出さない）。
// 旧駅名・通称は今の駅名にそろえる（ハブの最寄り駅の表と同じ scripts/lib/station_names.js）。
function glanceWalk(access) {
  const m = accessSummary(access).match(/^(.+)駅から徒歩(\d+)分$/);
  if (!m) return '';
  const token = stationNames.normalize(m[1].replace(/[〔〕\[\]【】「」『』]/g, ''));
  if (!stationNames.loadSets().aichi.has(token)) return '';
  const station = stationNames.canonicalStation(token);
  return station ? `${station}駅から徒歩${m[2]}分` : '';
}
function buildStoreGlance(s) {
  const score = String(s['Google評価'] || '').trim();
  const reviews = parseInt(s['口コミ数'] || '', 10);
  // 件数と時点（S2-3）。時点は口コミ信頼度を算出した日（reviewTrust.d）。30件未満は「件数が少ない」と添える
  const when = score ? require('./scripts/lib/rating_display').monthText(s.reviewTrust && s.reviewTrust.d) : '';
  const few = Number.isFinite(reviews) && reviews > 0 && reviews < 30 ? '・件数が少ない' : '';
  const note = score
    ? `（Google${Number.isFinite(reviews) && reviews > 0 ? `・${reviews.toLocaleString('ja-JP')}件` : ''}${when ? `・${when}時点` : ''}${few}）`
    : '';

  const facts = [];
  const walk = glanceWalk(s['アクセス']);
  if (walk) facts.push(walk);
  const price = String(s['価格帯'] || '').trim();
  if (price) facts.push(`予算${price}`);

  const chips = [];
  const labels = glanceConditionLabels();
  for (const rule of GLANCE_CHIP_ORDER) {
    if (chips.length >= GLANCE_CHIP_MAX) break;
    const label = labels.get(rule);
    if (label && areaGenrePages.storeMatchesCondition(s, rule)) chips.push(label);
  }
  return { note, facts, chips };
}

// 閉業・一時休業の注記（S1-4）。Google の営業状態が閉業・一時休業の店だけ。無ければ ''
let __noticeIndex = null;
function closureNoteHtml(s) {
  if (!__noticeIndex) {
    const { loadStores } = require('./scripts/lib/load_stores');
    __noticeIndex = operatingNotice.buildNoticeIndex(loadStores());
  }
  const n = operatingNotice.noticeFor(s, __noticeIndex);
  return n ? `<p class="nb-note closure-note" data-closure="${n.kind}">${escapeHtml(n.text)}</p>` : '';
}

function renderStorePage(s, slug, relatedStores, listedFeatures, listedJournals) {
  const name     = s['店名'] || '';
  const genre    = s['ジャンル'] || '';
  const area     = s['エリア'] || '';
  // SEO-094: このセルにエリア×ジャンル一覧ページが実在するときだけそこへリンクする
  const hubUrl   = hubUrlFor(area, genre);
  const hubAbsUrl = hubUrl ? `${BASE_URL}/${hubUrl}` : null;
  // I-17: エリア×ジャンルのハブが無いときだけ、エリアのハブを使う
  const areaHub  = hubUrl ? null : areaHubFor(area);
  const areaHubAbsUrl = areaHub ? `${BASE_URL}/${areaHub.url}` : null;
  const areaHubLabel  = areaHub ? `${areaHub.label}の飲食店` : '';
  // I-14e: 見えるエリア名・ジャンル名は、行き先のハブの見出し（「エリアのジャンル」）と同じ名前にする。
  // hubUrl があるときは normalizeArea / normalizeGenre が両方とも当たっている（hubUrlFor と同じ正規化）。
  const hubNames = hubLabelsFor(area, genre);
  const hubLabel = hubUrl ? `${hubNames.area}の${hubNames.genre}` : '';
  // 基本情報の「エリア」。ハブの区分に当たる店はハブと同じ名前にする。ただし行政区の名前（「名古屋市中区」「西区」）は、
  // 元の表記がそのまま読めて、ハブの名前（「栄」など）より細かいので、そのまま出す（ハブの区分に当たらない店も元の表記のまま）。
  const areaShown = hubNames.area && !WARD_LEVEL_AREA.test(area) ? hubNames.area : area;
  // 「もっと見る」: 行き先と文字を一致させる。どちらのハブにも当たらない店の行き先は、トップのジャンル絞り込みだけ
  // （エリアの条件は付かない）なので、文字にもエリア名を入れない（以前は「○○町の居酒屋をもっと見る」と書いて全域の居酒屋へ送っていた）。
  const backHref = hubUrl ? siteChrome.prefix(1) + hubUrl
    : areaHub ? siteChrome.prefix(1) + areaHub.url
    : genre ? '../index.html#genre=' + encodeURIComponent(genre)
    : '../index.html';
  const backText = hubUrl ? `${hubLabel}をもっと見る`
    : areaHub ? `${areaHubLabel}をもっと見る`
    : genre ? `${genre}をもっと見る`
    : 'トップに戻る';
  const pref     = s['都道府県'] || '愛知県';
  const locality = s['市区町村'] || '';
  const street   = s['住所'] || '';
  const tel      = s['電話'] || '';
  const price    = s['価格帯'] || '';
  const hours    = s['営業時間'] || '';
  const access   = s['アクセス'] || '';
  const score    = s['Google評価'] || '';
  const ccs      = Number(s['crossCheckScore'] || 0);
  // 口コミ信頼度（公開値）。stores.json の reviewTrust（slim {s,t,c,d}）から段階・数字・見出しを復元。
  // 無い場合（CI ビルド前の旧データ）はバッジ・内訳を出さない
  const rtSlim = (s.reviewTrust && s.reviewTrust.t) ? s.reviewTrust : null;
  const rtTierDef = rtSlim ? (rtSlim.t === TRUST_POLICY.na.id ? TRUST_POLICY.na : (TRUST_POLICY.tiers.find(t => t.id === rtSlim.t) || TRUST_POLICY.na)) : null;
  const rtCov = rtSlim ? String(rtSlim.c || '').split('/') : [];
  const rtRating = parseFloat(s['Google評価']) || 0, rtCount = parseInt(s['口コミ数'] || '', 10) || 0;
  const rt = rtSlim ? {
    score: typeof rtSlim.s === 'number' ? rtSlim.s : null,
    tier: rtSlim.t,
    headline: (rtRating > 0 && rtCount > 0)
      ? TRUST_POLICY.headline.replace('{rating}', rtRating.toFixed(1)).replace('{count}', rtCount.toLocaleString('ja-JP')).replace('{advice}', rtTierDef.advice)
      : TRUST_POLICY.headlineNoRating.replace('{advice}', rtTierDef.advice),
    coverage: { observed: rtCov[0] || '0', total: rtCov[1] || TRUST_POLICY.checks.length },
    lastChecked: rtSlim.d || ''
  } : null;
  const ccsPending  = !!(rt && rt.tier === TRUST_POLICY.na.id);
  const ccsLabel = rt ? (TRUST_DISPLAY.showTierId ? `${TRUST_POLICY.name} ${rt.tier}` : `${TRUST_DISPLAY.label} ${trustDisplay.shortAdviceOf(rt.tier, TRUST_POLICY)}`) : '';
  // 最初の画面の要約（I-14a）: ★と出典・件数と口コミ信頼度の札を 1 行に、その下に距離と予算の 1 行、条件のラベル。中身の無い行は出さない
  const glance = buildStoreGlance(s);
  const glanceScoreHtml = score ? `<div class="score" style="margin-bottom:0;"><svg viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>${parseFloat(score) > 0 ? parseFloat(score).toFixed(1) : score}</div>${glance.note ? `<span class="score-note">${glance.note}</span>` : ''}` : '';
  const glanceBadgeHtml = ccsLabel ? `<span class="ccs-badge${ccsPending ? ' ccs-badge-pending' : ''}" title="${escapeHtml(TRUST_POLICY.name)}：${escapeHtml(rtTierDef.label)}${ccsPending ? '（Googleの口コミデータが十分に取得できていない状態・低評価を示すものではありません）' : ''}">${TRUST_DISPLAY.showTierId ? `${escapeHtml(TRUST_POLICY.name)}<span class="ccs-tier ${rtTierDef.cssClass}">${escapeHtml(rt.tier)}</span>` : `${escapeHtml(TRUST_DISPLAY.label)}<span class="ccs-tier ${rtTierDef.cssClass}">${escapeHtml(trustDisplay.shortAdviceOf(rt.tier, TRUST_POLICY))}</span>`}</span>` : '';
  const glanceRowHtml = (glanceScoreHtml || glanceBadgeHtml) ? `\n  <div class="store-glance-row">\n    ${[glanceScoreHtml, glanceBadgeHtml].filter(Boolean).join('\n    ')}\n  </div>` : '';
  const glanceProvHtml = (score && rt && rt.lastChecked && TRUST_DISPLAY.provenance) ? `\n    <p class="store-provenance">${escapeHtml(TRUST_DISPLAY.provenance.replace('{date}', require('./scripts/lib/rating_display').dateText(rt.lastChecked) || rt.lastChecked))}</p>` : '';
  const glanceFactsHtml = glance.facts.length ? `\n    <p class="store-facts">${glance.facts.map(escapeHtml).join('・')}</p>` : '';
  const glanceChipsHtml = glance.chips.length ? `\n    <ul class="store-chips" aria-label="この店の条件">${glance.chips.map(c => `<li>${escapeHtml(c)}</li>`).join('')}</ul>` : '';
  const point    = s['おすすめポイント'] || '';
  // I-14c: 基本情報に足す行。定休日は営業時間の後、席数・宴会の収容人数・禁煙・カード・駐車場は電話の後に並べる。
  // データがある項目だけ（scripts/lib/store_facts.js）。行が無いときは何も出さない＝従来のページと同じ出力。
  const facts = basicFacts(s);
  const factCells = (rows) => rows.map(r => `\n    <div class="info-cell"><label>${r.label}</label><span>${escapeHtml(r.value)}</span></div>`).join('');
  const tags     = (s['タグ'] || '').split(',').map(t => t.trim()).filter(Boolean);
  // HP縮小サムネの残留に備えた防衛的正規化（正規経路は build.js の normalizePhotoUrl）
  const photo    = (s['写真URL'] || '/assets/store-figures/_fallback.svg')
    .replace(/(imgfp\.hotp\.jp\/.+?)_(?:58|100|168|238|320)\.jpg/, '$1_480.jpg');
  const hpId     = s['ホットペッパーID'] || '';
  const ccKey    = s['店名'] ? placesKey(s) : '';
  const cc       = ccKey && CROSSCHECK[ccKey] ? CROSSCHECK[ccKey] : null;
  const trustBreakdownHtml = cc ? buildTrustBreakdown(cc, rt) : '';
  // 掲載が終わった店（台帳 data/external_links_dead.json・Ondine #3756）は予約ボタンを出さない。ID は店のページ名なので残す
  const hpDead   = isDeadHotpepper(hpId);
  const hpUrl    = (hpId && !hpDead) ? `https://www.hotpepper.jp/str${hpId}/` : '';
  const igUrl    = s['Instagram'] || '';
  const tbUrl    = isDeadUrl(s['食べログURL']) ? '' : (s['食べログURL'] || '');
  const tkUrl    = s['TikTok検索'] || '';
  const xUrl     = s['X検索'] || '';
  // 地図リンクはトップと同じ公式の形（api=1・店名＋住所。place_id は紐付けが確認済みの店だけ・MEO-005 の B2）
  const gmUrl    = nbMapUrl(s);
  const placeId  = s.placeId || '';
  // 電話を出せる店: Google の紐付け先の住所・店名が掲載の店と合うと build.js が確かめた店（「電話確認」の欄）だけ。
  // 別の店の番号にかからないようにする（I-36）。行動バー（I-14b）は予約先のある店にも電話を並べる（計画 7.3 節）
  const callOk   = !!placeId && canShowCallButton(s);
  // 本文のリンク欄に電話を出すのは、これまでどおり予約先（ホットペッパー・食べログ）の無い店だけ
  const bodyCallOk = callOk && !hpUrl && !tbUrl;
  const pageUrl  = `${BASE_URL}/stores/${slug}.html`;
  // タイトルのエリアは検索結果で切れないよう簡潔ラベルに正規化（ISSUE-072・データは不変）
  // SEO-095: エリア・ジャンルに加えて予算・Google評価・深夜営業の有無を事実ベースで添える。
  // 店名は長さがまちまちのため、事実は文字数上限で打ち切る（buildTitleFacts）＝店名を削らない。
  const titleFacts = buildTitleFacts(s);
  const title    = titleFacts
    ? `${name}（${titleAreaLabel(area)}・${genre}・${titleFacts}）| NAGOYA BITES`
    : `${name}（${titleAreaLabel(area)}・${genre}）| NAGOYA BITES`;
  const desc     = buildDescription(s);
  // U-72: 属性（"で囲む）と本文に入れる値。店名に " & < > ' があっても属性が途中で切れない
  const nameHtml  = escapeHtml(name);
  const titleHtml = escapeHtml(title);
  const descHtml  = escapeHtml(desc);
  const priceRangeSym = mapPriceToSchemaRange(price);

  // Restaurant JSON-LD。aggregateRating は出さない（SEO-139・docs/decisions/0009）。
  // Google 評価は Google の口コミの集計で、Google のレビュー スニペットの方針が禁じる
  // 「他のサイトの評価を集めて載せる」に当たる。画面の★表示はそのまま残す
  const address = {
    '@type': 'PostalAddress',
    'addressRegion': pref,
    'addressCountry': 'JP'
  };
  if (locality) address.addressLocality = locality;
  else if (area) address.addressLocality = area;
  if (street) address.streetAddress = street;
  if (area && locality && area !== locality) address.addressArea = area;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    'name': name,
    'servesCuisine': genre,
    'address': address,
    'image': photo,
    'url': pageUrl,
    'description': point || `${area}の${genre}。${access}`
  };
  if (priceRangeSym) jsonLd.priceRange = priceRangeSym;
  else if (price) jsonLd.priceRange = price;
  if (hours && require('./scripts/lib/hours_truncation').isCompleteHours(hours)) jsonLd.openingHours = hours; // SEO-165: 切れた値は構造化データに入れない
  if (tel) jsonLd.telephone = tel;
  const geo = buildGeo(s);
  if (geo) jsonLd.geo = geo;
  if (hpUrl && !noNetReserve(hpId)) jsonLd.acceptsReservations = true;
  const sameAs = [];
  if (igUrl) sameAs.push(igUrl);
  if (tbUrl) sameAs.push(tbUrl);
  if (hpUrl) sameAs.push(hpUrl);
  if (sameAs.length) jsonLd.sameAs = sameAs;
  if (TRUST_DISPLAY.showScore && rt && typeof rt.score === 'number') {
    jsonLd.additionalProperty = [{
      '@type': 'PropertyValue',
      'name': `${TRUST_POLICY.name}（独自算定・広告非関与・段階 ${rt.tier}）`,
      'value': rt.score,
      'maxValue': 100,
      'description': `「${TRUST_POLICY.question}」を、Googleの件数・★と件数のバランス・直近の口コミの傾向・評価の分布・第三者メディアの掲載のうち観測できた検証項目（${rt.coverage.observed}/${rt.coverage.total}）だけで採点した参考指標。段階 ${rt.tier}＝${rtTierDef.label}。店の良し悪しの評価ではない。算定方法: https://nagoya-bites.com/features/integrity-method.html`
    }];
  }

  // BreadcrumbList JSON-LD
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    'itemListElement': [
      { name: 'NAGOYA BITES', item: BASE_URL + '/' },
      ...(hubAbsUrl ? [{ name: hubLabel, item: hubAbsUrl }]
        : areaHubAbsUrl ? [{ name: areaHubLabel, item: areaHubAbsUrl }]
        : genre ? [{ name: genre, item: `${BASE_URL}/#genre=${encodeURIComponent(genre)}` }] : []),
      { name, item: pageUrl }
    ].map((c, i) => ({ '@type': 'ListItem', 'position': i + 1, 'name': c.name, 'item': c.item }))
  };

  // この店が載っている特集・記事（SEO-106・I-15）: 実際に載っているものだけ。
  //   特集 = features/*.html の掲載店に実在する（feature_store_match.js の照合結果）
  //   記事 = ジャーナルの本文にこの店の店舗ページへのリンクがある（store_listings.js・新しい順に最大 MAX_JOURNAL_PER_STORE 本）
  // タグ・ジャンル・エリアからの推定は混ぜない（下の「あわせて読みたい特集」に分ける）。1本も無い店は見出しごと出さない。
  const listedF = listedFeatures || [];
  const listedJ = (listedJournals || []).slice(0, storeListings.MAX_JOURNAL_PER_STORE);
  const listedHeading = listedF.length && listedJ.length ? 'この店が載っている特集・記事'
    : listedJ.length ? 'この店が載っている記事' : 'この店が載っている特集';
  const listedItems = [
    ...listedF.map(f => `<li><a href="../features/${escapeHtml(f.slug)}.html">${escapeHtml(relabelForSlug(f.title, f.slug))}</a></li>`),
    ...listedJ.map(j => `<li><a href="../journal/${escapeHtml(j.slug)}.html">${escapeHtml(j.title)}</a>${jaDate(j.date) ? `<span class="listed-kind">ジャーナル ${escapeHtml(jaDate(j.date))}</span>` : ''}</li>`),
  ];
  const listedHtml = listedItems.length ? `
  <div class="related-features listed-features">
    <h2>${listedHeading}</h2>
    <ul>
      ${listedItems.join('\n      ')}
    </ul>
  </div>` : '';

  // あわせて読みたい特集(最大3本): 店のタグ・ジャンル・エリアに近い特集の案内（推定）。この店が載っているとは言わない。
  // 上の「載っている特集」と同じ特集は繰り返さない（残りの規則で埋める）
  const relatedFeatures = buildRelatedFeatures(s, listedF.map(f => `${f.slug}.html`));
  const relatedHtml = relatedFeatures.length ? `
  <div class="related-features">
    <h2>あわせて読みたい特集</h2>
    <ul>
      ${relatedFeatures.map(f => `<li><a href="../features/${f.file}">${f.label}</a></li>`).join('\n      ')}
    </ul>
  </div>` : '';

  // 似た店（I-16・最大6軒）: 同じエリア群・同じジャンルの店を、予算が近い順・最寄り駅が同じ順に並べる。理由は店ごとに付ける
  const relatedStoresHtml = (relatedStores && relatedStores.items && relatedStores.items.length) ? `
  <div class="related-stores">
    <h2>${escapeHtml(relatedStores.label)}</h2>
    <p class="related-note">${escapeHtml(relatedStores.note)}</p>
    <ul>
      ${relatedStores.items.map(r => `<li><a href="${r.slug}.html">${escapeHtml(r.name)}</a>${r.reasons && r.reasons.length ? `<span class="related-reason">${escapeHtml(r.reasons.join('・'))}</span>` : ''}</li>`).join('\n      ')}
    </ul>
  </div>` : '';

  // ── ヒーロー画像の配信最適化（index.html の nbImage() と同思想）──
  // HotPepper 写真は wsrv.nl 経由で WebP + シャープニング配信。源泉は
  // promote_store_photos.js が実測で昇格した原寸マスター（720〜1280px）、原寸が無い店は _480。
  // ※ 原寸マスターは最大 2MB 超の JPEG があるため、必ず CDN でリサイズして配信すること
  //   （直配信すると店舗ページが極端に重くなる）。
  // wsrv の default= で1段下のサイズへ、onerror で 直URL → 汎用SVG へ多段フォールバック。
  // Google Places CDN(=s1600-w1200 高解像度) と self-host SVG はプロキシ不可/不要のため直配信。
  //
  // ⚠️ ヒーローは width:100% の全幅表示（1280px 幅 × DPR2 = 実質 2560px の枠）。
  //    以前はここが固定 w=800 だったため、原寸 1280px の店でも 800px しか配信されず、
  //    実測できている解像度を 480px 分捨てていた（= 全幅で 3.2倍に引き伸ばされてボケる）。
  //    srcset で「実測幅（写真幅）を上限」に複数サイズを出し、端末に選ばせる。
  //    wsrv は we=1（拡大しない）なので原寸超えの要求は無意味 → 上限は必ず実測幅で切る
  //    （CLAUDE.md 制約10: 推測値ではなく probe_hotpepper_master.js の実測値だけを根拠にする）。
  const hpHeroMatch = photo.match(/^https?:\/\/(imgfp\.hotp\.jp\/.+?)(_\d+)?\.jpg$/);
  // 実測幅。無い場合のみ URL サフィックス（_480 等）から読む。どちらも無ければ 480 とみなす。
  const heroMasterW = Number(s['写真幅']) > 0
    ? Number(s['写真幅'])
    : (hpHeroMatch && hpHeroMatch[2] ? parseInt(hpHeroMatch[2].slice(1), 10) : 480);
  const heroWidths = [...new Set([...[480, 800, 1200, 1600].filter((w) => w < heroMasterW), heroMasterW])];
  const hpHeroUrl = (w) => hpHeroMatch
    ? `https://wsrv.nl/?url=${encodeURIComponent(hpHeroMatch[1] + (hpHeroMatch[2] || '') + '.jpg')}&w=${w}&output=webp&q=82&we=1&sharp=2&default=${encodeURIComponent(hpHeroMatch[1] + (hpHeroMatch[2] === '_480' ? '_238' : '_480') + '.jpg')}`
    : photo;
  // src は旧来どおり中間サイズ（srcset 非対応環境の保険）。実際の選択は srcset/sizes が行う。
  const heroSrc = hpHeroMatch ? hpHeroUrl(Math.min(800, heroMasterW)) : photo;
  const heroSrcset = hpHeroMatch && heroWidths.length > 1
    ? heroWidths.map((w) => `${hpHeroUrl(w)} ${w}w`).join(', ')
    : '';
  const heroOnerror = hpHeroMatch
    ? `if(!this.dataset.f){this.dataset.f=1;this.src='${photo}';}else{this.onerror=null;this.src='/assets/store-figures/_fallback.svg';}`
    : `this.onerror=null;this.src='/assets/store-figures/_fallback.svg'`;
  const heroImgTag = `<img class="hero-img" src="${heroSrc}"${heroSrcset ? ` srcset="${heroSrcset}" sizes="100vw"` : ''} alt="${nameHtml}" loading="eager" decoding="async" fetchpriority="high" width="800" height="380" onerror="${heroOnerror}">`;
  // I-11（P-267）: Google マップの写真は撮影者を写真の右下に出す。クレジットのあるページだけ、
  // 写真を .hero-wrap で包み、CSS も足す（それ以外のページは1バイトも変えない）。
  const heroCreditHtml = renderPhotoCredit(s, photo);
  // I-10c（計画 9.1 の 1c・U-60）: 写真の無い店（写真URL が空。配信が終わった写真は I-10b で空にしてある）は、
  // ヒーローの位置に汎用の大きな画像（_fallback.svg）を出さない。どの店でも同じ茶色の板で、店の情報ではないため。
  // ページは店名から始まる。確かめた Instagram の投稿がある店だけ、その埋め込みを写真の代わりに上に出す（下の igLead）。
  // 写真のある店のページは1バイトも変わらない。ヒーローの onerror が使う _fallback.svg（写真が読めなかったときの保険）は残す。
  const noPhoto = !String(s['写真URL'] || '').trim();
  const heroHtml = noPhoto ? '' : (heroCreditHtml ? `<div class="hero-wrap">${heroImgTag}${heroCreditHtml}</div>` : heroImgTag);

  // ── 公式Instagram投稿の埋め込み（写真ソース優先1・embed.js 経由で規約上明示的に許可）──
  // 実写を店舗ページで「しっかり見せる」ための本命セクション。埋め込みスクリプトは
  // セクションが視界に近づいてから遅延ロードし、初期表示性能を守る。
  //
  // 【配置】おすすめポイントの直後（info-grid の前）＝ページの主役の位置に置く。
  //   CLAUDE.md の写真ソース優先順で Instagram 埋め込みは優先1、HotPepper 写真は優先2。
  //   ヒーローに使える HotPepper 写真は 1,442店で原寸 480px しか無く（規約上 AI超解像も
  //   自ホストも不可）、全幅に引き伸ばすと粗い。一方この埋め込みは店が自分で上げた原寸が
  //   出るため、優先順どおり「店の公式写真を主役、HotPepper 写真を添え」に並べ替える。
  //   ローダーは async でDOM構築を止めないため、上に来ても初期描画は阻害しない。
  const igPostUrl = (s['Instagram投稿URL'] || '').trim();
  //   所有者検証（__igVerified）を通った店だけ埋め込む。形式が正しくても「別の店の投稿」
  //   であることがあり、その場合この見出しは誤情報になる（判定は audit_reel_ownership.js）。
  const hasIgEmbed = s.__igVerified === true
    && /^https:\/\/www\.instagram\.com\/[A-Za-z0-9_.]+\/(p|reel)\/[A-Za-z0-9_-]+\/?$/.test(igPostUrl);
  // 2枚目以降（所有者検証済み・gen-store-pages.js の localStores 走査で __igExtraVerified に積んだもの）。
  // 主役（igPostUrl）と合わせて最大 data/ig_post_policy.json の maxPostsPerStore 件まで並べる。
  const igExtraUrls = hasIgEmbed && Array.isArray(s.__igExtraVerified) ? s.__igExtraVerified : [];
  // 通常は選定スクリプトが主役込みで上限を守って選ぶが、Sheets/手動データで主役が
  // 選定結果と食い違う場合（主役が選定キャッシュと別経路で上書きされている等）に上限を超えない
  // ための最終防衛線。data/ig_post_policy.json の maxPostsPerStore が唯一の情報源。
  const igAllUrls = [igPostUrl, ...igExtraUrls].slice(0, IG_MAX_POSTS_PER_STORE);
  // ⚠️ 2026-09-16: 当初 blockquote.instagram-media + 公式 embed.js（Instagramが読み込み完了時に
  //   postMessage でリサイズ通知を送ってくる方式）で埋め込んでいたが、本番で実機確認したところ
  //   店舗ページ側では読み込みが完了しない（iframeがheight:0のまま）ことが判明した。
  //   一方 index.html のモーダル（#mig-container・setupLazyIg()）は全く同じ投稿に対して
  //   公式ウィジェットを使わず、`<iframe src="https://www.instagram.com/p/<code>/embed/">` を
  //   固定高さ(560px)で直接埋め込む方式を使っており、こちらは実機で表示を確認できた
  //   （postMessageによる動的リサイズに依存しないため、その完了待ちが要らない）。
  //   店舗ページ側もモーダルと同一の実績ある方式に合わせた。
  //   2026-09-16 追記: グリッド表示（1画面に複数枚）はオーナー確認の結果、1枚あたりの表示領域が
  //   狭くカードの内容量（写真の実高さ）が投稿ごとに違うため、チラ見えの出方が投稿ごとにバラバラで
  //   統一した見た目にできなかった。1画面1枚のスワイプ式カルーセルに変更（オーナー要望・2026-09-16）。
  //   1枚ずつ広く見せられるため、写真の視認性とチラ見え対策を両立しやすい。
  // I-10c: 写真の無い店は、確かめた投稿を写真の代わりに店名の直下へ出す。ほかの店は今までの位置（おすすめポイントの後）
  const igLead = hasIgEmbed && noPhoto;
  const igEmbedHtml = hasIgEmbed ? `
  <div class="ig-photos${igLead ? ' ig-photos-lead' : ''}">
    <h2>公式Instagramの実際の写真</h2>
    <div class="ig-carousel">
      <div class="ig-carousel-track">
${igAllUrls.map(url => {
    const reelM = url.match(/\/reel\/([A-Za-z0-9_-]+)/);
    const postM = url.match(/\/p\/([A-Za-z0-9_-]+)/);
    const code = reelM ? reelM[1] : (postM ? postM[1] : '');
    const embedSrc = reelM ? `https://www.instagram.com/reel/${code}/embed/` : `https://www.instagram.com/p/${code}/embed/`;
    return `        <div class="ig-embed-box" data-ig-src="${embedSrc}"><a href="${url}" target="_blank" rel="noopener noreferrer">${nameHtml} の公式Instagram投稿を見る</a></div>`;
  }).join('\n')}
      </div>
${igAllUrls.length > 1 ? `      <button type="button" class="ig-carousel-nav ig-carousel-prev" aria-label="前の写真">‹</button>
      <button type="button" class="ig-carousel-nav ig-carousel-next" aria-label="次の写真">›</button>
      <div class="ig-carousel-dots">
${igAllUrls.map((_, i) => `        <span class="ig-carousel-dot${i === 0 ? ' active' : ''}"></span>`).join('\n')}
      </div>` : ''}
    </div>
  </div>` : '';

  const tagPills = tags.map(t => `<span class="tag">${t}</span>`).join('');
  const linksHtml = [
    hpUrl && `<a class="link-btn hp" href="${hpUrl}" target="_blank" rel="noopener noreferrer" onclick="${reserveExitAttr('cta_click', name, hpId, 'www.hotpepper.jp')}">${reserveLabel(hpId, 'ホットペッパーで予約')}</a>`,
    !hpUrl && !hpDead && s['ホットペッパー掲載URL'] && !isDeadUrl(s['ホットペッパー掲載URL']) && `<a class="link-btn hp" href="${escapeHtml(s['ホットペッパー掲載URL'])}" target="_blank" rel="noopener noreferrer">ホットペッパー</a>`,
    gmUrl && `<a class="link-btn gm" href="${escapeHtml(gmUrl)}" target="_blank" rel="noopener noreferrer" onclick="${mapClickAttr(name, slug, gmUrl)}">Googleマップ</a>`,
    igUrl && `<a class="link-btn ig" href="${igUrl}" target="_blank" rel="noopener noreferrer">Instagram</a>`,
    tbUrl && `<a class="link-btn tb" href="${tbUrl}" target="_blank" rel="noopener noreferrer" onclick="${reserveExitAttr('cta_click', name, hpId || placeId, 'tabelog.com')}">食べログ</a>`,
    tkUrl && tkUrl !== '#' && `<a class="link-btn tk" href="${tkUrl}" target="_blank" rel="noopener noreferrer">TikTok</a>`,
    xUrl  && xUrl  !== '#' && `<a class="link-btn xx" href="${xUrl}" target="_blank" rel="noopener noreferrer">X</a>`,
    bodyCallOk && `<button type="button" class="link-btn tel" data-call-loc="store_page" onclick="nbCallStore(event,'${jsAttr(placeId)}','${jsAttr(name)}',this)" aria-label="${escapeHtml(name)}に電話する"><svg viewBox="0 0 24 24" aria-hidden="true" style="width:1em;height:1em;fill:currentColor;flex-shrink:0"><path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1-9.4 0-17-7.6-17-17 0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.5.1.4 0 .8-.2 1L6.6 10.8z"/></svg><span>電話する</span></button>`,
    // 押した結果（番号が無い・閉業・上限など）を出す行。読み上げのため、先に空の行を置いておく
    bodyCallOk && `<p class="nb-call-status" role="status"></p>`,
  ].filter(Boolean).join('\n    ');

  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
${gaSnippet()}
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${titleHtml}</title>
<meta name="description" content="${descHtml}">
<link rel="canonical" href="${pageUrl}">
<meta property="og:title" content="${titleHtml}">
<meta property="og:description" content="${descHtml}">
<meta property="og:type" content="restaurant">
<meta property="og:url" content="${pageUrl}">
${(() => {
  // ISSUE-036: NAGOYA BITES オリジナル og:image（assets/og/{slug}.svg を wsrv.nl 経由で PNG 配信）
  // SVG が存在する店舗は自家製ブランド画像、なければ photo（Hot Pepper 等）にフォールバック
  const ogSvgPath = path.join(__dirname, 'assets', 'og', `${slug}.svg`);
  const hasCustomOg = fs.existsSync(ogSvgPath);
  if (hasCustomOg) {
    const ogPng = `https://wsrv.nl/?url=${encodeURIComponent('https://nagoya-bites.com/assets/og/' + slug + '.svg')}&output=png&w=1200&h=630`;
    return `<meta property="og:image" content="${ogPng}">
<meta property="og:image:alt" content="${nameHtml} | NAGOYA BITES（名古屋グルメガイド）">
<meta name="twitter:image:alt" content="${nameHtml} | NAGOYA BITES（名古屋グルメガイド）">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
`;
  }
  // フォールバック（自家製 SVG 未生成の店舗）
  return `<meta property="og:image" content="${photo}">
<meta property="og:image:alt" content="${nameHtml} の店舗写真">
<meta name="twitter:image:alt" content="${nameHtml} の店舗写真">
${/imgfp\.hotp\.jp\/.+_480\.jpg/.test(photo) ? '<meta property="og:image:width" content="480">\n<meta property="og:image:height" content="320">\n' :
  /imgfp\.hotp\.jp\/.+_238\.jpg/.test(photo) ? '<meta property="og:image:width" content="238">\n<meta property="og:image:height" content="158">\n' :
  /[?&]w=(\d+)&h=(\d+)/.test(photo) ? (m=>`<meta property="og:image:width" content="${m[1]}">\n<meta property="og:image:height" content="${m[2]}">\n`)(photo.match(/[?&]w=(\d+)&h=(\d+)/)) :
  /og-default\.png/.test(photo) ? '<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n' :
  /icon-512\.png/.test(photo) ? '<meta property="og:image:width" content="512">\n<meta property="og:image:height" content="512">\n' :
  ''}`;
})()}<meta property="og:site_name" content="NAGOYA BITES">
<meta property="og:locale" content="ja_JP">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${titleHtml}">
<meta name="twitter:description" content="${descHtml}">
<meta name="twitter:image" content="${(() => {
  const ogSvgPath = path.join(__dirname, 'assets', 'og', `${slug}.svg`);
  if (fs.existsSync(ogSvgPath)) {
    return `https://wsrv.nl/?url=${encodeURIComponent('https://nagoya-bites.com/assets/og/' + slug + '.svg')}&output=png&w=1200&h=630`;
  }
  return photo;
})()}">
<link rel="manifest" href="../manifest.json">
<meta name="theme-color" content="#7a5c10">
<link rel="stylesheet" href="../assets/css/nb.css">
<script type="application/ld+json">${JSON.stringify([jsonLd, breadcrumbLd], null, 2)}</script>
<style>
body{min-height:100vh;}
.hero-img{width:100%;height:260px;object-fit:cover;filter:brightness(.88) saturate(.85);display:block;}
@media(min-width:768px){.hero-img{height:380px;}}${heroCreditHtml ? '\n' + PHOTO_CREDIT_CSS.trimEnd() : ''}
.container{max-width:720px;margin:0 auto;padding:2rem 1.5rem 4rem;}
.breadcrumb{margin-bottom:1.6rem;display:flex;gap:.4rem;align-items:center;flex-wrap:nowrap;}
.breadcrumb a:hover{color:var(--gold);}
.breadcrumb span{color:var(--dim);opacity:.5;}
.genre-badge{display:inline-block;font-family:var(--font-body);font-size:var(--fs-xs);font-weight:500;letter-spacing:0;color:var(--gold);border:1px solid rgba(201,169,110,.4);padding:.3rem .7rem;background:rgba(122,92,16,.06);margin-bottom:.9rem;}
h1{font-family:var(--font-display);font-weight:500;font-size:clamp(1.8rem,5vw,2.8rem);line-height:var(--lh-display);color:var(--ink);margin-bottom:.6rem;}
.score{display:inline-flex;align-items:center;gap:.3rem;font-size:var(--fs-sm);font-weight:600;color:#d4a017;margin-bottom:1.2rem;}
.score svg{width:14px;height:14px;fill:#d4a017;}
.store-glance{margin-bottom:1.2rem;}
.store-glance-row{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem .5rem;}
.store-glance-row .score,.store-glance-row .score-note,.store-glance-row .ccs-badge{margin:0;}
.score-note{word-break:keep-all;overflow-wrap:anywhere;font-size:var(--fs-xs);color:var(--muted);}
.nb-nowrap{white-space:nowrap;}
.store-provenance{max-width:none;margin:.4rem 0 0;font-size:var(--fs-sm);line-height:var(--lh-ui);color:var(--muted);}
.store-facts{margin:.6rem 0 0;font-size:var(--fs-sm);line-height:var(--lh-ui);color:var(--text);}
.store-chips{list-style:none;display:flex;flex-wrap:wrap;gap:.4rem;margin:.6rem 0 0;padding:0;}
.store-chips li{font-size:var(--fs-xs);letter-spacing:0;color:var(--muted);border:1px solid var(--border);padding:.3rem .7rem;border-radius:2px;background:var(--surface);}
.ccs-badge{display:inline-block;font-family:var(--font-mono);font-size:var(--fs-xs);letter-spacing:.06em;color:var(--gold);border:1px solid rgba(122,92,16,.35);padding:.25rem .7rem;border-radius:2px;background:rgba(122,92,16,.07);vertical-align:middle;white-space:nowrap;margin:0;}
.ccs-badge.ccs-badge-pending{color:#767676;border-color:rgba(120,120,120,.35);background:rgba(120,120,120,.06);}
.ccs-badge .ccs-tier{font-weight:700;font-size:var(--fs-xs);margin-left:.25rem;letter-spacing:0;font-family:var(--font-body);}
.cc-tier-SS{color:#1b5e20;}.cc-tier-A{color:#2e7d32;}.cc-tier-B{color:#46752a;}.cc-tier-C{color:#5f6b63;}.cc-tier-D{color:#767676;}.cc-tier-NA{color:#767676;font-style:italic;}
.point-box{background:rgba(122,92,16,.07);border-left:3px solid var(--gold);border-radius:0 4px 4px 0;padding:.9rem 1.1rem;margin-bottom:1.6rem;}
.point-box p{font-size:var(--fs-md);line-height:var(--lh-body);color:var(--text);}
.editor-reason{background:var(--card);border:1px solid var(--border);border-radius:4px;padding:.9rem 1.1rem;margin-bottom:1.6rem;}
.editor-reason h2{font-family:var(--font-body);font-size:var(--fs-xs);font-weight:600;letter-spacing:0;color:var(--dim);margin-bottom:.5rem;}
.editor-reason p{font-size:var(--fs-md);line-height:var(--lh-body);color:var(--text);}
.editor-reason .editor-reason-meta{font-size:var(--fs-xs);line-height:var(--lh-ui);color:var(--muted);margin-top:.6rem;}
.info-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:1rem;margin-bottom:1.6rem;padding:1.2rem;background:var(--bg2);border:1px solid var(--border);}
@media(max-width:480px){.info-grid{grid-template-columns:1fr;}}
.info-cell label{font-family:var(--font-body);font-size:var(--fs-xs);font-weight:500;letter-spacing:0;color:var(--dim);display:block;margin-bottom:.3rem;}
.info-cell span{font-size:var(--fs-md);color:var(--text);line-height:1.6;}
.tags{display:flex;flex-wrap:wrap;gap:.4rem;margin-bottom:1.6rem;}
.tag{font-size:var(--fs-xs);letter-spacing:0;color:var(--muted);border:1px solid var(--border);padding:.3rem .7rem;border-radius:2px;background:var(--surface);}
.links-section{margin-bottom:2rem;}
.links-section h2{font-family:var(--font-body);font-size:var(--fs-xs);font-weight:600;letter-spacing:0;color:var(--dim);margin-bottom:.9rem;}
.ig-photos{margin:0 0 2rem;}
.ig-photos h2{font-family:var(--font-body);font-size:var(--fs-xs);font-weight:600;letter-spacing:0;color:var(--dim);margin-bottom:.9rem;}${igLead ? '\n.ig-photos-lead{margin-bottom:1.6rem;}\n.ig-photos-lead .ig-embed-box{min-height:562px;}' : ''}
.ig-carousel{position:relative;max-width:420px;margin:0 auto;}
.ig-carousel-track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none;}
.ig-carousel-track::-webkit-scrollbar{display:none;}
.ig-embed-box{flex:0 0 100%;width:100%;background:#fff;border:1px solid var(--border);border-radius:12px;overflow:hidden;scroll-snap-align:center;}
.ig-embed-box iframe{width:100%;height:560px;border:0;display:block;}
.ig-embed-box a{display:block;padding:1rem;color:var(--text);font-size:var(--fs-sm);text-decoration:underline;}
.ig-carousel-nav{position:absolute;top:50%;transform:translateY(-50%);width:2.2rem;height:2.2rem;border-radius:50%;background:rgba(255,255,255,.92);border:1px solid var(--border);color:var(--text);font-size:1.3rem;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2;padding:0;}
.ig-carousel-prev{left:.4rem;}
.ig-carousel-next{right:.4rem;}
.ig-carousel-dots{display:flex;justify-content:center;gap:.4rem;margin-top:.7rem;}
.ig-carousel-dot{width:6px;height:6px;border-radius:50%;background:var(--border);transition:background var(--dur-base) var(--ease-out);}
.ig-carousel-dot.active{background:var(--gold);}
.link-btn{display:inline-flex;align-items:center;gap:.4rem;padding:.7rem 1.1rem;font-size:var(--fs-sm);letter-spacing:0;text-decoration:none;border:1px solid var(--border);border-radius:2px;color:var(--text);background:var(--bg2);transition:border-color var(--dur-fast) var(--ease-out),background-color var(--dur-fast) var(--ease-out),box-shadow var(--dur-fast) var(--ease-out),transform var(--dur-fast) var(--ease-out);margin:.25rem .3rem .25rem 0;min-height:var(--tap-min);}
button.link-btn{font:inherit;cursor:pointer;}
.link-btn:hover{border-color:var(--border-h);background:var(--surface);}
.link-btn.hp{background:var(--gold);color:var(--bg);border-color:var(--gold);}
.link-btn.hp:hover{background:var(--gold2);border-color:var(--gold2);}
.trust-breakdown{margin:1.6rem 0;padding:1.2rem 1.1rem;background:var(--bg2);border:1px solid var(--border);border-radius:3px;}
.trust-breakdown h2{font-size:var(--fs-lg);margin:0 0 .5rem;}
.trust-breakdown-intro{font-size:var(--fs-sm);line-height:var(--lh-body);color:var(--muted);margin-bottom:.9rem;}
.trust-breakdown-intro a{color:var(--gold);text-decoration:none;border-bottom:1px solid rgba(122,92,16,.3);}
.trust-axis-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:.5rem;padding:.5rem 0;border-top:1px solid var(--border);font-size:var(--fs-sm);}
.trust-axis-row:first-of-type{border-top:none;}
.trust-axis-name{font-weight:600;min-width:9.5rem;}
.trust-axis-score{font-family:var(--font-mono);font-size:var(--fs-xs);color:var(--gold);white-space:nowrap;}
.trust-axis-reason{color:var(--muted);flex:1 1 14rem;}
.trust-axis-unobserved .trust-axis-score,.trust-axis-unobserved .trust-axis-reason{color:var(--dim);}
.trust-axis-meta .trust-axis-score{color:var(--dim);}
.trust-headline{font-size:var(--fs-md);line-height:var(--lh-body);margin:.2rem 0 .1rem;}
.trust-headline .trust-tier{font-family:var(--font-mono);font-weight:700;font-size:var(--fs-xl);margin-right:.4rem;vertical-align:-.05em;}
.trust-headline .trust-score{font-family:var(--font-mono);font-size:var(--fs-sm);color:var(--muted);margin-right:.2rem;}
.trust-meta-line{font-family:var(--font-body);font-size:var(--fs-xs);letter-spacing:0;color:var(--dim);margin:0 0 .6rem;}
.trust-meta-heading{font-size:var(--fs-xs);font-weight:600;color:var(--dim);margin:.9rem 0 .1rem;}
.trust-details{margin-top:.6rem;border-top:1px solid var(--border);}
.trust-details summary{cursor:pointer;display:flex;align-items:center;gap:.5rem;min-height:var(--tap-min);padding:.4rem 0;font-size:var(--fs-sm);font-weight:600;color:var(--text);list-style:none;}
.trust-details summary::-webkit-details-marker{display:none;}
.trust-details summary::before{content:'＋';color:var(--gold);font-weight:600;}
.trust-details[open] summary::before{content:'－';}
.related-features,.related-stores{margin:2rem 0 1.8rem;padding:1.3rem 1.1rem;background:var(--bg2);border:1px solid var(--border);border-radius:3px;}
.related-features h2,.related-stores h2{font-family:var(--font-body);font-size:var(--fs-xs);font-weight:600;letter-spacing:0;color:var(--dim);margin-bottom:.9rem;}
.related-features ul,.related-stores ul{list-style:none;padding:0;margin:0;}
.related-features li,.related-stores li{margin:.5rem 0;}
.related-features a,.related-stores a{font-size:var(--fs-sm);color:var(--gold);text-decoration:none;border-bottom:1px solid rgba(122,92,16,.25);padding-bottom:2px;border-radius:2px;transition-property:color,background-color,border-color;transition-duration:var(--dur-base);transition-timing-function:var(--ease-out);-webkit-tap-highlight-color:transparent;}
.related-features a:hover,.related-stores a:hover{color:var(--gold2);border-bottom-color:var(--gold2);}
.related-features a:active,.related-stores a:active{color:var(--gold2);background-color:rgba(122,92,16,.16);transition-duration:var(--dur-instant);}
.related-features .listed-kind{font-size:var(--fs-xs);color:var(--dim);margin-left:.6em;}
.related-stores h2{margin-bottom:.35rem;}
.related-stores .related-note{font-size:var(--fs-xs);color:var(--dim);margin:0 0 .9rem;}
.related-stores .related-reason{font-size:var(--fs-xs);color:var(--dim);margin-left:.6em;}
.back-section{border-top:1px solid var(--border);padding-top:1.8rem;text-align:center;}
.back-section a{font-family:var(--font-body);font-size:var(--fs-sm);font-weight:500;letter-spacing:0;color:var(--muted);text-decoration:none;transition:color var(--dur-base) var(--ease-out);min-height:var(--tap-min);display:inline-flex;align-items:center;}
.back-section a:hover{color:var(--gold);}
</style>
</head>
<body>
${siteChrome.renderHeader({ depth: 1, active: 'top' })}

${heroHtml}

<div class="container">
  ${siteChrome.renderBreadcrumb([
    { href: 'index.html', label: 'トップ' },
    hubUrl ? { href: `${siteChrome.prefix(1)}${hubUrl}`, label: hubLabel }
      : areaHub ? { href: `${siteChrome.prefix(1)}${areaHub.url}`, label: areaHubLabel }
      : genre ? { href: `../#genre=${encodeURIComponent(genre)}`, label: genre } : null,
    { label: name },
  ].filter(Boolean), { depth: 1 })}

  <div class="genre-badge">${genre}</div>
  <h1>${nameHtml}</h1>
  ${closureNoteHtml(s)}
  <div class="store-glance">${glanceRowHtml}${glanceProvHtml}${glanceFactsHtml}${glanceChipsHtml}
  </div>
${igLead ? igEmbedHtml + '\n' : ''}
  ${point ? `<div class="point-box"><p>${point}</p></div>` : ''}
  ${buildEditorReason(s)}
${igLead ? '' : igEmbedHtml}
  <div class="info-grid">
    ${area ? `<div class="info-cell"><label>エリア</label><span>${pref}${locality ? ' ' + locality : ''} ${escapeHtml(areaShown)}</span></div>` : ''}
    ${street ? `<div class="info-cell"><label>住所</label><span>${street}</span></div>` : ''}
    ${price ? `<div class="info-cell"><label>価格帯</label><span>${price}</span></div>` : ''}
    ${hours ? `<div class="info-cell"><label>営業時間</label><span>${hours}</span></div>` : ''}${factCells(facts.schedule)}
    ${tel ? `<div class="info-cell"><label>電話</label><span><a href="tel:${tel.replace(/[^0-9+]/g,'')}" style="color:var(--gold);text-decoration:none;">${tel}</a></span></div>` : ''}${factCells(facts.facilities)}
    ${access ? `<div class="info-cell"><label>アクセス・特徴</label><span>${access}</span></div>` : ''}
  </div>

${buildPrecheck(s)}
  ${tagPills ? `<div class="tags">${tagPills}</div>` : ''}
${trustBreakdownHtml}
  <div class="links-section">
    <h2>${hpUrl && noNetReserve(hpId) ? '情報を確認' : '予約・情報を確認'}</h2>
    ${linksHtml}
  </div>

  ${listedHtml}
  ${relatedHtml}
  ${relatedStoresHtml}

  <div class="back-section">
    <a href="${backHref}">← ${escapeHtml(backText)}</a>
  </div>
</div>

${siteChrome.renderFooter({ depth: 1 })}
${buildActionBar({ name, slug, hpId, hpUrl, tbUrl, placeId, callOk, gmUrl })}
${siteChrome.chromeScript()}
${hasIgEmbed ? `<script>
(function(){
  var wrap=document.querySelector('.ig-photos');
  if(!wrap)return;
  var loaded=false;
  function load(){
    if(loaded)return;loaded=true;
    var boxes=wrap.querySelectorAll('.ig-embed-box[data-ig-src]');
    for(var i=0;i<boxes.length;i++){
      (function(box){
        if(box.querySelector('iframe'))return;
        var src=box.getAttribute('data-ig-src');
        box.innerHTML='<iframe src="'+src+'" width="100%" height="560" frameborder="0" scrolling="no" allowtransparency="true" allowfullscreen="true" style="border-radius:12px;display:block;"></iframe>';
      })(boxes[i]);
    }
  }
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){load();io.disconnect();}});},{rootMargin:'600px'});
    io.observe(wrap);
  }else{load();}

  // スワイプ式カルーセル（1画面1枚・矢印/ドット操作対応・オーナー要望 2026-09-16）
  var carousel=wrap.querySelector('.ig-carousel');
  if(!carousel)return;
  var track=carousel.querySelector('.ig-carousel-track');
  var slides=track?track.children:[];
  var prevBtn=carousel.querySelector('.ig-carousel-prev');
  var nextBtn=carousel.querySelector('.ig-carousel-next');
  var dots=carousel.querySelectorAll('.ig-carousel-dot');
  if(!track||slides.length<2)return;
  // 動きを減らす設定なら即時にスクロールする（動きの計画 F2・判断の記録 0049）
  function nbScrollBehavior(){try{return window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';}catch(e){return 'smooth';}}
  function goTo(i){
    i=Math.max(0,Math.min(slides.length-1,i));
    track.scrollTo({left:slides[i].offsetLeft,behavior:nbScrollBehavior()});
  }
  function currentIndex(){
    var best=0,bestDist=Infinity;
    for(var i=0;i<slides.length;i++){
      var d=Math.abs(slides[i].offsetLeft-track.scrollLeft);
      if(d<bestDist){bestDist=d;best=i;}
    }
    return best;
  }
  function updateDots(){
    var idx=currentIndex();
    for(var i=0;i<dots.length;i++)dots[i].classList.toggle('active',i===idx);
  }
  if(prevBtn)prevBtn.addEventListener('click',function(){goTo(currentIndex()-1);});
  if(nextBtn)nextBtn.addEventListener('click',function(){goTo(currentIndex()+1);});
  for(var d=0;d<dots.length;d++){
    (function(idx){dots[idx].addEventListener('click',function(){goTo(idx);});})(d);
  }
  var scrollTimer=null;
  track.addEventListener('scroll',function(){
    if(scrollTimer)clearTimeout(scrollTimer);
    scrollTimer=setTimeout(updateDots,80);
  });
})();
</script>
` : ''}${callOk ? `<script>var NB_CALL_MAPS_KEY='AIzaSyBKD3MCHPdIPxHt-hZlh8EIv_8zMYDbgos';</script>
${CALL_SCRIPT}
` : ''}${RESERVE_ASK_SCRIPT}
${storeLinkTracking.TAG}
</body>
</html>`;
  // ホットペッパーのクレジット・画像提供（フッターのみ。判定はページ全体で行う）
  return siteChrome.applyCredit(html, `stores/${slug}.html`);
}

// ================================================================
// sitemap.xml 生成
// ================================================================
// SEO-121: lastmod は実際に内容が変わった日（scripts/lib/sitemap_lastmod.js の方針）。
//   店舗ページ … storeLastmod（生成した HTML が前回のファイルと違えば当日・同じなら前回の lastmod）
//   特集・記事 … JSON-LD の dateModified → datePublished（記事はファイル名の日付も可）
//   一覧ページ … 配下のページの lastmod の最大値。about.html など日付の取れないページは書かない
function buildSitemap(slugs, storeLastmod = new Map()) {
  // 未来の日付を丸めるときの「今日」は JST。特集・記事の日付は JST で書くため、UTC だと日本時間 0〜9 時に
  // その日に更新した特集の lastmod を前日に丸めてしまう（CI の 03:00 JST 実行も同じ）
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const L = sitemapLastmod;
  const storeDates = slugs.map(slug => L.clampToday(storeLastmod.get(slug), today) || today);

  // store pages
  const storeUrls = slugs.map((slug, i) =>
    `  <url>\n    <loc>${BASE_URL}/stores/${slug}.html</loc>${L.lastmodLine(storeDates[i])}\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>`
  ).join('\n');
  const readDate = (dir, f, fallback) => {
    try { return L.clampToday(L.articleLastmod(fs.readFileSync(path.join(dir, f), 'utf8'), fallback), today); } catch (_) { return null; }
  };

  // features/ articles (exclude index.html)
  const featuresDir = path.join(__dirname, 'features');
  const featureFiles = fs.existsSync(featuresDir)
    ? require('./scripts/lib/feature_merges').filterLiveFeatureFiles(
        featuresDir,
        fs.readdirSync(featuresDir).filter(f => /^[^_].*\.html$/.test(f) && f !== 'index.html').sort()) // 統合して転送ページにした特集はサイトマップに載せない（S5-3・0077）
    : [];
  const featureDates = featureFiles.map(f => readDate(featuresDir, f, null));
  const featureUrls = featureFiles
    .map((f, i) => `  <url>\n    <loc>${BASE_URL}/features/${f}</loc>${L.lastmodLine(featureDates[i])}\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>`)
    .join('\n');

  // journal/ articles (exclude index.html, _template.html, and feed files)
  const journalDir = path.join(__dirname, 'journal');
  const journalFiles = fs.existsSync(journalDir)
    ? require('./scripts/lib/journal_category').filterPublicArticleFiles(
        journalDir,
        fs.readdirSync(journalDir).filter(f => /^\d{4}-\d{2}-\d{2}.*\.html$/.test(f)).sort().reverse()) // 取り下げた記事（noindex）はサイトマップに載せない（S4-4・ADR 0069）
    : [];
  const journalDates = journalFiles.map(f => readDate(journalDir, f, f.slice(0, 10)));
  const journalUrls = journalFiles
    .map((f, i) => `  <url>\n    <loc>${BASE_URL}/journal/${f}</loc>${L.lastmodLine(journalDates[i])}\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`)
    .join('\n');
  const featuresIndexDate = L.maxDate(featureDates);
  const journalIndexDate = L.maxDate(journalDates);
  const storesIndexDate = L.maxDate(storeDates);
  const homeDate = L.maxDate([featuresIndexDate, journalIndexDate, storesIndexDate]);
  const aboutDate = readDate(__dirname, 'about.html', null);

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${BASE_URL}/</loc>${L.lastmodLine(homeDate)}
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${BASE_URL}/about.html</loc>${L.lastmodLine(aboutDate)}
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
  <url>
    <loc>${BASE_URL}/features/</loc>${L.lastmodLine(featuresIndexDate)}
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
${featureUrls}
  <url>
    <loc>${BASE_URL}/journal/</loc>${L.lastmodLine(journalIndexDate)}
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
${journalUrls}
  <url>
    <loc>${BASE_URL}/stores/</loc>${L.lastmodLine(storesIndexDate)}
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
${storeUrls}
</urlset>`;
}

// ================================================================
// メイン
// ================================================================
/**
 * LOCAL_STORE（data/stores.json の1店）にスプレッドシートの行（CSV）を重ねて、店舗ページの元データにする。
 * LOCAL_STORE の値があれば優先し、無いものだけ CSV から借用する（リッチフィールドは CSV を優先）。
 *
 * P-270（I-10b）: 配信が終わった写真（data/dead_photo_urls.json の台帳）は CSV から引き継がない。
 * data/stores.json では台帳で 写真URL が空になっているのに、スプレッドシートの行には古い URL が残っており、
 * LOCAL_STORE が 写真URL を持たないので { ...csvMatch, ...ls } でそのまま戻ってきていた
 * （2026-10-12 の実測: 写真の無い147店のうち143店）。ヒーロー・JSON-LD の image・OG 画像が
 * 配信終了のURLを指す。引き継がなければ、トップのカードと同じ「写真なし」の表示になる。
 */
function mergeStoreWithCsv(ls, csvMatch) {
  const merged = { ...csvMatch, ...ls };
  // ただしリッチフィールドは CSV を優先（LOCAL_STORE には無いことが多い）
  ['住所','緯度','経度','電話','口コミ数','英語名','市区町村','タグ','おすすめポイント'].forEach(k => {
    if (csvMatch[k] && !ls[k]) merged[k] = csvMatch[k];
  });
  merged['公開フラグ'] = '公開';
  if (merged['写真URL'] && isDeadPhotoUrl(merged['写真URL'])) delete merged['写真URL'];
  return merged;
}

async function main() {
  // ─── CLI args ───
  // --limit=N: 最初のN件だけページを生成（テスト用、sitemap.xmlは更新しない）
  // --dry-run: ファイル書き込みをせず件数だけ表示
  // --check-orphans: 生成終了後、シートに無い既存HTMLを一覧表示（削除はしない）
  // --redirect-orphans: 別スラグで現役の店ページがある孤児（重複統合の吸収側・スラグ変更）だけを
  //   誘導ページへ置換（非破壊・冪等・CI向け）。ISSUE-102
  // --delete-orphans: 上記の誘導化に加え、現役店と無関係な孤児を実際に削除（破壊的、明示指定が必要）。
  //   manual_stores.json に同名がある孤児は写真再検証待ちの可能性があるため残す
  const args = process.argv.slice(2);
  const limitArg = args.find(a => a.startsWith('--limit='));
  const LIMIT = limitArg ? parseInt(limitArg.split('=')[1], 10) : null;
  const DRY_RUN = args.includes('--dry-run');
  const TEST_MODE = LIMIT !== null;
  const CHECK_ORPHANS = args.includes('--check-orphans');
  const DELETE_ORPHANS = args.includes('--delete-orphans');
  const REDIRECT_ORPHANS = args.includes('--redirect-orphans');

  // ─── データソース戦略 ───
  // SOURCE OF TRUTH = index.html の LOCAL_STORES（build.js が生成、ライブサイトの表示と完全一致）
  // CSV はリッチデータ（住所/緯度経度/電話/口コミ数）の補完用
  // → LOCAL_STORES に無い CSV 店舗はライブサイトに無いので除外（名古屋市外などの誤掲載防止）
  console.log('Google Sheets からCSVデータ取得中（リッチデータ補完用）...');
  const csv = await fetchUrl(CSV_URL);
  const csvStores = parseCSV(csv);
  console.log(`CSV取得: ${csvStores.length}件`);

  // CSV を ホットペッパーID / 店名 で索引化
  const csvByHpId = new Map();
  const csvByName = new Map();
  for (const c of csvStores) {
    const flag = (c['公開フラグ'] || '').trim();
    if (flag === '非公開' || flag === '0' || flag === 'false') continue;
    if (c['ホットペッパーID']) csvByHpId.set(c['ホットペッパーID'], c);
    const nm = (c['店名'] || '').trim();
    if (nm) csvByName.set(nm, c);
  }

  // ISSUE-015-P2 第二段: data/stores.json を canonical として読込、無ければ index.html フォールバック
  const { loadStores } = require('./scripts/lib/load_stores');
  const localStores = loadStores();
  console.log(`LOCAL_STORES: ${localStores.length}件`);

  // ── Instagram 埋め込みの所有者検証（ISSUE-089）────────────────────────
  // 埋め込みは「公式Instagramの実際の写真」という見出しでページの主役位置に出るため、
  // 別の店の投稿が混ざると誤情報になる。index.html のカード/モーダルと同じ判定器を通し、
  // 検証を通った店だけ埋め込む（形式チェックだけでは所有者を確かめられない）。
  {
    const { audit, acctHandle, normH, sameBrand } = require('./scripts/audit_reel_ownership.js');
    const { results, byPost } = audit(localStores);
    const verified = new Set(
      results.filter(r => r.verdict.startsWith('PASS')).map(r => r.hpId || r.store)
    );
    const POST_RE = /^https:\/\/www\.instagram\.com\/([A-Za-z0-9._]+)\/(reel|p)\/([A-Za-z0-9_-]+)/;
    let igVerified = 0, igExtraVerified = 0;
    for (const ls of localStores) {
      const key = ls['ホットペッパーID'] || ls['店名'];
      ls.__igVerified = verified.has(key);
      if (ls.__igVerified) igVerified++;

      // ── 2枚目以降の所有者検証（店舗ページの複数投稿表示）──────────────────
      // 追加投稿は select_ig_posts.js / fetch_ig_posts_resolved.js が「店の登録アカウント」
      // からしか採らない設計。ここではその前提を投稿ごとに確かめ直す＝
      // 投稿アカウントが登録アカウントと一致 or 同一ブランド接頭辞、かつそのアカウントが
      // 別ブランドの複数店で共有されていないこと。
      // 主役の verdict 文字列（PASS_OWN/PASS_EVIDENCE等）では判定しない。evidenceFor() は
      // 「主役と登録アカウントが一致していても」証跡があれば PASS_EVIDENCE を先に返す実装のため、
      // verdict ラベルだけでは「登録アカウント本人か」を正しく判別できない（アカウント一致は
      // ここで改めて実アカウント名同士を比較する）。
      const extraUrls = Array.isArray(ls['Instagram投稿URL一覧']) ? ls['Instagram投稿URL一覧'] : [];
      ls.__igExtraVerified = [];
      const acctNorm = normH(acctHandle(ls['Instagram']));
      if (ls.__igVerified && extraUrls.length && acctNorm) {
        for (const url of extraUrls) {
          const m = String(url).match(POST_RE);
          if (!m) continue;
          const handle = normH(m[1]);
          if (!(handle === acctNorm || handle.startsWith(acctNorm) || acctNorm.startsWith(handle))) continue;
          const sharers = byPost.get(handle) || [];
          if (sharers.length > 1 && !sameBrand(sharers)) continue;
          ls.__igExtraVerified.push(url);
        }
        if (ls.__igExtraVerified.length) igExtraVerified++;
      }
    }
    console.log(`Instagram埋め込み 所有者検証通過: ${igVerified}件（うち追加投稿あり: ${igExtraVerified}件）`);
  }

  // 各 LOCAL_STORE を CSV で補完してマージ
  let visible = [];
  let csvEnrichedCount = 0;
  for (const ls of localStores) {
    if (!ls['店名']) continue;
    const hpId = ls['ホットペッパーID'];
    const name = (ls['店名'] || '').trim();
    let csvMatch = (hpId && csvByHpId.get(hpId)) || csvByName.get(name) || null;
    if (csvMatch) {
      // CSV のリッチデータ（住所/緯度経度/電話/口コミ数/英語名/市区町村）を LOCAL_STORE に補完
      // LOCAL_STORE の値があれば優先、無いものだけ CSV から借用（mergeStoreWithCsv）
      visible.push(mergeStoreWithCsv(ls, csvMatch));
      csvEnrichedCount++;
    } else {
      // CSV に無い → LOCAL_STORE のデータのみで生成
      ls['公開フラグ'] = '公開';
      if (ls['写真URL'] && isDeadPhotoUrl(ls['写真URL'])) delete ls['写真URL']; // build.js が通した後なので通常は空振り
      visible.push(ls);
    }
  }
  console.log(`公開対象: ${visible.length}件（CSV補完: ${csvEnrichedCount}件 / HP-only: ${visible.length - csvEnrichedCount}件）`);
  if (TEST_MODE) {
    visible = visible.slice(0, LIMIT);
    console.log(`★ テストモード: 先頭${LIMIT}件のみ処理（sitemap.xmlは更新しません）`);
  }
  if (DRY_RUN) {
    console.log('★ DRY-RUN: 実際のファイル書き込みは行いません');
  }

  // stores/ ディレクトリ作成
  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

  const slugs = [];
  const slugsSeen = new Set();
  let generated = 0;
  let skipped = 0;

  // 第一段: 全店舗のスラグを先に確定する（related-stores のリンク先に要る・重複スラグの解決も先に済ませる）
  const slugged = [];
  for (const s of visible) {
    if (!s['店名']) { skipped++; continue; }
    const baseSlug = toSlug(s);
    let slug = baseSlug;
    let counter = 2;
    while (slugsSeen.has(slug)) {
      slug = `${baseSlug}-${counter++}`;
    }
    slugsSeen.add(slug);
    slugged.push({ store: s, slug });
  }

  // SEO-106: 掲載特集の逆引き（features/*.html の実在掲載のみ・index.html カードと同じ照合）
  const featureStoreMap = require('./scripts/lib/feature_store_match').buildFeatureStoreMap(slugged.map(x => x.store));
  // I-15: 店 → 載っているジャーナル記事（記事の本文に店舗ページへのリンクがあるか・store_listings.js）。
  // リンク先が誘導ページ（古い ID）なら今の店舗ページに結ぶ
  const journalStoreMap = storeListings.buildJournalStoreMap({
    root: __dirname,
    resolveSlug: storeListings.makeSlugResolver({ root: __dirname, liveSlugs: new Set(slugged.map(x => x.slug)) }),
  });

  // SEO-121: 前回の sitemap の lastmod を引き継ぐ。生成した HTML が前回のファイルと同じ店は前回の日付のまま、
  // 違う店（＝内容が変わった店）だけ当日にする。同じ内容のファイルは書き直さない
  const runDate = new Date().toISOString().slice(0, 10);
  let prevLastmod = new Map();
  try { prevLastmod = sitemapLastmod.readSitemapLastmods(fs.readFileSync(SITEMAP_OUT, 'utf8')); } catch (_) { /* 初回は全件当日 */ }
  const storeLastmod = new Map();
  let unchangedPages = 0;
  for (const { store: s, slug } of slugged) {
    slugs.push(slug);
    const relatedStores = buildRelatedStores(s, slugged, slug);
    const html = renderStorePage(s, slug, relatedStores, featureStoreMap.get(s) || [], journalStoreMap.get(slug) || []);
    const outFile = path.join(OUT_DIR, `${slug}.html`);
    let prevHtml = null;
    try { prevHtml = fs.readFileSync(outFile, 'utf8'); } catch (_) { /* 新しい店 */ }
    const changed = prevHtml !== html;
    // lastmod は「読者に見える中身が変わった」ときだけ当日にする（日付・計測用の行・一律のクレジットだけの差は除く・P3-21）
    const meaningful = prevHtml === null || sitemapLastmod.lastmodFingerprint(prevHtml) !== sitemapLastmod.lastmodFingerprint(html);
    storeLastmod.set(slug, meaningful ? runDate : (prevLastmod.get(`${BASE_URL}/stores/${slug}.html`) || runDate));
    if (changed && !DRY_RUN) fs.writeFileSync(outFile, html, 'utf8');
    if (!changed) unchangedPages++;
    generated++;
    if (generated % 100 === 0) process.stdout.write(`\r  ${generated}件生成済み...`);
  }

  console.log(`\n\n店舗ページ生成完了: ${generated}件 (スキップ: ${skipped}件・内容が変わらず書き換えなし: ${unchangedPages}件)`);

  // sitemap.xml 更新（テストモード/DRY-RUN ではスキップ）
  if (!TEST_MODE && !DRY_RUN) {
    const sitemapXml = buildSitemap(slugs, storeLastmod);
    fs.writeFileSync(SITEMAP_OUT, sitemapXml, 'utf8');
    const sitemapUrlCount = (sitemapXml.match(/<url>/g) || []).length;
    console.log(`sitemap.xml 更新完了: ${sitemapUrlCount}件のURL（stores:${slugs.length} + features/journal/main含む）`);
  }

  // ─── ゴーストページ（孤児）検出・削除 ───
  // stores/index.html は店舗一覧ランディングページなので保護
  // _template.html も保護
  const PROTECTED_SLUGS = new Set(['index', '_template']);
  if (CHECK_ORPHANS || DELETE_ORPHANS || REDIRECT_ORPHANS) {
    const SO = require('./scripts/lib/store_orphans');
    const expected = new Set(slugs);
    const onDisk = fs.readdirSync(OUT_DIR).filter(f => /\.html$/.test(f)).map(f => f.replace(/\.html$/, ''));
    const readHtml = s => fs.readFileSync(path.join(OUT_DIR, `${s}.html`), 'utf8');
    // 誘導ページ（ISSUE-102）: 誘導先が現役ならそのまま維持（孤児に数えない）。誘導先が消えたら孤児へ戻す
    const redirectStubs = [];
    const orphans = [];
    for (const s of onDisk) {
      if (expected.has(s) || PROTECTED_SLUGS.has(s)) continue;
      const tgt = SO.stubTarget(readHtml(s));
      if (tgt && expected.has(tgt)) redirectStubs.push(s); else orphans.push(s);
    }
    const activeNameBySlug = new Map(slugged.map(x => [x.slug, (x.store['店名'] || '').trim()]));
    let mergedKeptBySlug = {};
    try {
      const mp = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'store_merge_pairs.json'), 'utf8'));
      for (const p of mp.merged || []) for (const a of p.absorbed || []) if (a.slug && p.kept && p.kept.slug) mergedKeptBySlug[a.slug] = p.kept.slug;
    } catch (e) { /* 統合記録が無ければ店名一致のみで判定 */ }
    // 読めないときは例外で止める（hold 判定なしで削除側に倒さない＝現役店を消さない）
    const manualNames = (JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'manual_stores.json'), 'utf8')).stores || []).map(m => m['店名']);
    const plan = SO.classifyOrphans({
      orphans, activeNameBySlug, mergedKeptBySlug, manualNames,
      readName: s => SO.readH1(readHtml(s)),
      linkedSlugs: SO.collectLinkedSlugs(__dirname),
    });
    const redirectSlugs = Object.keys(plan.redirect);
    const canWrite = !DRY_RUN && !TEST_MODE;
    let remaining = orphans.slice();  // 処理後も孤児として残るもの（監査の除外リストに載せる）
    if (orphans.length === 0) {
      console.log(`\n孤児ページ: 0件 ✓（誘導ページ維持: ${redirectStubs.length}件）`);
    } else {
      console.log(`\n孤児ページ: ${orphans.length}件（誘導 ${redirectSlugs.length} / 保留 ${plan.hold.length} / 削除対象 ${plan.delete.length}）・誘導ページ維持: ${redirectStubs.length}件`);
      orphans.slice(0, 10).forEach(s => console.log(`  - stores/${s}.html`));
      if (orphans.length > 10) console.log(`  ...ほか ${orphans.length - 10} 件`);
      if ((DELETE_ORPHANS || REDIRECT_ORPHANS) && canWrite) {
        // 誘導（非破壊・冪等）: 別スラグで現役の店ページがある孤児は、削除せず誘導ページへ置換する
        for (const s of redirectSlugs) {
          fs.writeFileSync(path.join(OUT_DIR, `${s}.html`), SO.renderRedirectStub(plan.redirect[s].to, plan.redirect[s].name), 'utf8');
          redirectStubs.push(s);
        }
        remaining = remaining.filter(s => !plan.redirect[s]);
        console.log(`★ ${redirectSlugs.length}件を現役店ページへの誘導ページに置換しました`);
        if (DELETE_ORPHANS) {
          let deleted = 0;
          for (const s of plan.delete) { fs.unlinkSync(path.join(OUT_DIR, `${s}.html`)); deleted++; }
          const delSet = new Set(plan.delete);
          remaining = remaining.filter(s => !delSet.has(s));
          console.log(`★ ${deleted}件の孤児ページを削除しました（保留 ${plan.hold.length}件は manual_stores 同名のため残置）`);
        }
        // 項目14（非破壊・冪等）: 残った孤児（閉店・掲載終了・実在検証待ち・不明）は削除せず、検索に出さない印だけ <head> に足す。
        // 戻すには印の行を消す（SO.removeOrphanNoindex・scripts/noindex_orphan_stores.js --revert）。現役に戻った店は上の通常生成で上書きされる。
        let noindexed = 0;
        for (const s of remaining) {
          const f = path.join(OUT_DIR, `${s}.html`);
          const before = fs.readFileSync(f, 'utf8');
          const after = SO.addOrphanNoindex(before);
          if (after !== before) { fs.writeFileSync(f, after, 'utf8'); noindexed++; }
        }
        console.log(`★ 残った孤児 ${remaining.length}件のうち ${noindexed}件に noindex を足しました（既に印のある物は触りません）`);
      } else if (DELETE_ORPHANS || REDIRECT_ORPHANS) {
        console.log(`(--limit / --dry-run 中は書き換え・削除をスキップしました)`);
      } else {
        console.log(`誘導化は --redirect-orphans（非破壊）、削除は --delete-orphans（破壊的）を付けて再実行`);
      }
    }
    // DSN-001: 孤児スラグ一覧を永続化する。audit_design_system.js 等の監査スクリプトが
    // これを読み、削除できない（ISSUE-102・オーナー承認待ち）孤児ページを監査対象から
    // 恒久的に除外できるようにする（TEST_MODE は --limit で店舗リストが打ち切られ全店が
    // 「孤児」に見えてしまうため書き出さない＝既存マニフェストを壊さない）。
    if (!TEST_MODE) {
      fs.writeFileSync(ORPHANS_OUT, JSON.stringify({
        generatedAt: new Date().toISOString(),
        activeSlugCount: expected.size,
        orphanCount: remaining.length,
        orphanSlugs: remaining,
        redirectStubSlugs: redirectStubs.slice().sort(),
      }, null, 2) + '\n', 'utf8');
    }
  }

  console.log(`\n次のステップ:`);
  console.log(`  git add stores/ sitemap.xml && git commit -m "店舗別SEOページを生成 (${generated}件)" && git push`);
}

if (require.main === module) {
  main().catch(err => { console.error('エラー:', err); process.exit(1); });
}

module.exports = { renderStorePage, buildActionBar, buildGeo, mergeStoreWithCsv, buildEditorReason, buildTrustBreakdown, buildStoreGlance, toSlug, buildRelatedStores, buildRelatedFeatures, buildSitemap, accessSummary, buildDescription };
