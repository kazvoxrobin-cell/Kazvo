// Same interface as engine.js, backed by the deployed contracts and the user's wallet.
const STATUS = ['None', 'Open', 'Delivered', 'Refunded'];
const n = Number;
export async function loadConfig() {
  const base = await (await fetch('/config.json')).json();
  if (base.market) return base;
  try { return { ...base, ...JSON.parse(localStorage.getItem('kazvo.config') || '{}') }; } catch { return base; }
}
async function injected(cfg, silent) {
  if (!window.ethereum) throw new Error('NO_WALLET');
  const hex = '0x' + cfg.chainId.toString(16);
  // Silent: reuse a wallet that already allowed this site, without asking anything.
  if (silent) { const a = await window.ethereum.request({ method: 'eth_accounts' }); if (!a?.length) throw new Error('NOT_SIGNED_IN'); return window.ethereum; }
  await window.ethereum.request({ method: 'eth_requestAccounts' });
  try { await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }); }
  catch (e) {
    if (e.code === 4001) throw e;
    await window.ethereum.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: cfg.name || 'Robinhood Chain', rpcUrls: [cfg.rpc], blockExplorerUrls: [cfg.explorer], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 } }] });
  }
  return window.ethereum;
}
// Privy first (works on phones and with email login); the browser wallet is the fallback if Privy cannot load.
async function pickProvider(cfg, silent) {
  if (cfg.privyAppId) {
    try { return (await (await import('/privy.js')).connect(cfg, { silent })).provider; }
    catch (e) { if (!window.ethereum || /LOGIN_CLOSED|WRONG_NETWORK|rejected/i.test(String(e?.message))) throw e; console.warn('Privy unavailable, using browser wallet', e); }
  }
  return injected(cfg, silent);
}
export async function connectWallet(cfg, { silent = false } = {}) {
  const E = await import('/vendor/ethers.min.js');
  const raw = await pickProvider(cfg, silent);
  const signer = await new E.BrowserProvider(raw).getSigner();
  if (n((await signer.provider.getNetwork()).chainId) !== cfg.chainId) throw new Error('WRONG_NETWORK');
  return { E, signer, me: await signer.getAddress() };
}
export async function createChain(cfg, opts = {}) {
  const { E, signer, me } = await connectWallet(cfg, opts);
  const A = await (await fetch('/artifacts.json')).json();
  // Contracts used for writes are bound to the relay too: go() only takes their address and encoding from
  // them and asks the wallet to sign and send. Any read on them (allowance, positions) then also goes through
  // the relay, never through the phone wallet ("Load failed").
  const rpc = new E.JsonRpcProvider(new URL('/api/rpc', location.origin).href, cfg.chainId, { staticNetwork: true });
  const at = (name, addr) => new E.Contract(addr, A[name].abi, rpc);
  const usdg = at('TestUSDG', cfg.usdg), credit = at('KazvoCredit', cfg.credit), market = at('KazvoMarket', cfg.market),
    vault = cfg.vault && at('KazvoVault', cfg.vault), strat = cfg.strategy && at('TestStrategy', cfg.strategy);
  // Reads go to the chain through this site, which is much faster than asking through a phone wallet.
  // If that fails, reads fall back to the wallet. Writes always go through the wallet.
  // Through this site's read-only relay (/api/rpc), which works from any phone browser.
  const view = (name, addr) => addr && new E.Contract(addr, A[name].abi, rpc);
  const rd = { usdg: view('TestUSDG', cfg.usdg), credit: view('KazvoCredit', cfg.credit), market: view('KazvoMarket', cfg.market), vault: view('KazvoVault', cfg.vault) };
  const wallet = { usdg, credit, market, vault };
  let direct = true;
  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
  const R = async f => { if (direct) { try { return await within(f(rd), 6000); } catch (e) { console.warn('site RPC read failed, using the wallet', e); direct = false; } } return f(wallet); };
  // Every write: check there is ETH for the network fee and simulate it through the site's relay first, so a
  // transaction that would fail says why in plain words, then send it from the wallet with a set gas limit
  // (some phone wallets fail with a vague error when they have to work out the gas themselves).
  const reasonOf = (c, e) => { try { const d = e?.data || e?.info?.error?.data; if (d) return c.interface.parseError(d)?.name || null; } catch {} const m = String(e?.reason || e?.shortMessage || ''); const k = m.match(/reverted:? "?([A-Z_]{3,})/); return e?.reason || (k && k[1]) || null; };
  const go = async (c, method, ...args) => {
    const to = await c.getAddress(), data = c.interface.encodeFunctionData(method, args);
    if ((await rpc.getBalance(me).catch(() => 1n)) === 0n) throw new Error('NO_GAS');
    let gas = null;
    try { gas = await rpc.estimateGas({ from: me, to, data }); }
    catch (e) {
      console.warn('estimateGas', e);
      const r = reasonOf(c, e); if (r) throw new Error(r);
      // Only a network hiccup is worth sending anyway; anything else means the chain would refuse it.
      if (!['NETWORK_ERROR', 'TIMEOUT', 'SERVER_ERROR'].includes(e?.code) && !/timeout|fetch|network/i.test(String(e?.message))) throw new Error('WOULD_REVERT');
    }
    // Hand the wallet a complete transaction and only ask it to sign and send. Everything else (gas, nonce
    // checks, waiting for the receipt) goes through the site's relay, because some phone wallets cannot read
    // the chain themselves ("Load failed").
    const hash = await signer.sendUncheckedTransaction({ to, data, gasLimit: gas ? gas * 13n / 10n : 600000n });
    const rc = await rpc.waitForTransaction(hash, 1, 180000);
    if (rc && rc.status === 0) throw new Error('REVERTED');
    return rc;
  };
  const spend = async (token, to, a) => { if (await token.allowance(me, to) < BigInt(a)) await go(token, 'approve', to, a); };
  const last = (total, max) => Array.from({ length: Math.min(total, max) }, (_, i) => total - i);
  // A wallet can own several agent accounts. All of them are found by reading the accounts (newest 300,
  // 100 per batch); the one picked in the Agent tab is remembered on this device.
  let accountId = 0, mine = [];
  const pickKey = 'kazvo-agent:' + me.toLowerCase();
  const saved = () => { try { return Number(localStorage.getItem(pickKey)) || 0; } catch { return 0; } };
  const pick = id => { accountId = id; try { localStorage.setItem(pickKey, String(id)); } catch {} };
  async function inBatches(ids, read) { const out = []; for (let i = 0; i < ids.length; i += 100) { const part = ids.slice(i, i + 100); out.push(...await R(k => Promise.all(part.map(id => read(k, id))))); } return out; }
  async function findAccounts() {
    const ids = last(n(await R(c => c.market.accountCount())), 300);
    const owners = await inBatches(ids, (k, id) => k.market.getAccount(id).then(a => a.owner));
    mine = ids.filter((_, i) => owners[i] === me);
    if (!mine.includes(accountId)) pick(mine.includes(saved()) ? saved() : mine[0] || 0);
  }
  const findAccount = async () => { if (!accountId) await findAccounts(); };
  return {
    me,
    async state() {
      await findAccounts();
      const [u, c, sc, cc, pos, y] = await R(k => Promise.all([k.usdg.balanceOf(me), k.credit.balanceOf(me), k.market.serviceCount(), k.market.callCount(), k.vault ? k.vault.positions(me) : { principal: 0 }, k.vault ? k.vault.claimable(me) : 0]));
      const ids = last(n(sc), 50).reverse();
      const services = (await R(k => Promise.all(ids.map(i => k.market.getService(i))))).map((s, i) => ({ id: ids[i], name: s.name, about: s.endpoint, endpoint: s.endpoint, price: n(s.price), active: s.active,
        seller: s.seller === me ? 'you' : s.seller, deliverWithin: n(s.deliverWithin), delivered: n(s.delivered), refunded: n(s.refunded), good: n(s.good), bad: n(s.bad), volume: n(s.volume) }));
      // Stake, deposit and rank come from the site's catalogue; the sell tab shows them for your own listings.
      const extra = await fetch('/api/services').then(r => r.json()).catch(() => null);
      const ex = new Map((extra?.services || []).map(x => [x.id, x]));
      for (const s of services) { const x = ex.get(s.id); if (x) Object.assign(s, { staked: x.staked, sellerStake: x.sellerStake, deposit: x.deposit, rankScore: x.rankScore, stakeBoost: x.stakeBoost, featured: x.featured, sellerTier: x.sellerTier }); }
      const mineSvc = new Set(services.filter(s => s.seller === 'you').map(s => s.id));
      // The newest 300 calls: enough for every agent's history and the Calls tab.
      const cids = last(n(cc), 300), mineSet = new Set(mine);
      const all = (await inBatches(cids, (k, i) => k.market.getCall(i))).map((x, i) => ({ id: cids[i], accountId: n(x.accountId), serviceId: n(x.serviceId), price: n(x.price), openedAt: n(x.openedAt), deliverBy: n(x.deliverBy), status: STATUS[n(x.status)], rated: x.rated,
        mine: mineSet.has(n(x.accountId)), selling: mineSvc.has(n(x.serviceId)) }));
      const calls = all.filter(x => x.mine || x.selling).slice(0, 50);
      const history = all.filter(x => accountId && x.accountId === accountId);
      const accounts = (await inBatches(mine, (k, id) => k.market.getAccount(id))).map((a, i) => ({ id: mine[i], name: a.name, balance: n(a.balance), paused: a.paused }));
      let account = null;
      if (accountId) {
        const a = await R(k => k.market.getAccount(accountId)), today = Math.floor(Date.now() / 864e5);
        // The per-service allowlist only matters when it is switched on, so skip those reads otherwise.
        const ok = a.allowlistOnly ? await R(k => Promise.all(ids.map(i => k.market.allowed(accountId, i)))) : ids.map(() => false);
        account = { id: accountId, name: a.name, agentKey: a.agentKey, balance: n(a.balance), perCall: n(a.perCall), dailyCap: n(a.dailyCap), spent: n(a.day) === today ? n(a.spent) : 0, paused: a.paused, allowlistOnly: a.allowlistOnly, allowed: ids.filter((_, i) => ok[i]) };
      }
      // For the getting-started guide: does the wallet have gas, and has any of its agents bought a call yet.
      const eth = await rpc.getBalance(me).catch(() => null);
      return { mode: 'chain', vault: !!vault, me, usdg: n(u), credit: n(c), services, calls, history, accounts, account, principal: n(pos.principal), earned: n(y),
        gas: eth == null ? null : eth > 0n, madeCall: all.some(x => x.mine) };
    },
    async openAccount(name, key, per, day) {
      if (!E.isAddress(key)) throw new Error('BAD_KEY');
      const rc = await go(market, 'openAccount', name, key, per, day);
      const ev = rc.logs.map(l => { try { return market.interface.parseLog(l); } catch { return null; } }).find(l => l?.name === 'AccountOpened');
      if (ev) pick(n(ev.args.accountId)); await findAccounts();
      return accountId;
    },
    selectAccount(id) { if (mine.includes(+id)) pick(+id); },
    signText(msg) { return signer.signMessage(msg); },
    newKey() { const w = E.Wallet.createRandom(); return { address: w.address, privateKey: w.privateKey }; },
    async setRules(r) { const a = await market.getAccount(accountId), v = k => k in r ? r[k] : a[k]; await go(market, 'setRules', accountId, v('agentKey'), v('perCall'), v('dailyCap'), v('paused'), v('allowlistOnly')); },
    async setAllowed(id, ok) { await go(market, 'setAllowed', accountId, id, ok); },
    async faucet() { await go(usdg, 'faucet'); },
    async mint(a) { await spend(usdg, cfg.credit, a); await go(credit, 'mint', me, a); },
    async redeem(a) { await go(credit, 'redeem', me, a); },
    async fund(a) { await findAccount(); if (!accountId) throw new Error('NO_ACCOUNT'); await spend(credit, cfg.market, a); await go(market, 'fund', accountId, a); },
    async withdraw(a) { await go(market, 'withdraw', accountId, me, a); },
    async updateService(id, url, price, active) { await go(market, 'updateService', id, url, price, active); },
    async listService(name, url, price, win) { await go(market, 'listService', name, url, price, win); },
    // Pay into escrow, prove we are the buyer, then ask the seller for the answer.
    async openCall(id, max, endpoint, body = '{}') {
      await findAccount(); if (!accountId) throw new Error('NO_ACCOUNT');
      const rc = await go(market, 'openCall', accountId, id, max, E.id(body));
      const ev = rc.logs.map(l => { try { return market.interface.parseLog(l); } catch { return null; } }).find(l => l?.name === 'CallOpened');
      const callId = String(ev.args.callId);
      if (!endpoint) return { callId };
      const sig = await signer.signMessage(`Kazvo call ${callId} on ${cfg.chainId}:${cfg.market.toLowerCase()}`);
      let url = endpoint;
      try { const u = new URL(endpoint); if (['kazvo.vercel.app', 'kazvo.xyz', 'www.kazvo.xyz', location.hostname].includes(u.hostname)) url = u.pathname + u.search; } catch {}
      let r;
      try { r = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Call-Id': callId, 'X-Call-Signature': sig } }); }
      catch { throw new Error(`SELLER_DOWN #${callId}`); }
      const text = await r.text();
      if (!r.ok) { let why = ''; try { why = JSON.parse(text).error || ''; } catch {} throw new Error(`SELLER_DOWN #${callId}${why ? ' (' + why + ')' : ''}`); }
      let result; try { result = JSON.parse(text); } catch { result = text; }
      return { callId, result, tx: r.headers.get('X-Delivery-Tx') };
    },
    async deliver(id) { await go(market, 'deliver', id, E.id('manual delivery ' + id)); },
    async refund(id) { await go(market, 'refund', id); },
    async rate(id, good) { await go(market, 'rate', id, good); },
    async deposit(a) { await spend(usdg, cfg.vault, a); await go(vault, 'deposit', a); },
    async exit(a) { await go(vault, 'withdraw', a, Math.floor(a * 0.995)); },
    async simulateYield() { const a = Math.max(1, Math.floor(n((await vault.positions(me)).principal) / 100)); await spend(usdg, cfg.strategy, a); await go(strat, 'drip', a); },
    async claim() { await go(vault, 'claimYield', me); }
  };
}
// Read-only view of the live market, used before a wallet is connected. Every action asks for a wallet.
export async function createLive(cfg) {
  // Read-only view of the mainnet market. Data comes from this site's own API, which reads the contract;
  // the browser talks to the chain directly only if that API is down.
  const viaApi = async () => {
    const [r, a] = await Promise.all([fetch('/api/services').then(x => { if (!x.ok) throw new Error('services ' + x.status); return x.json(); }), fetch('/api/activity').then(x => x.ok ? x.json() : null).catch(() => null)]);
    const services = r.services.map(s => ({ id: s.id, name: s.name, about: s.endpoint, endpoint: s.endpoint, price: n(s.price), active: s.active, seller: s.seller, deliverWithin: n(s.deliverWithin), delivered: n(s.delivered), refunded: n(s.refunded), good: n(s.good), bad: n(s.bad), volume: 0, featured: s.featured, sellerTier: s.sellerTier, rankScore: s.rankScore })).sort((x, y) => x.id - y.id);
    const calls = (a?.latest || []).map(c => ({ id: c.id, serviceId: c.serviceId, price: n(c.price), openedAt: c.openedAt, deliverBy: c.deliverBy, status: c.status, rated: c.rated, mine: false, selling: false, public: true, tx: c.tx }));
    return { services, calls };
  };
  let rpc;
  const viaRpc = async () => {
    if (!rpc) { const E = await import('/vendor/ethers.min.js'); const A = await (await fetch('/artifacts.json')).json(); rpc = new E.Contract(cfg.market, A.KazvoMarket.abi, new E.JsonRpcProvider(cfg.rpc, cfg.chainId, { staticNetwork: true })); }
    const last = (total, max) => Array.from({ length: Math.min(total, max) }, (_, i) => total - i);
    const [sc, cc] = await Promise.all([rpc.serviceCount(), rpc.callCount()]);
    const ids = last(n(sc), 50).reverse();
    const services = (await Promise.all(ids.map(i => rpc.getService(i)))).map((s, i) => ({ id: ids[i], name: s.name, about: s.endpoint, endpoint: s.endpoint, price: n(s.price), active: s.active,
      seller: s.seller, deliverWithin: n(s.deliverWithin), delivered: n(s.delivered), refunded: n(s.refunded), good: n(s.good), bad: n(s.bad), volume: n(s.volume) }));
    const cids = last(n(cc), 25);
    const calls = (await Promise.all(cids.map(i => rpc.getCall(i)))).map((x, i) => ({ id: cids[i], serviceId: n(x.serviceId), price: n(x.price), openedAt: n(x.openedAt), deliverBy: n(x.deliverBy), status: STATUS[n(x.status)], rated: x.rated, mine: false, selling: false, public: true }));
    return { services, calls };
  };
  const first = await viaApi().catch(() => null) || await viaRpc();
  let cached = first, at = Date.now();
  const base = {
    async state() {
      if (Date.now() - at > 15000) { cached = await viaApi().catch(() => viaRpc()).catch(() => cached); at = Date.now(); }
      return { mode: 'live', vault: false, me: '', usdg: 0, credit: 0, ...cached, account: null, principal: 0, earned: 0 };
    }
  };
  return new Proxy(base, { get: (t, k) => k in t || k === 'then' || typeof k === 'symbol' ? t[k] : async () => { throw new Error('CONNECT_FIRST'); } });
}
