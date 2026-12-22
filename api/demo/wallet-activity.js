import { isAddress, getAddress } from 'ethers';
import { sell, bad } from '../../lib/market.js';
import { explorer, units, who } from '../../lib/explorer.js';
// What a wallet has been doing: its latest 10 transactions (method, counterparty, status) and latest
// 10 token transfers in or out. Input: { "address": "0x..." }
export const run = async ({ address } = {}) => {
  if (!isAddress(String(address))) throw bad('send {"address":"0x..."}');
  const a = getAddress(address), me = a.toLowerCase();
  const [txs, tts] = await Promise.all([explorer(`addresses/${a}/transactions`), explorer(`addresses/${a}/token-transfers`)]);
  const transactions = (txs?.items || []).slice(0, 10).map(t => ({ tx: t.hash, time: t.timestamp, status: t.status === 'ok' ? 'success' : t.status === 'error' ? 'failed' : t.status,
    direction: String(t.from?.hash).toLowerCase() === me ? 'out' : 'in', method: t.method || null, counterparty: who(String(t.from?.hash).toLowerCase() === me ? t.to : t.from), ethValue: units(t.value, 18) }));
  const tokenTransfers = (tts?.items || []).slice(0, 10).map(x => ({ tx: x.transaction_hash || x.tx_hash, time: x.timestamp, direction: String(x.from?.hash).toLowerCase() === me ? 'out' : 'in',
    token: x.token?.symbol || null, tokenAddress: x.token?.address_hash || x.token?.address || null, amount: units(x.total?.value, x.total?.decimals ?? x.token?.decimals),
    counterparty: who(String(x.from?.hash).toLowerCase() === me ? x.to : x.from) }));
  return { address: a, lastActive: transactions[0]?.time || tokenTransfers[0]?.time || null, transactions, tokenTransfers };
};
export default sell('auto', run);
