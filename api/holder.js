import { verifyMessage, isAddress, getAddress } from 'ethers';
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { FREE, catalogue, early } from '../lib/free.js';
import { used, take, giveBack, quotaStore, kvGet, kvSet, lpush } from '../lib/quota.js';
import { TOKEN, TIERS, tierFor, holdings, STAKE_BONUS } from '../lib/holders.js';
import { extraFor } from '../lib/boost.js';
// $KAZVO holder access: holders get free daily lookups from the Pons services, run directly by the
// demo seller (no escrow, no credits needed). The daily amount grows with the tier the wallet reaches,
// counting KAZVO in the wallet plus KAZVO staked in KazvoStake (staked counts double).
// Two ways in: sign today's one-line message (the web page), or an API key the wallet signed for once
// (bots, scripts and the MCP server). A new key replaces the old one.
// Settings (Vercel env): KAZVO_TOKEN = token address (unset = not live yet), HOLDER_TIERS = "min:daily:name,…".
const LAUNCH = '2026-12-20T15:00:00Z';
const today = () => new Date().toISOString().slice(0, 10);
export const holderMessage = (address, day = today()) => `Kazvo holder access\nWallet: ${address.toLowerCase()}\nDay: ${day}`;
export const keyMessage = (address, issued) => `Kazvo holder API key\nWallet: ${address.toLowerCase()}\nIssued: ${issued}\nA new key replaces any older one.`;

