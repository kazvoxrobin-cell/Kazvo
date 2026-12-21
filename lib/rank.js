// Stake-weighted ranking, shared by /api/services and every place that sorts sellers.
// A seller's record sets the base score; KAZVO at stake multiplies it. Stake helps, but it cannot
// lift a seller with a poor record above one with a good record by much.
export const BOOSTS = [ // whole KAZVO staked → multiplier
  { min: 10_000_000, boost: 1.5 },
  { min: 1_000_000, boost: 1.25 },
  { min: 100_000, boost: 1.1 }
];
export const boostFor = stakeKazvo => (BOOSTS.find(b => stakeKazvo >= b.min) || { boost: 1 }).boost;
/** On-time share of finished calls, smoothed so a new listing starts at 50. */
export const reliability = (delivered, refunded) => 100 * (delivered + 1) / (delivered + refunded + 2);
export const rankScore = (delivered, refunded, stakeKazvo) => Math.round(reliability(delivered, refunded) * boostFor(stakeKazvo) * 10) / 10;
