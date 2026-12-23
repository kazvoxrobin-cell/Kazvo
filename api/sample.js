import { market } from '../lib/market.js';
import { kvGet, kvSet } from '../lib/quota.js';
import { run as chainPulse } from './demo/chain-pulse.js';
import { run as pageToText } from './demo/page-to-text.js';
import { run as walletCheck } from './demo/wallet-check.js';
import { run as tokenLookup } from './demo/token-lookup.js';
import { run as stockPrice } from './demo/stock-price.js';
import { run as stockList } from './demo/stock-list.js';
import { run as stockBasket } from './demo/stock-basket.js';
import { lookup as ponsToken } from './demo/pons-token.js';
import { latest as ponsLaunches } from './demo/pons-launches.js';
import { run as tokenBurns } from './demo/token-burns.js';
import { run as txExplain } from './demo/tx-explain.js';
import { run as tokenHolders } from './demo/token-holders.js';
import { run as contractCheck } from './demo/contract-check.js';
import { run as walletActivity } from './demo/wallet-activity.js';
import { run as tokenSafety } from './demo/token-safety.js';
import { run as approvalCheck } from './demo/approval-check.js';
// A sample answer for each API Kazvo sells itself (/api/demo/...), so people can see what they would buy.
// The input is fixed per API and the answer is kept for 6 hours, so this never serves free custom lookups.
const KAZVO = '0x3905174c070469491602736639b6db58efbed62e', MARKET = '0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23';
const S = {
  'chain-pulse': [chainPulse, {}], 'page-to-text': [pageToText, { url: 'https://example.com' }], 'wallet-check': [walletCheck, { address: MARKET }],
  'token-lookup': [tokenLookup, { token: KAZVO }], 'stock-price': [stockPrice, { symbol: 'NVDA' }], 'stock-list': [stockList, {}],
  'stock-basket': [stockBasket, { symbols: 'NVDA,AAPL,TSLA' }], 'pons-token': [i => ponsToken(i.token), { token: KAZVO }], 'pons-launches': [ponsLaunches, { limit: 3 }],
  'token-burns': [tokenBurns, { token: KAZVO }], 'tx-explain': [txExplain, { tx: '0x32bd50b1508057c973406949490df72fa79d8bf238685ab7f6c7cee40b4e3dd8' }],
  'token-holders': [tokenHolders, { token: KAZVO }], 'contract-check': [contractCheck, { address: MARKET }],
  'wallet-activity': [walletActivity, { address: '0x76B097cD5e89d1DBE26C434F3C6a80D2Bf843d07' }], 'token-safety': [tokenSafety, { token: KAZVO }], 'approval-check': [approvalCheck, { address: '0x76Ce133B05D3f42A7f9478112A6dCd74faf53FF8' }]
};
const cut = v => { const s = JSON.stringify(v); return s.length > 6000 ? JSON.parse(JSON.stringify(v, (k, x) => typeof x === 'string' && x.length > 400 ? x.slice(0, 400) + '…' : Array.isArray(x) && x.length > 5 ? x.slice(0, 5) : x)) : v; };
export default async (req, res) => {
  try {
    const id = Number((req.query || {}).service);
    const m = market();
    if (!(id >= 1 && id <= Number(await m.serviceCount()))) return res.status(404).json({ error: 'no_such_service' });
    const s = await m.getService(id), path = (() => { try { return new URL(s.endpoint); } catch { return null; } })();
    const name = path && /(^|\.)kazvo\.xyz$/.test(path.hostname) && path.pathname.startsWith('/api/demo/') ? path.pathname.slice(10) : null;
    if (!name || !S[name]) return res.status(404).json({ error: 'no_sample', why: 'Samples exist for the APIs Kazvo sells itself.' });
    const key = 'sample:' + name;
    let hit = await kvGet(key).catch(() => null);
    if (hit) hit = JSON.parse(hit);
    else {
      const [run, input] = S[name];
      hit = { input, output: cut(await run(input)), at: new Date().toISOString() };
      await kvSet(key, JSON.stringify(hit), 21600).catch(() => {});
    }
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=21600');
    res.json({ serviceId: id, name: s.name, sample: true, ...hit });
  } catch (e) { console.error(e); res.status(502).json({ error: 'sample_failed' }); }
};
