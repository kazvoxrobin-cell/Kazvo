// Deploy KazvoListingDeposit (KAZVO utility, stage 2) to Robinhood Chain from the terminal.
//
//   npm install
//   npm run compile
//   DEPLOYER_KEY=0x... node scripts/deploy-deposit.mjs            (shows what will happen, sends nothing)
//   DEPLOYER_KEY=0x... node scripts/deploy-deposit.mjs --send     (deploys, then verifies on Blockscout)
//
// Settings are fixed forever once deployed. Change them with these variables before --send:
//   DEPOSIT_AMOUNT   KAZVO per listing           default 100000
//   DEPOSIT_RETURN   on-time deliveries to earn it back   default 25
//   DEPOSIT_MAX_REFUNDS  refunds allowed before it can be burned   default 3
//   DEPOSIT_MAX_LOCK_DAYS  days after which a quiet listing can take it back   default 90
//
// The deployer gets no special rights: the contract has no owner. Use a wallet with a little ETH.
// Never paste a private key into a file that gets committed, a website or a chat.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { JsonRpcProvider, Wallet, ContractFactory, Contract, formatEther, formatUnits, parseUnits, AbiCoder } from 'ethers';

const RPC = process.env.RPC_URL || 'https://rpc.mainnet.chain.robinhood.com';
const CHAIN_ID = Number(process.env.CHAIN_ID || 4663);
const EXPLORER = process.env.EXPLORER || 'https://robinhoodchain.blockscout.com';
const TOKEN = process.env.KAZVO_TOKEN || '0x3905174c070469491602736639b6db58efbed62e';
const MARKET = process.env.MARKET_ADDRESS || '0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23';
const AMOUNT = process.env.DEPOSIT_AMOUNT || '100000';
const RETURN_AFTER = Number(process.env.DEPOSIT_RETURN || 25);
const MAX_REFUNDS = Number(process.env.DEPOSIT_MAX_REFUNDS || 3);
const MAX_LOCK_DAYS = Number(process.env.DEPOSIT_MAX_LOCK_DAYS || 90);
const SEND = process.argv.includes('--send');

const die = m => { console.error('\n✗ ' + m + '\n'); process.exit(1); };
if (!process.env.DEPLOYER_KEY) die('Set DEPLOYER_KEY to the private key of the wallet that pays the gas.');
if (!fs.existsSync('public/artifacts.json')) die('Run "npm run compile" first.');
const art = JSON.parse(fs.readFileSync('public/artifacts.json', 'utf8')).KazvoListingDeposit;
if (!art) die('KazvoListingDeposit is missing from public/artifacts.json. Pull the latest code and run "npm run compile".');
if (!(Number(AMOUNT) > 0) || !(RETURN_AFTER >= 1) || !(MAX_REFUNDS >= 0) || !(MAX_LOCK_DAYS >= 7)) die('Check the DEPOSIT_ settings: amount > 0, return >= 1, refunds >= 0, lock >= 7 days.');
if (![RETURN_AFTER, MAX_REFUNDS, MAX_LOCK_DAYS].every(Number.isInteger)) die('DEPOSIT_RETURN, DEPOSIT_MAX_REFUNDS and DEPOSIT_MAX_LOCK_DAYS must be whole numbers.');

const provider = new JsonRpcProvider(RPC, CHAIN_ID, { staticNetwork: true });
const wallet = new Wallet(process.env.DEPLOYER_KEY, provider);

