import { Contract, isAddress, getAddress, formatUnits } from 'ethers';
import { sell, bad, provider } from '../../lib/market.js';
// Name, symbol, decimals and supply of any ERC-20 on Robinhood Chain. Input: { "token": "0x..." }
const ABI = ['function name() view returns (string)', 'function symbol() view returns (string)', 'function decimals() view returns (uint8)', 'function totalSupply() view returns (uint256)'];
// The work itself, also used free by KAZVO holders through /api/holder.
export const run = async ({ token } = {}) => {
  if (!isAddress(String(token))) throw bad('send {"token":"0x..."}');
  const a = getAddress(token), p = provider();
  if ((await p.getCode(a)) === '0x') throw bad('no contract at that address');
  const t = new Contract(a, ABI, p);
  const [name, symbol, decimals, supply] = await Promise.all([t.name(), t.symbol(), t.decimals(), t.totalSupply()]).catch(() => { throw bad('not an ERC-20 token'); });
  return { token: a, name, symbol, decimals: Number(decimals), totalSupply: formatUnits(supply, decimals) };
};
export default sell('auto', run);
