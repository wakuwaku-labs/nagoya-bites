'use strict';
/**
 * X 自動投稿（SNS-001）の文面づくりと検査の唯一の情報源。
 * 投稿（scripts/post_journal_to_x.js）と見張り役（scripts/check_x_post_health.js）が同じ判定を使う。
 * 計画書: docs/x-auto-posting-plan-2026-10.md の 5 章。
 *
 * - 文面の候補は上から順に試し、検査を通った最初のものを使う（postCandidates）:
 *   1. 保存した文面（data/x_post_drafts/<date>.json）… ジャーナルを作る Mac 側で Claude が書き、
 *      本文の数字がすべて「記事の原文の引用（evidence）」にあることを確かめたもの（P-476・docs/decisions/0047）
 *   2. 題名＋記事の「知っておきたいポイント」の1項目（記事の文をそのまま使う）
 *   3. 題名だけの定型
 * - 検査は検証できる事実だけで行う（CLAUDE.md 制約10）:
 *   X の数え方の文字数・文面の数字が記事の本文にあるか・使わない言い方・UTM・過去の投稿との重複
 * - npm 依存を足さない。OAuth 1.0a の署名は Node 標準の crypto で書く
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { brandViolations } = require('./brand_policy');

const ROOT = path.resolve(__dirname, '..', '..');

// ── X の文字数の数え方（twitter-text v3 の設定と同じ）──────────────────────
// 下の範囲の文字は 1、それ以外（日本語・絵文字など）は 2。URL は長さに関係なく 23。上限 280。
const WEIGHT_ONE_RANGES = [[0x0000, 0x10ff], [0x2000, 0x200d], [0x2010, 0x201f], [0x2032, 0x2037]];
const URL_WEIGHT = 23;
const URL_RE = /https?:\/\/[^\s　]+/g;

function charWeight(cp) {
  return WEIGHT_ONE_RANGES.some(([a, b]) => cp >= a && cp <= b) ? 1 : 2;
}

/** X が数える文字数（日本語=2・URL=23）。 */
function weightedLength(text) {
  let total = 0;
  let last = 0;
  const s = String(text || '').normalize('NFC');
  for (const m of s.matchAll(URL_RE)) {
    total += plainWeight(s.slice(last, m.index)) + URL_WEIGHT;
    last = m.index + m[0].length;
  }
  return total + plainWeight(s.slice(last));
}

function plainWeight(s) {
  let n = 0;
  for (const ch of s) n += charWeight(ch.codePointAt(0));
  return n;
}

// ── 文面の部品 ─────────────────────────────────────────────────────────
function loadJson(rel, root = ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
}

function loadPolicy(root = ROOT) {
  return loadJson('data/x_post_policy.json', root);
}

/** 記事の識別子（URL の末尾から .html を除いたもの）。docs/sns-utm-convention.md の決まり。 */
function articleUrl(entry, policy) {
  const base = String(policy.siteBase || '').replace(/\/+$/, '');
  return `${base}/journal/${entry.slug}.html`;
}

/** content を渡すと utm_content も付ける（文面の作り方ごとの反応を比べるため。定型は付けない）。 */
function utmUrl(entry, policy, content) {
  const u = new URL(articleUrl(entry, policy));
  u.searchParams.set('utm_source', policy.utm.source);
  u.searchParams.set('utm_medium', policy.utm.medium);
  u.searchParams.set('utm_campaign', entry.slug);
  if (content) u.searchParams.set('utm_content', content);
  if (entry.cardTag) u.searchParams.set('v', entry.cardTag); // リンクカードの写真の読み直し（--card-tag）
  return u.toString();
}

/** 題名に出てくる地名（「」の中の店名は除く）を1つだけハッシュタグにする。長い語から照合する。 */
function areaHashtag(title, policy) {
  const outside = String(title || '').replace(/「[^」]*」/g, ' ');
  const words = [...(policy.areaHashtagWords || [])].sort((a, b) => b.length - a.length);
  for (const w of words) if (outside.includes(w)) return `#${w}`;
  return null;
}

