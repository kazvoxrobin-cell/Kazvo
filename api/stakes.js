import { Interface, formatUnits } from 'ethers';
import { provider } from '../lib/market.js';
// Latest KazvoStake events (stake, unstake request, cancel, withdraw), read from the chain.
// The explorer's log index first (no block-range limit), then the RPC as a fallback.
const STAKE = process.env.STAKE_ADDRESS || '0xEB8da2e09f22f090B9b215cc91189d959972Bfd9';
const FROM_BLOCK = 142600000; // KazvoStake was deployed after this block
const IFACE = new Interface([
  'event Staked(address indexed seller, uint256 amount, uint256 total)',
  'event UnstakeRequested(address indexed seller, uint256 amount, uint256 unlockAt)',
  'event UnstakeCancelled(address indexed seller, uint256 amount)',
  'event Withdrawn(address indexed seller, address to, uint256 amount)'
]);
const KIND = { Staked: 'stake', UnstakeRequested: 'unstake', UnstakeCancelled: 'cancel', Withdrawn: 'withdraw' };
const LIMIT = 25;

function parse(topics, data, tx, block) {
  try {
    const ev = IFACE.parseLog({ topics, data });
    if (!ev) return null;
    return { type: KIND[ev.name], seller: ev.args.seller, amount: Number(formatUnits(ev.args.amount, 18)), tx, block: Number(block) };
  } catch { return null; }
}

async function fromExplorer() {
  const out = [];
  let url = `https://robinhoodchain.blockscout.com/api/v2/addresses/${STAKE}/logs`;
  for (let page = 0; page < 3 && url && out.length < LIMIT; page++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; kazvo.xyz stakes)' } });
    if (!r.ok) throw new Error('blockscout ' + r.status);
    const j = await r.json();
    for (const l of j.items || []) { const e = parse(l.topics.filter(Boolean), l.data, l.transaction_hash || l.tx_hash, l.block_number); if (e) out.push(e); }
    const q = j.next_page_params; url = q ? url.split('?')[0] + '?' + new URLSearchParams(q) : null;
  }
  return out;
}

async function fromRpc(p) {
  const out = [], to = await p.getBlockNumber(), topics = [IFACE.fragments.map(f => f.topicHash)];
  for (let hi = to; hi >= FROM_BLOCK && out.length < LIMIT; hi -= 500000) {
    const logs = await p.getLogs({ address: STAKE, fromBlock: Math.max(FROM_BLOCK, hi - 499999), toBlock: hi, topics });
    for (const l of logs.reverse()) { const e = parse(l.topics, l.data, l.transactionHash, l.blockNumber); if (e) out.push(e); }
  }
  return out;
}

export default async (req, res) => {
  const p = provider();
  let events, source = 'explorer';
  try { events = await fromExplorer(); } catch (e) {
    console.warn('explorer logs unavailable', e.message); source = 'rpc';
    try { events = await fromRpc(p); } catch (e2) { console.error(e2); res.setHeader('Cache-Control', 'no-store'); return res.status(502).json({ error: 'rpc_failed' }); }
  }
  events = events.sort((a, b) => b.block - a.block).slice(0, LIMIT);
  const times = {};
  await Promise.all([...new Set(events.map(e => e.block))].map(async b => { times[b] = (await p.getBlock(b).catch(() => null))?.timestamp || null; }));
  for (const e of events) e.at = times[e.block] || null;
  res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=120');
  res.json({ contract: STAKE, source, events });
};
