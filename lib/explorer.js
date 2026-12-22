// Read-only helper for the Robinhood Chain explorer (Blockscout v2 API), used by some demo services.
const BASE = 'https://robinhoodchain.blockscout.com/api/v2/';
export async function explorer(path) {
  const r = await fetch(BASE + path, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; kazvo.xyz)' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('explorer ' + r.status);
  return r.json();
}
export const units = (v, d) => { if (v == null) return null; const s = String(v), n = Number(d ?? 0); if (!n) return Number(s); const p = s.padStart(n + 1, '0'); return Number(p.slice(0, -n) + '.' + p.slice(-n)); };
export const who = a => a ? { address: a.hash, name: a.name || a.metadata?.tags?.find(t => t.tagType === 'name')?.name || null, contract: !!a.is_contract && a.proxy_type !== 'eip7702', verified: !!a.is_verified } : null;
