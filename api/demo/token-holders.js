import { isAddress, getAddress } from 'ethers';
import { sell, bad } from '../../lib/market.js';
import { explorer, units, who } from '../../lib/explorer.js';
// Who holds a token: the top 10 holders with their share of supply, how concentrated it is, and which
// holders are contracts (pools, lockers) rather than wallets. Input: { "token": "0x..." }
const BURN = ['0x000000000000000000000000000000000000dead', '0x0000000000000000000000000000000000000000'];
export const run = async ({ token } = {}) => {
  if (!isAddress(String(token))) throw bad('send {"token":"0x..."}');
  const a = getAddress(token);
  const [t, h] = await Promise.all([explorer('tokens/' + a), explorer(`tokens/${a}/holders`)]);
  if (!t) throw bad('not a token the explorer knows');
  const d = Number(t.decimals || 0), supply = units(t.total_supply, d) || 0;
  const top = (h?.items || []).slice(0, 10).map(x => {
    const amt = units(x.value, d), w = who(x.address), burn = BURN.includes(String(w?.address).toLowerCase());
    return { ...w, kind: burn ? 'burn' : w?.contract ? 'contract' : 'wallet', amount: amt, sharePct: supply ? +(100 * amt / supply).toFixed(3) : null };
  });
  const sum = k => +top.filter(k).reduce((s, x) => s + (x.sharePct || 0), 0).toFixed(3);
  return { token: a, name: t.name, symbol: t.symbol, holders: Number(t.holders_count ?? t.holders ?? 0) || null, totalSupply: supply,
    top10SharePct: sum(() => true), top10WalletsSharePct: sum(x => x.kind === 'wallet'), top10ContractsSharePct: sum(x => x.kind === 'contract'), burnedInTop10Pct: sum(x => x.kind === 'burn'),
    top, note: 'Contracts are often pools or lockers; check them before reading concentration as risk.' };
};
export default sell('auto', run);
