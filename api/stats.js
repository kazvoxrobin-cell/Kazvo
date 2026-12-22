import { market } from '../lib/market.js';
// Public market stats, read from the KazvoMarket contract: totals, and calls / volume / refunds per UTC day
// for the last 30 days. Scans the newest SCAN calls; the answer says how many it read.
const SCAN = 2000, DAYS = 30;
export default async (req, res) => {
  try {
    const m = market();
    const [cc, sc, ac] = (await Promise.all([m.callCount(), m.serviceCount(), m.accountCount()])).map(Number);
    const ids = Array.from({ length: Math.min(cc, SCAN) }, (_, i) => cc - i), calls = [];
    for (let i = 0; i < ids.length; i += 100) calls.push(...await Promise.all(ids.slice(i, i + 100).map(n => m.getCall(n))));
    const svcs = await Promise.all(Array.from({ length: Math.min(sc, 200) }, (_, i) => m.getService(i + 1)));
    const today = Math.floor(Date.now() / 86400000), days = {};
    for (let d = today - DAYS + 1; d <= today; d++) days[d] = { day: new Date(d * 86400000).toISOString().slice(0, 10), calls: 0, delivered: 0, refunded: 0, open: 0, volumeUsd: 0 };
    const buyers = new Set(); let delivered = 0, refunded = 0, open = 0, volume = 0;
    for (const c of calls) {
      const st = Number(c.status), p = Number(c.price) / 1e6, d = days[Math.floor(Number(c.openedAt) / 86400)];
      buyers.add(String(c.accountId));
      if (st === 2) { delivered++; volume += p; } else if (st === 3) refunded++; else if (st === 1) open++;
      if (d) { d.calls++; if (st === 2) { d.delivered++; d.volumeUsd += p; } else if (st === 3) d.refunded++; else if (st === 1) d.open++; }
    }
    const done = delivered + refunded;
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.json({
      at: new Date().toISOString(), scannedCalls: ids.length,
      totals: { calls: cc, delivered, refunded, waiting: open, refundRatePct: done ? +(100 * refunded / done).toFixed(1) : null,
        paidVolumeUsd: +volume.toFixed(6), sellersEarnedUsd: +(volume * 0.99).toFixed(6), agents: ac, agentsThatBought: buyers.size,
        apis: sc, liveApis: svcs.filter(s => s.active).length, sellers: new Set(svcs.map(s => s.seller)).size },
      daily: Object.values(days).map(d => ({ ...d, volumeUsd: +d.volumeUsd.toFixed(6) })),
      topApis: svcs.map((s, i) => ({ id: i + 1, name: s.name, delivered: Number(s.delivered), refunded: Number(s.refunded), volumeUsd: Number(s.volume) / 1e6 }))
        .sort((a, b) => b.delivered - a.delivered || b.volumeUsd - a.volumeUsd).slice(0, 5)
    });
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
