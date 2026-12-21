import { Contract, formatUnits } from 'ethers';
import { provider } from '../lib/market.js';
import { stakeEvents, STAKE } from '../lib/stakelog.js';
import { STAKE_BONUS, tierFor } from '../lib/holders.js';
import { boostFor } from '../lib/rank.js';
// Staker board: every wallet that ever staked in KazvoStake, with what it has at stake now, what is on its
// way out, when it first staked, its seller rank boost and what its stake adds to its holder tier.
const ABI = ['function stakes(address) view returns (uint128 staked, uint128 leaving, uint64 unlockAt)', 'function totalStaked() view returns (uint256)'];
const n = v => Number(formatUnits(v, 18));

export default async (req, res) => {
  try {
    const { events, source } = await stakeEvents({ limit: 2000, pages: 40 });
    const first = {};
    for (const e of events) if (e.type === 'stake') first[e.seller] = Math.min(first[e.seller] ?? Infinity, e.at ?? Infinity);
    const c = new Contract(STAKE, ABI, provider());
    const rows = (await Promise.all(Object.keys(first).map(async a => {
      try { const s = await c.stakes(a); return { wallet: a, staked: n(s.staked), leaving: n(s.leaving), unlockAt: Number(s.unlockAt) || null, since: isFinite(first[a]) ? first[a] : null }; }
      catch { return null; }
    }))).filter(Boolean);
    const total = await c.totalStaked().then(n).catch(() => rows.reduce((a, r) => a + r.staked, 0));
    const board = rows.filter(r => r.staked > 0 || r.leaving > 0).sort((a, b) => b.staked - a.staked || b.leaving - a.leaving)
      .map((r, i) => ({ rank: i + 1, ...r, share: total ? Math.round(1000 * r.staked / total) / 10 : 0,
        rankBoost: boostFor(r.staked), countsForTier: r.staked * STAKE_BONUS, tierFromStakeAlone: tierFor(r.staked * STAKE_BONUS)?.name || null }));
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.json({ contract: STAKE, source, totalStaked: total, stakers: board.length, stakeBonus: STAKE_BONUS, board });
  } catch (e) { console.error(e); res.setHeader('Cache-Control', 'no-store'); res.status(502).json({ error: 'rpc_failed' }); }
};
