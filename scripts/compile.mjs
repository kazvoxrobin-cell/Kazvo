import fs from 'node:fs';
import { createRequire } from 'node:module';
const solc = createRequire(import.meta.url)('solc');
const sources = Object.fromEntries(fs.readdirSync('contracts').filter(f => f.endsWith('.sol'))
  .map(f => [f, { content: fs.readFileSync(`contracts/${f}`, 'utf8') }]));
const out = JSON.parse(solc.compile(JSON.stringify({
  language: 'Solidity', sources,
  settings: { evmVersion: 'paris', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } }
})));
const errors = (out.errors || []).filter(e => e.severity === 'error');
for (const e of out.errors || []) console.log(e.formattedMessage);
if (errors.length) process.exit(1);
const artifacts = {};
for (const file of Object.values(out.contracts)) for (const [name, c] of Object.entries(file))
  if (c.evm.bytecode.object) artifacts[name] = { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object };
fs.writeFileSync('public/artifacts.json', JSON.stringify(artifacts));
fs.mkdirSync('public/vendor', { recursive: true });
fs.copyFileSync('node_modules/ethers/dist/ethers.min.js', 'public/vendor/ethers.min.js');
fs.mkdirSync('public/sdk', { recursive: true });
fs.copyFileSync('lib/market.js', 'public/sdk/seller.mjs');
console.log('compiled', Object.keys(artifacts).join(', '));
