import { market } from './market.js';
// Agent report: what one agent account on the Kazvo Market has done, read from the market contract.
// Free for KAZVO holders through /api/holder (service "agent-report"). Everything here is public chain data.
const STATUS = ['None', 'Open', 'Delivered', 'Refunded'];
const SCAN = 300;
const usd = v => Number(v) / 1e6;
export async function agentReport({ account } = {}) {
  const id = Number(account);
  if (!Number.isInteger(id) || id < 1) throw Object.assign(new Error('pass account: the agent account number, e.g. 3'), { status: 400 });
  const m = market();
  const a = await m.getAccount(id);
  if (/^0x0{40}$/i.test(a.owner)) throw Object.assign(new Error('no_such_account'), { status: 404 });
  const cc = Number(await m.callCount()), ids = Array.from({ length: Math.min(cc, SCAN) }, (_, i) => cc - i), raw = [];
  for (let i = 0; i < ids.length; i += 100) raw.push(...await Promise.all(ids.slice(i, i + 100).map(n => m.getCall(n))));
  const calls = raw.map((c, k) => ({ id: ids[k], accountId: Number(c.accountId), serviceId: Number(c.serviceId), price: c.price, openedAt: Number(c.openedAt), status: STATUS[Number(c.status)] })).filter(c => c.accountId === id);
  const names = {};
  await Promise.all([...new Set(calls.map(c => c.serviceId))].map(async s => { names[s] = (await m.getService(s)).name; }));
  const by = {};
  for (const c of calls) {
    const b = by[c.serviceId] ||= { serviceId: c.serviceId, name: names[c.serviceId], calls: 0, delivered: 0, refunded: 0, open: 0, paidUsd: 0 };
    b.calls++; b[c.status === 'Delivered' ? 'delivered' : c.status === 'Refunded' ? 'refunded' : 'open']++;
    if (c.status !== 'Refunded') b.paidUsd += usd(c.price);
  }
  const sc = Number(await m.serviceCount());
  const allowed = a.allowlistOnly ? (await Promise.all(Array.from({ length: Math.min(sc, 100) }, (_, i) => m.allowed(id, i + 1).then(ok => ok ? i + 1 : 0)))).filter(Boolean) : null;
  const day = Math.floor(Date.now() / 86400000);
  return {
    account: id, name: a.name, owner: a.owner, agentKey: a.agentKey, paused: a.paused, allowlistOnly: a.allowlistOnly, allowedServices: allowed,
    balanceUsd: usd(a.balance), perCallCapUsd: usd(a.perCall), dailyCapUsd: usd(a.dailyCap), spentTodayUsd: Number(a.day) === day ? usd(a.spent) : 0,
    scannedCalls: ids.length, calls: calls.length, delivered: calls.filter(c => c.status === 'Delivered').length, refunded: calls.filter(c => c.status === 'Refunded').length,
    paidUsd: +calls.filter(c => c.status !== 'Refunded').reduce((t, c) => t + usd(c.price), 0).toFixed(6),
    byService: Object.values(by).sort((x, y) => y.calls - x.calls).map(b => ({ ...b, paidUsd: +b.paidUsd.toFixed(6) })),
    latest: calls.slice(0, 10).map(c => ({ id: c.id, serviceId: c.serviceId, service: names[c.serviceId], status: c.status === 'Open' ? 'Waiting' : c.status, priceUsd: usd(c.price), openedAt: new Date(c.openedAt * 1000).toISOString() }))
  };
}
