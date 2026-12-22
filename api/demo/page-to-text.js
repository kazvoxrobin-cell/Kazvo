import { sell, bad } from '../../lib/market.js';
// Any public web page as plain text, with its title. Input: { "url": "https://..." }
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|\[?f[cd])/i;
const decode = t => t.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
export const run = async ({ url } = {}) => {
  let u; try { u = new URL(String(url)); } catch { throw bad('send {"url":"https://..."}'); }
  if (!/^https?:$/.test(u.protocol) || PRIVATE.test(u.hostname)) throw bad('only public http(s) pages');
  const r = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'KazvoPageToText/1.0', Accept: 'text/html,text/plain' } });
  if (!r.ok) throw bad(`the page answered ${r.status}`);
  const html = (await r.text()).slice(0, 2_000_000);
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim()).slice(0, 300);
  const text = decode(html.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|h[1-6]|li|tr|br|section|article)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  return { url: u.href, title, chars: text.length, text: text.slice(0, 20000), truncated: text.length > 20000 };
};
export default sell('auto', run);
