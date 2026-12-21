// Demo engine: same rules as the contracts, kept in memory. Amounts are micro-dollars (1e6 = $1).
export const usd = n => Math.round(n * 1e6);
const need = (ok, why) => { if (!ok) throw new Error(why); };
export const SAMPLE = [
  ['Chain pulse', 'Latest block, gas and load', 0.002], ['Page to text', 'Any URL as clean markdown', 0.004],
  ['Wallet check', 'Age, activity and risk flags', 0.012], ['Contract summary', 'What a contract can do, in plain words', 0.03],
  ['Translate', '40 languages, keeps formatting', 0.006], ['Chart maker', 'Rows in, PNG out', 0.015]
];
/** `list` lets a page simulate the services that are really listed, as [name, about, dollars]. */
export function createDemo(now = () => Math.floor(Date.now() / 1000), list = SAMPLE) {
  const s = {
    mode: 'demo', usdg: usd(1000), credit: 0, account: null, calls: [], principal: 0, earned: 0, me: 'you',
    services: list.map(([name, about, p], i) => ({ id: i + 1, name, about, price: usd(p), active: true, seller: 'sample', deliverWithin: 120, delivered: 0, refunded: 0, good: 0, bad: 0, volume: 0 }))
  };
  const call = id => { const c = s.calls.find(c => c.id === +id); need(c, 'NO_CALL'); return c; };
  const svc = id => { const v = s.services.find(v => v.id === +id); need(v, 'SERVICE_OFF'); return v; };
  const amt = a => need(Number.isSafeInteger(a) && a > 0, 'BAD_AMOUNT');
  return {
    async state() { const x = structuredClone(s); x.accounts = x.account ? [{ id: 1, name: x.account.name, balance: x.account.balance, paused: x.account.paused }] : []; x.history = x.calls.filter(c => c.mine); x.gas = true; x.madeCall = x.history.length > 0; return x; },
    selectAccount() {},
    // Sandbox only: a random-looking address, no real key behind it.
    newKey() { const h = [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join(''); return { address: '0x' + h, privateKey: null }; },
    async openAccount(name, agentKey, perCall, dailyCap) {
      need(!s.account, 'ALREADY_OPEN');
      s.account = { id: 1, name, agentKey, balance: 0, perCall, dailyCap, spent: 0, day: 0, paused: false, allowlistOnly: false, allowed: [] };
    },
    async setRules(r) { need(s.account, 'NO_ACCOUNT'); for (const k of ['agentKey', 'perCall', 'dailyCap', 'paused', 'allowlistOnly']) if (k in r) s.account[k] = r[k]; },
    async setAllowed(id, ok) { const a = s.account; need(a, 'NO_ACCOUNT'); a.allowed = a.allowed.filter(x => x !== +id); if (ok) a.allowed.push(+id); },
    async mint(a) { amt(a); need(s.usdg >= a, 'LOW_USDG'); s.usdg -= a; s.credit += a; },
    async redeem(a) { amt(a); need(s.credit >= a, 'LOW_CREDIT'); s.credit -= a; s.usdg += a; },
    async fund(a) { amt(a); need(s.account, 'NO_ACCOUNT'); need(s.credit >= a, 'LOW_CREDIT'); s.credit -= a; s.account.balance += a; },
    async withdraw(a) { amt(a); need(s.account?.balance >= a, 'LOW_BALANCE'); s.account.balance -= a; s.credit += a; },
    async updateService(id, endpoint, price, active) { const v = svc(id); need(v.seller === 'you', 'NOT_SELLER'); amt(price); Object.assign(v, { endpoint, about: endpoint, price, active }); },
    async listService(name, endpoint, price, deliverWithin) {
      amt(price); need(deliverWithin >= 60 && deliverWithin <= 604800, 'BAD_WINDOW');
      s.services.push({ id: s.services.length + 1, name, about: endpoint, endpoint, price, active: true, seller: 'you', deliverWithin, delivered: 0, refunded: 0, good: 0, bad: 0, volume: 0 });
    },
    async openCall(serviceId, maxPrice) {
      const a = s.account, v = svc(serviceId), day = Math.floor(now() / 86400);
      need(a, 'NO_ACCOUNT'); need(!a.paused, 'PAUSED'); need(v.active, 'SERVICE_OFF');
      need(!a.allowlistOnly || a.allowed.includes(v.id), 'NOT_ALLOWED');
      need(v.price <= maxPrice, 'PRICE_MOVED'); need(v.price <= a.perCall, 'OVER_CALL_CAP');
      const spent = a.day === day ? a.spent : 0;
      need(spent + v.price <= a.dailyCap, 'OVER_DAILY_CAP'); need(a.balance >= v.price, 'LOW_BALANCE');
      a.day = day; a.spent = spent + v.price; a.balance -= v.price;
      const c = { id: s.calls.length + 1, serviceId: v.id, price: v.price, openedAt: now(), deliverBy: now() + v.deliverWithin, status: 'Open', rated: false, mine: true, selling: v.seller === 'you' };
      s.calls.unshift(c); return c.id;
    },
    async deliver(id) {
      const c = call(id), v = svc(c.serviceId); need(c.status === 'Open', 'NOT_OPEN'); need(now() <= c.deliverBy, 'TOO_LATE');
      c.status = 'Delivered'; v.delivered++; v.volume += c.price;
      const fee = Math.floor(c.price / 100); if (v.seller === 'you') s.credit += c.price - fee; return { paid: c.price - fee, fee };
    },
    async refund(id) { const c = call(id); need(c.status === 'Open', 'NOT_OPEN'); need(now() > c.deliverBy, 'TOO_EARLY'); c.status = 'Refunded'; s.account.balance += c.price; svc(c.serviceId).refunded++; },
    async rate(id, good) { const c = call(id); need(c.status === 'Delivered' && !c.rated, 'NOT_RATEABLE'); c.rated = true; svc(c.serviceId)[good ? 'good' : 'bad']++; },
    async deposit(a) { amt(a); need(s.usdg >= a, 'LOW_USDG'); s.usdg -= a; s.principal += a; },
    async exit(a) { amt(a); need(a <= s.principal, 'BAD_AMOUNT'); s.principal -= a; s.usdg += a; },
    async simulateYield() { need(s.principal > 0, 'NO_DEPOSIT'); s.earned += Math.max(1, Math.floor(s.principal / 100)); },
    async claim() { need(s.earned > 0, 'NO_YIELD'); s.credit += s.earned; s.earned = 0; }
  };
}
