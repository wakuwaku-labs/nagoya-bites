'use strict';
/** note のブラウザ操作の共通部分（ログイン用プロファイルと、画面の部品の探し方）。docs/decisions/0054 */
const os = require('os');
const fs = require('fs');
const path = require('path');

// 専用の Google ログインが残っている場所（普段の Chrome の実行ファイルで開く）。ログインの入り直しだけに使う
const PROFILE_DIR = process.env.NOTE_PROFILE_DIR || path.join(os.homedir(), '.config/nagoya-bites/note-profile-own');
const COOKIES = process.env.NOTE_COOKIES || path.join(os.homedir(), '.config/nagoya-bites/note-cookies.json');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// ふだんの投稿は Chrome for Testing（Playwright が入れた物）で動かす（docs/decisions/0086）。普段の Chrome を裏で動かすと、
// macOS が「もう起動中」と見なし、本人がアイコンを押しても窓が出なくなる（Ondine #3018）。
const TEST_PROFILE_DIR = process.env.NOTE_TEST_PROFILE_DIR || path.join(os.homedir(), '.config/nagoya-bites/note-profile-cft');

// このサイト専用の置き場所を先に探す。共有の ms-playwright は、ほかの道具が Playwright を入れるときに「使われていない」と見なして
// 消すことがある（2026-12-11 09:46 に消え、12/27 まで気づかれずに普段の Chrome で投稿していた・Ondine #4161）
const OWN_BROWSERS_DIR = path.join(os.homedir(), '.config/nagoya-bites/ms-playwright');
const SHARED_BROWSERS_DIR = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const PLAYWRIGHT = 'playwright@1.63.0'; // 入れるブラウザの版を固定する（Chrome for Testing 153。この版で note の投稿が通っている）

/** いちばん新しい Chrome for Testing の実行ファイル（専用の置き場所を優先）。無ければ null */
function findTestChrome(roots = [OWN_BROWSERS_DIR, SHARED_BROWSERS_DIR]) {
  for (const root of [roots].flat()) {
    let dirs = [];
    try { dirs = fs.readdirSync(root); } catch { continue; }
    const revs = dirs.map((d) => /^chromium-(\d+)$/.exec(d)).filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]));
    for (const [dir] of revs) {
      if (!fs.existsSync(path.join(root, dir, 'INSTALLATION_COMPLETE'))) continue; // 入れている途中・途中で止まった物は使わない
      for (const arch of ['chrome-mac-arm64', 'chrome-mac-x64']) {
        const bin = path.join(root, dir, arch, 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
        if (fs.existsSync(bin)) return bin;
      }
    }
  }
  return null;
}

/** Chrome for Testing を専用の置き場所へ入れる（無料・約190MB・遅い回線で10分ほど）。朝の投稿の前に run_journal_local.sh が note_login.js --install-browser で呼ぶ */
function installTestChrome() {
  require('child_process').execFileSync('npx', ['-y', PLAYWRIGHT, 'install', '--no-shell', 'chromium'], {
    cwd: os.tmpdir(), stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, PATH: `${path.dirname(process.execPath)}:${process.env.PATH || ''}`, PLAYWRIGHT_BROWSERS_PATH: OWN_BROWSERS_DIR },
  });
}

/** どちらで開くか。'chrome' = 普段の Chrome の実行ファイルと元の専用プロファイル / 'test' = Chrome for Testing と専用の置き場所 */
function pickEngine(env = process.env, testChrome = findTestChrome()) {
  return env.NOTE_BROWSER === 'chrome' || env.CHROME_PATH || env.NOTE_PROFILE_DIR || !testChrome ? 'chrome' : 'test';
}
const testBrowsers = new WeakSet();

/** 開く直前に決める。Chrome for Testing が無くて元のブラウザに戻るときは、黙らずに書く（投稿は止めない） */
function chooseEngine(env = process.env, testChrome = findTestChrome(), warn = console.error) {
  const engine = pickEngine(env, testChrome);
  if (engine === 'chrome' && !testChrome) warn('note: ⚠️ Chrome for Testing が無いため、普段の Chrome で開きます。入れ直し: node scripts/note_login.js --install-browser（docs/decisions/0086）');
  return engine;
}

/**
 * note のログイン Cookie は「ブラウザを閉じると消える種類」のものがあり、プロファイルだけでは次回に残らなかった
 * （2026-10-21 実測: ログイン直後は通るのに、閉じて開き直すと未ログイン）。そのため、ログイン後に Cookie を
 * 本人の Mac の中のファイル（権限 600・git の外）へ書き出し、開くたびに期限を30日に延ばして戻す。
 */
