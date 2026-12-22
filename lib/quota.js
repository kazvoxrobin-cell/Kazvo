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

// ---- small key-value store on the same Redis, for holder API keys and votes ----
const kv = new Map(), hashes = new Map();
/** Read one value. */
export async function kvGet(key) {
  if (quotaStore === 'memory') return kv.get(key) ?? null;
  const [v] = await redis([['GET', 'kazvo:' + key]]); return v ?? null;
}
/** Write one value, kept until replaced. */
export async function kvSet(key, value, ttlSeconds) {
  if (quotaStore === 'memory') { kv.set(key, String(value)); return; }
  await redis([ttlSeconds ? ['SET', 'kazvo:' + key, String(value), 'EX', String(ttlSeconds)] : ['SET', 'kazvo:' + key, String(value)]]);
}
/** Set one field of a hash. */
export async function hset(key, field, value) {
  if (quotaStore === 'memory') { const h = hashes.get(key) || new Map(); h.set(field, String(value)); hashes.set(key, h); return; }
  await redis([['HSET', 'kazvo:' + key, field, String(value)]]);
}
/** Every field of a hash, as an object. */
export async function hgetall(key) {
  if (quotaStore === 'memory') return Object.fromEntries(hashes.get(key) || []);
  const [flat] = await redis([['HGETALL', 'kazvo:' + key]]);
  if (!Array.isArray(flat)) return flat || {};
  const o = {}; for (let i = 0; i < flat.length; i += 2) o[flat[i]] = flat[i + 1]; return o;
}
/** Add to the front of a list, keeping the newest `max`. Expires after 30 days without use. */
export async function lpush(key, value, max = 30) {
  if (quotaStore === 'memory') { const l = lists.get(key) || []; l.unshift(String(value)); lists.set(key, l.slice(0, max)); return; }
  const k = 'kazvo:' + key;
  await redis([['LPUSH', k, String(value)], ['LTRIM', k, 0, max - 1], ['EXPIRE', k, 30 * 24 * 3600]]);
}
/** The newest `n` items of a list. */
export async function lrange(key, n = 30) {
  if (quotaStore === 'memory') return (lists.get(key) || []).slice(0, n);
  const [v] = await redis([['LRANGE', 'kazvo:' + key, 0, n - 1]]); return v || [];
}
const lists = new Map();
