import { verifyMessage, getAddress } from 'ethers';
import { market } from '../lib/market.js';
import { hset, hgetall } from '../lib/quota.js';
// Reviews for an API, by buyers only. POST { call, text, signature }: the call must be finished (delivered or
// refunded) and the signature must come from the wallet that owns the agent that paid for it, or from that
// agent's key. One review per call; signing again replaces it. GET ?service=7 lists the newest reviews.
export const reviewMessage = (callId, serviceId, text) => `Kazvo review\nCall: ${callId}\nService: ${serviceId}\nText: ${text}`;
const STATUS = ['None', 'Open', 'Delivered', 'Refunded'];
const clean = t => String(t || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
export default async (req, res) => {
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const callId = String(b.call || ''), text = clean(b.text);
      if (!/^[1-9]\d{0,12}$/.test(callId)) return res.status(400).json({ error: 'bad_call' });
      if (text.length < 3 || text.length > 280) return res.status(400).json({ error: 'text_3_to_280_chars' });
      const m = market(), c = await m.getCall(callId), st = STATUS[Number(c.status)];
      if (st !== 'Delivered' && st !== 'Refunded') return res.status(409).json({ error: 'call_not_finished' });
      const serviceId = Number(c.serviceId), a = await m.getAccount(c.accountId);
      let who; try { who = verifyMessage(reviewMessage(callId, serviceId, text), String(b.signature || '')); } catch { return res.status(401).json({ error: 'bad_signature' }); }
      if (who !== a.owner && who !== a.agentKey) return res.status(401).json({ error: 'not_the_buyer' });
      const rec = { call: Number(callId), text, by: getAddress(a.owner), agent: a.name, outcome: st, at: Math.floor(Date.now() / 1000) };
      await hset('reviews:' + serviceId, callId, JSON.stringify(rec));
      return res.json({ ok: true, serviceId, review: rec });
    }
    const id = Number((req.query || {}).service);
    if (!(id >= 1)) return res.status(400).json({ error: 'pass service=<id>' });
    const all = Object.values(await hgetall('reviews:' + id).catch(() => ({}))).map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean).sort((a, b) => b.at - a.at);
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=60');
    res.json({ serviceId: id, count: all.length, reviews: all.slice(0, 30) });
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
