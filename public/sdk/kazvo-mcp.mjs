#!/usr/bin/env node
// Kazvo MCP server: lets an AI agent (Claude Desktop, Claude Code, Cursor or any MCP client) browse the
// Kazvo market and buy API calls, paid per call through on-chain escrow on Robinhood Chain.
//
// Setup (Node 18 or newer):
//   npm install ethers
//   Save this file, then add it to your MCP client, for example in claude_desktop_config.json:
//   { "mcpServers": { "kazvo": { "command": "node", "args": ["/path/to/kazvo-mcp.mjs"],
//       "env": { "AGENT_KEY": "0x...", "MAX_PRICE": "10000" } } } }
//
// AGENT_KEY is the private key of your agent's wallet, the "Agent wallet address" you set in the Kazvo app.
// Without it the server still lists services, but cannot buy. MAX_PRICE caps any single call, in 6 decimals
// (10000 = $0.01). The contract also enforces the per-call and daily limits you set for the agent in the app.
// Keep only a small balance on the agent. Never paste a private key into a website or a chat.
//
// Auto-refund: while this server runs, any call whose seller failed is refunded as soon as its deadline
// passes, and every 10 minutes it also refunds overdue calls of this agent that were left open.
// Set AUTO_REFUND=0 to turn this off. Refunds cost the agent wallet a little gas.
//
// Seller Stake: list_services shows each seller's KAZVO stake and sorts by rank score (record x stake boost). Set MIN_STAKE
// (in whole KAZVO, for example "1000") and buy_call refuses sellers with less at stake, checked on-chain
// before anything is spent.
//
// Holder access: set KAZVO_HOLDER_KEY to the API key from kazvo.xyz/holders and the holder_status and
// holder_lookup tools use your free daily KAZVO holder calls (Pons, stock tokens, wallets, token burns, chain).
// No AGENT_KEY and no credits are needed for those. The key never leaves this machine except to kazvo.xyz.

import { Contract, Wallet, JsonRpcProvider, id, formatUnits, parseUnits } from 'ethers';
import { createInterface } from 'node:readline';

// Trusted settings. Take these from Kazvo's docs, never from a seller's 402 reply.
const RPC = 'https://rpc.mainnet.chain.robinhood.com', CHAIN_ID = 4663;
const MARKET = '0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23';
const SITE = 'https://www.kazvo.xyz', EXPLORER = 'https://robinhoodchain.blockscout.com';
const MAX_PRICE = BigInt(process.env.MAX_PRICE || 10000);
const AUTO_REFUND = process.env.AUTO_REFUND !== '0';
const STAKE = '0xEB8da2e09f22f090B9b215cc91189d959972Bfd9'; // KazvoStake, holds KAZVO (18 decimals)
const MIN_STAKE = parseUnits(String(process.env.MIN_STAKE || '0'), 18);
const kazvo = v => Number(formatUnits(v, 18)).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' KAZVO';
// Kazvo's stake-weighted order: on-time record times the seller's stake boost (see /api/services → ranking).
const stakeRank = (a, b) => ((b.rankScore ?? 0) - (a.rankScore ?? 0)) || a.id - b.id;
const ABI = [
  'function accountCount() view returns (uint256)',
  'function callCount() view returns (uint256)',
  'function getAccount(uint256) view returns (tuple(address owner,address agentKey,uint128 balance,uint128 perCall,uint128 dailyCap,uint128 spent,uint64 day,bool paused,bool allowlistOnly,string name))',
  'function getCall(uint256) view returns (tuple(uint256 accountId,uint256 serviceId,uint128 price,uint64 openedAt,uint64 deliverBy,uint8 status,bool rated,bytes32 inputHash,bytes32 resultHash))',
  'function openCall(uint256,uint256,uint128,bytes32) returns (uint256)',
  'function refund(uint256)',
  'event CallOpened(uint256 indexed callId,uint256 indexed accountId,uint256 indexed serviceId,uint256 price,bytes32 inputHash)'
];
const STATUS = ['None', 'Open', 'Delivered', 'Refunded'];
const usd = v => '$' + formatUnits(v, 6);
const provider = new JsonRpcProvider(RPC, CHAIN_ID, { staticNetwork: true });
const log = (...a) => console.error('[kazvo]', ...a); // stdout is reserved for the protocol

