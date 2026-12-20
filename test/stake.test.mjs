import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { BrowserProvider, ContractFactory, parseUnits } from 'ethers';
const hre = createRequire(import.meta.url)('hardhat');
const A = JSON.parse(fs.readFileSync('public/artifacts.json', 'utf8'));
const u = n => parseUnits(String(n), 6);
const p = new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 });
const rpc = (m, a = []) => hre.network.provider.request({ method: m, params: a });
const skip = async s => { await rpc('evm_increaseTime', [s]); await rpc('evm_mine'); };
const send = async tx => (await tx).wait();
const fails = (pr, why) => assert.rejects(pr, e => String(e.message + (e.reason || '')).includes(why));
const DAY = 24 * 3600;

async function setup() {
  const [owner, seller, other] = await Promise.all([0, 1, 2].map(i => p.getSigner(i)));
  const dep = async (n, ...a) => { const c = await new ContractFactory(A[n].abi, A[n].bytecode, owner).deploy(...a); await c.waitForDeployment(); return c; };
  const kazvo = await dep('TestUSDG'); // any plain ERC-20 stands in for KAZVO
  const stake = await dep('KazvoStake', await kazvo.getAddress());
  await send(kazvo.connect(seller).faucet());
  await send(kazvo.connect(other).faucet());
  return { owner, seller, other, kazvo, stake };
}

test('stake counts right away and needs an approval', async () => {
  const { seller, kazvo, stake } = await setup();
  await fails(stake.connect(seller).stake(u(100)), 'TOKEN_CALL');
  await fails(stake.connect(seller).stake(0), 'ZERO');
  await send(kazvo.connect(seller).approve(await stake.getAddress(), u(300)));
  await send(stake.connect(seller).stake(u(100)));
  await send(stake.connect(seller).stake(u(200)));
  assert.equal(await stake.stakeOf(seller.address), u(300));
  assert.equal(await stake.totalStaked(), u(300));
  assert.equal(await kazvo.balanceOf(seller.address), u(700));
});

test('unstaking stops counting at once and pays out only after 7 days', async () => {
  const { seller, other, kazvo, stake } = await setup();
  await send(kazvo.connect(seller).approve(await stake.getAddress(), u(300)));
  await send(stake.connect(seller).stake(u(300)));
  await fails(stake.connect(seller).requestUnstake(u(301)), 'TOO_MUCH');
  await send(stake.connect(seller).requestUnstake(u(100)));
  assert.equal(await stake.stakeOf(seller.address), u(200));
  assert.equal(await stake.totalStaked(), u(200));
  await fails(stake.connect(seller).withdraw(seller.address), 'COOLDOWN');
  await skip(7 * DAY - 60);
  await fails(stake.connect(seller).withdraw(seller.address), 'COOLDOWN');
  await skip(120);
  await fails(stake.connect(other).withdraw(other.address), 'NOTHING_LEAVING'); // only the staker can withdraw
  await send(stake.connect(seller).withdraw(seller.address));
  assert.equal(await kazvo.balanceOf(seller.address), u(800));
  await fails(stake.connect(seller).withdraw(seller.address), 'NOTHING_LEAVING');
});

test('a new request restarts the cooldown, and cancel puts it all back', async () => {
  const { seller, kazvo, stake } = await setup();
  await send(kazvo.connect(seller).approve(await stake.getAddress(), u(300)));
  await send(stake.connect(seller).stake(u(300)));
  await send(stake.connect(seller).requestUnstake(u(100)));
  await skip(6 * DAY);
  await send(stake.connect(seller).requestUnstake(u(50)));
  await skip(2 * DAY);
  await fails(stake.connect(seller).withdraw(seller.address), 'COOLDOWN');
  await send(stake.connect(seller).cancelUnstake());
  assert.equal(await stake.stakeOf(seller.address), u(300));
  assert.equal(await stake.totalStaked(), u(300));
  await fails(stake.connect(seller).cancelUnstake(), 'NOTHING_LEAVING');
});

test('there is no owner and no way to move someone else\'s stake', async () => {
  const { stake } = await setup();
  const names = stake.interface.fragments.filter(f => f.type === 'function').map(f => f.name).sort();
  assert.deepEqual(names, ['COOLDOWN', 'cancelUnstake', 'requestUnstake', 'stake', 'stakeOf', 'stakes', 'token', 'totalStaked', 'withdraw']);
});
