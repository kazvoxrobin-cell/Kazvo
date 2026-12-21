import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { BrowserProvider, ContractFactory, parseUnits, id } from 'ethers';
const hre = createRequire(import.meta.url)('hardhat');
const A = JSON.parse(fs.readFileSync('public/artifacts.json', 'utf8'));
const u = n => parseUnits(String(n), 6);
const p = new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 });
const rpc = (m, a = []) => hre.network.provider.request({ method: m, params: a });
const skip = async s => { await rpc('evm_increaseTime', [s]); await rpc('evm_mine'); };
const send = async tx => (await tx).wait();
const fails = (pr, why) => assert.rejects(pr, e => String(e.message + (e.reason || '')).includes(why));
const DAY = 24 * 3600, BURN = '0x000000000000000000000000000000000000dEaD';
const IN = id('in'), OUT = id('out');

// Deposit 100, back after 3 on-time deliveries, burnable after more than 1 refund, unlocks after 30 days.
async function setup() {
  const [owner, agent, seller, treasury, other] = await Promise.all([0, 1, 2, 3, 4].map(i => p.getSigner(i)));
  const dep = async (n, ...a) => { const c = await new ContractFactory(A[n].abi, A[n].bytecode, owner).deploy(...a); await c.waitForDeployment(); return c; };
  const usdg = await dep('TestUSDG');
  const credit = await dep('KazvoCredit', await usdg.getAddress());
  const market = await dep('KazvoMarket', await credit.getAddress(), treasury.address);
  const kazvo = await dep('TestUSDG'); // any plain ERC-20 stands in for KAZVO
  const box = await dep('KazvoListingDeposit', await kazvo.getAddress(), await market.getAddress(), u(100), 3, 1, 30 * DAY);
  await send(usdg.faucet());
  await send(usdg.approve(await credit.getAddress(), u(500)));
  await send(credit.mint(owner.address, u(500)));
  await send(credit.approve(await market.getAddress(), u(500)));
  await send(market.openAccount('scout', agent.address, u(1), u(100)));
  await send(market.fund(1, u(100)));
  await send(market.connect(seller).listService('Pulse', 'https://x', u(1), 60));
  await send(kazvo.connect(seller).faucet());
  await send(kazvo.connect(other).faucet());
  await send(kazvo.connect(seller).approve(await box.getAddress(), u(1000)));
  let call = 0;
  const deliver = async () => { await send(market.connect(agent).openCall(1, 1, u(1), IN)); await send(market.connect(seller).deliver(++call, OUT)); };
  const refund = async () => { await send(market.connect(agent).openCall(1, 1, u(1), IN)); await skip(61); await send(market.connect(other).refund(++call)); };
  return { seller, other, kazvo, market, box, deliver, refund };
}

test('only the seller of an active service can deposit, once', async () => {
  const { seller, other, kazvo, market, box } = await setup();
  await fails(box.connect(other).deposit(1), 'NOT_SELLER');
  await fails(box.connect(seller).deposit(2), 'NOT_SELLER'); // no such service
  await send(box.connect(seller).deposit(1));
  assert.equal(await kazvo.balanceOf(seller.address), u(900));
  assert.equal(await box.totalDeposited(), u(100));
  assert.equal(await box.isBacked(1), true);
  await fails(box.connect(seller).deposit(1), 'ALREADY_DEPOSITED');
  await send(market.connect(seller).listService('Off', 'https://y', u(1), 60));
  await send(market.connect(seller).updateService(2, 'https://y', u(1), false));
  await fails(box.connect(seller).deposit(2), 'NOT_ACTIVE');
});

test('comes back in full after enough on-time deliveries, only to the depositor', async () => {
  const { seller, other, kazvo, box, deliver } = await setup();
  await deliver(); // before the deposit: does not count
  await send(box.connect(seller).deposit(1));
  await deliver(); await deliver();
  await fails(box.connect(seller).claim(1, seller.address), 'NOT_CLAIMABLE');
  await deliver();
  const s = await box.status(1);
  assert.equal(s.deliveredSince, 3n); assert.equal(s.earned, true); assert.equal(s.claimable, true);
  await fails(box.connect(other).claim(1, other.address), 'NOT_DEPOSITOR');
  await send(box.connect(seller).claim(1, seller.address));
  assert.equal(await kazvo.balanceOf(seller.address), u(1000));
  assert.equal(await box.totalDeposited(), 0n);
  assert.equal(await box.isBacked(1), false);
  await fails(box.connect(seller).claim(1, seller.address), 'NO_DEPOSIT');
  await send(box.connect(seller).deposit(1)); // can put a new one down
  assert.equal(await box.isBacked(1), true);
});

test('too many refunds first: anyone can burn it and the seller cannot claim', async () => {
  const { seller, other, kazvo, box, deliver, refund } = await setup();
  await send(box.connect(seller).deposit(1));
  await refund();
  await fails(box.connect(other).burn(1), 'NOT_BURNABLE'); // 1 refund is allowed
  assert.equal(await box.isBacked(1), true);
  await refund();
  assert.equal(await box.isBacked(1), false);
  await deliver(); await deliver(); await deliver(); // late good behaviour does not undo it
  await fails(box.connect(seller).claim(1, seller.address), 'NOT_CLAIMABLE');
  await send(box.connect(other).burn(1));
  assert.equal(await kazvo.balanceOf(BURN), u(100));
  assert.equal(await box.totalBurned(), u(100));
  assert.equal(await box.totalDeposited(), 0n);
  await fails(box.connect(other).burn(1), 'NO_DEPOSIT');
});

test('a quiet service unlocks after the max lock, unless it crossed the refund limit', async () => {
  const { seller, kazvo, box, refund } = await setup();
  await send(box.connect(seller).deposit(1));
  await skip(30 * DAY - 120);
  await fails(box.connect(seller).claim(1, seller.address), 'NOT_CLAIMABLE');
  await skip(240);
  assert.equal((await box.status(1)).unlocked, true);
  await send(box.connect(seller).claim(1, seller.address));
  assert.equal(await kazvo.balanceOf(seller.address), u(1000));
  await send(box.connect(seller).deposit(1));
  await refund(); await refund();
  await skip(31 * DAY);
  await fails(box.connect(seller).claim(1, seller.address), 'NOT_CLAIMABLE');
});

test('settings are fixed and checked at deployment', async () => {
  const { kazvo, market, box } = await setup();
  const [owner] = await Promise.all([p.getSigner(0)]);
  const f = new ContractFactory(A.KazvoListingDeposit.abi, A.KazvoListingDeposit.bytecode, owner);
  const k = await kazvo.getAddress(), m = await market.getAddress();
  await fails(f.deploy(owner.address, m, 1, 1, 0, 7 * DAY), 'NOT_CONTRACT');
  await fails(f.deploy(k, m, 0, 1, 0, 7 * DAY), 'BAD_SETTINGS');
  await fails(f.deploy(k, m, 1, 0, 0, 7 * DAY), 'BAD_SETTINGS');
  await fails(f.deploy(k, m, 1, 1, 0, DAY), 'BAD_SETTINGS');
  assert.equal(await box.amount(), u(100));
  assert.equal(await box.deliveriesToReturn(), 3n);
  assert.equal(box.interface.getFunction('setAmount'), null); // no admin functions at all
});
