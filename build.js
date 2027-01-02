'use strict';
/**
 * build.js
 * Google SheetsのCSVを取得してindex.htmlにデータを静的埋め込みし、
 * SEOクロール用の店舗リストHTMLも生成する
 *
 * 2026-04-15 追加: Hot Pepper Gourmet API から名古屋の店舗を自動取得
 *   - Google Sheetsを優先し、ホットペッパーIDで重複排除
 *   - 重複していない新規店舗のみを追加
 *   - HOTPEPPER_API_KEY 環境変数が未設定の場合はスキップ
 */
const https = require('https');
const fs   = require('fs');
const path = require('path');
const { hasVerifiableSource } = require('./scripts/lib/trending_source_gate');
const { isDeadPhotoUrl, replacementFor } = require('./scripts/lib/dead_photo_urls');

const CSV_URL = 'https://docs.google.com/spreadsheets/d/1VUk4bRTPoIc7pHywzIJTwZr9WyUX7ioxlZzbxQHsjCQ/export?format=csv&gid=415662614';
const HTML    = path.join(__dirname, 'index.html');
const HP_API_KEY = process.env.HOTPEPPER_API_KEY || '';
const HP_BASE = 'https://webservice.recruit.co.jp/hotpepper';

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    https.get(url, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchUrl(res.headers.location).then(resolve).catch(reject);
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', c => data += c);
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

async function fetchJson(url) {
  const text = await fetchUrl(url);
  return JSON.parse(text);
}

function parseCSV(text) {
  const lines = text.trim().split('\n');
  const headers = [];
  let cur = '', inQ = false;
  for (const ch of lines[0]) {
    if (ch === '"') { inQ = !inQ; }
    else if (ch === ',' && !inQ) { headers.push(cur.trim().replace(/^"|"$/g,'')); cur = ''; }
    else { cur += ch; }
  }
  headers.push(cur.trim().replace(/^"|"$/g,''));

  const stores = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = []; cur = ''; inQ = false;
    for (const ch of lines[i]) {
      if (ch === '"') { inQ = !inQ; }
      else if (ch === ',' && !inQ) { cols.push(cur.trim().replace(/^"|"$/g,'')); cur = ''; }
      else { cur += ch; }
    }
    cols.push(cur.trim().replace(/^"|"$/g,''));
    if (!cols[0]) continue;
    const store = {};
    headers.forEach((h, j) => { store[h] = (cols[j] || '').trim(); });
    stores.push(store);
  }
  return stores;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}

// ────────────────────────────────────────────────────
// ロケーション品質フィルタ（全データ共通）
// ────────────────────────────────────────────────────
// 方針：
//   - 短い単語の部分一致に頼らず、「駅」「線」などの接尾辞を含む具体的な鉄道・駅名で判定
//   - ポジティブ（名古屋確定）とネガティブ（他都市確定）を独立して評価
//   - ネガティブ優先（他都市の明確なシグナルがあれば即除外）

// アクセス欄で照合する非名古屋キーワード（駅名＋裸の地名を網羅）
// 店名に「博多焼肉」等あっても、アクセス欄に「船橋」等あれば除外する
const ACCESS_HARD_NEGATIVE = [
  // ── 関東（駅名＋裸の地名） ──
  '上野','新宿','渋谷','池袋','品川','秋葉原','浅草','銀座','六本木',
  '恵比寿','原宿','表参道','有楽町','赤坂','代官山','中目黒','自由が丘',
  '二子玉川','豊洲','月島','門前仲町','錦糸町','蒲田','五反田','目黒',
  '大崎','御徒町','新橋','虎ノ門','水道橋','御茶ノ水','後楽園','押上',
  '北千住','武蔵小杉','浅草橋','飯田橋','四谷','神楽坂',
  '立川','吉祥寺','町田','府中','調布','久米川','東村山','国分寺','八王子','三鷹','武蔵境',
  '船橋','千葉','松戸','柏','市川','浦安','佐倉','成田','幕張','舞浜','本八幡','西船橋',
  '大宮','浦和','川口','所沢','和光','春日部','川越','草加','越谷','蕨','戸田','朝霞',
  '横浜','川崎','桜木町','みなとみらい','関内','戸塚','大船','藤沢','新横浜','小田原','鎌倉',
  // ── 東京の鉄道 ──
  'JR山手線','JR中央線(東京)','東京都','東京メトロ',
  '都営地下鉄','都営新宿線','都営浅草線','都営三田線','都営大江戸線',
  '東西線','千代田線','日比谷線','半蔵門線','銀座線','丸ノ内線','南北線','有楽町線','副都心線',
  '西武','京王線','小田急線','京成','京急','東急','相鉄','つくばエクスプレス',
  '東武','千葉都市ﾓﾉﾚｰﾙ','千葉都市モノレール',
  'JR京浜東北','京浜東北線','JR武蔵野線','JR総武線','JR常磐線',
  // ── 関西 ──
  '梅田','難波','心斎橋','天王寺','京橋','江坂','堺','天満','福島','天六',
  '天神橋筋','堺筋線','谷町線','御堂筋線','四つ橋線','寝屋川',
  '大阪','阪急','阪神','大阪メトロ','南海','近鉄奈良線',
  '四条','烏丸','祇園','河原町','嵐山','京都市','京阪','叡山',
  '三宮','元町','神戸','姫路','尼崎','西宮','宝塚','川西','芦屋',
  // ── 九州・沖縄 ──
  '博多','天神','中洲','小倉','西鉄','福岡',
  '長崎','熊本','鹿児島','大分','佐賀','宮崎','辛島町',
  '那覇','沖縄','美栄橋','おもろまち','モノレール','ﾓﾉﾚｰﾙ',
  'ゆいレール','ゆいﾚｰﾙ','安里','ゆらてぃく','栄町市場',
  // ── 北海道・東北 ──
  '札幌','旭川','函館','帯広','北広島',
  '仙台','盛岡','青森','秋田','山形','福島','郡山','会津','いわき',
  // ── 中国・四国 ──
  '広島','広電','岡山','倉敷','福山',
  '松山','高松','高知','徳島','阿波',
  // ── 北陸・甲信越 ──
  '金沢','富山','福井','新潟','長岡','長野','松本','甲府',
  // ── 東海（名古屋市外） ──
  '四日市','近鉄四日市','津','鈴鹿','松阪','伊勢','桑名','亀山',
  '岐阜','大垣','多治見','高山','各務原','可児',
  '静岡','浜松','沼津','富士','磐田','藤枝','焼津','三島','掛川',
  // ── 愛知県内だが名古屋市外 ──
  '岡崎','豊田','豊橋','一宮','春日井','刈谷','知立','安城','碧南','瀬戸',
  '小牧','犬山','稲沢','半田','西尾','蒲郡','常滑','東海','大府',
  '尾張旭','日進','豊川','長久手','愛知環状','三河','尾張一宮',
  // ── その他 ──
  '高崎','前橋','水戸','宇都宮','奈良','和歌山','滋賀','大津','彦根',
  '鳥取','島根','山口','佐世保','宮古島','石垣'
];

// 価格帯欄・備考欄に紛れ込むSEO地名スタッフィングを検出
const PRICE_NOTES_NEGATIVE = [
  '東村山','久米川','四日市','津市','鈴鹿','松阪','伊勢市','桑名',
  '岡崎市','豊田市','豊橋市','一宮市','春日井市','刈谷市',
  '横浜市','川崎市','大阪市','京都市','神戸市','福岡市','札幌市'
];

// 店名の末尾に他都市名+店がくるパターン（SEO目当ての偽装を排除）
const NAME_NEGATIVE_PATTERNS = [
  /上野店/,/新宿店/,/渋谷店/,/池袋店/,/品川店/,/秋葉原店/,/浅草店/,
  /銀座店/,/六本木店/,/恵比寿店/,/赤坂店/,/横浜店/,/川崎店/,
  /大阪店/,/京都店/,/神戸店/,/梅田店/,/難波店/,/心斎橋店/,/天王寺店/,
  /福岡店/,/博多店/,/天神店/,/札幌店/,/仙台店/,
  /四日市駅前店/,/四日市店/,/津駅前店/,/松阪店/,/伊勢店/,/桑名店/,
  /岡崎店/,/豊田店/,/豊橋店/,/一宮店/,/春日井店/,/刈谷店/,/安城店/,
  /岐阜店/,/大垣店/,/静岡店/,/浜松店/
];

// 名古屋確定のアクセス欄キーワード
const ACCESS_NAGOYA_POSITIVE = [
  '名鉄','名市交','名古屋市営','あおなみ線','リニモ','ゆとりーとライン',
  '地下鉄東山線','地下鉄名城線','地下鉄名港線','地下鉄鶴舞線',
  '地下鉄桜通線','地下鉄上飯田線',
  '東山線','名城線','名港線','鶴舞線','桜通線','上飯田線',
  '栄駅','伏見駅','丸の内駅','久屋大通駅','矢場町駅','大須観音駅',
  '上前津駅','金山駅','熱田駅','神宮前駅','堀田駅','今池駅','千種駅',
  '鶴舞駅','新栄町駅','本山駅','覚王山駅','池下駅','藤が丘駅','星ヶ丘駅',
  '八事駅','御器所駅','吹上駅','大曽根駅','岩塚駅','八田駅','近鉄八田',
  'ささしまライブ','名城公園駅','東山公園駅','国際センター駅','尾頭橋'
];

// エリア欄の名古屋確定ワード（完全一致または前方一致で判定）
const NAGOYA_AREA_WORDS = [
  '栄','大須','金山','名古屋駅','名駅','伏見','丸の内','矢場町',
  '久屋大通','今池','千種','鶴舞','本山','藤が丘','星ヶ丘','覚王山',
  '池下','八事','御器所','吹上','新栄','東桜','大曽根','神宮前','堀田',
  '上前津','尾頭橋','名東','守山','天白','熱田','中村','中区','東区',
  '西区','北区','南区','港区','中川区','緑区','昭和区','瑞穂区','千種区'
];

// 店名の名古屋確定パターン（末尾「◯◯店」）
const NAME_NAGOYA_PATTERNS = [
  /名古屋/,/名駅/,/栄店$/,/栄 店/,/大須店/,/金山店/,/伏見店/,
  /矢場町店/,/丸の内店/,/藤が丘店/,/本山店/,/覚王山店/,/今池店/,
  /千種店/,/鶴舞店/,/星ヶ丘店/,/新栄店/,/東桜店/,/大曽根店/,/神宮前店/
];

// 半角カナ→全角カナ等を統一（ﾉ→ノ, ｾﾝﾀｰ→センター 等）
function norm(str) { return (str || '').normalize('NFKC'); }

function isNagoyaStore(s) {
  const access = norm(s['アクセス']);
  const price = norm(s['価格帯']);
  const name = norm(s['店名']);
  const notes = norm(s['備考']);
  const area = s['エリア'] || '';
  const pref = s['都道府県'] || '';

  // STEP 0 (POSITIVE-FIRST · ISSUE-057): アクセス欄に**名古屋確定シグナル**があれば
  // NEGATIVE substring の誤判定（例: `'津'` が `上前津駅` にヒット、`'天神'` が
  // `天神山` にヒット 等）に先んじて accept する。これ以前は STEP 1 の NEGATIVE が
  // 常に先で、`上前津駅` 利用店が `'津'` で暗黙除外される silent-bug があった。
  if (access.includes('名古屋')) return true;
  for (const good of ACCESS_NAGOYA_POSITIVE) {
    if (access.includes(good)) return true;
  }

  // STEP 1: アクセス欄に他都市の駅/路線があれば即除外
  for (const bad of ACCESS_HARD_NEGATIVE) {
    if (access.includes(bad)) return false;
  }
  // STEP 2: 価格帯・備考に他都市名があれば即除外（SEOスタッフィング対策）
  const priceNotes = price + ' ' + notes;
  for (const bad of PRICE_NOTES_NEGATIVE) {
    if (priceNotes.includes(bad)) return false;
  }
  // STEP 3: 店名が他都市+店の形式なら除外
  for (const re of NAME_NEGATIVE_PATTERNS) {
    if (re.test(name)) return false;
  }

  // ここまで通過 = アクセス欄に明示的シグナルなし・他都市の明確なシグナルもなし

  // STEP 4: アクセス欄に「名古屋」が含まれていれば確定（STEP 0 で吸収済み・冗長安全網）
  if (access.includes('名古屋')) return true;
  // STEP 5: アクセス欄に名古屋固有の鉄道/駅があれば確定（STEP 0 で吸収済み・冗長安全網）
  for (const good of ACCESS_NAGOYA_POSITIVE) {
    if (access.includes(good)) return true;
  }
  // STEP 6: エリア欄が名古屋確定ワードなら確定
  for (const a of NAGOYA_AREA_WORDS) {
    if (area === a || area.startsWith(a)) return true;
  }
  // STEP 7: 店名に「名古屋店」「栄店」等の名古屋確定パターンがあれば確定
  for (const re of NAME_NAGOYA_PATTERNS) {
    if (re.test(name)) return true;
  }
  // STEP 8: 都道府県=愛知県 かつ ここまでの他都市シグナルなし → 名古屋市と推定して通す
  //   （STEP 1〜3で愛知県内他市は除外済みなので、残りは名古屋市の可能性が高い）
  if (pref === '愛知県') return true;

  // STEP 9: どれにも該当しなければ除外
  return false;
}

// ────────────────────────────────────────────────────
// データ品質サニタイゼーション
// ────────────────────────────────────────────────────
// 以前の週次エージェントが不適切に自動生成/流用した情報をクリアする。
// 検証不能な Instagram/写真URL は一律クリアして安全な検索フォールバックに委ねる。
// おすすめポイントは自動生成パターンにマッチした場合のみクリア。

const AUTOGEN_POINT_PATTERNS = [
  /が楽しめる.*。.*空間で.*最適/,
  /が楽しめる.*居酒屋.*活気ある/,
  /広々とした.*空間.*お楽しみ/,
  /な雰囲気の.*店.*おすすめ/,
  /活気ある空間/,
  /落ち着いた雰囲気.*空間/,
  /^[\s\S]{1,20}円～?$/
];

function isAutoGenPoint(text) {
  if (!text) return false;
  return AUTOGEN_POINT_PATTERNS.some(re => re.test(text));
}

// ────────────────────────────────────────────────────
// 価格帯の正規化
// ────────────────────────────────────────────────────
// 入力の「価格帯」欄には店舗ごとに様々な表記が混在する（マーケティングコピー、
// 平均予算の注釈、全角/半角の混在、価格帯なしの誘導文など）。
// 表示とソートを安定させるため、一貫した14種類の標準バケットに寄せる。
// 数値が特定できないマーケティングコピーは空文字にクリアする。

const PRICE_BUCKETS = [
  { max: 500,   label: '～500円' },
  { max: 1000,  label: '501～1000円' },
  { max: 1500,  label: '1001～1500円' },
  { max: 2000,  label: '1501～2000円' },
  { max: 3000,  label: '2001～3000円' },
  { max: 4000,  label: '3001～4000円' },
  { max: 5000,  label: '4001～5000円' },
  { max: 7000,  label: '5001～7000円' },
  { max: 10000, label: '7001～10000円' },
  { max: 15000, label: '10001～15000円' },
  { max: 20000, label: '15001～20000円' },
  { max: 30000, label: '20001～30000円' }
];
const PRICE_BUCKET_LABELS = new Set(PRICE_BUCKETS.map(b => b.label).concat(['30001円～']));
const PRICE_RANGE_DASH = '[~\\-–—―ー〜～]';

function priceBucketOf(n) {
  for (const b of PRICE_BUCKETS) if (n <= b.max) return b.label;
  return '30001円～';
}

