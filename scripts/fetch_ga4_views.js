'use strict';
/**
 * fetch_ga4_views.js
 *
 * GA4 Data API から「modal_open」イベントを店舗別に集計し、
 * data/view_counts.json に書き出す。
 * build.js が各店舗レコードに「閲覧数」フィールドを焼き込み、
 * index.html の buildRanking() がこれを基にグローバル閲覧数ランキングを描画する。
 *
 * 必要な環境変数（未設定時はスキップして 0 で正常終了）:
 *   GA4_SERVICE_ACCOUNT_KEY  サービスアカウント JSON 全文（GitHub Secrets 想定）
 *   GA4_PROPERTY_ID          GA4 プロパティ ID（数字のみ）
 *   GA4_LOOKBACK_DAYS        集計期間（既定 30）
 *
 * GA4 設定要件:
 *   - 「store_name」をカスタムディメンション（イベントスコープ）に登録済みであること
 *   - サービスアカウントに該当プロパティの「閲覧者」権限を付与済みであること
 */

const fs = require('fs');
const path = require('path');
const { isSocialSource, isAiAssistantSource } = require('./lib/traffic_source');
// 海外からの直接アクセスは、この取得のすべてで除く（ADR 0066・LINE レポートと同じ条件）
const { excludeForeignDirect } = require('./lib/ga4_foreign_direct');
// 日ごとの訪問の列（Ondine #3619）の数え方は scripts/lib/ga4_daily_series.js
const { fetchDailySeries } = require('./lib/ga4_daily_series');

const KEY_RAW    = process.env.GA4_SERVICE_ACCOUNT_KEY;
const PROPERTY   = process.env.GA4_PROPERTY_ID;
const LOOKBACK   = parseInt(process.env.GA4_LOOKBACK_DAYS || '30', 10);
const OUT_PATH   = path.join(__dirname, '..', 'data', 'view_counts.json');
const METRICS_OUT_PATH = path.join(__dirname, '..', 'data', 'site_metrics.json');

// 「予約につながった」と数えるリンク先ドメインは scripts/lib/reservation_exits.js が正本（ISSUE-149）。
const { isReservationDomain, aggregateStoreReferrals, dedupeReservationClicks, EXIT_EVENTS, REPORT_EVENTS, DEFINITIONS: REFERRAL_DEFINITIONS } = require('./lib/reservation_exits');
const REFERRALS_OUT_PATH = path.join(__dirname, '..', 'data', 'store_referrals.json');
// 地図・電話の番号の取得・「現在地」（予約送客に入れない行動・MEO-006）は scripts/lib/store_actions.js が正本。
const storeActions = require('./lib/store_actions');

// 良し悪しの目安（地域グルメメディアの素人判断用ベンチマーク）
const BENCHMARKS = {
  bounceRate:      { good: 0.50, warn: 0.70 },  // 直帰率（低いほど良い）
  avgDuration:     { good: 60,   warn: 30   },  // 平均滞在秒（高いほど良い）
  pagesPerSession: { good: 2.0,  warn: 1.3  },  // 1訪問あたりページ数
  monthlyUU:       { phase0: 500, takeoff: 3000, healthy: 15000 }, // 月間UUの段階目安
};

if (!KEY_RAW || !PROPERTY) {
  console.log('GA4_SERVICE_ACCOUNT_KEY または GA4_PROPERTY_ID が未設定。GA4 集計をスキップします。');
  process.exit(0);
}

