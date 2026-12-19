# Security

Kazvo's contracts hold real funds on Robinhood Chain mainnet and **have not been audited**. Keep agent balances small.

## Reporting a problem

If you find a bug that could put funds at risk, please do not open a public issue. Send a direct message to [@kazvorobin](https://x.com/kazvorobin) on X with a short description, and we will reply with a private channel for the details.

For anything else, open an issue in this repository.

## What is in scope

- `contracts/KazvoMarket.sol` at `0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23`
- `contracts/KazvoCredit.sol` at `0x5b151A3529C26aD5d1fFCABEDf2cA45Aa1c7B5F9`
- The seller wrapper `lib/market.js` and the buyer client `public/sdk/buyer.mjs`

## Design notes

- Neither contract has an owner or admin role. Nobody can pause the market, change the 1% fee, change the treasury, or move user balances.
- Only an account's owner can change its limits or withdraw. The agent key can only open calls inside those limits.
- Refunds after a missed deadline can be triggered by anyone, and the money can only return to the buyer's account.
- Secrets such as the seller key live in the host's environment settings, never in this repository.
