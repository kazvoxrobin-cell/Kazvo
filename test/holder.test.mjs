import test from 'node:test';
import assert from 'node:assert/strict';
// Unit tests never touch the real store: force the in-memory fallback even when the build has Redis env.
for (const k of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) delete process.env[k];
process.env.KAZVO_TOKEN ||= '0x3905174c070469491602736639b6db58efbed62e';
const { makeKey, readKey } = await import('../api/holder.js');
const { tierFor, TIERS } = await import('../lib/holders.js');
const { rankScore, boostFor } = await import('../lib/rank.js');
const { kvSet } = await import('../lib/quota.js');
const { voteMessage, POLLS } = await import('../lib/polls.js');
const W = '0x000000000000000000000000000000000000bEEF';

test('holder tiers', () => {
  assert.equal(TIERS.length, 3);
  assert.equal(tierFor(999_999), null);
  assert.equal(tierFor(1_000_000).daily, 20);
  assert.equal(tierFor(12_000_000).name, 'Plus');
  assert.equal(tierFor(50_000_000).daily, 500);
});

test('api key round trip, tamper and replace', async () => {
  const k1 = makeKey(W, 1797830000);
  assert.equal(await readKey(k1), W);
  assert.equal(await readKey(k1.slice(0, -1) + (k1.endsWith('A') ? 'B' : 'A')), null);
  assert.equal(await readKey(k1.replace('kzh_0000', 'kzh_1000')), null);
  assert.equal(await readKey('kzh_nope'), null);
  await kvSet('hkey:' + W.toLowerCase(), 1797830500);
  assert.equal(await readKey(k1), null, 'older key stops working');
  assert.equal(await readKey(makeKey(W, 1797830500)), W);
});

test('stake-weighted rank', () => {
  assert.equal(boostFor(0), 1); assert.equal(boostFor(100_000), 1.1); assert.equal(boostFor(1_000_000), 1.25); assert.equal(boostFor(2e7), 1.5);
  assert.equal(rankScore(0, 0, 0), 50);
  assert.ok(rankScore(40, 0, 0) > rankScore(0, 0, 2e7), 'a strong record beats stake alone');
  assert.ok(rankScore(10, 0, 1e6) > rankScore(10, 0, 0));
});

test('polls are well formed', () => {
  for (const p of POLLS) {
    assert.ok(Date.parse(p.closes) > Date.parse(p.opens));
    assert.equal(new Set(p.choices.map(c => c.id)).size, p.choices.length);
  }
  assert.match(voteMessage('next-build-1', 'data', W), /Wallet: 0x0000/);
});

test('free holder services and staker bonus', async () => {
  const { FREE, catalogue } = await import('../lib/free.js');
  const { STAKE_BONUS } = await import('../lib/holders.js');
  assert.equal(STAKE_BONUS, 2);
  for (const [id, s] of Object.entries(FREE)) assert.equal(typeof s.run, 'function', id);
  assert.ok(catalogue().length >= 9);
  assert.ok(!Number.isNaN(Date.parse(FREE['token-burns'].earlyUntil)));
  await assert.rejects(FREE['token-burns'].run({ token: 'nope' }), /send/);
});

test('holder proofs for token gating', async () => {
  const { Wallet } = await import('ethers');
  const { proofMessage, encodeProof, decodeProof, checkProof } = await import('../lib/proof.js');
  const w = Wallet.createRandom(), t = 1797850000;
  const sig = await w.signMessage(proofMessage(w.address, 'Kazvo holders TG', t));
  const p = decodeProof(encodeProof(w.address, 'Kazvo holders TG', t, sig));
  assert.equal(p.address, w.address);
  assert.equal(checkProof(p, 900, t + 60).ok, true);
  assert.match(checkProof(p, 900, t + 1000).error, /older/);
  assert.match(checkProof({ ...p, app: 'Other app' }, 900, t + 60).error, /signature/);
  assert.equal(decodeProof('kzp_garbage'), null);
  // same encoding as the browser builds it on /me
  const browser = 'kzp_' + Buffer.from(JSON.stringify({ a: w.address, f: 'Kazvo holders TG', i: t, s: sig })).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(decodeProof(browser).signature, sig);
});

test('boost: active boosts expire, featured rules exported', async () => {
  delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
  const { hset } = await import('../lib/quota.js');
  const { activeBoosts, BOOST_UNIT, BOOST_DAYS, FEATURED_MIN, DEAD } = await import('../lib/boost.js');
  const now = 1_800_000_000;
  await hset('boosts', '4', JSON.stringify({ until: now + 100, burned: 1_000_000 }));
  await hset('boosts', '5', JSON.stringify({ until: now - 1, burned: 2_000_000 }));
  const a = await activeBoosts(now);
  assert.deepEqual(Object.keys(a), ['4']);
  assert.equal(BOOST_UNIT, 1_000_000); assert.equal(BOOST_DAYS, 7); assert.equal(FEATURED_MIN, 10_000_000);
  assert.match(DEAD, /dEaD$/);
});

test('free: agent-report is listed and checks its input', async () => {
  const { FREE, catalogue } = await import('../lib/free.js');
  assert.ok(FREE['agent-report']);
  assert.ok(catalogue().some(s => s.id === 'agent-report'));
  await assert.rejects(() => FREE['agent-report'].run({ account: 'x' }), /account/);
});
