import { market } from '../lib/market.js';
// Machine-readable catalogue so agents can discover what is for sale.
export default async (req, res) => {
  try {
    const m = market(), n = Number(await m.serviceCount());
    const ids = Array.from({ length: Math.min(n, 50) }, (_, i) => n - i);
    const all = await Promise.all(ids.map(i => m.getService(i)));
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=60');
    res.status(200).json({ market: process.env.MARKET_ADDRESS, total: n, services: all.map((s, k) => ({
      id: ids[k], name: s.name, endpoint: s.endpoint, seller: s.seller, price: String(s.price), active: s.active,
      deliverWithin: Number(s.deliverWithin), delivered: Number(s.delivered), refunded: Number(s.refunded), good: Number(s.good), bad: Number(s.bad) })) });
  } catch (e) { res.status(e.status || 502).json({ error: e.status ? e.message : 'rpc_failed' }); }
};
