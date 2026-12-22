import { lookup } from '../api/demo/pons-token.js';
import { latest } from '../api/demo/pons-launches.js';
import { run as stockPrice } from '../api/demo/stock-price.js';
import { run as stockList } from '../api/demo/stock-list.js';
import { run as stockBasket } from '../api/demo/stock-basket.js';
import { run as walletCheck } from '../api/demo/wallet-check.js';
import { run as tokenLookup } from '../api/demo/token-lookup.js';
import { run as chainPulse } from '../api/demo/chain-pulse.js';
import { run as tokenBurns } from '../api/demo/token-burns.js';
import { agentReport } from './agentreport.js';
// Services KAZVO holders can call free from their daily quota, through /api/holder.
// earlyUntil: holder early access. The service is free for holders only until then, and opens to every
// agent as a paid listing on the market afterwards.
export const FREE = {
  'pons-token': { run: ({ token } = {}) => lookup(token), about: 'Price, market cap, curve progress and holders of a Pons token', input: { token: '0x...' } },
  'pons-launches': { run: (i = {}) => latest(i), about: 'Newest Pons launches', input: { type: 'all', limit: 10 } },
  'token-burns': { run: tokenBurns, about: 'How much of any token is burned (0x...dEaD and zero address)', input: { token: '0x...' }, earlyUntil: '2026-12-28T15:00:00Z' },
  'stock-price': { run: stockPrice, about: 'Live price of a Robinhood stock token', input: { symbol: 'NVDA' } },
  'stock-basket': { run: stockBasket, about: 'Prices for several stock tokens at once', input: { symbols: 'NVDA,AAPL' } },
  'stock-list': { run: stockList, about: 'Every Robinhood stock token on the chain', input: {} },
  'wallet-check': { run: walletCheck, about: 'ETH and USDG balance, activity and type of an address', input: { address: '0x...' } },
  'token-lookup': { run: tokenLookup, about: 'Name, symbol, decimals and supply of any ERC-20', input: { token: '0x...' } },
  'agent-report': { run: agentReport, about: 'What one agent account has done: balance, caps, spend by service, latest calls', input: { account: 1 } },
  'chain-pulse': { run: chainPulse, about: 'Latest block, gas and load on Robinhood Chain', input: {} }
};
export const early = name => { const u = FREE[name]?.earlyUntil; return u && Date.now() < Date.parse(u) ? u : null; };
export const catalogue = () => Object.entries(FREE).map(([id, s]) => ({ id, about: s.about, input: s.input, earlyAccessUntil: early(id) }));
