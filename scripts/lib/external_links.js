'use strict';
/**
 * scripts/lib/external_links.js — 公開ページから外部サイトへのリンクが開けるかの判定（Ondine #3756）
 *
 * audit_internal_links.js はサイト内のリンクだけを見る。記事の出典（外部サイト）が消えて 404 になっても
 * 数える検査が無く、2026-12-20 に 32種類が切れたまま公開されていた。その判定をここに1本にまとめる。
 *
 * 判定は検証できる事実（HTTP の応答・転送先・ページの題名）だけで行う（CLAUDE.md 制約10）。
 *   ok        開けた（2xx）
 *   broken    ページが無い（404・410・ドメインが無い・URL の形が壊れている）
 *   suspect   開けるが中身が無い疑い（「ページが見つかりません」の題名・深いページからトップへの転送）。人が見て決める
 *   refused   相手のサイトが機械のアクセスを断った（401・403・429 など）。切れているとは言わない。回避もしない
 *   error     時間切れ・5xx・証明書など。切れているとは言わない
 *
 * 種類（kind）:
 *   fetch     実際に開いて確かめる
 *   x-post    X の投稿。X が公開している埋め込み用の窓口（oEmbed）で、投稿が残っているかを確かめる
 *   search    地図や SNS の「検索結果」へのリンク。行き先のページが消えることが無いので、切れの対象にしない
 *   manual    機械で確かめられない（Instagram は自動の収集を規約で禁じ、無いページにも 200 を返す。
 *             X・TikTok のプロフィールも無いページに 200 を返す）。件数だけを正直に出す
 */

const fs = require('fs');
const { Resolver } = require('dns').promises;
const { extractHrefs, classifyHref } = require('./internal_links');

const USER_AGENT = 'Mozilla/5.0 (compatible; linkcheck/1.0)';
const NOT_FOUND_TITLE = /(ページ|記事|お探しの|指定された)[^|｜]{0,20}(見つかりません|見つかりませんでした|存在しません|ありません)|not\s*found|^\s*404\s*($|[|｜:\-–—]|error|エラー|not)/i;
const DNS_GONE = new Set(['ENOTFOUND']);

function normalizeUrl(href) {
  const h = String(href).trim();
  return h.startsWith('//') ? 'https:' + h : h;
}

function parseUrl(url) {
  try { return new URL(url); } catch (e) { return null; }
}

function hostOf(url) {
  const u = parseUrl(url);
  return u ? u.hostname.toLowerCase().replace(/^www\./, '') : '';
}

function kindOf(url) {
  const u = parseUrl(url);
  if (!u) return 'fetch'; // 形が壊れた URL は judge が broken にする
  const host = hostOf(url);
  const p = u.pathname;
  if ((host === 'google.com' || host === 'google.co.jp') && /^\/(maps|search)(\/|$)/.test(p)) return 'search';
  if (host === 'maps.google.com' || host === 'maps.google.co.jp') return 'search';
  if ((host === 'x.com' || host === 'twitter.com')) {
    if (/^\/[^/]+\/status\/\d+/.test(p)) return 'x-post';
    if (/^\/(search|hashtag|intent|share)(\/|$)/.test(p)) return 'search';
    return 'manual';
  }
  if (host === 'tiktok.com') return /^\/(search|tag)(\/|$)/.test(p) ? 'search' : 'manual';
  if (host === 'instagram.com') return 'manual';
  return 'fetch';
}

/** 応答 → 判定。r: { status, finalUrl, title, errorCode } */
function judge(url, r) {
  if (!parseUrl(url)) return { verdict: 'broken', reason: 'invalid-url' };
  if (r.errorCode) {
    if (DNS_GONE.has(r.errorCode)) return { verdict: 'broken', reason: 'domain-gone' };
    return { verdict: 'error', reason: r.errorCode };
  }
  const s = r.status;
  if (s === 404 || s === 410) return { verdict: 'broken', reason: 'http-' + s };
  if (s === 401 || s === 403 || s === 406 || s === 429 || s === 451) return { verdict: 'refused', reason: 'http-' + s };
  if (s < 200 || s >= 400) return { verdict: 'error', reason: 'http-' + s };
  if (r.title && NOT_FOUND_TITLE.test(r.title)) return { verdict: 'suspect', reason: 'not-found-title' };
  const from = parseUrl(url);
  const to = r.finalUrl ? parseUrl(r.finalUrl) : null;
  if (to && from.pathname.replace(/\/+$/, '') && !to.pathname.replace(/\/+$/, '') && !to.search) {
    return { verdict: 'suspect', reason: 'redirected-to-top' };
  }
  // 題名も本文も無いまま、別のサイトへ飛ばす（ドメインを手放した後に広告のサイトが使っている形）
  if (r.jumpTo && siteOf(r.jumpTo) !== siteOf(r.finalUrl || url)) return { verdict: 'suspect', reason: 'jumps-elsewhere' };
  return { verdict: 'ok', reason: null };
}

