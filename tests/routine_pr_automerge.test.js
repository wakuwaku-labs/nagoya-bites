'use strict';
// 定期ルーチンのPRの自動合流（.github/workflows/routine-pr-automerge.yml・docs/decisions/0089）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const YML = fs.readFileSync(path.join(ROOT, '.github/workflows/routine-pr-automerge.yml'), 'utf8');
const POLICY = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/routine_pr_automerge_policy.json'), 'utf8'));

test('main と同じ失敗を許すのは、データのファイルだけ', () => {
  assert.ok(POLICY.data_only_paths.length > 0);
  for (const p of POLICY.data_only_paths) assert.match(p, /^data\/[\w]+\.json$/);
});
test('ワークフローに埋めた script が JavaScript として読める', () => {
  const blocks = YML.split(/\n {10}script: \|\n/).slice(1).map((b) => b.split('\n').reduce((a, l) => (a.end || (l.trim() && !l.startsWith('            ')) ? { ...a, end: true } : { ...a, t: a.t + l + '\n' }), { t: '', end: false }).t);
  assert.ok(blocks.length >= 5);
  const AsyncFunction = (async () => {}).constructor;
  for (const b of blocks) assert.doesNotThrow(() => new AsyncFunction('github', 'context', 'core', 'process', b.replace(/\$\{\{.*?\}\}/g, 'x')));
});
test('main の試験が落ちている間は、合流しても公開のビルドを起動しない', () => {
  const merge = YML.slice(YML.indexOf('- name: マージして'), YML.indexOf('- name: QA 失敗を PR に記録'));
  const known = merge.indexOf("KNOWN_FAILURES === '1'");
  assert.ok(known > 0 && merge.indexOf('return;', known) < merge.indexOf('createWorkflowDispatch'));
});
