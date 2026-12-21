import { verifyMessage, isAddress, getAddress } from 'ethers';
import { hset, hgetall, kvGet, kvSet, quotaStore } from '../lib/quota.js';
import { TOKEN, holdings } from '../lib/holders.js';
import { provider } from '../lib/market.js';
import { POLLS, NO_VOTE, voteMessage } from '../lib/polls.js';
// Holder voting. GET /api/vote lists the polls with live results; POST { poll, choice, address, signature } votes.
// A wallet can change its vote until the poll closes. Weight is the wallet's KAZVO (wallet + staked), read
// live on every count, so moving tokens to another wallet moves the weight with them. At close the count is frozen.
const MAX_VOTERS = 500;
const state = p => { const n = Date.now(); return n < Date.parse(p.opens) ? 'upcoming' : n >= Date.parse(p.closes) ? 'closed' : 'open'; };

async function count(p) {
  const votes = await hgetall('vote:' + p.id), rpc = provider();
  const entries = Object.entries(votes).slice(0, MAX_VOTERS);
  const tally = Object.fromEntries(p.choices.map(c => [c.id, { weight: 0, voters: 0 }]));
  const rows = await Promise.all(entries.map(async ([w, choice]) => { try { return { w, choice, kz: (await holdings(getAddress(w), rpc)).total }; } catch { return null; } }));
  let counted = 0, below = 0;
  for (const r of rows) {
    if (!r || !tally[r.choice]) continue;
    if (r.kz < p.minToVote) { below++; continue; }
    tally[r.choice].weight += r.kz; tally[r.choice].voters++; counted++;
  }
  const total = Object.values(tally).reduce((a, t) => a + t.weight, 0);
  return { results: p.choices.map(c => ({ ...c, weight: Math.round(tally[c.id].weight), voters: tally[c.id].voters, share: total ? Math.round(1000 * tally[c.id].weight / total) / 10 : 0 })),
    voters: counted, belowMinimum: below, totalWeight: Math.round(total), countedAt: new Date().toISOString() };
}

async function view(p, me) {
  const st = state(p);
  let res;
  if (st === 'closed') {
    const frozen = await kvGet('votefinal:' + p.id).catch(() => null);
    if (frozen) res = JSON.parse(frozen);
    else { res = await count(p); res.final = true; await kvSet('votefinal:' + p.id, JSON.stringify(res)).catch(() => {}); }
  } else res = await count(p);
  const mine = me ? (await hgetall('vote:' + p.id))[me.toLowerCase()] || null : null;
  return { ...p, state: st, ...res, ...(me ? { yourChoice: mine } : {}) };
}

export default async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!TOKEN) return res.json({ live: false, polls: POLLS.map(p => ({ id: p.id, question: p.question })) });
  try {
    if (req.method === 'GET') {
      const a = String(req.query.address || '');
      const me = isAddress(a) ? getAddress(a) : null;
      const polls = await Promise.all(POLLS.map(p => view(p, me)));
      return res.json({ live: true, store: quotaStore, noVote: NO_VOTE, polls });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'use GET or POST' });
    const { poll, choice, address, signature } = req.body || {};
    const p = POLLS.find(x => x.id === poll);
    if (!p) return res.status(404).json({ error: 'no such poll' });
    if (state(p) !== 'open') return res.status(409).json({ error: `poll is ${state(p)}` });
    if (!p.choices.some(c => c.id === choice)) return res.status(400).json({ error: 'choices: ' + p.choices.map(c => c.id).join(', ') });
    if (!isAddress(address || '') || typeof signature !== 'string') return res.status(400).json({ error: 'send address and signature' });
    const w = getAddress(address);
    let signer; try { signer = verifyMessage(voteMessage(p.id, choice, w), signature); } catch { signer = null; }
    if (signer !== w) return res.status(401).json({ error: 'signature does not match this wallet and choice', message: voteMessage(p.id, choice, w) });
    if (NO_VOTE.includes(w.toLowerCase())) return res.status(403).json({ error: 'team wallets do not vote' });
    const h = await holdings(w);
    if (h.total < p.minToVote) return res.status(403).json({ error: `hold at least ${p.minToVote.toLocaleString('en-US')} KAZVO (wallet + staked) to vote`, counted: h.total });
    if (quotaStore === 'memory') return res.status(503).json({ error: 'vote storage is not connected yet' });
    await hset('vote:' + p.id, w.toLowerCase(), choice);
    res.json({ ok: true, poll: p.id, choice, weight: h.total, note: 'You can change your vote until the poll closes. Weight follows your KAZVO (wallet + 2 x staked) at each count.' });
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