// ---- API keys: kzh_<wallet>_<issued, base36 seconds>_<mac>. Only the newest key per wallet works. ----
const SECRET = process.env.HOLDER_KEY_SECRET || createHash('sha256').update('kazvo-holder-key|' + (process.env.SELLER_KEY || process.env.KAZVO_TOKEN || 'dev')).digest('hex');
const mac = (addr, issued) => createHmac('sha256', SECRET).update(addr + '|' + issued).digest('base64url').slice(0, 24);
export const makeKey = (addr, issued) => `kzh_${addr.slice(2).toLowerCase()}_${issued.toString(36)}_${mac(addr.toLowerCase(), issued)}`;
export async function readKey(key) {
  const m = /^kzh_([0-9a-f]{40})_([0-9a-z]{1,10})_([A-Za-z0-9_-]{24})$/.exec(String(key || ''));
  if (!m) return null;
  const addr = '0x' + m[1], issued = parseInt(m[2], 36), want = Buffer.from(mac(addr, issued)), got = Buffer.from(m[3]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const newest = await kvGet('hkey:' + addr);
  if (newest != null && Number(newest) !== issued) return null; // replaced by a newer key
  return getAddress(addr);
}
const bearer = req => { const h = String(req.headers?.authorization || ''); return h.startsWith('Bearer ') ? h.slice(7).trim() : ''; };

async function standing(address) {
  const h = await holdings(address), tier = tierFor(h.total), key = address.toLowerCase() + ':' + today();
  const [u, ex] = await Promise.all([used(key).catch(() => 0), extraFor(address).catch(() => ({ extra: 0 }))]), daily = (tier ? tier.daily : 0) + ex.extra;
  const next = TIERS.find(t => t.min > h.total) || null;
  return { wallet: address, token: TOKEN, symbol: 'KAZVO', balance: h.held, staked: h.staked, stakeBonus: STAKE_BONUS, counted: h.total,
    holder: !!tier, tier: tier?.name || null, required: TIERS[0].min, dailyFree: daily, burnExtra: ex.extra, usedToday: u, leftToday: Math.max(0, daily - u),
    nextTier: next && { name: next.name, min: next.min, daily: next.daily, needMore: Math.ceil(next.min - h.total) }, quotaStore, key };
}

async function run(res, s, service, input, via) {
  const fn = FREE[String(service || '').replace(/^\/?api\/demo\//, '')]?.run;
  if (!fn) return res.status(400).json({ error: 'free services: ' + Object.keys(FREE).join(', ') });
  if (!s.holder && !s.burnExtra) return res.status(403).json({ error: `hold at least ${TIERS[0].min.toLocaleString('en-US')} KAZVO (wallet + staked), or burn for free calls at kazvo.xyz/boost, for free lookups`, counted: s.counted });
  const q = await take(s.key, s.dailyFree);
  if (!q.ok) return res.status(429).json({ error: 'no free lookups left today (UTC)', tier: s.tier, dailyFree: s.dailyFree });
  let result;
  try { result = await fn(input || {}); } catch (e) { await giveBack(s.key).catch(() => {}); return res.status(e.status || 502).json({ error: e.status ? e.message : 'service failed' }); }
  await lpush('hist:' + s.wallet.toLowerCase(), JSON.stringify({ service, via, at: Math.floor(Date.now() / 1000) })).catch(() => {});
  res.json({ free: true, service, via, earlyAccess: !!early(service), tier: s.tier, leftToday: Math.max(0, s.dailyFree - q.used), result, note: 'Free holder lookup. Runs directly, not through on-chain escrow.' });
}

export default async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const base = { tiers: TIERS, required: TIERS[0].min, dailyFree: TIERS[0].daily, stakeBonus: STAKE_BONUS, services: catalogue() };
  if (!TOKEN) return res.json({ live: false, opensAt: LAUNCH, ...base, note: 'Holder access switches on when $KAZVO is live on Pons.' });
  try {
    const k = bearer(req);
    if (req.method === 'GET') {
      if (k) {
        const w = await readKey(k);
        if (!w) return res.status(401).json({ error: 'unknown or replaced API key' });
        const s = await standing(w); delete s.key; return res.json({ live: true, via: 'key', ...s });
      }
      const a = String(req.query.address || '');
      if (!a) return res.json({ live: true, token: TOKEN, ...base, quotaStore });
      if (!isAddress(a)) return res.status(400).json({ error: 'not an address' });
      const w = getAddress(a), s = await standing(w); delete s.key;
      return res.json({ live: true, ...s, message: holderMessage(w), hasKey: (await kvGet('hkey:' + w.toLowerCase()).catch(() => null)) != null });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'use GET or POST' });
    const { address, signature, service, input, action, issued } = req.body || {};

    // API key: signed once, then sent as "Authorization: Bearer kzh_…".
    if (k) {
      const w = await readKey(k);
      if (!w) return res.status(401).json({ error: 'unknown or replaced API key' });
      return run(res, await standing(w), service, input, 'key');
    }
    if (!isAddress(address || '') || typeof signature !== 'string') return res.status(400).json({ error: 'send address and signature, or an API key' });
    const wallet = getAddress(address);
    const signer = msg => { try { return verifyMessage(msg, signature); } catch { return null; } };

    if (action === 'key') {
      const t = Number(issued), now = Math.floor(Date.now() / 1000);
      if (!Number.isInteger(t) || Math.abs(now - t) > 600) return res.status(400).json({ error: 'issued must be the current time in seconds (within 10 minutes)' });
      if (signer(keyMessage(wallet, t)) !== wallet) return res.status(401).json({ error: 'signature does not match this wallet', message: keyMessage(wallet, t) });
      const s = await standing(wallet);
      if (!s.holder) return res.status(403).json({ error: `hold at least ${TIERS[0].min.toLocaleString('en-US')} KAZVO (wallet + staked) for an API key`, counted: s.counted });
      await kvSet('hkey:' + wallet.toLowerCase(), t);
      return res.json({ key: makeKey(wallet, t), wallet, tier: s.tier, dailyFree: s.dailyFree, stored: quotaStore,
        note: 'Shown once. Keep it private. Signing a new key replaces this one. The tier follows your KAZVO, checked on every call.' });
    }

    if (signer(holderMessage(wallet)) !== wallet) return res.status(401).json({ error: 'signature does not match this wallet for today (UTC)', message: holderMessage(wallet) });
    return run(res, await standing(wallet), service, input, 'signature');
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
