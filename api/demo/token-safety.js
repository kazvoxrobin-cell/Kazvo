import { isAddress, getAddress } from 'ethers';
import { sell, bad } from '../../lib/market.js';
import { run as contractCheck } from './contract-check.js';
import { run as tokenHolders } from './token-holders.js';
import { run as tokenBurns } from './token-burns.js';
// Token safety, one call: Contract check + Token holders + Token burns for the same token, with a short list of
// plain flags. The flags are facts to look at, not a verdict. Input: { "token": "0x..." }
export const run = async ({ token } = {}) => {
  if (!isAddress(String(token))) throw bad('send {"token":"0x..."}');
  const a = getAddress(token);
  const [contract, holders, burns] = await Promise.all([contractCheck({ address: a }), tokenHolders({ token: a }).catch(e => ({ error: e.message })), tokenBurns({ token: a }).catch(e => ({ error: e.message }))]);
  if (!contract.isContract) throw bad('that address is a wallet, not a token');
  const flags = [];
  if (!contract.verified) flags.push('Source code is not verified on the explorer.');
  if (contract.proxy) flags.push(`It is a proxy (${contract.proxy}): its code can be changed by whoever controls the proxy.`);
  if (holders.top10WalletsSharePct > 50) flags.push(`The top 10 wallets (not contracts) hold ${holders.top10WalletsSharePct}% of supply.`);
  const big = (holders.top || []).find(h => h.kind === 'wallet' && h.sharePct > 20);
  if (big) flags.push(`One wallet holds ${big.sharePct}% of supply.`);
  if (holders.holders != null && holders.holders < 25) flags.push(`Only ${holders.holders} holders.`);
  const age = contract.created?.time ? (Date.now() - Date.parse(contract.created.time)) / 86400000 : null;
  if (age != null && age < 2) flags.push(`Created ${age < 1 ? 'less than a day' : 'about ' + Math.round(age) + ' days'} ago.`);
  return { token: a, name: holders.name || contract.token?.name || contract.name, symbol: holders.symbol || contract.token?.symbol || null,
    flags, flagCount: flags.length, note: 'Facts to look at, not a verdict. A contract in the top holders is often a pool or a locker.',
    contract, holders, burns };
};
export default sell('auto', run);
