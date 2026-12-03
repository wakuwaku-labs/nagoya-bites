#!/usr/bin/env node
/**
 * journal/2026-*.html の <div class="related"> を「関連する他journal 3本 + ナビリンク」に書き換える。
 * 各記事の <h1 class="art-title"> から <em> を剥いだ表示用タイトルを抽出して使う。
 * _template.html / index.html / feed.* は対象外。
 *
 * SEO-099: 関連特集CTA（下記 TOPIC_FEATURES によるジャンル一致）が特集にヒットした場合、
 * その特集に対応するエリア×ジャンル×条件ハブ（stores/area/配下・SEO-094）も候補に加える。
 * 対応関係は scripts/lib/hub_link_finder.js が journal_seo_keywords.json /
 * area_genre_pages_policy.json / area_genre_pages_manifest.json だけを根拠に決定する
 * （自己申告・推測は使わない・CLAUDE.md 制約10）。本ファイルは <div class="related"> を
 * 毎回まるごと再構築するため、追加後もそのまま冪等性を保つ。
 */
const fs = require('fs');
const path = require('path');
const { buildFeatureHubMap, detectArticleArea, findAreaHub } = require('./lib/hub_link_finder');
const { relabelForSlug, syncAll } = require('./lib/feature_counts');

const JOURNAL_DIR = path.join(__dirname, '..', 'journal');
const HUB_MAP = buildFeatureHubMap({ maxLinks: 2 });

// SEO-114: エリア×ジャンルハブの最適化用。policy/manifest は起動時に1回だけ読む。
const POLICY = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'area_genre_pages_policy.json'), 'utf8'));
const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'area_genre_pages_manifest.json'), 'utf8'));

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function listPosts() {
  return fs.readdirSync(JOURNAL_DIR)
    .filter(f => /^2\d{3}-\d{2}-\d{2}-.+\.html$/.test(f))
    .sort()
    .reverse(); // 新しい順
}

