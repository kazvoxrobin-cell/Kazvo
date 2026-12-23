import { isAddress, getAddress, Contract, zeroPadValue } from 'ethers';
import { sell, bad, provider } from '../../lib/market.js';
import { explorer, units, who } from '../../lib/explorer.js';
// Approval check: which token spending approvals a wallet has given that are still open, read live from the
// chain, with unlimited ones flagged and each spender named where the explorer knows it.
// Input: { "address": "0x..." }. Covers ERC-20 approve(); NFT setApprovalForAll is not included.
const APPROVAL = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925';
const LOGS = 'https://robinhoodchain.blockscout.com/api?module=logs&action=getLogs&fromBlock=0&toBlock=latest&topic0_1_opr=and&topic0=' + APPROVAL + '&topic1=';
const KNOWN = { '0x000000000022d473030f116ddee9f6b43ac78ba3': 'Permit2 (Uniswap)', '0x37e5c58a8bb69185adad7e9455a32f5d6d292d23': 'KazvoMarket', '0x5b151a3529c26ad5d1ffcabedf2ca45aa1c7b5f9': 'KazvoCredit',
  '0xeb8da2e09f22f090b9b215cc91189d959972bfd9': 'KazvoStake', '0x10c2fd3c5fc7d86433787f727c544938cc4a1b2a': 'KazvoListingDeposit' };
const ERC20 = ['function allowance(address,address) view returns (uint256)'];
const UNLIMITED = 2n ** 128n;   // anything this large is treated as "no limit"
export const run = async ({ address } = {}) => {
  if (!isAddress(String(address))) throw bad('send {"address":"0x..."}');
  const owner = getAddress(address);
  const r = await fetch(LOGS + zeroPadValue(owner, 32).toLowerCase(), { signal: AbortSignal.timeout(10000), headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; kazvo.xyz)' } });
  if (!r.ok) throw new Error('explorer ' + r.status);
  const logs = (await r.json()).result || [];
  // Latest approval per token + spender.
  const pairs = new Map();
  for (const l of Array.isArray(logs) ? logs : []) {
    if (!l.topics?.[2]) continue;
    const token = getAddress(l.address), spender = getAddress('0x' + l.topics[2].slice(26)), k = token + spender;
    const at = parseInt(l.blockNumber, 16) * 1e4 + parseInt(l.logIndex || '0x0', 16);
    if (!pairs.has(k) || pairs.get(k).at < at) pairs.set(k, { token, spender, at, time: new Date(parseInt(l.timeStamp, 16) * 1000).toISOString(), tx: l.transactionHash });
  }
  const p = provider(), list = [...pairs.values()].sort((a, b) => b.at - a.at).slice(0, 40);
  // What is still open right now: approvals get used up or reset without a new event, so read each allowance live.
  const live = await Promise.all(list.map(x => new Contract(x.token, ERC20, p).allowance(owner, x.spender).then(v => ({ ...x, raw: v })).catch(() => null)));
  const open = live.filter(x => x && x.raw > 0n);
  const tokens = {}, spenders = {};
  await Promise.all([...new Set(open.map(x => x.token))].map(async t => { tokens[t] = await explorer('tokens/' + t).catch(() => null); }));
  await Promise.all([...new Set(open.map(x => x.spender))].map(async s => { spenders[s] = await explorer('addresses/' + s).catch(() => null); }));
  const approvals = open.map(x => {
    const tk = tokens[x.token], sp = who(spenders[x.spender]) || { address: x.spender, name: null, contract: null, verified: false };
    const unlimited = x.raw >= UNLIMITED;
    return { token: x.token, symbol: tk?.symbol || null, spender: x.spender, spenderName: KNOWN[x.spender.toLowerCase()] || sp.name || null,
      spenderIsContract: sp.contract, spenderVerified: sp.verified, unlimited, allowance: unlimited ? 'unlimited' : units(x.raw.toString(), tk?.decimals ?? 18),
      lastSet: x.time, tx: x.tx };
  }).sort((a, b) => (b.unlimited - a.unlimited) || (a.spenderVerified - b.spenderVerified));
  const flags = [];
  const unl = approvals.filter(a => a.unlimited).length;
  if (unl) flags.push(`${unl} unlimited approval${unl > 1 ? 's' : ''}: that spender can move all of that token, now and later.`);
  const unknown = approvals.filter(a => a.spenderIsContract && !a.spenderVerified && !a.spenderName).length;
  if (unknown) flags.push(`${unknown} approval${unknown > 1 ? 's' : ''} to a contract with no verified source.`);
  const toWallet = approvals.filter(a => a.spenderIsContract === false).length;
  if (toWallet) flags.push(`${toWallet} approval${toWallet > 1 ? 's' : ''} to a plain wallet, not a contract. That is unusual.`);
  return { address: owner, checked: pairs.size, open: approvals.length, unlimited: unl, flags, approvals,
    howToRevoke: 'Call approve(spender, 0) on the token, from this wallet.', note: 'ERC-20 approvals only. Facts to look at, not a verdict.' };
};
export default sell('auto', run);
