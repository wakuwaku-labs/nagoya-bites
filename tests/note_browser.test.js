'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const N = require('../scripts/lib/note_browser');

test('Chrome for Testing があればそれで開き、無い・NOTE_BROWSER=chrome・場所の指定があるときは元のブラウザ', () => {
  assert.strictEqual(N.pickEngine({}, '/x'), 'test');
  assert.strictEqual(N.pickEngine({}, null), 'chrome');
  for (const k of ['NOTE_BROWSER', 'CHROME_PATH', 'NOTE_PROFILE_DIR']) assert.strictEqual(N.pickEngine({ [k]: 'chrome' }, '/x'), 'chrome');
});

test('Chrome for Testing は番号のいちばん新しい物。無ければ null', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cft-'));
  assert.strictEqual(N.findTestChrome(root), null);
  for (const n of ['999', '1243']) {
    const d = path.join(root, `chromium-${n}`, 'chrome-mac-arm64', 'Google Chrome for Testing.app/Contents/MacOS');
    fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'Google Chrome for Testing'), '');
  }
  assert.strictEqual(N.findTestChrome(root), null, '入れ終わった印が無い物は使わない');
  for (const n of ['999', '1243']) fs.writeFileSync(path.join(root, `chromium-${n}`, 'INSTALLATION_COMPLETE'), '');
  assert.match(N.findTestChrome(root), /chromium-1243/);
  // 専用の置き場所を先に探し、無いときだけ共有の置き場所を使う
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'cft-own-'));
  assert.match(N.findTestChrome([empty, root]), /chromium-1243/);
  fs.mkdirSync(path.join(empty, 'chromium-1'), { recursive: true });
  fs.cpSync(path.join(root, 'chromium-999'), path.join(empty, 'chromium-1'), { recursive: true });
  assert.ok(N.findTestChrome([empty, root]).startsWith(empty));
});

test('Chrome for Testing が無くて元のブラウザに戻るときは、入れ直し方を書く。あるときは何も書かない', () => {
  const run = (env, bin) => { const said = []; return [N.chooseEngine(env, bin, (m) => said.push(m)), said.join('')]; };
  assert.deepStrictEqual(run({}, '/x'), ['test', '']);
  assert.deepStrictEqual(run({ NOTE_BROWSER: 'chrome' }, '/x'), ['chrome', '']);
  const [engine, said] = run({}, null);
  assert.strictEqual(engine, 'chrome');
  assert.match(said, /--install-browser/);
});

const fakePage = (cookies, sent = []) => ({ sent, createCDPSession: async () => ({ send: async (m, a) => { sent.push([m, a]); return { cookies }; } }) });
const ck = (domain, name) => ({ domain, name, value: 'v', path: '/', session: true, expires: -1 });

test('ログインの受け渡し: note.com の Cookie だけを渡し、Google の Cookie は渡さない。元のブラウザは必ず閉じる', async () => {
  let closed = 0, logins = 0;
  const src = fakePage([ck('.note.com', 'a'), ck('note.com', 'b'), ck('.google.com', 'SID'), ck('.evilnote.com', 'x')]);
  const open = async () => ({ newPage: async () => src, close: async () => { closed++; } });
  const users = [{ nickname: '別の人' }, { nickname: 'NB' }];
  const dst = fakePage([ck('.note.com', 'old')]);
  const r = await N.takeNoteLogin(dst, 'NB', { open, login: async () => { logins++; return { ok: true, at: '' }; }, user: async () => users.shift() });
  assert.deepStrictEqual([r.ok, closed, logins], [true, 1, 1]);
  const set = dst.sent.find(([m]) => m === 'Network.setCookies')[1].cookies;
  assert.deepStrictEqual(set.map((c) => c.name), ['a', 'b']);
  assert.ok(set.every((c) => c.expires > Date.now() / 1000));
});

test('ログインの受け渡し: 入り直しても別のアカウントなら、何も渡さず理由を返す', async () => {
  let closed = 0;
  const open = async () => ({ newPage: async () => fakePage([]), close: async () => { closed++; } });
  const dst = fakePage([]);
  const r = await N.takeNoteLogin(dst, 'NB', { open, login: async () => ({ ok: false, at: 'だめ' }), user: async () => ({ nickname: '別の人' }) });
  assert.deepStrictEqual([r, closed, dst.sent.length], [{ ok: false, at: 'だめ' }, 1, 0]);
});