async function saveCookies(page) {
  const cdp = await page.createCDPSession();
  const { cookies } = await cdp.send('Network.getAllCookies');
  const mine = cookies.filter((c) => /(^|\.)note\.com$/.test(c.domain.replace(/^\./, '')));
  fs.mkdirSync(path.dirname(COOKIES), { recursive: true });
  fs.writeFileSync(COOKIES, JSON.stringify(mine), { mode: 0o600 });
  return mine.length;
}

async function restoreCookies(page) {
  let list;
  try { list = JSON.parse(fs.readFileSync(COOKIES, 'utf8')); } catch { return 0; }
  const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
  const cdp = await page.createCDPSession();
  await cdp.send('Network.setCookies', { cookies: list.map((c) => ({
    name: c.name, value: c.value, domain: c.domain, path: c.path, secure: c.secure, httpOnly: c.httpOnly,
    sameSite: c.sameSite, expires: c.session || !c.expires || c.expires < 0 ? exp : c.expires })) });
  return list.length;
}

async function launch({ headless, engine = chooseEngine() }) {
  const puppeteer = require('puppeteer');
  if (engine === 'test') {
    // 偽のキーチェーン（puppeteer の既定）のまま使う。実物だと許可の窓が出て、朝の自動実行が止まりうる
    fs.mkdirSync(TEST_PROFILE_DIR, { recursive: true, mode: 0o700 });
    const b = await puppeteer.launch({
      executablePath: findTestChrome(), headless, userDataDir: TEST_PROFILE_DIR,
      defaultViewport: headless ? { width: 1280, height: 900 } : null,
      args: ['--no-first-run', '--no-default-browser-check'],
    });
    testBrowsers.add(b);
    return b;
  }
  return puppeteer.launch({
    executablePath: CHROME, headless, userDataDir: PROFILE_DIR,
    defaultViewport: headless ? { width: 1280, height: 900 } : null,
    // puppeteer の既定は偽のキーチェーン（--use-mock-keychain）で、複製した Cookie を復号できない。実物のキーチェーンを使う
    ignoreDefaultArgs: ['--use-mock-keychain', '--password-store=basic', ...(headless ? [] : ['--enable-automation'])], // 本人がログインする窓では「自動操作中」の表示を出さない（Google ログインが通らないことがある）
    args: ['--no-first-run', '--no-default-browser-check'],
  });
}

