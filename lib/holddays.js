import { explorer } from './explorer.js';
import { kvGet, kvSet } from './quota.js';
// Days held: for every wallet, how long it has held KAZVO without selling. Read from all KAZVO transfers on the
// explorer. A "sell" is any transfer out of the wallet except to the stake contract, the listing deposit
// contract or the burn address (staking, backing a listing or burning is not selling). Cached for 10 minutes.
const TOKEN = '0x3905174c070469491602736639b6db58efbed62e';
const KEEP = new Set(['0xeb8da2e09f22f090b9b215cc91189d959972bfd9', '0x10c2fd3c5fc7d86433787f727c544938cc4a1b2a', '0x000000000000000000000000000000000000dead']);
export const BADGES = [{ days: 90, name: 'Diamond' }, { days: 30, name: 'Steady' }, { days: 7, name: '7-day holder' }];
export const badgeFor = d => d == null ? null : BADGES.find(b => d >= b.days)?.name || null;
export async function holdSince() {
  const hit = await kvGet('holdsince').catch(() => null);
  if (hit) { try { const j = JSON.parse(hit); if (Date.now() - j.at < 600000) return j.since; } catch {} }
  const firstIn = {}, lastSell = {};
  let q = '', pages = 0;
  while (pages++ < 60) {
    const j = await explorer(`tokens/${TOKEN}/transfers${q}`);
    for (const x of j?.items || []) {
      const t = Date.parse(x.timestamp) / 1000, from = String(x.from?.hash).toLowerCase(), to = String(x.to?.hash).toLowerCase();
      if (!(t > 0)) continue;
      firstIn[to] = Math.min(firstIn[to] ?? Infinity, t);
      if (!KEEP.has(to)) lastSell[from] = Math.max(lastSell[from] ?? 0, t);
    }
    if (!j?.next_page_params) break;
    q = '?' + new URLSearchParams(Object.entries(j.next_page_params).map(([k, v]) => [k, String(v)])).toString();
  }
  const since = {};
  for (const [a, t] of Object.entries(firstIn)) since[a] = Math.round(Math.max(t, lastSell[a] ?? 0));
  await kvSet('holdsince', JSON.stringify({ at: Date.now(), since }), 900).catch(() => {});
  return since;
}
export const daysHeld = (since, address, now = Date.now() / 1000) => { const t = since[String(address).toLowerCase()]; return t ? Math.floor((now - t) / 86400) : null; };
