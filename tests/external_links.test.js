'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../scripts/lib/external_links');
const D = require('../scripts/lib/dead_links');
const { sweepHtml } = require('../scripts/lib/dead_link_sweep');
const A = require('../scripts/audit_external_links');

const T0 = '2026-12-20T00:00:00.000Z';
const T1 = '2026-12-21T00:00:00.000Z';
const res = (url, verdict, checkedAt = T0, reason = null) => ({ url, verdict, reason, checkedAt });

test('kindOf: 開くもの・検索結果・機械で確かめられないものを分ける', () => {
  assert.equal(L.kindOf('https://tabelog.com/aichi/A2301/A230101/23000001/'), 'fetch');
  assert.equal(L.kindOf('https://www.google.com/maps/search/?api=1&query=x'), 'search');
  assert.equal(L.kindOf('https://maps.google.com/search?q=x'), 'search');
  assert.equal(L.kindOf('https://policies.google.com/privacy'), 'fetch');
  assert.equal(L.kindOf('https://x.com/a/status/123'), 'x-post');
  assert.equal(L.kindOf('https://x.com/search?q=x'), 'search');
  assert.equal(L.kindOf('https://x.com/a'), 'manual');
  assert.equal(L.kindOf('https://www.instagram.com/p/abc/'), 'manual');
  assert.equal(L.kindOf('https://www.tiktok.com/search?q=x'), 'search');
});

test('judge: 404・410・ドメイン無しだけを切れとし、403・5xx・時間切れは切れと言わない', () => {
  const u = 'https://a.example/x';
  assert.equal(L.judge(u, { status: 404 }).verdict, 'broken');
  assert.equal(L.judge(u, { status: 410 }).verdict, 'broken');
  assert.equal(L.judge(u, { errorCode: 'ENOTFOUND' }).verdict, 'broken');
  assert.equal(L.judge('https://', {}).verdict, 'broken');
  assert.equal(L.judge(u, { status: 403 }).verdict, 'refused');
  assert.equal(L.judge(u, { status: 429 }).verdict, 'refused');
  assert.equal(L.judge(u, { status: 503 }).verdict, 'error');
  assert.equal(L.judge(u, { errorCode: 'timeout' }).verdict, 'error');
  assert.equal(L.judge(u, { errorCode: 'EAI_AGAIN' }).verdict, 'error');
  assert.equal(L.judge(u, { status: 200, finalUrl: u, title: '普通の記事' }).verdict, 'ok');
});

test('judge: 200 でも「見つかりません」の題名・トップへの転送は要確認', () => {
  const u = 'https://a.example/x/y';
  assert.equal(L.judge(u, { status: 200, finalUrl: u, title: 'お探しのページが見つかりません' }).verdict, 'suspect');
  assert.equal(L.judge(u, { status: 200, finalUrl: 'https://a.example/' }).reason, 'redirected-to-top');
  assert.equal(L.judge('https://a.example/', { status: 200, finalUrl: 'https://www.a.example/' }).verdict, 'ok');
  assert.equal(L.judge(u, { status: 200, finalUrl: u, title: '404号室の鉄板焼き' }).verdict, 'ok');
});

test('checkAll: 2回とも 404 のときだけ切れ。5回続けて断られたらそのサイトはやめる', async () => {
  const calls = {};
  const fetcher = async (u) => {
    calls[u] = (calls[u] || 0) + 1;
    if (u.includes('flaky')) return { status: calls[u] === 1 ? 404 : 200, finalUrl: u };
    if (u.includes('gone')) return { status: 404 };
    return { status: 403 };
  };
  const urls = ['https://a.example/flaky', 'https://a.example/gone', ...Array.from({ length: 8 }, (_, i) => 'https://b.example/' + i)];
  const r = await L.checkAll(urls, { hostDelayMs: 0, recheckDelayMs: 0, fetcher });
  assert.equal(r.get('https://a.example/flaky').verdict, 'ok');
  assert.equal(r.get('https://a.example/gone').verdict, 'broken');
  assert.equal(calls['https://a.example/gone'], 2);
  assert.equal(Object.keys(calls).filter((u) => u.includes('b.example')).length, 5);
  assert.equal(r.get('https://b.example/7').reason, 'stopped-after-refusals');
  assert.equal(r.size, 10);
});

