import { Contract, Wallet, JsonRpcProvider, id } from 'ethers';
const ABI = ['function openCall(uint256,uint256,uint128,bytes32) returns (uint256)',
  'function getCall(uint256) view returns (tuple(uint256 accountId,uint256 serviceId,uint128 price,uint64 openedAt,uint64 deliverBy,uint8 status,bool rated,bytes32 inputHash,bytes32 resultHash))',
  'function refund(uint256)',
  'event CallOpened(uint256 indexed callId,uint256 indexed accountId,uint256 indexed serviceId,uint256 price,bytes32 inputHash)'];
const STATUS = ['None', 'Open', 'Delivered', 'Refunded'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const connect = (agentKey, trusted) => {
  const wallet = new Wallet(agentKey, new JsonRpcProvider(trusted.rpc, trusted.chainId, { staticNetwork: true }));
  return { wallet, market: new Contract(trusted.market, ABI, wallet) };
};

/**
 * Take back the payment for a call once its deadline has passed. Waits for the chain clock (not the local
 * clock) to pass the deadline, up to `maxWaitSec`. Returns { callId, status, tx?, refundableAfter? }.
 * Safe to call more than once: a call that was delivered or already refunded is left alone.
 */
export async function refundWhenDue({ callId, agentKey, trusted, maxWaitSec = 300 }) {
  const { wallet, market } = connect(agentKey, trusted);
  const until = Date.now() + maxWaitSec * 1000;
  for (;;) {
    const c = await market.getCall(callId);
    const status = STATUS[Number(c.status)];
    const refundableAfter = new Date((Number(c.deliverBy) + 1) * 1000).toISOString();
    if (status !== 'Open') return { callId: String(callId), status };
    // The latest block can lag on a quiet chain; the refund lands in a new block stamped with the current time.
    const chainNow = Math.max(Math.floor(Date.now() / 1000), (await wallet.provider.getBlock('latest')).timestamp);
    const wait = (Number(c.deliverBy) + 1 - chainNow) * 1000;
    if (wait <= 0) {
      try {
        const rc = await (await market.refund(callId)).wait();
        return { callId: String(callId), status: 'Refunded', tx: rc.hash };
      } catch (e) {
        // Someone else (the keeper, another client) may have settled it first; re-read and report.
        const again = STATUS[Number((await market.getCall(callId)).status)];
        if (again !== 'Open') return { callId: String(callId), status: again };
        throw e;
      }
    }
    if (Date.now() + wait > until) return { callId: String(callId), status: 'Open', refundableAfter };
    await sleep(Math.min(wait + 2000, 30_000));
  }
}

/**
 * Buy one call. `trusted.market` must come from your own config, never from the seller's 402 reply.
 * If the seller fails (error reply or no reply), the payment is refunded automatically once the deadline
 * passes, as long as that is within `refundWaitSec` (default 5 minutes). Set autoRefund: false to skip.
 * A failed buy throws an Error with `callId` and `refund` ({ status, tx?, refundableAfter? }) attached.
 */
export async function buy({ url, input = {}, accountId, serviceId, maxPrice, agentKey, trusted, autoRefund = true, refundWaitSec = 300 }) {
  const body = JSON.stringify(input);
  const { wallet, market } = connect(agentKey, trusted);
  const rc = await (await market.openCall(accountId, serviceId, maxPrice, id(body))).wait();
  const callId = rc.logs.map(l => { try { return market.interface.parseLog(l); } catch { return null; } })
    .find(l => l?.name === 'CallOpened').args.callId;
  const sig = await wallet.signMessage(`Kazvo call ${callId} on ${trusted.chainId}:${trusted.market.toLowerCase()}`);
  let r, text, problem;
  try {
    r = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Call-Id': String(callId), 'X-Call-Signature': sig } });
    text = await r.text();
    if (!r.ok) problem = `Seller answered ${r.status}: ${text}`;
  } catch (e) { problem = `Seller did not answer: ${e.message}`; }
  if (problem) {
    const refund = autoRefund
      ? await refundWhenDue({ callId, agentKey, trusted, maxWaitSec: refundWaitSec }).catch(e => ({ status: 'Open', error: e.shortMessage || e.message }))
      : { status: 'Open' };
    const note = refund.status === 'Refunded' ? 'The payment was refunded.'
      : refund.status === 'Delivered' ? 'The seller recorded a delivery on-chain, so it was paid.'
      : `Call ${callId} can be refunded with refundWhenDue() after its deadline${refund.refundableAfter ? ` (${refund.refundableAfter})` : ''}.`;
    throw Object.assign(new Error(`${problem}. ${note}`), { callId, refund });
  }
  return { callId, resultHash: id(text), result: JSON.parse(text) };
}
