// Public pages for one API listing (/s/7) and one seller (/seller/0x…). Everything is read live:
// /api/services (market + stake + deposit contracts) and /api/calls (recent calls from the market).
const EXPLORER = 'https://robinhoodchain.blockscout.com';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const big = v => { try { return BigInt(v ?? 0); } catch { return 0n; } };
const units = (v, d) => { const n = big(v), s = 10n ** BigInt(d); return Number(n / s) + Number(n % s) / Number(s); };
const num = (x, max = 2) => x.toLocaleString('en-US', { maximumFractionDigits: max });
const usd = v => '$' + num(units(v, 6), 4);
const kz = v => v == null ? 'n/a' : num(units(v, 18), 0);
const rating = (g, b) => g + b ? Math.round(100 * g / (g + b)) + '%' : '–';
const window_ = s => s < 120 ? s + ' s' : s < 7200 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h';
const ago = t => { const d = Date.now() / 1000 - t; return d < 90 ? 'just now' : d < 5400 ? Math.round(d / 60) + ' min ago' : d < 129600 ? Math.round(d / 3600) + ' h ago' : Math.round(d / 86400) + ' d ago'; };
const pathOf = u => { try { return new URL(u).pathname; } catch { return ''; } };
const kind = document.body.dataset.kind;
const seg = (location.pathname.split('/').filter(Boolean)[1] || '').replace(/\.html$/, '') || new URLSearchParams(location.search).get(kind === 'service' ? (/^\d+$/.test(seg) ? service(Number(seg)) : Promise.resolve(fail('That link has no listing number.')))
  : kind === 'agent' ? (/^\d+$/.test(seg) ? agent(Number(seg)) : Promise.resolve(fail('That link has no agent number.')))
  : (/^0x[0-9a-fA-F]{40}$/.test(seg) ? seller(seg) : Promise.resolve(fail('That link has no seller address.'))))
  .catch(e => fail(e.message === 'none' ? 'There is no agent with that number.' : 'Could not read the market right now (' + String(e.message || e).slice(0, 60) + '). Try again in a moment.'));
