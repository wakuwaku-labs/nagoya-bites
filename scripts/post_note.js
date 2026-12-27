#!/usr/bin/env node
'use strict';
/**
 * 日次ジャーナルの note 版を note に送る（docs/decisions/0054）。動きは data/note_post_policy.json の mode:
 *   off / dry-run … 送らない（dry-run は下書きの生成と検査だけ）
 *   draft         … note に「下書き保存」まで。公開はオーナーが note の画面で押す
 *   live          … 公開まで
 *   node scripts/post_note.js [--date YYYY-MM-DD] [--mode draft|live]   # --mode は policy が dry-run のときの試運転用
 * 二重投稿の防止: 台帳 data/note_post_log.json に同じ slug があれば送らない。検査に落ちた日は送らない。
 * 失敗時は画面の写真を ~/.config/nagoya-bites/note-fail/ に残す。終了コード 1 = 送れなかった。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const N = require('./lib/note_draft');
const B = require('./lib/note_browser');
const E = require('./lib/note_eyecatch');

const ROOT = path.resolve(__dirname, '..');
const LOG = path.join(ROOT, 'data/note_post_log.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 待ち時間の上限（ms）。見出し画像の送信が遅い日は「下書き保存」が「保存中」のまま押せない（2026-12-02・Ondine #3029）
const WAIT = {
  idle: 90000,    // 「保存中」が消えるまで
  noImage: 30000, // 「保存中」でもないのに見出し画像が出ないとき、諦めるまで
  reply: 20000,   // 下書き保存の応答
};

const TAG_LIMIT = 30; // note の1記事のタグの上限（超えると「1つの記事につき、ハッシュタグは30個までのみ登録できます」）

const readLog = () => { try { return JSON.parse(fs.readFileSync(LOG, 'utf8')); } catch { return { entries: [] }; } };
const writeLog = (l) => fs.writeFileSync(LOG, JSON.stringify(l, null, 2) + '\n');

// 最後の結果を GitHub の見張り役（note-post-watchdog.yml）へ運ぶ。run_journal_local.sh が push する。
// 台帳（gitignore）と違い追跡するファイルなので、1件だけを上書きする（差分を小さく保つ）
const HEALTH = path.join(ROOT, 'data/note_post_health.json');
let browserUsed; // 'test' = Chrome for Testing / 'chrome' = 普段の Chrome（docs/decisions/0086）
function recordHealth(run) {
  const doc = { _comment: '日次ジャーナルの note 投稿の最後の結果（scripts/post_note.js が書き、run_journal_local.sh が push する）。見張り役は .github/workflows/note-post-watchdog.yml' };
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(HEALTH, 'utf8')).last_run; } catch { /* 初回・壊れているときは引き継がない */ }
  // 送信済みで何も開かなかった回は、同じ記事を実際に出したときのブラウザを引き継ぐ
  const browser = browserUsed || (prev && prev.slug === run.slug && prev.browser) || null;
  doc.last_run = { error_class: null, reason: null, url: null, ...run, browser, recorded_at: new Date().toISOString() };
  fs.writeFileSync(HEALTH, JSON.stringify(doc, null, 2) + '\n');
}
/** 失敗の分類。login = 人が直すしかない（未ログイン・別アカウント）。 */
const isTimeout = (msg) => /timeout|timed out|タイムアウト/i.test(msg);
const errorClass = (msg) => (/アカウントが違います|未ログイン|not_login/.test(msg) ? 'login' : isTimeout(msg) ? 'timeout' : 'other');

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

/**
 * 本文（Markdown 風）を、note のエディタが見出し・箇条書きとして受け取れる HTML の塊へ。
 * 「[写真] URL 出どころ」の行（店の公式 Instagram）は本文の途中のカードにするので、そこで塊を区切る。
 * 「元記事: URL」の URL は最後のカードとして別に返す。
 * 返り値: { parts: [{ html, photo: { url, caption } | null }], cardUrl }（photo は、その html の後ろに置くカード）
 */
