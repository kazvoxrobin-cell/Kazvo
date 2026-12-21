import { stakeEvents } from '../lib/stakelog.js';
// Latest KazvoStake events (stake, unstake request, cancel, withdraw), read from the chain.
export default async (req, res) => {
  try {
    const out = await stakeEvents({ limit: 25 });
    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=120');
    res.json(out);
  } catch (e) { console.error(e); res.setHeader('Cache-Control', 'no-store'); res.status(502).json({ error: 'rpc_failed' }); }
};
