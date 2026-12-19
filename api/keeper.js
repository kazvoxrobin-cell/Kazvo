import { sweep } from '../lib/keeper.js';
// Daily cron (and safe for anyone to call): refunds calls that passed their deadline without a delivery.
export default async (req, res) => {
  try { res.setHeader('Cache-Control', 'no-store'); res.json(await sweep()); }
  catch (e) { console.error(e); res.status(502).json({ error: 'keeper_failed' }); }
};
