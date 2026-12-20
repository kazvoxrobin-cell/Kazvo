// Deploy KazvoStake to Robinhood Chain from the terminal.
//
//   npm install
//   npm run compile
//   DEPLOYER_KEY=0x... node scripts/deploy-stake.mjs            (shows what will happen, sends nothing)
//   DEPLOYER_KEY=0x... node scripts/deploy-stake.mjs --send     (deploys, then verifies on Blockscout)
//
// The deployer gets no special rights: KazvoStake has no owner. Use a wallet with a little ETH.
// Never paste a private key into a file that gets committed, a website or a chat.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { JsonRpcProvider, Wallet, ContractFactory, Contract, formatEther, AbiCoder } from 'ethers';

const RPC = process.env.RPC_URL || 'https://rpc.mainnet.chain.robinhood.com';
const CHAIN_ID = Number(process.env.CHAIN_ID || 4663);
const EXPLORER = process.env.EXPLORER || 'https://robinhoodchain.blockscout.com';
const TOKEN = process.env.KAZVO_TOKEN || '0x3905174c070469491602736639b6db58efbed62e';
const SEND = process.argv.includes('--send');

const die = m => { console.error('\n✗ ' + m + '\n'); process.exit(1); };
if (!process.env.DEPLOYER_KEY) die('Set DEPLOYER_KEY to the private key of the wallet that pays the gas.');
if (!fs.existsSync('public/artifacts.json')) die('Run "npm run compile" first.');
const art = JSON.parse(fs.readFileSync('public/artifacts.json', 'utf8')).KazvoStake;
if (!art) die('KazvoStake is missing from public/artifacts.json. Run "npm run compile" on the kazvo-stake branch.');

const provider = new JsonRpcProvider(RPC, CHAIN_ID, { staticNetwork: true });
const wallet = new Wallet(process.env.DEPLOYER_KEY, provider);

// Checks before spending anything
const rpcChain = Number(await provider.send('eth_chainId', []).catch(e => die(`Cannot reach ${RPC}: ${e.message}`)));
if (rpcChain !== CHAIN_ID) die(`RPC is on chain ${rpcChain}, expected ${CHAIN_ID}.`);
if ((await provider.getCode(TOKEN)) === '0x') die(`No contract at ${TOKEN} on chain ${CHAIN_ID}. Check KAZVO_TOKEN.`);
const token = new Contract(TOKEN, ['function symbol() view returns (string)', 'function decimals() view returns (uint8)'], provider);
const [symbol, decimals] = await Promise.all([token.symbol().catch(() => '?'), token.decimals().catch(() => '?')]);
const balance = await provider.getBalance(wallet.address);
const factory = new ContractFactory(art.abi, art.bytecode, wallet);
const deployTx = await factory.getDeployTransaction(TOKEN);
const gas = await provider.estimateGas({ ...deployTx, from: wallet.address });
const fee = await provider.getFeeData();
const cost = gas * (fee.maxFeePerGas || fee.gasPrice || 0n);

console.log(`
Network    chain ${CHAIN_ID} via ${RPC}
Deployer   ${wallet.address}  (${formatEther(balance)} ETH)
Token      ${TOKEN}  (${symbol}, ${decimals} decimals)
Contract   KazvoStake, 7-day unstake, no owner
Gas        ${gas} units, at most ~${formatEther(cost)} ETH`);
if (balance < cost) die('Not enough ETH for gas on the deployer wallet.');
if (!SEND) { console.log('\nNothing was sent. Run again with --send to deploy.\n'); process.exit(0); }

console.log('\nDeploying...');
const stake = await factory.deploy(TOKEN);
console.log(`tx         ${EXPLORER}/tx/${stake.deploymentTransaction().hash}`);
await stake.waitForDeployment();
const address = await stake.getAddress();
if ((await stake.token()).toLowerCase() !== TOKEN.toLowerCase()) die('Deployed, but token() does not match. Do not use this address.');
console.log(`✓ KazvoStake at ${address}\n  ${EXPLORER}/address/${address}`);

// Verify on Blockscout with the exact compiler input that produced the bytecode
const solc = createRequire(import.meta.url)('solc');
const input = {
  language: 'Solidity',
  sources: Object.fromEntries(['Base.sol', 'KazvoStake.sol'].map(f => [f, { content: fs.readFileSync(`contracts/${f}`, 'utf8') }])),
  settings: { evmVersion: 'paris', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } }
};
const inputFile = `kazvo-stake-verify-${address}.json`;
fs.writeFileSync(inputFile, JSON.stringify(input));
const version = 'v' + solc.version().replace(/\.Emscripten.*$/, '');
const args = AbiCoder.defaultAbiCoder().encode(['address'], [TOKEN]).slice(2);
try {
  const form = new FormData();
  form.append('compiler_version', version);
  form.append('contract_name', 'KazvoStake');
  form.append('license_type', 'mit');
  form.append('autodetect_constructor_args', 'false');
  form.append('constructor_args', args);
  form.append('files[0]', new Blob([JSON.stringify(input)], { type: 'application/json' }), inputFile);
  const r = await fetch(`${EXPLORER}/api/v2/smart-contracts/${address}/verification/via/standard-input`, { method: 'POST', body: form });
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 200)}`);
  console.log(`✓ Verification sent to Blockscout. It usually shows as verified within a minute.`);
} catch (e) {
  console.log(`! Automatic verification did not go through (${e.message}).
  Verify by hand: ${EXPLORER}/address/${address}?tab=contract → Verify & publish → "Solidity (Standard JSON input)"
  Compiler ${version}, upload ${inputFile}, constructor args ${args}`);
}
console.log(`\nSend this address to wire up the "Staked seller" badge: ${address}\n`);