async function main() {
  const { google } = require('googleapis');
  const credentials = JSON.parse(KEY_RAW);
  const auth = new google.auth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ['https://www.googleapis.com/auth/analytics.readonly'],
  });
  await auth.authorize();

  const analyticsdata = excludeForeignDirect(google.analyticsdata({ version: 'v1beta', auth }));

  const res = await analyticsdata.properties.runReport({
    property: `properties/${PROPERTY}`,
    requestBody: {
      dimensions: [{ name: 'customEvent:store_name' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: {
        filter: {
          fieldName: 'eventName',
          stringFilter: { matchType: 'EXACT', value: 'modal_open' },
        },
      },
      dateRanges: [{ startDate: `${LOOKBACK}daysAgo`, endDate: 'today' }],
      limit: '5000',
    },
  });

  const counts = {};
  for (const row of res.data.rows || []) {
    const name = row.dimensionValues[0].value;
    if (!name || name === '(not set)') continue;
    counts[name] = (counts[name] || 0) + parseInt(row.metricValues[0].value, 10);
  }

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const out = {
    generatedAt: new Date().toISOString(),
    lookbackDays: LOOKBACK,
    eventName: 'modal_open',
    totalEvents: total,
    counts,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 2));
  console.log(`view_counts.json 更新: ${Object.keys(counts).length} 店舗 / 合計 ${total} イベント`);

  // 店舗別の予約送客（ISSUE-149）。失敗しても modal_open 集計は確定済みなので握りつぶす。
  try {
    await fetchStoreReferrals(analyticsdata);
  } catch (e) {
    console.error('store_referrals 集計エラー（既存ファイルは維持）:', e.message);
  }

  // サイト全体メトリクス（PV/UU/セッション/流入元/トップページ）は別レポート。
  // ここで失敗しても modal_open 集計（上記）は確定済みなので握りつぶす。
  try {
    await fetchSiteMetrics(analyticsdata);
  } catch (e) {
    console.error('site_metrics 集計エラー（view_counts は維持）:', e.message);
    // CI の `git add data/site_metrics.json` が pathspec エラーで落ちないよう、
    // 既存ファイルが無い時だけ最小スタブを置く（既存データは絶対に上書きしない）。
    if (!fs.existsSync(METRICS_OUT_PATH)) {
      fs.writeFileSync(METRICS_OUT_PATH, JSON.stringify({
        generatedAt: new Date().toISOString(),
        lookbackDays: LOOKBACK,
        error: e.message,
        totals: null,
      }, null, 2));
    }
  }
}