/** www や sub. の違いを無視した、サイトの名前（a.example.co.jp → example.co.jp） */
function siteOf(url) {
  const p = hostOf(url).split('.');
  const n = p.length >= 3 && p[p.length - 2].length <= 3 && p[p.length - 1].length === 2 ? 3 : 2;
  return p.slice(-n).join('.');
}

/** HTML の中身から、(1) サイト全体のメンテナンス中の短いお知らせか (2) JavaScript・meta で飛ばす先 を読む */
function readBody(text) {
  const plain = text.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const maintenance = plain.length < 3000 && /メンテナンス中/.test(plain);
  let jumpTo = null;
  if (plain.length < 200) {
    const m = /<meta[^>]+http-equiv=["']?refresh["']?[^>]*url=\s*['"]?(https?:\/\/[^"'\s>]+)/i.exec(text)
      || /location(?:\.href)?\s*=\s*["'](https?:\/\/[^"']+)["']/i.exec(text)
      || /location\.(?:replace|assign)\(\s*["'](https?:\/\/[^"']+)["']/i.exec(text);
    if (m) jumpTo = m[1];
  }
  return { maintenance, jumpTo };
}

/** 公開ページの一覧 → 外部リンク（URL ごとに1件・載っているページつき） */
function collect(pages) {
  const map = new Map();
  let total = 0;
  for (const p of pages) {
    for (const href of extractHrefs(fs.readFileSync(p.abs, 'utf8'))) {
      const c = classifyHref(href, p.rel);
      if (c.kind !== 'skip' || c.reason !== 'external') continue;
      total++;
      const url = normalizeUrl(href);
      let e = map.get(url);
      if (!e) { e = { url, host: hostOf(url), kind: kindOf(url), pages: [] }; map.set(url, e); }
      if (!e.pages.includes(p.rel)) e.pages.push(p.rel);
    }
  }
  return { total, links: [...map.values()] };
}

function decodeText(buf, contentType) {
  const head = buf.toString('latin1');
  const m = /charset=["']?([\w-]+)/i.exec(contentType || '') || /<meta[^>]+charset=["']?([\w-]+)/i.exec(head);
  try { return new TextDecoder(m ? m[1] : 'utf-8').decode(buf); } catch (e) { return buf.toString('utf8'); }
}

function titleOf(text) {
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text);
  return t ? t[1].replace(/\s+/g, ' ').trim().slice(0, 200) : '';
}

/** 実際に開く。kind が x-post なら X の oEmbed に聞く */
async function fetchOne(url, { timeoutMs = 25000, maxBytes = 300000, fetchImpl = fetch } = {}) {
  if (!parseUrl(url)) return { status: 0 };
  const target = kindOf(url) === 'x-post'
    ? 'https://publish.x.com/oembed?omit_script=1&url=' + encodeURIComponent(url.replace(/[?#].*$/, ''))
    : url;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetchImpl(target, {
      redirect: 'follow',
      signal: ac.signal,
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-language': 'ja,en;q=0.8' },
    });
    let title = '';
    let body = {};
    const type = res.headers.get('content-type') || '';
    if (/html/i.test(type) && res.body) {
      const chunks = [];
      let size = 0;
      for await (const c of res.body) { chunks.push(Buffer.from(c)); size += c.length; if (size >= maxBytes) break; }
      const text = decodeText(Buffer.concat(chunks), type);
      title = titleOf(text);
      body = readBody(text);
    } else if (res.body) {
      await res.body.cancel().catch(() => {});
    }
    return { status: res.status, finalUrl: target === url ? res.url : null, title, ...body };
  } catch (e) {
    const code = e.name === 'AbortError' ? 'timeout' : (e.cause && e.cause.code) || e.code || e.message || 'error';
    return { errorCode: String(code) };
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** こちらの回線がつながっているか。どれか1つの有名なドメインが引ければ、つながっている */
async function isOnline() {
  for (const name of ['nagoya-bites.com', 'www.google.com', 'github.com']) {
    const resolver = new Resolver({ timeout: 4000, tries: 1 });
    try { await resolver.resolve4(name); return true; } catch (e) { /* 次を試す */ }
  }
  return false;
}

/**
 * 複数の URL を開く。同じサイトへは1件ずつ・間を空けて、別々のサイトは同時に開く。
 * 同じサイトから refused が stopAfterRefused 回続いたら、そのサイトの残りはその回はやめる（回避しない）。
 * broken は recheckDelayMs 空けてもう1回開き、2回とも broken のときだけ broken にする。
 * ドメインが無い・通信の失敗は、こちらの回線が切れているせいかもしれない（2026-12-20、Mac のスリープ中に生きている 60件が
 * 「ドメイン無し」に見えた）。回線が戻るのを offlineWaits 回まで待ってから開き直し、戻らなければ error offline にする。
 * ページが 404 でも、そのサイトのトップが「メンテナンス中」なら切れと言わない（2026-12-20 のキハチ。全ページが 404 だった）。
 */
async function checkAll(urls, {
  hostDelayMs = 1500, parallelHosts = 12, stopAfterRefused = 5, recheckDelayMs = 20000, fetcher = fetchOne, onResult = null,
  online = isOnline, offlineWaits = 20, offlineWaitMs = 30000,
} = {}) {
  const byHost = new Map();
  for (const u of urls) {
    const h = kindOf(u) === 'x-post' ? 'publish.x.com' : hostOf(u);
    if (!byHost.has(h)) byHost.set(h, []);
    byHost.get(h).push(u);
  }
  const results = new Map();
  async function waitOnline() {
    for (let i = 0; ; i++) {
      if (await online()) return true;
      if (i >= offlineWaits) return false;
      await sleep(offlineWaitMs);
    }
  }
  const OFFLINE = { verdict: 'error', reason: 'offline' };
  const queue = [...byHost.values()].sort((a, b) => b.length - a.length);
  async function runHost(list) {
    let refused = 0;
    let siteDown = null; // トップを見るのは、切れが出たサイトで1回だけ
    for (let i = 0; i < list.length; i++) {
      const url = list[i];
      if (i) await sleep(hostDelayMs);
      let r = await fetcher(url);
      let v = judge(url, r);
      if (v.verdict === 'broken' && v.reason !== 'invalid-url') {
        await sleep(recheckDelayMs);
        const back = v.reason !== 'domain-gone' || await waitOnline();
        const r2 = back ? await fetcher(url) : {};
        let v2 = back ? judge(url, r2) : OFFLINE;
        if (v2.reason === 'domain-gone' && !(await online())) v2 = OFFLINE;
        if (v2.verdict !== 'broken') { r = r2; v = v2; } else if (/^http-/.test(v.reason) && kindOf(url) !== 'x-post') {
          if (siteDown === null) { await sleep(hostDelayMs); siteDown = !!(await fetcher(new URL('/', url).href)).maintenance; }
          if (siteDown) v = { verdict: 'error', reason: 'site-maintenance' };
        }
      } else if (v.verdict === 'error') {
        await sleep(Math.min(recheckDelayMs, 5000));
        const back = r.status || await waitOnline(); // 相手から返事があった（5xx）なら、回線はつながっている
        r = back ? await fetcher(url) : {};
        v = back ? judge(url, r) : OFFLINE;
        if (v.reason === 'domain-gone') v = { verdict: 'error', reason: (await online()) ? 'domain-gone-once' : 'offline' };
      }
      const out = { url, ...v, status: r.status || null, finalUrl: r.finalUrl || null, title: r.title || '', checkedAt: new Date().toISOString() };
      results.set(url, out);
      if (onResult) onResult(out);
      refused = v.verdict === 'refused' ? refused + 1 : 0;
      if (refused >= stopAfterRefused) {
        for (const rest of list.slice(i + 1)) {
          const skipped = { url: rest, verdict: 'refused', reason: 'stopped-after-refusals', status: null, finalUrl: null, title: '', checkedAt: null };
          results.set(rest, skipped);
          if (onResult) onResult(skipped);
        }
        return;
      }
    }
  }
  const workers = Array.from({ length: Math.min(parallelHosts, queue.length) }, async () => {
    while (queue.length) await runHost(queue.shift());
  });
  await Promise.all(workers);
  return results;
}

module.exports = { USER_AGENT, kindOf, hostOf, siteOf, readBody, judge, collect, fetchOne, checkAll, normalizeUrl };
