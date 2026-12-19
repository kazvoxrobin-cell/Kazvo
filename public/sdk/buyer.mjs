import { Contract, Wallet, JsonRpcProvider, id } from 'ethers';
const ABI = ['function openCall(uint256,uint256,uint128,bytes32) returns (uint256)',
  'event CallOpened(uint256 indexed callId,uint256 indexed accountId,uint256 indexed serviceId,uint256 price,bytes32 inputHash)'];
/** Buy one call. `trusted.market` must come from your own config, never from the seller's 402 reply. */
export async function buy({ url, input = {}, accountId, serviceId, maxPrice, agentKey, trusted }) {
  const body = JSON.stringify(input);
  const wallet = new Wallet(agentKey, new JsonRpcProvider(trusted.rpc, trusted.chainId, { staticNetwork: true }));
  const market = new Contract(trusted.market, ABI, wallet);
  const rc = await (await market.openCall(accountId, serviceId, maxPrice, id(body))).wait();
  const callId = rc.logs.map(l => { try { return market.interface.parseLog(l); } catch { return null; } })
    .find(l => l?.name === 'CallOpened').args.callId;
  const sig = await wallet.signMessage(`Kazvo call ${callId} on ${trusted.chainId}:${trusted.market.toLowerCase()}`);
  const r = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Call-Id': String(callId), 'X-Call-Signature': sig } });
  const text = await r.text();
  if (!r.ok) throw new Error(`Seller answered ${r.status}: ${text}. Call ${callId} refunds after its deadline.`);
  return { callId, resultHash: id(text), result: JSON.parse(text) };
}