function bodyToHtml(body) {
  const parts = []; let html = []; let list = false, cardUrl = null;
  const close = () => { if (list) { html.push('</ul>'); list = false; } };
  for (const raw of body.split('\n')) {
    const l = raw.trim(); if (!l) continue;
    let m;
    if ((m = N.PHOTO_LINE.exec(l))) { close(); parts.push({ html: html.join(''), photo: { url: m[1], caption: m[2] } }); html = []; continue; }
    if ((m = N.CARD_LINE.exec(l))) { close(); html.push(`<p>${inline(m[1])}</p>`); cardUrl = m[2]; continue; }
    if ((m = /^##\s+(.*)$/.exec(l))) { close(); html.push(`<h2>${inline(m[1])}</h2>`); continue; }
    if ((m = /^[-・]\s+(.*)$/.exec(l))) { if (!list) { html.push('<ul>'); list = true; } html.push(`<li>${inline(m[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'))}</li>`); continue; }
    close(); html.push(`<p>${inline(l.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1'))}</p>`);
  }
  close();
  parts.push({ html: html.join(''), photo: null });
  return { parts: parts.filter((p) => p.html || p.photo), html: parts.map((p) => p.html).join(''), cardUrl };
}

/** 見出し・箇条書きは、HTML を貼り付ける形でエディタに渡すと正しく変換される（キー入力だと「##」が記号のまま残る） */
const pasteHtml = (page, h) => page.evaluate((x) => {
  const el = document.querySelector('.ProseMirror[contenteditable="true"], [role="textbox"][contenteditable="true"]');
  el.focus();
  const dt = new DataTransfer(); dt.setData('text/html', x); dt.setData('text/plain', '');
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, h);

const figureCount = (page) => page.evaluate(() => document.querySelectorAll('.ProseMirror figure[embedded-service]').length);

/**
 * URL だけの行で Enter すると、note が写真つきのカードにする（Instagram・元記事）。カードにならなかったとき
 * （投稿が消された・非公開になった）は、URL の行を消して false を返す（文字だけの URL を本文に残さない）。
 */
async function typeCard(page, url) {
  const before = await figureCount(page);
  await page.keyboard.type(url, { delay: 2 });
  await page.keyboard.press('Enter');
  for (let i = 0; i < 10 && (await figureCount(page)) <= before; i++) await sleep(800);
  if ((await figureCount(page)) > before) return true;
  // 空の行 → URL の行の末尾へ戻り、行ごと消す
  await page.keyboard.press('Backspace');
  await page.evaluate((u) => {
    const p = [...document.querySelectorAll('.ProseMirror p')].filter((x) => x.innerText.trim() === u).pop();
    if (!p) return;
    const r = document.createRange(); r.selectNodeContents(p);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, url);
  await page.keyboard.press('Backspace');
  return false;
}

/**
 * カードの中身を先に確かめる（note の編集画面が使う埋め込みの API を、ログイン中の画面から呼ぶ）。
 * 消された・非公開の投稿や、アカウントのページは「Instagram」という題とロゴだけのカードになる（2026-11-23 実測）ので、
 * 写真（背景画像）があって題が「Instagram」だけではないものだけ通す。確かめられないときは通さない（ロゴだけのカードを出さない）。
 */
async function cardHasPhoto(page, url) {
  return page.evaluate(async (u) => {
    try {
      const key = (/notes\/(n[0-9a-f]+)/.exec(location.href) || [])[1] || '';
      const q = new URLSearchParams({ url: u, service: 'external-article', embeddable_key: key, embeddable_type: 'Note' });
      const r = await fetch(`https://note.com/api/v2/embed_by_external_api?${q}`, { credentials: 'include' });
      const h = ((await r.json()).data || {}).html_for_embed || '';
      const title = ((/external-article-widget-title">([\s\S]*?)<\/strong>/.exec(h) || [])[1] || '').trim();
      return /external-article-widget-image[^>]*background-image:\s*url\(/.test(h) && !!title && title !== 'Instagram';
    } catch { return false; }
  }, url);
}

async function writeBody(page, draft) {
  const { parts, cardUrl } = bodyToHtml(draft.body);
  let photos = 0, missed = 0, caption = '';
  // 貼り付けの直後は、カーソルが貼った内容の最後にある（クリックし直すと途中に戻るので、しない）
  // カードの下の出どころの行は、次の塊の頭に足して1回で貼る（別々に貼ると、次の見出しが出どころの段落に混ざる・2026-11-23 実測）
  for (const p of parts) {
    const h = caption + (p.html || '');
    caption = '';
    if (h) { await pasteHtml(page, h); await sleep(1200); }
    if (!p.photo) continue;
    if (!(await cardHasPhoto(page, p.photo.url))) { missed++; continue; }
    await page.keyboard.press('Enter');
    if (await typeCard(page, p.photo.url)) {
      photos++;
      if (p.photo.caption) caption = `<p>${inline(p.photo.caption)}</p>`;
    } else missed++;
  }
  if (caption) { await pasteHtml(page, caption); await sleep(600); }
  // 元記事の URL は URL だけの行で Enter すると、写真つきのリンクカードになる
  await page.keyboard.press('Enter');
  if (cardUrl) { await page.keyboard.type(cardUrl, { delay: 2 }); await page.keyboard.press('Enter'); await sleep(3000); }
  await sleep(1500);
  console.log(`note: 本文の店の写真カード ${photos} 枚${missed ? `（カードにならず外した URL ${missed} 件）` : ''}`);
}

/** 題の上に付いている見出し画像の位置（無ければ null）。本文中の画像と取り違えないよう、画面上部の幅の広い画像だけを見る */
const eyecatchBox = (page) => page.evaluate(() => {
  const img = [...document.querySelectorAll('img')].find((i) => { const r = i.getBoundingClientRect(); return r.width > 400 && r.top < 300 && /st-note\.com|^blob:|^data:/.test(i.src); });
  if (!img) return null; const r = img.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
});

const isSaving = (page) => page.evaluate(() => [...document.querySelectorAll('button')].some((b) => (b.innerText || '').includes('保存中')));

/** 「保存中」が消えるまで待つ。上限を過ぎても消えなければ false */
async function waitSaveIdle(page) {
  const end = Date.now() + WAIT.idle;
  while (await isSaving(page)) {
    if (Date.now() >= end) return false;
    await sleep(500);
  }
  return true;
}

async function removeEyecatch(page) {
  // 既に付いている見出し画像を外す（画像の右上の×。2026-10-24 の画面では画像の右上 32px 四方のボタン）
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = await eyecatchBox(page);
  if (!box) return console.log('note: 見出し画像は付いていません');
  await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2); await sleep(600);
  const x = await page.evaluate((b) => {
    const btn = [...document.querySelectorAll('button')].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.width < 60 && r.left > b.x + b.w / 2 && r.right <= b.x + b.w + 4 && r.top >= b.y - 4 && r.bottom < b.y + b.h / 2; });
    if (!btn) return null; const r = btn.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, box);
  await page.mouse.click(x ? x.x : box.x + box.w - 32, x ? x.y : box.y + 32); await sleep(1500);
  const left = await eyecatchBox(page);
  console.log('note: 見出し画像 ' + (left ? 'を外せませんでした' : 'を外しました'));
  if (left) throw new Error('付いていた見出し画像を外せませんでした');
}

/** 見出し画像の素材: 記事に載せた店の実物写真（規約で上げてよいものだけ。PR TIMES の写真には題と日付を重ねる・ADR 0065）。無い日・取れない日は題と日付だけの図（docs/decisions/0056） */
async function eyecatchFile(page, draft, date) {
  if (draft.photo) {
    if (draft.photo.kind === 'area') console.log(`note: 見出し画像の写真は記事の地区（${draft.photo.area || '名古屋'}）の街の写真です（自由ライセンス・ADR 0070）`);
    // draft.photo は note の下書き（data/note_drafts/*.md）から読むと URL の文字列だけになる。Wikimedia Commons なら料理か街のイメージ写真
    const what = /wikimedia\.org\//.test(typeof draft.photo === 'string' ? draft.photo : draft.photo.src || '') ? '料理か街の写真（Wikimedia Commons のイメージ）' : '記事の写真（店の実物）';
    let raw = null;
    try {
      raw = E.downloadPhoto(draft.photo, date);
      try {
        if (!E.overlayAllowed(draft.photo)) { console.log('note: 見出し画像は記事の写真（店の実物）だけを使います（PR TIMES 以外の写真には題を重ねない・ADR 0065）'); return { file: raw, kind: 'photo' }; }
        const f = await E.makePhotoEyecatch(raw, draft.title, date, null, page.browser(), { storeNames: draft.storeNames || [] }); // 店名・『』の途中で折らない
        if (f === raw) { console.log('note: 見出し画像は記事の写真（店の実物）だけを使います（縦長・小さい写真で、全面に敷くと切れる・ぼやけるため）'); return { file: raw, kind: 'photo' }; }
        fs.rmSync(raw, { force: true });
        console.log(`note: 見出し画像は${what}に題と日付を重ねたものを使います`); return { file: f, kind: 'photo' };
      } catch (e) { console.error('note: 題を重ねられなかったので、写真そのままにします: ' + e.message); }
      console.log(`note: 見出し画像は${what}を使います`); return { file: raw, kind: 'photo' };
    } catch (e) { console.error('note: 記事の写真を取れなかったので、題だけの図にします: ' + e.message); }
  } else console.log('note: 記事に note へ上げてよい店の写真が無いので、見出し画像は題だけの図にします');
  return { file: await E.makeEyecatch(draft.title, date, null, page.browser()), kind: 'card' };
}

/** 見出し画像を入れる（付いていれば外してから入れ替える）。入れたものを 'photo' / 'card' で返し、入れられなければ null（投稿は止めない）。 */
async function setEyecatch(page, draft, date, enabled = true, prepared = null) {
  if (!enabled) return removeEyecatch(page).then(() => null, (e) => { console.error('note: ' + e.message); return null; });
  let got = null;
  try {
    got = prepared || await eyecatchFile(page, draft, date);
    const png = got.file;
    await waitSaveIdle(page); // 本文の自動保存の途中で画像を送らない
    if (await eyecatchBox(page)) await removeEyecatch(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.mouse.click(298, 120); // タイトル上の丸い画像アイコン（画面幅1200・高さ900で固定している）
    await sleep(800);
    const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), B.clickByText(page, ['画像をアップロード'], { timeout: 5000 })]);
    await chooser.accept([png]);
    await sleep(2500);
    await sleep(1500);
    // 切り抜きの確認（キャンセル／保存）。「下書き保存」を押さないよう、文字が「保存」だけのボタンを探す
    const box = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === '保存');
      if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    if (box) await page.mouse.click(box.x, box.y);
    // 写真の見出し画像（1280×670 の PNG）は送信に数秒かかり、遅い日は30秒を超える。画像が出て「保存中」も消えるまで待つ
    let has = false;
    const from = Date.now();
    for (;;) {
      const saving = await isSaving(page);
      has = !!(await eyecatchBox(page));
      const waited = Date.now() - from;
      if ((has && !saving) || waited >= WAIT.idle || (!has && !saving && waited >= WAIT.noImage)) break;
      await sleep(1000);
    }
    console.log('note: 見出し画像 ' + (has ? 'を入れました' : 'は入ったか確認できません'));
    return has ? got.kind : null;
  } catch (e) { console.error('note: 見出し画像は入れられませんでした（本文だけで続けます）: ' + e.message); return null; }
  finally { if (got && got !== prepared && got.kind === 'photo') fs.rmSync(got.file, { force: true }); } // 渡された素材は、渡した側が消す
}

const EDITOR_URL = /editor\.note\.com\/notes\/n[0-9a-f]+\/edit/;
const BODY = '.ProseMirror[contenteditable="true"], [role="textbox"][contenteditable="true"]';

/** 書きかけの下書きを開き直して空にする。空にできなければ止める（同じ内容を2回書かない） */
async function clearDraft(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('textarea', { timeout: 30000 });
  await page.waitForSelector(BODY, { timeout: 15000 });
  await sleep(2000);
  for (const sel of ['textarea', BODY]) {
    await page.click(sel);
    await page.keyboard.press('KeyA', { commands: ['SelectAll'] });
    await page.keyboard.press('Backspace');
  }
  await sleep(500);
  const left = await page.evaluate((b) => {
    const el = document.querySelector(b);
    return document.querySelector('textarea').value.trim().length + el.innerText.trim().length + el.querySelectorAll('figure').length;
  }, BODY);
  if (left) throw new Error('開き直した下書きを空にできないので、書き直しません');
}

/** eye = 見出し画像の素材（無ければ null）。reuseUrl があれば、新しい下書きを作らずにその下書きを書き直す */
async function fillEditor(page, draft, eye, date, reuseUrl = null) {
  // 記事の写真を取れなかった日は、本文から写真のクレジットの行を外す
  const text = !eye || eye.kind !== 'photo' ? { ...draft, body: N.dropPhotoCredit(draft.body) } : draft;
  await B.restoreCookies(page);
  if (reuseUrl) await clearDraft(page, reuseUrl);
  else {
    // editor.note.com/new を直接開くと真っ白のまま止まる（2026-10-22 実測）。note.com/notes/new から入ると下書き ID つきの編集画面へ移る
    await page.goto('https://note.com/notes/new', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => /\/login/.test(location.href) || /editor\.note\.com\/notes\/n[0-9a-f]+\/edit/.test(location.href), { timeout: 60000 });
  }
  if (/login/.test(page.url())) throw new Error('未ログイン（node scripts/note_login.js --google が必要）');
  const title = await page.waitForSelector('textarea[placeholder*="タイトル"], [placeholder*="タイトル"]', { timeout: 30000 });
  await title.click(); await page.keyboard.type(draft.title, { delay: 5 });
  const body = await page.waitForSelector(BODY, { timeout: 15000 });
  await body.click();
  await writeBody(page, text);
  if (!eye) return;
  // 開き直した下書きに前の回の見出し画像が保存されていれば、送り直さない（素材は同じ）
  if (reuseUrl && await eyecatchBox(page)) return console.log('note: 見出し画像は下書きに保存されている物をそのまま使います');
  await setEyecatch(page, draft, date, true, eye);
}

async function saveDraft(page) {
  // HTTP は成功（201）でも本文の error / result で失敗を返すので、応答の本文で判定する
  if (!(await waitSaveIdle(page))) throw new Error('タイムアウト: 「保存中」が消えず、下書き保存を押せません');
  const reply = page.waitForResponse((r) => r.request().method() === 'POST' && /text_notes\/draft_save/.test(r.url()), { timeout: WAIT.reply });
  reply.catch(() => {}); // ボタンが無くて先に抜けるときに、待ちの時間切れで node が落ちないように
  if (!(await B.clickByText(page, ['下書き保存']))) throw new Error('「下書き保存」ボタンが見つからない');
  const body = await (await reply).text();
  if (!/"result":\s*true/.test(body)) throw new Error('下書き保存が拒否された: ' + body.slice(0, 120));
  const m = /editor\.note\.com\/notes\/(n[0-9a-f]+)/.exec(page.url());
  return { note_key: m ? m[1] : null, url: page.url() };
}

/**
 * 下書きを書いて保存する。時間切れのときは、同じ下書きを開き直して1回だけやり直す
 * （新しい下書きを作らないので、二重投稿も書きかけの増加も起きない・Ondine #3029）。
 */
async function writeDraft(page, draft, date) {
  // 見出し画像の素材は本文を書く前に1回だけ用意し、やり直しでも同じ物を使う
  const eye = N.loadPolicy(ROOT).eyecatch !== false
    ? await eyecatchFile(page, draft, date).catch((e) => { console.error('note: 見出し画像を用意できませんでした（本文だけで続けます）: ' + e.message); return null; })
    : null;
  try {
    await fillEditor(page, draft, eye, date);
    return await saveDraft(page);
  } catch (e) {
    const url = page.url();
    if (!isTimeout(e.message) || !EDITOR_URL.test(url)) throw e;
    console.log(`note: 時間切れ（${e.message.slice(0, 100)}）。同じ下書きを開き直して1回だけやり直します`);
    await fillEditor(page, draft, eye, date, url);
    return await saveDraft(page);
  } finally { if (eye && eye.kind === 'photo') fs.rmSync(eye.file, { force: true }); }
}

/**
 * 前の回に残った下書きに見出し画像が無ければ、入れて保存する（本文には触らない）。公開だけをやり直すと、
 * 画像の送信で時間切れになった回の下書きが画像なしで出てしまう（2026-12-11 の下書き）。
 * 入れられなくても投稿は止めない（setEyecatch と同じ）。付いていれば true を返す。
 */
async function ensureEyecatch(page, draft, url, date) {
  await openDraft(page, url);
  if (await eyecatchBox(page)) return true;
  console.log('note: 残っていた下書きに見出し画像が無いので、入れてから公開します');
  try {
    if (!(await setEyecatch(page, draft, date))) return false;
    await saveDraft(page);
    // 保存の直後に開き直すと、まだ画像の無い画面が出ることがある（2026-12-14 実測）。出るまで開き直す
    for (let i = 0; i < 3; i++) {
      await sleep(3000);
      await openDraft(page, url);
      if (await eyecatchBox(page)) return true;
    }
    console.error('note: 見出し画像は保存しましたが、開き直した画面で確かめられませんでした');
    return false;
  } catch (e) { console.error('note: 見出し画像を入れた下書きを保存できませんでした（本文だけで続けます）: ' + e.message); return false; }
}

/**
 * 保存した下書きを開き直し、題・本文が入っていることを確かめる（公開の前に必ず通す）。
 * 見出し画像を入れた直後の画面は、題も本文も見えているのに note 側では空のままで、「公開に進む」で
 * 「タイトル、本文を入力してください」と出て止まる（2026-10-24 朝に公開できず下書きのまま残った）。
 * 開き直すと保存した中身から始まるので公開できる。中身が無ければ空の記事を出さないよう止める。
 */
async function openDraft(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('textarea', { timeout: 30000 });
  await page.waitForSelector('.ProseMirror[contenteditable="true"], [role="textbox"][contenteditable="true"]', { timeout: 15000 });
  await sleep(2000);
  const got = await page.evaluate(() => {
    const t = document.querySelector('textarea'); const b = document.querySelector('.ProseMirror');
    return { title: t ? t.value.trim() : '', body: b ? b.innerText.trim().length : 0, eyecatch: !!document.querySelector('img[src*="rectangle_large_type"]') };
  });
  if (!got.title || got.body < 100) throw new Error(`保存した下書きの中身が足りないので公開しません（題 ${got.title ? 'あり' : 'なし'}・本文 ${got.body} 字）`);
  console.log(`note: 保存した下書きを確認（本文 ${got.body} 字・見出し画像 ${got.eyecatch ? 'あり' : 'なし'}）`);
}

/** タグの欄に入っているタグ（×の付いたボタン）。欄の下の候補タグは含めない */
const tagChips = (page) => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.querySelector('[aria-label="削除"]') && /^#/.test(b.innerText.trim())).map((b) => b.innerText.trim().slice(1)));

/**
 * 自分で選んだタグ以外を欄から外す。note は本文の Instagram カードの説明文にあるタグも自動で全部入れるので、
 * 30個を超えると投稿を断られる（2026-12-11 の記事は46個）。1つ押すたびに欄が描き直されるので、毎回探し直す。
 */
async function keepOnlyTags(page, tags) {
  const before = await tagChips(page);
  for (let i = 0; i < before.length; i++) {
    const hit = await page.evaluate((keep) => {
      const b = [...document.querySelectorAll('button')].find((e) => e.querySelector('[aria-label="削除"]') && /^#/.test(e.innerText.trim()) && !keep.includes(e.innerText.trim().slice(1)));
      if (b) b.click();
      return !!b;
    }, tags);
    if (!hit) break;
    await sleep(120);
  }
  const after = await tagChips(page);
  if (after.length < before.length) console.log(`note: 自動で付いたタグを ${before.length - after.length} 個外しました（残り: ${after.join(' / ')}）`);
  if (after.length > TAG_LIMIT) throw new Error(`タグが ${after.length} 個あり、note の上限 ${TAG_LIMIT} 個を超えています`);
}

/**
 * note が出す小窓（alert・confirm）を閉じて文面を残す。閉じないと画面の操作がすべて止まり、理由の分からない
 * 時間切れになる（2026-12-11・12-14）。「このページを離れますか」だけは進める（保存は済んでいる）。
 */
function watchDialogs(page) {
  const seen = [];
  page.on('dialog', (d) => {
    if (d.type() === 'beforeunload') return d.accept().catch(() => {});
    seen.push(d.message());
    console.error('note: note の表示「' + d.message() + '」');
    return d.dismiss().catch(() => {});
  });
  return seen;
}

async function publish(page, draft, dialogs = []) {
  if (!(await B.clickByText(page, ['公開に進む']))) throw new Error('「公開に進む」ボタンが見つからない');
  // 進めないときは note が出した文言を理由に載せる（ログを開かなくても原因が分かるように）
  await page.waitForFunction(() => /\/publish\//.test(location.href), { timeout: 20000 }).catch(async (e) => {
    const shown = await page.evaluate(() => (document.body.innerText.match(/タイトル、本文を入力してください|[^\n]*(失敗|エラー)[^\n]*/) || [''])[0]).catch(() => '');
    throw new Error(shown ? `公開画面に進めません（note の表示: ${shown.trim()}）` : e.message);
  });
  await sleep(2000);
  // タグは本人が選んだ基本タグ＋地名だけを入れる（note の候補タグ「#00」などは選ばない）
  const tagInput = await page.waitForSelector('input[placeholder*="ハッシュタグ"]', { timeout: 15000 });
  for (const t of draft.tags) { await tagInput.type(t, { delay: 30 }); await page.keyboard.press('Enter'); await sleep(400); }
  const added = await page.evaluate((tags) => tags.filter((t) => document.body.innerText.includes('#' + t)).length, draft.tags);
  if (added < Math.min(1, draft.tags.length)) throw new Error('タグが入りませんでした');
  await keepOnlyTags(page, draft.tags);
  const shown = dialogs.length; // ここより後に出た小窓だけを、投稿を断られた理由とみなす
  const refused = () => { if (dialogs.length > shown) throw new Error('投稿できません（note の表示: ' + dialogs[dialogs.length - 1] + '）'); };
  // 公開は取り消しにくいので、押す直前にもう一度だけ確認する（投稿ボタンが無ければここで止まる）
  if (!(await B.clickByText(page, ['投稿する']))) throw new Error('「投稿する」ボタンが見つからない');
  // 投稿後は /publish/ を離れる。離れなければ失敗（確認の画面が出た場合も含む）
  await page.waitForFunction(() => !/\/publish\//.test(location.href), { timeout: 30000 })
    .catch(async () => { refused(); if (!(await B.clickByText(page, ['投稿する', 'OK'], { timeout: 3000 }))) throw new Error('投稿が完了しませんでした'); await page.waitForFunction(() => !/\/publish\//.test(location.href), { timeout: 30000 }); });
  await sleep(2000);
  return { url: page.url() };
}

/** 公開済みの記事を、同じ URL のまま今の形（見出し・箇条書き・カード）に直す: node scripts/post_note.js --date D --update nXXXX */
async function updatePublished(page, key, draft, date) {
  await page.goto(`https://editor.note.com/notes/${key}/edit/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const body = await page.waitForSelector('.ProseMirror[contenteditable="true"], [role="textbox"][contenteditable="true"]', { timeout: 30000 });
  await body.click(); await page.keyboard.down('Meta'); await page.keyboard.press('KeyA'); await page.keyboard.up('Meta'); await page.keyboard.press('Backspace');
  await writeBody(page, draft);
  const kind = await setEyecatch(page, draft, date, N.loadPolicy(ROOT).eyecatch !== false);
  // 本文には記事の写真のクレジットを書いたので、写真に入れ替えられなかったら更新しない（公開中の記事はそのまま残る）
  if (draft.photo && kind !== 'photo') throw new Error('見出し画像を記事の写真に入れ替えられなかったので、更新しません');
  await sleep(3000); // 画像の反映・自動保存が終わる前に進むと「タイトル、本文を入力してください」と出る
  if (!(await B.clickByText(page, ['公開に進む']))) throw new Error('「公開に進む」ボタンが見つからない');
  await page.waitForFunction(() => /\/publish\//.test(location.href), { timeout: 20000 });
  await sleep(2000);
  if (!(await B.clickByText(page, ['更新する']))) throw new Error('「更新する」ボタンが見つからない');
  // 更新後は /publish/ のまま「記事をシェアしてみましょう」が出る
  await page.waitForFunction(() => !/\/publish\//.test(location.href) || /シェアしてみましょう|記事が公開されました/.test(document.body.innerText), { timeout: 30000 });
}

module.exports = { WAIT, errorClass, waitSaveIdle, writeDraft, ensureEyecatch, publish, watchDialogs };

// 読み込んだだけでは動かさない（2026-11-23 に読み込みの確認のつもりで require して、確認用の下書きが公開された）
if (require.main === module) (async () => {
  const a = process.argv.slice(2);
  const arg = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : null);
  const date = arg('--date');
  const policy = N.loadPolicy(ROOT);
  const mode = arg('--mode') || policy.mode;
  if (mode === 'off') return console.log('note: mode=off');
  // 下書きの生成と検査は build_note_draft.js と同じ判定を使う
  // 検査に落ちると build_note_draft.js は終了コード 1 を返す（execFileSync は例外になる）ので、出力から結果を読む
  let out;
  try {
    out = JSON.parse(execFileSync('node', [path.join(__dirname, 'build_note_draft.js'), '--json', ...(date ? ['--date', date] : [])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch (e) {
    try { out = JSON.parse(e.stdout); } catch { out = null; }
    if (!out) { console.error('note: 下書きを作れません: ' + String(e.stderr || e.message).trim()); process.exitCode = 1; return; }
  }
  const record = !arg('--update') && mode !== 'dry-run';
  if (!out.ok) {
    if (record) recordHealth({ date: out.date, slug: out.slug, result: 'blocked', reason: '検査に落ちた: ' + out.failures.join(' ') });
    console.error('note: 検査に落ちたので送りません: ' + out.failures.join(' ')); process.exitCode = 1; return;
  }
  if (mode === 'dry-run') return console.log(`note[dry-run] ${out.date} 検査通過。送りません (${out.file})`);
  const log = readLog();
  const prev = log.entries.find((e) => e.slug === out.slug && ['draft', 'live'].includes(e.status));
  const upd = arg('--update');
  if (!upd && prev && (prev.status === 'live' || mode !== 'live')) {
    recordHealth({ date: out.date, slug: out.slug, result: prev.status, url: prev.url });
    return console.log('note: 送信済み ' + out.slug + '（' + prev.status + '）');
  }

  const md = fs.readFileSync(path.join(ROOT, out.file), 'utf8');
  const tags = (/^タグ: (.*)$/m.exec(md) || [, ''])[1].split(' / ').filter(Boolean);
  const head = md.split('\n---\n')[0];
  const draft = { title: /^# (.*)$/m.exec(md)[1], tags, photo: (/^見出し写真: (https:\/\/\S+)$/m.exec(head) || [])[1] || null, body: md.split('\n---\n').slice(1).join('\n---\n').trim() };

  // 画面なし（headless）だと note の下書き作成が 403 で拒否される（2026-10-22 実測）。普通の窓で動かす（30秒ほど窓が出る）
  let browser;
  try { browser = await B.launch({ headless: false }); } catch (e) {
    if (record) recordHealth({ date: out.date, slug: out.slug, result: 'failed', error_class: errorClass(e.message), reason: '窓を開けない: ' + e.message.slice(0, 280) });
    console.error('note: 窓を開けません: ' + e.message); process.exitCode = 1; return;
  }
  browserUsed = B.browserKind(browser);
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 900 });
  const dialogs = watchDialogs(page);
  try {
    // 別のアカウントで投稿しない（2026-10-22 に vide太郎で公開してしまった）。名前が違えば何も書かずに止める
    await page.goto('https://note.com/dashboard', { waitUntil: 'domcontentloaded', timeout: 60000 });
    // 未ログイン・別アカウントなら、専用の窓の中で Google ログインから入り直す（本人が普段の Chrome で切り替えても止まらないように）
    const who = await B.ensureAccount(page, (policy.account && policy.account.nickname) || 'NAGOYA BITES');
    // 台帳は作業場所ごとに別なので、note 側の公開済みの題とも照らして二重投稿を防ぐ（2026-10-23 朝の自動投稿と手動が重なった）
    if (!upd && !prev) {
      const dup = await page.evaluate(async (u, t) => { try { const j = await (await fetch(`/api/v2/creators/${u}/contents?kind=note&page=1`, { credentials: 'include' })).json(); const c = (j.data && j.data.contents) || []; const hit = c.find((x) => (x.name || '').trim() === t.trim() && x.status === 'published'); return hit ? hit.noteUrl || hit.key : null; } catch { return null; } }, who.urlname, draft.title);
      if (dup) {
        if (record) recordHealth({ date: out.date, slug: out.slug, result: 'live', url: dup });
        return console.log(`note: 同じ題の公開済みの記事があるため送りません（${dup}）`);
      }
    }
    if (upd) { await updatePublished(page, upd, draft, out.date); return console.log(`note[update] ${out.slug} を ${upd} に反映しました`); }
    let url;
    if (prev) { // 下書きは保存済み（前回、公開で失敗した）。下書きを増やさず、同じ下書きの公開だけやり直す
      url = prev.url;
      // 前回、公開までは済んだのに台帳を書く前に落ちていた場合は、公開し直さず台帳だけ直す（二重に出さない）
      const key = (/notes\/(n[0-9a-f]+)/.exec(prev.url) || [])[1];
      const done = key && await page.evaluate(async (k) => { try { const r = await fetch(`/api/v3/notes/${k}`, { credentials: 'include' }); const j = r.ok ? await r.json() : null; return !!(j && j.data && j.data.status === 'published'); } catch { return false; } }, key);
      if (done) {
        Object.assign(prev, { status: 'live', url: `https://note.com/${who.urlname}/n/${key}`, at: new Date().toISOString() });
        writeLog(log);
        if (record) recordHealth({ date: out.date, slug: out.slug, result: 'live', url: prev.url });
        return console.log(`note: ${out.slug} は公開済みでした。台帳だけ直しました ${prev.url}`);
      }
      if (policy.eyecatch !== false) await ensureEyecatch(page, draft, url, out.date);
    } else {
      url = (await writeDraft(page, draft, out.date)).url;
      log.entries.push({ slug: out.slug, date: out.date, status: 'draft', url, at: new Date().toISOString() });
      writeLog(log); // 公開で失敗しても、保存済みの下書きを台帳に残す
    }
    let status = 'draft';
    if (mode === 'live') { await openDraft(page, url); url = (await publish(page, draft, dialogs)).url; status = 'live'; }
    const rec = log.entries.find((e) => e.slug === out.slug);
    Object.assign(rec, { status, url, at: new Date().toISOString() });
    writeLog(log);
    if (record) recordHealth({ date: out.date, slug: out.slug, result: status, url });
    console.log(`note[${mode}] ${out.slug} → ${status} ${url}`);
  } catch (e) {
    const dir = path.join(os.homedir(), '.config/nagoya-bites/note-fail'); fs.mkdirSync(dir, { recursive: true });
    const shot = path.join(dir, `${out.date}.png`); await page.screenshot({ path: shot }).catch(() => {});
    if (record) recordHealth({ date: out.date, slug: out.slug, result: 'failed', error_class: errorClass(e.message), reason: e.message.slice(0, 300) });
    console.error(`note: 送信失敗 ${e.message}（画面: ${shot}）`); process.exitCode = 1;
  } finally { await browser.close(); }
})();
