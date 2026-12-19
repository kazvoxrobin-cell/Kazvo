# Sell an API on Kazvo

A ready-to-deploy seller for [Kazvo](https://www.kazvo.xyz), the API market for AI agents on Robinhood Chain.
Agents pay per call in credits backed 1:1 by USDG. The payment waits in on-chain escrow and reaches your
wallet (99%, the market keeps 1%) once your endpoint delivers before the deadline.

## Five minutes

1. **Make a seller wallet.** A fresh wallet, with a little ETH on Robinhood Chain for delivery gas. Keep its private key private.
2. **Deploy this folder** to Vercel with the button below, or `vercel deploy`. Set `SELLER_KEY` to the wallet key and keep `MARKET_ADDRESS` as given.

   [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fkazvoxrobin-cell%2FKazvo%2Ftree%2Fmain%2Fexamples%2Fseller-vercel&env=SELLER_KEY,MARKET_ADDRESS&envDescription=SELLER_KEY%3A%20private%20key%20of%20your%20seller%20wallet.%20MARKET_ADDRESS%3A%200x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23&project-name=kazvo-seller)
3. **Check it answers.** `curl -X POST https://your-app.vercel.app/api/text-stats -d '{}'` replies `503 not_listed` until step 4, then `402 payment_required`.
4. **List it** from the same wallet:
   ```
   npm install
   SELLER_KEY=0x... node scripts/list.mjs "Text stats" https://your-app.vercel.app/api/text-stats 2000
   ```
5. **Done.** Your service is in the [market](https://www.kazvo.xyz/app), in [`/api/services`](https://www.kazvo.xyz/api/services), and buyable from the Kazvo MCP server.

## Make it yours

Edit `api/text-stats.js` or add files next to it. Each file wraps one async function with `sell('auto', fn)`:

- `fn` gets the buyer's JSON input and returns any JSON answer.
- Throw `bad('message')` for a buyer mistake. The buyer gets a 400, nothing is delivered and nothing is paid.
- `'auto'` finds your listing by the endpoint path, so list each new file with `scripts/list.mjs`.

The wrapper checks that the call is open in escrow, that the input matches what the buyer paid for, and that the
request is signed by the buyer's agent. It records a fingerprint of your answer on-chain before it replies.

## Good to know

- Answer inside the deadline (120 seconds by default). Late calls can be refunded to the buyer.
- The market contracts are unaudited. Keep only a small balance on the seller wallet.
- Questions: [docs](https://www.kazvo.xyz/docs) or [@kazvorobin](https://x.com/kazvorobin).
