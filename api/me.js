import { Contract, isAddress, getAddress, verifyMessage, formatUnits } from 'ethers';
import { provider } from '../lib/market.js';
import { TOKEN, TIERS, tierFor, holdings, STAKE, STAKE_BONUS } from '../lib/holders.js';
import { extraFor } from '../lib/boost.js';
import { holdSince, daysHeld, badgeFor } from '../lib/holddays.js';
import { used, kvGet, hgetall, lrange, quotaStore } from '../lib/quota.js';
import { POLLS } from '../lib/polls.js';
import { holderMessage } from './holder.js';
// One wallet's KAZVO dashboard. Public: holdings, tier, stake and unstake status, quota used today, votes.
// With today's holder signature (?signature=): also the API key status and the recent free lookups.
const STK = ['function stakes(address) view returns (uint128 staked, uint128 leaving, uint64 unlockAt)'];
const today = () => new Date().toISOString().slice(0, 10);

export default async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!TOKEN) return res.status(503).json({ error: 'KAZVO is not live yet' });
  const a = String(req.query.address || '');
  if (!isAddress(a)) return res.status(400).json({ error: 'send ?address=0x…' });
  const w = getAddress(a), lw = w.toLowerCase();
  try {
    const rpc = provider();
    const [h, st, u, votes, ex, since] = await Promise.all([
      holdings(w, rpc),
      new Contract(STAKE, STK, rpc).stakes(w).catch(() => null),
      used(lw + ':' + today()).catch(() => 0),
      Promise.all(POLLS.map(async p => ({ poll: p.id, question: p.question, closes: p.closes, choice: (await hgetall('vote:' + p.id).catch(() => ({})))[lw] || null }))),
      extraFor(lw).catch(() => ({ extra: 0, grants: [] })), holdSince().catch(() => null)
    ]);
    const t = tierFor(h.total), next = TIERS.find(x => x.min > h.total) || null, daily = (t?.daily || 0) + ex.extra, held = since && h.total > 0 ? daysHeld(since, lw) : null;
    const out = { wallet: w, held: h.held, staked: h.staked, stakeBonus: STAKE_BONUS, counted: h.total, tier: t?.name || null, dailyFree: daily,
      usedToday: u, leftToday: Math.max(0, daily - u), nextTier: next && { name: next.name, min: next.min, daily: next.daily, needMore: Math.ceil(next.min - h.total) },
      stake: st && { staked: Number(formatUnits(st.staked, 18)), leaving: Number(formatUnits(st.leaving, 18)), unlockAt: Number(st.unlockAt) || null },
      burnExtra: { perDay: ex.extra, grants: ex.grants.map(g => ({ extra: g.extra, until: g.until, burned: g.burned })) }, daysHeld: held, holdBadge: badgeFor(held),
      votes, store: quotaStore, private: false };
    const sig = String(req.query.signature || '');
    if (sig) {
      let signer; try { signer = verifyMessage(holderMessage(w), sig); } catch { signer = null; }
      if (signer === w) {
        const issued = await kvGet('hkey:' + lw).catch(() => null);
        const hist = (await lrange('hist:' + lw, 30).catch(() => [])).map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
        Object.assign(out, { private: true, apiKey: issued ? { active: true, issuedAt: new Date(Number(issued) * 1000).toISOString() } : { active: false }, history: hist });
      } else out.signatureError = 'signature is not today\'s holder message for this wallet';
    }
    res.json(out);
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