function agent() {
  if (!process.env.AGENT_KEY) throw new Error('AGENT_KEY is not set, so this server can only list services. Add the agent wallet key to the MCP config.');
  const wallet = new Wallet(process.env.AGENT_KEY, provider);
  return { wallet, market: new Contract(MARKET, ABI, wallet) };
}
async function catalogue() {
  const [r, c] = await Promise.all([fetch(`${SITE}/api/services`), fetch(`${SITE}/config.json`).catch(() => null)]);
  if (!r.ok) throw new Error('could not read the Kazvo service catalogue');
  const cfg = c && c.ok ? await c.json() : {};
  return (await r.json()).services.filter(s => s.active).sort(stakeRank).map(s => {
    let meta = {}; try { meta = cfg.services?.[new URL(s.endpoint).pathname] || {}; } catch {}
    return { ...s, about: meta.about || '', input: meta.input ? { [meta.input.key]: meta.input.placeholder } : {} };
  });
}
async function findAccount(market, me) {
  const n = Number(await market.accountCount());
  for (let i = n; i >= 1 && i > n - 500; i--) { const a = await market.getAccount(i); if (a.agentKey === me) return { id: i, ...a.toObject() }; }
  return null;
}

// ---- auto-refund ----
const pending = new Map(); // callId -> timer
// A quiet chain may not have mined a block for a while, so the latest block can lag behind real time.
// The next block (the one holding our refund) is stamped with the current time, so use whichever is later.
const nowSec = async () => Math.max(Math.floor(Date.now() / 1000), (await provider.getBlock('latest')).timestamp);
async function tryRefund(market, callId) {
  const c = await market.getCall(callId);
  if (STATUS[Number(c.status)] !== 'Open') return STATUS[Number(c.status)];
  if ((await nowSec()) <= Number(c.deliverBy)) return 'NotDue';
  try { const rc = await (await market.refund(callId)).wait(); log(`refunded call ${callId}: ${EXPLORER}/tx/${rc.hash}`); return 'Refunded'; }
  catch (e) { const s = STATUS[Number((await market.getCall(callId)).status)]; if (s !== 'Open') return s; throw e; }
}
async function scheduleRefund(market, callId, deliverBy) {
  if (!AUTO_REFUND || pending.has(String(callId))) return false;
  const chainNow = await nowSec();
  const run = async (tries = 0) => {
    try {
      const out = await tryRefund(market, callId);
      if (out === 'NotDue' && tries < 20) return void pending.set(String(callId), setTimeout(() => run(tries + 1), 15_000));
    } catch (e) { log(`refund of call ${callId} failed: ${e.shortMessage || e.message}`); if (tries < 5) return void pending.set(String(callId), setTimeout(() => run(tries + 1), 60_000)); }
    pending.delete(String(callId));
  };
  pending.set(String(callId), setTimeout(run, Math.max(0, (Number(deliverBy) + 2 - chainNow) * 1000)));
  return true;
}
// Refund overdue open calls of this agent's account among the most recent calls on the market,
// and watch the ones still inside their window.
async function sweep() {
  if (!AUTO_REFUND || !process.env.AGENT_KEY) return;
  try {
    const { wallet, market } = agent();
    const acct = await findAccount(market, wallet.address);
    if (!acct) return;
    const n = Number(await market.callCount()), now = await nowSec();
    for (let i = n; i >= 1 && i > n - 200; i--) {
      if (pending.has(String(i))) continue;
      const c = await market.getCall(i);
      if (Number(c.accountId) !== acct.id || Number(c.status) !== 1) continue;
      if (Number(c.deliverBy) < now) await tryRefund(market, i).catch(e => log(`refund of call ${i} failed: ${e.shortMessage || e.message}`));
      else await scheduleRefund(market, i, c.deliverBy); // still in its window: refund it if the seller never delivers
    }
  } catch (e) { log(`refund sweep skipped: ${e.shortMessage || e.message}`); }
}