function normalizePrice(raw) {
  if (!raw) return '';
  const original = String(raw).trim();
  if (!original) return '';
  if (PRICE_BUCKET_LABELS.has(original)) return original;

  // NFKC で全角/半角の差を吸収（全角コロン・空白・チルダ・数字）
  let s = original.normalize('NFKC');
  // WAVE DASH (U+301C) を半角チルダへ
  s = s.replace(/[〜]/g, '~');
  // 数字中のカンマを除去
  s = s.replace(/(\d),(\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1$2');

  function maxYenIn(str) {
    const nums = [];
    let m;
    const r1 = /(\d{2,6})\s*円/g;
    while ((m = r1.exec(str)) !== null) {
      const n = parseInt(m[1], 10);
      if (n >= 100 && n <= 100000) nums.push(n);
    }
    const r2 = /[¥￥](\d{2,6})/g;
    while ((m = r2.exec(str)) !== null) {
      const n = parseInt(m[1], 10);
      if (n >= 100 && n <= 100000) nums.push(n);
    }
    return nums.length ? Math.max(...nums) : null;
  }

  function rangeMidpointIn(str) {
    const r = new RegExp('(\\d{2,6})\\s*円?\\s*' + PRICE_RANGE_DASH + '\\s*(\\d{2,6})\\s*円');
    const m = str.match(r);
    if (m) {
      const lo = parseInt(m[1], 10), hi = parseInt(m[2], 10);
      if (lo >= 100 && hi <= 100000 && hi >= lo) return Math.round((lo + hi) / 2);
    }
    return null;
  }

  // Priority 1: ディナー系のラベルがあればその直後の価格を優先
  const dinnerLabels = [
    /ディナー[^ランチ昼]*/,
    /夜[:：／\/][^ランチ昼]*/,
    /dinner[^a-zA-Z]*/i,
    /宴会[^ランチ昼]*/,
    /通常[:：／\/][^ランチ昼]*/
  ];
  for (const lbl of dinnerLabels) {
    const m = s.match(lbl);
    if (m) {
      const seg = m[0];
      const mid = rangeMidpointIn(seg);
      if (mid != null) return priceBucketOf(mid);
      const n = maxYenIn(seg);
      if (n != null) return priceBucketOf(n);
    }
  }

  // Priority 2: 明示的な範囲は中央値で丸める
  const mid = rangeMidpointIn(s);
  if (mid != null) return priceBucketOf(mid);

  const noYenRange = s.match(new RegExp('^(\\d{2,6})\\s*' + PRICE_RANGE_DASH + '\\s*(\\d{2,6})$'));
  if (noYenRange) {
    const lo = parseInt(noYenRange[1], 10), hi = parseInt(noYenRange[2], 10);
    if (lo >= 100 && hi <= 100000 && hi >= lo) return priceBucketOf(Math.round((lo + hi) / 2));
  }

  // Priority 3: 「円」付き数値の最大値を採用
  const maxN = maxYenIn(s);
  if (maxN != null) {
    // 500円未満かつ長文はメニュー単品のキャッチコピーと判定してクリア
    if (maxN < 500 && original.length >= 15) return '';
    return priceBucketOf(maxN);
  }

  // 数字のみの文字列
  if (/^\d{2,6}$/.test(s)) {
    const n = parseInt(s, 10);
    if (n >= 100 && n <= 100000) return priceBucketOf(n);
  }

  // 価格に該当する数値が取れない=マーケティングコピー → クリア
  return '';
}

// 業態に対して安すぎる予算をクリアする
// ────────────────────────────────────────────────────
// Hot Pepper の budget.name には、未設定店のデフォルト最低ランクや
// ランチ予算が紛れ込み、ディナー発見サイトとして非現実的な「～500円 /
// 501～1000円」が着席業態に付くことがある（例: 居酒屋・うなぎが ～500円）。
// 誤った価格を出すより「表示しない」方が信頼を損なわないため、業態を見て
// 明らかに低すぎるバケットは空にする。数値の捏造はしない（クリアのみ）。
//
// カフェ/スイーツ/パン等の軽食業態は ～500円（コーヒー1杯）が現実的なので対象外。
// ラーメンは 501～1000円 が通常価格なので「～500円」のみ非現実的とみなす。
const CHEAP_GENRES = ['カフェ', '喫茶', 'スイーツ', '甘味', 'パン', 'ベーカリー',
  'クレープ', 'ドリンク', 'ティー', 'サンド', '菓子', 'アイス', 'ジェラート',
  'ドーナツ', 'たい焼き'];
// 着席ディナー業態（一人あたり 1000円以下はランチ/未設定の誤データとみなす）
const DINNER_GENRES = ['居酒屋', '焼肉', 'ホルモン', '寿司', '鮨', '割烹', '料亭',
  '懐石', '会席', '鉄板', 'ステーキ', 'フレンチ', 'イタリアン', '焼鳥', '焼き鳥',
  'やきとり', 'うなぎ', '鰻', '日本料理', '和食', 'ダイニングバー', 'バル',
  'ビストロ', 'すき焼き', 'しゃぶしゃぶ', '韓国料理'];

function clearImplausiblePrice(bucket, genre) {
  const g = genre || '';
  if (bucket === '～500円') {
    // カフェ等の軽食以外で ～500円 は非現実的
    return CHEAP_GENRES.some(k => g.includes(k)) ? bucket : '';
  }
  if (bucket === '501～1000円') {
    // 着席ディナー業態で 501～1000円 は非現実的
    return DINNER_GENRES.some(k => g.includes(k)) ? '' : bucket;
  }
  return bucket;
}

// Instagram 投稿/リール URL は厳密パターン一致のみ採用
//   https://www.instagram.com/<account>/(p|reel)/<shortcode>/
// fetch_ig_posts.js が Sheets S列 に書き込むフォーマットと一致。
// index.html 側は /p/ または /reel/ を含むかで埋め込み可否を判定するため、
// プロフィールトップやハッシュタグページのような無関係 URL を除外する。
const IG_POST_URL_RE = /^https:\/\/www\.instagram\.com\/[A-Za-z0-9_.]+\/(p|reel)\/[A-Za-z0-9_-]+\/?(\?.*)?$/;

function sanitizeStore(s) {
  // Instagram 公式アカウント URL は instagram_resolved.json から再注入するため一旦クリア
  s['Instagram'] = '';
  // Instagram 投稿/リール URL は形式チェックを通ったものだけ残す
  const igPost = (s['Instagram投稿URL'] || '').trim();
  s['Instagram投稿URL'] = IG_POST_URL_RE.test(igPost) ? igPost.replace(/\?.*$/, '') : '';
  s['内観写真URL'] = '';
  s['料理写真URL1'] = '';
  s['料理写真URL2'] = '';
  // おすすめポイントが自動生成パターンに該当するならクリア
  if (isAutoGenPoint(s['おすすめポイント'])) {
    s['おすすめポイント'] = '';
  }
  // 価格帯の曖昧表記を14種類の標準バケットに正規化
  s['価格帯'] = normalizePrice(s['価格帯']);
  // 業態に対して非現実的に安い予算（誤データ）はクリアして表示しない
  s['価格帯'] = clearImplausiblePrice(s['価格帯'], s['ジャンル']);
  return s;
}

// ────────────────────────────────────────────────────
// ISSUE-046: ジャンル/価格帯/おすすめポイントから自動タグ生成
// HP-only 店舗はタグが空なため、ジャンルベースのタグを自動付与して
// フィルター充足率（目標 60%）を引き上げる。既存タグがある店は対象外。
// ────────────────────────────────────────────────────
function genreToAutoTags(store) {
  const g  = store['ジャンル']     || '';
  const pr = store['価格帯']       || '';
  const pt = store['おすすめポイント'] || '';
  const ac = store['アクセス']     || '';
  const tags = new Set();

  // ジャンルタグ
  if (/居酒屋/.test(g))                      tags.add('居酒屋');
  if (/焼肉|ホルモン/.test(g))               tags.add('焼肉');
  if (/和食|日本料理|割烹|懐石|小料理|料亭/.test(g)) tags.add('和食');
  if (/カフェ|喫茶|スイーツ|甘味/.test(g))   tags.add('カフェ');
  if (/イタリアン/.test(g))                  tags.add('イタリアン');
  if (/中華/.test(g))                        tags.add('中華料理');
  if (/バー|バル/.test(g))                   tags.add('バー');
  if (/ラーメン|つけ麺/.test(g))             tags.add('ラーメン');
  if (/うどん|そば/.test(g))                 tags.add('うどん・そば');

  // 価格帯タグ（Hot Pepper の budget.name パターン: 「3001〜4000円」など）
  const pmatch = pr.match(/(\d+)[〜～](\d+)|(\d{4,})/);
  if (pmatch) {
    const maxP = parseInt(pmatch[2] || pmatch[3] || pmatch[1], 10);
    if (maxP >= 5001)      tags.add('5000円以上');
    else if (maxP >= 3001) tags.add('3000〜5000円');
    else if (maxP >= 2001) tags.add('2000〜3000円');
  }

  // おすすめポイント/アクセスのキーワードタグ
  const ctx = pt + ' ' + ac;
  if (/個室/.test(ctx))           tags.add('個室');
  if (/飲み放題/.test(ctx))       tags.add('飲み放題');
  if (/食べ放題/.test(ctx))       tags.add('食べ放題');
  if (/誕生日|記念日|サプライズ/.test(ctx)) tags.add('誕生日・記念日');
  if (/女子会/.test(ctx))         tags.add('女子会');
  if (/忘年会|新年会/.test(ctx))  tags.add('忘年会・新年会');
  if (/歓送迎会|歓迎会|送別会/.test(ctx)) tags.add('歓送迎会');
  if (/100名/.test(ctx))          tags.add('100名以上');
  else if (/80[〜～]|90[〜～]名/.test(ctx)) tags.add('80〜90名');
  else if (/60[〜～]|70[〜～]名/.test(ctx)) tags.add('60〜70名');
  else if (/50[〜～]|60[〜～]名/.test(ctx)) tags.add('50〜60名');
  else if (/40[〜～]|50[〜～]名/.test(ctx)) tags.add('40〜50名');
  else if (/30[〜～]|40[〜～]名/.test(ctx)) tags.add('30〜40名');
  else if (/20[〜～]|30[〜～]名/.test(ctx)) tags.add('20〜30名');
  else if (/10[〜～]|20[〜～]名/.test(ctx)) tags.add('10〜20名');

  return Array.from(tags).join(',');
}

// ────────────────────────────────────────────────────
// ISSUE-015-P1: index.html 書き込み時のフィールド間引き
// ────────────────────────────────────────────────────
// 以下のキーは LOCAL_STORES に含める必要がないため除外する:
//   - TikTok検索 / X検索 / Instagram検索: ランタイムで tiktokSearchUrl(r) 等で再生成される
//   - 内観写真URL / 料理写真URL1 / 料理写真URL2: sanitizeStore() で全件クリア
//   - 公開フラグ: build時点で FALSE 除外済み
// ※ Instagram / 食べログURL / Instagram投稿URL は出力対象。
//   - Instagram は instagram_resolved.json からマージされる
//   - Instagram投稿URL は sanitizeStore() で /p/・/reel/ 形式のみ通過
// 併せて、値が空文字・null・undefined のキーも出力から除外する（runtimeは
// `r['foo'] || ''` パターンで参照しているため undefined でも同じ挙動になる）
const STORE_OUTPUT_OMIT_KEYS = new Set([
  'TikTok検索', 'X検索', 'Instagram検索',
  '内観写真URL', '料理写真URL1', '料理写真URL2',
  '公開フラグ',
  // ISSUE-015-P2: crossCheckBreakdown（~1.66MB・全体の36%）はモーダルを開いた時だけ
  // 必要なため data/crosscheck.json に外部化し、index.html からは除外する。
  // crossCheckScoreVersion は runtime 未参照の定数（"2.0"）なので併せて除外。
  // ※ crossCheckScore（最終スコア）は表示・ソートに使うためインライン維持。
  'crossCheckBreakdown', 'crossCheckScoreVersion'
]);

// ISSUE-049 → ISSUE-XXX(2026-05-23): crossCheckBreakdown を 8 シグナル全て出力に復活。
// 旧設計（ISSUE-015 退行対策）では S1/S2/S4/S5 のみ出力していたが、
// モーダル側（index.html の ccSigKeys/ccSigLabels）は元々 8 シグナル全対応で
// 「死蔵」になっていた。実測で +1.38MB raw（gzip 配信時 +約200KB）と
// 受容範囲のため、S3/S6/S7/S8 も焼き付けてモーダルで根拠を見せる。
//
// 注: S7 の a（投稿ペース安定性）は places_history.json の snapshot ≥ 3 が条件。
// 2026-08-15（ISSUE-086）: 取得スクリプトの仕様バグ（取得済み店を毎回スキップ）で
// snapshot が全店 1 個のまま増えず機能していなかったことが判明し修正。
// 週次 cron（.github/workflows/weekly-places.yml）の --refresh で staleness ベースに
// 蓄積する。蓄積が進むまでは該当店が「履歴未蓄積」「履歴蓄積中」表示となる（仕様通り）。
const CC_BREAKDOWN_OUTPUT_KEYS = new Set([
  's1_googleRatingVsCount', 's2_reviewCountAbs',
  's3_dataCompleteness',    's4_mediaCrossCheck',
  's5_operationContinuity', 's6_instagramPresence',
  's7_reviewTimeseries',    's8_reviewDistribution'
]);
function slimCrossCheckBreakdown(breakdown) {
  if (!breakdown || typeof breakdown !== 'object') return breakdown;
  const out = {};
  for (const k of Object.keys(breakdown)) {
    if (CC_BREAKDOWN_OUTPUT_KEYS.has(k)) out[k] = breakdown[k];
  }
  return out;
}
function slimStoreForOutput(s) {
  const out = {};
  for (const k of Object.keys(s)) {
    if (STORE_OUTPUT_OMIT_KEYS.has(k)) continue;
    const v = s[k];
    if (v === '' || v === null || v === undefined) continue;
    out[k] = (k === 'crossCheckBreakdown') ? slimCrossCheckBreakdown(v) : v;
  }
  return out;
}

// ────────────────────────────────────────────────────
// Hot Pepper Gourmet API 連携
// ────────────────────────────────────────────────────

// 名古屋市内判定に使うmiddle_area名キーワード
const NAGOYA_KEYWORDS = [
  '名古屋','栄','大須','金山','伏見','熱田','今池','新栄','千種','鶴舞',
  '丸の内','藤が丘','八事','星ヶ丘','本山','御器所','一社','上社','桜山',
  '矢場町','覚王山','池下','吹上','名東','昭和','瑞穂','守山','中川','港','中村'
];

async function fetchNagoyaMiddleAreas() {
  const url = `${HP_BASE}/middle_area/v1/?key=${HP_API_KEY}&service_area=SA22&format=json`;
  // API はエラーでも HTTP 200 を返す。results.error を「中エリア0件」と読まずにエラーにする（ISSUE-143）
  const results = hotpepperFetch.resultsOf(await fetchJson(url));
  const areas = results.middle_area || [];
  return areas.filter(ma => NAGOYA_KEYWORDS.some(k => (ma.name || '').includes(k)));
}

// 中エリアの店を取りこぼさずに取る（ISSUE-143）。1,000件の上限を超える中エリアは小エリアごとに取り直し、
// API がエラーを返した回（HTTP 200 の results.error）を「0件」と読まない。判定器は scripts/lib/hotpepper_fetch.js
async function fetchShopsByMiddleArea(middleAreaCode, middleAreaName) {
  return hotpepperFetch.fetchMiddleArea({ code: middleAreaCode, name: middleAreaName }, { fetchJson, base: HP_BASE, apiKey: HP_API_KEY });
}

// HotPepper API の photo.pc.l は 238px サムネイルのため、同一パスで配信されている
// 最大サイズ _480.jpg へ昇格して画質を確保する（詳細ページのヒーロー等で引き伸ばされて
// 粗くなるのを防ぐ）。"no image" プレースホルダー(noimage.gif)は写真なし扱いにして
// 店舗固有SVG等の正規フォールバックに委ねる。冪等（_480 は変更なし）。
function normalizePhotoUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/imgfp\.hotp\.jp\/.*noimage/i.test(u)) return '';
  // CDN側で配信終了が確定した写真（data/dead_photo_urls.json・ISSUE-124）は写真なし扱い。
  // 毎日の API 再取得で壊れたURLが蘇らないようにする台帳照合。
  if (isDeadPhotoUrl(u)) return '';
  // 台帳に載っても _480 が配信されている写真は、その URL を使う（他の大きさだけ終了した写真）
  const alive = replacementFor(u);
  if (alive) return alive;
  return u.replace(/(imgfp\.hotp\.jp\/.+?)_(?:58|100|168|238|320)\.jpg/, '$1_480.jpg');
}

// HotPepper の設備・可否フィールド（"あり"/"なし"/"利用可"/"利用不可"/"あり ：4名個室" 等の文字列）を、
// 「利用できる時だけ」短い文字列として残す。"なし"/"不可" 系は空にして出力から落とす
// （slimStoreForOutput が空値を除去するため、否定情報でテーブルを埋めない＝店舗モーダル再設計の方針）。
function hpAvailability(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (/^(なし|不可|利用不可|無し|無)/.test(s)) return '';
  return s.replace(/\s+/g, ' ').slice(0, 60);
}

// 来店前に確かめたいこと（S2-2・scripts/lib/store_conditions.js）。取った日（JST）も一緒に残す
function conditionFields(shop) {
  const c = require('./scripts/lib/store_conditions').conditionsFromShop(shop);
  return Object.keys(c).length ? Object.assign(c, { '条件取得日': require('./scripts/lib/store_conditions').todayJst() }) : {};
}