test('checkAll: 404 でもサイト全体がメンテナンス中なら切れと言わない。トップを見るのは1回だけ', async () => {
  const calls = {};
  const fetcher = async (u) => {
    calls[u] = (calls[u] || 0) + 1;
    if (u === 'https://m.example/') return { status: 200, maintenance: true };
    return { status: u.endsWith('.example/') ? 200 : 404 };
  };
  const r = await L.checkAll(['https://m.example/a', 'https://m.example/b', 'https://n.example/a'], { hostDelayMs: 0, recheckDelayMs: 0, fetcher });
  assert.deepEqual([r.get('https://m.example/a').verdict, r.get('https://m.example/b').reason], ['error', 'site-maintenance']);
  assert.equal(r.get('https://n.example/a').verdict, 'broken');
  assert.equal(calls['https://m.example/'], 1);
});

test('checkAll: こちらの回線が切れている間は「ドメインが無い」と言わない。戻ったら開き直す', async () => {
  const opt = { hostDelayMs: 0, recheckDelayMs: 0, offlineWaitMs: 0, offlineWaits: 3 };
  const gone = async () => ({ errorCode: 'ENOTFOUND' });
  const u = 'https://a.example/x';
  assert.equal((await L.checkAll([u], { ...opt, fetcher: gone, online: async () => true })).get(u).reason, 'domain-gone');
  assert.deepEqual([(await L.checkAll([u], { ...opt, fetcher: gone, online: async () => false })).get(u)].map((x) => [x.verdict, x.reason]), [['error', 'offline']]);
  for (const code of ['ENOTFOUND', 'ECONNRESET']) {
    let up = 0;
    const r = await L.checkAll([u], { ...opt, online: async () => ++up > 2, fetcher: async () => (up > 2 ? { status: 200, finalUrl: u } : { errorCode: code }) });
    assert.equal(r.get(u).verdict, 'ok', code);
  }
  // 途中で切れた（1回目は時間切れ、2回目はドメインが引けない）時も切れとは言わない
  let n = 0;
  const r = await L.checkAll([u], { ...opt, online: async () => true, fetcher: async () => ({ errorCode: n++ ? 'ENOTFOUND' : 'timeout' }) });
  assert.equal(r.get(u).verdict, 'error');
});

test('readBody・judge: 中身の無いページから別のサイトへ飛ばす物は要確認。同じサイトの中の引っ越しと普通の記事は問題なし', () => {
  const u = 'https://a.example.co.jp/time/';
  const jump = L.readBody('<html><script>window.location.href="https://ads.example.site/x"</script></html>');
  assert.equal(jump.jumpTo, 'https://ads.example.site/x');
  assert.equal(L.judge(u, { status: 200, finalUrl: u, ...jump }).reason, 'jumps-elsewhere');
  assert.equal(L.judge(u, { status: 200, finalUrl: u, ...L.readBody('<meta http-equiv="refresh" content="0;url=https://www.example.co.jp/new">') }).verdict, 'ok');
  assert.equal(L.readBody('<p>' + '記事の本文。'.repeat(100) + '</p><script>location.href="https://b.example/"</script>').jumpTo, null);
  assert.equal(L.readBody('<h1>システムメンテナンス中です</h1><p>再開をお待ちください</p>').maintenance, true);
  assert.equal(L.readBody('<p>' + '長い記事。'.repeat(800) + 'メンテナンス中</p>').maintenance, false);
});

