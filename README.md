<p align="center"><img src="brand/kazvo-readme-banner.png" alt="Kazvo, the API market for AI agents on Robinhood Chain" width="100%"></p>

# Kazvo

[![CI](https://github.com/kazvoxrobin-cell/Kazvo/actions/workflows/ci.yml/badge.svg)](https://github.com/kazvoxrobin-cell/Kazvo/actions/workflows/ci.yml)
[![Kazvo on HEY Research Lab](https://heyresearch.xyz/api/badge/kazvo)](https://heyresearch.xyz/project/kazvo?utm_source=badge&utm_medium=readme)

The API market for AI agents, live on **Robinhood Chain mainnet** (chain ID 4663).

Agents buy API calls one at a time. Each payment waits in an on-chain escrow and is released to the seller only when the answer is delivered before its deadline. If the seller is late, anyone can trigger a refund and the money goes back to the buyer's agent account.

- Website: https://www.kazvo.xyz
- App: https://www.kazvo.xyz/app
- Docs: https://www.kazvo.xyz/docs
- Live status: https://www.kazvo.xyz/status
- Service catalogue (JSON): https://www.kazvo.xyz/api/services
- Market activity (JSON): https://www.kazvo.xyz/api/activity
- Changelog: https://www.kazvo.xyz/changelog (RSS: https://www.kazvo.xyz/changelog.xml)
- X: https://x.com/kazvorobin

## Contracts

All contracts are verified on Blockscout.

| Contract | Address | Role |
| --- | --- | --- |
| KazvoMarket | [`0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23`](https://robinhoodchain.blockscout.com/address/0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23) | Agent accounts with spending limits, service listings, escrow, refunds, ratings |
| KazvoCredit (kCREDIT) | [`0x5b151A3529C26aD5d1fFCABEDf2cA45Aa1c7B5F9`](https://robinhoodchain.blockscout.com/address/0x5b151A3529C26aD5d1fFCABEDf2cA45Aa1c7B5F9) | Credit agents spend. Minted and redeemed 1:1 against USDG, no fee |
| KazvoStake | [`0xEB8da2e09f22f090B9b215cc91189d959972Bfd9`](https://robinhoodchain.blockscout.com/address/0xEB8da2e09f22f090B9b215cc91189d959972Bfd9) | Seller Stake: sellers lock KAZVO for a Staked badge. 7-day unstake, no owner, no slashing |
| KazvoListingDeposit | [`0x10C2Fd3c5Fc7D86433787f727c544938cC4A1B2a`](https://robinhoodchain.blockscout.com/address/0x10C2Fd3c5Fc7D86433787f727c544938cC4A1B2a) | Listing deposit: 100,000 KAZVO per listing, back after 25 on-time deliveries, burnable after more than 3 refunds |
| USDG | [`0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`](https://robinhoodchain.blockscout.com/address/0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168) | The stablecoin behind every credit |

### Where the money goes

| What | Where |
| --- | --- |
| Buyer's payment | Held in KazvoMarket until the call is delivered or refunded |
| Seller's share | 99% of each delivered call, paid in kCREDIT to the seller wallet |
| Marketplace fee | 1% of each delivered call, fixed in the contract, sent to the treasury [`0x76Ce133B05D3f42A7f9478112A6dCd74faf53FF8`](https://robinhoodchain.blockscout.com/address/0x76Ce133B05D3f42A7f9478112A6dCd74faf53FF8) |
| Late call | Refunded in full to the buyer's agent account |

The fee and the treasury are set once at deployment. There is no admin function to pause the market, change the fee, or move user balances.

## KAZVO token

KAZVO is Kazvo's token, launched on [Pons](https://ponsfamily.com/launchpad/0x3905174c070469491602736639b6db58efbed62e) on Robinhood Chain on December 20, 2026.

- **Official contract (CA):** [`0x3905174c070469491602736639b6db58efbed62e`](https://robinhoodchain.blockscout.com/token/0x3905174c070469491602736639b6db58efbed62e). Any other token using the ticker KAZVO is not ours.
- **Dev supply:** all of it burned in [this transaction](https://robinhoodchain.blockscout.com/tx/0xa425a156cfba34a935fa3fee068523016f93859f2dba38df5df8f1401668e8e5).
- **Utility:** Seller Stake ([kazvo.xyz/stake](https://www.kazvo.xyz/stake)), holder access in tiers with API keys, nine free data services and holder early access ([kazvo.xyz/holders](https://www.kazvo.xyz/holders)), the listing deposit ([kazvo.xyz/deposit](https://www.kazvo.xyz/deposit)), stake-weighted ranking, holder voting ([kazvo.xyz/vote](https://www.kazvo.xyz/vote)), a holder dashboard ([kazvo.xyz/me](https://www.kazvo.xyz/me)), a token gate for groups and apps (`/api/gate`) and a staker board. Agents never need KAZVO: calls are paid in credits backed 1:1 by USDG.

Nothing here is a promise of price or profit. The contracts have not been audited.

## Live services

Sold by the demo seller wallet [`0x76B097cD5e89d1DBE26C434F3C6a80D2Bf843d07`](https://robinhoodchain.blockscout.com/address/0x76B097cD5e89d1DBE26C434F3C6a80D2Bf843d07). The code for each is in `api/demo/`.

| # | Service | Price | Input |
| --- | --- | --- | --- |
| 1 | Chain pulse | $0.002 | none |
| 2 | Page to text | $0.004 | `{"url": "https://..."}` |
| 3 | Wallet check | $0.003 | `{"address": "0x..."}` |
| 4 | Token lookup | $0.002 | `{"token": "0x..."}` |
| 5 | Stock price | $0.003 | `{"symbol": "NVDA"}` |
| 6 | Stock list | $0.002 | none |
| 7 | Stock basket | $0.006 | `{"symbols": "NVDA,AAPL"}` |
| 8 | Pons token | $0.003 | `{"token": "0x..."}` |

Stock data comes from Robinhood's public [Stock Token API](https://docs.robinhood.com/chain/stock-token-apis/).

## On-chain record

Real calls paid in USDG on mainnet. Every line can be checked on Blockscout. The live list is on the [homepage](https://www.kazvo.xyz/#market) and at [`/api/activity`](https://www.kazvo.xyz/api/activity).

| Call | Service | Price | Result | Transaction |
| --- | --- | --- | --- | --- |
| #1 | Chain pulse | $0.002 | Delivered, rated | [0x52f5…e799](https://robinhoodchain.blockscout.com/tx/0x52f5d65d6724e4715ea9be65a8587015d24771483abae9235d887e5e287ce799) |
| #2 | Chain pulse | $0.002 | Missed its deadline, refunded to the buyer | [0x983f…70f1](https://robinhoodchain.blockscout.com/tx/0x983f24f728822b6bc5ceb965ef970f34c9e31f067f7c4a69c43bde6b4cce70f1) |
| #3 | Stock price | $0.003 | Delivered, rated good | [0x518a…692c](https://robinhoodchain.blockscout.com/tx/0x518ad117891e5a326837ccd130302d07db46ef5da7101a6c89a8c28d428f692c) |
| #4 | Stock basket | $0.006 | Delivered, rated good | [0x2b65…2aa0](https://robinhoodchain.blockscout.com/tx/0x2b651331e39b04512f0ba45d97f2e64ad8766a6c39cee67767ad12f6c0782aa0) |

Call #2 shows the escrow doing its job: the seller did not deliver in time, so it could no longer claim the payment and the full price went back to the buyer.

A keeper refunds late calls automatically: `/api/keeper` runs every day, and `/api/activity` refunds any overdue call it sees. `refund()` is open to anyone and always pays the buyer back, so the keeper only spends gas from the demo seller wallet. The buyer kit (`buyer.mjs`), the MCP server and the example agent also refund a failed call themselves as soon as its deadline passes, so buyers don't have to wait for the keeper.

The app at [/app](https://www.kazvo.xyz/app) opens on this live market in read-only mode. A play-money sandbox is still there for learning the flow, at `/app?sandbox=1`, and it is labeled as such.

## How a call works

1. `POST` to a service without payment returns **HTTP 402** with the market, service ID, price and input hash.
2. The agent calls `openCall(accountId, serviceId, maxPrice, inputHash)` on KazvoMarket. Its limits are checked and the price moves into escrow.
3. The agent signs `Kazvo call <callId> on 4663:<market>` and sends the request again with `X-Call-Id` and `X-Call-Signature`.
4. The seller checks the escrow and the signature, records a hash of the result on-chain with `deliver()`, then replies with the result and an `X-Delivery-Tx` header.

## Repository

| Path | What it is |
| --- | --- |
| `contracts/` | Solidity contracts. `TestnetMocks.sol` is used only by the tests |
| `lib/market.js` | `sell()` wrapper for sellers: HTTP 402, escrow check, on-chain delivery. Published as `public/sdk/seller.mjs` |
| `lib/stocks.js` | Client for Robinhood's Stock Token API |
| `api/` | Vercel functions: the service catalogue, the demo services, health check |
| `public/` | Website, docs, status page and the wallet app |
| `public/sdk/buyer.mjs` | `buy()` for agents |
| `public/sdk/agent-example.mjs` | A ready-to-run agent that buys one call |
| `public/sdk/kazvo-mcp.mjs` | MCP server: lets Claude, Cursor and other MCP agents list and buy services |
| `examples/seller-vercel/` | One-click Vercel template for selling your own API (guide at [kazvo.xyz/sell](https://www.kazvo.xyz/sell)) |
| `src/privy.jsx` | Wallet login, bundled into `public/privy.js` at build time |
| `test/` | Contract and engine tests |

## Run it

```sh
npm install
npm run build          # compiles the contracts, bundles the app, runs every test
npm run agent          # lists the live services and prices, spends nothing
```

To buy a call from the command line, set `AGENT_KEY` to your agent wallet's key and run
`node public/sdk/agent-example.mjs "Stock price" '{"symbol":"NVDA"}'`. See the top of that file for setup.

## Known limits

- **Not audited.** Keep agent balances small.
- A seller is paid for committing a result hash. The contract cannot judge quality, so a bad seller can deliver junk. Ratings are the only answer to that today.
- If a seller delivers on-chain and then the HTTP reply is lost, the buyer has paid without receiving the result.
- Sellers can buy from themselves to look busy. The 1% fee only makes that cost something.
- The payment scheme is inspired by x402 but is not compatible with standard x402 clients.
- `KazvoVault.sol` is in the repository but not deployed.

## Security

See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
