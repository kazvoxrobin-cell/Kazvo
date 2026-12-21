import { Contract, formatUnits } from 'ethers';
import { provider } from '../lib/market.js';
import { lookup } from './demo/pons-token.js';
// Live $KAZVO numbers for the site: market data from the Pons token lookup, plus holders, burned and staked.
// Cached at the edge for a minute so a busy page does not hammer the RPC or DexScreener.
const TOKEN = process.env.KAZVO_TOKEN || '0x3905174c070469491602736639b6db58efbed62e';
const STAKE = process.env.STAKE_ADDRESS || '0xEB8da2e09f22f090B9b215cc91189d959972Bfd9';
const DEAD = '0x000000000000000000000000000000000000dEaD';
const ERC20 = ['function balanceOf(address) view returns (uint256)'];
const num = v => (v === undefined || v === null || v === '' || !isFinite(Number(v)) ? null : Number(v));

async function holders() {
  try {
    const r = await fetch(`https://robinhoodchain.blockscout.com/api/v2/tokens/${TOKEN}`, { signal: AbortSignal.timeout(6000), headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; kazvo.xyz token)' } });
    if (!r.ok) return null;
    const j = await r.json();
    return num(j.holders_count ?? j.holders);
  } catch { return null; }
}

export default async (req, res) => {
  try {
    const t = new Contract(TOKEN, ERC20, provider());
    const [info, h, burned, staked] = await Promise.all([lookup(TOKEN), holders(), t.balanceOf(DEAD).catch(() => null), t.balanceOf(STAKE).catch(() => null)]);
    const m = info.market || {};
    const dec = info.decimals;
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.json({
      token: info.token, symbol: info.symbol, totalSupply: info.totalSupply,
      priceUsd: num(m.priceUsd), marketCapUsd: num(m.marketCapUsd), liquidityUsd: num(m.liquidityUsd), volume24hUsd: num(m.volume24hUsd), change24hPct: num(m.change24hPct),
      buys24h: num(m.buys24h), sells24h: num(m.sells24h), dex: m.dex || null,
      holders: h,
      burned: burned === null ? null : Number(formatUnits(burned, dec)),
      staked: staked === null ? null : Number(formatUnits(staked, dec)),
      phase: info.pons?.phase || null, curveProgressPct: num(info.pons?.progressPct),
      sources: { market: 'DexScreener', holders: 'Blockscout', supply: 'Robinhood Chain' },
      asOf: info.asOf
    });
  } catch (e) { console.error(e); res.setHeader('Cache-Control', 'no-store'); res.status(502).json({ error: 'token_data_unavailable' }); }
};
