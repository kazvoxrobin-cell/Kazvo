import { Contract, Wallet, formatUnits } from 'ethers';
import { provider } from '../../lib/market.js';
// Moves the credits the demo services earned from the seller wallet to the owner's wallet (PAYOUT_ADDRESS).
// The destination is fixed on the server, so calling this can only ever pay the owner.
const CREDIT = process.env.CREDIT_ADDRESS || '0x5b151A3529C26aD5d1fFCABEDf2cA45Aa1c7B5F9';
const MIN = 10_000n; // $0.01, so nobody can make the wallet spend gas on dust
export default async (req, res) => {
  try {
    const to = process.env.PAYOUT_ADDRESS;
    if (!process.env.SELLER_KEY || !to) return res.status(503).json({ error: 'not_configured' });
    const w = new Wallet(process.env.SELLER_KEY, provider());
    const c = new Contract(CREDIT, ['function balanceOf(address) view returns (uint256)', 'function transfer(address,uint256) returns (bool)'], w);
    const bal = await c.balanceOf(w.address);
    const info = { seller: w.address, payoutTo: to, earned: formatUnits(bal, 6), minimum: formatUnits(MIN, 6) };
    if (req.query.go !== '1') return res.json({ ...info, next: bal >= MIN ? 'call again with ?go=1 to send it' : 'nothing to send yet' });
    if (bal < MIN) return res.json({ ...info, sent: '0' });
    const rc = await (await c.transfer(to, bal)).wait();
    res.json({ ...info, sent: formatUnits(bal, 6), tx: rc.hash });
  } catch (e) { console.error(e); res.status(502).json({ error: e.shortMessage || 'failed' }); }
};
