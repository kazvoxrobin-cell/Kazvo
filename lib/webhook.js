import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { createHmac } from 'node:crypto';
import { kvGet } from './quota.js';
// Agent webhooks: when a Kazvo-hosted API answers a call, the answer is also POSTed to the URL the agent's
// owner set. Only public https hosts are reached, redirects are not followed, and each request is signed
// with the agent's own secret so the receiver can tell it came from Kazvo.

export const hookMessage = (agentId, url, time) => `Kazvo webhook\nAgent: ${agentId}\nURL: ${url || 'off'}\nTime: ${time}`;
export const hookKey = id => 'hook:' + id;

const privateIp = ip => {
  if (isIP(ip) === 6) { const s = ip.toLowerCase(); return s === '::1' || s === '::' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80') || (s.startsWith('::ffff:') && privateIp(s.slice(7))); }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
};

/** Throws a short reason when the URL is not a plain public https address. Checked again before every send. */
export async function checkUrl(raw) {
  let u; try { u = new URL(String(raw || '').trim()); } catch { throw new Error('bad_url'); }
  if (u.protocol !== 'https:') throw new Error('https_only');
  if (u.username || u.password || (u.port && u.port !== '443')) throw new Error('plain_https_url_only');
  if (u.href.length > 300) throw new Error('url_too_long');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  let addrs; try { addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }); } catch { throw new Error('host_does_not_resolve'); }
  if (!addrs.length || addrs.some(x => privateIp(x.address))) throw new Error('host_not_public');
  return u.href;
}

export const sign = (secret, body) => 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');

/** POSTs one event. Never throws: a broken webhook must not break the call it reports on. */
export async function post(url, secret, event, ms = 2500) {
  try {
    await checkUrl(url);
    const body = JSON.stringify(event);
    const r = await fetch(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(ms), body,
      headers: { 'content-type': 'application/json', 'user-agent': 'kazvo.xyz webhook', 'x-kazvo-event': event.event, 'x-kazvo-signature': sign(secret, body) } });
    return { ok: r.status >= 200 && r.status < 300, status: r.status };
  } catch (e) { return { ok: false, error: String(e?.name === 'TimeoutError' ? 'timeout' : e?.message || e).slice(0, 80) }; }
}

/** Sends the event to the agent's webhook, if one is set. */
export async function notify(agentId, event) {
  try {
    const raw = await kvGet(hookKey(agentId)); if (!raw) return null;
    const h = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!h?.url || !h?.secret) return null;
    return await post(h.url, h.secret, { ...event, agent: Number(agentId), at: new Date().toISOString() });
  } catch { return null; }
}
