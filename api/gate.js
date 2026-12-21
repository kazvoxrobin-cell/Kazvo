import { isAddress, getAddress } from 'ethers';
import { TOKEN, TIERS, tierFor, holdings, STAKE_BONUS } from '../lib/holders.js';
import { decodeProof, checkProof } from '../lib/proof.js';
// Token gate for groups, bots and other apps.
//   POST { proof: "kzp_…", for?: "your app name", maxAge?: seconds (60..86400, default 900), minTier?: "Holder" }
//     → verified: true when the wallet signed the proof; tier and holdings read live from the chain.
//   GET ?address=0x… → the same holdings without any proof (anyone can type any address, so do not gate on it).
const TIER_ORDER = TIERS.map(t => t.name.toLowerCase());
const view = (w, h) => {
  const t = tierFor(h.total);
  return { wallet: w, held: h.held, staked: h.staked, stakeBonus: STAKE_BONUS, counted: h.total, holder: !!t, tier: t?.name || null, dailyFree: t?.daily || 0 };
};

export default async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!TOKEN) return res.status(503).json({ error: 'KAZVO is not live yet' });
  try {
    if (req.method === 'GET') {
      const a = String(req.query.address || '');
      if (!isAddress(a)) return res.json({ tiers: TIERS, stakeBonus: STAKE_BONUS, usage: 'POST { proof } to verify a holder. GET ?address= reads holdings without proof of ownership.' });
      const w = getAddress(a);
      return res.json({ verified: false, note: 'No proof of ownership. Ask the user for a holder proof from kazvo.xyz/me before granting access.', ...view(w, await holdings(w)) });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'use GET or POST' });
    const b = req.body || {};
    const p = decodeProof(b.proof);
    const maxAge = Math.min(86400, Math.max(60, Number(b.maxAge) || 900));
    const c = checkProof(p, maxAge);
    if (!c.ok) return res.status(400).json({ verified: false, error: c.error });
    if (b.for && String(b.for).trim().toLowerCase() !== p.app.trim().toLowerCase()) return res.status(400).json({ verified: false, error: `this proof is for "${p.app}", not "${b.for}"` });
    const v = view(p.address, await holdings(p.address));
    const out = { verified: true, for: p.app, issuedAt: new Date(p.issued * 1000).toISOString(), ...v };
    if (b.minTier) {
      const need = TIER_ORDER.indexOf(String(b.minTier).toLowerCase());
      if (need < 0) return res.status(400).json({ error: 'minTier must be one of: ' + TIERS.map(t => t.name).join(', ') });
      out.minTier = TIERS[need].name; out.passes = !!v.tier && TIER_ORDER.indexOf(v.tier.toLowerCase()) >= need;
    }
    res.json(out);
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
