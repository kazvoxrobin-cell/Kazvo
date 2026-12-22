import { isAddress, getAddress } from 'ethers';
import { sell, bad, provider } from '../../lib/market.js';
import { explorer, units } from '../../lib/explorer.js';
// Before you touch a contract: is it verified, is it a proxy (and to what), who deployed it and when,
// and is it a token. Input: { "address": "0x..." }
export const run = async ({ address } = {}) => {
  if (!isAddress(String(address))) throw bad('send {"address":"0x..."}');
  const a = getAddress(address), p = provider();
  const code = await p.getCode(a);
  if (code === '0x') return { address: a, isContract: false, note: 'This is a wallet, not a contract.' };
  const [info, sc, tok] = await Promise.all([explorer('addresses/' + a), explorer('smart-contracts/' + a).catch(() => null), explorer('tokens/' + a).catch(() => null)]);
  let created = null;
  if (info?.creation_tx_hash || info?.creation_transaction_hash) {
    const tx = await explorer('transactions/' + (info.creation_tx_hash || info.creation_transaction_hash)).catch(() => null);
    created = { tx: info.creation_tx_hash || info.creation_transaction_hash, time: tx?.timestamp || null };
  }
  return {
    address: a, isContract: true, name: sc?.name || info?.name || null, verified: !!(sc?.is_verified ?? info?.is_verified),
    compiler: sc?.compiler_version || null, verifiedAt: sc?.verified_at || null,
    proxy: info?.proxy_type || null, implementations: (info?.implementations || []).map(i => ({ address: i.address_hash || i.address, name: i.name || null })),
    deployer: info?.creator_address_hash || null, created, bytecodeBytes: (code.length - 2) / 2,
    token: tok ? { name: tok.name, symbol: tok.symbol, type: tok.type, holders: Number(tok.holders_count ?? tok.holders ?? 0) || null, totalSupply: units(tok.total_supply, Number(tok.decimals || 0)) } : null,
    explorer: 'https://robinhoodchain.blockscout.com/address/' + a
  };
};
export default sell('auto', run);
