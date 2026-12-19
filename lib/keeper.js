import { Contract, Wallet } from 'ethers';
import { provider } from './market.js';
// Refunds calls whose seller missed the deadline. refund() is open to anyone and always pays the buyer back,
// so the keeper only spends a little gas from the demo seller wallet. It never touches anyone's balance.
const ABI = [
  'function callCount() view returns (uint256)',
  'function getCall(uint256) view returns (tuple(uint256 accountId,uint256 serviceId,uint128 price,uint64 openedAt,uint64 deliverBy,uint8 status,bool rated,bytes32 inputHash,bytes32 resultHash))',
  'function refund(uint256)'
];
const MAX_PER_RUN = 5, LOOK_BACK = 200;
export async function overdue(m, ids) {
  const now = Date.now() / 1000;
  const calls = await Promise.all(ids.map(i => m.getCall(i)));
  return ids.filter((_, k) => Number(calls[k].status) === 1 && Number(calls[k].deliverBy) < now - 5);
}
export async function sweep(ids) {
  if (!process.env.SELLER_KEY || !process.env.MARKET_ADDRESS) return { refunded: [], skipped: 'not_configured' };
  const p = provider(), w = new Wallet(process.env.SELLER_KEY, p), m = new Contract(process.env.MARKET_ADDRESS, ABI, w);
  if (!ids) { const n = Number(await m.callCount()); ids = Array.from({ length: Math.min(n, LOOK_BACK) }, (_, i) => n - i); }
  const due = (await overdue(m, ids)).slice(0, MAX_PER_RUN);
  if (!due.length) return { refunded: [] };
  if ((await p.getBalance(w.address)) < 20000000000000n) return { refunded: [], skipped: 'low_gas', due };
  const refunded = [];
  for (const id of due) {
    try { const tx = await m.refund(id); await tx.wait(); refunded.push({ id, tx: tx.hash }); }
    catch (e) { console.warn('refund failed', id, e.shortMessage || e.message); }
  }
  return { refunded };
}
