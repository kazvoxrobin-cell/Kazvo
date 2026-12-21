// Daily counters for holder access. Uses Redis over REST (Upstash, e.g. from Vercel Marketplace) when its
// env vars are set, so the limit holds across every server instance. Without them it falls back to memory,
// which is best effort only. Counters expire two days after the first use.
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
const TTL = 2 * 24 * 3600;
const mem = new Map();
export const quotaStore = URL_ && TOKEN ? 'redis' : 'memory';

async function redis(commands) {
  const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', {
    method: 'POST', signal: AbortSignal.timeout(4000),
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(commands)
  });
  if (!r.ok) throw new Error('quota store ' + r.status);
  const out = await r.json();
  const bad = out.find(x => x.error); if (bad) throw new Error('quota store: ' + bad.error);
  return out.map(x => x.result);
}

/** How many have been used under this key. */
export async function used(key) {
  if (quotaStore === 'memory') return mem.get(key) || 0;
  const [v] = await redis([['GET', 'kazvo:q:' + key]]);
  return Number(v) || 0;
}

/** Use one if fewer than `limit` are used. Atomic in Redis: two calls at once cannot both take the last one. */
export async function take(key, limit) {
  if (quotaStore === 'memory') {
    const n = (mem.get(key) || 0) + 1;
    if (n > limit) return { ok: false, used: n - 1 };
    mem.set(key, n); return { ok: true, used: n };
  }
  const k = 'kazvo:q:' + key;
  const [n] = await redis([['INCR', k], ['EXPIRE', k, TTL, 'NX']]);
  if (Number(n) > limit) { await redis([['DECR', k]]); return { ok: false, used: limit }; }
  return { ok: true, used: Number(n) };
}

/** Hand one back, for a lookup that failed. */
export async function giveBack(key) {
  if (quotaStore === 'memory') { mem.set(key, Math.max(0, (mem.get(key) || 0) - 1)); return; }
  await redis([['DECR', 'kazvo:q:' + key]]);
}