// 店舗別・経路別の予約送客と予約申告（ISSUE-149）→ data/store_referrals.json
// 数え方の定義は scripts/lib/reservation_exits.js。予約成立は観測できないので持たない。
async function fetchStoreReferrals(analyticsdata) {
  const eventNames = [...EXIT_EVENTS, ...Object.keys(REPORT_EVENTS)];
  const run = async (startDate) => {
    const res = await analyticsdata.properties.runReport({
      property: `properties/${PROPERTY}`,
      requestBody: {
        dimensions: [{ name: 'eventName' }, { name: 'customEvent:store_name' }, { name: 'customEvent:link_domain' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: eventNames } } },
        dateRanges: [{ startDate, endDate: 'today' }],
        limit: '10000',
      },
    });
    return (res.data.rows || []).map(row => ({
      event: row.dimensionValues[0].value,
      store: row.dimensionValues[1].value,
      domain: row.dimensionValues[2].value,
      count: row.metricValues[0].value,
    }));
  };
  const last30 = aggregateStoreReferrals(await run(`${LOOKBACK}daysAgo`));
  // 当月（JST）の累計。月初は 1 日分しか無いので、店へ見せる数字は月が閉じてから使う
  const jst = new Date(Date.now() + 9 * 3600 * 1000);
  const monthStart = `${jst.getUTCFullYear()}-${String(jst.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const month = aggregateStoreReferrals(await run(monthStart));
  const monthByStore = new Map(month.stores.map(s => [s.store_name, s]));
  const out = {
    generatedAt: new Date().toISOString(),
    lookbackDays: LOOKBACK,
    definitions: REFERRAL_DEFINITIONS,
    totals: last30.totals,
    unattributedExits: last30.unattributedExits,
    month: { start: monthStart, totals: month.totals },
    stores: last30.stores.map(s => {
      const m = monthByStore.get(s.store_name);
      return { ...s, thisMonth: { exits: m ? m.exits.total : 0, reportsYes: m ? m.reports.yes : 0 } };
    }),
  };
  // 予約送客の数字は確定済み。地図などの取得に失敗しても、予約送客は書く（地図などの欄は書かず、理由を actionsError に残す）
  try {
    Object.assign(out, await storeActions.fetchStoreActions(analyticsdata, PROPERTY, `${LOOKBACK}daysAgo`, out.totals.exits));
  } catch (e) {
    console.error('地図・電話の取得結果・現在地の集計エラー（予約送客は書く）:', e.message);
    out.actionsError = e.message;
  }
  fs.writeFileSync(REFERRALS_OUT_PATH, JSON.stringify(out, null, 2));
  console.log(`store_referrals.json 更新: ${out.stores.length} 店舗 / 送客 ${out.totals.exits.total} / 予約申告 ${out.totals.reports.yes}`
    + (out.actions ? ` / 予約 ${out.actions.reserve}・電話 ${out.actions.tel}・地図 ${out.actions.map}` : ''));
}

// 流入元を organic / direct / social / ai_assistant / referral / other に分類
// SNS・生成AIの判定は scripts/lib/traffic_source.js の1本に集約（ドメイン単位の一致）。
// 旧実装の部分一致 /t\.co/ が chatgpt.com・copilot.com を SNS と数え、2026-07 中旬以降
// channels.social がほぼ全量生成AI流入になっていた（2026-09-14 判明）。
// 生成AIは organic 判定より先に見る（openai / organic のように medium が揺れるため）。
function classifyChannel(source, medium) {
  const s = (source || '').toLowerCase();
  const m = (medium || '').toLowerCase();
  if (isAiAssistantSource(s, m)) return 'ai_assistant';
  if (m === 'organic') return 'organic';
  if (s === '(direct)' || m === '(none)' || m === '(not set)') return 'direct';
  if (isSocialSource(s)) return 'social';
  if (m === 'referral') return 'referral';
  if (m === 'cpc' || m === 'paid') return 'paid';
  return 'other';
}

async function fetchSiteMetrics(analyticsdata) {
  const dateRanges = [{ startDate: `${LOOKBACK}daysAgo`, endDate: 'today' }];

  // 1) サイト全体トータル（ディメンションなし → 1行のトータル）
  const totalsRes = await analyticsdata.properties.runReport({
    property: `properties/${PROPERTY}`,
    requestBody: {
      dateRanges,
      metrics: [
        { name: 'activeUsers' },
        { name: 'screenPageViews' },
        { name: 'sessions' },
        { name: 'averageSessionDuration' },
        { name: 'bounceRate' },
      ],
    },
  });
  const tv = (totalsRes.data.rows && totalsRes.data.rows[0])
    ? totalsRes.data.rows[0].metricValues.map(v => v.value)
    : ['0', '0', '0', '0', '0'];
  const totals = {
    activeUsers: parseInt(tv[0], 10) || 0,
    pageViews: parseInt(tv[1], 10) || 0,
    sessions: parseInt(tv[2], 10) || 0,
    avgSessionDuration: Math.round((parseFloat(tv[3]) || 0) * 10) / 10,
    bounceRate: Math.round((parseFloat(tv[4]) || 0) * 1000) / 1000,
    pagesPerSession: (parseInt(tv[2], 10) || 0) > 0
      ? Math.round((parseInt(tv[1], 10) / parseInt(tv[2], 10)) * 100) / 100
      : 0,
  };

  // 1-b) GAS 日次レポートの検算用の参照値（SEO-074 / 日付基準を SEO-076 で是正）。
  //
  // GAS の日次レポートが主張する直帰率が正しいかを機械で検算するには、同じ日を独立の経路で
  // 測った値が要る。SEO-062 の修正は出力文字列を変えないため、文字列痕跡では部分デプロイを
  // 検出できなかった。ここで取る値が scripts/lib/gas_deploy_trace.js の参照値になる。
  //
  // 日付の取り方（SEO-076 で2点直した）:
  //  1. **JST基準**にする。旧実装は `Date.now() - 24h` の UTC 日付で、CI が 15:00Z 以降に
  //     走ると JST の前日と1日ずれて参照が常に日付不一致 → 数値検知が恒久的に沈黙していた。
  //  2. **確定済みの日（D-2）**を取る。GA4 のセッションスコープ指標は確定まで最大48時間かかり、
  //     前日値は 90% 台の未確定値になる（実測: 08-22 レポート91%→確定22.9%）。レポート側も
  //     SETTLED_LAG_DAYS=2 の確定値を出すようにしたため、参照も同じ日でなければ比較できない。
  // 注: GAS 側は hostName=nagoya-bites.com で絞るがここでは絞らない。実測の差は約2pt で、
  //     判定閾値（15pt）に対して十分小さい。海外の直接アクセスは両方とも除く。
  const SETTLED_LAG_DAYS = 2;  // .gas-deploy/Code.js の同名定数と一致させること
  const jstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const ref = new Date(jstNow.getTime() - SETTLED_LAG_DAYS * 24 * 60 * 60 * 1000);
  const ymd = ref.toISOString().slice(0, 10);
  const dailyRes = await analyticsdata.properties.runReport({
    property: `properties/${PROPERTY}`,
    requestBody: {
      dateRanges: [{ startDate: ymd, endDate: ymd }],
      metrics: [
        { name: 'sessions' },
        { name: 'bounceRate' },
        { name: 'screenPageViews' },
      ],
    },
  });
  const dv = (dailyRes.data.rows && dailyRes.data.rows[0])
    ? dailyRes.data.rows[0].metricValues.map(v => v.value)
    : null;
  const dailyReference = dv ? {
    date: ymd,
    sessions: parseInt(dv[0], 10) || 0,
    bounceRate: Math.round((parseFloat(dv[1]) || 0) * 1000) / 1000,
    pageViews: parseInt(dv[2], 10) || 0,
  } : null;

  // 1-c) 日ごとの訪問の列（Ondine #3619）。失敗したら前回の列を残し、ほかの集計は続ける
  let dailySeries;
  try {
    dailySeries = await fetchDailySeries(analyticsdata, PROPERTY);
  } catch (e) {
    console.error('dailySeries 集計エラー（前回の値を残す）:', e.message);
    try {
      dailySeries = JSON.parse(fs.readFileSync(METRICS_OUT_PATH, 'utf8')).dailySeries;
    } catch (_) { /* 前回のファイルが無い・読めないときは欄を書かない */ }
  }

  // 2) 流入元（source × medium）
  const srcRes = await analyticsdata.properties.runReport({
    property: `properties/${PROPERTY}`,
    requestBody: {
      dateRanges,
      metrics: [{ name: 'activeUsers' }, { name: 'sessions' }],
      dimensions: [{ name: 'sessionSource' }, { name: 'sessionMedium' }],
      orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
      limit: '50',
    },
  });
  const channels = { organic: 0, direct: 0, social: 0, ai_assistant: 0, referral: 0, paid: 0, other: 0 };
  const sourceBreakdown = [];
  for (const row of srcRes.data.rows || []) {
    const source = row.dimensionValues[0].value;
    const medium = row.dimensionValues[1].value;
    const sessions = parseInt(row.metricValues[1].value, 10) || 0;
    channels[classifyChannel(source, medium)] += sessions;
    sourceBreakdown.push({ source, medium, sessions });
  }
  const srcTotal = Object.values(channels).reduce((a, b) => a + b, 0);
  const channelPct = {};
  for (const k of Object.keys(channels)) {
    channelPct[k] = srcTotal > 0 ? Math.round((channels[k] / srcTotal) * 1000) / 10 : 0;
  }

  // 3) トップ5ランディング（pagePath を PV 順に）
  const pageRes = await analyticsdata.properties.runReport({
    property: `properties/${PROPERTY}`,
    requestBody: {
      dateRanges,
      metrics: [{ name: 'screenPageViews' }, { name: 'sessions' }],
      dimensions: [{ name: 'pagePath' }],
      orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
      limit: '5',
    },
  });
  const topPages = (pageRes.data.rows || []).map(row => ({
    path: row.dimensionValues[0].value,
    pageViews: parseInt(row.metricValues[0].value, 10) || 0,
    sessions: parseInt(row.metricValues[1].value, 10) || 0,
  }));

  // 4) CTA（outbound_click）= 北極星指標の後段。outbound_click 総数と
  //    対セッションのクリック率を集計。custom dim 未登録でも落ちないよう try/catch。
  let cta = { outboundClicks: 0, ctaClickRate: 0, byDomain: [], note: null };
  try {
    const ctaRes = await analyticsdata.properties.runReport({
      property: `properties/${PROPERTY}`,
      requestBody: {
        dateRanges,
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: {
          filter: {
            fieldName: 'eventName',
            stringFilter: { matchType: 'EXACT', value: 'outbound_click' },
          },
        },
      },
    });
    const ctaRow = ctaRes.data.rows && ctaRes.data.rows[0];
    const outboundClicks = ctaRow ? (parseInt(ctaRow.metricValues[0].value, 10) || 0) : 0;
    cta.outboundClicks = outboundClicks;
    cta.ctaClickRate = totals.sessions > 0
      ? Math.round((outboundClicks / totals.sessions) * 1000) / 10  // 対セッション％
      : 0;

    // チャネル別 CTA クリック率（SEO-048）
    // organic/direct/social 別にクリック数を集計し、チャネル別セッション数で割って比率を出す。
    // 合算値だけでは「チャネル構成の変化」と「サイト品質の変化」を区別できないため。
    try {
      const ctaChannelRes = await analyticsdata.properties.runReport({
        property: `properties/${PROPERTY}`,
        requestBody: {
          dateRanges,
          metrics: [{ name: 'eventCount' }],
          dimensions: [{ name: 'sessionSource' }, { name: 'sessionMedium' }],
          dimensionFilter: {
            filter: {
              fieldName: 'eventName',
              stringFilter: { matchType: 'EXACT', value: 'outbound_click' },
            },
          },
          orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
          limit: '50',
        },
      });
      const ctaByChannel = { organic: 0, direct: 0, social: 0, ai_assistant: 0, referral: 0, paid: 0, other: 0 };
      for (const row of ctaChannelRes.data.rows || []) {
        const src = row.dimensionValues[0].value;
        const med = row.dimensionValues[1].value;
        const cnt = parseInt(row.metricValues[0].value, 10) || 0;
        ctaByChannel[classifyChannel(src, med)] += cnt;
      }
      cta.byChannel = ctaByChannel;
      cta.ctaClickRate_organic = channels.organic > 0
        ? Math.round((ctaByChannel.organic / channels.organic) * 1000) / 10 : 0;
      cta.ctaClickRate_direct = channels.direct > 0
        ? Math.round((ctaByChannel.direct / channels.direct) * 1000) / 10 : 0;
      cta.ctaClickRate_social = channels.social > 0
        ? Math.round((ctaByChannel.social / channels.social) * 1000) / 10 : 0;
    } catch (chErr) {
      cta.note = (cta.note ? cta.note + ' / ' : '') + `チャネル別CTA集計エラー: ${chErr.message}`;
    }

    // 任意: link_domain カスタムディメンションが登録されていればドメイン別内訳も取る。
    // 未登録なら API がエラーを返すので握りつぶしてスキップ。
    // 帰属不明分（byDomain 合計 < outboundClicks）は末尾に明示する（SEO-048 acceptance 3）。
    try {
      const domRes = await analyticsdata.properties.runReport({
        property: `properties/${PROPERTY}`,
        requestBody: {
          dateRanges,
          metrics: [{ name: 'eventCount' }],
          dimensions: [{ name: 'customEvent:link_domain' }],
          dimensionFilter: {
            filter: {
              fieldName: 'eventName',
              stringFilter: { matchType: 'EXACT', value: 'outbound_click' },
            },
          },
          orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
          limit: '15',
        },
      });
      const attributed = (domRes.data.rows || [])
        .map(row => ({
          domain: row.dimensionValues[0].value,
          clicks: parseInt(row.metricValues[0].value, 10) || 0,
        }))
        .filter(d => d.domain && d.domain !== '(not set)');
      const attributedSum = attributed.reduce((s, d) => s + d.clicks, 0);
      const unattributed = outboundClicks - attributedSum;
      cta.byDomain = attributed;
      if (unattributed > 0) {
        cta.byDomain.push({ domain: '(unattributed)', clicks: unattributed });
      }
    } catch (domErr) {
      cta.note = (cta.note ? cta.note + ' / ' : '') + 'link_domain カスタムディメンション未登録のためドメイン別内訳はスキップ';
    }

    // ページ別 outbound_click（どの記事が外部導線を押させているか）。
    // ドメイン別・チャネル別だけでは「記事単位でどこが効いているか」が分からず、
    // 予約導線をどの面に置くかを検証できる事実で決められない（制約10）。
    try {
      const pageRes2 = await analyticsdata.properties.runReport({
        property: `properties/${PROPERTY}`,
        requestBody: {
          dateRanges,
          metrics: [{ name: 'eventCount' }],
          dimensions: [{ name: 'pagePath' }],
          dimensionFilter: {
            filter: {
              fieldName: 'eventName',
              stringFilter: { matchType: 'EXACT', value: 'outbound_click' },
            },
          },
          orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
          limit: '30',
        },
      });
      cta.byPage = (pageRes2.data.rows || []).map(row => ({
        path: row.dimensionValues[0].value,
        clicks: parseInt(row.metricValues[0].value, 10) || 0,
      }));
    } catch (pgErr) {
      cta.note = (cta.note ? cta.note + ' / ' : '') + `ページ別CTA集計エラー: ${pgErr.message}`;
    }

    // ページ × リンク先ドメイン。「どの記事から、どの予約サイトへ」を1枚で見るための内訳。
    // link_domain は custom dimension のため未登録環境ではスキップする（byDomain と同じ扱い）。
    try {
      const pdRes = await analyticsdata.properties.runReport({
        property: `properties/${PROPERTY}`,
        requestBody: {
          dateRanges,
          metrics: [{ name: 'eventCount' }],
          dimensions: [{ name: 'pagePath' }, { name: 'customEvent:link_domain' }],
          dimensionFilter: {
            filter: {
              fieldName: 'eventName',
              stringFilter: { matchType: 'EXACT', value: 'outbound_click' },
            },
          },
          orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
          limit: '100',
        },
      });
      const rows = (pdRes.data.rows || [])
        .map(row => ({
          path: row.dimensionValues[0].value,
          domain: row.dimensionValues[1].value,
          clicks: parseInt(row.metricValues[0].value, 10) || 0,
        }))
        .filter(r => r.domain && r.domain !== '(not set)');
      cta.byPageDomain = rows;

      // 予約系ドメインだけを記事単位で合算（＝「予約につながった数」の本体）
      const byPathRes = {};
      for (const r of rows) {
        if (!isReservationDomain(r.domain)) continue;
        byPathRes[r.path] = (byPathRes[r.path] || 0) + r.clicks;
      }
      cta.reservationClicksByPage = Object.entries(byPathRes)
        .map(([path, clicks]) => ({ path, clicks }))
        .sort((a, b) => b.clicks - a.clicks);
      cta.reservationClicks = cta.reservationClicksByPage.reduce((s, r) => s + r.clicks, 0);
    } catch (pdErr) {
      cta.note = (cta.note ? cta.note + ' / ' : '') + 'link_domain 未登録のためページ×ドメイン内訳はスキップ';
    }

    // ISSUE-152: 予約ボタンは outbound_click にも同じ1回が届く。直近7日（昨日まで）の予約導線イベントと
    // 予約サイトへの outbound_click をページ×リンク先で並べ、足し算（GAS の旧 ctaCount）と重ならない数え方の差を残す
    try {
      const ovRes = await analyticsdata.properties.runReport({
        property: `properties/${PROPERTY}`,
        requestBody: {
          dateRanges: [{ startDate: '7daysAgo', endDate: 'yesterday' }],
          metrics: [{ name: 'eventCount' }],
          dimensions: [{ name: 'pagePath' }, { name: 'eventName' }, { name: 'customEvent:link_domain' }],
          dimensionFilter: {
            filter: {
              fieldName: 'eventName',
              inListFilter: { values: ['cta_click', 'cta_reserve', 'outbound_click'] },
            },
          },
          limit: '1000',
        },
      });
      const ovRows = (ovRes.data.rows || []).map(row => ({
        path: row.dimensionValues[0].value,
        event: row.dimensionValues[1].value,
        domain: row.dimensionValues[2].value,
        count: row.metricValues[0].value,
      }));
      cta.reservationOverlap7d = Object.assign({ dateRange: '7daysAgo〜yesterday' }, dedupeReservationClicks(ovRows));
    } catch (ovErr) {
      cta.note = (cta.note ? cta.note + ' / ' : '') + `予約ボタンの重なりの集計エラー: ${ovErr.message}`;
    }
  } catch (ctaErr) {
    cta.note = `outbound_click 集計エラー: ${ctaErr.message}`;
  }

  // 月間UUの段階自動判定
  const uu = totals.activeUsers;
  let stage = 'phase0';
  if (uu >= BENCHMARKS.monthlyUU.healthy) stage = 'strong';
  else if (uu >= BENCHMARKS.monthlyUU.takeoff) stage = 'healthy';
  else if (uu >= BENCHMARKS.monthlyUU.phase0) stage = 'takeoff';

  const metricsOut = {
    generatedAt: new Date().toISOString(),
    lookbackDays: LOOKBACK,
    // この印がある回から、海外の直接アクセスを除いた数字（印の無い過去の値とは比べられない）
    excludesForeignDirect: true,
    totals,
    dailyReference,
    dailySeries,
    channels: { sessions: channels, pct: channelPct },
    // 取得した全行（最大50）を保存する。上位10行だけだと月数件の SNS 流入が
    // 閾値の下に沈んで観測できない（2026-09-14）
    sourceBreakdown,
    topPages,
    cta,
    stageAssessment: { metric: 'activeUsers', value: uu, stage, thresholds: BENCHMARKS.monthlyUU },
    benchmarks: BENCHMARKS,
  };

  fs.writeFileSync(METRICS_OUT_PATH, JSON.stringify(metricsOut, null, 2));
  console.log(`site_metrics.json 更新: UU=${uu} / PV=${totals.pageViews} / Sessions=${totals.sessions} / CTA=${cta.outboundClicks}(${cta.ctaClickRate}%) / 段階=${stage}`);
}

main().catch(err => {
  console.error('GA4 集計エラー:', err.message);
  // 既存の view_counts.json を残してビルドを継続させる
  process.exit(0);
});
