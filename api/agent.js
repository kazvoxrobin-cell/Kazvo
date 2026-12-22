import { agentReport } from '../lib/agentreport.js';
// Public record of one agent account (?id=3), read from the market contract. Used by /agent/:id.
export default async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const r = await agentReport({ account: (req.query || {}).id });
    res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=60');
    res.json(r);
  } catch (e) { if (!e.status) console.error(e); res.status(e.status || 502).json({ error: e.status ? e.message : 'rpc_failed' }); }
};
