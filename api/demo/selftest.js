import { run as txExplain } from './tx-explain.js';
import { run as tokenHolders } from './token-holders.js';
import { run as contractCheck } from './contract-check.js';
import { run as walletActivity } from './wallet-activity.js';
import { run as tokenSafety } from './token-safety.js';
import { run as approvalCheck } from './approval-check.js';
// Operator check of the newest services without paying for a call. Needs the SELFTEST_TOKEN header.
const RUN = { 'tx-explain': txExplain, 'token-holders': tokenHolders, 'contract-check': contractCheck, 'wallet-activity': walletActivity, 'token-safety': tokenSafety, 'approval-check': approvalCheck };
export default async (req, res) => {
  const t = process.env.SELFTEST_TOKEN;
  if (!t || (req.headers['x-selftest'] || req.query.t) !== t) return res.status(404).json({ error: 'not_found' });
  const f = RUN[req.query.name]; if (!f) return res.status(400).json({ error: 'name', names: Object.keys(RUN) });
  const s = Date.now();
  try { res.json({ ms: Date.now() - s, result: await f(JSON.parse(req.query.input || '{}')) }); }
  catch (e) { res.status(e.status || 500).json({ error: String(e.message || e) }); }
};