function extractTitle(html) {
  const m = html.match(/<h1 class="art-title">([\s\S]*?)<\/h1>/);
  if (!m) return null;
  return m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

// 表示用ラベル: 「 — 」以降の副題を落として見出しだけ残す。文字数では切らない（I-26g・scripts/lib/related_label.js）
const { relatedLabel: shortLabel } = require('./lib/related_label');

// 回遊強化: journal タイトルから関連特集(features/)を1本マッチさせる。
// 先頭から順に最初に一致したものを採用。確信が持てない場合は付けない（汎用ハブのみ）。
const { TOPIC_FEATURES } = require('./lib/journal_topics');

function matchTopicFeature(title) {
  if (!title) return null;
  for (const [re, slug, label, group] of TOPIC_FEATURES) {
    // SEO-147: 「N選」はリンク先の特集の確かめられる掲載数に合わせる
    if (re.test(title)) return { slug, label: relabelForSlug(label, slug), group: group || slug };
  }
  return null;
}

// 記事タイトルに一致する TOPIC_FEATURES の slug を全件返す
function matchAllTopicSlugs(title) {
  if (!title) return new Set();
  const slugs = new Set();
  for (const [re, slug, , group] of TOPIC_FEATURES) {
    if (re.test(title)) slugs.add(group || slug);
  }
  return slugs;
}

function hasOwnHubs(slug) {
  const feature = `features/${slug}.html`;
  return HUB_MAP.has(feature) || POLICY.genres.some(g => g.feature === feature);
}

function hubSlugFor(topic) {
  return hasOwnHubs(topic.slug) ? topic.slug : (topic.group || topic.slug);
}

// 関連記事3本の選び方（docs/decisions/0087-journal-related-links-by-relevance）。
//   1. 関連の強い順: 同じ話題（2点）＋同じエリア（1点）
//   2. 同点は、その記事の次に古い記事から順（一番古い記事の次は最新に戻る）
// 同点を「新しい順」にすると最新の数本にリンクが集中し、大半の記事がどこからもリンクされなくなる。
// posts は新しい順。postsMeta に無い記事（題名が取れない・転送・noindex）は候補にしない。
function pickRelated(currentFile, posts, postsMeta, count = 3) {
  const current = postsMeta[currentFile] || {};
  const at = posts.indexOf(currentFile);
  const n = posts.length;
  return posts
    .map((f, i) => ({ f, meta: postsMeta[f], distance: (i - at + n) % n }))
    .filter(c => c.f !== currentFile && c.meta && !c.meta.hidden)
    .map(c => {
      const sameTopic = [...(current.topics || [])].some(t => c.meta.topics && c.meta.topics.has(t));
      const sameArea = !!current.area && current.area === c.meta.area;
      return { ...c, score: (sameTopic ? 2 : 0) + (sameArea ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score || a.distance - b.distance)
    .slice(0, count)
    .map(c => c.f);
}

// 転送ページ・noindex の記事は、リンク先の候補にしない
function isHidden(html) {
  return /<meta\s+http-equiv=["']refresh["']/i.test(html) || /<meta\s+name=["']robots["'][^>]*noindex/i.test(html);
}

function buildRelatedHtml(currentFile, posts, postsMeta) {
  const others = pickRelated(currentFile, posts, postsMeta);
  const lines = [];
  lines.push('<div class="related">');
  lines.push('  <p class="related-title">関連記事</p>');
  lines.push('  <div class="related-links">');
  for (const f of others) {
    const meta = postsMeta[f];
    if (!meta) continue;
    lines.push(`    <a class="related-link" href="${f}">${shortLabel(meta.title)}</a>`);
  }
  lines.push('    <a class="related-link is-primary" href="index.html">ジャーナル一覧</a>');
  // タイトルにジャン/シーンが含まれれば、対応する特集へのトピックリンクを1本追加（回遊強化）
  const topic = matchTopicFeature(postsMeta[currentFile] && postsMeta[currentFile].title);
  if (topic) {
    lines.push(`    <a class="related-link is-primary" href="../features/${topic.slug}.html">${topic.label}</a>`);
    // SEO-114: 記事エリアを検出し、エリア×ジャンルの最適ハブを優先して出す。
    // エリアが特定できたがハブが無い場合も含め「エリア外のハブを無言で並べない」原則に従う。
    const articleTitle = postsMeta[currentFile] && postsMeta[currentFile].title;
    const areaSlug = detectArticleArea(currentFile, articleTitle, POLICY);
    // SEO-102: 特集にジャンルのハブが無ければ、話題のまとまりの代表の特集のハブを使う
    const hubSlug = hubSlugFor(topic);
    let hubsAdded = false;
    if (areaSlug) {
      const areaHub = findAreaHub(areaSlug, hubSlug, POLICY, MANIFEST);
      if (areaHub) {
        if (areaHub.type === 'area_genre') {
          const href = `../${areaHub.url}`;
          lines.push(
            `    <a class="related-link" href="${href}" onclick="trackEvent('internal_link_click',{link_url:'${href}',block:'journal_hub'})">${escapeHtml(areaHub.label)}</a>`
          );
          hubsAdded = true;
        } else if (areaHub.type === 'area_feature') {
          const featureSlug = areaHub.url.replace(/^features\//, '').replace(/\.html$/, '');
          if (featureSlug !== topic.slug) {
            // エリア特集ラベルを TOPIC_FEATURES から引く（語彙を一箇所に集約）
            const entry = TOPIC_FEATURES.find(([, s]) => s === featureSlug);
            const areaFeatureLabel = entry ? relabelForSlug(entry[2], featureSlug) : featureSlug;
            const href = `../${areaHub.url}`;
            lines.push(
              `    <a class="related-link" href="${href}" onclick="trackEvent('internal_link_click',{link_url:'${href}',block:'journal_hub'})">${escapeHtml(areaFeatureLabel)}</a>`
            );
            hubsAdded = true;
          }
        }
      }
      // エリアは特定できたが対応ハブが無い場合 → hubsAdded=false → 下の従来ハブにフォールバック
    }
    if (!hubsAdded) {
      // SEO-099: エリア不明 or エリア対応ハブ無しの場合のみ従来の特集単位ハブを使う
      const hubLinks = HUB_MAP.get(`features/${hubSlug}.html`) || [];
      for (const h of hubLinks) {
        const href = `../${h.url}`;
        lines.push(
          `    <a class="related-link" href="${href}" onclick="trackEvent('internal_link_click',{link_url:'${href}',block:'journal_hub'})">${escapeHtml(h.label)}</a>`
        );
      }
    }
  }
  lines.push('    <a class="related-link" href="../features/index.html">特集をもっと見る</a>');
  lines.push('    <a class="related-link" href="../index.html">全店舗を検索</a>');
  lines.push('  </div>');
  lines.push('</div>');
  return lines.join('\n');
}

// 旧テンプレートは related-wrap クラスを使う（2026-05 初期の5記事）。
// これらは既に手動キュレーション済みリンクを持つため対象外と判断し、件数と理由をログに残す。
const RE_OLD_FORMAT = /<div class="related-wrap">/;

function refreshFile(file, posts, postsMeta) {
  const fp = path.join(JOURNAL_DIR, file);
  let html = fs.readFileSync(fp, 'utf8');
  const re = /<div class="related">\s*<p class="related-title">[^<]*<\/p>\s*<div class="related-links">[\s\S]*?<\/div>\s*<\/div>/;
  if (!re.test(html)) {
    const reason = RE_OLD_FORMAT.test(html)
      ? '旧 related-wrap 形式（既存リンクあり・手動キュレーション保持・対象外）'
      : 'related block not found';
    return { file, changed: false, reason };
  }
  const next = buildRelatedHtml(file, posts, postsMeta);
  const updated = html.replace(re, next);
  if (updated === html) return { file, changed: false, reason: 'no diff' };
  fs.writeFileSync(fp, updated);
  return { file, changed: true };
}

function main() {
  const posts = listPosts();
  const postsMeta = {};
  for (const f of posts) {
    const html = fs.readFileSync(path.join(JOURNAL_DIR, f), 'utf8');
    const title = extractTitle(html);
    if (title) {
      postsMeta[f] = { title, topics: matchAllTopicSlugs(title), area: detectArticleArea(f, title, POLICY), hidden: isHidden(html) };
    }
  }
  console.log(`Found ${posts.length} posts`);
  let changed = 0;
  let skippedOld = 0;
  for (const f of posts) {
    const r = refreshFile(f, posts, postsMeta);
    if (r.changed) {
      changed++;
    } else {
      if (r.reason && r.reason.includes('旧 related-wrap')) skippedOld++;
      else console.log(`SKIP ${f}: ${r.reason}`);
    }
  }
  if (skippedOld > 0) {
    console.log(`SKIP（対象外）${skippedOld}件: 旧 related-wrap 形式。既存の手動キュレーション済みリンクを保持します。`);
  }
  console.log(`Updated ${changed}/${posts.length} files`);
  // SEO-149: 本文冒頭の「合わせて読む」（SEO-070 の区画）を、区画の無い記事にだけ入れる。新しい記事に入れる経路が
  // 無く、09-19 以降の記事に入っていなかった。既にある区画は書き換えない（docs/decisions/0015 の5）。
  // 件数をそろえる下の処理より前に置く（入れた区画のリンク文も同じ実行でそろう）
  try {
    const added = require('./inject_journal_feature_cta').run({ addOnly: true }).filter(r => r.status === 'added');
    console.log(`本文冒頭の「合わせて読む」を入れた: ${added.length} 本${added.length ? `（${added.map(r => r.file).join(', ')}）` : ''}`);
  } catch (e) {
    console.log(`⚠️ 本文冒頭の「合わせて読む」を入れられなかった: ${e.message}`);
  }
  // 記事末の「この記事で紹介したお店」「あわせて読みたい特集」（scripts/lib/journal_next_block.js）。新しい記事に入れる経路。
  // 店のカードと題名から決まるので、再実行しても同じ結果（冪等）。失敗しても関連リンクの更新は残す
  try {
    const r = require('./add_journal_next_block').run({});
    console.log(`記事末の店舗・特集ブロックを入れ直した: ${r.changed.length} 本`);
  } catch (e) {
    console.log(`⚠️ 記事末の店舗・特集ブロックを入れられなかった: ${e.message}`);
  }
  // SEO-147: 本文の「合わせて読む」なども含め、特集へのリンク文の「N選」をリンク先の掲載数にそろえる。
  // 掲載店の入れ替えで特集の件数が変わった日も、次の日次ジャーナルで追いつく（冪等・失敗しても関連リンクの更新は残す）
  try {
    const synced = syncAll({ target: 'journal', write: true });
    console.log(`特集へのリンク文の件数をそろえた: ${synced.changed.length} 本`);
  } catch (e) {
    console.log(`⚠️ 特集へのリンク文の件数をそろえられなかった: ${e.message}`);
  }
}

if (require.main === module) main();
module.exports = { TOPIC_FEATURES, matchTopicFeature, matchAllTopicSlugs, hasOwnHubs, hubSlugFor, pickRelated, isHidden, buildRelatedHtml };
