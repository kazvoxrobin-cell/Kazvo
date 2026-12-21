import test from 'node:test';
import assert from 'node:assert/strict';
process.env.KAZVO_TOKEN ||= '0x3905174c070469491602736639b6db58efbed62e';
const { makeKey, readKey } = await import('../api/holder.js');
const { tierFor, TIERS } = await import('../lib/holders.js');
const { rankScore, boostFor } = await import('../lib/rank.js');
const { kvSet } = await import('../lib/quota.js');
const { voteMessage, POLLS } = await import('../lib/polls.js');
const W = '0x79269a392bF1D2E4B30896da1E5413E3B9208CD5';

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
  assert.equal(await readKey(k1.replace('kzh_79269a', 'kzh_89269a')), null);
  assert.equal(await readKey('kzh_nope'), null);
  await kvSet('hk:' + W.toLowerCase(), 1797830500);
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
  assert.match(voteMessage('next-build-1', 'data', W), /Wallet: 0x79269a/);
});
