// Robinhood's public Stock Token API (https://docs.robinhood.com/chain/stock-token-apis/).
import { bad } from './market.js';
const BASE = 'https://api.robinhood.com/rhj/';
const num = v => (v === undefined || v === null || v === '' ? null : Number(v));
const r = (v, d = 4) => (v === null || !isFinite(v) ? null : Number(v.toFixed(d)));
export const ticker = v => { const s = String(v || '').trim().toUpperCase().replace(/^\$/, ''); return /^[A-Z][A-Z0-9.]{0,9}$/.test(s) ? s : null; };
async function get(path) {
  const res = await fetch(BASE + path, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
  const j = await res.json().catch(() => ({}));
  return { ok: res.ok, j };
}
// One quote, shaped the same way as the Stock price service. Unknown tickers come back as { symbol, error }.
export async function quote(s) {
  const { ok, j } = await get('prices/' + encodeURIComponent(s));
  if (!ok) { if (j.code === 5) return { symbol: s, error: 'not a Robinhood stock token' }; throw new Error('price source unavailable'); }
  const q = j.quotes?.[0]; if (!q) return { symbol: s, error: 'not a Robinhood stock token' };
  const bid = num(q.bid), tBid = num(q.tokenBid), tAsk = num(q.tokenAsk);
  return { symbol: q.tokenSymbol, token: (q.deployments || []).find(d => d.chainId === 4663)?.contractAddress || null,
    priceUsd: r(tBid && tAsk ? (tBid + tAsk) / 2 : null), tokenBid: r(tBid), tokenAsk: r(tAsk), shareBid: bid, shareAsk: num(q.ask),
    dayHigh: num(q.dailyHigh), dayLow: num(q.dailyLow), tradingHalted: !!q.isTradingHalt, asOf: q.generatedAt };
}
export async function assets() {
  const { ok, j } = await get('assets');
  if (!ok || !Array.isArray(j.assets)) throw new Error('asset list unavailable');
  return j.assets;
}
export { bad };