test('healthProblems: 行き先が変わった疑い・証明書の異常を知らせる。時間切れや 503 は知らせない', () => {
  const now = new Date('2026-12-21T00:00:00.000Z');
  const at = '2026-12-20T00:00:00Z';
  const sum = { oldestAt: { other: at, hotpepper: at, tabelog: at }, notOk: [
    { url: 'https://a.example/1', verdict: 'suspect', reason: 'jumps-elsewhere' }, { url: 'https://a.example/2', verdict: 'error', reason: 'ERR_TLS_CERT_ALTNAME_INVALID' },
    { url: 'https://a.example/3', verdict: 'error', reason: 'http-503' }, { url: 'https://a.example/4', verdict: 'refused', reason: 'http-403' }] };
  const p = A.healthProblems({}, sum, [], D.emptyLedger(), now);
  assert.equal(p.length, 2);
  assert.match(p[0], /a\.example\/1/);
});

test('applyResults: 1回目は候補、20時間以上あとにまだ無ければ確定、開けたら戻す', () => {
  const u = 'https://a.example/x';
  const one = A.applyResults(D.emptyLedger(), [res(u, 'broken', T0, 'http-404')]);
  assert.deepEqual(Object.keys(one.ledger.dead), []);
  assert.deepEqual(Object.keys(one.ledger.candidates), [u]);
  const soon = A.applyResults(one.ledger, [res(u, 'broken', '2026-12-20T05:00:00.000Z', 'http-404')]);
  assert.deepEqual(soon.newlyDead, []);
  const two = A.applyResults(one.ledger, [res(u, 'broken', T1, 'http-404')]);
  assert.deepEqual(two.newlyDead, [u]);
  assert.deepEqual(Object.keys(two.ledger.candidates), []);
  for (const v of ['refused', 'error', 'suspect']) assert.ok(A.applyResults(two.ledger, [res(u, v, T1)]).ledger.dead[u], v);
  const back = A.applyResults(two.ledger, [res(u, 'ok', T1)]);
  assert.deepEqual(back.revived, [u]);
  assert.deepEqual(back.ledger.dead, {});
});

test('applyResults: 1つのサイトで一度に大量に切れて見えたら、相手の不調とみて書かない', () => {
  const many = Array.from({ length: 100 }, (_, i) => res('https://www.hotpepper.jp/strJ' + i + '/', 'broken'));
  const r = A.applyResults(D.emptyLedger(), [...many, res('https://a.example/x', 'broken')]);
  assert.equal(r.massHosts[0].host, 'hotpepper.jp');
  assert.deepEqual(Object.keys(r.ledger.candidates), ['https://a.example/x']);
});

test('台帳: ?vos= や www・末尾の / が違っても同じリンクとみなす', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dead-')), 'l.json');
  const l = D.emptyLedger();
  l.dead['https://www.hotpepper.jp/strJ001177287/'] = { reason: 'http-404' };
  l.dead['https://tabelog.com/aichi/A2301/A230101/23000001/'] = { reason: 'http-404' };
  D.saveLedger(l, f);
  assert.ok(D.isDeadHotpepper('J001177287', f));
  assert.ok(!D.isDeadHotpepper('J00117728', f));
  assert.ok(!D.isDeadHotpepper('', f));
  assert.ok(D.isDeadUrl('https://www.hotpepper.jp/strJ001177287/?vos=abc', f));
  assert.ok(D.isDeadUrl('http://tabelog.com/aichi/A2301/A230101/23000001', f));
  assert.ok(!D.isDeadUrl('https://www.hotpepper.jp/strJ001177287/food/', f));
  fs.writeFileSync(f, '{こわれた');
  assert.throws(() => D.loadLedger(f));
});

