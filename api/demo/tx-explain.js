import { sell, bad } from '../../lib/market.js';
import { explorer, units, who } from '../../lib/explorer.js';
// Any Robinhood Chain transaction in plain fields: who, what method, status, fee, and every token moved.
// Input: { "tx": "0x..." }. Source: the chain explorer.
export const run = async ({ tx } = {}) => {
  const h = String(tx || '').trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(h)) throw bad('send {"tx":"0x...64 hex"}');
  const [t, tt] = await Promise.all([explorer('transactions/' + h), explorer(`transactions/${h}/token-transfers`).catch(() => null)]);
  if (!t) throw bad('no such transaction on Robinhood Chain');
  const moves = (tt?.items || []).slice(0, 25).map(x => ({ token: x.token?.symbol || null, tokenAddress: x.token?.address_hash || x.token?.address || null,
    amount: units(x.total?.value, x.total?.decimals ?? x.token?.decimals), from: x.from?.hash, to: x.to?.hash, kind: x.type || null }));
  return {
    tx: h, status: t.status === 'ok' ? 'success' : t.status === 'error' ? 'failed' : (t.status || 'pending'), block: t.block_number ?? t.block ?? null, time: t.timestamp || null,
    from: who(t.from), to: who(t.to), method: t.decoded_input?.method_call || t.method || null,
    ethValue: units(t.value, 18), feeEth: units(t.fee?.value, 18), gasUsed: t.gas_used ? Number(t.gas_used) : null,
    error: t.result && t.result !== 'success' ? t.result : null, tokenMoves: moves, tokenMovesShown: moves.length, explorer: 'https://robinhoodchain.blockscout.com/tx/' + h
  };
};
export default sell('auto', run);
