import { Contract, formatUnits } from 'ethers';
import { provider } from './market.js';
// What a wallet holds in KAZVO, counting tokens in the wallet plus tokens staked in KazvoStake,
// so staking never costs a holder their tier or their vote. Staked KAZVO counts double (STAKE_BONUS),
// because it is locked for at least 7 days and backs sellers on the market.
export const STAKE_BONUS = Number(process.env.STAKE_BONUS || 2);
export const TOKEN = process.env.KAZVO_TOKEN || '';
export const STAKE = process.env.STAKE_ADDRESS || '0xEB8da2e09f22f090B9b215cc91189d959972Bfd9';
const ERC20 = ['function balanceOf(address) view returns (uint256)'];
const STK = ['function stakeOf(address) view returns (uint256)'];

// Holder tiers: "min:dailyCalls:name", lowest first. Override with HOLDER_TIERS in Vercel env.
export const TIERS = String(process.env.HOLDER_TIERS || '1000000:20:Holder,10000000:100:Plus,50000000:500:Pro')
  .split(',').map(t => { const [min, daily, name] = t.split(':'); return { min: Number(min), daily: Number(daily), name: name || 'Tier' }; })
  .filter(t => t.min > 0 && t.daily > 0).sort((a, b) => a.min - b.min);

/** The highest tier this many KAZVO reaches, or null. */
export const tierFor = total => [...TIERS].reverse().find(t => total >= t.min) || null;

/** Wallet and staked KAZVO for one address, in whole tokens (18 decimals). total = held + 2 x staked. */
export async function holdings(address, runner = provider()) {
  const [held, staked] = await Promise.all([
    new Contract(TOKEN, ERC20, runner).balanceOf(address),
    new Contract(STAKE, STK, runner).stakeOf(address).catch(() => 0n)
  ]);
  const h = Number(formatUnits(held, 18)), s = Number(formatUnits(staked, 18));
  return { held: h, staked: s, total: h + STAKE_BONUS * s };
}
