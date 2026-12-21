import { createDemo, usd } from '/engine.js';
import { loadConfig, createChain, createLive } from '/chain.js';
const $ = s => document.querySelector(s);
const walletOff = () => { try { return localStorage.getItem('kazvo-wallet-off') === '1'; } catch { return false; } };
const remembered = () => { try { return localStorage.getItem('kazvo-app-wallet') === '1'; } catch { return false; } };
const remember = on => { try { if (on) { localStorage.setItem('kazvo-app-wallet', '1'); localStorage.removeItem('kazvo-wallet-off'); } else localStorage.removeItem('kazvo-app-wallet'); } catch {} };
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const f = n => '$' + (n / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const WHY = { CONNECT_FIRST: 'Connect your wallet first. You are looking at the live market in read-only mode.', NO_ACCOUNT: 'Create an agent first, in the Agent tab.', LOW_BALANCE: 'The agent does not have enough credits. Fund it in the Agent tab.', OVER_CALL_CAP: 'Blocked: this costs more than the agent may pay per call.',
  OVER_DAILY_CAP: 'Blocked: this would pass the daily cap.', PAUSED: 'Blocked: the agent is paused.', NOT_ALLOWED: 'Blocked: this service is not on the allowlist.', PRICE_MOVED: 'The seller raised the price. Check it and try again.',
  LOW_USDG: 'Not enough USDG.', LOW_CREDIT: 'Not enough credits. Convert some USDG in the Credits tab.', TOO_EARLY: 'The seller still has time to deliver.', TOO_LATE: 'The deadline has passed. This call can only be refunded.', NO_YIELD: 'No interest to collect yet.',
  NO_DEPOSIT: 'Deposit first.', BAD_AMOUNT: 'Enter an amount within your balance.', BAD_KEY: "Enter the agent's wallet address, starting with 0x.", BAD_WINDOW: 'The deadline must be between 1 minute and 7 days.', NO_WALLET: 'No wallet found. Open this page in your wallet app browser.', SERVICE_OFF: 'This service is switched off.', WRONG_NETWORK: 'Your wallet is on another network. Switch it to Robinhood Chain, then press Connect wallet again.', LOGIN_CLOSED: 'Login closed. Press Connect wallet to try again.', 'did not load': 'The wallet window could not load. Reload the page and try again.', rejected: 'Cancelled in your wallet.', NEED_INPUT: 'Fill in the box on the service card first.', SELLER_DOWN: 'Paid, but the seller did not answer. You can refund the call in the Calls tab after its deadline.' };
const TABS = { market: ['Market', 'M4 9h16l-1 11H5zM8 9a4 4 0 0 1 8 0'], agent: ['Agent', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'], sell: ['Sell', 'M12 5v14M5 12h14'], credits: ['Credits', 'M3 7h18v11H3zM3 11h18'], calls: ['Calls', 'M5 4h14v17l-3-2-2 2-2-2-2 2-2-2-3 2zM9 9h6M9 13h6'] };
let api, S, tab = TABS[location.hash.slice(1)] ? location.hash.slice(1) : 'market', busy = false, timer;
const cfg = await loadConfig();
// The live mainnet market by default (read-only until a wallet connects). The play-money sandbox only on request.
const sandbox = !cfg.market || new URLSearchParams(location.search).has('sandbox');
api = sandbox ? createDemo() : await createLive(cfg).catch(e => { console.warn('live view unavailable', e); return createDemo(); });
const toast = (t, err) => { const e = $('#toast'); e.textContent = t; e.className = err ? 'err' : ''; clearTimeout(timer); timer = setTimeout(() => e.textContent = '', 5000); };
const input = (l, n, v = '', x = 'inputmode="decimal"') => `<label>${l}<input name="${n}" value="${esc(v)}" required ${x}></label>`;
const form = (act, fields, label) => `<form data-act="${act}">${fields}<button>${label}</button></form>`;
const field = (act, label, v, btn) => `<form class="inline" data-act="${act}">${input(label, 'a', v)}<button class="ghost">${btn}</button></form>`;
const empty = (h, p, b = '') => `<div class="panel empty"><h3>${h}</h3><p class="muted">${p}</p>${b}</div>`;
let query = '', answer = null;
const pathOf = u => { try { return new URL(u).pathname; } catch { return ''; } };
const info = s => cfg.services?.[pathOf(s.endpoint)] || {};
const bodyFor = s => { const i = info(s).input; if (!i) return '{}'; const v = (document.getElementById('in' + s.id)?.value || '').trim(); if (!v) throw new Error('NEED_INPUT'); return JSON.stringify({ [i.key]: v }); };
const answerBox = () => { if (!answer) return ''; const s = S.services.find(s => s.id === answer.serviceId); return `<div class="panel"><p class="code">Call #${esc(answer.callId)}</p><h3>${esc(s?.name || 'Service')} answered</h3><pre style="margin:14px 0 0;white-space:pre-wrap;word-break:break-all;font:13px/1.6 ui-monospace,Menlo,monospace">${esc(typeof answer.result === 'string' ? answer.result : JSON.stringify(answer.result, null, 2))}</pre>${answer.tx && cfg.explorer ? `<p class="muted" style="margin-top:12px"><a href="${esc(cfg.explorer)}/tx/${esc(answer.tx)}" target="_blank" rel="noopener">Delivery on the explorer</a></p>` : ''}</div>`; };
const cards = () => { const l = S.services.filter(s => s.active && (s.name + s.about).toLowerCase().includes(query.toLowerCase())); return l.length ? `<div class="grid">${l.map(s => `<div class="panel svc"><p class="code">A${s.id}<span class="rep">${s.delivered + s.refunded ? `${s.delivered} delivered, ${s.refunded} late` : 'New'}</span></p><h3>${esc(s.name)}</h3><p class="muted">${esc(info(s).about || cfg.about?.[s.id] || s.about)}</p>${S.mode === 'chain' && info(s).input ? `<input class="find" style="margin:14px 0 0;width:100%;min-height:44px" id="in${s.id}" aria-label="${esc(info(s).input.label)}" placeholder="${esc(info(s).input.placeholder)}">` : ''}${s.good + s.bad ? `<p class="muted">Rated good ${s.good}, bad ${s.bad}</p>` : ''}<footer><span class="price">${f(s.price)}</span><button data-do="buy" data-id="${s.id}">Buy call</button></footer></div>`).join('')}</div>` : query ? empty('No match', 'Try a shorter word.') : empty('No services yet', 'Add the first one in the Sell tab.'); };
const intro = () => S.mode === 'live' ? `<div class="panel start"><div><h3>Live market on Robinhood Chain</h3><p class="muted">These services and calls are read from the market contract right now. Connect a wallet to create an agent and buy calls with real USDG. Want to practice first? <a href="/app?sandbox=1" style="color:inherit">Open the sandbox</a> with play money.</p></div><button data-connect="1">Connect wallet</button></div>` : S.account?.balance ? '' : S.mode === 'demo' ? `<div class="panel start"><div><h3>Sandbox with play money</h3><p class="muted">Nothing here touches the chain. It runs in your browser so you can learn the flow. ${cfg.market ? '<a href="/app" style="color:inherit">Back to the live market</a>.' : ''}</p></div><button data-do="setup">Set up sandbox agent</button></div>` : `<div class="panel start"><div><h3>${S.account ? 'Fund your agent' : 'Create your agent'}</h3><p class="muted">${S.account ? 'Add credits before it can buy calls.' : 'Give it a key and spending limits.'}</p></div><button data-tab="agent">Open Agent</button></div>`;
const views = {
  market: () => `${intro()}<input class="find" id="find" type="search" aria-label="Search services" placeholder="Search services" value="${esc(query)}"><div id="cards">${cards()}</div>`,
  agent: () => { const a = S.account; if (!a) return `${S.mode === 'demo' ? intro() : ''}<div class="panel" style="max-width:600px"><h3>Create an agent</h3><p class="muted">Its key can spend within these limits. Only you can change them.</p>${form('open', input('Name', 'name', 'scout', 'maxlength="40"') + input('Agent wallet address', 'key', S.mode === 'demo' ? '0x0000000000000000000000000000000000000001' : '', '') + input('Most it may pay per call, USD', 'per', '0.02') + input('Daily cap, USD', 'day', '1'), 'Create agent')}</div>`;
    return `<div class="panels"><div class="panel"><h3>${esc(a.name)}${a.paused ? ' (paused)' : ''}</h3><p class="big">${f(a.balance)}</p><p class="muted">Spent today: ${f(a.spent)} of ${f(a.dailyCap)}</p><progress aria-label="Spent today" max="${a.dailyCap || 1}" value="${a.spent}"></progress><button data-do="pause" class="${a.paused ? '' : 'ghost'}">${a.paused ? 'Resume agent' : 'Pause agent'}</button>${field('fund', 'Add credits, USD', '5', 'Fund')}${field('withdraw', 'Take credits back, USD', '1', 'Withdraw')}</div>
    <div class="panel"><h3>Limits</h3>${form('rules', input('Most it may pay per call, USD', 'per', a.perCall / 1e6) + input('Daily cap, USD', 'day', a.dailyCap / 1e6) + `<label class="check"><input type="checkbox" name="allow" ${a.allowlistOnly ? 'checked' : ''}>Only buy from allowed services</label>`, 'Save limits')}${a.allowlistOnly ? `<h3 style="margin-top:26px">Allowed services</h3>${S.services.map(s => `<label class="check" style="margin-top:12px"><input type="checkbox" data-allow="${s.id}" ${a.allowed.includes(s.id) ? 'checked' : ''}>A${s.id} ${esc(s.name)}</label>`).join('')}` : ''}</div></div>`; },
  sell: () => `<div class="panels"><div class="panel"><h3>List a service</h3><p class="muted">You keep 99% of every delivered call.</p>${form('list', input('Name', 'name', '', 'maxlength="60" placeholder="Page to text"') + input('Endpoint URL', 'url', '', 'type="url" placeholder="https://"') + input('Price per call, USD', 'price', '0.01') + input('Deliver within, seconds', 'win', '120', 'inputmode="numeric"'), 'List service')}</div><div class="panel"><h3>Your services</h3>${S.services.filter(s => s.seller === 'you').map(s => `<p style="margin-top:18px"><b style="font-weight:500">A${s.id} ${esc(s.name)}</b><br><span class="muted">${f(s.price)} per call, ${s.delivered} delivered, ${f(s.volume)} sold</span></p>`).join('') || '<p class="muted" style="margin-top:6px">Services you list will show up here with their sales.</p>'}</div></div>`,
  credits: () => `<div class="panels"><div class="panel"><h3>Convert</h3><p class="muted">1 USDG makes 1 credit, both ways, no fee.</p>${S.mode === 'chain' && cfg.testnet ? '<button data-do="faucet" class="ghost" style="margin-top:16px">Get 1,000 test USDG</button>' : ''}${field('mint', 'USDG to credits', '10', 'Convert')}${field('redeem', 'Credits to USDG', '1', 'Redeem')}</div>${S.mode === 'chain' && !S.vault ? '<div class="panel"><h3>Vault</h3><p class="muted">The vault is not live yet. Credits and the market work without it.</p></div>' : `<div class="panel"><h3>Vault</h3><p class="big">${f(S.principal)}</p><p class="muted">Interest ready: ${f(S.earned)}. Interest here is simulated, and a real strategy can lose money.</p><div class="row" style="margin-top:18px"><button data-do="claim" ${S.earned ? '' : 'disabled'}>Collect as credits</button><button data-do="drip" class="ghost" ${S.principal ? '' : 'disabled'}>Simulate 1%</button></div>${field('deposit', 'Deposit USDG', '100', 'Deposit')}${field('exit', 'Withdraw USDG', '100', 'Withdraw')}</div>`}</div>`,
  calls: () => answerBox() + (S.calls.length ? S.calls.map(c => { if (answer && String(c.id) === String(answer.callId) && c.status === 'Open') c = { ...c, status: 'Delivered', mine: true }; // the wallet's node can lag a block behind the delivery
    const s = S.services.find(s => s.id === c.serviceId), late = Date.now() / 1000 > c.deliverBy; return `<div class="panel call"><span class="code">#${c.id}</span><div><h3>${esc(s?.name || 'Service ' + c.serviceId)}</h3><p class="st ${c.status}">${c.status === 'Open' ? (late ? 'Deadline missed, refund available' : 'Payment held, waiting for seller') : c.status}</p></div><span class="price">${f(c.price)}</span><div class="row">${c.status === 'Open' && late ? `<button data-do="refund" data-id="${c.id}">Refund</button>` : ''}${c.status === 'Open' && !late && (c.selling || S.mode === 'demo') ? `<button data-do="deliver" data-id="${c.id}">${c.selling ? 'Deliver' : 'Simulate delivery'}</button>` : ''}${c.status === 'Delivered' && c.mine && !c.rated ? `<button class="ghost" data-do="good" data-id="${c.id}">Good</button><button class="ghost" data-do="bad" data-id="${c.id}">Bad</button>` : ''}</div></div>`; }).join('') : empty('No calls yet', S.mode === 'live' ? 'Calls bought on the market will show up here.' : 'Calls your agent buys will show up here.', '<button data-tab="market">Browse services</button>'))
};
// draw() reads fresh state and renders. Switching tabs only renders the state already loaded, so it is
// instant; the data refreshes quietly in the background when it is older than 15 seconds.
let loadedAt = 0, refreshing = null;
async function draw() { S = await api.state(); loadedAt = Date.now(); render(); }
function refreshSoon() {
  if (refreshing || Date.now() - loadedAt < 15000) return;
  refreshing = api.state().then(x => { S = x; loadedAt = Date.now(); if (!busy) render(); }).catch(e => console.warn('refresh', e)).finally(() => { refreshing = null; });
}
function render() {
  const demo = S.mode === 'demo';
  const live = S.mode === 'live';
  $('#net').innerHTML = live ? `<b>${esc(cfg.name || 'Robinhood Chain')} mainnet</b>Live market, read-only until you connect.` : demo ? '<b>Sandbox</b>Play money, nothing on-chain.' : `<b>${esc(cfg.name || 'Robinhood Chain')}</b>Real USDG. Start with small amounts.`;
  $('#note').textContent = live ? `Live data from ${cfg.name || 'Robinhood Chain'} mainnet. Contracts not audited yet. Start with small amounts.` : demo ? 'Sandbox. Play money, resets when you reload. Nothing here is on-chain.' : `${cfg.name || 'Robinhood Chain'}. Real USDG, contracts not audited yet. Start with small amounts.`;
  $('#connect').textContent = demo || live ? 'Connect wallet' : S.me.slice(0, 6) + '\u2026' + S.me.slice(-4);
  $('#t1').textContent = TABS[tab][0];
  $('#bal').innerHTML = [['Agent balance', S.account?.balance || 0], ['Credits', S.credit], ['USDG', S.usdg]].map(([k, v]) => `<div><span>${k}</span><b>${f(v)}</b></div>`).join('');
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, [v, d]]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${v}</button>`).join('');
  const keep = [...document.querySelectorAll('[id^=in]')].map(e => [e.id, e.value]);
  $('#view').innerHTML = views[tab]();
  keep.forEach(([k, v]) => { const e = document.getElementById(k); if (e) e.value = v; });
}
document.oninput = e => { if (e.target.id === 'find') { query = e.target.value; $('#cards').innerHTML = cards(); } };
async function run(fn, done) {
  if (busy) return; busy = true; if (S.mode === 'chain') toast('Confirm in your wallet, then wait for the network.');
  try { await fn(); toast(done); } catch (e) { const m = String(e.reason || e.shortMessage || e.message), k = Object.keys(WHY).find(k => m.includes(k)); toast(k ? WHY[k] : 'That did not go through: ' + m, true); }
  busy = false; await draw().catch(e => { console.warn(e); if (api.me) $('#connect').textContent = api.me.slice(0, 6) + '\u2026' + api.me.slice(-4); toast('Connected, but the network did not answer (' + String(e?.shortMessage || e?.message || e).slice(0, 80) + '). Pull to refresh in a moment.', true); });
}
const dollars = v => { const n = usd(Number(String(v).replace(',', '.'))); if (!(n > 0)) throw new Error('BAD_AMOUNT'); return n; };
document.onclick = e => {
  const b = e.target.closest('button'); if (!b) return; const id = +b.dataset.id;
  if (b.dataset.tab) { tab = b.dataset.tab; history.replaceState(0, '', '#' + tab); scrollTo(0, 0); render(); return refreshSoon(); }
  if (b.id === 'connect' || b.dataset.connect) { if (S.mode === 'chain') return; if (!cfg.market) return toast('Contracts are not deployed yet. Use /deploy first. The demo works without a wallet.', true); return run(async () => { api = await createChain(cfg); remember(true); $('#connect').textContent = api.me.slice(0, 6) + '\u2026' + api.me.slice(-4); toast('Wallet connected. Loading your account…'); }, 'Wallet connected.'); }
  const acts = { setup: [async () => { if (!S.account) await api.openAccount('scout', '0x0000000000000000000000000000000000000001', usd(0.02), usd(1)); await api.mint(usd(10)); await api.fund(usd(5)); }, 'Demo agent ready. Buy any call up to $0.02.'],
    buy: [async () => { const s = S.services.find(s => s.id === id), r = await api.openCall(id, s.price, s.endpoint, S.mode === 'chain' ? bodyFor(s) : '{}'); if (r?.result !== undefined) { answer = { ...r, serviceId: id }; tab = 'calls'; history.replaceState(0, '', '#calls'); } },
      S.mode === 'chain' ? 'Paid and answered. The result is in the Calls tab.' : 'Call opened. Payment is held. See the Calls tab.'], pause: [() => api.setRules({ paused: !S.account.paused }), S.account?.paused ? 'Agent resumed.' : 'Agent paused.'],
    deliver: [() => api.deliver(id), 'Delivered. Seller paid.'], refund: [() => api.refund(id), 'Refunded to the agent.'], good: [() => api.rate(id, true), 'Rating saved.'], bad: [() => api.rate(id, false), 'Rating saved.'],
    claim: [() => api.claim(), 'Interest collected as credits.'], drip: [() => api.simulateYield(), 'Simulated interest added.'], faucet: [() => api.faucet(), '1,000 test USDG added.'] };
  if (acts[b.dataset.do]) run(...acts[b.dataset.do]);
};
document.onsubmit = e => {
  e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)), a = e.target.dataset.act;
  const acts = { open: [() => api.openAccount(d.name, d.key.trim(), dollars(d.per), dollars(d.day)), 'Agent created. Now fund it.'], rules: [() => api.setRules({ perCall: dollars(d.per), dailyCap: dollars(d.day), allowlistOnly: !!d.allow }), 'Limits saved.'],
    list: [() => api.listService(d.name, d.url, dollars(d.price), Math.round(+d.win)), 'Service listed.'], fund: [() => api.fund(dollars(d.a)), 'Agent funded.'], withdraw: [() => api.withdraw(dollars(d.a)), 'Credits withdrawn.'], mint: [() => api.mint(dollars(d.a)), 'Credits added.'],
    redeem: [() => api.redeem(dollars(d.a)), 'Redeemed to USDG.'], deposit: [() => api.deposit(dollars(d.a)), 'Deposited.'], exit: [() => api.exit(dollars(d.a)), 'Withdrawn from the vault.'] };
  run(...acts[a]);
};
document.onchange = e => { const id = e.target.dataset.allow; if (id) run(() => api.setAllowed(id, e.target.checked), 'Allowlist saved.'); };
await draw();
// Stay connected across pages: after a wallet has connected here once, reconnect quietly on the next visit,
// without opening any login window. The navbar's Disconnect turns this off until the next connect.
if (S.mode === 'live' && remembered() && !walletOff()) {
  createChain(cfg, { silent: true }).then(async a => { api = a; $('#connect').textContent = a.me.slice(0, 6) + '\u2026' + a.me.slice(-4); await draw(); })
    .catch(e => { if (/NOT_SIGNED_IN|NO_WALLET/.test(String(e?.message))) remember(false); console.warn('auto-reconnect', e); });
}
