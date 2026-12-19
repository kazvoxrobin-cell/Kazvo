import { Contract, isAddress, getAddress, formatUnits } from 'ethers';
import { sell, bad, provider } from '../../lib/market.js';
// Everything an agent needs to size up a token launched on Pons. Input: { "token": "0x..." }
// On-chain: ERC-20 metadata, plus the Pons V2 launch record and bonding-curve progress when the token came from V2.
// Market data: DexScreener's public API (price, market cap, liquidity, volume) for pools on Robinhood Chain.
const PONS_V2_FACTORY = '0x7eD598BcEf8bd9Edd8C97A195C6d13f40801EC7e';
const ERC20 = ['function name() view returns (string)', 'function symbol() view returns (string)', 'function decimals() view returns (uint8)', 'function totalSupply() view returns (uint256)'];
const FACTORY = ['function getLaunchedToken(address) view returns (tuple(address token,address curve,address deployer,address creatorFeeRecipient,address pairToken,uint256 graduationThreshold,uint24 poolFee,int24 tickSpacing,uint16 creatorTaxBps,bool buybackEnabled,uint8 phase,uint256 sweptQuote,uint256 sweptTokens,uint256 sweptAt,bool exists))'];
const CURVE = ['function realQuoteReserve() view returns (uint256)', 'function quoteReserve() view returns (uint256)', 'function tokenReserve() view returns (uint256)', 'function graduated() view returns (bool)'];
const PHASE = ['bonding curve', 'swept, pool pending', 'graduated to Uniswap', 'rescued'];
const NATIVE = '0x0000000000000000000000000000000000000000';
const n = v => (v === undefined || v === null || v === '' || !isFinite(Number(v)) ? null : Number(v));
const round = (v, d = 6) => (v === null ? null : Number(Number(v).toPrecision(d)));

async function v2Record(p, token) {
  try {
    const r = await new Contract(PONS_V2_FACTORY, FACTORY, p).getLaunchedToken(token);
    if (!r.exists) return null;
    const out = { launchpad: 'Pons V2', phase: PHASE[Number(r.phase)] || 'unknown', deployer: r.deployer, creatorTaxPct: Number(r.creatorTaxBps) / 100,
      buybackEnabled: r.buybackEnabled, pair: r.pairToken === NATIVE ? 'ETH' : await new Contract(r.pairToken, ERC20, p).symbol().catch(() => r.pairToken), pairToken: r.pairToken, curve: r.curve };
    if (Number(r.phase) === 0) {
      const pairDec = r.pairToken === NATIVE ? 18 : Number(await new Contract(r.pairToken, ERC20, p).decimals());
      const c = new Contract(r.curve, CURVE, p);
      const [real, q, t] = await Promise.all([c.realQuoteReserve(), c.quoteReserve(), c.tokenReserve()]);
      out.raised = Number(formatUnits(real, pairDec));
      out.graduatesAt = Number(formatUnits(r.graduationThreshold, pairDec));
      out.progressPct = r.graduationThreshold > 0n ? round(Number(real * 10000n / r.graduationThreshold) / 100, 4) : null;
      out.curvePriceInPair = t > 0n ? round(Number(formatUnits(q, pairDec)) / Number(formatUnits(t, 18))) : null;
    }
    return out;
  } catch { return null; }
}

async function market(token) {
  try {
    const r = await fetch('https://api.dexscreener.com/latest/dex/tokens/' + token, { signal: AbortSignal.timeout(7000), headers: { accept: 'application/json' } });
    const pairs = ((await r.json()).pairs || []).filter(x => x.chainId === 'robinhood');
    if (!pairs.length) return null;
    const b = pairs.sort((a, c) => (n(c.liquidity?.usd) || 0) - (n(a.liquidity?.usd) || 0))[0];
    return { priceUsd: n(b.priceUsd), priceInPair: n(b.priceNative), pairedWith: b.quoteToken?.symbol || null, marketCapUsd: n(b.marketCap ?? b.fdv),
      liquidityUsd: n(b.liquidity?.usd), volume24hUsd: n(b.volume?.h24), change24hPct: n(b.priceChange?.h24),
      buys24h: n(b.txns?.h24?.buys), sells24h: n(b.txns?.h24?.sells), pool: b.pairAddress, dex: b.dexId, pools: pairs.length };
  } catch { return null; }
}

export async function lookup(token) {
  const raw = String(token || '').trim();
  if (!isAddress(raw)) throw bad('send {"token":"0x..."} with a token address on Robinhood Chain');
  const ca = getAddress(raw), p = provider();
  if ((await p.getCode(ca)) === '0x') throw bad('no contract at that address on Robinhood Chain');
  const t = new Contract(ca, ERC20, p);
  const [meta, pons, mkt] = await Promise.all([
    Promise.all([t.name(), t.symbol(), t.decimals(), t.totalSupply()]).catch(() => null), v2Record(p, ca), market(ca)]);
  if (!meta) throw bad('that address is not an ERC-20 token');
  const [name, symbol, decimals, supply] = meta;
  return {
    token: ca, name, symbol, decimals: Number(decimals), totalSupply: Number(formatUnits(supply, decimals)),
    pons: pons || { launchpad: 'not found in Pons V2 (may be a Pons V3 launch or another launchpad)' },
    market: mkt || { note: 'no pool found on DexScreener yet' },
    links: { pons: `https://ponsfamily.com/launchpad/${ca}`, explorer: `https://robinhoodchain.blockscout.com/token/${ca}` },
    asOf: new Date().toISOString()
  };
}
export default sell('auto', async ({ token } = {}) => lookup(token));
