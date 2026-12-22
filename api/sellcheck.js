import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { market } from '../lib/market.js';
// Endpoint check before listing: POST { url, price? }. The server calls the seller's endpoint twice, the way a
// buyer would, and reports what a buyer will see. It only ever reaches public https hosts: private, loopback
// and link-local addresses are refused, redirects are not followed, and at most 64 KB of each answer is read.
const MARKET = (process.env.MARKET_ADDRESS || '0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23').toLowerCase();
const privateIp = ip => {
  if (isIP(ip) === 6) { const s = ip.toLowerCase(); return s === '::1' || s === '::' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80') || (s.startsWith('::ffff:') && privateIp(s.slice(7))); }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
};
async function call(url, headers) {
  const s = Date.now();
  const r = await fetch(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), body: '{}', headers: { 'content-type': 'application/json', 'user-agent': 'kazvo.xyz endpoint check', ...headers } });
  const reader = r.body?.getReader(); let size = 0, buf = '';
  const dec = new TextDecoder();
  while (reader) { const { done, value } = await reader.read(); if (done) break; size += value.length; buf += dec.decode(value, { stream: true }); if (size > 65536) { reader.cancel().catch(() => {}); break; } }
  let json = null; try { json = JSON.parse(buf); } catch {}
  return { status: r.status, ms: Date.now() - s, json, cors: r.headers.get('access-control-allow-origin'), location: r.headers.get('location') };
}
export default async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST { url }' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const checks = [], add = (level, text) => checks.push({ level, text });
  let u;
  try { u = new URL(String(b.url || '').trim()); } catch { return res.status(400).json({ error: 'bad_url' }); }
  if (u.protocol !== 'https:') { add('fail', 'The endpoint must use https://.'); return res.json({ ok: false, checks }); }
  if (u.username || u.password || (u.port && u.port !== '443')) { add('fail', 'Use a plain https URL on port 443, without a user name or password.'); return res.json({ ok: false, checks }); }
  try {
    const addrs = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some(x => privateIp(x.address))) { add('fail', 'That host is not on the public internet.'); return res.json({ ok: false, checks }); }
  } catch { add('fail', 'That host name does not resolve.'); return res.json({ ok: false, checks }); }
  add('pass', 'https and a public host.');
  // Listed already? Then the 402 answer should match the listing.
  let listed = null;
  try {
    const m = market(), n = Number(await m.serviceCount());
    const all = await Promise.all(Array.from({ length: Math.min(n, 100) }, (_, i) => m.getService(n - i).then(s => ({ id: n - i, s }))));
    const hit = all.find(x => x.s.endpoint === u.href);
    if (hit) listed = { id: hit.id, price: String(hit.s.price), seller: hit.s.seller };
  } catch {}
  let a, f;
  try { a = await call(u.href, {}); } catch (e) { add('fail', `No answer within 10 seconds (${String(e.message || e).slice(0, 60)}).`); return res.json({ ok: false, checks, listed }); }
  if (a.status >= 300 && a.status < 400) add('fail', `It redirects (${a.status}${a.location ? ' to ' + a.location.slice(0, 80) : ''}). List the final URL instead.`);
  else if (a.status === 402 && a.json?.scheme === 'kazvo-escrow') {
    add('pass', 'Without payment it answers 402 with the Kazvo payment details.');
    if (String(a.json.market || '').toLowerCase() !== MARKET) add('fail', 'The 402 answer names a different market contract.');
    else add('pass', 'It points buyers to the Kazvo Market on Robinhood Chain.');
    if (String(a.json.chainId) !== '4663') add('fail', 'The 402 answer names a different chain.');
    if (listed && String(a.json.serviceId) !== String(listed.id)) add('warn', `Listed as #${listed.id}, but the 402 answer says service ${a.json.serviceId}. Set the right service id in your seller code.`);
    if (!listed) add('warn', 'Not listed yet, so the 402 cannot carry a final service id. List it, then check again.');
  } else if (a.status === 200) add('fail', 'It answered 200 without any payment, so buyers would get the data free. Use the seller template (kazvo.xyz/sdk/seller.mjs), which answers 402 first.');
  else add('fail', `Without payment it answered ${a.status}; a Kazvo endpoint should answer 402 with the payment details. See kazvo.xyz/sdk/seller.mjs.`);
  add(a.ms < 2000 ? 'pass' : a.ms < 6000 ? 'warn' : 'fail', `Answered in ${a.ms} ms.${a.ms >= 2000 ? ' Buyers wait for this, and each call has a deadline.' : ''}`);
  add(a.cors ? 'pass' : 'warn', a.cors ? 'Browsers may call it (CORS is open).' : 'No CORS header: agents work, but browser apps cannot call it.');
  // A made-up call must be refused.
  try {
    f = await call(u.href, { 'x-call-id': '999999999', 'x-call-signature': '0x' + '00'.repeat(65) });
    if (f.status === 200) add('fail', 'It answered a made-up, unpaid call with 200. It must check the call on the market before answering.');
    else if (f.status >= 400 && f.status < 500) add('pass', `It refuses a made-up call (${f.status}${f.json?.error ? ' ' + String(f.json.error).slice(0, 40) : ''}).`);
    else add('warn', `A made-up call got ${f.status}. It should be refused with a 4xx answer.`);
  } catch { add('warn', 'Could not test a made-up call.'); }
  if (b.price != null && a.json?.price && listed && String(listed.price) !== String(a.json.price)) add('warn', 'The price in the 402 answer differs from the listing.');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: !checks.some(c => c.level === 'fail'), checks, listed });
};