/** 画面内のボタン・リンクを文字で探し、本物のマウス操作で押す。見つからなければ false。 */
async function clickByText(page, texts, { timeout = 15000 } = {}) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const box = await page.evaluate((ts) => {
      const els = [...document.querySelectorAll('button, a, [role="button"]')];
      const el = els.find((e) => !e.disabled && ts.some((t) => (e.innerText || '').replace(/\s+/g, '').includes(t)));
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, texts);
    if (box) { await page.mouse.click(box.x, box.y); return true; }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function isLoggedIn(page) {
  await restoreCookies(page);
  await page.goto('https://note.com/notes/new', { waitUntil: 'networkidle2', timeout: 45000 });
  return !/\/login/.test(page.url());
}

const isNote = (u) => { try { return /(^|\.)note\.com$/.test(new URL(u).hostname); } catch { return false; } };

/** いまログインしている note のアカウント（未ログインなら null）。 */
async function currentUser(page) {
  // editor.note.com など別の画面からだと note.com の API を呼べない（別のオリジン）ので、note.com を開いてから聞く
  if ((() => { try { return new URL(page.url()).hostname !== 'note.com'; } catch { return true; } })()) await page.goto('https://note.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  return page.evaluate(async () => { const r = await fetch('https://note.com/api/v2/current_user', { credentials: 'include' }); return r.ok ? (await r.json()).data : null; }).catch(() => null);
}

/**
 * 専用プロファイルの中だけで note に入り直す。プロファイルに残っている Google のログインで「Google」を押すと、
 * 自動で NAGOYA BITES に入れる（2026-10-24 実測）。普段の Chrome から複製したログインは本人の Chrome と同じもので、
 * 本人が普段の Chrome で別アカウントに切り替えると一緒に切れていた。こちらで入り直したログインは専用プロファイルだけの
 * ものになる。note の Cookie は手元で消すだけ（note のログアウトは押さない）なので、本人の Chrome のログインはそのまま。
 * 返り値: { ok, at }（at は最後に見ていた画面。失敗の理由を書くため）
 */
async function loginWithGoogle(page) {
  fs.rmSync(COOKIES, { force: true }); // 古い書き出しを戻して、入り直したログインを上書きしないように
  const cdp = await page.createCDPSession();
  const { cookies } = await cdp.send('Network.getAllCookies');
  for (const c of cookies.filter((c) => /(^|\.)note\.com$/.test(c.domain.replace(/^\./, '')))) {
    await cdp.send('Network.deleteCookies', { name: c.name, domain: c.domain, path: c.path });
  }
  await page.goto('https://note.com/login', { waitUntil: 'networkidle2', timeout: 45000 });
  // Google のボタンは絵だけで、ボタン自身の文字に「Google」が無い（下の文字は別の要素）。aria-label・href まで見て探す
  const box = await page.evaluate(() => {
    const el = [...document.querySelectorAll('button, a, [role="button"]')].find((e) => /google/i.test((e.getAttribute('aria-label') || '') + (e.innerText || '') + (e.getAttribute('href') || '')));
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (!box) return { ok: false, at: 'note のログイン画面に Google のボタンが見つかりません' };
  await page.mouse.click(box.x, box.y);
  const where = (p) => { try { const u = new URL(p.url()); return u.hostname + u.pathname; } catch { return p.url(); } };
  const end = Date.now() + 60000;
  let pages = [page];
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 2000));
    pages = await page.browser().pages();
    if (pages.some((p) => isNote(p.url()) && !/\/login|\/oauth|\/auth/.test(new URL(p.url()).pathname))) return { ok: true, at: pages.map(where).join(' | ') };
  }
  return { ok: false, at: pages.map(where).join(' | ') };
}

const isNoteCookie = (c) => /(^|\.)note\.com$/.test(c.domain.replace(/^\./, ''));

/**
 * 元の専用プロファイルから note.com の Cookie だけを受け取り、page（Chrome for Testing）へ入れる。Google の Cookie は渡さない
 * （本人の了承は note だけ・ADR 0057）。元のほうも want でなければ、そこで Google から入り直してから受け取る。
 * 値はメモリの中だけで渡し、ファイルや画面に出さない。返り値: { ok, at }
 */
async function takeNoteLogin(page, want, { open = () => launch({ headless: false, engine: 'chrome' }), login = loginWithGoogle, user = currentUser } = {}) {
  const b = await open();
  let cookies;
  try {
    const p = await b.newPage();
    let who = await user(p);
    let r = { at: '' };
    if (!who || who.nickname !== want) { r = await login(p); who = await user(p); }
    if (!who || who.nickname !== want) return { ok: false, at: r.at || '元の専用プロファイルが別のアカウント' };
    cookies = (await (await p.createCDPSession()).send('Network.getAllCookies')).cookies.filter(isNoteCookie);
  } finally { await b.close(); }
  const cdp = await page.createCDPSession();
  for (const c of (await cdp.send('Network.getAllCookies')).cookies.filter(isNoteCookie)) {
    await cdp.send('Network.deleteCookies', { name: c.name, domain: c.domain, path: c.path });
  }
  const exp = Math.floor(Date.now() / 1000) + 30 * 86400; // 閉じると消える種類は30日に延ばす（restoreCookies と同じ）
  await cdp.send('Network.setCookies', { cookies: cookies.map((c) => ({
    name: c.name, value: c.value, domain: c.domain, path: c.path, secure: c.secure, httpOnly: c.httpOnly,
    sameSite: c.sameSite, expires: c.session || !c.expires || c.expires < 0 ? exp : c.expires })) });
  return { ok: true, at: `note の Cookie ${cookies.length}件` };
}

/**
 * 投稿する前に、note のアカウントが want（policy の account.nickname）か確かめる。未ログイン・別アカウントなら
 * loginWithGoogle で入り直してもう一度確かめる。だめなら投稿せずに止める（2026-10-22 に vide太郎 で公開した）。
 */
async function ensureAccount(page, want) {
  const before = await currentUser(page);
  if (before && before.nickname === want) return before;
  console.log(`note: いまのログインは ${before ? before.nickname : '未ログイン'} です。専用の窓の Google ログインで ${want} に入り直します`);
  const r = await (testBrowsers.has(page.browser()) ? takeNoteLogin(page, want) : loginWithGoogle(page)).catch((e) => ({ ok: false, at: e.message }));
  const who = await currentUser(page).catch(() => null);
  if (who && who.nickname === want) { console.log(`note: ${want} に入り直しました`); return who; }
  throw new Error(`投稿先のアカウントが違います（今: ${who ? who.nickname : '未ログイン'} / 必要: ${want}）。Google での入り直しも通りませんでした（${r.ok ? '別のアカウントに入った' : r.at}）。node scripts/note_login.js --google を試し、だめなら node scripts/note_login.js --own で本人が ${want} にログイン`);
}

/** 開いたブラウザの種類（投稿の記録に残し、見張り役が普段の Chrome に戻ったことに気づけるようにする） */
const browserKind = (browser) => (testBrowsers.has(browser) ? 'test' : 'chrome');

module.exports = { CHROME, TEST_PROFILE_DIR, OWN_BROWSERS_DIR, findTestChrome, installTestChrome, pickEngine, chooseEngine, browserKind, takeNoteLogin, saveCookies, restoreCookies, PROFILE_DIR, COOKIES, launch, clickByText, isLoggedIn, currentUser, loginWithGoogle, ensureAccount };
