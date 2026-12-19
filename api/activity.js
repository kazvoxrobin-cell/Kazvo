import { Contract, id } from 'ethers';
import { provider } from '../lib/market.js';
// Public record of what happened on the market: totals and the latest calls, read straight from the contract.
const ABI = [
  'function callCount() view returns (uint256)',
  'function accountCount() view returns (uint256)',
  'function serviceCount() view returns (uint256)',
  'function getService(uint256) view returns (tuple(address seller,uint128 price,uint32 deliverWithin,bool active,uint64 delivered,uint64 refunded,uint64 good,uint64 bad,uint128 volume,string name,string endpoint))',
  'function getCall(uint256) view returns (tuple(uint256 accountId,uint256 serviceId,uint128 price,uint64 openedAt,uint64 deliverBy,uint8 status,bool rated,bytes32 inputHash,bytes32 resultHash))'
];
const STATUS = ['None', 'Open', 'Delivered', 'Refunded'];
const FROM_BLOCK = 141000000; // the market was deployed after this block
const EV = { [id('CallOpened(uint256,uint256,uint256,uint256,bytes32)')]: 'opened', [id('CallDelivered(uint256,bytes32,uint256,uint256)')]: 'delivered', [id('CallRefunded(uint256)')]: 'refunded' };
export default async (req, res) => {
  try {
    const p = provider(), m = new Contract(process.env.MARKET_ADDRESS, ABI, p);
    const [cc, ac, sc] = (await Promise.all([m.callCount(), m.accountCount(), m.serviceCount()])).map(Number);
    const sids = Array.from({ length: sc }, (_, i) => i + 1);
    const svcs = await Promise.all(sids.map(i => m.getService(i)));
    const name = Object.fromEntries(sids.map((i, k) => [i, svcs[k].name]));
    const totals = svcs.reduce((t, s) => ({ delivered: t.delivered + Number(s.delivered), refunded: t.refunded + Number(s.refunded), volume: t.volume + Number(s.volume) }), { delivered: 0, refunded: 0, volume: 0 });
    const cids = Array.from({ length: Math.min(cc, 20) }, (_, i) => cc - i);
    const calls = (await Promise.all(cids.map(i => m.getCall(i)))).map((c, k) => ({ id: cids[k], serviceId: Number(c.serviceId), service: name[Number(c.serviceId)] || 'Service ' + c.serviceId,
      price: String(c.price), openedAt: Number(c.openedAt), deliverBy: Number(c.deliverBy), status: STATUS[Number(c.status)], rated: c.rated, tx: {} }));
    // Transaction hashes, so every line can be checked on the explorer. Best effort: the rest still works without them.
    try {
      const logs = await p.getLogs({ address: process.env.MARKET_ADDRESS, fromBlock: FROM_BLOCK, toBlock: 'latest', topics: [Object.keys(EV)] });
      const byId = Object.fromEntries(calls.map(c => [c.id, c]));
      for (const l of logs) { const c = byId[Number(BigInt(l.topics[1]))]; if (c) c.tx[EV[l.topics[0]]] = l.transactionHash; }
    } catch (e) { console.warn('logs unavailable', e.shortMessage || e.message); }
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=60');
    res.json({ market: process.env.MARKET_ADDRESS, chainId: 4663, accounts: ac, services: sc, calls: cc, ...totals, latest: calls });
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
