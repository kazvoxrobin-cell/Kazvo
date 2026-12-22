import { Contract, id as topicOf, zeroPadValue, getAddress } from 'ethers';
import { provider, market } from './market.js';
import { TOKEN as T } from './holders.js';
const TOKEN = T || '0x3905174c070469491602736639b6db58efbed62e';
import { kvGet, kvSet, hset, hgetall, lpush, lrange } from './quota.js';
// Burn to Boost: a seller sends KAZVO from the wallet that sells a listing to the dead address, then shows
// the transaction here. Every BOOST_UNIT burned buys 7 days in the Featured slot. Nothing is paid to anyone:
// the tokens are gone, and Kazvo only reads the transfer from the chain.
export const DEAD = '0x000000000000000000000000000000000000dEaD';
export const BOOST_UNIT = Number(process.env.BOOST_UNIT || 1_000_000); // whole KAZVO per 7 days
export const BOOST_DAYS = 7;
export const BOOST_MAX_DAYS = Number(process.env.BOOST_MAX_DAYS || 84); // most a listing can be ahead
export const FEATURED_MIN = Number(process.env.FEATURED_MIN || 10_000_000); // counted KAZVO (held + 2 x staked)
const TRANSFER = topicOf('Transfer(address,address,uint256)');
const bad = (m, status = 400) => Object.assign(new Error(m), { status });

/** Every boost that has not ended, as { serviceId: { until, burned, txs } }. */
export async function activeBoosts(now = Date.now() / 1000) {
  const all = await hgetall('boosts').catch(() => ({}));
  const out = {};
  for (const [k, v] of Object.entries(all)) { try { const b = JSON.parse(v); if (b.until > now) out[k] = b; } catch {} }
  return out;
}
export const boostLog = (n = 20) => lrange('boost-log', n).then(l => l.map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean)).catch(() => []);

/** Check one burn transaction and add its days to a listing. */
export async function claimBurn(txHash, serviceId) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash || '')) throw bad('bad_tx');
  if (!Number.isInteger(serviceId) || serviceId < 1) throw bad('bad_service');
  const hash = txHash.toLowerCase();
  if (await kvGet('boost-tx:' + hash)) throw bad('tx_already_used', 409);
  const p = provider(), m = market(p);
  if (serviceId > Number(await m.serviceCount())) throw bad('no_such_service', 404);
  const [svc, rc] = await Promise.all([m.getService(serviceId), p.getTransactionReceipt(hash)]);
  if (!rc) throw bad('tx_not_found_yet', 404);
  if (rc.status !== 1) throw bad('tx_failed');
  const from = zeroPadValue(svc.seller, 32).toLowerCase(), to = zeroPadValue(DEAD, 32).toLowerCase();
  let wei = 0n;
  for (const l of rc.logs) if (l.address.toLowerCase() === TOKEN.toLowerCase() && l.topics[0] === TRANSFER && l.topics[1]?.toLowerCase() === from && l.topics[2]?.toLowerCase() === to) wei += BigInt(l.data);
  if (!wei) throw bad('no_burn_from_seller'); // KAZVO to the dead address, sent by this listing's seller
  const burned = Number(wei / 10n ** 18n), units = Math.floor(burned / BOOST_UNIT);
  if (units < 1) throw bad('burn_too_small');
  const block = await p.getBlock(rc.blockNumber);
  const now = Math.max(Date.now() / 1000, block?.timestamp || 0);
  const prev = (await activeBoosts(now))[serviceId];
  const start = Math.max(now, prev?.until || 0);
  const until = Math.min(start + units * BOOST_DAYS * 86400, now + BOOST_MAX_DAYS * 86400);
  if (until <= start) throw bad('boost_full', 409);
  await kvSet('boost-tx:' + hash, String(serviceId));
  const rec = { until: Math.floor(until), burned: (prev?.burned || 0) + burned, txs: [...(prev?.txs || []), hash].slice(-10), seller: getAddress(svc.seller) };
  await hset('boosts', String(serviceId), JSON.stringify(rec));
  await lpush('boost-log', JSON.stringify({ serviceId, name: svc.name, burned, tx: hash, at: Math.floor(now), until: rec.until }), 50);
  return { serviceId, name: svc.name, burned, days: Math.round((until - start) / 86400), until: rec.until };
}

// Burn for free calls: any wallet burns KAZVO (sent to the dead address from that wallet) and gets extra free
// holder calls a day for 30 days: QUOTA_EXTRA calls per QUOTA_UNIT burned. Several burns add up, to at most
// QUOTA_MAX extra a day. Same one-use rule for transactions as Burn to Boost.
export const QUOTA_UNIT = Number(process.env.QUOTA_UNIT || 500_000), QUOTA_EXTRA = 50, QUOTA_DAYS = 30, QUOTA_MAX = 1000;
export async function extraFor(wallet, now = Date.now() / 1000) {
  const v = (await hgetall('qburn').catch(() => ({})))[String(wallet).toLowerCase()];
  let list = []; try { list = JSON.parse(v || '[]'); } catch {}
  const live = list.filter(x => x.until > now);
  return { extra: Math.min(QUOTA_MAX, live.reduce((s, x) => s + x.extra, 0)), grants: live };
}
export async function claimQuotaBurn(txHash) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash || '')) throw bad('bad_tx');
  const hash = txHash.toLowerCase();
  if (await kvGet('boost-tx:' + hash)) throw bad('tx_already_used', 409);
  const p = provider(), rc = await p.getTransactionReceipt(hash);
  if (!rc) throw bad('tx_not_found_yet', 404);
  if (rc.status !== 1) throw bad('tx_failed');
  const to = zeroPadValue(DEAD, 32).toLowerCase(), by = {};
  for (const l of rc.logs) if (l.address.toLowerCase() === TOKEN.toLowerCase() && l.topics[0] === TRANSFER && l.topics[2]?.toLowerCase() === to) {
    const from = '0x' + l.topics[1].slice(26); by[from] = (by[from] || 0n) + BigInt(l.data);
  }
  const [from, wei] = Object.entries(by).sort((a, b) => (b[1] > a[1] ? 1 : -1))[0] || [];
  if (!wei) throw bad('no_burn_in_tx');
  const burned = Number(wei / 10n ** 18n), units = Math.floor(burned / QUOTA_UNIT);
  if (units < 1) throw bad('burn_too_small');
  const now = Math.floor(Date.now() / 1000), cur = await extraFor(from, now);
  if (cur.extra >= QUOTA_MAX) throw bad('quota_full', 409);
  const extra = Math.min(units * QUOTA_EXTRA, QUOTA_MAX - cur.extra);
  await kvSet('boost-tx:' + hash, 'quota:' + from);
  const grants = [...cur.grants, { extra, until: now + QUOTA_DAYS * 86400, burned, tx: hash }].slice(-20);
  await hset('qburn', from, JSON.stringify(grants));
  await lpush('boost-log', JSON.stringify({ kind: 'quota', wallet: getAddress(from), burned, tx: hash, at: now, extra }), 50);
  return { wallet: getAddress(from), burned, extraPerDay: extra, totalExtraPerDay: cur.extra + extra, until: now + QUOTA_DAYS * 86400 };
}
