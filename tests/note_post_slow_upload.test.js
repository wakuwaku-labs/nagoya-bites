'use strict';
// 見出し画像の送信が遅い日の投稿（Ondine #3029）。note の編集画面をまねた偽の画面で、post_note.js の実物の操作を動かす。
// 通信はすべて横取りするので note には何も送らない。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.NOTE_COOKIES = path.join(os.tmpdir(), 'nb-test-no-cookies.json'); // 本物の Cookie を読ませない
const B = require('../scripts/lib/note_browser');
const P = require('../scripts/post_note');

const EXE = B.findTestChrome() || B.CHROME;
const skip = fs.existsSync(EXE) ? false : 'Chrome が無い環境（CI）では偽の画面の試験を飛ばす';

const DRAFT_URL = 'https://editor.note.com/notes/n0001/edit/';
const DRAFT = { title: '送信が遅い日の試験', body: '本文の一段落目です。\n\n## 見出し\n\n本文の二段落目です。\n\n元記事: https://nagoya-bites.com/journal/x.html', tags: [], photo: null, storeNames: [] };

const editor = (saved, delay) => `<!doctype html><meta charset="utf-8">
<style>button{height:32px}#eye{position:absolute;left:280px;top:104px;width:36px;height:32px}#cover{position:absolute;left:300px;top:40px;width:600px;height:200px}main{margin-top:300px}</style>
<button id="eye">画</button><button id="up" hidden style="position:absolute;left:280px;top:150px">画像をアップロード</button><input type="file" id="file" hidden>
<button id="crop" hidden style="position:absolute;left:600px;top:260px">保存</button><button id="save" style="position:absolute;right:20px;top:8px">下書き保存</button>
<main><textarea placeholder="記事タイトル"></textarea><div class="ProseMirror" contenteditable="true" style="min-height:100px"></div></main>
<script>
const $ = (s) => document.querySelector(s); const saved = ${JSON.stringify(saved)}; let cover = false;
const showCover = () => { cover = true; const i = new Image(); i.id = 'cover'; i.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; document.body.append(i); };
$('textarea').value = saved.title; $('.ProseMirror').innerHTML = saved.body; if (saved.cover) showCover();
$('.ProseMirror').addEventListener('paste', (e) => { e.preventDefault(); $('.ProseMirror').insertAdjacentHTML('beforeend', e.clipboardData.getData('text/html')); });
$('#eye').onclick = () => { $('#up').hidden = false; };
$('#up').onclick = () => $('#file').click();
$('#file').onchange = () => { $('#up').hidden = true; $('#crop').hidden = false; };
$('#crop').onclick = () => {
  $('#crop').hidden = true; $('#save').textContent = '保存中'; $('#save').disabled = true;
  if (${delay} >= 0) setTimeout(() => { showCover(); $('#save').textContent = '下書き保存'; $('#save').disabled = false; }, ${delay});
};
$('#save').onclick = () => fetch('/api/v1/text_notes/draft_save', { method: 'POST', body: JSON.stringify({ title: $('textarea').value, body: $('.ProseMirror').innerHTML, cover }) });
</script>`;

/**
 * delays[n] = n 回目に編集画面を開いたときの画像の送信時間（ms。-1 は終わらない）。
 * loseReply = 最初の下書き保存は note 側で保存されるが応答が返らない。
 */
async function run({ delays, loseReply = false }) {
  const puppeteer = require('puppeteer');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-note-slow-'));
  const browser = await puppeteer.launch({ executablePath: EXE, headless: true, userDataDir: dir });
  const got = { created: 0, opened: 0, saves: 0, saved: { title: '', body: '', cover: false }, error: null, url: null };
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 900 });
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      const html = (body) => r.respond({ status: 200, contentType: 'text/html; charset=utf-8', body });
      const u = new URL(r.url());
      if (u.protocol === 'data:') return r.continue();
      if (u.hostname === 'note.com' && u.pathname === '/notes/new') { got.created++; return html(`<script>location.replace('${DRAFT_URL}')</script>`); }
      if (u.pathname === '/notes/n0001/edit/') return html(editor(got.saved, delays[Math.min(got.opened++, delays.length - 1)]));
      if (u.pathname.endsWith('/text_notes/draft_save')) {
        got.saved = JSON.parse(r.postData()); got.saves++;
        if (loseReply && got.saves === 1) return; // 応答を返さない
        return r.respond({ status: 201, contentType: 'application/json', body: '{"result": true}' });
      }
      return r.abort();
    });
    try { got.url = (await P.writeDraft(page, DRAFT, '2000-01-01')).url; } catch (e) { got.error = e.message; }
  } finally {
    await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return got;
}

const short = (o) => { const before = { ...P.WAIT }; Object.assign(P.WAIT, o); return () => Object.assign(P.WAIT, before); };
const times = (s, w) => s.split(w).length - 1;
function assertSavedOnce(got) {
  assert.strictEqual(got.error, null);
  assert.strictEqual(got.url, DRAFT_URL);
  assert.strictEqual(got.created, 1, '下書きは1つだけ作る');
  assert.strictEqual(got.saved.title, DRAFT.title);
  assert.strictEqual(times(got.saved.body, '本文の一段落目'), 1, '本文が重ならない');
  assert.strictEqual(got.saved.cover, true, '見出し画像が入っている');
}

test('時間切れの分類: puppeteer の「Timed out after waiting」も時間切れ', () => {
  assert.strictEqual(P.errorClass('Timed out after waiting 20000ms'), 'timeout');
  assert.strictEqual(P.errorClass('未ログイン'), 'login');
});

test('画像の送信が遅くても、「保存中」が消えるまで待って1回で保存する', { skip, timeout: 90000 }, async () => {
  const back = short({ idle: 20000, noImage: 2000 }); // noImage より長くかかる送信でも、「保存中」の間は諦めない
  try {
    const got = await run({ delays: [8000] });
    assertSavedOnce(got);
    assert.strictEqual(got.opened, 1);
  } finally { back(); }
});

test('画像の送信が終わらない回は、同じ下書きを開き直して1回だけやり直す', { skip, timeout: 120000 }, async () => {
  const back = short({ idle: 4000 });
  try {
    const got = await run({ delays: [-1, 500] });
    assertSavedOnce(got);
    assert.strictEqual(got.opened, 2);
    assert.strictEqual(got.saves, 1);
  } finally { back(); }
});

test('保存の応答が返らない回は、書き直しても本文が二重にならない', { skip, timeout: 120000 }, async () => {
  const back = short({ reply: 3000 });
  try {
    const got = await run({ delays: [500], loseReply: true });
    assertSavedOnce(got);
    assert.strictEqual(got.saves, 2);
  } finally { back(); }
});

test('2回とも終わらなければ、下書きを増やさずに失敗する', { skip, timeout: 120000 }, async () => {
  const back = short({ idle: 3000 });
  try {
    const got = await run({ delays: [-1] });
    assert.match(got.error, /タイムアウト/);
    assert.strictEqual(got.created, 1);
    assert.strictEqual(got.opened, 2);
    assert.strictEqual(got.saves, 0);
  } finally { back(); }
});