function hpShopToStoreRecord(shop) {
  const name = shop.name || '';
  const areaName = (shop.middle_area && shop.middle_area.name) || (shop.small_area && shop.small_area.name) || '';
  const genre = (shop.genre && shop.genre.name) || '';
  const address = require('./scripts/lib/address_dedup').dedupAddress(shop.address || ''); // FB-004: 町名の二重表記を直す
  const prefMatch = address.match(/^(.+?[都道府県])/);
  const pref = prefMatch ? prefMatch[1] : '愛知県';
  const localityMatch = address.match(/[都道府県](.+?[市区町村])/);
  const locality = localityMatch ? localityMatch[1] : '';
  const budget = (shop.budget && shop.budget.name) || '';
  const photo = normalizePhotoUrl((shop.photo && shop.photo.pc && (shop.photo.pc.l || shop.photo.pc.m || shop.photo.pc.s)) || '');
  const searchQ = encodeURIComponent(name + ' 名古屋');
  // 店舗モーダル再設計（2026-09）: API が返しているのに捨てていた「予約判断に効く項目」を射影する。
  // 定休日・最寄駅・席数・個室・設備は HotPepper グルメ API の標準レスポンスに含まれる
  // （tel は API が返さないため常に空になる＝電話は当サイトでは出せない）。
  const capacity = parseInt(shop.capacity, 10);
  const partyCap = parseInt(shop.party_capacity, 10);
  return {
    '店名': name,
    '英語名': '',
    'ジャンル': genre,
    'サブジャンル': (shop.sub_genre && shop.sub_genre.name) || '',
    'エリア': areaName,
    '都道府県': pref,
    '市区町村': locality,
    '住所': address,
    '緯度': shop.lat != null ? String(shop.lat) : '',
    '経度': shop.lng != null ? String(shop.lng) : '',
    '電話': shop.tel || '',
    '価格帯': budget,
    '平均予算': (shop.budget && shop.budget.average) || '',
    '営業時間': shop.open || '',
    '定休日': String(shop.close || '').trim().slice(0, 80),
    '最寄駅': String(shop.station_name || '').trim(),
    'アクセス': shop.access || '',
    'キャッチ': String(shop.catch || '').trim().slice(0, 80),
    '席数': Number.isFinite(capacity) && capacity > 0 ? String(capacity) : '',
    '宴会収容': Number.isFinite(partyCap) && partyCap > 0 ? String(partyCap) : '',
    '個室': hpAvailability(shop.private_room),
    'カード可': hpAvailability(shop.card),
    '禁煙': String(shop.non_smoking || '').trim(),
    '駐車場': hpAvailability(shop.parking),
    'ランチ': hpAvailability(shop.lunch),
    'コース': hpAvailability(shop.course),
    '飲み放題': hpAvailability(shop.free_drink),
    '食べ放題': hpAvailability(shop.free_food),
    ...conditionFields(shop),
    'ホットペッパーID': shop.id || '',
    '写真URL': photo,
    'Instagram': '',
    '食べログURL': '',
    'TikTok検索': `https://www.tiktok.com/search?q=${searchQ}`,
    'X検索': `https://x.com/search?q=${searchQ}`,
    'Instagram検索': `https://www.instagram.com/explore/search/keyword/?q=${searchQ}`,
    '公開フラグ': 'TRUE',
    '備考': '',
    'タグ': '',
    'Google評価': '',
    'Instagram投稿URL': '',
    'おすすめポイント': '',
    '内観写真URL': '',
    '料理写真URL1': '',
    '料理写真URL2': '',
    '口コミ数': ''
  };
}

// Google Sheets 由来の店で、使える写真が無い（空・noimage・配信終了の台帳入り）ものだけ、
// 同じ ID の API の写真で埋める。シートの古い写真URLが配信終了になると空のまま戻らず、
// 写真なしの店が増え続けたため（2026-12-06 に19店）。使える写真は書き換えない。
// ID の打ち間違いで別の店の写真が付かないよう、店名と支店名も照合する。
function refillPhotosFromApi(stores, hpShops) {
  const { namesMatch, branchConflict } = require('./scripts/lib/store_name_match');
  const byId = new Map((hpShops || []).filter(s => s && s.id).map(s => [s.id, s]));
  let filled = 0;
  for (const s of stores || []) {
    if (normalizePhotoUrl(s['写真URL'])) continue;
    const shop = byId.get(s['ホットペッパーID']);
    if (!shop || !namesMatch(s['店名'], shop.name).ok || branchConflict(s['店名'], shop.name)) continue;
    const photo = hpShopToStoreRecord(shop)['写真URL'];
    if (!photo) continue;
    s['写真URL'] = photo;
    filled++;
  }
  return filled;
}

// 途中で切れた営業時間（スプレッドシートの値が60字で切れている店・SEO-165）を直す。
// 同じ ID の API の open が切れた断片で始まるときだけ API の値で埋める（店名・支店名も照合）。
// 埋められない店は、最後まで読める部分だけ残して「続きは店の掲載ページで確認」と分かる形にする。
function fixTruncatedHours(stores, hpShops) {
  const H = require('./scripts/lib/hours_truncation');
  const { namesMatch, branchConflict } = require('./scripts/lib/store_name_match');
  const byId = new Map((hpShops || []).filter(s => s && s.id).map(s => [s.id, s]));
  const r = { cut: 0, filled: 0, trimmed: 0 };
  for (const s of stores || []) {
    if (!H.isTruncatedHours(s['営業時間'])) continue;
    r.cut++;
    const shop = byId.get(s['ホットペッパーID']);
    const ok = shop && namesMatch(s['店名'], shop.name).ok && !branchConflict(s['店名'], shop.name);
    const fixed = H.fixHours(s['営業時間'], ok ? shop.open : '');
    s['営業時間'] = fixed.hours;
    if (fixed.action === 'filled') r.filled++; else r.trimmed++;
  }
  return r;
}

// ────────────────────────────────────────────────────
// 手動キュレーション店舗（data/manual_stores.json）
// ────────────────────────────────────────────────────

// JSON の1エントリを LOCAL_STORES の26フィールドスキーマへ射影
function manualStoreToRecord(m) {
  const searchQ = encodeURIComponent((m['店名'] || '') + ' 名古屋');
  let score = parseInt(m['話題スコア']);
  if (!Number.isFinite(score) || score < 0 || score > 100) score = 85;
  const sources = Array.isArray(m['トレンド情報源']) && m['トレンド情報源'].length
    ? m['トレンド情報源']
    : ['手動キュレーション'];
  return {
    '店名': m['店名'] || '',
    '英語名': m['英語名'] || '',
    'ジャンル': m['ジャンル'] || '',
    'エリア': m['エリア'] || '',
    '都道府県': m['都道府県'] || '',
    '価格帯': m['価格帯'] || '',
    '営業時間': m['営業時間'] || '',
    'アクセス': m['アクセス'] || '',
    'ホットペッパーID': m['ホットペッパーID'] || '',
    '写真URL': m['写真URL'] || '',
    // 写真クレジット＝Places の authorAttributions（＝オーナー投稿か客の投稿かの判定根拠）。
    // canonical に持ち越さないと scripts/audit_photo_policy.js が後から検算できないため出力する
    // （data/photo_policy.json の判定は「第三者が確認できる事実」で行う・CLAUDE.md 制約10）。
    '写真クレジット': m['写真クレジット'] || '',
    // 写真の出所（places-owner / places-user / hotpepper）。表示面でクレジットを出すか、
    // 監査が代替枠を数えられるかがこの1フィールドに依存する（data/photo_policy.json の階層）。
    '写真出所': m['写真出所'] || '',
    '写真幅': m['写真幅'] || '',
    'Instagram': m['Instagram'] || '',
    '食べログURL': m['食べログURL'] || '',
    'TikTok検索': `https://www.tiktok.com/search?q=${searchQ}`,
    'X検索': `https://x.com/search?q=${searchQ}`,
    'Instagram検索': `https://www.instagram.com/explore/search/keyword/?q=${searchQ}`,
    '公開フラグ': 'TRUE',
    '備考': m['備考'] || '',
    'タグ': m['タグ'] || '',
    // 0（未取得/未検証の意味で入っていることが多い）は「評価なし」として空文字にする。
    // != null ガードだけだと 0 が String("0") になり、JS的に truthy な文字列として
    // カード/モーダルに偽の「Google評価 0」表示が出る（2026-09-02・実店舗カードで発覚）。
    'Google評価': (m['Google評価'] && parseFloat(m['Google評価']) > 0) ? String(m['Google評価']) : '',
    'Instagram投稿URL': '',
    'おすすめポイント': m['おすすめポイント'] || '',
    '内観写真URL': '',
    '料理写真URL1': '',
    '料理写真URL2': '',
    '口コミ数': '',
    // フラグ類（manual 側で焼き込み）
    '話題フラグ': m['話題フラグ'] === true,
    '編集部推薦': m['編集部推薦'] === true,
    '話題スコア': score,
    '話題コメント': m['コメント'] || '',
    'トレンド情報源': sources,
    'キュレーター': m['キュレーター'] || '',
    '追加日': m['追加日'] || '',
    // 店舗モーダル再設計（2026-09）: 手動キュレーション店の編集情報を表示面へ持ち越す。
    // 選定理由（99件・中央値57字）は editorReason が無い店のリード文、おすすめシーンはチップ、
    // 価格帯目安は 価格帯 が無い手動店（約8割）の代替表示に使う。
    '選定理由': String(m['選定理由'] || '').trim(),
    'おすすめシーン': Array.isArray(m['おすすめシーン']) ? m['おすすめシーン'].map(String).filter(Boolean).slice(0, 6) : [],
    '価格帯目安': String(m['価格帯目安'] || '').trim(),
    '食べログ評価': (m['食べログ評価'] && parseFloat(m['食べログ評価']) > 0) ? String(m['食べログ評価']) : '',
    // サニタイゼーション迂回用の一時フラグ（LOCAL_STORES 書き込み前に削除）
    '__manual': true
  };
}

// manual_stores.json を読み込みバリデーション付きで返す
function loadManualStores() {
  const result = { stores: [], invalid: 0, warnings: 0, enriched: 0 };
  const manualPath = path.join(__dirname, 'data/manual_stores.json');
  if (!fs.existsSync(manualPath)) {
    console.log('手動キュレーション: data/manual_stores.json なし（スキップ）');
    return result;
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(manualPath, 'utf8'));
  } catch (e) {
    console.error(`[manual] JSON構文エラー: ${e.message}（手動追加ゼロ件で build 継続）`);
    return result;
  }
  const list = Array.isArray(raw.stores) ? raw.stores : [];
  if (!list.length) {
    console.log('手動キュレーション: stores 配列が空（スキップ）');
    return result;
  }
  const today = new Date().toISOString().slice(0, 10);
  const required = ['店名', 'エリア', '都道府県', 'ジャンル', 'アクセス', 'キュレーター', '追加日', 'おすすめポイント'];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') { result.invalid++; continue; }
    // 必須欠如チェック
    const missing = required.filter(k => !entry[k] || !String(entry[k]).trim());
    if (missing.length) {
      console.warn(`[manual] 必須欠如: ${entry['店名'] || '(店名なし)'} — 欠如: ${missing.join(', ')}`);
      result.invalid++;
      continue;
    }
    let m = entry;
    // 有効期限切れ
    if (m['有効期限'] && m['有効期限'] < today) {
      console.warn(`[manual] 有効期限切れ: ${m['店名']} (${m['有効期限']}) — フラグ類を落として投入`);
      m = { ...m, '話題フラグ': false, '編集部推薦': false };
      result.warnings++;
    }
    // 話題フラグ/編集部推薦は「後から第三者が検算できる出典URL」が無ければ剥がす。
    // 出典URL に非URLのテキストラベル（番組名等）しか無い状態は、話題度80/100等の
    // 自己申告スコアを検算不能なまま表示する ISSUE-077 と同じ失敗パターンのため
    // （2026-09-02・実店舗カードで発覚）。判定は scripts/lib/trending_source_gate.js の
    // 1本に集約し、pick_daily_trending5.js（今日の話題店TOP5）とも共有する。
    // ここで一致しないと「カードは直ったのにTOP5だけ古いまま」という事故が起きる
    // （実際に発生・原因は pick_daily_trending5.js が manual_stores.json を直読みし、
    // この判定を経由していなかったこと）。
    if ((m['話題フラグ'] === true || m['編集部推薦'] === true) && !hasVerifiableSource(m['出典URL'])) {
      console.warn(`[manual] 話題フラグ/編集部推薦だが出典URLが検証可能なURLでない: ${m['店名']} (出典URL: ${JSON.stringify(m['出典URL'])}) — フラグを落として投入`);
      m = { ...m, '話題フラグ': false, '編集部推薦': false };
      result.warnings++;
    }
    // 日付形式チェック（警告のみ）
    if (m['追加日'] && !/^\d{4}-\d{2}-\d{2}$/.test(m['追加日'])) {
      console.warn(`[manual] 追加日がYYYY-MM-DD形式でない: ${m['店名']} (${m['追加日']})`);
      result.warnings++;
    }
    // 愛知県外の警告
    if (m['都道府県'] && m['都道府県'] !== '愛知県') {
      console.warn(`[manual] 都道府県が愛知県でない: ${m['店名']} (${m['都道府県']})`);
      result.warnings++;
    }
    // アクセス欄に名古屋シグナルがあるかの軽チェック
    const access = m['アクセス'] || '';
    if (!/名古屋/.test(access)) {
      console.warn(`[manual] アクセス欄に「名古屋」を含まない: ${m['店名']} — isNagoyaStoreで弾かれる可能性あり`);
      result.warnings++;
    }
    // 写真が無いまま掲載しない（オーナー承認・2026-09-02・ISSUE-120）。
    // 「写真URLが空」だけでは判定しない — まだ取得を試していない新着店まで消えてしまう
    // （scripts/fetch_manual_store_photos.js / fill_missing_photos_from_hotpepper.js が
    // 一度も走っていない店を除外するのは早すぎる）。写真失敗理由 は上記2スクリプトが
    // Places/HotPepper のどちらでも実写を見つけられなかった場合にのみ書き込む値なので、
    // 「取得を試みて、それでも見つからなかった」ことを検算できる（制約10）。
    // 写真が後日見つかれば 写真URL が入り、この条件は次回ビルドで自動的に外れる。
    if (!m['写真URL'] && m['写真失敗理由']) {
      console.warn(`[manual] 写真取得を試みたが未取得のため非表示: ${m['店名']} (理由: ${m['写真失敗理由']})`);
      result.hiddenNoPhoto = (result.hiddenNoPhoto || 0) + 1;
      continue;
    }
    result.stores.push(manualStoreToRecord(m));
  }
  return result;
}

// mergedStores に合流。衝突は上書き拡充、新規は return
function mergeManualStores(mergedStores, manualStores, existingHpIds) {
  const newRecords = [];
  for (const m of manualStores) {
    // 衝突キー1: ホットペッパーID
    let hit = null;
    if (m['ホットペッパーID']) {
      hit = mergedStores.find(s => s['ホットペッパーID'] && s['ホットペッパーID'] === m['ホットペッパーID']);
    }
    // 衝突キー2: 店名＋エリア
    if (!hit) {
      hit = mergedStores.find(s => s['店名'] === m['店名'] && s['エリア'] === m['エリア']);
    }
    if (hit) {
      // 上書き拡充（店名は既存優先、Instagram/写真URL/おすすめポイント/フラグは manual 優先）
      if (m['Instagram']) hit['Instagram'] = m['Instagram'];
      if (m['写真URL']) hit['写真URL'] = m['写真URL'];
      if (m['食べログURL']) hit['食べログURL'] = m['食べログURL'];
      if (m['Google評価']) hit['Google評価'] = m['Google評価'];
      if (m['タグ']) hit['タグ'] = m['タグ'];
      if (m['おすすめポイント']) hit['おすすめポイント'] = m['おすすめポイント'];
      if (m['話題フラグ'] === true) hit['話題フラグ'] = true;
      if (m['編集部推薦'] === true) hit['編集部推薦'] = true;
      if (typeof m['話題スコア'] === 'number') hit['話題スコア'] = m['話題スコア'];
      if (m['話題コメント']) hit['話題コメント'] = m['話題コメント'];
      if (m['トレンド情報源']) hit['トレンド情報源'] = m['トレンド情報源'];
      // 編集情報（選定理由・おすすめシーン・価格帯目安・食べログ評価）も既存レコードへ持ち越す
      if (m['選定理由']) hit['選定理由'] = m['選定理由'];
      if (m['おすすめシーン'] && m['おすすめシーン'].length) hit['おすすめシーン'] = m['おすすめシーン'];
      if (m['価格帯目安']) hit['価格帯目安'] = m['価格帯目安'];
      if (m['食べログ評価']) hit['食べログ評価'] = m['食べログ評価'];
      hit['__manual'] = true;  // サニタイゼーション迂回
      continue;
    }
    // 新規追加
    if (m['ホットペッパーID']) existingHpIds.add(m['ホットペッパーID']);
    newRecords.push(m);
  }
  return newRecords;
}

