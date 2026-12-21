import { Contract, verifyMessage, isAddress, getAddress, formatUnits, parseUnits } from 'ethers';
import { provider } from '../lib/market.js';
import { lookup } from './demo/pons-token.js';
import { latest } from './demo/pons-launches.js';
import { used, take, giveBack, quotaStore } from '../lib/quota.js';
// $KAZVO holder access: holders get free daily lookups from the Pons services, run directly by the
// demo seller (no escrow, no credits needed). The wallet proves it is theirs by signing a one-line message.
// Settings (Vercel env): KAZVO_TOKEN = token address (unset = not live yet), HOLDER_MIN = tokens needed, HOLDER_DAILY = free calls a day.
const TOKEN = process.env.KAZVO_TOKEN || '';
const MIN = process.env.HOLDER_MIN || '1000000';
const DAILY = Number(process.env.HOLDER_DAILY || 20);
const LAUNCH = '2026-12-20T15:00:00Z';
const ERC20 = ['function balanceOf(address) view returns (uint256)', 'function decimals() view returns (uint8)', 'function symbol() view returns (string)'];
const FREE = {
  'pons-token': ({ token } = {}) => lookup(token),
  'pons-launches': (input = {}) => latest(input)
};
// Counts per wallet and UTC day live in lib/quota.js: Redis when configured, memory otherwise.
const today = () => new Date().toISOString().slice(0, 10);
export const holderMessage = (address, day = today()) => `Kazvo holder access\nWallet: ${address.toLowerCase()}\nDay: ${day}`;

async function standing(address) {
  const t = new Contract(TOKEN, ERC20, provider());
  const [bal, dec, sym] = await Promise.all([t.balanceOf(address), t.decimals(), t.symbol()]);
  const need = parseUnits(MIN, dec), key = address.toLowerCase() + ':' + today(), u = await used(key).catch(() => 0);
  return { wallet: address, token: TOKEN, symbol: sym, balance: Number(formatUnits(bal, dec)), required: Number(MIN), holder: bal >= need,
    dailyFree: DAILY, usedToday: u, leftToday: bal >= need ? Math.max(0, DAILY - u) : 0, quotaStore, key };
}

export default async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!TOKEN) return res.json({ live: false, opensAt: LAUNCH, dailyFree: DAILY, required: Number(MIN), services: Object.keys(FREE),
    note: 'Holder access switches on when $KAZVO is live on Pons.' });
  try {
    if (req.method === 'GET') {
      const a = String(req.query.address || '');
      if (!a) return res.json({ live: true, token: TOKEN, dailyFree: DAILY, required: Number(MIN), services: Object.keys(FREE) });
      if (!isAddress(a)) return res.status(400).json({ error: 'not an address' });
      const s = await standing(getAddress(a)); delete s.key; return res.json({ live: true, ...s, message: holderMessage(getAddress(a)) });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'use GET or POST' });
    const { address, signature, service, input } = req.body || {};
    if (!isAddress(address || '') || typeof signature !== 'string') return res.status(400).json({ error: 'send address and signature' });
    const run = FREE[String(service || '').replace(/^\/?api\/demo\//, '')];
    if (!run) return res.status(400).json({ error: 'free services: ' + Object.keys(FREE).join(', ') });
    const wallet = getAddress(address);
    let signer; try { signer = verifyMessage(holderMessage(wallet), signature); } catch { signer = null; }
    if (signer !== wallet) return res.status(401).json({ error: 'signature does not match this wallet for today (UTC)', message: holderMessage(wallet) });
    const s = await standing(wallet);
    if (!s.holder) return res.status(403).json({ error: `hold at least ${MIN} ${s.symbol} for free lookups`, balance: s.balance });
    const q = await take(s.key, DAILY);
    if (!q.ok) return res.status(429).json({ error: 'no free lookups left today (UTC)', dailyFree: DAILY });
    let result;
    try { result = await run(input || {}); } catch (e) { await giveBack(s.key).catch(() => {}); return res.status(e.status || 502).json({ error: e.status ? e.message : 'service failed' }); }
    res.json({ free: true, service, leftToday: Math.max(0, DAILY - q.used), result, note: 'Free holder lookup. Runs directly, not through on-chain escrow.' });
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
