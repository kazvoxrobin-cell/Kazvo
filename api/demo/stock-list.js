import { sell } from '../../lib/market.js';
import { assets } from '../../lib/stocks.js';
// Every Robinhood stock token live on Robinhood Chain, with its contract and shares per token. No input.
// The work itself, also used free by KAZVO holders through /api/holder.
export const run = async () => {
  const list = (await assets())
    .filter(a => a.status === 'ASSET_STATUS_ACTIVE')
    .map(a => ({
      symbol: a.tokenSymbol,
      name: String(a.tokenName || '').replace(/\s*\u2022\s*Robinhood Token\s*$/, ''),
      token: (a.deployments || []).find(d => d.chainId === 4663)?.contractAddress || null,
      sharesPerToken: Number(a.currentMultiplier) || 1,
      multiplierChange: a.pendingMultiplier ? { to: Number(a.pendingMultiplier), at: a.pendingMultiplierEffectiveTime || null } : null
    }))
    .filter(a => a.token)
    .sort((x, y) => x.symbol.localeCompare(y.symbol));
  return { count: list.length, chainId: 4663, tokens: list };
};
export default sell('auto', run);
