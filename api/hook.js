import { verifyMessage } from 'ethers';
import { randomBytes } from 'node:crypto';
import { market } from '../lib/market.js';
import { kvGet, kvSet } from '../lib/quota.js';
import { hookMessage, hookKey, checkUrl, post } from '../lib/webhook.js';
// Agent webhook settings. GET ?agent=3 says whether one is set (host only, never the secret).
// POST { agent, url, time, signature }: the agent's owner signs hookMessage(agent, url, time) in their wallet,
// free and with no transaction. Saving makes a new secret, shown once, and sends a test "ping" right away.
// An empty url turns the webhook off.
export default async (req, res) => {
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const agent = String(b.agent || ''), url = String(b.url || '').trim(), time = Number(b.time);
      if (!/^[1-9]\d{0,9}$/.test(agent)) return res.status(400).json({ error: 'bad_agent' });
      if (!(Math.abs(Date.now() / 1000 - time) < 600)) return res.status(400).json({ error: 'signature_expired' });
      const a = await market().getAccount(agent);
      let who; try { who = verifyMessage(hookMessage(agent, url, time), String(b.signature || '')); } catch { return res.status(401).json({ error: 'bad_signature' }); }
      if (who !== a.owner) return res.status(401).json({ error: 'not_the_owner' });
      if (!url) { await kvSet(hookKey(agent), ''); return res.json({ ok: true, on: false }); }
      let clean; try { clean = await checkUrl(url); } catch (e) { return res.status(400).json({ error: e.message }); }
      const secret = randomBytes(24).toString('hex');
      await kvSet(hookKey(agent), JSON.stringify({ url: clean, secret, set: Math.floor(Date.now() / 1000) }));
      const ping = await post(clean, secret, { event: 'ping', agent: Number(agent), at: new Date().toISOString(), note: 'Webhook saved on kazvo.xyz' }, 5000);
      return res.json({ ok: true, on: true, host: new URL(clean).host, secret, ping });
    }
    const agent = String((req.query || {}).agent || '');
    if (!/^[1-9]\d{0,9}$/.test(agent)) return res.status(400).json({ error: 'pass agent=<id>' });
    let h = null; try { const raw = await kvGet(hookKey(agent)); h = raw ? JSON.parse(raw) : null; } catch {}
    res.setHeader('Cache-Control', 'no-store');
    res.json({ agent: Number(agent), on: !!h?.url, host: h?.url ? new URL(h.url).host : null, since: h?.set || null });
  } catch (e) { console.error(e); res.status(502).json({ error: 'rpc_failed' }); }
};