async function holder(method, body) {
  const key = process.env.KAZVO_HOLDER_KEY;
  if (!key) throw new Error('KAZVO_HOLDER_KEY is not set. Create a key at https://www.kazvo.xyz/holders#api and add it to the MCP env.');
  const r = await fetch(`${SITE}/api/holder`, { method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

const tools = {
  holder_status: {
    description: 'Show the KAZVO holder tier behind KAZVO_HOLDER_KEY: KAZVO held and staked, tier, free calls left today. Spends nothing.',
    inputSchema: { type: 'object', properties: {} },
    async run() { const j = await holder('GET'); return { wallet: j.wallet, tier: j.tier, kazvoHeld: j.balance, kazvoStaked: j.staked, dailyFree: j.dailyFree, leftToday: j.leftToday, nextTier: j.nextTier }; }
  },
  holder_lookup: {
    description: 'Use one free KAZVO holder call (needs KAZVO_HOLDER_KEY). Services and input: "pons-token" { token: "0x..." } price, market cap, curve and holders of a Pons token; "pons-launches" { type: "all"|"curve"|"instant", limit } newest Pons launches; "token-burns" { token } how much of a token is burned; "stock-price" { symbol: "NVDA" }; "stock-basket" { symbols: "NVDA,AAPL" }; "stock-list" {}; "wallet-check" { address }; "token-lookup" { token }; "chain-pulse" {}; "token-safety" { token }, "contract-check" { address }, "token-holders" { token }, "tx-explain" { tx }, "wallet-activity" { address }; "agent-report" { account: 1 } one agent account\'s balance, caps, spend by service and latest calls. No credits, no gas.',
    inputSchema: { type: 'object', required: ['service'], properties: { service: { type: 'string', enum: ['pons-token', 'pons-launches', 'token-burns', 'stock-price', 'stock-basket', 'stock-list', 'wallet-check', 'token-lookup', 'chain-pulse', 'agent-report', 'token-safety', 'contract-check', 'token-holders', 'tx-explain', 'wallet-activity'] }, input: { type: 'object' } } },
    async run({ service, input }) { const j = await holder('POST', { service, input: input || {} }); return { tier: j.tier, leftToday: j.leftToday, result: j.result }; }
  },
  list_services: {
    description: 'List every live service on the Kazvo market with its price per call, what it returns, the input it expects, its delivery record and how much KAZVO its seller has staked. Sorted by rank score: on-time record times the stake boost of its seller. Spends nothing.',
    inputSchema: { type: 'object', properties: { staked_only: { type: 'boolean', description: 'Only list services whose seller has KAZVO staked' } } },
    async run({ staked_only } = {}) {
      return (await catalogue()).filter(s => !staked_only || s.staked).map(s => ({ id: s.id, name: s.name, priceUsd: Number(formatUnits(BigInt(s.price), 6)), about: s.about, exampleInput: s.input,
        delivered: Number(s.delivered), refunded: Number(s.refunded), rankScore: s.rankScore, stakeBoost: s.stakeBoost, sellerStake: s.sellerStake == null ? 'unknown' : kazvo(BigInt(s.sellerStake)), staked: !!s.staked, endpoint: s.endpoint }));
    }
  },
  account_status: {
    description: "Show the agent account linked to this server's key: credit balance, limits, today's spend, and the ETH left for gas.",
    inputSchema: { type: 'object', properties: {} },
    async run() {
      const { wallet, market } = agent();
      const a = await findAccount(market, wallet.address);
      if (!a) return { agentWallet: wallet.address, account: null, next: `Create an agent in ${SITE}/app with ${wallet.address} as its key, then fund it with credits.` };
      const today = Math.floor(Date.now() / 864e5);
      return { agentWallet: wallet.address, account: a.id, name: a.name, balanceUsd: usd(a.balance), perCallLimitUsd: usd(a.perCall), dailyCapUsd: usd(a.dailyCap),
        spentTodayUsd: usd(Number(a.day) === today ? a.spent : 0n), paused: a.paused, gasEth: formatUnits(await provider.getBalance(wallet.address), 18), maxPriceUsd: usd(MAX_PRICE),
        minSellerStake: MIN_STAKE > 0n ? kazvo(MIN_STAKE) : 'off', autoRefund: AUTO_REFUND };
    }
  },
  buy_call: {
    description: 'Buy one call from a Kazvo service and return its answer. The price is held in on-chain escrow and only paid to the seller once the answer is delivered; a seller that misses its deadline can be refunded with refund_call.',
    inputSchema: { type: 'object', required: ['service'], properties: {
      service: { type: 'string', description: 'Service name (for example "Pons token") or its numeric id from list_services' },
      input: { type: 'object', description: 'The JSON input the service expects, for example {"token":"0x..."}. Use {} for services without input.' } } },
    async run({ service, input = {} }) {
      const { wallet, market } = agent();
      const list = await catalogue();
      const svc = list.find(s => String(s.id) === String(service) || s.name.toLowerCase() === String(service).toLowerCase());
      if (!svc) throw new Error(`no live service "${service}". Live: ${list.map(s => s.name).join(', ')}`);
      const price = BigInt(svc.price);
      if (price > MAX_PRICE) throw new Error(`${svc.name} costs ${usd(price)}, above MAX_PRICE ${usd(MAX_PRICE)}`);
      if (MIN_STAKE > 0n) { // read from the chain itself, not from the website
        const has = await new Contract(STAKE, ['function stakeOf(address) view returns (uint256)'], provider).stakeOf(svc.seller);
        if (has < MIN_STAKE) throw new Error(`${svc.name}'s seller has ${kazvo(has)} staked, below MIN_STAKE ${kazvo(MIN_STAKE)}. Nothing was spent.`);
      }
      const acct = await findAccount(market, wallet.address);
      if (!acct) throw new Error(`no agent account uses ${wallet.address} as its key. Create one in ${SITE}/app first.`);
      if (acct.balance < price) throw new Error(`agent balance ${usd(acct.balance)} is below the price ${usd(price)}. Fund it in the app.`);
      const body = JSON.stringify(input);
      log(`buying ${svc.name} for ${usd(price)}`);
      const rc = await (await market.openCall(acct.id, svc.id, price, id(body))).wait();
      const callId = rc.logs.map(l => { try { return market.interface.parseLog(l); } catch { return null; } }).find(l => l?.name === 'CallOpened').args.callId;
      const sig = await wallet.signMessage(`Kazvo call ${callId} on ${CHAIN_ID}:${MARKET.toLowerCase()}`);
      let r, text, problem;
      try {
        r = await fetch(svc.endpoint, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Call-Id': String(callId), 'X-Call-Signature': sig } });
        text = await r.text();
        if (!r.ok) problem = `${r.status} ${text}`;
      } catch (e) { problem = `no reply: ${e.message}`; }
      if (problem) {
        const c = await market.getCall(callId);
        const auto = await scheduleRefund(market, callId, c.deliverBy);
        return { callId: Number(callId), paid: false, sellerReply: problem, refundableAfter: new Date((Number(c.deliverBy) + 1) * 1000).toISOString(),
          next: auto ? 'Nothing was paid out. This server will refund it automatically once the deadline passes, as long as it keeps running.'
            : `Nothing was paid out. After the time above, call refund_call with call_id ${callId}.`, openTx: `${EXPLORER}/tx/${rc.hash}` };
      }
      let result; try { result = JSON.parse(text); } catch { result = text; }
      const tx = r.headers.get('x-delivery-tx');
      return { service: svc.name, priceUsd: usd(price), callId: Number(callId), result, openTx: `${EXPLORER}/tx/${rc.hash}`, deliveryTx: tx ? `${EXPLORER}/tx/${tx}` : null };
    }
  },
  refund_call: {
    description: 'Take back the payment for a call whose seller missed its deadline. The money always returns to the agent account.',
    inputSchema: { type: 'object', required: ['call_id'], properties: { call_id: { type: 'number' } } },
    async run({ call_id }) {
      const { market } = agent();
      const c = await market.getCall(call_id);
      if (STATUS[Number(c.status)] !== 'Open') return { callId: call_id, status: STATUS[Number(c.status)], note: 'only open calls can be refunded' };
      if ((await nowSec()) <= Number(c.deliverBy)) return { callId: call_id, status: 'Open', refundableAfter: new Date(Number(c.deliverBy) * 1000).toISOString() };
      const rc = await (await market.refund(call_id)).wait();
      return { callId: call_id, status: 'Refunded', tx: `${EXPLORER}/tx/${rc.hash}` };
    }
  }
};

// Minimal MCP over stdio (JSON-RPC 2.0, one message per line).
const send = m => process.stdout.write(JSON.stringify(m) + '\n');
async function handle(msg) {
  const { id: rid, method, params } = msg;
  if (rid === undefined) return; // notifications need no reply
  try {
    if (method === 'initialize') return send({ jsonrpc: '2.0', id: rid, result: { protocolVersion: params?.protocolVersion || '2024-11-05',
      capabilities: { tools: {} }, serverInfo: { name: 'kazvo', version: '1.1.0' },
      instructions: 'Kazvo is a market where agents buy API calls with escrow on Robinhood Chain. Call list_services first, then buy_call with the input a service expects. KAZVO holders with KAZVO_HOLDER_KEY set can use holder_lookup for free Pons data.' } });
    if (method === 'ping') return send({ jsonrpc: '2.0', id: rid, result: {} });
    if (method === 'tools/list') return send({ jsonrpc: '2.0', id: rid, result: { tools: Object.entries(tools).map(([name, t]) => ({ name, description: t.description, inputSchema: t.inputSchema })) } });
    if (method === 'tools/call') {
      const t = tools[params?.name];
      if (!t) return send({ jsonrpc: '2.0', id: rid, error: { code: -32602, message: `unknown tool ${params?.name}` } });
      try { const out = await t.run(params.arguments || {}); return send({ jsonrpc: '2.0', id: rid, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] } }); }
      catch (e) { return send({ jsonrpc: '2.0', id: rid, result: { isError: true, content: [{ type: 'text', text: e.shortMessage || e.message }] } }); }
    }
    send({ jsonrpc: '2.0', id: rid, error: { code: -32601, message: `method not found: ${method}` } });
  } catch (e) { send({ jsonrpc: '2.0', id: rid, error: { code: -32603, message: e.message } }); }
}
createInterface({ input: process.stdin }).on('line', line => { if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch { return; } handle(m); });
log('ready');
if (AUTO_REFUND && process.env.AGENT_KEY) { setTimeout(sweep, 5_000); setInterval(sweep, 10 * 60_000).unref(); }
