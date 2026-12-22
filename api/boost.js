import { claimBurn, claimQuotaBurn, activeBoosts, boostLog, DEAD, BOOST_UNIT, BOOST_DAYS, BOOST_MAX_DAYS, FEATURED_MIN, QUOTA_UNIT, QUOTA_EXTRA, QUOTA_DAYS, QUOTA_MAX } from '../lib/boost.js';
// GET: the rules, the boosts running now and the latest burns. POST { tx, service }: claim a burn.
export default async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      if (b.kind === 'quota') return res.json({ ok: true, kind: 'quota', ...(await claimQuotaBurn(String(b.tx || ''))) });
      return res.json({ ok: true, ...(await claimBurn(String(b.tx || ''), Number(b.service))) });
    }
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET or POST' });
    const [boosts, log] = await Promise.all([activeBoosts(), boostLog()]);
    res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=30');
    res.json({ rules: { token: '0x3905174c070469491602736639b6db58efbed62e', burnAddress: DEAD, unit: BOOST_UNIT, daysPerUnit: BOOST_DAYS, maxDaysAhead: BOOST_MAX_DAYS, sentBy: 'the wallet that sells the listing', featuredHolderMin: FEATURED_MIN, quota: { unit: QUOTA_UNIT, extraPerDay: QUOTA_EXTRA, days: QUOTA_DAYS, maxExtraPerDay: QUOTA_MAX } },
      boosts: Object.entries(boosts).map(([id, b]) => ({ serviceId: Number(id), until: b.until, burned: b.burned })).sort((a, b) => b.burned - a.burned), latest: log });
  } catch (e) { if (!e.status) console.error(e); res.status(e.status || 502).json({ error: e.status ? e.message : 'rpc_failed' }); }
};
