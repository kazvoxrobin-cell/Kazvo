import { Contract, id, getAddress, formatUnits, AbiCoder } from 'ethers';
import { sell, bad, provider } from '../../lib/market.js';
// The newest tokens launched on Pons, read from the launch factories' own events.
// Input: { "limit": 10, "type": "all" | "curve" | "instant" }
//   curve   = launched on a Pons bonding curve (graduates to Uniswap once it fills)
//   instant = launched straight into a Uniswap v4 pool
const CURVE_FACTORY = '0x7eD598BcEf8bd9Edd8C97A195C6d13f40801EC7e';
const INSTANT_FACTORY = '0x134216dE473810945cD63d6c874e7a5c42E64ced';
const T_CURVE = id('TokenLaunched(address,address,address,address,uint256,uint256)');
const T_INSTANT = id('TokenLaunchedInstant(address,address,address,uint256,uint256,int24)');
const ERC20 = ['function name() view returns (string)', 'function symbol() view returns (string)', 'function decimals() view returns (uint8)'];
const CURVE = ['function realQuoteReserve() view returns (uint256)'];
const NATIVE = '0x0000000000000000000000000000000000000000';
const WINDOWS = [120000, 600000]; // blocks to look back: about 4 hours first, then about a day
const abi = AbiCoder.defaultAbiCoder();
const addr = t => getAddress('0x' + t.slice(26));
const n = v => (v === undefined || v === null || v === '' || !isFinite(Number(v)) ? null : Number(v));

async function scan(p, type, need) {
  const to = await p.getBlockNumber();
  let out = [];
  for (const w of WINDOWS) {
    const fromBlock = Math.max(0, to - w), jobs = [];
    if (type !== 'instant') jobs.push(p.getLogs({ address: CURVE_FACTORY, topics: [T_CURVE], fromBlock, toBlock: to }));
    if (type !== 'curve') jobs.push(p.getLogs({ address: INSTANT_FACTORY, topics: [T_INSTANT], fromBlock, toBlock: to }));
    out = (await Promise.all(jobs)).flat();
    if (out.length >= need) break;
  }
  return out.map(l => {
    if (l.topics[0] === T_CURVE) {
      const [pairToken, , threshold] = abi.decode(['address', 'uint256', 'uint256'], l.data);
      return { kind: 'curve', token: addr(l.topics[1]), curve: addr(l.topics[2]), deployer: addr(l.topics[3]), pairToken, threshold, block: l.blockNumber, tx: l.transactionHash, i: l.index };
    }
    return { kind: 'instant', token: addr(l.topics[1]), deployer: addr(l.topics[2]), pairToken: addr(l.topics[3]), block: l.blockNumber, tx: l.transactionHash, i: l.index };
  }).sort((a, b) => b.block - a.block || b.i - a.i);
}

async function markets(tokens) {
  if (!tokens.length) return {};
  try {
    const r = await fetch('https://api.dexscreener.com/latest/dex/tokens/' + tokens.join(','), { signal: AbortSignal.timeout(7000), headers: { accept: 'application/json' } });
    const best = {};
    for (const x of ((await r.json()).pairs || []).filter(x => x.chainId === 'robinhood')) {
      const k = x.baseToken?.address?.toLowerCase();
      if (k && (!best[k] || (n(x.liquidity?.usd) || 0) > (n(best[k].liquidity?.usd) || 0))) best[k] = x;
    }
    return best;
  } catch { return {}; }
}

export async function latest({ limit = 10, type = 'all' } = {}) {
  const lim = Number(limit);
  if (!Number.isInteger(lim) || lim < 1 || lim > 20) throw bad('limit must be a whole number from 1 to 20');
  if (!['all', 'curve', 'instant'].includes(type)) throw bad('type must be "all", "curve" or "instant"');
  const p = provider();
  const all = await scan(p, type, lim);
  const perDeployer = all.reduce((m, x) => (m[x.deployer] = (m[x.deployer] || 0) + 1, m), {});
  const rows = all.slice(0, lim);
  const pairSym = { [NATIVE]: ['ETH', 18] };
  await Promise.all([...new Set(rows.map(r => r.pairToken))].filter(a => !pairSym[a]).map(async a => {
    const c = new Contract(a, ERC20, p); pairSym[a] = await Promise.all([c.symbol(), c.decimals()]).then(([s, d]) => [s, Number(d)]).catch(() => [a, 18]);
  }));
  const blocks = {};
  await Promise.all([...new Set(rows.map(r => r.block))].map(async b => { blocks[b] = (await p.getBlock(b).catch(() => null))?.timestamp || null; }));
  const mk = await markets(rows.map(r => r.token));
  const now = Math.floor(Date.now() / 1000);
  const launches = await Promise.all(rows.map(async r => {
    const t = new Contract(r.token, ERC20, p);
    const [name, symbol] = await Promise.all([t.name(), t.symbol()]).catch(() => [null, null]);
    const [ps, pd] = pairSym[r.pairToken];
    const o = { token: r.token, name, symbol, type: r.kind === 'curve' ? 'bonding curve' : 'instant pool', pairedWith: ps, deployer: r.deployer,
      deployerLaunchesInWindow: perDeployer[r.deployer], launchedAt: blocks[r.block] ? new Date(blocks[r.block] * 1000).toISOString() : null,
      ageMinutes: blocks[r.block] ? Math.round((now - blocks[r.block]) / 60) : null };
    if (r.kind === 'curve') {
      const raised = await new Contract(r.curve, CURVE, p).realQuoteReserve().catch(() => null);
      o.curve = { raised: raised === null ? null : Number(Number(formatUnits(raised, pd)).toPrecision(6)), graduatesAt: Number(formatUnits(r.threshold, pd)),
        progressPct: raised === null || r.threshold === 0n ? null : Math.min(100, Number(raised * 10000n / r.threshold) / 100) };
    }
    const m = mk[r.token.toLowerCase()];
    o.market = m ? { priceUsd: n(m.priceUsd), marketCapUsd: n(m.marketCap ?? m.fdv), liquidityUsd: n(m.liquidity?.usd), volume24hUsd: n(m.volume?.h24),
      buys24h: n(m.txns?.h24?.buys), sells24h: n(m.txns?.h24?.sells) } : { note: 'not on DexScreener yet' };
    o.links = { pons: `https://ponsfamily.com/launchpad/${r.token}`, launchTx: `https://robinhoodchain.blockscout.com/tx/${r.tx}` };
    return o;
  }));
  return { launchpad: 'Pons', chain: 'Robinhood Chain', type, count: launches.length, launches, asOf: new Date().toISOString() };
}
export default sell('auto', async (input = {}) => latest(input));
