import { provider } from '../../lib/market.js';
// Free status check: can the server reach the chain and the stock price source? Returns no paid data.
const time = async f => { const s = Date.now(); try { await f(); return { ok: true, ms: Date.now() - s }; } catch (e) { return { ok: false, ms: Date.now() - s, error: String(e.message || e).slice(0, 120) }; } };
export default async (req, res) => {
  const [chain, stockPrices] = await Promise.all([
    time(() => provider().getBlockNumber()),
    time(async () => { const r = await fetch('https://api.robinhood.com/rhj/prices/NVDA', { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (!j.quotes?.length) throw new Error('empty'); })
  ]);
  res.setHeader('cache-control', 'no-store');
  res.status(chain.ok && stockPrices.ok ? 200 : 503).json({ ok: chain.ok && stockPrices.ok, chain, stockPrices, at: new Date().toISOString() });
};
