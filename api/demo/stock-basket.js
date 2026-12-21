import { sell, bad } from '../../lib/market.js';
import { quote, ticker } from '../../lib/stocks.js';
// Live prices for up to 10 Robinhood stock tokens in one call. Input: { "symbols": "NVDA,AAPL,TSLA" }
// The work itself, also used free by KAZVO holders through /api/holder.
export const run = async ({ symbols } = {}) => {
  const raw = Array.isArray(symbols) ? symbols : String(symbols || '').split(/[\s,;]+/);
  const list = [...new Set(raw.map(ticker).filter(Boolean))];
  if (!list.length) throw bad('send {"symbols":"NVDA,AAPL"}');
  if (list.length > 10) throw bad('up to 10 tickers per call');
  const quotes = await Promise.all(list.map(quote));
  if (quotes.every(q => q.error)) throw bad('none of those are Robinhood stock tokens');
  return { count: quotes.length, quotes };
};
export default sell('auto', run);
