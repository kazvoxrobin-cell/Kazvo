import { JsonRpcProvider, Contract, Wallet, verifyMessage, id } from 'ethers';
import { notify } from './webhook.js';
export const RPC = process.env.RPC_URL || 'https://rpc.mainnet.chain.robinhood.com';
export const CHAIN_ID = Number(process.env.CHAIN_ID || 4663);
const ABI = [
  'function serviceCount() view returns (uint256)',
  'function callCount() view returns (uint256)',
  'function accountCount() view returns (uint256)',
  'function allowed(uint256,uint256) view returns (bool)',
  'function getAccount(uint256) view returns (tuple(address owner,address agentKey,uint128 balance,uint128 perCall,uint128 dailyCap,uint128 spent,uint64 day,bool paused,bool allowlistOnly,string name))',
  'function getService(uint256) view returns (tuple(address seller,uint128 price,uint32 deliverWithin,bool active,uint64 delivered,uint64 refunded,uint64 good,uint64 bad,uint128 volume,string name,string endpoint))',
  'function getCall(uint256) view returns (tuple(uint256 accountId,uint256 serviceId,uint128 price,uint64 openedAt,uint64 deliverBy,uint8 status,bool rated,bytes32 inputHash,bytes32 resultHash))',
  'function deliver(uint256,bytes32)'
];
export const provider = () => new JsonRpcProvider(RPC, CHAIN_ID, { staticNetwork: true });
export function market(runner) {
  if (!process.env.MARKET_ADDRESS) throw Object.assign(new Error('Market not configured yet'), { status: 503 });
  return new Contract(process.env.MARKET_ADDRESS, ABI, runner || provider());
}
// The message binds the call to one market on one chain, so a signature can't be reused elsewhere.
export const authMessage = callId => `Kazvo call ${callId} on ${CHAIN_ID}:${process.env.MARKET_ADDRESS.toLowerCase()}`;

// Finds the listing for an endpoint path, so a service file needs no hard-coded id.
const known = {};
async function idFor(path) {
  if (known[path]) return known[path];
  if (!process.env.SELLER_KEY) throw Object.assign(new Error('seller_offline'), { status: 503 });
  const m = market(), me = new Wallet(process.env.SELLER_KEY).address, n = Number(await m.serviceCount());
  for (let i = n; i >= 1 && i > n - 200; i--) {
    const s = await m.getService(i);
    try { if (s.seller === me && new URL(s.endpoint).pathname === path) return (known[path] = i); } catch {}
  }
  throw Object.assign(new Error('not_listed'), { status: 503 });
}
/** An error the buyer caused, such as a bad URL. Sent back as 400 before anything is delivered. */
export const bad = msg => Object.assign(new Error(msg), { status: 400 });

/** Sell any async function. Delivers on-chain first, then hands over the result.
 *  Pass 'auto' as serviceId to look the listing up by this endpoint's path. */
export function sell(serviceId, handler) {
  return async (req, res) => {
    // Any website may call a service; the escrow and the signature are what protect it.
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Call-Id, X-Call-Signature');
    res.setHeader('Access-Control-Expose-Headers', 'X-Delivery-Tx');
    if (req.method === 'OPTIONS') return res.status(204).end();
    try {
      if (serviceId === 'auto') serviceId = await idFor(new URL(req.url, 'http://x').pathname);
      const m = market();
      const callId = req.headers['x-call-id'], sig = req.headers['x-call-signature'];
      const input = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
      if (!callId || !sig) {
        const s = await m.getService(serviceId);
        return res.status(402).json({ error: 'payment_required', scheme: 'kazvo-escrow', chainId: CHAIN_ID,
          market: process.env.MARKET_ADDRESS, serviceId: String(serviceId), price: String(s.price),
          inputHash: id(input), next: 'openCall on the market, then retry with X-Call-Id and X-Call-Signature' });
      }
      if (!/^[1-9]\d{0,30}$/.test(callId)) return res.status(400).json({ error: 'bad_call_id' });
      const c = await m.getCall(callId);
      if (String(c.serviceId) !== String(serviceId) || Number(c.status) !== 1) return res.status(409).json({ error: 'call_not_open' });
      if (c.inputHash !== id(input)) return res.status(409).json({ error: 'input_does_not_match_call' });
      if (Number(c.deliverBy) < Date.now() / 1000 + 10) return res.status(409).json({ error: 'deadline_too_close' });
      const a = await m.getAccount(c.accountId);
      let who; try { who = verifyMessage(authMessage(callId), sig); } catch { return res.status(401).json({ error: 'bad_signature' }); }
      if (who !== a.agentKey && who !== a.owner) return res.status(401).json({ error: 'not_the_buyer' });
      if (!process.env.SELLER_KEY) return res.status(503).json({ error: 'seller_offline' });
      const result = JSON.stringify(await handler(JSON.parse(input)));
      const tx = await market(new Wallet(process.env.SELLER_KEY, provider())).deliver(callId, id(result));
      await tx.wait();
      // Tell the agent's webhook, if its owner set one. Capped at 2.5 s and never fails the call.
      await notify(c.accountId, { event: 'call.delivered', callId: Number(callId), serviceId: Number(serviceId), deliveryTx: tx.hash, result: JSON.parse(result) });
      res.setHeader('X-Delivery-Tx', tx.hash);
      res.setHeader('Content-Type', 'application/json');
      res.status(200).send(result);
    } catch (e) {
      console.error(e);
      res.status(e.status || 502).json({ error: e.status ? e.message : 'upstream_failed' });
    }
  };
}
