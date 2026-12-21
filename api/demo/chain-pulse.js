import { sell, provider } from '../../lib/market.js';
// A real service: latest block and gas price on Robinhood Chain.
// The work itself, also used free by KAZVO holders through /api/holder.
export const run = async () => {
  const p = provider();
  const [b, f] = await Promise.all([p.getBlock('latest'), p.getFeeData()]);
  return { block: b.number, timestamp: b.timestamp, transactions: b.transactions.length, gasPriceWei: String(f.gasPrice) };
};
export default sell(process.env.DEMO_SERVICE_ID || 0, run);
