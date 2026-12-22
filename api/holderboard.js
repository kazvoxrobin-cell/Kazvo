import { holdSince, daysHeld, badgeFor } from '../lib/holddays.js';
import { Contract, formatUnits, getAddress } from 'ethers';
import { provider } from '../lib/market.js';
import { TOKEN, STAKE, STAKE_BONUS, tierFor } from '../lib/holders.js';
import { stakeEvents } from '../lib/stakelog.js';
import { NO_VOTE } from '../lib/polls.js';
// Holder board: KAZVO holders ranked by what counts for Kazvo (wallet + 2 x staked), with their tier.
// Wallet balances come from the explorer's holder list; stakes are read from KazvoStake. Contracts
// (pools, KazvoStake itself) and the burn address are left out of the ranking, team wallets are marked.
// Smart-account wallets (EIP-7702) are people, not contracts, and are ranked like any wallet.
const DEAD = ['0x000000000000000000000000000000000000dead', '0x0000000000000000000000000000000000000000'];
const PAGES = 6;
const STK = ['function stakeOf(address) view returns (uint256)'];

async function explorerHolders() {
  const out = [];
  let url = `https://robinhoodchain.blockscout.com/api/v2/tokens/${TOKEN}/holders`;
  for (let i = 0; i < PAGES && url; i++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; kazvo.xyz holderboard)' } });
    if (!r.ok) throw new Error('blockscout ' + r.status);
    const j = await r.json();
    // EIP-7702 accounts are ordinary user wallets with smart-account code, so they count as holders.
    for (const h of j.items || []) out.push({ wallet: getAddress(h.address.hash), contract: !!h.address.is_contract && h.address.proxy_type !== 'eip7702', held: Number(formatUnits(h.value, 18)) });
    const q = j.next_page_params; url = q ? url.split('?')[0] + '?' + new URLSearchParams(q) : null;
  }
  return out;
}

export default async (req, res) => {
  if (!TOKEN) return res.status(503).json({ error: 'KAZVO is not live yet' });
  try {
    const [list, ev] = await Promise.all([explorerHolders(), stakeEvents({ limit: 2000, pages: 40 }).catch(() => ({ events: [] }))]);
    const by = new Map();
    let excluded = 0, burned = 0;
    for (const h of list) {
      const k = h.wallet.toLowerCase();
      if (DEAD.includes(k)) { burned += h.held; continue; }
      if (h.contract) { excluded++; continue; }
      by.set(k, { wallet: h.wallet, held: h.held, staked: 0 });
    }
    const stakers = [...new Set(ev.events.filter(e => e.type === 'stake').map(e => e.seller.toLowerCase()))];
    const c = new Contract(STAKE, STK, provider());
    await Promise.all(stakers.map(async k => {
      const s = Number(formatUnits(await c.stakeOf(k).catch(() => 0n), 18));
      if (!s) return;
      const row = by.get(k) || { wallet: getAddress(k), held: 0, staked: 0 };
      row.staked = s; by.set(k, row);
    }));
    const since = await holdSince().catch(() => null);
    const team = NO_VOTE.map(x => x.toLowerCase());
    const board = [...by.values()].map(r => ({ ...r, counted: r.held + STAKE_BONUS * r.staked }))
      .filter(r => r.counted > 0).sort((a, b) => b.counted - a.counted)
      .map((r, i) => { const d = since ? daysHeld(since, r.wallet) : null; return { rank: i + 1, ...r, tier: tierFor(r.counted)?.name || null, team: team.includes(r.wallet.toLowerCase()), daysHeld: d, holdBadge: badgeFor(d) }; });
    const tiers = board.reduce((o, r) => { if (r.tier) o[r.tier] = (o[r.tier] || 0) + 1; return o; }, {});
    res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=600');
    res.json({ token: TOKEN, stakeBonus: STAKE_BONUS, wallets: board.length, inTiers: tiers, contractsLeftOut: excluded, burned, board: board.slice(0, 200) });
  } catch (e) { console.error(e); res.setHeader('Cache-Control', 'no-store'); res.status(502).json({ error: 'explorer_or_rpc_failed' }); }
};
