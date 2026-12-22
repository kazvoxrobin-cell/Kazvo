import { market } from '../lib/market.js';
// Serves /s/:id and /seller/:address. The page itself is the static service.html / seller.html; this only
// puts the listing's own title and description into the link-preview tags, so a shared link on X or
// Telegram shows which API it is. If the chain cannot be read, the plain page is served.
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const usd = v => '$' + (Number(v) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 4 });
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
export default async (req, res) => {
  const q = req.query || {}, kind = ['seller', 'agent'].includes(q.kind) ? q.kind : 'service';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'www.kazvo.xyz';
  let html;
  try {
    const r = await fetch(`https://${host}/${kind}.html`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error('template ' + r.status);
    html = await r.text();
  } catch (e) { console.error(e); res.statusCode = 302; res.setHeader('Location', `/${kind}.html`); return res.end(); }
  let title, desc, url;
  try {
    const m = market();
    if (kind === 'service') {
      const id = Number(q.id);
      if (!(id >= 1 && id <= Number(await m.serviceCount()))) throw new Error('no listing');
      const s = await m.getService(id);
      const g = Number(s.good), b = Number(s.bad);
      title = `${s.name} | API on Kazvo`;
      desc = `${usd(s.price)} per call, paid by AI agents on Robinhood Chain. ${Number(s.delivered)} delivered, ${Number(s.refunded)} refunded${g + b ? `, ${Math.round(100 * g / (g + b))}% rated good` : ''}. Payment waits in escrow; late answers are refunded.`;
      url = `https://www.kazvo.xyz/s/${id}`;
    } else if (kind === 'agent') {
      const id = Number(q.id);
      if (!(id >= 1)) throw new Error('bad agent');
      const a = await m.getAccount(id);
      if (/^0x0{40}$/i.test(a.owner)) throw new Error('no agent');
      title = `Agent ${a.name} | Kazvo`;
      desc = `An AI agent on Robinhood Chain that pays per API call through Kazvo escrow. Limits: ${usd(a.perCall)} per call, ${usd(a.dailyCap)} a day${a.paused ? '. Paused' : ''}. Its calls, spend and refunds, read from the chain.`;
      url = `https://www.kazvo.xyz/agent/${id}`;
    } else {
      const a = String(q.addr || '');
      if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw new Error('bad address');
      const n = Number(await m.serviceCount());
      const all = await Promise.all(Array.from({ length: Math.min(n, 100) }, (_, i) => m.getService(n - i)));
      const mine = all.filter(s => s.seller.toLowerCase() === a.toLowerCase());
      const d = mine.reduce((t, s) => t + Number(s.delivered), 0), r = mine.reduce((t, s) => t + Number(s.refunded), 0);
      title = `Seller ${short(a)} | Kazvo`;
      desc = mine.length ? `${mine.length} API listing${mine.length > 1 ? 's' : ''} for AI agents on Robinhood Chain: ${mine.slice(0, 3).map(s => s.name).join(', ')}${mine.length > 3 ? '…' : ''}. ${d} calls delivered, ${r} refunded.` : 'A wallet with no Kazvo listings yet.';
      url = `https://www.kazvo.xyz/seller/${a}`;
    }
  } catch (e) { console.warn('page meta', e.message); }
  if (title) {
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
      .replace(/(property="og:title" content=")[^"]*/, `$1${esc(title)}`).replace(/(name="twitter:title" content=")[^"]*/, `$1${esc(title)}`).replace(/(property="og:image:alt" content=")[^"]*/, `$1${esc(title)}`)
      .replace(/(property="og:description" content=")[^"]*/, `$1${esc(desc)}`).replace(/(name="twitter:description" content=")[^"]*/, `$1${esc(desc)}`).replace(/(name="description" content=")[^"]*/, `$1${esc(desc)}`)
      .replace(/(property="og:url" content=")[^"]*/, `$1${esc(url)}`);
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
  res.status(200).send(html);
};
