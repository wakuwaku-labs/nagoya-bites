#!/usr/bin/env node
'use strict';
/**
 * X の昼の投稿（1日の2本目）の文面を、記事の公開と同じ回に Mac で書いて保存する（docs/decisions/0095）。
 * scripts/run_journal_local.sh の 5i2 が呼ぶ。検査を通った文面だけを data/x_second_drafts/<date>.json に書く。
 * 書けない日は何も書かない（2本目が出ないだけで、公開と 18:00 の投稿には影響しない）。
 *
 * 使い方: node scripts/write_x_second.js [--date YYYY-MM-DD] [--claude-bin PATH] [--dry-run] [--force]
 * 終了コードは常に 0（引数の誤りだけ 2）。
 */
const fs = require('fs');
const path = require('path');
const X = require('./lib/x_post');
const BP = require('./lib/brand_policy');
const { findEntry, todayJst } = require('./post_journal_to_x');
const W = require('./write_x_draft');
const S = require('./post_second_to_x');

const PROMPT_REL = 'docs/x-second-prompt.md';

function parseArgs(argv) {
  const a = { claudeBin: process.env.CLAUDE_BIN || 'claude' };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--date') a.date = argv[++i];
    else if (k === '--claude-bin') a.claudeBin = argv[++i];
    else if (k === '--dry-run') a.dryRun = true;
    else if (k === '--force') a.force = true;
    else throw new Error(`知らない引数: ${k}`);
  }
  if (a.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(a.date)) throw new Error('--date は YYYY-MM-DD');
  if (!a.claudeBin) throw new Error('--claude-bin が空');
  return a;
}

function buildPrompt({ root, entry, material, mainBody, previous }) {
  const md = fs.readFileSync(path.join(root, PROMPT_REL), 'utf8');
  const { loadPolicy, compilePolicy } = require('./audit_selection_wording');
  const words = compilePolicy(loadPolicy(root)).terms.filter((t) => t.severity === 'error').map((t) => `- ${t.label || t.pattern}`);
  return [
    md.slice(md.indexOf('\n---\n') + 5).trim(),
    '', '## 使わない言い方', ...words, ...BP.brandNgLines(root),
    '', '## 18:00 の投稿の本文（これとは別の切り口にする）', mainBody || '（まだ無い）',
    '', '## 記事', `題名: ${entry.title}`, '', material,
    ...(previous ? ['', '## 前の案は検査に落ちました', `落ちた理由: ${previous.reason}`, `前の案: ${previous.raw}`, '理由を直した案を、同じ形の JSON だけで返してください。'] : []),
  ].join('\n');
}

async function run(args = {}, { root = X.ROOT, now = new Date(), call = W.callClaude } = {}) {
  const policy = X.loadPolicy(root);
  const cfg = policy.secondPost || {};
  const date = args.date || todayJst(now);
  const out = { date, attempts: [] };
  if (cfg.enabled !== true || (cfg.since && date < cfg.since)) return { ...out, result: 'off' };
  const entry = findEntry(date, root);
  if (!entry || entry.status === 'withdrawn') return { ...out, result: 'no_journal' };
  const file = S.draftFile(date, root);
  if (fs.existsSync(file) && !args.force && !args.dryRun) return { ...out, result: 'exists' };
  const htmlPath = path.join(root, 'journal', `${entry.slug}.html`);
  if (!fs.existsSync(htmlPath)) return { ...out, result: 'failed', reason: 'article_html_missing' };
  const html = fs.readFileSync(htmlPath, 'utf8');
  const main = X.loadDraft(date, root).draft;
  const mainBody = main && main.body;
  const ctx = { entry, policy, root, articleText: X.htmlToText(html), recentTexts: X.recentTexts(X.readLog(root), date, policy.duplicateWindowDays || 30), mainBody };
  const material = W.articleMaterial(html);
  let previous = null;
  const max = Math.max(1, Number(cfg.attempts) || 1);
  for (let i = 1; i <= max; i++) {
    const r = await call(args.claudeBin, buildPrompt({ root, entry, material, mainBody, previous }), (Number(cfg.timeoutSec) || 90) * 1000);
    if (!r.ok) {
      out.attempts.push(r.reason);
      if (r.reason === 'timeout') continue;
      return { ...out, result: 'failed', reason: r.reason };
    }
    const reply = W.parseReply(r.out);
    if (!reply) { out.attempts.push('no_json'); previous = { reason: 'JSON が見つからない', raw: String(r.out || '').slice(0, 400) }; continue; }
    const draft = {
      version: 1, date, slug: entry.slug, body: typeof reply.body === 'string' ? reply.body.trim() : reply.body, evidence: reply.evidence,
      generated_at: now.toISOString(), generator: `claude --print（${PROMPT_REL}）`,
    };
    const failures = checkAll(draft, ctx, i < max);
    out.attempts.push(failures.join(' / ') || 'ok');
    if (!failures.length) {
      if (!args.dryRun) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        X.writeJson(path.relative(root, file), draft, root);
      }
      return { ...out, result: args.dryRun ? 'dry_run_ok' : 'written', text: S.buildText(draft, policy) };
    }
    previous = { reason: failures.join(' / '), raw: JSON.stringify({ body: reply.body, evidence: reply.evidence }) };
  }
  return { ...out, result: 'rejected', reason: out.attempts[out.attempts.length - 1] };
}

/** 見やすさ（1行の長さ・1文ごとの改行）は、書き直す回が残っているときだけ理由に入れる */
function checkAll(draft, ctx, strict) {
  const f = S.checkSecond(draft, ctx);
  return strict && typeof draft.body === 'string' ? [...f, ...X.layoutIssues(draft.body)] : f;
}

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  let r;
  try { r = await run(args); } catch (e) { r = { result: 'failed', reason: `error:${e.message}`, attempts: [] }; }
  console.log(`X の昼の投稿の文面 ${r.date || ''}: ${r.result}${r.reason ? `（${r.reason}）` : ''}`);
  r.attempts.forEach((x, i) => console.log(`  試行${i + 1}: ${x}`));
  if (r.text) console.log(`---\n${r.text}\n---`);
  process.exit(0); // 打ち切った Claude が残っていても待たない（公開を止めない）
}

if (require.main === module) main();

module.exports = { run, parseArgs, buildPrompt };
