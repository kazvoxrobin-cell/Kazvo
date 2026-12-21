import { Contract, isAddress, getAddress, formatUnits } from 'ethers';
import { sell, bad, provider } from '../../lib/market.js';
// How much of any ERC-20 on Robinhood Chain has been burned: tokens held by 0x…dEaD and the zero address,
// against the total supply. Input: { "token": "0x..." }
const ABI = ['function symbol() view returns (string)', 'function decimals() view returns (uint8)', 'function totalSupply() view returns (uint256)', 'function balanceOf(address) view returns (uint256)'];
const DEAD = '0x000000000000000000000000000000000000dEaD', ZERO = '0x0000000000000000000000000000000000000000';
export const run = async ({ token } = {}) => {
  if (!isAddress(String(token))) throw bad('send {"token":"0x..."}');
  const a = getAddress(token), p = provider();
  if ((await p.getCode(a)) === '0x') throw bad('no contract at that address');
  const t = new Contract(a, ABI, p);
  const [symbol, decimals, supply, dead, zero] = await Promise.all([t.symbol(), t.decimals(), t.totalSupply(), t.balanceOf(DEAD), t.balanceOf(ZERO).catch(() => 0n)])
    .catch(() => { throw bad('not an ERC-20 token'); });
  const burned = dead + zero, n = v => Number(formatUnits(v, decimals));
  return { token: a, symbol, totalSupply: n(supply), burned: n(burned), atDeadAddress: n(dead), atZeroAddress: n(zero),
    burnedPct: supply ? Math.round(Number(burned * 1000000n / supply)) / 10000 : 0, circulating: n(supply - burned) };
};
export default sell('auto', run);