// ────────────────────────────────────────────────────
// トレンドスコア算出
// ────────────────────────────────────────────────────
function calcTrendScore(store, isNew) {
  let score = 0;
  // Google評価（35%）— 高評価ほどスコアが高い。3.5以上で加速
  const rating = parseFloat(store['Google評価']) || 0;
  if (rating >= 4.5) score += 35;
  else if (rating >= 4.0) score += 28;
  else if (rating >= 3.5) score += 20;
  else if (rating > 0) score += (rating / 5.0) * 15;
  // データ充実度（25%）— タグ・おすすめポイント・食べログURL等
  let richness = 0;
  if ((store['タグ'] || '').split(',').filter(Boolean).length >= 3) richness += 8;
  else if ((store['タグ'] || '').trim()) richness += 4;
  if (store['おすすめポイント'] && store['おすすめポイント'].trim()) richness += 8;
  if (store['食べログURL'] && store['食べログURL'].trim()) richness += 5;
  if (store['ホットペッパーID'] && store['ホットペッパーID'].trim()) richness += 4;
  score += Math.min(richness, 25);
  // SNS検索リンクの充実度（10%）
  const socialCount = [store['TikTok検索'], store['X検索'], store['Instagram']]
    .filter(u => u && u !== '#' && u !== '').length;
  score += (socialCount / 3) * 10;
  // 新着ボーナス — 単なる新着は魅力担保にならないため +10 に抑制（旧: +30）
  if (isNew) score += 10;
  // 話題フラグ（外部シグナル）— メディア露出・食べログ高順位等。+40 加点、かつ話題スコアがあれば反映
  if (store['話題フラグ'] === true) {
    score += 40;
    const buzz = parseInt(store['話題スコア']) || 0;
    if (buzz > 0) score = Math.max(score, buzz);
  }
  // 編集部推薦（業界人目利きシグナル）— 話題フラグと同格で +40。両方 true でも二重加点はしない
  if (store['編集部推薦'] === true && store['話題フラグ'] !== true) {
    score += 40;
    const buzz = parseInt(store['話題スコア']) || 0;
    if (buzz > 0) score = Math.max(score, buzz);
  }
  return Math.round(Math.min(score, 100));
}

function getTrendLabel(score) {
  if (score >= 80) return '話題沸騰';
  if (score >= 60) return '注目上昇中';
  if (score >= 40) return 'じわじわ人気';
  return '';
}

// ────────────────────────────────────────────────────
// 口コミ信頼度: 採点本体（8軸・内部合成点 crossCheckScore）は scripts/lib/cross_check.js、
// 消費者向けの段階（SS〜D）・0-100・助言語への変換は scripts/lib/trust_display.js
// （基準は data/trust_display_policy.json）。ここは require して全店に付与するだけ。
// ────────────────────────────────────────────────────
const { computeCrossCheckScore } = require('./scripts/lib/cross_check_v22');
const { buildFingerprintIndex, evaluateStoreFingerprint } = require('./scripts/lib/review_fingerprint');
const trustDisplay = require('./scripts/lib/trust_display');
const { placesKey } = require('./scripts/lib/places_key');
const { buildFeatureStoreMap } = require('./scripts/lib/feature_store_match');
const spreadsheetAddressGate = require('./scripts/lib/spreadsheet_address_gate');
const hotpepperFetch = require('./scripts/lib/hotpepper_fetch');

async function fetchHotPepperNagoyaStores() {
  if (!HP_API_KEY) {
    console.log('HOTPEPPER_API_KEY未設定のためHot Pepper取得をスキップ');
    return [];
  }
  console.log('Hot Pepper API: 名古屋エリアのmiddle_area一覧を取得中...');
  const middleAreas = await fetchNagoyaMiddleAreas();
  console.log(`  対象middle_area: ${middleAreas.length}件`);
  const allShops = [];
  const areas = [];
  for (const ma of middleAreas) {
    const { shops, record } = await fetchShopsByMiddleArea(ma.code, ma.name);
    const extra = record.smallAreas ? ` ／ 小エリア ${record.smallAreas} 件で取り直し（中エリアだけでは ${record.viaMiddleArea}件）` : '';
    console.log(`  ${ma.name} (${ma.code}): ${shops.length}件（件数 ${record.available == null ? '不明' : record.available}${extra}）`);
    for (const e of record.errors) console.error(`    ⚠ ${e}`);
    allShops.push(...shops);
    areas.push(record);
  }
  console.log(`Hot Pepper 合計: ${allShops.length}件取得`);
  // 取得の記録（ISSUE-143）。エリアごとの件数・取れた数・エラーを回ごとに残し、取りこぼしを後から数えられるようにする
  try {
    const logPath = path.join(__dirname, 'data', 'hotpepper_fetch_log.json');
    let log = {};
    try { log = JSON.parse(fs.readFileSync(logPath, 'utf8')); } catch (_) { log = {}; }
    log._doc = 'HotPepper グルメサーチの取得の記録（ISSUE-143）。build.js が回ごとに足す（直近30回）。available は API の件数（results_available）、fetched は取れた店の数、smallAreas は上限（1,000件）を超えたため小エリアごとに取り直した数。確認は node scripts/hotpepper_fetch_report.js';
    const run = { at: new Date().toISOString(), total: allShops.length, areas };
    fs.writeFileSync(logPath, JSON.stringify(hotpepperFetch.appendRun(log, run), null, 2) + '\n', 'utf8');
    const short = hotpepperFetch.shortfalls(run);
    if (short.length) console.warn(`  ⚠ 取りこぼしのあるエリア: ${short.map(x => `${x.name}（${x.reasons.join('・')}）`).join(' / ')}`);
  } catch (e) {
    console.error(`  data/hotpepper_fetch_log.json の書き込み失敗: ${e.message}`);
  }
  return allShops;
}

// ────────────────────────────────────────────────────
// main
// ────────────────────────────────────────────────────

