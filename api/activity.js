import { Contract, id } from 'ethers';
import { provider } from '../lib/market.js';
import { sweep } from '../lib/keeper.js';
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
const handler = async (req, res) => {
  try {
    const p = provider(), m = new Contract(process.env.MARKET_ADDRESS, ABI, p);
    const [cc, ac, sc] = (await Promise.all([m.callCount(), m.accountCount(), m.serviceCount()])).map(Number);
    const sids = Array.from({ length: sc }, (_, i) => i + 1);
    const svcs = await Promise.all(sids.map(i => m.getService(i)));
    const name = Object.fromEntries(sids.map((i, k) => [i, svcs[k].name]));
    const totals = svcs.reduce((t, s) => ({ delivered: t.delivered + Number(s.delivered), refunded: t.refunded + Number(s.refunded), volume: t.volume + Number(s.volume) }), { delivered: 0, refunded: 0, volume: 0 });
    const cids = Array.from({ length: Math.min(cc, 20) }, (_, i) => cc - i);
    // A call past its deadline with no delivery gets refunded to the buyer right away, then we read again.
    if (!req.query?.noKeep) {
      const raw = await Promise.all(cids.map(i => m.getCall(i))), now = Date.now() / 1000;
      const due = cids.filter((_, k) => Number(raw[k].status) === 1 && Number(raw[k].deliverBy) < now - 5);
      if (due.length) {
        const r = await Promise.race([sweep(due), new Promise(ok => setTimeout(() => ok(null), 15000))]).catch(() => null);
        if (r?.refunded?.length) { req.query = { ...req.query, noKeep: '1' }; return handler(req, res); }
      }
    }
    const calls = (await Promise.all(cids.map(i => m.getCall(i)))).map((c, k) => ({ id: cids[k], serviceId: Number(c.serviceId), service: name[Number(c.serviceId)] || 'Service ' + c.serviceId,
      price: String(c.price), openedAt: Number(c.openedAt), deliverBy: Number(c.deliverBy), status: STATUS[Number(c.status)], rated: c.rated, tx: {} }));
    // Transaction hashes, so every line can be checked on the explorer. Best effort: the rest still works without them.
    const byId = Object.fromEntries(calls.map(c => [c.id, c]));
    const put = (topics, hash) => { const k = EV[topics?.[0]]; const c = k && topics[1] && byId[Number(BigInt(topics[1]))]; if (c && !c.tx[k]) c.tx[k] = hash; };
    try {
      // The explorer's index first: it has no block-range limit.
      let url = `https://robinhoodchain.blockscout.com/api/v2/addresses/${process.env.MARKET_ADDRESS}/logs`;
      for (let page = 0; page < 5 && url; page++) {
        const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; kazvo.xyz activity)' } }); if (!r.ok) throw new Error('blockscout ' + r.status);
        const j = await r.json();
        for (const l of j.items || []) put(l.topics, l.transaction_hash || l.tx_hash);
        const q = j.next_page_params; url = q ? url.split('?')[0] + '?' + new URLSearchParams(q) : null;
        if (calls.every(c => c.tx.opened)) break;
      }
    } catch (e) { console.warn('explorer logs unavailable', e.message); }
    if (calls.some(c => !c.tx.opened)) try {
      const to = await p.getBlockNumber();
      for (let from = FROM_BLOCK, n = 0; from <= to && n < 12; from += 500000, n++) {
        const logs = await p.getLogs({ address: process.env.MARKET_ADDRESS, fromBlock: from, toBlock: Math.min(to, from + 499999), topics: [Object.keys(EV)] });
        for (const l of logs) put(l.topics, l.transactionHash);
      }
    } catch (e) { console.warn('rpc logs unavailable', e.shortMessage || e.message); }
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=60');
    res.json({ market: process.env.MARKET_ADDRESS, chainId: 4663, accounts: ac, services: sc, calls: cc, ...totals, latest: calls });
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
export default handler;
