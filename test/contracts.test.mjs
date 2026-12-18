import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { BrowserProvider, ContractFactory, parseUnits, id, ZeroHash } from 'ethers';
const hre = createRequire(import.meta.url)('hardhat');
const A = JSON.parse(fs.readFileSync('public/artifacts.json', 'utf8'));
const u = n => parseUnits(String(n), 6);
const p = new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 });
const rpc = (m, a = []) => hre.network.provider.request({ method: m, params: a });
const skip = async s => { await rpc('evm_increaseTime', [s]); await rpc('evm_mine'); };
const send = async tx => (await tx).wait();
const fails = (pr, why) => assert.rejects(pr, e => String(e.message + (e.reason || '')).includes(why));

async function setup() {
  const [owner, agent, seller, treasury, stranger] = await Promise.all([0, 1, 2, 3, 4].map(i => p.getSigner(i)));
  const dep = async (n, ...a) => { const c = await new ContractFactory(A[n].abi, A[n].bytecode, owner).deploy(...a); await c.waitForDeployment(); return c; };
  const usdg = await dep('TestUSDG');
  const credit = await dep('KazvoCredit', await usdg.getAddress());
  const market = await dep('KazvoMarket', await credit.getAddress(), treasury.address);
  const strat = await dep('TestStrategy', await usdg.getAddress());
  const vault = await dep('KazvoVault', await usdg.getAddress(), await credit.getAddress(), await strat.getAddress());
  await send(usdg.faucet());
  await send(usdg.approve(await credit.getAddress(), u(500)));
  await send(credit.mint(owner.address, u(500)));
  await send(credit.approve(await market.getAddress(), u(500)));
  await send(market.openAccount('scout', agent.address, u(1), u(2)));
  await send(market.fund(1, u(100)));
  await send(market.connect(seller).listService('Pulse', 'https://x', u(1), 60));
  return { owner, agent, seller, treasury, stranger, usdg, credit, market, strat, vault };
}
const IN = id('in'), OUT = id('out');

test('delivery pays the seller minus 1%', async () => {
  const { agent, seller, treasury, stranger, credit, market } = await setup();
  await send(market.connect(agent).openCall(1, 1, u(1), IN));
  await fails(market.connect(stranger).deliver(1, OUT), 'NOT_SELLER');
  await fails(market.connect(seller).deliver(1, ZeroHash), 'NO_RESULT');
  await send(market.connect(seller).deliver(1, OUT));
  assert.equal(await credit.balanceOf(seller.address), u(0.99));
  assert.equal(await credit.balanceOf(treasury.address), u(0.01));
  await fails(market.connect(seller).deliver(1, OUT), 'NOT_OPEN');
  await fails(market.refund(1), 'NOT_OPEN');
  await fails(market.connect(stranger).rate(1, true), 'NOT_AGENT');
  await send(market.connect(agent).rate(1, true));
  await fails(market.connect(agent).rate(1, true), 'NOT_RATEABLE');
});

test('missed deadline refunds the buyer', async () => {
  const { agent, seller, stranger, market } = await setup();
  await send(market.connect(agent).openCall(1, 1, u(1), IN));
  assert.equal((await market.getAccount(1)).balance, u(99));
  await fails(market.refund(1), 'TOO_EARLY');
  await skip(61);
  await fails(market.connect(seller).deliver(1, OUT), 'TOO_LATE');
  await send(market.connect(stranger).refund(1));
  assert.equal((await market.getAccount(1)).balance, u(100));
  assert.equal((await market.getService(1)).refunded, 1n);
});

test('agent key cannot get past the owner rules', async () => {
  const { agent, seller, stranger, market } = await setup();
  const m = market.connect(agent);
  await fails(market.connect(stranger).openCall(1, 1, u(1), IN), 'NOT_AGENT');
  await fails(m.setRules(1, agent.address, u(99), u(99), false, false), 'NOT_OWNER');
  await fails(m.withdraw(1, agent.address, u(1)), 'NOT_OWNER');
  await send(m.openCall(1, 1, u(1), IN));
  await send(m.openCall(1, 1, u(1), IN));
  await fails(m.openCall(1, 1, u(1), IN), 'OVER_DAILY_CAP');
  await skip(86400);
  await send(m.openCall(1, 1, u(1), IN));
  await send(market.connect(seller).updateService(1, 'https://x', u(1.5), true));
  await fails(m.openCall(1, 1, u(1), IN), 'PRICE_MOVED');
  await fails(m.openCall(1, 1, u(2), IN), 'OVER_CALL_CAP');
  await send(market.setRules(1, agent.address, u(5), u(50), false, true));
  await fails(m.openCall(1, 1, u(2), IN), 'NOT_ALLOWED');
  await send(market.setAllowed(1, 1, true));
  await send(m.openCall(1, 1, u(2), IN));
  await send(market.setRules(1, agent.address, u(5), u(50), true, false));
  await fails(m.openCall(1, 1, u(2), IN), 'PAUSED');
});

test('credits stay fully backed', async () => {
  const { owner, usdg, credit } = await setup();
  const held = async () => usdg.balanceOf(await credit.getAddress());
  assert.equal(await held(), await credit.totalSupply());
  await send(credit.redeem(owner.address, u(50)));
  assert.equal(await held(), await credit.totalSupply());
});

test('vault pays interest as credits and returns principal', async () => {
  const { owner, usdg, credit, strat, vault } = await setup();
  await send(usdg.approve(await vault.getAddress(), u(100)));
  await send(vault.deposit(u(100)));
  await fails(vault.claimYield(owner.address), 'NO_YIELD');
  await send(usdg.approve(await strat.getAddress(), u(10)));
  await send(strat.drip(u(10)));
  const c0 = await credit.balanceOf(owner.address);
  await send(vault.claimYield(owner.address));
  const got = await credit.balanceOf(owner.address) - c0;
  assert.ok(got > u(9.99) && got <= u(10), String(got));
  const b0 = await usdg.balanceOf(owner.address);
  await send(vault.withdraw(u(100), u(99.99)));
  const back = await usdg.balanceOf(owner.address) - b0;
  assert.ok(back > u(99.99) && back <= u(100.001), String(back));
  await fails(vault.withdraw(1, 0), 'BAD_AMOUNT');
});