async function main() {
  console.log('CSVを取得中...');
  const csv = await fetchUrl(CSV_URL);
  // 名古屋以外の誤掲載店舗を永続的に除外
  // ※Google Sheetsデータを修正するまでの恒久的な除外リスト
  const EXCLUDED_HP_IDS = new Set([
    'J004469034', // サザンクラウン（沖縄・竹富町）
    // ── 沖縄・那覇市（ゆいレール沿線） ──
    'J003862004', // やきとん居酒屋KIN-KAN（那覇市 ゆいレール安里駅）
    'J000721568', // 海人居酒屋 源 新栄店（那覇市 ゆらてぃく市場）
    'J003389352', // でんすけ商店 栄町店（那覇市 ゆいレール安里駅）
    'J004067277', // 焼肉韓国キッチン 琉球庵（那覇市 ゆいレール安里駅）
    'J001008132', // 焼肉 きたや 栄町店（那覇市 安里駅）
    'J001282792', // 栄ノ肉（那覇市 安里駅）
    // ── 東京都 ──
    'J001203202', // 魚雅 四ツ谷店（東京・四谷 JR中央線）
    'J003693344', // 日本栄光酒場 ロッキーカナイ 神楽坂（東京・飯田橋）
    // ── その他都市 ──
    'J001050388', // 真居酒屋 魁 らん 広島（広島市 広電胡町）
    'J003625220', // ひよこ酒場 仙台からおけ研究所（宮城・仙台 JR中野栄駅）
    'J003872812', // 焼肉 和牛のたか 熊本新市街店（熊本市 辛島町駅）
    'J001294910', // 焼肉 精肉直売所 六花 長岡店（新潟・長岡市）
    'J003916849', // バイキング左近 寝屋川店（大阪・寝屋川市）
    'J004469059', // 焼肉いやさか（大阪・古市駅）
    // ── ISSUE-103（2026-08-22）: places_resolved.json の rejected 分析で判明した71店 ──
    // fetch_places.js の地名寄せ誤りで他都道府県の同名チェーン支店IDが混入。
    // 正しい名古屋支店IDは次回 HotPepper API 収集時に自動補完される。
    'J003625289', // 魚々路 ととろ 釧路栄町店（北海道）
    'J001142608', // 旬酔かなで（熊本県）
    'J004559267', // New Normal Cafe 鴻巣店（埼玉県）
    'J000558465', // ほく菜 Hokusai 春吉本店（福岡県）
    'J000015780', // くいもの屋わん茅ヶ崎店（神奈川県）
    'J003736999', // またふく 九条店（大阪府）
    'J000280674', // 寧々家 多賀城店（宮城県）
    'J003991005', // やきとり居酒屋サカエ（宮崎県）
    'J001136340', // くいもの屋わん 大橋西口店（福岡県）
    'J001100256', // ミライザカ ルルサス防府店（山口県）
    'J004536976', // たこ焼き居酒屋 零（北海道）
    'J004577064', // KITCHEN COCORU（宮城県）
    'J000647995', // 浪花屋 鳥造 倉敷連島店（岡山県）
    'J001109961', // 沖縄料理 那覇 居酒屋 やーじぐゎー（沖縄県）
    'J001294624', // 本格炭火焼鳥 いち稟 二俣川駅店（神奈川県）
    'J003985041', // 炭火焼 居酒屋月光浴（福岡県）
    'J003693334', // 日本栄光酒場ロッキーカナイ高円寺（東京都）
    'J000517230', // 朝まで屋 テラス102（岡山県）
    'J003873133', // 居酒屋栄ちゃん鏡原店（沖縄県）
    'J001274343', // 海鮮炉端釧路っ子（北海道）
    'J003872780', // なはまぐろ 海鮮料理 居酒屋・マグロ専門店 ぎょぎょ丸 久茂地店（沖縄県）
    'J001127482', // 焼鳥が止まらない店 焼き膳 彩鳥（東京都）
    'J003532982', // ともり 明松（北海道）
    'J004068251', // 炭火やきとり×鮮魚 千鳥 本郷台店（神奈川県）
    'J000525871', // お好み焼 ･ 鉄板焼 徳川 海田店（広島県）
    'J003497714', // この島の大地（大阪府）
    'J003984782', // 居酒屋やま爺 栄（高知県）
    'J000629519', // もも（徳島県）
    'J000796240', // ヤン衆漁場二代目 昌栄丸（北海道）
    'J001038389', // ゆるりと菜 村さ来 茅ヶ崎店（神奈川県）
    'J000748737', // リビング & ダイニング hinode（沖縄県）
    'J003873090', // 築地海鮮酒場三代目ISSEI（埼玉県）
    'J000101693', // 會津っこ（福島県）
    'J001041305', // ワラッテ（岐阜県）
    'J003366284', // 海鮮居酒屋 築地市場298 西新井店（東京都）
    'J001250624', // 陽なた（兵庫県）
    'J004402409', // 大衆酒場 春田屋 江古田店（東京都）
    'J003649419', // 個室居酒屋 牛タンとおでん 山崎 八重洲本店（東京都）
    'J003736022', // 焼肉ホルモン さわだ（宮城県）
    'J004509941', // 七輪焼肉安安鹿沼店（栃木県）
    'J003433552', // 焼肉・ホルモン・韓国料理 はんぢゃん新発田店（新潟県）
    'J003917353', // らーめんや 煌/幻の焼肉店煌/キラッキー水産（新潟県）
    'J003762676', // カジュアルジビエ酒場イノシカブーム那覇店（沖縄県）
    'J003737128', // 黒毛和牛焼肉 はるひ（兵庫県）
    'J001219416', // 虎乃門 北光店（北海道）
    'J003474491', // 茅ヶ崎焼肉ホルモンたけ田（神奈川県）
    'J000029776', // 焼肉・ちゃんこ鍋 牛膳（ぎゅうぜん）（徳島県）
    'J001152746', // 肉どろぼう（広島県）
    'J000252543', // 炭火焼肉 島田屋 本店（北海道）
    'J000165574', // 安楽亭 羽村店（東京都）
    'J003324788', // 玄海南 三番町店（愛媛県）
    'J004025394', // 蜂屋（北海道）
    'J001282332', // 肉處 六（大阪府）
    'J003780001', // 赤身焼肉チャンピオン(旧ホルモン焼肉酒場チャンピオン)（長崎県）
    'J000757072', // 牛肉卸問屋直営 焼肉ホルモン八重山おときち（沖縄県）
    'J000903344', // つるみ（北海道）
    'J001280678', // 栄亭 綾部本店（京都府）
    'J000442750', // 栄亭 舞鶴店（京都府）
    'J001041205', // ぜんていの焼肉うし公 加茂店（新潟県）
    'J000778613', // ほるもん道場会津清水通店（福島県）
    'J001135626', // すたみな太郎 寝屋川店（大阪府）
    'J000796610', // 焼肉 おもに亭 アリオ西新井店（東京都）
    'J001209423', // サムライクラシック（愛媛県）
    'J000715131', // 大衆居酒屋 ごっちん（広島県）
    'J001161829', // 北海道イタリアン居酒屋 エゾバルバンバン 大通店（北海道）
    'J000823174', // 焼肉 まつおか（岡山県）
    'J000568001', // 揚屋（福岡県）
    'J000430789', // 飛騨牛焼肉 赤べこ 早田店（岐阜県）
    'J001060001', // 居酒屋 よいち 近鉄四日市店（三重県）
    'J001198210', // おばんざい ふじまさ（三重県）
    'J001266837', // 千の台所 津駅店（三重県）
  ]);
  const gsStores = parseCSV(csv)
    .filter(s => s['公開フラグ'] !== 'FALSE')
    .filter(s => !EXCLUDED_HP_IDS.has(s['ホットペッパーID']));
  console.log(`Google Sheets: ${gsStores.length}件`);

  // Hot Pepperから名古屋店舗取得
  let hpShops = [];
  try {
    hpShops = await fetchHotPepperNagoyaStores();
  } catch (e) {
    console.error(`Hot Pepper取得エラー: ${e.message}`);
  }

  // スプレッドシート経由の行を HotPepper の住所で検査し、県外の店を取り込まない（ISSUE-148）。
  // スプレッドシートには住所の列が無く、「栄」の語で拾った他都市の店（釧路市栄町 等）が入っていた。
  // 住所が取れて「愛知県」を含まない店だけを外す。取れなかった店は外さないが、前の回に県外と確かめた店は
  // data/spreadsheet_address_gate.json の住所で外し続ける（取得に失敗した日だけ店が戻る行き来を防ぐ）
  const gsGateFile = path.join(__dirname, 'data', 'spreadsheet_address_gate.json');
  const gsGateMemory = spreadsheetAddressGate.loadRecord(gsGateFile);
  if (gsGateMemory.error) console.warn(`  ⚠ data/spreadsheet_address_gate.json の読み込み失敗（前の回の記録なしで続行）: ${gsGateMemory.error}`);
  const gsGate = await spreadsheetAddressGate.gateSpreadsheetRows(gsStores, hpShops, {
    fetchJson, apiKey: HP_API_KEY, base: HP_BASE, remembered: gsGateMemory.remembered,
  });
  {
    const g = gsGate.stats;
    console.log(`スプレッドシートの住所検査（ISSUE-148）: ${g.rows}件中 県外 ${gsGate.excluded.length}件を取り込まない（住所の出どころ: エリアの店一覧 ${g.fromArea} / id 指定 ${g.found}/${g.lookedUp} / 前の回の記録 ${g.fromMemory} / 不明のため残す ${g.unknown}${g.released ? ` / 愛知県と取れて戻す ${g.released}` : ''}）`);
    if (g.failedBatches) console.warn(`  ⚠ id 指定の取得に ${g.failedBatches}/${g.batches}回失敗（その回の店は外していない）: ${g.errors.slice(0, 3).join(' | ')}`);
    let closedIds = new Set();
    try {
      const closedRaw = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'closed_stores.json'), 'utf8'));
      closedIds = new Set((closedRaw.stores || []).map((c) => c && c['ホットペッパーID']).filter(Boolean));
    } catch (_) { /* 閉店リストが読めなくても検査の結果は変わらない（突き合わせの表示だけ） */ }
    for (const x of gsGate.excluded) {
      console.log(`  [県外] ${x.店名}（${x.id}）: ${x.住所}${closedIds.has(x.id) ? '・閉店リストに登録済み' : '・新しく外した'}${x.fromMemory ? '・前の回の記録' : ''}`);
    }
    // キー無しビルド（Hot Pepper 未取得）では住所を取れていないため記録を上書きしない
    if (hpShops.length > 0) spreadsheetAddressGate.writeRecord(gsGateFile, gsGate);
    else console.log('  Hot Pepper 未取得のため data/spreadsheet_address_gate.json は更新しません');
  }

  // 重複排除（Google Sheets優先、ホットペッパーIDで照合）
  // existingHpIds・seen は住所の検査で外した行も含めた元の行から作る（外した店を Hot Pepper 新規として拾い直さない）
  const existingHpIds = new Set(
    gsStores.map(s => s['ホットペッパーID']).filter(Boolean)
  );
  // 除外リストのIDも seen に追加し、Hot Pepper API 経由での再追加を防ぐ
  const seen = new Set([...existingHpIds, ...EXCLUDED_HP_IDS]);
  const newStores = [];
  let dupCount = 0;
  let outsideCount = 0;
  for (const shop of hpShops) {
    if (!shop.id) continue;
    if (seen.has(shop.id)) { dupCount++; continue; }
    // 名古屋市外は除外（「名古屋」を含むmiddle_areaでも周辺市を含む場合あり）
    if (!(shop.address || '').includes('名古屋市')) { outsideCount++; continue; }
    seen.add(shop.id);
    newStores.push(hpShopToStoreRecord(shop));
  }
  console.log(`Hot Pepper 新規: ${newStores.length}件（重複除外:${dupCount} / 名古屋市外除外:${outsideCount}）`);

  // 既存の店（Google Sheets 由来）にも、API が返す料金備考・貸切などを足す（S2-2）。充足率をログに残す
  {
    const SC = require('./scripts/lib/store_conditions');
    const r = SC.enrichConditions(gsGate.kept, hpShops, SC.todayJst());
    console.log(`来店前に確かめたいこと（S2-2）: 照合 ${r.matched}店中 いずれかあり ${r.withAny}店 / ${Object.entries(r.stats).map(([k, v]) => `${k} ${v}`).join(' / ')}`);
  }
  console.log(`写真の取り直し（シートの写真が使えない店を API の写真で補う）: ${refillPhotosFromApi(gsGate.kept, hpShops)}店`);

  {
    const r = fixTruncatedHours(gsGate.kept, hpShops);
    console.log(`途中で切れた営業時間（SEO-165）: ${r.cut}店 → API で埋めた ${r.filled}店 / 読める部分だけにした ${r.trimmed}店`);
  }

  // 結合（Google Sheets → Hot Pepper新規の順）
  let mergedStores = gsGate.kept.concat(newStores);
  console.log(`結合後: ${mergedStores.length}件`);

  // pending_stores.json (journal 経由で追加された外部媒体由来の話題店) をマージ
  try {
    const { mergePendingStores } = require('./scripts/merge_pending_stores.js');
    const pendingResult = mergePendingStores(mergedStores);
    mergedStores = pendingResult.merged;
    console.log(`pending_stores: ${pendingResult.addedCount}件追加 / ${pendingResult.skippedCount}件既存 / 写真取得未了で非表示${pendingResult.hiddenNoPhoto || 0}件`);
  } catch (e) {
    console.warn(`pending_stores マージ失敗: ${e.message}`);
  }

  // 手動キュレーション店の合流（Hot Pepper/GSheetsに載っていない高品質店）
  const manualResult = loadManualStores();
  const manualNew = mergeManualStores(mergedStores, manualResult.stores, existingHpIds);
  mergedStores.push(...manualNew);
  const manualEnriched = manualResult.stores.length - manualNew.length;
  console.log(`手動キュレーション: 新規${manualNew.length}件 / 既存拡充${manualEnriched}件 / 無効${manualResult.invalid}件 (警告${manualResult.warnings}件) / 写真取得未了で非表示${manualResult.hiddenNoPhoto || 0}件`);

  // 品質フィルタ：名古屋市内と確信できるものだけ残す
  const stores = [];
  const rejected = [];
  for (const s of mergedStores) {
    if (isNagoyaStore(s)) {
      stores.push(s);
    } else {
      rejected.push(s);
    }
  }
  console.log(`品質フィルタ: ${stores.length}件通過 / ${rejected.length}件除外`);

  // データサニタイゼーション（検証不能なInstagram/写真URL・自動生成推薦文のクリア）
  // 手動キュレーション店（__manual=true）はバイパス（公式URLが手動指定されているため）
  let sanitizedPoints = 0;
  let manualBypassed = 0;
  for (const s of stores) {
    // 写真URLの品質正規化は手動店を含む全店に適用（HP _238サムネ→_480 / noimage.gif除去。
    // Google Places CDN・self-host SVG 等の非HP URLは無変更）
    s['写真URL'] = normalizePhotoUrl(s['写真URL']);
    if (s.__manual) {
      // 価格帯の正規化のみ実施
      s['価格帯'] = normalizePrice(s['価格帯']);
      manualBypassed++;
      continue;
    }
    const hadPoint = !!s['おすすめポイント'];
    sanitizeStore(s);
    if (hadPoint && !s['おすすめポイント']) sanitizedPoints++;
  }
  // 一時フラグ __manual を LOCAL_STORES から除去
  for (const s of stores) { delete s.__manual; }
  console.log(`サニタイゼーション: Instagram/写真URL=全件クリア / おすすめポイント=${sanitizedPoints}件自動生成パターンをクリア / 手動キュレーション${manualBypassed}件はバイパス`);

  // Instagram 検索URL バックフィル — 全店に Instagram検索 を付与（既存 TikTok検索/X検索 と同パターン）
  // エリアは複数連結（"栄ｷﾀ錦/伏見丸の内/..."）でクエリに含めると一致しないため、店名＋名古屋に固定
  let igBackfilled = 0;
  for (const s of stores) {
    if (!s['Instagram検索']) {
      const q = encodeURIComponent((s['店名'] || '') + ' 名古屋');
      s['Instagram検索'] = `https://www.instagram.com/explore/search/keyword/?q=${q}`;
      igBackfilled++;
    }
  }
  console.log(`Instagram検索URL: ${igBackfilled}件をバックフィル`);

  // Instagram 公式アカウントURL 事前解決の結果をマージ
  // scripts/resolve_instagram.js が data/instagram_resolved.json に書き出したキャッシュを読み込み、
  // ホットペッパーIDで一致した店の Instagram フィールドに公式プロフィールURLを焼き付ける。
  // index.html の instagramSearchUrl(r) が r['Instagram'] を最優先するため、render時に直リンとして使われる。
  const resolvedPath = path.join(__dirname, 'data/instagram_resolved.json');
  let igResolved = 0, igResolvedSkipped = 0;
  if (fs.existsSync(resolvedPath)) {
    try {
      const resolvedMap = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
      for (const s of stores) {
        const id = s['ホットペッパーID'];
        if (!id) continue;
        const entry = resolvedMap[id];
        if (!entry || !entry.instagram || entry.failed) continue;
        // Instagram フィールドに既に手動設定がある場合は尊重（上書きしない）
        if (s['Instagram'] && s['Instagram'].trim()) { igResolvedSkipped++; continue; }
        s['Instagram'] = entry.instagram;
        igResolved++;
      }
      console.log(`Instagram公式URL: ${igResolved}件をマージ（手動設定済み ${igResolvedSkipped}件はスキップ）`);
    } catch (e) {
      console.warn(`Instagram公式URLマージ失敗: ${e.message}`);
    }
  } else {
    console.log(`Instagram公式URL: ${resolvedPath} がないためマージスキップ（node scripts/resolve_instagram.js で生成）`);
  }

  // 話題店JSONをマージ（店名＋エリアで既存店舗にマッチングさせ、話題フラグを付与）
  const trendingPath = path.join(__dirname, 'data/trending_stores.json');
  let buzzApplied = 0, buzzMissing = [];
  if (fs.existsSync(trendingPath)) {
    try {
      const trendingRaw = JSON.parse(fs.readFileSync(trendingPath, 'utf8'));
      const buzzList = (trendingRaw.stores || []).filter(t => t['話題フラグ'] === true);
      const today = new Date().toISOString().slice(0, 10);
      for (const buzz of buzzList) {
        // 有効期限切れはスキップ
        if (buzz['有効期限'] && buzz['有効期限'] < today) continue;
        const hit = stores.find(s =>
          s['店名'] === buzz['店名'] &&
          (buzz['エリア'] ? s['エリア'] === buzz['エリア'] : true)
        );
        if (hit) {
          hit['話題フラグ'] = true;
          hit['トレンド情報源'] = buzz['トレンド情報源'] || [];
          hit['話題スコア'] = buzz['話題スコア'] || 0;
          hit['話題コメント'] = buzz['コメント'] || '';
          // おすすめポイントが空の場合のみ、trending_stores.json の手動キュレーション文で補完
          if (buzz['おすすめポイント'] && (!hit['おすすめポイント'] || !hit['おすすめポイント'].trim())) {
            hit['おすすめポイント'] = buzz['おすすめポイント'];
          }
          buzzApplied++;
        } else {
          buzzMissing.push(buzz['店名']);
        }
      }
      console.log(`話題フラグ付与: ${buzzApplied}件 / マッチ失敗: ${buzzMissing.length}件`);
      if (buzzMissing.length) {
        console.log('  マッチ失敗の店名（要確認）:', buzzMissing.slice(0, 10).join(' / '));
      }
    } catch (e) {
      console.error(`data/trending_stores.json の読み込み失敗: ${e.message}`);
    }
  } else {
    console.log('data/trending_stores.json なし（話題フラグスキップ）');
  }

  // 「今日の話題店」TOP5 を LOCAL_STORES に焼き込み（鮮度+多媒体露出のみで選定。Google評価不問）
  // 生成元: scripts/pick_daily_trending5.js → data/daily_trending5.json
  const dailyTrendingPath = path.join(__dirname, 'data/daily_trending5.json');
  let dailyTrendingDate = '';
  if (fs.existsSync(dailyTrendingPath)) {
    try {
      const dt = JSON.parse(fs.readFileSync(dailyTrendingPath, 'utf8'));
      dailyTrendingDate = dt.date || '';
      let dailyApplied = 0, dailyMissing = [];
      for (const pick of (dt.stores || [])) {
        const hit = stores.find(s =>
          s['店名'] === pick['店名'] &&
          (pick['エリア'] ? s['エリア'] === pick['エリア'] : true)
        );
        if (hit) {
          hit['今日の話題'] = true;
          hit['今日の話題順位'] = pick['順位'];
          hit['今日の話題鮮度'] = pick['鮮度日数'];
          hit['今日の話題媒体数'] = pick['媒体数'];
          hit['話題ハイライト'] = pick['話題ハイライト'] || '';
          dailyApplied++;
        } else {
          dailyMissing.push(pick['店名']);
        }
      }
      console.log(`今日の話題TOP5付与: ${dailyApplied}件 / マッチ失敗: ${dailyMissing.length}件 (date=${dailyTrendingDate})`);
      if (dailyMissing.length) {
        console.log('  マッチ失敗の店名（要確認）:', dailyMissing.join(' / '));
      }
    } catch (e) {
      console.error(`data/daily_trending5.json の読み込み失敗: ${e.message}`);
    }
  } else {
    console.log('data/daily_trending5.json なし（今日の話題TOP5スキップ）');
  }

  // 編集部ピックJSONをマージ（店名＋エリアで既存店舗にマッチングさせ、編集部フィールドを付与）
  const editorPicksPath = path.join(__dirname, 'data/editor_picks.json');
  if (fs.existsSync(editorPicksPath)) {
    try {
      const editorRaw = JSON.parse(fs.readFileSync(editorPicksPath, 'utf8'));
      const picks = editorRaw.stores || [];
      const today = new Date().toISOString().slice(0, 10);
      let epApplied = 0, epMissing = [];
      for (const p of picks) {
        // 有効期限切れはスキップ
        if (p['有効期限'] && p['有効期限'] < today) continue;
        const hit = stores.find(s =>
          s['店名'] === p['店名'] &&
          (p['エリア'] ? s['エリア'] === p['エリア'] : true)
        );
        if (hit) {
          if (p.editorReason) hit.editorReason = p.editorReason;
          // 空配列は無視し、後続の media_appearances 自動マージに委ねる
          if (p.mediaFeatures && p.mediaFeatures.length > 0) hit.mediaFeatures = p.mediaFeatures;
          if (p.insiderNote) hit.insiderNote = p.insiderNote;
          if (p.visitStatus) hit.visitStatus = p.visitStatus;
          epApplied++;
        } else {
          epMissing.push(p['店名']);
        }
      }
      console.log(`編集部ピック付与: ${epApplied}件 / マッチ失敗: ${epMissing.length}件`);
      if (epMissing.length) {
        console.log('  マッチ失敗の店名（要確認）:', epMissing.slice(0, 10).join(' / '));
      }
    } catch (e) {
      console.error(`data/editor_picks.json の読み込み失敗: ${e.message}`);
    }
  } else {
    console.log('data/editor_picks.json なし（編集部ピックスキップ）');
  }

  // ─── media_appearances.json をマージ（S4 RSS 自動検出・ISSUE-048 自動取得） ──────
  // scripts/fetch_media_appearances.js が週次で各メディア RSS を取得し蓄積したキャッシュ。
  // editor_picks.json の mediaFeatures（手動）と合わせて、全店舗に掲載情報を付与する。
  const mediaAppPath = path.join(__dirname, 'data', 'media_appearances.json');
  if (fs.existsSync(mediaAppPath)) {
    try {
      const mediaAppRaw = JSON.parse(fs.readFileSync(mediaAppPath, 'utf8'));
      delete mediaAppRaw._meta;
      let mediaAppMerged = 0;
      for (const s of stores) {
        const hpId = s['ホットペッパーID'];
        const nameKey = `_manual_${s['店名']}_${s['エリア'] || ''}`;
        const autoApps = mediaAppRaw[hpId] || mediaAppRaw[nameKey] || [];
        if (autoApps.length === 0) continue;
        const existing = Array.isArray(s.mediaFeatures) ? s.mediaFeatures : [];
        const existingUrls = new Set(existing.map(m => m.url).filter(Boolean));
        const newItems = autoApps.filter(a => !existingUrls.has(a.url));
        if (newItems.length > 0 || existing.length === 0) {
          s.mediaFeatures = [...existing, ...newItems];
          mediaAppMerged++;
        }
      }
      console.log(`メディア掲載RSS自動マージ: ${mediaAppMerged}店舗に掲載情報を付与`);
    } catch (e) {
      console.warn(`data/media_appearances.json の読み込み失敗: ${e.message}`);
    }
  } else {
    console.log('data/media_appearances.json なし（S4 は手動設定分のみ・scripts/fetch_media_appearances.js で生成）');
  }

  // おすすめポイントJSONをマージ（HP ID → 店名 の順でマッチ、空欄の場合のみ上書き）
  const recoPath = path.join(__dirname, 'data/recommendations.json');
  if (fs.existsSync(recoPath)) {
    try {
      const recoMap = JSON.parse(fs.readFileSync(recoPath, 'utf8'));
      let recoApplied = 0;
      for (const store of stores) {
        if (store['おすすめポイント'] && store['おすすめポイント'].trim()) continue;
        const point = recoMap[store['ホットペッパーID']] || recoMap[store['店名']];
        if (point) { store['おすすめポイント'] = point; recoApplied++; }
      }
      console.log(`おすすめポイント補完: ${recoApplied}件`);
    } catch (e) {
      console.error(`data/recommendations.json の読み込み失敗: ${e.message}`);
    }
  }

  // 業界人レビューJSONをマージ（店名+エリア または ホットペッパーID でマッチ、insiderReviews 配列を付与）
  const insiderReviewsPath = path.join(__dirname, 'data/insider_reviews.json');
  if (fs.existsSync(insiderReviewsPath)) {
    try {
      const irRaw = JSON.parse(fs.readFileSync(insiderReviewsPath, 'utf8'));
      const entries = irRaw.stores || [];
      let irApplied = 0, irReviewsTotal = 0, irMissing = [];
      for (const entry of entries) {
        const hpId = entry['ホットペッパーID'];
        let hit = null;
        if (hpId) hit = stores.find(s => s['ホットペッパーID'] === hpId);
        if (!hit) {
          hit = stores.find(s =>
            s['店名'] === entry['店名'] &&
            (entry['エリア'] ? s['エリア'] === entry['エリア'] : true)
          );
        }
        if (hit) {
          const approved = (entry.reviews || []).filter(rv => rv.approved === true);
          if (approved.length) {
            hit.insiderReviews = (hit.insiderReviews || []).concat(approved);
            hit.insiderReviewCount = hit.insiderReviews.length;
            irApplied++;
            irReviewsTotal += approved.length;
          }
        } else {
          irMissing.push(entry['店名']);
        }
      }
      console.log(`業界人レビュー付与: ${irApplied}店 / ${irReviewsTotal}件 / マッチ失敗: ${irMissing.length}件`);
      if (irMissing.length) {
        console.log('  マッチ失敗の店名（要確認）:', irMissing.slice(0, 10).join(' / '));
      }
    } catch (e) {
      console.error(`data/insider_reviews.json の読み込み失敗: ${e.message}`);
    }
  } else {
    console.log('data/insider_reviews.json なし（業界人レビュースキップ）');
  }

  // ─── Google Places API キャッシュをマージ（data/places_resolved.json） ─────
  // ISSUE-048 Step 2: scripts/fetch_places.js が月次で取得した公式 API 結果を
  // LOCAL_STORES に反映する。rating と user_ratings_total を公式値で上書きし、
  // スコア信頼度の S1・S2 シグナルを正規化する。
  // business_status が CLOSED_PERMANENTLY の店は最終リストから除外。
  // 2026-08-20（ISSUE-104）: ホットペッパーIDが無い手動キュレーション店も
  // placesKey()（店名+エリア）でキャッシュを引けるようにした（fetch_places.js と同じキー）。
  const placesPath = path.join(__dirname, 'data', 'places_resolved.json');
  let placesApplied = 0, placesClosed = 0, placesNoMatch = 0, placesRejected = 0;
  // 紐付けを却下した店のキー。口コミの時系列・指紋（places_history）も別の店のものなので使わない（P-142）
  const placesRejectedKeys = new Set();
  if (fs.existsSync(placesPath)) {
    try {
      const placesCache = JSON.parse(fs.readFileSync(placesPath, 'utf8'));
      // 後ろから削除するため逆順ループ
      for (let i = stores.length - 1; i >= 0; i--) {
        const s = stores[i];
        if (!s['店名']) continue;
        const id = placesKey(s);
        const entry = placesCache[id];
        if (!entry) { placesNoMatch++; continue; }
        if (entry.notFound || entry.error) { placesNoMatch++; continue; }
        if (entry.rejected) { placesRejected++; placesRejectedKeys.add(id); continue; }
        // 閉店確定店は LOCAL_STORES から除外
        if (entry.business_status === 'CLOSED_PERMANENTLY') {
          console.log(`  [Places] ${s['店名']}（${id}）: business_status=CLOSED_PERMANENTLY のため除外`);
          stores.splice(i, 1);
          placesClosed++;
          continue;
        }
        // 公式 API 値で Google評価 と 口コミ数 を上書き
        if (typeof entry.rating === 'number') s['Google評価'] = String(entry.rating);
        if (typeof entry.user_ratings_total === 'number') s['口コミ数'] = String(entry.user_ratings_total);
        if (entry.business_status) s['営業ステータス'] = entry.business_status;
        if (entry.placeId) s['placeId'] = entry.placeId;
        placesApplied++;
      }
      console.log(`Places API マージ: 適用=${placesApplied} / 閉店除外=${placesClosed} / 住所却下=${placesRejected} / マッチなし=${placesNoMatch}`);
    } catch (e) {
      console.error(`data/places_resolved.json の読み込み失敗: ${e.message}`);
    }
  } else {
    console.log('data/places_resolved.json なし（Places API マージスキップ・scripts/fetch_places.js で生成）');
  }

  // ─── 検証済み閉店リスト（data/closed_stores.json）で最終除外 ─────
  // Places が OPERATIONAL を返していても（キャッシュ遅延・別支店取り違え）、公式サイト・
  // 食べログ掲載保留・一次報道で閉店を確認できた店を確実に落とす最後の砦。
  // CLAUDE.md「架空店ブロック / 実在検証ゲート」＋制約7（信頼毀損の禁止）対応。
  const closedPath = path.join(__dirname, 'data', 'closed_stores.json');
  if (fs.existsSync(closedPath)) {
    try {
      const closedRaw = JSON.parse(fs.readFileSync(closedPath, 'utf8'));
      const closedList = (closedRaw.stores || []).filter(c => c && c['店名']);
      const nrm = (v) => String(v || '').normalize('NFKC').replace(/[\s　]/g, '').toLowerCase();
      const tabelogId = (s) => {
        const m = String(s['食べログURL'] || '').match(/(\d{6,})\/?$/);
        return m ? m[1] : '';
      };
      let closedExcluded = 0;
      for (let i = stores.length - 1; i >= 0; i--) {
        const s = stores[i];
        const hit = closedList.find(c => {
          if (c['ホットペッパーID'] && s['ホットペッパーID'] && c['ホットペッパーID'] === s['ホットペッパーID']) return true;
          if (c['食べログID'] && tabelogId(s) && c['食べログID'] === tabelogId(s)) return true;
          if (nrm(c['店名']) && nrm(c['店名']) === nrm(s['店名'])) {
            // エリア指定があれば一致を要求（同名別店の誤除外を防ぐ）
            if (c['エリア']) return nrm(c['エリア']) === nrm(s['エリア']);
            return true;
          }
          return false;
        });
        if (hit) {
          console.log(`  [Closed] ${s['店名']}（${s['エリア'] || ''}）: 検証済み閉店リストにより除外（${hit['理由'] || ''}）`);
          stores.splice(i, 1);
          closedExcluded++;
        }
      }
      console.log(`検証済み閉店リスト除外: ${closedExcluded}件 / 登録 ${closedList.length}件`);
    } catch (e) {
      console.error(`data/closed_stores.json の読み込み失敗: ${e.message}`);
    }
  }

  // ─── アクセス文の訂正（data/access_corrections.json・SEO-119）─────
  // ホットペッパー側のアクセス文が誤っている名古屋の店（一次情報で所在地を確認済み）を、
  // 確かめた文か空欄に差し替える。取り込み元が直れば自動で当たらなくなる。
  try {
    const corrected = require('./scripts/lib/access_corrections').applyAccessCorrections(stores);
    if (corrected) console.log(`アクセス文の訂正: ${corrected}件（data/access_corrections.json）`);
  } catch (e) {
    console.error(`data/access_corrections.json の適用失敗: ${e.message}`);
  }

  // ─── ISSUE-132: 同じ店の重複レコードを1枚に統合 ─────
  // 手動キュレーション店（エリア＝名古屋市◯◯区）と Hot Pepper 由来店（エリア＝名駅 等）は
  // 上の突合キー（ホットペッパーID／店名＋エリア）では同一店と判定できず、同じ店が2枚の
  // カードで並ぶ（片方だけ食べログURLを持つ等）。placeId が確定するこの位置で、
  // 検証できる事実だけ（店名完全一致 / placeId一致＋namesMatch、区・placeId・HotPepperID の
  // 食い違いが無いこと）で同一と確認できた組だけを統合する。確認できない組は残す（取り繕わない）。
  // 判定と統合は scripts/lib/store_dedup.js の1本（tests/store_dedup.test.js）。
  // 消えるカードの stores/<slug>.html は削除しない（gen-store-pages.js の孤児検出に乗るだけ）。
  // 統合ペアは data/store_merge_pairs.json に記録する（後日のリダイレクト等の材料）。
  {
    const { dedupeStores, loadPrevKept } = require('./scripts/lib/store_dedup');
    let slugOf = () => '';
    try { slugOf = require('./gen-store-pages.js').toSlug; } catch (_) { /* slug 記録なしで継続 */ }
    // P-265: 前回の統合で残したレコードを今回も残す。残す側が日ごとに入れ替わると、現役の店舗ページと
    // 誘導ページが入れ替わって URL が揺れる（2026-10-11 に4組が一度に入れ替わった）。この下で
    // data/store_merge_pairs.json を書き換えるので、読むのは統合の前。
    // #3024: 区の判定に使う住所を、統合の前に補う（後段の補完を待つと統合が漏れる）
    try {
      const places = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'places_resolved.json'), 'utf8'));
      console.log(`重複統合の判定用の住所の補完: ${require('./scripts/lib/store_dedup').fillAddressForDedup(stores, places)}店`);
    } catch (e) {
      console.error(`重複統合の判定用の住所の補完をスキップ: ${e.message}`);
    }
    const dd = dedupeStores(stores, {
      slugOf: (s) => { try { return slugOf(s) || ''; } catch (_) { return ''; } },
      prevKept: loadPrevKept(),
    });
    const before = stores.length;
    stores.length = 0;
    stores.push(...dd.stores);
    const absorbedCount = before - stores.length;
    console.log(`重複統合（ISSUE-132）: ${dd.merged.length}組を統合（${absorbedCount}件を吸収） / 同一と確認できず残した組: ${dd.skipped.length}`);
    if (dd.unresolved && dd.unresolved.length) console.warn(`  ⚠ オーナー確認済みペア（data/store_merge_confirmed.json）のうち ${dd.unresolved.length}組は店舗を1件に特定できず未統合（掲載終了・店名変更の可能性）`);
    // キー無しビルド（Hot Pepper 未取得）では店舗集合が縮小しているため記録を上書きしない
    if (hpShops.length > 0) {
      const mergePairsPath = path.join(__dirname, 'data', 'store_merge_pairs.json');
      fs.writeFileSync(mergePairsPath, JSON.stringify({
        _note: 'ISSUE-132: build.js が統合した重複レコードの記録（scripts/lib/store_dedup.js）。absorbed 側の stores/<slug>.html は削除していない',
        mergedCount: dd.merged.length,
        absorbedCount,
        skippedCount: dd.skipped.length,
        merged: dd.merged,
        skipped: dd.skipped,
      }, null, 2) + '\n', 'utf8');
    } else {
      console.log('  Hot Pepper 未取得のため data/store_merge_pairs.json は更新しません');
    }
  }

  // ─── 電話ボタンを出してよい店の判定（I-36 / P-273）─────
  // 電話番号はデータに持たない（Google の規約で保存できない）。押したときに placeId で Google から取るので、
  // placeId の紐付けが掲載の店と合うと確かめられた店にだけ「電話確認」の欄を持たせる（トップと店舗ページが見る）。
  // 重複統合の後に行う（残った側のレコードで判定する）。判定は scripts/lib/phone_link.js の1本
  // （住所を compareJpAddress()、住所で比べられない店だけ店名を namesMatch()）。placeId は消さない。
  // そのうえで、紐付けの状態（scripts/lib/place_binding.js・data/place_binding_policy.json）が不一致か、
  // 許していない要確認の帯の店は出さない（MEO-004・オーナーの判断 2=A・2026-10-15）。
  try {
    const placesForPhone = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'places_resolved.json'), 'utf8'));
    const phoneCounts = require('./scripts/lib/phone_link').annotatePhoneLinks(stores, placesForPhone);
    const phoneOk = phoneCounts['address-same'] + phoneCounts['address-unknown-name-ok'];
    console.log(`電話ボタンの判定（I-36）: 出す ${phoneOk}店（住所 ${phoneCounts['address-same']} / 店名 ${phoneCounts['address-unknown-name-ok']}）`
      + ` / 出さない 住所が別の場所 ${phoneCounts['address-different']}・店名も合わない ${phoneCounts['address-unknown-name-ng']}・記録なし ${phoneCounts['no-record']}・紐付け却下 ${phoneCounts['rejected']}・placeId なし ${phoneCounts['no-place-id']}`
      + ` / 紐付けの状態で止めた（MEO-004） 不一致 ${phoneCounts['binding-mismatch']}・要確認 ${phoneCounts['binding-review']}・スイッチ ${phoneCounts['switched-off']}`);
  } catch (e) {
    console.error(`電話ボタンの判定をスキップ（data/places_resolved.json を読めません）: ${e.message}`);
  }

  // ─── 地図リンクに place_id を付けてよい店の判定（MEO-005 の B2）─────
  // 地図リンクは Google の公式の形（api=1・店名＋住所）で、トップと店舗ページが scripts/lib/map_link.js の nbMapUrl を使う。
  // place_id を付けると Google はその店を開くので、紐付けが確認済みの店（data/place_binding_policy.json の features.map）
  // にだけ「地図確認」の欄を持たせる。欄が無い店も、地図リンクは店名＋住所の検索で出す
  try {
    const placesForMap = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'places_resolved.json'), 'utf8'));
    const mapCounts = require('./scripts/lib/map_link').annotateMapLinks(stores, placesForMap);
    const rest = Object.entries(mapCounts).filter(([k]) => k !== 'ok').map(([k, v]) => `${k} ${v}`).join('・') || 'なし';
    console.log(`地図リンクの place_id（MEO-005）: 付ける ${mapCounts.ok}店 / 付けない（店名＋住所の検索） ${rest}`);
  } catch (e) {
    console.error(`地図リンクの place_id の判定をスキップ（data/places_resolved.json を読めません）: ${e.message}`);
  }

  // ─── 話題店などに欠けていた住所を Places のキャッシュから補う ─────
  // 紐付けが確認できた店だけ（電話確認・地図確認の後に行う）。詳細は scripts/lib/store_detail_backfill.js
  try {
    const placesForDetail = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'places_resolved.json'), 'utf8'));
    const bf = require('./scripts/lib/store_detail_backfill').backfillStoreDetails(stores, placesForDetail);
    console.log(`店の詳細の補完: 住所 ${bf.address}店（紐付け未確認で見送り ${bf.skipped}）`);
  } catch (e) {
    console.error(`店の詳細の補完をスキップ: ${e.message}`);
  }

  // ─── 話題店の営業時間・定休日・ホットペッパーのページ（ID は入れない）─────
  // data/hotpepper_trending_details.json は scripts/enrich_hotpepper_details.js が CI で書く。
  try {
    const hpDetails = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'hotpepper_trending_details.json'), 'utf8'));
    const n = require('./scripts/lib/hotpepper_trending_merge').mergeHotpepperTrending(stores, hpDetails);
    console.log(`話題店のホットペッパー情報: ${n}店`);
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(`話題店のホットペッパー情報をスキップ: ${e.message}`);
  }

  // ─── Google の評価・口コミ信頼度を出してよい店の判定（MEO-003・オーナーの判断 3=A・2026-10-15）─────
  // 紐付けた Google の店舗情報が別の店かもしれない店では、評価・口コミ数・口コミ信頼度が別の店の数字になる。
  // 紐付けの状態が不一致か、data/place_binding_policy.json の rating / trust が許していない要確認の帯の店は、
  // Google評価・口コミ数を消し、口コミの時系列・指紋（places_history）も使わず、口コミ信頼度を付けない。
  // 帯ごとの扱いは、帯ごとに 30 組を確かめた標本で、別の店が 1 割以上だった帯を出さないと決めた（判断の記録 0046）。
  // 紐付けの無い店は触らない。トレンドスコアと口コミ信頼度より前に行う（別の店の評価で並べ替え・採点しない）。
  let trustBlockedKeys = new Set();
  try {
    const placesForRating = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'places_resolved.json'), 'utf8'));
    const gate = require('./scripts/lib/place_binding').applyRatingGate(stores, placesForRating);
    for (const k of gate.ratingBlocked) placesRejectedKeys.add(k);
    trustBlockedKeys = gate.trustBlocked;
    const fmt = (m) => Object.entries(m).map(([k, v]) => `${k} ${v}`).join('・') || 'なし';
    console.log(`Google の評価の判定（MEO-003）: 評価を消した ${fmt(gate.counts.rating)}（紐付けの状態で止めた店 ${gate.ratingBlocked.size}）`
      + ` / 口コミ信頼度を付けない ${gate.trustBlocked.size}店（${fmt(gate.counts.trust)}）`);
  } catch (e) {
    console.error(`Google の評価の判定をスキップ（data/places_resolved.json を読めません）: ${e.message}`);
  }

  // トレンドスコア算出
  const newHpIds =new Set(newStores.map(s => s['ホットペッパーID']).filter(Boolean));
  let trendHot = 0, trendRising = 0, trendWarm = 0;
  for (const s of stores) {
    const isNew = newHpIds.has(s['ホットペッパーID']);
    const score = calcTrendScore(s, isNew);
    s['トレンドスコア'] = String(score);
    s['トレンドラベル'] = getTrendLabel(score);
    if (score >= 80) trendHot++;
    else if (score >= 60) trendRising++;
    else if (score >= 40) trendWarm++;
  }
  console.log(`トレンドスコア: 🔥話題沸騰=${trendHot} / 📈注目上昇中=${trendRising} / ✨じわじわ人気=${trendWarm}`);

  // ─── places_history.json を読み込み（ISSUE-049 S7・S8 シグナル用） ─────
  // scripts/fetch_places.js --refresh が週次で蓄積する Google Places API 履歴。
  // S7: レビュー時系列健全性、S8: 評価分布の自然性 の算出に使用。
  // ファイルがない場合は中立スコアで計算（初月対応）。
  let placesHistory = {};
  const placesHistoryPath = path.join(__dirname, 'data', 'places_history.json');
  if (fs.existsSync(placesHistoryPath)) {
    try {
      placesHistory = JSON.parse(fs.readFileSync(placesHistoryPath, 'utf8'));
      console.log(`places_history.json: ${Object.keys(placesHistory).length}件分の月次履歴を読込`);
    } catch (e) {
      console.warn(`places_history.json の読み込み失敗: ${e.message}（中立スコアで継続）`);
      placesHistory = {};
    }
  } else {
    console.log('places_history.json なし（S7/S8 は中立スコアで算出）');
  }

  // ─── 口コミ信頼度の算出（scoreVersion 2.2） ──────
  // 10 軸の内部合成点 crossCheckScore を全店に付与し、内部フラグは
  // data/cross_check_flags.json に分離保存（Inspector 月次レビュー用・公開しない）。
  // 消費者に見せる reviewTrust（段階 SS〜D・0-100・検証カバー率・取得日）は
  // trust_display.evaluate() が観測できた検証項目だけで算出する。
  // 2026-08-21（scoreVersion 2.2）: v2.1 の S1〜S8 は無変更のまま、S7d（投稿タイミング
  // 短期集中検出）・S9（クロス店舗レビュー指紋照合）を加算専用の軸として追加。
  // S9 は全店共通の指紋インデックス（places_history.json 全体を一括スキャン）が必要なため、
  // per-store ループの前に一度だけ構築する（scripts/lib/review_fingerprint.js）。
  const fingerprintIndex = buildFingerprintIndex(placesHistory);
  const crossCheckFlagList = [];
  const ccDist = { t90: 0, t70: 0, t50: 0, lt50: 0 };
  const rtDist = {};
  const reviewTrustFullById = new Map();
  const trustBuildDate = new Date().toISOString().slice(0, 10);
  let ccTotal = 0;
  for (const s of stores) {
    // 2026-08-20（ISSUE-104）: ホットペッパーID非保有店も placesKey() で履歴を引く
    const key = s['店名'] ? placesKey(s) : '';
    const historyEntry = key && !placesRejectedKeys.has(key) && placesHistory[key] ? placesHistory[key] : null;
    const fingerprintResult = key ? evaluateStoreFingerprint(key, historyEntry, fingerprintIndex) : null;
    const result = computeCrossCheckScore(s, historyEntry, fingerprintResult);
    s['crossCheckScore'] = result.crossCheckScore;
    s['crossCheckBreakdown'] = result.crossCheckBreakdown;
    s['crossCheckScoreVersion'] = result.crossCheckScoreVersion;
    const rtFull = trustDisplay.evaluate(s, result, {
      lastChecked: trustDisplay.lastCheckedFrom(historyEntry, trustBuildDate)
    });
    if (key && trustBlockedKeys.has(key)) {
      // 紐付けの状態で口コミ信頼度を出さない店（MEO-003）。札も内訳も要素ごと出ない
      delete s['reviewTrust'];
      rtDist['非表示（紐付け）'] = (rtDist['非表示（紐付け）'] || 0) + 1;
    } else {
      s['reviewTrust'] = trustDisplay.toSlim(rtFull);
      if (key) reviewTrustFullById.set(key, trustDisplay.toCompact(rtFull));
      rtDist[rtFull.tier] = (rtDist[rtFull.tier] || 0) + 1;
    }
    if (Object.keys(result.crossCheckFlags).length > 0) {
      crossCheckFlagList.push({
        '店名': s['店名'],
        'エリア': s['エリア'],
        'ホットペッパーID': s['ホットペッパーID'] || '',
        'crossCheckScore': result.crossCheckScore,
        'flags': result.crossCheckFlags,
        'rating': parseFloat(s['Google評価']) || 0,
        'reviewCount': parseInt(s['口コミ数']) || 0,
        '食べログURL': s['食べログURL'] || ''
      });
    }
    ccTotal += result.crossCheckScore;
    if (result.crossCheckScore >= 90) ccDist.t90++;
    else if (result.crossCheckScore >= 70) ccDist.t70++;
    else if (result.crossCheckScore >= 50) ccDist.t50++;
    else ccDist.lt50++;
  }
  const ccAvg = stores.length ? (ccTotal / stores.length).toFixed(1) : '0';
  console.log(`内部合成点 crossCheckScore: 平均=${ccAvg} / T90+=${ccDist.t90} / T70-89=${ccDist.t70} / T50-69=${ccDist.t50} / <50=${ccDist.lt50}`);
  console.log(`口コミ信頼度（公開・SS〜D）: ${['SS','A','B','C','D','—'].map(t => `${t}=${rtDist[t] || 0}`).join(' / ')}`);
  console.log(`内部フラグ（Inspector 月次レビュー用）: ${crossCheckFlagList.length}件`);
  // 内部フラグを data/cross_check_flags.json に書き出す（公開しない・Inspector のみ参照）
  // ISSUE-087: 店舗数ABORTガードより前に書き終わるため、ABORT時に巻き戻せるよう
  // 書き込み前の内容を退避しておく（data/stores.json と同じパターン）
  const flagsPath = path.join(__dirname, 'data', 'cross_check_flags.json');
  let _prevFlagsContent = null;
  if (fs.existsSync(flagsPath)) {
    try { _prevFlagsContent = fs.readFileSync(flagsPath, 'utf8'); } catch (_) { /* ignore */ }
  }
  try {
    fs.writeFileSync(flagsPath, JSON.stringify({
      generatedAt: new Date().toISOString(),
      version: '1.0',
      total: crossCheckFlagList.length,
      flags: crossCheckFlagList
    }, null, 2), 'utf8');
    console.log(`data/cross_check_flags.json 書き込み完了`);
  } catch (e) {
    console.warn(`cross_check_flags.json 書き込み失敗: ${e.message}`);
  }

  // ─── GA4 グローバル閲覧数をマージ（data/view_counts.json） ─────────────────
  // scripts/fetch_ga4_views.js が GA4 の modal_open イベントを店舗別に集計したもの。
  // ファイルが無い・空なら閲覧数 0 で進める（ランキングは隠れる）。
  const viewCountsPath = path.join(__dirname, 'data', 'view_counts.json');
  let viewCountsMerged = 0;
  if (fs.existsSync(viewCountsPath)) {
    try {
      const vc = JSON.parse(fs.readFileSync(viewCountsPath, 'utf8'));
      const counts = vc.counts || {};
      for (const s of stores) {
        const c = counts[s['店名']];
        if (typeof c === 'number' && c > 0) {
          s['閲覧数'] = c;
          viewCountsMerged++;
        }
      }
      console.log(`GA4 閲覧数: ${viewCountsMerged}店舗にマージ（集計期間 ${vc.lookbackDays || '?'}日 / 合計 ${vc.totalEvents || 0} イベント）`);
    } catch (e) {
      console.error(`data/view_counts.json の読み込み失敗: ${e.message}`);
    }
  } else {
    console.log('data/view_counts.json なし（GA4 閲覧数マージスキップ）');
  }

  // ─── 座標データのマージ（Tier 1: エリア重心 → Tier 2: 個別店舗座標で上書き） ─────
  // 有料 API を使わず、エリア重心（手動定義・data/area_centroids.json）で全店カバー。
  // OSM Nominatim で個別店舗座標が取得できれば store_coordinates.json で上書き（精度向上）。
  const centroidsPath = path.join(__dirname, 'data', 'area_centroids.json');
  const storeCoordsPath = path.join(__dirname, 'data', 'store_coordinates.json');
  let centroids = {};
  let storeCoords = {};
  if (fs.existsSync(centroidsPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(centroidsPath, 'utf8'));
      centroids = raw.centroids || raw;
    } catch (e) {
      console.warn(`area_centroids.json 読み込み失敗: ${e.message}`);
    }
  }
  if (fs.existsSync(storeCoordsPath)) {
    try {
      storeCoords = JSON.parse(fs.readFileSync(storeCoordsPath, 'utf8'));
    } catch (e) {
      console.warn(`store_coordinates.json 読み込み失敗: ${e.message}`);
    }
  }
  let coordTier1 = 0, coordTier2 = 0;
  for (const s of stores) {
    // Tier 1: エリア重心
    const c = centroids[s['エリア']];
    if (c && Number.isFinite(c.lat) && Number.isFinite(c.lng)) {
      s['緯度'] = String(c.lat);
      s['経度'] = String(c.lng);
      s['座標精度'] = 'area';
      coordTier1++;
    }
    // Tier 2: 個別店舗座標で上書き
    const key = s['ホットペッパーID'] || (s['店名'] + '|' + s['エリア']);
    const ec = storeCoords[key];
    if (ec && Number.isFinite(ec.lat) && Number.isFinite(ec.lng)) {
      s['緯度'] = String(ec.lat);
      s['経度'] = String(ec.lng);
      s['座標精度'] = 'exact';
      coordTier2++;
    }
  }
  console.log(`座標マージ: Tier1(エリア) ${coordTier1} / Tier2(個別) ${coordTier2} / 全 ${stores.length}店`);

  if (rejected.length > 0 && rejected.length <= 30) {
    console.log('除外された店舗（最大30件）:');
    rejected.slice(0, 30).forEach(s => {
      console.log(`  - ${s['店名']} | アクセス:${(s['アクセス']||'').slice(0,40)}`);
    });
  } else if (rejected.length > 30) {
    console.log(`除外された店舗（先頭5件のみ表示）:`);
    rejected.slice(0, 5).forEach(s => {
      console.log(`  - ${s['店名']} | アクセス:${(s['アクセス']||'').slice(0,40)}`);
    });
  }
  console.log(`最終: ${stores.length}件`);

  // ISSUE-046: タグが空のストアに自動タグを付与（HP-only ストア対応）
  let autoTagCount = 0;
  for (const s of stores) {
    if (!s['タグ'] || !s['タグ'].trim()) {
      s['タグ'] = genreToAutoTags(s);
      if (s['タグ']) autoTagCount++;
    }
  }
  console.log(`自動タグ付与: ${autoTagCount}件（タグなし → ジャンル/価格帯ベース）`);

  // SEO-106: 店舗 → 掲載特集の逆引き（DB→特集の一方通行を閉じる）。
  // audit_feature_stores.js と同じ判定器（scripts/lib/feature_store_match.js）を、
  // 今回のビルドで確定した stores（この後 data/stores.json として永続化される配列）に対して使う。
  // 対応が取れた店だけに 掲載特集 を付与し（取り繕わない）、2本以上は表示側で「ほか◯本」に丸める。
  const featureStoreMap = buildFeatureStoreMap(stores);
  let featureLabelCount = 0;
  for (const s of stores) {
    const feats = featureStoreMap.get(s);
    if (feats && feats.length) {
      s['掲載特集'] = feats;
      featureLabelCount++;
    }
  }
  console.log(`掲載特集ラベル付与: ${featureLabelCount}店（特集68本の掲載店を逆引き・SEO-106）`);

  // 1. LOCAL_STORESを全店舗データで置き換え
  //    ISSUE-015-P1: 出力時に不要フィールド・空値を除去して serialize 量を削減
  let html = fs.readFileSync(HTML, 'utf8');
  const slimStores = stores.map(slimStoreForOutput);

  // ─── ISSUE-015-P2: crossCheckBreakdown を外部化（data/crosscheck.json） ─────
  // モーダル展開時のみ必要な breakdown を index.html から切り出し、
  // placesKey()（ホットペッパーID優先・無ければ店名+エリア）をキーにした map として書き出す。
  // index.html は初回モーダル展開時にこれを fetch して描画する（遅延ロード）。出力するシグナルは
  // CC_BREAKDOWN_OUTPUT_KEYS 全 8 種（モーダルの描画対象と一致）。
  const crossCheckMap = {};
  let ccExported = 0;
  for (const s of stores) {
    const id = s['店名'] ? placesKey(s) : '';
    const bd = s['crossCheckBreakdown'];
    if (!id || !bd || typeof bd !== 'object') continue;
    // 口コミ信頼度を出さない店（MEO-003）の内訳は公開の JSON にも書かない
    if (trustBlockedKeys.has(id)) continue;
    const slim = slimCrossCheckBreakdown(bd);
    if (slim && Object.keys(slim).length > 0) {
      // 口コミ信頼度（段階・見出し・検証カバー率）を同梱。reason 本文は軸側を参照（サイズ抑制）
      const rt = reviewTrustFullById.get(id);
      if (rt) slim.reviewTrust = rt;
      crossCheckMap[id] = slim; ccExported++;
    }
  }
  const crossCheckPath = path.join(__dirname, 'data', 'crosscheck.json');
  // ISSUE-087: こちらも店舗数ABORTガードより前に書き終わるため、書き込み前の内容を退避
  let _prevCrossCheckContent = null;
  if (fs.existsSync(crossCheckPath)) {
    try { _prevCrossCheckContent = fs.readFileSync(crossCheckPath, 'utf8'); } catch (_) { /* ignore */ }
  }
  fs.writeFileSync(crossCheckPath, JSON.stringify(crossCheckMap), 'utf8');
  console.log(`crosscheck 外部化: ${ccExported}件 → data/crosscheck.json (${(fs.statSync(crossCheckPath).size/1024/1024).toFixed(2)}MB)`);
  // ───────────────────────────────────────────────────────────────────────────

  // ─── キャッシュからInstagram/食べログURLをマージ ─────────────────────────
  // resolve_instagram.js / resolve_tabelog.js で事前解決したURLをビルド時に焼き付ける
  // （build.js は毎回 Instagram/食べログURLをクリアするため、キャッシュから復元する）
  const igCachePath = path.join(__dirname, 'data', 'instagram_resolved.json');
  const tblCachePath = path.join(__dirname, 'data', 'tabelog_resolved.json');
  let igMerged = 0, tblMerged = 0;
  if (fs.existsSync(igCachePath)) {
    try {
      const igCache = JSON.parse(fs.readFileSync(igCachePath, 'utf8'));
      for (const s of slimStores) {
        const id = s['ホットペッパーID'];
        if (!id || s['Instagram']) continue; // IDなし or 手動設定済みはスキップ
        const entry = igCache[id];
        if (entry && entry.instagram && !entry.failed) {
          s['Instagram'] = entry.instagram;
          igMerged++;
        }
      }
      console.log(`Instagram URLマージ: ${igMerged}件`);
    } catch (e) {
      console.warn(`instagram_resolved.json マージ失敗: ${e.message}`);
    }
  }
  if (fs.existsSync(tblCachePath)) {
    try {
      const tblCache = JSON.parse(fs.readFileSync(tblCachePath, 'utf8'));
      for (const s of slimStores) {
        const id = s['ホットペッパーID'];
        if (!id || s['食べログURL']) continue; // IDなし or 手動設定済みはスキップ
        const entry = tblCache[id];
        if (entry && entry.tabelog && !entry.failed) {
          s['食べログURL'] = entry.tabelog;
          tblMerged++;
        }
      }
      console.log(`食べログURLマージ: ${tblMerged}件`);
    } catch (e) {
      console.warn(`tabelog_resolved.json マージ失敗: ${e.message}`);
    }
  }

  // ─── 外部リンク台帳（data/external_links_dead.json）の反映（Ondine #3756）───
  // ホットペッパーの掲載終了は閉店とは限らないので、店は残して開けない予約ボタンだけ出さない。
  // ホットペッパーID は店のページ名・重複排除・計測の鍵なので触らない。キャッシュの埋め戻しより後に置く。
  {
    const { isDeadHotpepper, isDeadUrl } = require('./scripts/lib/dead_links.js');
    const { noNetReserve } = require('./scripts/lib/net_reserve.js');
    let hpDead = 0, tbDead = 0, hpNoNet = 0;
    for (const s of slimStores) {
      if (isDeadHotpepper(s['ホットペッパーID'])) { s['ホットペッパー掲載終了'] = '1'; hpDead++; }
      else delete s['ホットペッパー掲載終了'];
      // ネット予約を受けない店は、トップのボタンを「ホットペッパーで見る」にする（Ondine #4223）
      if (noNetReserve(s['ホットペッパーID'])) { s['ネット予約なし'] = '1'; hpNoNet++; }
      else delete s['ネット予約なし'];
      if (s['食べログURL'] && isDeadUrl(s['食べログURL'])) { s['食べログURL'] = ''; tbDead++; }
    }
    console.log(`外部リンク台帳: ホットペッパー掲載終了 ${hpDead}件 / 食べログ切れ ${tbDead}件を非表示 / ネット予約なし ${hpNoNet}件`);
  }

  // Instagram 投稿URL キャッシュ（data/instagram_posts.json）をマージ
  // scripts/fetch_ig_posts_resolved.js が HP ID → postUrl を書き込む
  // Sheets S列（sanitize後も残る）を優先し、未設定の店舗にのみ補完する
  const igPostsCachePath = path.join(__dirname, 'data', 'instagram_posts.json');
  let igPostsMerged = 0;
  if (fs.existsSync(igPostsCachePath)) {
    try {
      const igPostsCache = JSON.parse(fs.readFileSync(igPostsCachePath, 'utf8'));
      for (const s of slimStores) {
        const id = s['ホットペッパーID'];
        if (!id || s['Instagram投稿URL']) continue; // IDなし or 既に値あり はスキップ
        const entry = igPostsCache[id];
        if (entry && entry.postUrl && IG_POST_URL_RE.test(entry.postUrl)) {
          s['Instagram投稿URL'] = entry.postUrl.replace(/\?.*$/, '');
          igPostsMerged++;
        }
      }
      console.log(`Instagram投稿URLマージ: ${igPostsMerged}件`);

      // ── 所有者検証の証跡を焼き込む（ISSUE-089）──────────────────────
      // 「その投稿がその店を写している」ことを示す材料（キャプションの@メンション /
      // ロケーションタグ / 本文の店名）が取れている投稿にだけ `動画証跡` を付ける。
      // これが付いた投稿は、投稿者が第三者（グルメインフルエンサー等）でも掲載できる。
      // 判定関数は scripts/audit_reel_ownership.js が正本で、CI も同じものを使う。
      const { evidenceFor } = require('./scripts/audit_reel_ownership.js');
      let evidenceTagged = 0;
      for (const s of slimStores) {
        const id = s['ホットペッパーID'];
        if (!id || !s['Instagram投稿URL']) continue;
        const ev = evidenceFor(s, igPostsCache[id]);
        if (ev) { s['動画証跡'] = ev; evidenceTagged++; }
      }
      console.log(`Instagram投稿の証跡付与: ${evidenceTagged}件`);

      // ── 2枚目以降の候補をマージ（店舗ページの複数投稿表示・2026-09-15オーナー承認）──
      // scripts/select_ig_posts.js が主役と同じ登録アカウントから選んだ追加投稿を
      // Instagram投稿URL一覧 に積む。所有者検証（アカウント一致）は gen-store-pages.js が
      // 主役と同じ規則で行うため、ここでは「主役の枠に既に入っている」店だけを対象にする。
      let igExtraMerged = 0;
      for (const s of slimStores) {
        const id = s['ホットペッパーID'];
        if (!id || !s['Instagram投稿URL']) continue;
        const extra = igPostsCache[id] && igPostsCache[id].extraPosts;
        if (!Array.isArray(extra) || !extra.length) continue;
        const urls = extra
          .map(e => e && e.postUrl)
          .filter(u => IG_POST_URL_RE.test(u))
          .map(u => u.replace(/\?.*$/, ''));
        if (urls.length) { s['Instagram投稿URL一覧'] = urls; igExtraMerged++; }
      }
      console.log(`Instagram追加投稿URLマージ: ${igExtraMerged}件`);
    } catch (e) {
      console.warn(`instagram_posts.json マージ失敗: ${e.message}`);
    }
  }

  // ── 内容の関連性ゲート（ISSUE-092）────────────────────────────────────
  // 上の所有者検証が見るのは「その店の投稿か」。ここで見るのは「店の料理・内装・外観を
  // 写した投稿か」。求人・休業案内・挨拶・御礼・店外イベントの投稿は、その店の公式アカ
  // 本人が上げたものでも消費者には何の情報にもならないので落とす。
  //
  // 判定は scripts/lib/ig_post_policy.js の1本（基準は data/ig_post_policy.json）。
  // 根拠はキャプション本文＝誰でも同じURLを開いて検算できる事実だけ（制約10）。
  // 証跡が無い投稿は「検証できない」ので載せない。取り繕うより出さない方を選ぶ。
  try {
    const { judgeUrl, loadEvidence } = require('./scripts/lib/ig_post_policy.js');

    // 証跡ストアが丸ごと無い/空のときは「全投稿が基準を満たさない」ではなく
    // 「判定できる材料が無い」＝パイプラインの故障。ここでゲートを適用すると
    // 埋め込みが全店から静かに消えるので、適用せず警告して抜ける
    // （検知を握りつぶさない・CLAUDE.md 無人自動化の原則）。
    const evStore = loadEvidence();
    if (!evStore || Object.keys(evStore).length === 0) {
      console.warn('⚠ data/ig_post_evidence.json が空です。関連性ゲートは適用しません。');
      console.warn('  node scripts/fetch_ig_post_evidence.js で証跡を回収してください。');
      throw new Error('evidence store empty');
    }

    const relTally = {};
    let relDropped = 0, relKept = 0;
    for (const s of slimStores) {
      const url = (s['Instagram投稿URL'] || '').trim();
      if (!url) continue;
      const r = judgeUrl(url, { storeName: s['店名'] || '' });
      relTally[r.verdict] = (relTally[r.verdict] || 0) + 1;
      if (r.ok) { relKept++; continue; }
      s['Instagram投稿URL'] = '';
      delete s['動画証跡'];
      relDropped++;
      // 主役が関連性ゲートで落ちたら、2枚目以降も一緒に落とす
      // （主役無しで追加投稿だけ残ると、埋め込み欄そのものが主役不在になる）
      delete s['Instagram投稿URL一覧'];
    }
    // 2枚目以降も同じ基準で個別に検査する（主役が通っても追加投稿ごとに内容は違うため）
    let relExtraDropped = 0, relExtraKept = 0;
    for (const s of slimStores) {
      const extras = s['Instagram投稿URL一覧'];
      if (!Array.isArray(extras) || !extras.length) continue;
      const kept = extras.filter(u => judgeUrl(u, { storeName: s['店名'] || '' }).ok);
      relExtraDropped += extras.length - kept.length;
      relExtraKept += kept.length;
      if (kept.length) s['Instagram投稿URL一覧'] = kept;
      else delete s['Instagram投稿URL一覧'];
    }
    const breakdown = Object.entries(relTally)
      .filter(([v]) => v !== 'PASS')
      .sort((a, b) => b[1] - a[1])
      .map(([v, n]) => `${v}=${n}`)
      .join(' ');
    console.log(`Instagram投稿の関連性ゲート: 掲載 ${relKept}件 / 除外 ${relDropped}件${breakdown ? ` (${breakdown})` : ''}`);
    console.log(`Instagram追加投稿の関連性ゲート: 掲載 ${relExtraKept}件 / 除外 ${relExtraDropped}件`);
  } catch (e) {
    console.warn(`Instagram投稿の関連性ゲート失敗: ${e.message}`);
  }
  // ─────────────────────────────────────────────────────────────────────────

  // ─── ISSUE-015-P2 第二段: 優先度順ソート（TOP50 インライン用） ──────────
  // 並び順: 話題フラグ → 編集部推薦 → トレンドスコア → Google評価
  // インライン TOP50 と data/stores.json の先頭50件が一致するように同一順序で書き出す。
  // → モーダル展開時の openM(i) が TOP50 期間と全件ロード後で同じ店舗を指す（HPID 整合）。
  function _p2PriorityScore(s) {
    let v = 0;
    const topic = s['話題フラグ'];
    if (topic === true || topic === 'TRUE' || topic === 'true') v += 1e9;
    const ed = s['編集部推薦'];
    if (ed === true || ed === 'TRUE' || ed === 'true') v += 1e6;
    v += (parseFloat(s['トレンドスコア']) || 0) * 1000;
    v += (parseFloat(s['Google評価']) || 0);
    return v;
  }
  // P-246（I-21c）: ホットペッパーIDの無い店に共有リンク用の安定 ID（店舗ID）を付ける（判断の記録 0043）
  {
    const r = require('./scripts/lib/store_ids').assignStoreShareIds(slimStores);
    console.log(`店舗ID（共有リンク用）: ${r.assigned}店に付与${r.collisions ? `（同名同エリアの区別 ${r.collisions}件）` : ''}`);
  }
  slimStores.sort((a, b) => _p2PriorityScore(b) - _p2PriorityScore(a));
  const TOP_N_INLINE = 50;
  const top50 = slimStores.slice(0, TOP_N_INLINE);
  const fullJsonStr = JSON.stringify(slimStores);
  const top50JsonStr = JSON.stringify(top50);
  console.log(`LOCAL_STORES serialize: 全${slimStores.length}件=${(fullJsonStr.length/1024/1024).toFixed(2)}MB | インライン TOP${TOP_N_INLINE}=${(top50JsonStr.length/1024).toFixed(0)}KB`);

  // ─── 全件 canonical を data/stores.json に書き出す ───────────────────────
  // 19 スクリプトはこちらを第一読込元にし、無ければ index.html にフォールバック
  // （scripts/lib/load_stores.js）。第二段では index.html には TOP50 のみインライン。
  const storesJsonPath = path.join(__dirname, 'data', 'stores.json');
  // ガードレール用に書き込み前の内容を退避（縮小検知時は復元する）
  let _prevStoresContent = null;
  let _prevStoresCount = 0;
  if (fs.existsSync(storesJsonPath)) {
    try {
      _prevStoresContent = fs.readFileSync(storesJsonPath, 'utf8');
      const _prev = JSON.parse(_prevStoresContent);
      if (Array.isArray(_prev)) _prevStoresCount = _prev.length;
    } catch (_) { /* 壊れていれば 0 扱い */ }
  }
  fs.writeFileSync(storesJsonPath, fullJsonStr, 'utf8');
  console.log(`data/stores.json 書き出し: ${slimStores.length}件 (${(fullJsonStr.length / 1024 / 1024).toFixed(2)}MB)`);
  // ────────────────────────────────────────────────────────────────────────────

  // ──────────────────────────────────────────────────────────────────────────
  // 店舗大量消失ガードレール（再発防止）
  // build.js の店舗の大半は Hot Pepper API（CI専用 HOTPEPPER_API_KEY）由来。
  // キー無し / ネットワーク不通の環境でビルドすると数千店が欠落した縮小版が
  // 生成され、それをコミット→マージで全件版を上書きしてしまう事故が過去発生した。
  // ISSUE-015-P2 第二段以降は index.html インラインが TOP50 のみになったため、
  // 比較対象は data/stores.json（canonical）優先・無ければ index.html を fallback。
  // ──────────────────────────────────────────────────────────────────────────
  const SHRINK_THRESHOLD = 0.7; // 既存の70%未満なら異常とみなす
  let existingCount = _prevStoresCount; // 直前 canonical 優先
  if (existingCount <= TOP_N_INLINE) {
    // data/stores.json が未生成 or TOP50 のみ等で信頼できない → index.html 経由で見る
    const existingMatch = html.match(/var LOCAL_STORES = (\[[\s\S]*?\]);/);
    if (existingMatch) {
      try {
        const inlineCount = JSON.parse(existingMatch[1]).length;
        if (inlineCount > existingCount) existingCount = inlineCount;
      } catch (_) { /* ignore */ }
    }
  }
  if (existingCount > 0 && slimStores.length < existingCount * SHRINK_THRESHOLD) {
    const msg =
      `[ABORT] 店舗数が異常に減少しました: 既存 ${existingCount}件 → 新規 ${slimStores.length}件 ` +
      `(${Math.round((slimStores.length / existingCount) * 100)}%)。` +
      `Hot Pepper API キー未設定 / ネットワーク不通の可能性があります。` +
      `index.html は書き換えません。意図的な縮小なら ALLOW_STORE_SHRINK=1 を指定してください。`;
    if (process.env.ALLOW_STORE_SHRINK === '1') {
      console.warn(msg + ' → ALLOW_STORE_SHRINK=1 のため続行します。');
    } else {
      // ISSUE-087: stores.json だけでなく crosscheck 系2ファイルもこの時点で
      // 既に部分データで書き込み済み。ABORTが「守った」と誤認させないよう全て巻き戻す
      if (_prevStoresContent !== null) {
        try {
          fs.writeFileSync(storesJsonPath, _prevStoresContent, 'utf8');
          console.warn('data/stores.json を直前バックアップから復元しました。');
        } catch (_) {}
      }
      if (_prevFlagsContent !== null) {
        try {
          fs.writeFileSync(flagsPath, _prevFlagsContent, 'utf8');
          console.warn('data/cross_check_flags.json を直前バックアップから復元しました。');
        } catch (_) {}
      }
      if (_prevCrossCheckContent !== null) {
        try {
          fs.writeFileSync(crossCheckPath, _prevCrossCheckContent, 'utf8');
          console.warn('data/crosscheck.json を直前バックアップから復元しました。');
        } catch (_) {}
      }
      throw new Error(msg);
    }
  }

  // index.html には TOP50 のみインライン化（残りは data/stores.json から遅延 fetch）
  html = html.replace(
    /var LOCAL_STORES = \[[\s\S]*?\];/,
    `var LOCAL_STORES = ${top50JsonStr};`
  );

  // ISSUE-059: data/stores.json の cache buster バージョン文字列を埋め込む。
  // 'force-cache' で fetch していると、stale な古い data/stores.json が返り続けて
  // 新規追加店がフロント検索からヒットしない（実害例 2026-05-25 「ぶりゆ」検索 0件）。
  // 中身をハッシュして URL に ?v=<hash> を付けることで、内容が変わったときだけ
  // ブラウザが再取得するようにする（同一内容なら以前のキャッシュをそのまま使う）。
  const _crypto = require('crypto');
  const storesJsonVersion = _crypto.createHash('sha1').update(fullJsonStr).digest('hex').slice(0, 12);
  html = html.replace(
    /var STORES_JSON_VERSION = '[^']*';/,
    `var STORES_JSON_VERSION = '${storesJsonVersion}';`
  );
  console.log(`STORES_JSON_VERSION = ${storesJsonVersion}（data/stores.json の cache buster）`);

  // 口コミ信頼度の表示基準（data/trust_display_policy.json）を index.html に注入。
  // カード／モーダル／ソートが build と同じ語彙・段階で描画するための唯一の情報源
  html = trustDisplay.injectTrustPolicy(html);
  console.log('TRUST_POLICY 注入: data/trust_display_policy.json → index.html');

  // 「今日の話題店」の行と更新日は、書き込みの後に scripts/build_top_picks.js が index.html の TREND_PICKS 区画へ作る（I-24）

  // 2. SEOクロール用の内部リンク集は scripts/inject_store_links.js が
  //    stores/*.html を元に正規リンク（stores/{slug}.html）で生成・挿入する。
  //    ここでは仮埋めせず、ファイル書き込み後に呼び出す（以前の実装は全リンクが
  //    トップページURLになっていたため、スラグへの直リンクに修正）。

  // 3. lastmod を今日の日付に更新
  const today = new Date().toISOString().slice(0, 10);
  html = html.replace(
    /<meta name="revised" content="[^"]*">/,
    `<meta name="revised" content="${today}">`
  );

  fs.writeFileSync(HTML, html, 'utf8');
  console.log('index.html 更新完了');

  // 2b. 内部リンク集（section#store-index）と発見導線（section#scene-index）を再生成
  //     ※ 旧 noscript#seo-store-list は SEO-050 で廃止（トップが自社店舗ページを共食いしていたため）
  try {
    const { execSync } = require('child_process');
    execSync('node ' + JSON.stringify(path.join(__dirname, 'scripts', 'inject_store_links.js')), { stdio: 'inherit' });
  } catch (e) {
    console.warn('inject_store_links.js の実行に失敗しました:', e.message);
  }

  // 2c. GAS の LINE レポート用 page-names.json を再生成
  try {
    const { execSync } = require('child_process');
    execSync('node ' + JSON.stringify(path.join(__dirname, 'scripts', 'generate_page_names.js')), { stdio: 'inherit' });
  } catch (e) {
    console.warn('generate_page_names.js の実行に失敗しました:', e.message);
  }

  // 4. sitemap.xml は書かない（SEO-121・2026-10-09）
  //    正本は build.yml の gen-store-pages.js（＋ハブを追記する scripts/gen_area_genre_pages.js）。
  //    以前はここで全 URL の lastmod を当日にして書き直しており、直後の gen-store-pages.js が
  //    引き継ぐ「前回の lastmod」（内容が変わった日）を毎回消していた。daily-trending5.yml も
  //    build.js の sitemap.xml はコミットしない（2026-09-28）。
  console.log('sitemap.xml: build.js では書かない（正本は gen-store-pages.js・SEO-121）');

  // Daily Journal セクション（index.html トップの最新3件）と journal/index.html / feed を
  // 必ず同期する。これを抜くと chore: auto-update store data 系の自動更新で
  // index.html が再生成された時に Daily Journal だけ古いまま取り残される。
  try {
    const { main: buildJournalIndex } = require('./scripts/build_journal_index.js');
    buildJournalIndex();
  } catch (e) {
    console.warn(`⚠️ build_journal_index 失敗: ${e.message} — トップ Daily Journal が古いまま残る可能性があります`);
  }

  // 「今日の話題店」と「よく見られている店」（トップの最初の画面と下のほうの行）を index.html の目印の間へ書く（I-24・ADR 0035）。
  // daily-trending5.yml（5:30 JST）も build.js を回して index.html をコミットするため、ここで呼べば両方のワークフローで効く。
  // 失敗しても build は止めない（行が古いまま残るだけ）。決められなかった店は警告に出る。
  try {
    require('./scripts/build_top_picks.js').main();
  } catch (e) {
    console.warn(`⚠️ build_top_picks 失敗: ${e.message} — トップの今日の話題店が古いまま残る可能性があります`);
  }

  // 絞り込みシートのエリア・条件の表（NB-FILTER-POLICY 区画）は、data/area_genre_pages_policy.json（ハブの判定基準の唯一の情報源）から書く（I-20・ADR 0037）。
  // daily-trending5.yml も build.js を回すため、ここで呼べば両方のワークフローで効く。失敗しても build は止めない（表が古いまま残るだけ）
  try {
    require('./scripts/build_filter_policy.js').main();
  } catch (e) {
    console.warn(`⚠️ build_filter_policy 失敗: ${e.message} — トップの絞り込みのエリア・条件の表が古いまま残る可能性があります`);
  }
}

// tests/ から射影関数を単体テストできるように export する（require 時は main() を走らせない）
module.exports = { hpShopToStoreRecord, refillPhotosFromApi, fixTruncatedHours, manualStoreToRecord, mergeManualStores, hpAvailability, normalizePhotoUrl, slimStoreForOutput };

if (require.main === module) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}