test('sweepHtml: 出典は名前を残して「公開終了」、ボタンは外す、本文は文字を残す。2回流しても同じ', () => {
  const dead = new Set(['https://n.example/a?x=1&y=2', 'https://www.hotpepper.jp/strJ1/']);
  const html = [
    '<p>記事<a href="https://n.example/a?x=1&amp;y=2">DXマガジン</a>によると</p>',
    '<a class="store-link store-link-reserve" href="https://www.hotpepper.jp/strJ1/">予約</a><a class="store-link" href="https://ok.example/">地図</a>',
    '<script>var a = \'<a href="https://n.example/a?x=1&y=2">x</a>\';</script>',
    '<div class="source-note"><strong>情報源:</strong> <a href="https://n.example/a?x=1&amp;y=2" rel="noopener">題名</a><span class="source-date">（2026-08-01掲載）</span>、 <a href="https://ok.example/b">生きている出典</a></div>',
  ].join('\n');
  const r = sweepHtml(html, (u) => dead.has(u));
  assert.deepEqual(r.changes.map((c) => c.where), ['text', 'button', 'source']);
  assert.ok(r.html.includes('記事DXマガジンによると'));
  assert.ok(!r.html.includes('>予約</a>'));
  assert.ok(r.html.includes('題名<span class="source-date">（公開終了）</span><span class="source-date">（2026-08-01掲載）</span>'));
  assert.ok(r.html.includes('var a = \'<a href="https://n.example/a?x=1&y=2">x</a>\''));
  assert.ok(r.html.includes('href="https://ok.example/b"'));
  assert.equal(sweepHtml(r.html, (u) => dead.has(u)).html, r.html);
});

test('sweepHtml: 店のページの帯から予約が消えたら、残った電話か地図を主役にする', () => {
  const dead = 'https://www.hotpepper.jp/strJ1/';
  const reserve = `<a class="nb-bar-btn nb-bar-primary nb-bar-reserve" href="${dead}">ホットペッパーで予約</a>`;
  const tel = '<button type="button" class="nb-bar-btn nb-bar-sub nb-bar-tel"><span>電話する</span></button>';
  const map = '<a class="nb-bar-btn nb-bar-sub nb-bar-map" href="https://ok.example/"><span>地図</span></a>';
  const bar = (label, ...parts) => `<div class="nb-action-bar" role="region" aria-label="店の${label}">${parts.join('')}</div>`;
  const run = (h) => sweepHtml(h, (u) => u === dead).html;
  assert.equal(run(bar('予約・地図', reserve, map)), bar('地図', map.replace('nb-bar-sub', 'nb-bar-primary').replace('>地図<', '>地図を開く<')));
  assert.equal(run(bar('予約・電話・地図', reserve, tel, map)), bar('電話・地図', tel.replace('nb-bar-sub', 'nb-bar-primary'), map));
  const alive = bar('予約・地図', reserve.replace('strJ1', 'strJ2'), map);
  assert.equal(run(alive), alive);
});

test('sweepTarget: 記事・特集と、作り直されない旧店舗ページだけを直接直す', () => {
  const orphans = new Set(['J2']);
  const t = (rel, section) => A.sweepTarget({ rel, section }, orphans);
  assert.equal(t('journal/a.html', 'journal'), true);
  assert.equal(t('features/a.html', 'features'), true);
  assert.equal(t('stores/J2.html', 'stores'), true);
  assert.equal(t('stores/J1.html', 'stores'), false);
  assert.equal(t('stores/area/J2.html', 'area'), false);
  assert.equal(t('index.html', 'root'), false);
});

test('外した旧店舗ページが反映される（2つの定期検査が stores もコミットに入れる）', () => {
  for (const f of ['.github/workflows/external-links.yml', 'scripts/run_link_check_local.sh']) {
    assert.match(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), /features journal stores\n/, f);
  }
});

test('summarize: 今の公開ページに載っているリンクだけを、重なりなく数える', () => {
  const mk = (url) => ({ url, kind: L.kindOf(url), pages: ['index.html'] });
  const ok = 'https://a.example/ok';
  const ng = 'https://a.example/refused';
  const gone = 'https://a.example/gone';
  const slices = A.recordSlices({}, [res(ok, 'ok'), res(ng, 'refused'), res(gone, 'broken'), ...Array.from({ length: 30 }, (_, i) => res('https://a.example/f' + i, 'ok'))]);
  const s = A.summarize({ slices }, [mk(ok), mk(ng), mk(gone), mk('https://www.instagram.com/x/')], () => false);
  assert.equal(s.checkable, 3);
  assert.equal(s.ok + s.broken + s.refused + s.suspect + s.error + s.unchecked, 3);
  assert.equal(s.refused, 1);
  assert.equal(s.broken, 1);
});