// Checks before spending anything
const rpcChain = Number(await provider.send('eth_chainId', []).catch(e => die(`Cannot reach ${RPC}: ${e.message}`)));
if (rpcChain !== CHAIN_ID) die(`RPC is on chain ${rpcChain}, expected ${CHAIN_ID}.`);
if ((await provider.getCode(TOKEN)) === '0x') die(`No contract at ${TOKEN}. Check KAZVO_TOKEN.`);
if ((await provider.getCode(MARKET)) === '0x') die(`No contract at ${MARKET}. Check MARKET_ADDRESS.`);
const token = new Contract(TOKEN, ['function symbol() view returns (string)', 'function decimals() view returns (uint8)', 'function totalSupply() view returns (uint256)'], provider);
const [symbol, decimals, supply] = await Promise.all([token.symbol(), token.decimals(), token.totalSupply()]);
await new Contract(MARKET, ['function serviceCount() view returns (uint256)'], provider).serviceCount().catch(() => die(`${MARKET} does not look like the Kazvo Market.`));
const amount = parseUnits(AMOUNT, decimals);
const args = [TOKEN, MARKET, amount, RETURN_AFTER, MAX_REFUNDS, MAX_LOCK_DAYS * 86400];
const balance = await provider.getBalance(wallet.address);
const factory = new ContractFactory(art.abi, art.bytecode, wallet);
const deployTx = await factory.getDeployTransaction(...args);
const gas = await provider.estimateGas({ ...deployTx, from: wallet.address });
const fee = await provider.getFeeData();
const cost = gas * (fee.maxFeePerGas || fee.gasPrice || 0n);
const pct = supply > 0n ? Number(amount * 1000000n / supply) / 10000 : 0;

console.log(`
Network    chain ${CHAIN_ID} via ${RPC}
Deployer   ${wallet.address}  (${formatEther(balance)} ETH)
Token      ${TOKEN}  (${symbol}, ${decimals} decimals)
Market     ${MARKET}
Contract   KazvoListingDeposit, no owner, settings fixed forever:
  deposit        ${formatUnits(amount, decimals)} ${symbol} per listing (${pct}% of supply)
  earned back    after ${RETURN_AFTER} on-time deliveries
  burnable       after more than ${MAX_REFUNDS} refunds
  quiet listing  can take it back after ${MAX_LOCK_DAYS} days
Gas        ${gas} units, at most ~${formatEther(cost)} ETH`);
if (balance < cost) die('Not enough ETH for gas on the deployer wallet.');
if (!SEND) { console.log('\nNothing was sent. Check the settings above, then run again with --send to deploy.\n'); process.exit(0); }

console.log('\nDeploying...');
const box = await factory.deploy(...args);
console.log(`tx         ${EXPLORER}/tx/${box.deploymentTransaction().hash}`);
await box.waitForDeployment();
const address = await box.getAddress();
const [t, m, a] = await Promise.all([box.token(), box.market(), box.amount()]);
if (t.toLowerCase() !== TOKEN.toLowerCase() || m.toLowerCase() !== MARKET.toLowerCase() || a !== amount) die('Deployed, but the settings read back wrong. Do not use this address.');
console.log(`✓ KazvoListingDeposit at ${address}\n  ${EXPLORER}/address/${address}`);

// Verify on Blockscout with the exact compiler input that produced the bytecode
const solc = createRequire(import.meta.url)('solc');
const input = {
  language: 'Solidity',
  sources: Object.fromEntries(['Base.sol', 'KazvoListingDeposit.sol'].map(f => [f, { content: fs.readFileSync(`contracts/${f}`, 'utf8') }])),
  settings: { evmVersion: 'paris', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } }
};
const inputFile = `kazvo-deposit-verify-${address}.json`;
fs.writeFileSync(inputFile, JSON.stringify(input));
const version = 'v' + solc.version().replace(/\.Emscripten.*$/, '');
const ctor = AbiCoder.defaultAbiCoder().encode(['address', 'address', 'uint256', 'uint64', 'uint64', 'uint64'], args).slice(2);
try {
  const form = new FormData();
  form.append('compiler_version', version);
  form.append('contract_name', 'KazvoListingDeposit');
  form.append('license_type', 'mit');
  form.append('autodetect_constructor_args', 'false');
  form.append('constructor_args', ctor);
  form.append('files[0]', new Blob([JSON.stringify(input)], { type: 'application/json' }), inputFile);
  const r = await fetch(`${EXPLORER}/api/v2/smart-contracts/${address}/verification/via/standard-input`, { method: 'POST', body: form });
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 200)}`);
  console.log(`✓ Verification sent to Blockscout. It usually shows as verified within a minute.`);
} catch (e) {
  console.log(`! Automatic verification did not go through (${e.message}).
  Verify by hand: ${EXPLORER}/address/${address}?tab=contract → Verify & publish → "Solidity (Standard JSON input)"
  Compiler ${version}, upload ${inputFile}, constructor args ${ctor}`);
}
console.log(`\nSend this address to wire up the listing deposit badge: ${address}\n`);
