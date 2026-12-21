import { market } from '../lib/market.js';
// Recent calls for one listing (?service=7) or for every listing of one seller (?seller=0x…), read straight
// from the market contract. Used by the public service and seller pages.
const STATUS = ['None', 'Open', 'Delivered', 'Refunded'];
const SCAN = 300; // newest calls looked at
export default async (req, res) => {
  try {
    const q = req.query || {};
    const service = /^\d{1,9}$/.test(q.service || '') ? Number(q.service) : null;
    const seller = /^0x[0-9a-fA-F]{40}$/.test(q.seller || '') ? q.seller.toLowerCase() : null;
    if (!service && !seller) return res.status(400).json({ error: 'pass service=<id> or seller=<0x address>' });
    const m = market(), [sc, cc] = (await Promise.all([m.serviceCount(), m.callCount()])).map(Number);
    let ids;
    if (service) {
      if (service < 1 || service > sc) return res.status(404).json({ error: 'no_such_service' });
      ids = new Set([service]);
    } else {
      const all = await Promise.all(Array.from({ length: sc }, (_, i) => m.getService(i + 1)));
      ids = new Set(all.map((s, i) => s.seller.toLowerCase() === seller ? i + 1 : 0).filter(Boolean));
    }
    const cids = Array.from({ length: Math.min(cc, SCAN) }, (_, i) => cc - i);
    const raw = [];
    for (let i = 0; i < cids.length; i += 100) raw.push(...await Promise.all(cids.slice(i, i + 100).map(id => m.getCall(id))));
    const calls = raw.map((c, k) => ({ id: cids[k], serviceId: Number(c.serviceId), price: String(c.price), openedAt: Number(c.openedAt), deliverBy: Number(c.deliverBy), status: STATUS[Number(c.status)], rated: c.rated }))
      .filter(c => ids.has(c.serviceId));
    res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=60');
    res.json({ scanned: cids.length, totalCalls: cc, serviceIds: [...ids], calls: calls.slice(0, 25) });
  } catch (e) { console.error(e); res.status(e.status || 502).json({ error: e.status ? e.message : 'rpc_failed' }); }
};
