import { Contract } from 'ethers';
import { market } from '../lib/market.js';
// KazvoStake on Robinhood Chain: sellers lock KAZVO here. No owner, 7-day unstake.
const STAKE = process.env.STAKE_ADDRESS || '0xEB8da2e09f22f090B9b215cc91189d959972Bfd9';
// Machine-readable catalogue so agents can discover what is for sale.
export default async (req, res) => {
  try {
    const m = market(), n = Number(await m.serviceCount());
    const ids = Array.from({ length: Math.min(n, 50) }, (_, i) => n - i);
    const all = await Promise.all(ids.map(i => m.getService(i)));
    // Each seller's stake, read once per seller. If the read fails the field is null, never a guess.
    const st = new Contract(STAKE, ['function stakeOf(address) view returns (uint256)', 'function totalStaked() view returns (uint256)'], m.runner);
    const sellers = [...new Set(all.map(s => s.seller))];
    const stakes = Object.fromEntries(await Promise.all(sellers.map(async a => [a, await st.stakeOf(a).catch(() => null)])));
    const totalStaked = await st.totalStaked().then(String).catch(() => null);
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=60');
    res.status(200).json({ market: process.env.MARKET_ADDRESS, stakeContract: STAKE, totalStaked, total: n, services: all.map((s, k) => ({
      id: ids[k], name: s.name, endpoint: s.endpoint, seller: s.seller, price: String(s.price), active: s.active,
      deliverWithin: Number(s.deliverWithin), delivered: Number(s.delivered), refunded: Number(s.refunded), good: Number(s.good), bad: Number(s.bad), volume: String(s.volume),
      sellerStake: stakes[s.seller] == null ? null : String(stakes[s.seller]), staked: stakes[s.seller] != null && stakes[s.seller] > 0n })) });
  } catch (e) { res.status(e.status || 502).json({ error: e.status ? e.message : 'rpc_failed' }); }
};
