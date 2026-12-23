import { Contract, Wallet } from 'ethers';
import { provider } from '../../lib/market.js';
// Setup for the demo services sold from the server's seller wallet.
// Without ?go=1 it only reports. With it, it lists what is missing and fixes moved endpoints. Repeat calls change nothing.
const BASE = 'https://www.kazvo.xyz';
const SERVICES = [
  { name: 'Chain pulse', path: '/api/demo/chain-pulse', price: 2000 },
  { name: 'Page to text', path: '/api/demo/page-to-text', price: 4000 },
  { name: 'Wallet check', path: '/api/demo/wallet-check', price: 3000 },
  { name: 'Token lookup', path: '/api/demo/token-lookup', price: 2000 },
  { name: 'Stock price', path: '/api/demo/stock-price', price: 3000 },
  { name: 'Stock list', path: '/api/demo/stock-list', price: 2000 },
  { name: 'Stock basket', path: '/api/demo/stock-basket', price: 6000 },
  { name: 'Pons token', path: '/api/demo/pons-token', price: 3000 },
  { name: 'Pons new launches', path: '/api/demo/pons-launches', price: 4000 },
  { name: 'Tx explain', path: '/api/demo/tx-explain', price: 3000 },
  { name: 'Token holders', path: '/api/demo/token-holders', price: 4000 },
  { name: 'Contract check', path: '/api/demo/contract-check', price: 3000 },
  { name: 'Wallet activity', path: '/api/demo/wallet-activity', price: 3000 },
  { name: 'Token safety', path: '/api/demo/token-safety', price: 7000 },
  { name: 'Approval check', path: '/api/demo/approval-check', price: 4000 }
];
const ABI = ['function serviceCount() view returns (uint256)',
  'function getService(uint256) view returns (tuple(address seller,uint128 price,uint32 deliverWithin,bool active,uint64 delivered,uint64 refunded,uint64 good,uint64 bad,uint128 volume,string name,string endpoint))',
  'function listService(string,string,uint128,uint32) returns (uint256)',
  'function updateService(uint256,string,uint128,bool)',
  'event ServiceListed(uint256 indexed serviceId, address indexed seller, uint256 price)'];
export default async (req, res) => {
  try {
    if (!process.env.SELLER_KEY || !process.env.MARKET_ADDRESS) return res.status(503).json({ error: 'not_configured' });
    const w = new Wallet(process.env.SELLER_KEY, provider()), m = new Contract(process.env.MARKET_ADDRESS, ABI, w);
    const go = req.query.go === '1', n = Number(await m.serviceCount()), mine = {};
    for (let i = n; i >= 1 && i > n - 200; i--) { const s = await m.getService(i); if (s.seller === w.address && !mine[s.name]) mine[s.name] = { id: i, ...s.toObject() }; }
    const out = [];
    for (const svc of SERVICES) {
      const endpoint = BASE + svc.path, have = mine[svc.name];
      if (have && have.endpoint === endpoint && have.active) { out.push({ name: svc.name, serviceId: have.id, status: 'up_to_date' }); continue; }
      if (!go) { out.push({ name: svc.name, serviceId: have?.id ?? null, status: have ? 'needs_update' : 'not_listed' }); continue; }
      if (have) { const rc = await (await m.updateService(have.id, endpoint, have.price, true)).wait(); out.push({ name: svc.name, serviceId: have.id, status: 'updated', tx: rc.hash }); continue; }
      const rc = await (await m.listService(svc.name, endpoint, svc.price, 120)).wait();
      const ev = rc.logs.map(l => { try { return m.interface.parseLog(l); } catch { return null; } }).find(l => l?.name === 'ServiceListed');
      out.push({ name: svc.name, serviceId: Number(ev.args.serviceId), status: 'listed', tx: rc.hash });
    }
    res.json({ seller: w.address, gasWei: String(await w.provider.getBalance(w.address)), services: out, next: go ? undefined : 'call again with ?go=1 to apply' });
  } catch (e) { console.error(e); res.status(502).json({ error: e.shortMessage || 'failed' }); }
};
