'use strict';
// 利用者の声・検索アドバイスの定期実行（scripts/run_triage_local.js・docs/decisions/0089）
const test = require('node:test');
const assert = require('node:assert');
const T = require('../scripts/run_triage_local');

test('その日の分が済んだかは記録の日付だけで決める（gmail_error は済みにしない）', () => {
  const h = (date, status) => ({ feedbackHealth: { last_run: { date, status } } });
  assert.strictEqual(T.isDone('feedback', h('2026-12-13', 'ok'), '2026-12-13'), true);
  assert.strictEqual(T.isDone('feedback', h('2026-12-13', 'gmail_error'), '2026-12-13'), false);
  assert.strictEqual(T.isDone('feedback', h('2026-12-12', 'ok'), '2026-12-13'), false);
  const s = (source) => ({ seoLog: { entries: [{ source, date: '2026-12-13' }] } });
  assert.strictEqual(T.isDone('seo', s('line-daily'), '2026-12-13'), true);
  assert.strictEqual(T.isDone('seo', s('line-weekly'), '2026-12-13'), false);
});
test('判定済みのレポートの日付と、検索を始める日を記録から求める', () => {
  const seoLog = { entries: [
    { source: 'line-daily', date: '2026-12-01', advice: '[レポート11-29] a' },
    { source: 'line-daily', date: '2026-12-04', advice: '[レポート12-02] b' },
    { source: 'line-weekly', date: '2026-11-30', advice: '[週次 2026-11-22〜11-28] c' },
  ] };
  assert.deepStrictEqual(T.processedReports(seoLog, '2026-12-13'), { daily: ['11-29', '12-02'], weekly: ['2026-11-22〜11-28'], lastDaily: '2026-12-04' });
  assert.match(T.buildPrompt('seo', { seoLog }, '2026-12-13'), /after:2026\/12\/01/);
});
test('記録は足すだけ。過去の項目が変わる・減るのは通さない', () => {
  const a = { entries: [{ id: 1 }, { id: 2 }] };
  assert.strictEqual(T.isAppendOnly(a, { entries: [{ id: 1 }, { id: 2 }, { id: 3 }] }), true);
  assert.strictEqual(T.isAppendOnly(a, { entries: [{ id: 1 }, { id: 9 }, { id: 3 }] }), false);
  assert.strictEqual(T.isAppendOnly(a, { entries: [{ id: 1 }] }), false);
  assert.strictEqual(T.keepsAllLines('x\ny\n', 'x\nnew\ny\n'), true);
  assert.strictEqual(T.keepsAllLines('x\ny\n', 'x\nY\n'), false);
});
test('claude に git・送信・任意のコマンドを許さない', () => {
  for (const t of ['feedback', 'seo']) assert.doesNotMatch(T.allowedTools(t), /git|Bash\(node:\*\)|send|create|trash|WebFetch/);
});
test('検索アドバイスの回だけ GAS の版の記録（--record）を呼べる。書いてよいファイルにも入る', () => {
  assert.match(T.allowedTools('seo'), /Bash\(node scripts\/check_gas_deploy_health\.js:\*\)/);
  assert.doesNotMatch(T.allowedTools('feedback'), /check_gas_deploy_health/);
  assert.strictEqual(T.FILES.gasHealth, 'data/gas_deploy_health.json');
  const p = T.buildPrompt('seo', { seoLog: { entries: [] } }, '2026-12-22');
  assert.match(p, /check_gas_deploy_health\.js --record --report-file \.local-logs\/gas-report-body\.txt/);
  assert.match(p, /--record --no-report --date 2026-12-22/);
  assert.doesNotMatch(T.buildPrompt('feedback', {}, '2026-12-22'), /--record/);
  assert.deepStrictEqual(T.unexpectedChanges([], [' M data/gas_deploy_health.json']), []);
});
test('backlog の節から起票の項目を読む。採用分だけを起票の対象にする', () => {
  const md = '## 進行中\n### [SEO-900] 題にする\n\n- **priority**: P1 → **status**: ready\n- **assignee**: you\n- **due**: 2026-12-20\n\n### [SEO-899] 次\n';
  const s = T.backlogSection(md, 'SEO-900');
  assert.deepStrictEqual([s.title, s.priority, s.assignee, s.due], ['[SEO-900] 題にする', 'P1', 'you', '2026-12-20']);
  assert.doesNotMatch(s.body, /SEO-899/);
  assert.strictEqual(T.backlogSection(md, 'SEO-1'), null);
  const data = { seoLog: { entries: [{ id: 'SEO-900', verdict: 'adopted', date: '2026-12-13' }, { id: 'SEO-800', verdict: 'adopted', date: '2026-10-01' }, { id: null, verdict: 'rejected', date: '2026-12-13' }] }, feedbackLog: { entries: [{ id: 'FB-9', verdict: 'fact_check', date: '2026-12-12' }] } };
  assert.deepStrictEqual(T.adoptedIds(data, '2026-12-13'), ['SEO-900', 'FB-9']);
});
test('判定の前から「変更あり」に見えるファイルは数えず、判定中に増えた変更だけを不審とみなす', () => {
  const before = ['?? data/x/最初からある.json'];
  assert.deepStrictEqual(T.unexpectedChanges(before, [...before, ' M data/feedback_health.json', ' M agent-backlog.md']), []);
  assert.deepStrictEqual(T.unexpectedChanges(before, [...before, '?? scripts/新しい.js', ' M index.html']), ['scripts/新しい.js', 'index.html']);
});
test('リポジトリのファイル名に、Mac で別名に見える表し方（濁点が分かれた形）が混ざっていない', () => {
  const out = require('child_process').spawnSync('git', ['ls-files', '-z'], { cwd: require('path').join(__dirname, '..'), encoding: 'utf8', maxBuffer: 64e6 });
  if (out.status !== 0) return; // git の無い環境では調べない
  assert.deepStrictEqual(out.stdout.split('\0').filter((f) => f !== f.normalize('NFC')), []);
});
