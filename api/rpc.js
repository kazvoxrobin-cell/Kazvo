import { RPC } from '../lib/market.js';
// Read-only JSON-RPC relay to Robinhood Chain for the browser app. Phones and some browsers cannot call the
// chain's RPC directly (cross-origin rules, flaky mobile networks), so the app reads through this instead.
// Only read methods pass; sending transactions always goes through the user's own wallet.
const READ = new Set(['eth_chainId', 'net_version', 'eth_blockNumber', 'eth_call', 'eth_getBalance', 'eth_getCode', 'eth_getBlockByNumber',
  'eth_getTransactionReceipt', 'eth_getTransactionByHash', 'eth_getTransactionCount', 'eth_estimateGas', 'eth_gasPrice', 'eth_maxPriorityFeePerGas', 'eth_feeHistory', 'eth_getLogs']);
const MAX_BATCH = 120;

export default async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST JSON-RPC only' });
  const body = req.body;
  const list = Array.isArray(body) ? body : [body];
  if (!list.length || list.length > MAX_BATCH) return res.status(400).json({ error: `1 to ${MAX_BATCH} requests per batch` });
  const bad = list.find(r => !r || typeof r.method !== 'string' || !READ.has(r.method));
  if (bad) return res.status(400).json({ jsonrpc: '2.0', id: bad?.id ?? null, error: { code: -32601, message: 'method not allowed here: ' + bad?.method } });
  try {
    const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    res.status(r.status).setHeader('content-type', 'application/json');
    res.send(await r.text());
  } catch (e) { console.error(e); res.status(502).json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'upstream RPC failed' } }); }
};