test('開き直して開けた物は、14日の間は「開けた」と数える。切れ・要確認は変えない', () => {
  const now = new Date('2026-12-30T00:00:00.000Z');
  const a = 'https://a.example/refused';
  const b = 'https://a.example/down';
  const c = 'https://a.example/odd';
  const links = [a, b, c].map((url) => ({ url, kind: L.kindOf(url), pages: ['index.html'] }));
  const slices = A.recordSlices({}, [res(a, 'refused'), res(b, 'error'), res(c, 'suspect'), ...Array.from({ length: 30 }, (_, i) => res('https://a.example/f' + i, 'ok'))]);
  assert.deepEqual(A.retryTargets({ slices }, links).sort(), [b, a].sort());
  assert.deepEqual(A.retryTargets({ slices }, links.slice(2)), []); // もう公開ページに無い物は開かない
  const opened = A.recordOpened({}, [a, b], [res(a, 'ok', '2026-12-29T00:00:00.000Z'), res(b, 'error', '2026-12-29T00:00:00.000Z')], now);
  assert.deepEqual(Object.keys(opened), [a]);
  const sum = (at) => A.summarize({ slices, opened }, links, () => false, new Date(at));
  assert.deepEqual([sum(now).ok, sum(now).refused, sum(now).error, sum(now).suspect], [1, 0, 1, 1]);
  assert.equal(sum('2027-01-20T00:00:00.000Z').refused, 1); // 古い控えは使わない
  assert.deepEqual(A.recordOpened(opened, [a], [], new Date('2027-01-20T00:00:00.000Z')), {});
  assert.deepEqual(A.recordOpened(opened, [], [], now), {});
});

test('recordSlices: 1件も開けなかった回は、前の記録を消さない', () => {
  const u = 'https://a.example/ok';
  const prev = A.recordSlices({}, [res(u, 'ok')]);
  assert.deepEqual(A.recordSlices(prev, [res(u, 'refused', T1)]), prev);
});

test('組は毎日1つずつ進み、7日で1周する', () => {
  const days = Array.from({ length: 7 }, (_, i) => A.sliceToday(new Date(Date.UTC(2026, 11, 20 + i, 3))));
  assert.equal(new Set(days).size, 7);
  const n = A.sliceOf('https://www.hotpepper.jp/strJ1/');
  assert.ok(n >= 0 && n < 7);
  assert.equal(n, A.sliceOf('https://www.hotpepper.jp/strJ1/?vos=1'));
});

test('healthProblems: 14日より古い組と、3日より長く残る切れだけを知らせる', () => {
  const now = new Date('2026-12-30T00:00:00.000Z');
  const fresh = { oldestAt: { other: '2026-12-25T00:00:00Z', hotpepper: '2026-12-25T00:00:00Z', tabelog: '2026-12-25T00:00:00Z' } };
  const led = D.emptyLedger();
  const u = 'https://a.example/x';
  led.dead[u] = { reason: 'http-404', confirmedAt: '2026-12-29T00:00:00.000Z', lastChecked: '2026-12-29T00:00:00.000Z' };
  const left = [{ url: u, pages: ['stores/J1.html'] }];
  assert.deepEqual(A.healthProblems({}, fresh, left, led, now), []);
  led.dead[u].confirmedAt = '2026-12-20T00:00:00.000Z';
  assert.equal(A.healthProblems({}, fresh, left, led, now).length, 1);
  const stale = { oldestAt: { ...fresh.oldestAt, tabelog: '2026-12-01T00:00:00Z' } };
  assert.match(A.healthProblems({}, stale, [], led, now)[0], /食べログ.*29日前/);
  assert.equal(A.healthProblems({}, { oldestAt: {} }, [], led, now).length, 3);
});

test('external-links.yml: 食べログは CI から開かない・道具の引数が今もある', () => {
  const yml = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'external-links.yml'), 'utf8');
  assert.match(yml, /--slice auto --exclude-host tabelog\.com --write/);
  const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'audit_external_links.js'), 'utf8');
  for (const f of ['--slice', '--exclude-host', '--write', '--sweep', '--health', '--json']) assert.ok(src.includes("'" + f + "'"), f);
});
