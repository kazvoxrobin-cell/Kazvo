import { Contract, isAddress, getAddress, formatEther, formatUnits } from 'ethers';
import { sell, bad, provider } from '../../lib/market.js';
// A quick profile of any address on Robinhood Chain. Input: { "address": "0x..." }
const USDG = '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168';
// The work itself, also used free by KAZVO holders through /api/holder.
export const run = async ({ address } = {}) => {
  if (!isAddress(String(address))) throw bad('send {"address":"0x..."}');
  const a = getAddress(address), p = provider();
  const [eth, nonce, code, usdg] = await Promise.all([p.getBalance(a), p.getTransactionCount(a), p.getCode(a),
    new Contract(USDG, ['function balanceOf(address) view returns (uint256)'], p).balanceOf(a)]);
  const isContract = code !== '0x';
  return { address: a, type: isContract ? 'contract' : 'wallet', eth: formatEther(eth), usdg: formatUnits(usdg, 6),
    sentTransactions: isContract ? null : nonce, empty: !isContract && nonce === 0 && eth === 0n && usdg === 0n };
};
export default sell('auto', run);
