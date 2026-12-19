// Lists your endpoint on the Kazvo market from the seller wallet, so the escrow pays that wallet.
// Usage: SELLER_KEY=0x... node scripts/list.mjs "Text stats" https://your-app.vercel.app/api/text-stats 2000 [120]
//   price is in 6 decimals (2000 = $0.002), the last number is the delivery deadline in seconds.
import { Contract, Wallet, JsonRpcProvider, formatUnits } from 'ethers';
const MARKET = process.env.MARKET_ADDRESS || '0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23';
const RPC = process.env.RPC_URL || 'https://rpc.mainnet.chain.robinhood.com';
const [name, endpoint, price, within = '120'] = process.argv.slice(2);
if (!process.env.SELLER_KEY || !name || !/^https:\/\//.test(endpoint || '') || !/^\d+$/.test(price || ''))
  { console.error('usage: SELLER_KEY=0x... node scripts/list.mjs "Name" https://your-app/api/path 2000 [120]'); process.exit(1); }
const w = new Wallet(process.env.SELLER_KEY, new JsonRpcProvider(RPC, 4663, { staticNetwork: true }));
const m = new Contract(MARKET, ['function listService(string,string,uint128,uint32) returns (uint256)',
  'event ServiceListed(uint256 indexed serviceId, address indexed seller, uint256 price)'], w);
console.log(`Listing "${name}" at $${formatUnits(price, 6)} a call from ${w.address}...`);
const rc = await (await m.listService(name, endpoint, BigInt(price), Number(within))).wait();
const ev = rc.logs.map(l => { try { return m.interface.parseLog(l); } catch { return null; } }).find(l => l?.name === 'ServiceListed');
console.log(`Listed as service #${ev.args.serviceId}: https://robinhoodchain.blockscout.com/tx/${rc.hash}`);
console.log('It now shows in https://www.kazvo.xyz/app and in /api/services.');