function hashtagsFor(entry, policy) {
  const tags = [...(policy.baseHashtags || [])];
  const area = areaHashtag(entry.title, policy);
  if (area && !tags.includes(area)) tags.push(area);
  return tags.slice(0, Math.max(0, policy.maxHashtags || 0));
}

/**
 * 投稿の前に待つ秒数を決める（純粋関数・data/x_post_policy.json の postSlot）。
 * date が JST の今日でなければ 0（過去の日の手動実行・やり直し）／土日は 0／枠が無ければ 0／
 * 今が枠の時刻より前なら差の秒数／過ぎていれば 0。
 * 返り値: { waitSeconds, slot, reason }（reason = wait / not_today / weekend / no_slot / passed）
 */
function planWait({ policy, date, now = new Date() }) {
  const jst = new Date(now.getTime() + 9 * 3600000); // UTC の getter で JST の値が読める
  const today = jst.toISOString().slice(0, 10);
  const day = jst.getUTCDay();
  const weekend = day === 0 || day === 6;
  const ps = (policy && policy.postSlot) || {};
  const slot = weekend ? ps.weekend : ps.weekday;
  if (date !== today) return { waitSeconds: 0, slot: slot || null, reason: 'not_today' };
  if (!slot) return { waitSeconds: 0, slot: null, reason: weekend ? 'weekend' : 'no_slot' };
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(slot));
  if (!m) return { waitSeconds: 0, slot, reason: 'no_slot' };
  const target = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate(), Number(m[1]), Number(m[2]));
  const diff = Math.ceil((target - jst.getTime()) / 1000);
  if (diff <= 0) return { waitSeconds: 0, slot, reason: 'passed' };
  return { waitSeconds: diff, slot, reason: 'wait' };
}

/** その日の投稿枠の時刻（ミリ秒）。枠が無ければ null。見張り役が「まだ枠の前」を投稿の抜けと数えないために使う。 */
function slotTime({ policy, date }) {
  const start = Date.parse(`${date}T00:00:00+09:00`);
  if (!Number.isFinite(start)) return null;
  const plan = planWait({ policy, date, now: new Date(start) });
  return plan.reason === 'wait' ? start + plan.waitSeconds * 1000 : null;
}

/** X の文面に限って題名の言い方を置き換える（data/x_post_policy.json の titleRewrites）。 */
function rewriteTitle(title, policy) {
  let t = String(title || '').trim();
  for (const r of policy.titleRewrites || []) t = t.replace(new RegExp(r.pattern, 'g'), r.replace);
  return t;
}

function compose({ header, title, url, hashtags }) {
  const lines = [];
  if (header) lines.push(header);
  lines.push(title, '', url);
  if (hashtags.length) lines.push(hashtags.join(' '));
  return lines.join('\n');
}

/**
 * 定型の文面を作る。280 を超えるときは、ハッシュタグ → 見出しの順に削る。題名は途中で切らない。
 * 返り値: { ok, text, url, hashtags, weighted, reason }
 */
function buildTemplatePost(entry, policy) {
  if (!entry || !entry.slug || !entry.title) return { ok: false, reason: 'missing_entry_fields' };
  const url = utmUrl(entry, policy);
  const title = rewriteTitle(entry.title, policy);
  const max = policy.maxWeightedLength || 280;
  const tags = hashtagsFor(entry, policy);
  const candidates = [];
  for (let n = tags.length; n >= 0; n--) candidates.push({ header: policy.header, hashtags: tags.slice(0, n) });
  candidates.push({ header: '', hashtags: [] });
  for (const c of candidates) {
    const text = compose({ header: c.header, title, url, hashtags: c.hashtags });
    const weighted = weightedLength(text);
    if (weighted <= max) return { ok: true, text, url, hashtags: c.hashtags, weighted };
  }
  return { ok: false, reason: 'too_long', weighted: weightedLength(compose({ header: '', title, url, hashtags: [] })) };
}

