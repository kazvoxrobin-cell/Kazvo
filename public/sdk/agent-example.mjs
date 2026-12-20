// Kazvo example agent: finds a service in the live catalogue, pays for one call through escrow and prints the answer.
//
// Setup (Node 18 or newer):
//   npm install ethers
//   export AGENT_KEY=0x...   the private key of your agent's wallet (the "Agent wallet address" you set in the app)
//
// Run:
//   node agent-example.mjs                                  list the services and prices, spends nothing
//   node agent-example.mjs "Stock price" '{"symbol":"NVDA"}'  buy one call
//   node agent-example.mjs refund 12                         take back call #12 if the seller missed its deadline
//
// Before the first buy: in the app, create the agent with this wallet as its key, fund it with credits,
// and send the agent wallet a little ETH on Robinhood Chain to pay gas for opening calls.
// Never paste a private key into a website or a chat. Keep only a small balance on the agent.

import { Contract, Wallet, JsonRpcProvider, id, formatUnits } from 'ethers';

// Trusted settings. Take these from Kazvo's docs, never from a seller's 402 reply.
const RPC = 'https://rpc.mainnet.chain.robinhood.com';
const CHAIN_ID = 4663;
const MARKET = '0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23';
const SITE = 'https://www.kazvo.xyz';
const EXPLORER = 'https://robinhoodchain.blockscout.com';
const MAX_PRICE = BigInt(process.env.MAX_PRICE || 10000); // refuse anything above $0.01 a call (6 decimals)

const ABI = [
  'function accountCount() view returns (uint256)',
  'function getAccount(uint256) view returns (tuple(address owner,address agentKey,uint128 balance,uint128 perCall,uint128 dailyCap,uint128 spent,uint64 day,bool paused,bool allowlistOnly,string name))',
  'function getCall(uint256) view returns (tuple(uint256 accountId,uint256 serviceId,uint128 price,uint64 openedAt,uint64 deliverBy,uint8 status,bool rated,bytes32 inputHash,bytes32 resultHash))',
  'function openCall(uint256,uint256,uint128,bytes32) returns (uint256)',
  'function refund(uint256)',
  'event CallOpened(uint256 indexed callId,uint256 indexed accountId,uint256 indexed serviceId,uint256 price,bytes32 inputHash)'
];
const usd = v => '$' + formatUnits(v, 6);
const provider = new JsonRpcProvider(RPC, CHAIN_ID, { staticNetwork: true });

async function catalogue() {
  const r = await fetch(`${SITE}/api/services`);
  if (!r.ok) throw new Error('could not read the service catalogue');
  return (await r.json()).services.filter(s => s.active).sort((a, b) => a.id - b.id);
}

// The agent account whose key is this wallet. Looks at the most recent 500 accounts.
async function findAccount(market, me) {
  const n = Number(await market.accountCount());
  for (let i = n; i >= 1 && i > n - 500; i--) {
    const a = await market.getAccount(i);
    if (a.agentKey === me) return { id: i, ...a.toObject() };
  }
  return null;
}

async function buy(name, input) {
  if (!process.env.AGENT_KEY) throw new Error('set AGENT_KEY first (see the top of this file)');
  const wallet = new Wallet(process.env.AGENT_KEY, provider);
  const market = new Contract(MARKET, ABI, wallet);

  const svc = (await catalogue()).find(s => s.name.toLowerCase() === name.toLowerCase());
  if (!svc) throw new Error(`no live service called "${name}". Run without arguments to see the list.`);
  const price = BigInt(svc.price);
  if (price > MAX_PRICE) throw new Error(`${svc.name} costs ${usd(price)}, above your MAX_PRICE of ${usd(MAX_PRICE)}`);

  const acct = await findAccount(market, wallet.address);
  if (!acct) throw new Error(`no agent account uses ${wallet.address} as its key. Create one in the app first.`);
  if (acct.balance < price) throw new Error(`agent "${acct.name}" holds ${usd(acct.balance)}, the call costs ${usd(price)}. Fund it in the app.`);
  if ((await provider.getBalance(wallet.address)) === 0n) throw new Error(`the agent wallet ${wallet.address} has no ETH for gas`);

  const body = JSON.stringify(input);
  console.log(`Buying ${svc.name} (#${svc.id}) for ${usd(price)} from agent "${acct.name}" (#${acct.id})...`);
  const rc = await (await market.openCall(acct.id, svc.id, price, id(body))).wait();
  const callId = rc.logs.map(l => { try { return market.interface.parseLog(l); } catch { return null; } })
    .find(l => l?.name === 'CallOpened').args.callId;
  console.log(`Call #${callId} opened, payment held in escrow: ${EXPLORER}/tx/${rc.hash}`);

  const sig = await wallet.signMessage(`Kazvo call ${callId} on ${CHAIN_ID}:${MARKET.toLowerCase()}`);
  let r, text, problem;
  try {
    r = await fetch(svc.endpoint, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Call-Id': String(callId), 'X-Call-Signature': sig } });
    text = await r.text();
    if (!r.ok) problem = `the seller answered ${r.status}: ${text}`;
  } catch (e) { problem = `the seller did not answer: ${e.message}`; }
  if (problem) {
    const c = await market.getCall(callId);
    const wait = (Number(c.deliverBy) + 2) * 1000 - Date.now();
    if (Number(c.status) === 1 && wait <= 5 * 60_000) {
      console.error(`${problem}\nNothing was paid out. Waiting ${Math.max(0, Math.ceil(wait / 1000))}s for the deadline, then refunding...`);
      await new Promise(res => setTimeout(res, Math.max(0, wait)));
      await refund(callId);
      process.exit(1);
    }
    const at = new Date((Number(c.deliverBy) + 1) * 1000).toLocaleTimeString();
    throw new Error(`${problem}\nNothing was paid out. After ${at} run: node agent-example.mjs refund ${callId}`);
  }
  const tx = r.headers.get('x-delivery-tx');
  console.log(`Answered. Delivery recorded on-chain${tx ? `: ${EXPLORER}/tx/${tx}` : ''}\n`);
  console.log(JSON.stringify(JSON.parse(text), null, 2));
}

async function refund(callId) {
  if (!process.env.AGENT_KEY) throw new Error('set AGENT_KEY first');
  const market = new Contract(MARKET, ABI, new Wallet(process.env.AGENT_KEY, provider));
  const rc = await (await market.refund(callId)).wait();
  console.log(`Call #${callId} refunded to the agent: ${EXPLORER}/tx/${rc.hash}`);
}

async function list() {
  console.log('Live services on Kazvo\n');
  for (const s of await catalogue()) console.log(`  #${String(s.id).padEnd(3)} ${s.name.padEnd(16)} ${usd(BigInt(s.price)).padEnd(10)} ${s.delivered} delivered`);
  console.log('\nBuy one:  node agent-example.mjs "Stock price" \'{"symbol":"NVDA"}\'');
}

const [cmd, arg] = process.argv.slice(2);
try {
  if (!cmd) await list();
  else if (cmd === 'refund') await refund(arg);
  else await buy(cmd, arg ? JSON.parse(arg) : {});
} catch (e) {
  console.error('\n' + (e.shortMessage || e.message));
  process.exit(1);
}
