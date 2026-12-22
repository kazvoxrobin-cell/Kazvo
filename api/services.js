import { Contract } from 'ethers';
import { market } from '../lib/market.js';
import { BOOSTS, boostFor, rankScore } from '../lib/rank.js';
import { holdings, tierFor } from '../lib/holders.js';
import { activeBoosts, FEATURED_MIN } from '../lib/boost.js';
// KazvoStake on Robinhood Chain: sellers lock KAZVO here. No owner, 7-day unstake.
const STAKE = process.env.STAKE_ADDRESS || '0xEB8da2e09f22f090B9b215cc91189d959972Bfd9';
// KazvoListingDeposit: a per-listing KAZVO deposit, back after 25 on-time deliveries, burnable after more than 3 refunds.
const DEPOSIT = process.env.DEPOSIT_ADDRESS || '0x10C2Fd3c5Fc7D86433787f727c544938cC4A1B2a';
const DEP_ABI = ['function status(uint256) view returns (bool active, uint256 deliveredSince, uint256 refundedSince, bool earned, bool unlocked, bool claimable, bool burnable)',
  'function deposits(uint256) view returns (address depositor, uint128 amount, uint64 since, uint64 delivered0, uint64 refunded0)', 'function amount() view returns (uint256)', 'function deliveriesToReturn() view returns (uint64)', 'function maxRefunds() view returns (uint64)'];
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
    // Featured: a listing with a running Burn to Boost, or a seller holding FEATURED_MIN counted KAZVO.
    // Holder tier of each seller for the badge. Unreadable holdings mean no tier, never a guess.
    const [boosts, held] = await Promise.all([activeBoosts().catch(() => ({})),
      Promise.all(sellers.map(async a => [a, await holdings(a, m.runner).catch(() => null)])).then(Object.fromEntries)]);
    const featuredOf = (id, seller) => boosts[id] ? { by: 'burn', until: boosts[id].until, burned: boosts[id].burned }
      : held[seller]?.total >= FEATURED_MIN ? { by: 'holder' } : null;
    // Each listing's deposit. null when it cannot be read.
    const dc = new Contract(DEPOSIT, DEP_ABI, m.runner);
    const [depAmount, depReturn, depRefunds] = await Promise.all([dc.amount().then(String).catch(() => null), dc.deliveriesToReturn().then(Number).catch(() => null), dc.maxRefunds().then(Number).catch(() => null)]);
    const deps = await Promise.all(ids.map(async i => {
      try {
        const [st_, d] = await Promise.all([dc.status(i), dc.deposits(i)]);
        if (!st_.active) return { backed: false };
        return { backed: !st_.burnable, amount: String(d.amount), deliveredSince: Number(st_.deliveredSince), refundedSince: Number(st_.refundedSince), earned: st_.earned, burnable: st_.burnable };
      } catch { return null; }
    }));
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=60');
    res.status(200).json({ market: process.env.MARKET_ADDRESS, featuredRules: { burnToBoost: '/boost', holderMin: FEATURED_MIN }, ranking: { order: 'rankScore, highest first', rankScore: 'on-time share (delivered+1)/(delivered+refunded+2) x 100, times the stake boost', stakeBoosts: BOOSTS }, stakeContract: STAKE, totalStaked, depositContract: DEPOSIT,
      depositRules: { amount: depAmount, deliveriesToReturn: depReturn, maxRefunds: depRefunds }, total: n, services: all.map((s, k) => ({
      id: ids[k], name: s.name, endpoint: s.endpoint, seller: s.seller, price: String(s.price), active: s.active,
      deliverWithin: Number(s.deliverWithin), delivered: Number(s.delivered), refunded: Number(s.refunded), good: Number(s.good), bad: Number(s.bad), volume: String(s.volume),
      sellerStake: stakes[s.seller] == null ? null : String(stakes[s.seller]), staked: stakes[s.seller] != null && stakes[s.seller] > 0n, deposit: deps[k],
      sellerTier: held[s.seller] ? tierFor(held[s.seller].total)?.name || null : null, featured: featuredOf(ids[k], s.seller),
      ...rankOf(s, stakes[s.seller]) })).sort((a, b) => b.rankScore - a.rankScore || a.id - b.id) });
  } catch (e) { res.status(e.status || 502).json({ error: e.status ? e.message : 'rpc_failed' }); }
};
// Stake boost and rank score for one listing. An unreadable stake counts as no stake.
const rankOf = (s, stake) => {
  const kz = stake == null ? 0 : Number(stake / 10n ** 18n);
  return { stakeBoost: boostFor(kz), rankScore: rankScore(Number(s.delivered), Number(s.refunded), kz) };
};
