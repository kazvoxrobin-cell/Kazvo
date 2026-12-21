import { sell, bad } from '../../lib/market.js';
// Live price of a Robinhood stock token on Robinhood Chain. Input: { "symbol": "NVDA" }
// Source: Robinhood's public Stock Token pricing API (cached for 15 seconds on their side).
const API = 'https://api.robinhood.com/rhj/prices/';
const num = v => (v === undefined || v === null || v === '' ? null : Number(v));
const r = (v, d = 4) => (v === null || !isFinite(v) ? null : Number(v.toFixed(d)));
// The work itself, also used free by KAZVO holders through /api/holder.
export const run = async ({ symbol } = {}) => {
  const s = String(symbol || '').trim().toUpperCase().replace(/^\$/, '');
  if (!/^[A-Z][A-Z0-9.]{0,9}$/.test(s)) throw bad('send {"symbol":"NVDA"}');
  const res = await fetch(API + encodeURIComponent(s), { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { if (j.code === 5) throw bad(`no Robinhood stock token named ${s}`); throw new Error('price source unavailable'); }
  const q = j.quotes?.[0];
  if (!q) throw bad(`no Robinhood stock token named ${s}`);
  const bid = num(q.bid), ask = num(q.ask), tBid = num(q.tokenBid), tAsk = num(q.tokenAsk);
  const dep = (q.deployments || []).find(d => d.chainId === 4663);
  const price = tBid && tAsk ? (tBid + tAsk) / 2 : null;
  return {
    symbol: q.tokenSymbol,
    token: dep?.contractAddress || null,
    priceUsd: r(price),
    tokenBid: r(tBid), tokenAsk: r(tAsk),
    shareBid: bid, shareAsk: ask,
    sharesPerToken: bid && tBid ? r(tBid / bid, 6) : null,
    dayHigh: num(q.dailyHigh), dayLow: num(q.dailyLow),
    tradingHalted: !!q.isTradingHalt,
    currency: q.currency || 'USD',
    asOf: q.generatedAt
  };
};
export default sell('auto', run);
