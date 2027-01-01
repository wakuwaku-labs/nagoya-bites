'use strict';
/**
 * X の API の残高（ドル）を読む。投稿はしない（docs/decisions/0098-x-budget-forecast.md）。
 * GET /2/usage/credits は Bearer Token が要るので、いまある X_API_KEY / X_API_SECRET から取り出す（新しい鍵は増やさない）。
 * 公開リポジトリなので、残高の金額・鍵・トークンはログにもエラーの文にも出さない。
 */
const X = require('./x_post');

const TOKEN_URL = 'https://api.x.com/oauth2/token';
const CREDITS_URL = 'https://api.x.com/2/usage/credits';
const TIMEOUT_MS = 20000;

async function call(url, options, fetchImpl) {
  let res;
  try {
    res = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (_) { return { status: 0, body: null }; }
  let body = null;
  try { body = JSON.parse(await res.text()); } catch (_) { /* JSON でない応答 */ }
  return { status: res.status, body };
}
const why = (step, r) => `${step}:${r.status ? `http_${r.status}（${X.classifyError(r.status, r.body)}）` : 'network'}`;

/** 返り値: { ok: true, balance } / { ok: false, reason }。balance は使える残りのドル */
async function fetchBalance({ env = process.env, fetchImpl = fetch } = {}) {
  const key = String(env.X_API_KEY || '').trim();
  const secret = String(env.X_API_SECRET || '').trim();
  if (!key || !secret) return { ok: false, reason: 'no_credentials' };
  const t = await call(TOKEN_URL, {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${X.pct(key)}:${X.pct(secret)}`).toString('base64')}`,
      'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
    },
    body: 'grant_type=client_credentials',
  }, fetchImpl);
  const token = t.body && t.body.access_token;
  if (t.status !== 200 || !token) return { ok: false, reason: why('token', t) };
  const c = await call(CREDITS_URL, { headers: { authorization: `Bearer ${token}` } }, fetchImpl);
  const balance = c.body && c.body.data && c.body.data.total_balance;
  if (c.status !== 200) return { ok: false, reason: why('credits', c) };
  if (typeof balance !== 'number' || !Number.isFinite(balance)) return { ok: false, reason: 'credits:no_balance' };
  return { ok: true, balance };
}

module.exports = { fetchBalance, TOKEN_URL, CREDITS_URL };

if (require.main === module) {
  // 読めるかどうかだけを出す（金額は出さない）
  fetchBalance().then((r) => {
    console.log(JSON.stringify(r.ok ? { ok: true, positive: r.balance > 0 } : r));
    process.exitCode = r.ok ? 0 : 1;
  });
}