/** 本文の下に空行・URL・ハッシュタグを付ける。280 を超えるときはハッシュタグから削る。 */
function withLink(body, url, tags, max) {
  for (let n = tags.length; n >= 0; n--) {
    const lines = [body, '', url];
    if (n) lines.push(tags.slice(0, n).join(' '));
    const text = lines.join('\n');
    const weighted = weightedLength(text);
    if (weighted <= max) return { text, weighted, hashtags: tags.slice(0, n) };
  }
  return null;
}

// ── ポイント入りの定型（保存した文面が使えない日の代わり）────────────────────
/** 記事の「ここがポイント」（旧「先に結論」）または「知っておきたいポイント」（insider-box の箇条書き）を、読める文字にして返す。 */
function insiderPoints(html) {
  const m = String(html || '').match(/class="insider-box[^"]*"[\s\S]*?<\/ul>/);
  if (!m) return [];
  // 札（span）は空白を入れずに外す（「向く人: …」と読める形。htmlToText はタグを空白にする）
  return [...m[0].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((x) => htmlToText(x[1].replace(/<\/?span[^>]*>/g, '')).trim()).filter(Boolean);
}

/**
 * 題名＋ポイント1項目の文面。ポイントは記事の文をそのまま使い、途中で切らない。
 * 280 に収まるポイントごとに1つずつ、記事の順で返す（収まるものが無ければ空の配列）。
 */
function buildPointPosts(entry, policy, html) {
  if (!entry || !entry.slug || !entry.title) return [];
  const title = rewriteTitle(entry.title, policy);
  const url = utmUrl(entry, policy, 'point');
  const max = policy.maxWeightedLength || 280;
  const out = [];
  insiderPoints(html).forEach((point, i) => {
    const body = [policy.header, title, '', point].filter((x, j) => j > 0 || x).join('\n');
    const r = withLink(body, url, hashtagsFor(entry, policy), max);
    if (r) out.push({ ok: true, mode: 'template-point', point: i, url, ...r });
  });
  return out;
}

// ── 保存した文面（Mac 側の Claude が書く）──────────────────────────────────
const DRAFT_DIR = 'data/x_post_drafts';

function draftPath(date, root = ROOT) {
  return path.join(root, DRAFT_DIR, `${date}.json`);
}

/** 返り値: { draft } か { draft: null, reason }。 */
function loadDraft(date, root = ROOT) {
  const p = draftPath(date, root);
  if (!fs.existsSync(p)) return { draft: null, reason: 'draft_missing' };
  try {
    return { draft: JSON.parse(fs.readFileSync(p, 'utf8')) };
  } catch (_) {
    return { draft: null, reason: 'draft_bad_json' };
  }
}

/** 引用と記事を突き合わせるための形（空白を除き、全角を半角に、桁区切りを外す）。 */
function compactForQuote(s) {
  return normalizeDigits(String(s || '').normalize('NFKC')).replace(/\s+/g, '');
}

/**
 * 「なぜ◯◯なのか」（2026-11-23 本人「なぜ今池というエリアにこだわって選んだか？がないので説得力がない、読みたいと思えない」）。
 * 記事に「なぜ◯◯なのか」の節がある日は、本文の1行目（フック）の直後に why（1〜2文）を必須にする。
 * why は節の本文から取った事実だけ: 引用（evidence）の1つが節の見出しのすぐ後ろ（WHY_WINDOW 字以内）に無ければ落とす。
 * ◯選の記事なのに節が無い日は補えないので落とす（ジャーナルの検査 項目20 と同じ。定型の投稿に戻る）。
 */
const WHY_RE = /なぜ([^\s。、]{1,20}?)なのか/;
const WHY_WINDOW = 450; // 節は2〜3段落（実際の記事で240〜340字）。平文にすると次の見出しが見えないので字数で区切る
function whyIssues(draft, entry, articleText, body, ev) {
  const art = compactForQuote(articleText);
  const m = WHY_RE.exec(art);
  if (!m) return /[0-9一二三四五六七八九十]+選/.test(String((entry && entry.title) || '')) ? ['draft_why_section_missing_in_article'] : [];
  const f = [];
  const why = typeof draft.why === 'string' ? draft.why.trim() : '';
  if (!why) return ['draft_why_missing'];
  if (weightedLength(why) > 130) f.push(`draft_why_too_long:${weightedLength(why)}`);
  if ((why.match(/[。！？]/g) || []).length > 2) f.push('draft_why_too_many_sentences');
  const rest = body.split('\n').slice(1).join('');
  if (!compactForQuote(rest).startsWith(compactForQuote(why))) f.push('draft_why_not_after_first_line');
  const win = art.slice(m.index, m.index + m[0].length + WHY_WINDOW);
  if (!ev.some((e) => win.includes(compactForQuote(e)))) f.push('draft_why_evidence_not_in_section');
  return f;
}

/**
 * 保存した文面の検査。返り値は落ちた理由の配列（空なら通過）。
 * 本文の数字は「記事のどこかにある」では足りず、すべて引用（evidence）の中になければならない。
 * 引用は記事の原文そのまま（空白と全角・半角の違いだけ許す）。数字を別の品に付け替える誤りを防ぐ。
 */
function checkDraft(draft, { entry, policy, articleText }) {
  const cfg = policy.draft || {};
  if (!draft || typeof draft !== 'object') return ['draft_missing'];
  const f = [];
  if (!entry || draft.slug !== entry.slug) f.push('draft_slug_mismatch');
  const types = Object.keys(cfg.types || {});
  if (!types.includes(draft.type)) f.push(`draft_type_unknown:${draft.type}`);
  const body = typeof draft.body === 'string' ? draft.body.trim() : '';
  if (!body) f.push('draft_body_empty');
  if (/https?:\/\//i.test(body)) f.push('draft_body_has_url');
  const bodyBrand = body ? brandViolations(body) : [];
  if (bodyBrand.length) f.push(`draft_body_brand:${bodyBrand.join('/')}`);
  if (/(^|\s)[#＃][^\s#＃]/.test(body)) f.push('draft_body_has_hashtag');
  const w = weightedLength(body);
  if (w > (cfg.maxBodyWeighted || 230)) f.push(`draft_body_too_long:${w}`);
  const ev = Array.isArray(draft.evidence) ? draft.evidence.filter((x) => typeof x === 'string' && x.trim()) : [];
  const maxItems = cfg.evidenceMaxItems || 6;
  if (!ev.length || ev.length > maxItems || ev.length !== (draft.evidence || []).length) f.push(`draft_evidence_count:${ev.length}`);
  const article = compactForQuote(articleText);
  ev.forEach((e, i) => {
    const len = [...e.trim()].length;
    if (len < (cfg.evidenceMinChars || 10) || len > (cfg.evidenceMaxChars || 160)) f.push(`draft_evidence_length:${i}`);
    else if (!article.includes(compactForQuote(e))) f.push(`draft_evidence_not_in_article:${i}`);
  });
  if (body) {
    const missing = numbersMissingFromArticle(body, ev.join(' \n '));
    if (missing.length) f.push(`draft_numbers_not_in_evidence:${missing.join(',')}`);
  }
  f.push(...whyIssues(draft, entry, articleText, body, ev));
  // 返信（続き）。本文と同じく、数字はすべて引用の中になければならない
  if (draft.replies !== undefined) {
    const replies = Array.isArray(draft.replies) ? draft.replies : null;
    const maxReplies = maxDraftReplies(policy);
    if (!replies || replies.length > maxReplies) f.push(`draft_replies_count:${replies ? replies.length : 'not_array'}`);
    else {
      replies.forEach((r, i) => {
        const t = typeof r === 'string' ? r.trim() : '';
        if (!t) f.push(`draft_reply_empty:${i}`);
        else {
          if (/https?:\/\//i.test(t)) f.push(`draft_reply_has_url:${i}`);
          const rb = brandViolations(t);
          if (rb.length) f.push(`draft_reply_brand:${i}:${rb.join('/')}`);
          if (/(^|\s)[#＃][^\s#＃]/.test(t)) f.push(`draft_reply_has_hashtag:${i}`);
          const rw = weightedLength(t);
          if (rw > (cfg.maxReplyWeighted || 270)) f.push(`draft_reply_too_long:${i}:${rw}`);
          const miss = numbersMissingFromArticle(t, ev.join(' \n '));
          if (miss.length) f.push(`draft_reply_numbers_not_in_evidence:${i}:${miss.join(',')}`);
        }
      });
    }
  }
  return f;
}

/**
 * 見やすさの検査（2026-11-23 本人「X が見にくい。もっと改行・「・」・かっこを使って見やすく」）。
 * 返り値は直してほしい点の配列（空なら通過）。落としはせず、書き手が書き直させるのに使う（write_x_draft.js）。
 *   layout_long_line:<行番号>   1行が X の数え方で maxLineWeighted（既定 64＝全角32字）を超える
 *   layout_two_sentences:<行番号> 1行に「。」で終わる文が2つ以上ある（1文ごとに改行していない）
 *   layout_bullet_no_label:<行番号> 「・」の箇条書きが3行以上あるのに、その行の頭に「予算：」のような見出しが無い
 */
function layoutIssues(text, { maxLineWeighted = 64 } = {}) {
  const issues = [];
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    if (weightedLength(line) > maxLineWeighted) issues.push(`layout_long_line:${i + 1}`);
    if (/[。！？!?][^。！？!?」）)\s]/.test(line)) issues.push(`layout_two_sentences:${i + 1}`);
  });
  // 箇条書きが3行以上あるまとまりは、各行の頭に「予算：」のような見出しを付ける（2026-11-23 本人
  // 「羅列している情報がどんな情報かわからない」）。2行までは短いので見出しなしでよい
  const lines = String(text || '').split('\n').map((x) => x.trim());
  const bullets = lines.map((l, i) => ({ l, i })).filter((x) => x.l.startsWith('・'));
  if (bullets.length >= 3) {
    for (const { l, i } of bullets) if (!BULLET_LABEL_RE.test(l)) issues.push(`layout_bullet_no_label:${i + 1}`);
  }
  return issues;
}

/** 見出しつきの箇条書き「・予算：1人2,000円ほど」。見出しは全角1〜6字（記号・数字なし）か「店名」＋全角の「：」 */
const BULLET_LABEL_RE = /^・(?:「[^」]{1,24}」(?:（[^）]{1,12}）)?|[^\s：:0-9０-９「」（）()【】・]{1,6})：\S/;

/** 本文と返信の見やすさの検査をまとめる（返信は reply<番号>_ を頭に付ける）。 */
function draftLayoutIssues(draft, policy) {
  const max = ((policy && policy.draft) || {}).maxLineWeighted || 64;
  const out = layoutIssues(draft && draft.body, { maxLineWeighted: max });
  (Array.isArray(draft && draft.replies) ? draft.replies : []).forEach((r, i) => {
    for (const x of layoutIssues(r, { maxLineWeighted: max })) out.push(`reply${i}_${x}`);
  });
  return out;
}

/** 保存した文面の続きの上限。長いポストの日（longPost.enabled）は maxSections まで書かせる。 */
function maxDraftReplies(policy) {
  const base = ((policy && policy.draft) || {}).maxReplies ?? 3;
  const lp = (policy && policy.longPost) || {};
  return lp.enabled === true ? Math.max(base, Number(lp.maxSections) || base) : base;
}

/**
 * 長いポスト（X プレミアム）の文面。本文と続きを空行で区切って1つにし、URL・ハッシュタグ・写真のクレジットは後ろのまま。
 * 使わない日は null: longPost が無効・保存した文面でない・続きが無い・上限（longPost.maxWeighted）を超える。
 */
function longPostText(built, policy) {
  const lp = (policy && policy.longPost) || {};
  if (lp.enabled !== true || !built || built.mode !== 'draft' || !built.body) return null;
  const replies = Array.isArray(built.replies) ? built.replies : [];
  if (!replies.length || !String(built.text || '').startsWith(built.body)) return null;
  const text = [built.body, ...replies].join('\n\n') + built.text.slice(built.body.length);
  return weightedLength(text) <= (Number(lp.maxWeighted) || 3000) ? text : null;
}

/** 返信の文面（保存した文面の replies。空白だけのものは除く）。 */
function draftReplies(draft) {
  return (Array.isArray(draft && draft.replies) ? draft.replies : [])
    .filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim());
}

/**
 * 返信の送る前の検査。返り値は落ちた理由の配列（空なら通過）。
 * 数字が記事の本文にあるか・使わない言い方・長さを見る（本文は validatePost が見る）。
 */
function validateReplies(replies, { policy, articleText, root = ROOT }) {
  const f = [];
  const max = (policy.draft || {}).maxReplyWeighted || 270;
  (replies || []).forEach((t, i) => {
    const w = weightedLength(t);
    if (w > max) f.push(`reply${i}_too_long:${w}`);
    const missing = numbersMissingFromArticle(t, articleText);
    if (missing.length) f.push(`reply${i}_numbers_not_in_article:${missing.join(',')}`);
    const words = wordingViolations(t, root);
    if (words.length) f.push(`reply${i}_wording:${words.join(',')}`);
    const brand = brandViolations(t, { root });
    if (brand.length) f.push(`reply${i}_brand:${brand.join('/')}`);
    if ((String(t).match(URL_RE) || []).length) f.push(`reply${i}_has_url`);
  });
  return f;
}

/** 保存した文面＋URL（utm_content=型）＋ハッシュタグ。 */
function buildDraftPost(draft, entry, policy) {
  const url = utmUrl(entry, policy, draft.type);
  const body = String(draft.body || '').trim();
  const r = withLink(body, url, hashtagsFor(entry, policy), policy.maxWeightedLength || 280);
  if (!r) return { ok: false, mode: 'draft', reason: 'too_long' };
  const replies = draftReplies(draft);
  return { ok: true, mode: 'draft', type: draft.type, url, body, ...r, ...(replies.length ? { replies } : {}) };
}

/**
 * 文面の候補を、使いたい順に返す。各候補は { mode, text, weighted, ... } か、作れなかったときは { mode, failures }。
 * 送る前の検査（validatePost）は呼び出し側で行い、通った最初の候補を使う。
 */
function postCandidates({ entry, policy, date, html, root = ROOT }) {
  const out = [];
  const cfg = policy.draft || {};
  if (cfg.useInPost) {
    const { draft, reason } = loadDraft(date, root);
    if (!draft) out.push({ mode: 'draft', failures: [reason] });
    else {
      const failures = checkDraft(draft, { entry, policy, articleText: htmlToText(html) });
      if (failures.length) out.push({ mode: 'draft', failures });
      else {
        const b = buildDraftPost(draft, entry, policy);
        // 返信の検査に落ちたら、保存した文面は使わない（定型に戻る）
        const rf = b.ok && b.replies ? validateReplies(b.replies, { policy, articleText: htmlToText(html), root }) : [];
        out.push(b.ok && !rf.length ? { ...b, ...(draft.plan && typeof draft.plan === 'object' ? { plan: draft.plan } : {}), ...(draft.topic_experiment && typeof draft.topic_experiment === 'object' ? { topic_experiment: draft.topic_experiment } : {}) } : { mode: 'draft', failures: b.ok ? rf : [b.reason] });
      }
    }
  }
  if ((policy.template || {}).points) out.push(...buildPointPosts(entry, policy, html));
  const t = buildTemplatePost(entry, policy);
  out.push(t.ok ? { ...t, mode: 'template' } : { mode: 'template', failures: [t.reason] });
  return out;
}

// ── 検査 ────────────────────────────────────────────────────────────────
/** HTML から読める文字だけを取り出す（script・style・タグを除く）。 */
function htmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/\s+/g, ' ');
}

/** 全角数字を半角に、桁区切りのカンマを外す。 */
function normalizeDigits(s) {
  return String(s || '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/(\d)[,，](?=\d{3})/g, '$1');
}

/** 文面（URL とハッシュタグを除く）に出る数字のうち、記事の本文に無いもの。 */
function numbersMissingFromArticle(text, articleText) {
  const body = normalizeDigits(String(text || '').replace(URL_RE, ' ').replace(/#[^\s#]+/g, ' '));
  const article = normalizeDigits(articleText);
  const nums = [...new Set(body.match(/\d+(?:\.\d+)?/g) || [])];
  return nums.filter((n) => !new RegExp(`(^|[^\\d.])${n.replace('.', '\\.')}($|[^\\d])`).test(article));
}

/** data/selection_wording_policy.json の error 語のうち、文面に出るもの。 */
function wordingViolations(text, root = ROOT) {
  const { loadPolicy: loadWording, compilePolicy } = require('../audit_selection_wording');
  const { terms } = compilePolicy(loadWording(root));
  return terms
    .filter((t) => t.severity === 'error')
    .filter((t) => new RegExp(t.pattern).test(text))
    .map((t) => t.id);
}

/**
 * 投稿前の検査。返り値は落ちた理由の配列（空なら通過）。
 * articleText: 記事の本文の文字（htmlToText 済み）。recentTexts: 過去の投稿の文面。
 */
function validatePost(text, { entry, policy, articleText, recentTexts = [], root = ROOT, allowNoUrl = false }) {
  const failures = [];
  const max = policy.maxWeightedLength || 280;
  const w = weightedLength(text);
  if (w > max) failures.push(`too_long:${w}`);
  const missing = numbersMissingFromArticle(text, articleText);
  if (missing.length) failures.push(`numbers_not_in_article:${missing.join(',')}`);
  const words = wordingViolations(text, root);
  if (words.length) failures.push(`wording:${words.join(',')}`);
  const brand = brandViolations(text, { root });
  if (brand.length) failures.push(`brand:${brand.join('/')}`);
  const urls = String(text).match(URL_RE) || [];
  // allowNoUrl は URL あり／なしの実験（判断記録 0058）の「なし」の日だけ。URL が 1 本あるときの検査は変えない
  if (urls.length === 0 && allowNoUrl) { /* URL なしを許す */ }
  else if (urls.length !== 1) failures.push(`url_count:${urls.length}`);
  else {
    let u;
    try { u = new URL(urls[0]); } catch (_) { u = null; }
    const expected = articleUrl(entry, policy);
    if (!u || `${u.origin}${u.pathname}` !== expected) failures.push('url_not_article');
    else if (u.searchParams.get('utm_source') !== policy.utm.source
      || u.searchParams.get('utm_medium') !== policy.utm.medium
      || u.searchParams.get('utm_campaign') !== entry.slug) failures.push('utm_missing');
  }
  if (recentTexts.some((t) => String(t).trim() === String(text).trim())) failures.push('duplicate_recent');
  return failures;
}

// ── URL あり／なしの実験（既定オフ・判断記録 0058 は提案の段階）────────────────
/**
 * その日の割り当て。policy.urlExperiment.enabled が true のときだけ { experiment, url_variant: 'url'|'no_url' } を返す。
 * 日付と実験 ID から決まる（再実行・やり直しでも同じ日は同じ）。オフ・期間外は null＝今までどおり URL 必須。
 */
function urlVariantFor(date, policy) {
  const cfg = policy && policy.urlExperiment;
  if (!cfg || cfg.enabled !== true || !cfg.id) return null;
  if (cfg.since && String(date) < String(cfg.since)) return null;
  if (cfg.until && String(date) > String(cfg.until)) return null;
  const share = typeof cfg.noUrlShare === 'number' ? Math.min(1, Math.max(0, cfg.noUrlShare)) : 0.5;
  const h = crypto.createHash('sha256').update(`${cfg.id}:${date}`).digest().readUInt32BE(0) / 0x100000000;
  return { experiment: String(cfg.id), url_variant: h < share ? 'no_url' : 'url' };
}

/** 文面から URL を除く（行ごと消え、空行は 1 つにまとめる）。ハッシュタグ・本文はそのまま。 */
function stripUrl(text) {
  return String(text).replace(URL_RE, '').replace(/[ 　]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/\n\s*$/, '').trim();
}

// ── 台帳 ────────────────────────────────────────────────────────────────
const LOG_REL = 'data/x_post_log.json';
const HEALTH_REL = 'data/x_post_health.json';

function readLog(root = ROOT) {
  try { return loadJson(LOG_REL, root); } catch (_) { return { version: 1, posts: [] }; }
}

function writeJson(rel, data, root = ROOT) {
  fs.writeFileSync(path.join(root, rel), JSON.stringify(data, null, 2) + '\n');
}

/** 毎日 18:00 の1本に数えない行か（手動の動画・昼の2本目）。 */
const isSidePost = (p) => p.kind === 'video' || p.kind === 'second';

/** その記事が投稿済み（または X が重複として拒んだ＝届いている）か。 */
function alreadyPosted(log, slug) {
  return (log.posts || []).some((p) => p.slug === slug && (p.status === 'posted' || p.status === 'duplicate'));
}

function recentTexts(log, today, days) {
  const since = new Date(`${today}T00:00:00+09:00`).getTime() - days * 86400000;
  return (log.posts || [])
    .filter((p) => p.text && p.status === 'posted' && new Date(p.posted_at || p.attempted_at).getTime() >= since)
    .map((p) => p.text);
}

// ── OAuth 1.0a（HMAC-SHA1）──────────────────────────────────────────────
function pct(s) {
  return encodeURIComponent(String(s)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * OAuth 1.0a の Authorization ヘッダーを作る。
 * params: 署名に含めるクエリ・フォームの値（JSON の本文は含めない＝X API v2 の POST /2/tweets）。
 */
function oauthHeader({ method, url, params = {}, consumerKey, consumerSecret, token, tokenSecret, nonce, timestamp }) {
  const oauth = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: nonce || crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(timestamp || Math.floor(Date.now() / 1000)),
    oauth_token: token,
    oauth_version: '1.0',
  };
  const all = { ...params, ...oauth };
  const paramString = Object.keys(all).sort().map((k) => `${pct(k)}=${pct(all[k])}`).join('&');
  const base = [method.toUpperCase(), pct(url), pct(paramString)].join('&');
  const key = `${pct(consumerSecret)}&${pct(tokenSecret)}`;
  oauth.oauth_signature = crypto.createHmac('sha1', key).update(base).digest('base64');
  return 'OAuth ' + Object.keys(oauth).sort().map((k) => `${pct(k)}="${pct(oauth[k])}"`).join(', ');
}

/**
 * X の応答を、人が直すべき原因の分類に変える。
 * auth = 鍵が無効（401）/ forbidden = 権限・アプリ設定（403）/ duplicate = 同じ文面の投稿（403）/
 * payment = 残高・上限（402 か、本文に credit・billing・spend）/ rate = 回数の上限（429）/ server = X 側の不調（5xx）
 */
function classifyError(status, body) {
  const s = typeof body === 'string' ? body : JSON.stringify(body || {});
  if (/duplicate/i.test(s)) return 'duplicate';
  if (status === 402 || /credit|billing|spend|payment|usage cap/i.test(s)) return 'payment';
  if (status === 401) return 'auth';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'rate';
  if (status >= 500) return 'server';
  return 'unknown';
}

/** 人が直す必要がある失敗か（見張り役がすぐ警報を出す）。 */
const HUMAN_ACTION_ERRORS = new Set(['auth', 'forbidden', 'payment']);

module.exports = {
  ROOT, LOG_REL, HEALTH_REL, HUMAN_ACTION_ERRORS,
  weightedLength, loadPolicy, articleUrl, utmUrl, areaHashtag, hashtagsFor, planWait, slotTime, rewriteTitle, buildTemplatePost,
  DRAFT_DIR, draftPath, loadDraft, checkDraft, maxDraftReplies, longPostText, layoutIssues, draftLayoutIssues, draftReplies, validateReplies, buildDraftPost, insiderPoints, buildPointPosts, postCandidates,
  urlVariantFor, stripUrl, htmlToText, normalizeDigits, numbersMissingFromArticle, wordingViolations, validatePost,
  readLog, writeJson, isSidePost, alreadyPosted, recentTexts, oauthHeader, classifyError, pct,
};
