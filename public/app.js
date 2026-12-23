import { createDemo, usd } from '/engine.js';
import { loadConfig, createChain, createLive } from '/chain.js';
const $ = s => document.querySelector(s);
const walletOff = () => { try { return localStorage.getItem('kazvo-wallet-off') === '1'; } catch { return false; } };
const remembered = () => { try { return localStorage.getItem('kazvo-app-wallet') === '1'; } catch { return false; } };
const remember = on => { try { if (on) { localStorage.setItem('kazvo-app-wallet', '1'); localStorage.removeItem('kazvo-wallet-off'); } else localStorage.removeItem('kazvo-app-wallet'); } catch {} };
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const f = n => '$' + (n / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const WHY = { REVERTED: 'The network rejected that transaction. Nothing was spent except the fee.', NO_GAS: 'Your wallet needs a little ETH on Robinhood Chain to pay the network fee. Send some ETH to it, then try again.', NOT_SIGNED_IN: 'Connect your wallet first.', CONNECT_FIRST: 'Connect your wallet first. You are looking at the live market in read-only mode.', NO_ACCOUNT: 'Create an agent first, in the Agent tab.', LOW_BALANCE: 'The agent does not have enough credits. Fund it in the Agent tab.', OVER_CALL_CAP: 'Blocked: this costs more than the agent may pay per call.',
  OVER_DAILY_CAP: 'Blocked: this would pass the daily cap.', PAUSED: 'Blocked: the agent is paused.', NOT_ALLOWED: 'Blocked: this service is not on the agent allowlist. Add it under Limits in the Agent tab, or turn the allowlist off.', WOULD_REVERT: 'The network would reject this. Check the agent: paused, credits, per-call and daily caps, allowlist.', PRICE_MOVED: 'The seller raised the price. Check it and try again.',
  LOW_USDG: 'Not enough USDG.', LOW_CREDIT: 'Not enough credits. Convert some USDG in the Credits tab.', TOO_EARLY: 'The seller still has time to deliver.', TOO_LATE: 'The deadline has passed. This call can only be refunded.', NO_YIELD: 'No interest to collect yet.',
  NO_DEPOSIT: 'Deposit first.', BAD_AMOUNT: 'Enter an amount within your balance.', BAD_KEY: "Enter the agent's wallet address, starting with 0x.", BAD_WINDOW: 'The deadline must be between 1 minute and 7 days.', NO_WALLET: 'No wallet found. Open this page in your wallet app browser.', SERVICE_OFF: 'This service is switched off.', WRONG_NETWORK: 'Your wallet is on another network. Switch it to Robinhood Chain, then press Connect wallet again.', LOGIN_CLOSED: 'Login closed. Press Connect wallet to try again.', 'did not load': 'The wallet window could not load. Reload the page and try again.', rejected: 'Cancelled in your wallet.', NEED_INPUT: 'Fill in the box on the service card first.', SELLER_DOWN: 'Paid, but the seller did not answer. You can refund the call in the Calls tab after its deadline.' };
const TABS = { market: ['Market', 'M4 9h16l-1 11H5zM8 9a4 4 0 0 1 8 0'], agent: ['Agent', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'], sell: ['Sell', 'M12 5v14M5 12h14'], credits: ['Credits', 'M3 7h18v11H3zM3 11h18'], calls: ['Calls', 'M5 4h14v17l-3-2-2 2-2-2-2 2-2-2-3 2zM9 9h6M9 13h6'] };
let api, S, tab = TABS[location.hash.slice(1)] ? location.hash.slice(1) : 'market', busy = false, timer;
const cfg = await loadConfig();
// The live mainnet market by default (read-only until a wallet connects). The play-money sandbox only on request.
const sandbox = !cfg.market || new URLSearchParams(location.search).has('sandbox');
api = sandbox ? createDemo() : await createLive(cfg).catch(e => { console.warn('live view unavailable', e); return createDemo(); });
const toast = (t, err, act) => { const e = $('#toast'); e.textContent = t; if (act) e.insertAdjacentHTML('beforeend', ` <button class="tact" data-do="${act.do}" data-id="${act.id}">${act.label}</button>`); e.className = err ? 'err' : ''; clearTimeout(timer); timer = setTimeout(() => e.textContent = '', act ? 15000 : 5000); };
const input = (l, n, v = '', x = 'inputmode="decimal"') => `<label>${l}<input name="${n}" value="${esc(v)}" required ${x}></label>`;
const form = (act, fields, label) => `<form data-act="${act}">${fields}<button>${label}</button></form>`;
const field = (act, label, v, btn) => `<form class="inline" data-act="${act}">${input(label, 'a', v)}<button class="ghost">${btn}</button></form>`;
const empty = (h, p, b = '') => `<div class="panel empty"><h3>${h}</h3><p class="muted">${p}</p>${b}</div>`;
let query = '', answer = null, creating = false, pendingKey = null, madeKey = null;
const envFor = (k, name) => `# Kazvo agent "${name}" on Robinhood Chain. Keep this file private.\nAGENT_KEY=${k.privateKey}\n# agent address: ${k.address}\n`;
const pathOf = u => { try { return new URL(u).pathname; } catch { return ''; } };
const info = s => cfg.services?.[pathOf(s.endpoint)] || {};
const bodyFor = s => { const i = info(s).input; if (!i) return '{}'; const v = (document.getElementById('in' + s.id)?.value || '').trim(); if (!v) throw new Error('NEED_INPUT'); return JSON.stringify({ [i.key]: v }); };
const answerBox = () => { if (!answer) return ''; const s = S.services.find(s => s.id === answer.serviceId); return `<div class="panel"><p class="code">${answer.pack ? 'Last call' : 'Call'} #${esc(answer.callId)}</p><h3>${answer.pack ? esc(answer.pack) + ' finished' : esc(s?.name || 'Service') + ' answered'}</h3><pre style="margin:14px 0 0;white-space:pre-wrap;word-break:break-all;font:13px/1.6 ui-monospace,Menlo,monospace">${esc(typeof answer.result === 'string' ? answer.result : JSON.stringify(answer.result, null, 2))}</pre>${answer.tx && cfg.explorer ? `<p class="muted" style="margin-top:12px"><a href="${esc(cfg.explorer)}/tx/${esc(answer.tx)}" target="_blank" rel="noopener">Delivery on the explorer</a></p>` : ''}</div>`; };
const ftw = s => s.featured ? (s.featured.by === 'burn' ? 2 : 1) : 0;
const cards = () => { const l = S.services.filter(s => s.active && (s.name + s.about).toLowerCase().includes(query.toLowerCase())).sort((a, b) => ftw(b) - ftw(a) || a.id - b.id); return l.length ? `<div class="grid">${l.map(s => `<div class="panel svc${s.featured ? ' ft' : ''}"><p class="code">A${s.id}${s.featured ? '<span class="ftag">Featured</span>' : ''}${s.sellerTier ? `<span class="ttag">${esc(s.sellerTier)} seller</span>` : ''}<span class="rep">${s.delivered + s.refunded ? `${s.delivered} delivered, ${s.refunded} late` : 'New'}</span></p><h3><a href="/s/${s.id}" style="color:inherit;text-decoration:none">${esc(s.name)}</a></h3><p class="muted">${esc(info(s).about || cfg.about?.[s.id] || s.about)}</p>${S.mode === 'chain' && info(s).input ? `<input class="find" style="margin:14px 0 0;width:100%;min-height:44px" id="in${s.id}" aria-label="${esc(info(s).input.label)}" placeholder="${esc(info(s).input.placeholder)}">` : ''}${s.good + s.bad ? `<p class="muted">Rated good ${s.good}, bad ${s.bad}</p>` : ''}<footer><span class="price">${f(s.price)}</span><button data-do="buy" data-id="${s.id}">Buy call</button></footer></div>`).join('')}</div>` : query ? empty('No match', 'Try a shorter word.') : empty('No services yet', 'Add the first one in the Sell tab.'); };
const intro = () => S.mode === 'live' ? `<div class="panel start"><div><h3>Live market on Robinhood Chain</h3><p class="muted">These services and calls are read from the market contract right now. Connect a wallet to create an agent and buy calls with real USDG. Want to practice first? <a href="/app?sandbox=1" style="color:inherit">Open the sandbox</a> with play money.</p></div><button data-connect="1">Connect wallet</button></div>` : S.account?.balance ? '' : S.mode === 'demo' ? `<div class="panel start"><div><h3>Sandbox with play money</h3><p class="muted">Nothing here touches the chain. It runs in your browser so you can learn the flow. ${cfg.market ? '<a href="/app" style="color:inherit">Back to the live market</a>.' : ''}</p></div><button data-do="setup">Set up sandbox agent</button></div>` : `<div class="panel start"><div><h3>${S.account ? 'Fund your agent' : 'Create your agent'}</h3><p class="muted">${S.account ? 'Add credits before it can buy calls.' : 'Give it a key and spending limits.'}</p></div><button data-tab="agent">Open Agent</button></div>`;
// Buy again: each call's input is remembered in this browser, newest first; Pin keeps one at the top.
const FKEY = 'kz-favs';
const favs = () => { try { return JSON.parse(localStorage.getItem(FKEY) || '[]'); } catch { return []; } };
const setFavs = l => { try { localStorage.setItem(FKEY, JSON.stringify(l.slice(0, 16))); } catch {} };
const keepFav = (sid, body) => { const all = favs(), old = all.find(x => x.sid === sid && x.body === body); const l = all.filter(x => x !== old); l.push({ sid, body, pin: !!old?.pin, at: Date.now() }); setFavs(l.sort((a, b) => (b.pin - a.pin) || b.at - a.at)); };
const favsShown = () => favs().filter(x => S.services.some(s => s.id === x.sid && s.active)).slice(0, 6);
const favLabel = x => { let v = ''; try { v = String(Object.values(JSON.parse(x.body))[0] || ''); } catch {} return !v ? 'no input' : /^0x/.test(v) && v.length > 14 ? v.slice(0, 6) + '\u2026' + v.slice(-4) : v.slice(0, 24); };
const favBox = () => { if (S.mode === 'live') return ''; const l = favsShown(); if (!l.length) return '';
  return `<div class="panel fav"><div class="fhd"><h3>Buy again</h3><span class="muted">Saved in this browser</span></div><div class="fl">${l.map((x, i) => { const s = S.services.find(s => s.id === x.sid); return `<div class="fi${x.pin ? ' pin' : ''}"><button class="fgo" data-do="rebuy" data-i="${i}"><b>${esc(s.name)}</b><span>${esc(favLabel(x))} \u00b7 ${f(s.price)}</span></button><button class="fpin" data-do="pinfav" data-i="${i}">${x.pin ? 'Pinned' : 'Pin'}</button><button class="fx" data-do="delfav" data-i="${i}" aria-label="Remove">\u00d7</button></div>`; }).join('')}</div></div>`; };
// Packs: several APIs that belong together, bought one after another with one tap.
const PACKS = [
  { k: 'wallet', name: 'Wallet review', apis: ['Wallet check', 'Wallet activity', 'Approval check'], input: { label: 'Wallet address', placeholder: '0x... wallet' }, about: 'Balances, what it did lately, and which approvals are still open.' },
  { k: 'token', name: 'Token check', apis: ['Token lookup', 'Token safety'], input: { label: 'Token address', placeholder: '0x... token' }, about: 'Name, supply and decimals, then holders, burns and contract flags.' },
  { k: 'market', name: 'Market snapshot', apis: ['Chain pulse', 'Stock list', 'Pons new launches'], input: null, about: 'Chain load, every stock token and the newest Pons launches.' }];
const packSvcs = p => p.apis.map(n => S.services.find(s => s.name === n && s.active));
const packBox = () => { const l = PACKS.filter(p => packSvcs(p).every(Boolean)); if (!l.length) return '';
  return `<div class="panel packs"><div class="fhd"><h3>Packs</h3><span class="muted">Several APIs, one tap</span></div><div class="pk">${l.map(p => { const ss = packSvcs(p); return `<form class="pki" data-act="pack" data-k="${p.k}"><b>${esc(p.name)}</b><p class="muted">${esc(p.about)}</p><p class="code">${ss.map(s => esc(s.name)).join(' + ')}</p>${p.input && S.mode === 'chain' ? `<input class="find" name="v" aria-label="${esc(p.input.label)}" placeholder="${esc(p.input.placeholder)}" required>` : ''}<footer><span class="price">${f(ss.reduce((t, s) => t + s.price, 0))}</span><button>Run pack</button></footer></form>`; }).join('')}</div>${S.mode === 'chain' ? '<p class="muted" style="margin-top:10px">Each call in a pack is its own payment, so your wallet asks once per API.</p>' : ''}</div>`; };
async function runPack(k, v) {
  const p = PACKS.find(p => p.k === k), ss = packSvcs(p);
  const bodyOf = s => { const i = info(s).input; if (S.mode !== 'chain' || !i) return '{}'; return JSON.stringify({ [i.key]: p.input ? v : i.placeholder }); };
  return run(async () => {
    const a = S.account, tot = ss.reduce((t, s) => t + s.price, 0);
    ss.forEach(precheck);
    if (S.mode === 'chain' && a) { if (tot > a.balance) throw new Error('LOW_BALANCE'); if (a.spent + tot > a.dailyCap) throw new Error('OVER_DAILY_CAP'); }
    const results = {}; let last = null, done = 0;
    for (const s of ss) {
      lastBuy = s.id; if (S.mode === 'chain') toast(`${p.name}: call ${done + 1} of ${ss.length}, ${s.name}. Confirm in your wallet.`);
      const b = bodyOf(s), r = await api.openCall(s.id, s.price, s.endpoint, b); keepFav(s.id, b); done++;
      if (r?.result !== undefined) { results[s.name] = r.result; last = r; }
    }
    if (last) { answer = { callId: last.callId, tx: last.tx, pack: p.name, result: results }; tab = 'calls'; history.replaceState(0, '', '#calls'); }
  }, `${p.name}: ${ss.length} calls done.`);
}
// Calls past their deadline that this wallet can take back.
const lateMine = () => S.calls.filter(c => c.mine && c.status === 'Open' && Date.now() / 1000 > c.deliverBy);
const lateBox = () => { const l = lateMine(); if (!l.length) return ''; return `<div class="panel start late"><div><h3>${l.length} late call${l.length > 1 ? 's' : ''}</h3><p class="muted">The sellers missed the deadline. ${f(l.reduce((t, c) => t + c.price, 0))} can go back to the agent${S.mode === 'chain' && l.length > 1 ? ', one wallet confirmation per call' : ''}.</p></div><button data-do="refundall">Refund all</button></div>`; };
// Calls tab: filter by role and status, by service, search, and download what is shown as CSV.
const cf = { st: 'all', svc: '', q: '' };
const callRow = c => { if (answer && String(c.id) === String(answer.callId) && c.status === 'Open') c = { ...c, status: 'Delivered', mine: true }; // the wallet's node can lag a block behind the delivery
    const s = S.services.find(s => s.id === c.serviceId), late = Date.now() / 1000 > c.deliverBy; return `<div class="panel call"><span class="code">#${c.id}</span><div><h3>${esc(s?.name || 'Service ' + c.serviceId)}</h3><p class="st ${c.status}">${c.status === 'Open' ? (late ? 'Deadline missed, refund available' : 'Payment held, waiting for seller') : c.status}</p></div><span class="price">${f(c.price)}</span><div class="row">${c.status === 'Open' && late ? `<button data-do="refund" data-id="${c.id}">Refund</button>` : ''}${c.status === 'Open' && !late && (c.selling || S.mode === 'demo') ? `<button data-do="deliver" data-id="${c.id}">${c.selling ? 'Deliver' : 'Simulate delivery'}</button>` : ''}${c.status === 'Delivered' && c.mine && !c.rated ? `<button class="ghost" data-do="good" data-id="${c.id}">Good</button><button class="ghost" data-do="bad" data-id="${c.id}">Bad</button>` : ''}</div></div>`; };
const svcName = id => S.services.find(s => s.id === id)?.name || 'Service ' + id;
const shownCalls = () => S.calls.filter(c => (cf.st === 'all' || (cf.st === 'mine' ? c.mine : cf.st === 'selling' ? c.selling : c.status === cf.st))
  && (!cf.svc || String(c.serviceId) === cf.svc) && (!cf.q || `#${c.id} ${svcName(c.serviceId)} ${c.status}`.toLowerCase().includes(cf.q.toLowerCase())));
const callList = () => { const l = shownCalls(); return `<p class="muted csum">${l.length} of ${S.calls.length} call${S.calls.length > 1 ? 's' : ''} · ${f(l.reduce((t, c) => t + c.price, 0))}</p>` + (l.map(callRow).join('') || '<div class="panel"><p class="muted">No calls match these filters.</p></div>'); };
const callBar = () => {
  const sts = [['all', 'All'], ...(S.mode === 'live' ? [] : [['mine', 'Bought'], ['selling', 'Sold']]), ['Open', 'Waiting'], ['Delivered', 'Delivered'], ['Refunded', 'Refunded']];
  const ids = [...new Set(S.calls.map(c => c.serviceId))];
  return `<div class="cbar"><div class="chips">${sts.map(([k, v]) => `<button class="chip${cf.st === k ? ' on' : ''}" data-cf="${k}">${v}</button>`).join('')}</div>
    <div class="crow"><input class="find" id="cfind" type="search" placeholder="Search # or service" aria-label="Search calls" value="${esc(cf.q)}"><select id="csvc" aria-label="Service"><option value="">All services</option>${ids.map(i => `<option value="${i}"${cf.svc === String(i) ? ' selected' : ''}>${esc(svcName(i))}</option>`).join('')}</select><button class="ghost" data-do="csv">Download CSV</button></div></div>`;
};
const csv = () => {
  const iso = t => t ? new Date(t * 1000).toISOString() : '', q = v => `"${String(v).replace(/"/g, '""')}"`;
  const rows = shownCalls().map(c => [c.id, svcName(c.serviceId), c.serviceId, c.status, (c.price / 1e6).toFixed(6), iso(c.openedAt), iso(c.deliverBy), c.mine ? 'bought' : c.selling ? 'sold' : 'public'].map(q).join(','));
  const u = URL.createObjectURL(new Blob([['call_id,service,service_id,status,price_usd,opened_utc,deadline_utc,role', ...rows].join('\n')], { type: 'text/csv' }));
  const l = document.createElement('a'); l.href = u; l.download = 'kazvo-calls.csv'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
};
// Getting-started checklist for a real wallet: each step is read from the chain, nothing is stored.
const guideOff = () => { try { return localStorage.getItem('kazvo-guide-off') === '1'; } catch { return false; } };
const guide = () => {
  if (S.mode === 'demo' || guideOff()) return '';
  const on = S.mode === 'chain', funded = (S.accounts || []).some(a => a.balance > 0);
  const steps = [
    ['Connect a wallet', 'Any wallet or email login. Nothing is spent by connecting.', on, '<button data-connect="1">Connect wallet</button>'],
    ['A little ETH for fees', 'Robinhood Chain fees are paid in ETH. A few cents worth is plenty.', on && S.gas !== false, ''],
    ['USDG in your wallet', 'Calls are paid in USDG, the dollar token on Robinhood Chain.', on && (S.usdg > 0 || S.credit > 0 || funded || S.madeCall), ''],
    ['Turn USDG into credits', '1 USDG = 1 credit, both ways, no fee.', on && (S.credit > 0 || funded || S.madeCall), '<button class="ghost" data-tab="credits">Credits tab</button>'],
    ['Create an agent', 'Make a key in your browser and set its per-call and daily caps.', on && (S.accounts || []).length > 0, '<button class="ghost" data-tab="agent">Agent tab</button>'],
    ['Fund the agent', 'Move some credits to it. You can take them back any time.', on && (funded || S.madeCall), '<button class="ghost" data-tab="agent">Agent tab</button>'],
    ['Make the first call', 'Run a test call or buy any service. Late answers are refunded.', on && S.madeCall, '<button class="ghost" data-tab="market">Browse services</button>']];
  const done = steps.filter(x => x[2]).length;
  if (done === steps.length) return '';
  const next = steps.findIndex(x => !x[2]);
  return `<div class="panel guide"><div class="ghead"><h3>Getting started</h3><span class="code">${done} of ${steps.length}</span></div><progress max="${steps.length}" value="${done}" aria-label="Steps done"></progress>
    <ol>${steps.map(([t, d, ok, act], i) => `<li class="${ok ? 'ok' : i === next ? 'now' : ''}"><i aria-hidden="true">${ok ? '✓' : i + 1}</i><div><b>${t}</b>${i === next ? `<p class="muted">${d}</p>${act ? `<div class="row2">${act}</div>` : ''}` : ''}</div></li>`).join('')}</ol>
    <button class="linkish" data-do="hideguide">Hide this guide</button></div>`;
};
// Starter code for the selected agent: Node (buyer.mjs), Python (web3.py) or an MCP client config.
// Only public values go in it; the agent key stays in the AGENT_KEY environment variable.
let stLang = 'node', stSvc = '', stEvery = '60';
// Ready-made agents: a name, safe limits and three APIs that fit together.
const TEMPLATES = [
  { k: 'token', name: 'Token watcher', apis: ['Token safety', 'Token holders', 'Contract check'], blurb: 'Checks a token before you touch it.' },
  { k: 'stocks', name: 'Stock tracker', apis: ['Stock price', 'Stock list', 'Stock basket'], blurb: 'Follows stock token prices on Robinhood Chain.' },
  { k: 'wallet', name: 'Wallet monitor', apis: ['Wallet activity', 'Approval check', 'Tx explain'], blurb: 'Watches a wallet and explains what it did.' },
  { k: 'launch', name: 'Launch scout', apis: ['Pons new launches', 'Pons token', 'Token safety'], blurb: 'Spots new Pons launches and checks them.' }];
let tpl = null, lastBuy = null, hook = null, hookSecret = null, hookBusy = false;
const tplIds = t => t.apis.map(n => S.services.find(s => s.name === n && s.active)?.id).filter(Boolean);
const tplLimits = t => { const p = Math.max(...tplIds(t).map(i => S.services.find(s => s.id === i).price), 0) / 1e6; return { per: String(Math.max(0.01, Math.ceil(p * 200) / 100)), day: '0.5' }; };
const tplBox = () => `<div style="margin-bottom:14px"><p class="muted" style="margin:0 0 8px">Start from a template, or fill it in yourself.</p><div class="chips">${TEMPLATES.filter(t => tplIds(t).length).map(t => `<button type="button" class="chip${tpl?.k === t.k ? ' on' : ''}" data-tpl="${t.k}">${t.name}</button>`).join('')}</div>${tpl ? `<p class="muted" style="margin-top:8px">${esc(tpl.blurb)} Uses ${tplIds(tpl).map(svcName).map(esc).join(', ')}.</p>` : ''}</div>`;
const hookPanel = a => {
  if (S.mode !== 'chain') return '';
  if (hook?.agent !== a.id && !hookBusy) { hookBusy = true; fetch('/api/hook?agent=' + a.id).then(r => r.json()).then(j => { hook = j; }).catch(() => { hook = { agent: a.id, on: false, err: true }; }).finally(() => { hookBusy = false; if (tab === 'agent' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) render(); }); }
  const st = hook?.agent === a.id ? (hook.on ? `<p style="margin-top:12px">On, sending to <span class="code">${esc(hook.host)}</span></p>` : `<p class="muted" style="margin-top:12px">${hook.err ? 'Could not read the webhook setting.' : 'Off.'}</p>`) : '<p class="muted" style="margin-top:12px">Checking…</p>';
  const sec = hookSecret && hookSecret.agent === a.id ? `<div class="keybox" style="margin-top:12px"><p class="muted">Signing secret, shown once. Use it to check the X-Kazvo-Signature header on each request.</p><pre class="key">${esc(hookSecret.secret)}</pre><p class="muted">Test ping: ${hookSecret.ping?.ok ? 'delivered' : 'did not arrive' + (hookSecret.ping?.status ? ' (HTTP ' + hookSecret.ping.status + ')' : hookSecret.ping?.error ? ' (' + esc(hookSecret.ping.error) + ')' : '')}</p><div class="row2"><button data-do="copysecret">Copy</button><button class="ghost" data-do="donesecret">I saved it</button></div></div>` : '';
  return `<div class="panel"><h3>Webhook</h3><p class="muted">Get each answer pushed to your server as soon as a Kazvo-hosted API delivers it, signed with a secret only you see. Saving it is a free signature, no transaction. <a href="/docs#webhooks" style="color:inherit">How it works</a></p>${st}${sec}<form data-act="hook">${input('Webhook URL', 'hookurl', '', 'type="url" placeholder="https://your-server.com/kazvo"')}<button>${hook?.on ? 'Replace webhook' : 'Save webhook'}</button></form>${hook?.on && hook.agent === a.id ? '<div class="row2"><button class="ghost" data-do="hookoff">Turn off</button></div>' : ''}</div>`; };
const HOOK_ERR = { https_only: 'Use an https:// address.', host_not_public: 'That address is not on the public internet.', host_does_not_resolve: 'That host name does not resolve.', not_the_owner: 'Only the wallet that owns this agent can set its webhook.', signature_expired: 'The signature took too long. Try again.', bad_url: 'That is not a valid URL.', plain_https_url_only: 'Use a plain https URL on port 443.', url_too_long: 'That URL is too long.' };
async function saveHook(url) {
  const a = S.account; if (!a || !api.signText) return toast('Connect your wallet first.', true);
  if (busy) return; busy = true; toast('Sign in your wallet. It is free and sends no transaction.');
  try {
    const time = Math.floor(Date.now() / 1000);
    const signature = await api.signText(`Kazvo webhook\nAgent: ${a.id}\nURL: ${url || 'off'}\nTime: ${time}`);
    const r = await fetch('/api/hook', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: a.id, url, time, signature }) }), j = await r.json();
    if (!r.ok) throw new Error(HOOK_ERR[j.error] || j.error || 'Could not save it.');
    hook = { agent: a.id, on: j.on, host: j.host }; hookSecret = j.on ? { agent: a.id, secret: j.secret, ping: j.ping } : null;
    toast(j.on ? (j.ping?.ok ? 'Webhook saved. The test ping arrived.' : 'Webhook saved, but the test ping did not arrive. Check your server.') : 'Webhook turned off.', j.on && !j.ping?.ok);
  } catch (e) { toast(/reject|denied|cancel/i.test(String(e?.message)) ? 'You cancelled it in your wallet.' : String(e?.message || e).slice(0, 160), true); }
  busy = false; render();
}
const EVERY = { '15': ['15 minutes', '*/15 * * * *'], '60': ['hour', '7 * * * *'], '360': ['6 hours', '7 */6 * * *'], '1440': ['day', '7 9 * * *'] };
const starter = a => {
  const svcs = S.services.filter(s => s.active); if (!svcs.length) return '';
  let s = svcs.find(x => String(x.id) === stSvc) || svcs[0]; const inp = info(s).input;
  const input = inp ? { [inp.key]: inp.placeholder || '' } : {}, js = JSON.stringify(input), price = Math.min(s.price, a.perCall);
  s = { ...s, endpoint: s.endpoint || 'https://seller.example/endpoint' };
  const M = cfg.market || '0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23', RPC = 'https://rpc.mainnet.chain.robinhood.com';
  const code = {
    node: `// npm install ethers, and save https://www.kazvo.xyz/sdk/buyer.mjs next to this file.
// Run: AGENT_KEY=0x... node buy.mjs
import { buy } from './buyer.mjs';

const trusted = { rpc: '${RPC}', chainId: 4663, market: '${M}' };
const r = await buy({
  url: '${s.endpoint}',
  input: ${js},
  accountId: ${a.id},        // agent "${a.name}"
  serviceId: ${s.id},        // ${s.name}
  maxPrice: ${price},        // $${(price / 1e6).toFixed(4)}, 6 decimals
  agentKey: process.env.AGENT_KEY,
  trusted
});
console.log(r.callId, r.result);`,
    python: `# pip install web3 requests
# Run: AGENT_KEY=0x... python buy.py
import os, json, requests
from web3 import Web3
from eth_account.messages import encode_defunct

RPC, CHAIN, MARKET = "${RPC}", 4663, "${M}"
ACCOUNT_ID, SERVICE_ID = ${a.id}, ${s.id}      # agent "${a.name}", ${s.name}
URL, MAX_PRICE = "${s.endpoint}", ${price}  # $${(price / 1e6).toFixed(4)}, 6 decimals
INPUT = ${js.replace(/"/g, '"')}

ABI = [{"type": "function", "name": "openCall", "stateMutability": "nonpayable", "outputs": [{"type": "uint256"}],
         "inputs": [{"type": "uint256"}, {"type": "uint256"}, {"type": "uint128"}, {"type": "bytes32"}]},
       {"type": "event", "name": "CallOpened", "anonymous": False, "inputs": [
         {"name": "callId", "type": "uint256", "indexed": True}, {"name": "accountId", "type": "uint256", "indexed": True},
         {"name": "serviceId", "type": "uint256", "indexed": True}, {"name": "price", "type": "uint256", "indexed": False},
         {"name": "inputHash", "type": "bytes32", "indexed": False}]}]

w3 = Web3(Web3.HTTPProvider(RPC))
agent = w3.eth.account.from_key(os.environ["AGENT_KEY"])
market = w3.eth.contract(address=Web3.to_checksum_address(MARKET), abi=ABI)
body = json.dumps(INPUT, separators=(",", ":"))

# 1. Pay into escrow
tx = market.functions.openCall(ACCOUNT_ID, SERVICE_ID, MAX_PRICE, Web3.keccak(text=body)).build_transaction(
    {"from": agent.address, "nonce": w3.eth.get_transaction_count(agent.address), "chainId": CHAIN})
rc = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(agent.sign_transaction(tx).raw_transaction))
call_id = market.events.CallOpened().process_receipt(rc)[0]["args"]["callId"]

# 2. Ask the seller, proving the call is ours
sig = agent.sign_message(encode_defunct(text=f"Kazvo call {call_id} on {CHAIN}:{MARKET.lower()}")).signature.hex()
sig = sig if sig.startswith("0x") else "0x" + sig
r = requests.post(URL, data=body, headers={"Content-Type": "application/json", "X-Call-Id": str(call_id), "X-Call-Signature": sig})
print(call_id, r.status_code, r.text)
# No answer by the deadline? Refund it from the app's Calls tab, or: node agent-example.mjs refund <call id>`,
    mcp: `{
  "mcpServers": {
    "kazvo": {
      "command": "node",
      "args": ["/path/to/kazvo-mcp.mjs"],
      "env": {
        "AGENT_KEY": "0x... the key of agent \\"${a.name}\\"",
        "MAX_PRICE": "${a.perCall}"
      }
    }
  }
}
// Save https://www.kazvo.xyz/sdk/kazvo-mcp.mjs and run: npm install ethers
// The server finds agent #${a.id} from its key and can buy any listed API up to $${(a.perCall / 1e6).toFixed(4)} a call.`,
    schedule: `# Runs agent "${a.name}" on a schedule with GitHub Actions: it buys ${s.name} every ${EVERY[stEvery][0]}.
# 1. In your GitHub repo: Settings > Secrets and variables > Actions > New secret: AGENT_KEY = the key you saved.
# 2. Save this file as .github/workflows/kazvo-agent.yml and commit buy.mjs (the Node tab) next to it, in the repo root.
# The key stays in GitHub's encrypted secrets. Kazvo never holds it; the on-chain caps still limit every call.
name: kazvo-agent-${a.id}
on:
  schedule:
    - cron: '${EVERY[stEvery][1]}'
  workflow_dispatch:
jobs:
  buy:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm install ethers@6 && curl -fsSL https://www.kazvo.xyz/sdk/buyer.mjs -o buyer.mjs
      - run: node buy.mjs
        env:
          AGENT_KEY: \${{ secrets.AGENT_KEY }}

# Own server instead? One crontab line (crontab -e), with AGENT_KEY in the environment:
# ${EVERY[stEvery][1]} cd /path/to/agent && node buy.mjs >> kazvo.log 2>&1`
  }[stLang];
  const runs = 1440 / Number(stEvery), perDay = runs * Math.min(s.price, a.perCall);
  return `<div class="panel starter"><h3>Use this agent</h3><p class="muted">Copy, set <span class="code">AGENT_KEY</span> to the key you saved, and run. The code holds no secret.</p>
    <div class="chips" style="margin-top:14px">${[['node', 'Node'], ['python', 'Python'], ['mcp', 'MCP config'], ['schedule', 'Schedule']].map(([k, v]) => `<button class="chip${stLang === k ? ' on' : ''}" data-lang="${k}">${v}</button>`).join('')}</div>
    ${stLang === 'mcp' ? '' : `<label style="margin-top:6px">API to buy<select id="stsvc">${svcs.map(x => `<option value="${x.id}"${x.id === s.id ? ' selected' : ''}>A${x.id} ${esc(x.name)} · ${f(x.price)}</option>`).join('')}</select></label>`}
    ${stLang === 'schedule' ? `<label style="margin-top:6px">How often<select id="stevery">${Object.entries(EVERY).map(([k, v]) => `<option value="${k}"${k === stEvery ? ' selected' : ''}>every ${v[0]}</option>`).join('')}</select></label>
      <p class="${perDay > a.dailyCap ? 'warn' : 'muted'}" style="margin-top:10px">${runs} call${runs > 1 ? 's' : ''} a day, up to ${f(perDay)} a day${perDay > a.dailyCap ? `, above this agent's ${f(a.dailyCap)} daily cap: calls past the cap are refused on-chain. Run less often or raise the cap.` : `, inside the ${f(a.dailyCap)} daily cap.`} Keep the agent funded; the Agent tab warns when credits run low.</p>` : ''}
    ${s.price > a.perCall && stLang !== 'mcp' ? `<p class="warn">This API costs ${f(s.price)}, above this agent's ${f(a.perCall)} per-call cap. Raise the cap in Limits first.</p>` : ''}
    <pre class="snip" id="stcode">${esc(code)}</pre><div class="row2"><button data-do="copycode">Copy code</button></div></div>`;
};
// Alerts: the app compares each fresh read of the chain with the last one this browser saw for this wallet,
// and notes what changed: your calls answered or refunded, a call past its deadline (refund available),
// someone buying your API, an agent low on credits. Kept in this browser only. With permission, a system
// notification is shown too when the tab is in the background.
const AK = () => S?.me ? 'kazvo-alerts:' + S.me.toLowerCase() : S?.mode === 'demo' ? 'kazvo-alerts:sandbox' : null;
try { localStorage.removeItem('kazvo-alerts:sandbox'); } catch {} // the sandbox starts fresh on every load
const ls = { get: k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let inboxOpen = false;
function checkAlerts() {
  if (!S || S.mode === 'live' || !AK()) return;
  const key = AK(), box = ls.get(key) || { seen: null, items: [], low: {} }, now = Date.now() / 1000, add = [];
  const name = id => S.services.find(x => x.id === id)?.name || 'Service ' + id;
  const cur = {};
  for (const c of S.calls) if (c.mine || c.selling) cur[c.id] = [c.status, c.mine ? 1 : 0, c.selling ? 1 : 0, c.status === 'Open' && c.deliverBy < now ? 1 : 0];
  if (box.seen) {
    for (const [id, [st, mine, sell, late]] of Object.entries(cur)) {
      const was = box.seen[id], cid = Number(id), c = S.calls.find(x => x.id === cid);
      if (mine && was && was[0] === 'Open' && st === 'Delivered') add.push(['ok', `Call #${id} answered`, `${name(c.serviceId)} delivered. Rate it in Calls.`]);
      if (mine && was && was[0] === 'Open' && st === 'Refunded') add.push(['warn', `Call #${id} refunded`, `${name(c.serviceId)} was late; ${f(c.price)} went back to the agent.`]);
      if (mine && late && !(was && was[3])) add.push(['warn', `Call #${id} is late`, `${name(c.serviceId)} missed its deadline. You can refund it in Calls.`]);
      if (sell && !was && st === 'Open') add.push(['ok', `New sale: ${name(c.serviceId)}`, `Call #${id} for ${f(c.price)}. Deliver before the deadline.`]);
      if (sell && was && was[0] === 'Open' && st === 'Refunded') add.push(['warn', `Sale #${id} refunded`, `${name(c.serviceId)} answered too late.`]);
    }
  }
  for (const a of S.accounts || []) {
    const per = (a.id === S.account?.id ? S.account.perCall : a.perCall) || 0, low = a.balance < Math.max(3 * per, 1);
    if (low && !box.low[a.id]) add.push(['warn', `Agent "${a.name}" is low on credits`, `${f(a.balance)} left. Fund it in the Agent tab.`]);
    box.low[a.id] = low;
  }
  box.seen = cur;
  if (add.length) {
    box.items = [...add.map(([k, t, d]) => ({ k, t, d, at: Date.now(), read: false })), ...box.items].slice(0, 30);
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') add.slice(0, 3).forEach(([, t, d]) => { try { new Notification(t, { body: d, tag: 'kazvo-' + t }); } catch {} });
    else toast(add[0][1]);
  }
  ls.set(key, box); bell();
}
function bell() {
  const b = $('#bell'); if (!b) return;
  const box = AK() && ls.get(AK()), n = box ? box.items.filter(x => !x.read).length : 0;
  b.hidden = !S || S.mode === 'live'; $('#bellc').hidden = !n; $('#bellc').textContent = n > 9 ? '9+' : n;
  if (inboxOpen) {
    const ago = t => { const m = (Date.now() - t) / 60000; return m < 1 ? 'now' : m < 60 ? Math.round(m) + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; };
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    $('#inbox').innerHTML = `<div class="ihead"><b>Alerts</b><button class="linkish" data-do="readall">Mark all read</button></div>${(box?.items || []).map(x => `<div class="ii ${x.k}${x.read ? '' : ' new'}"><i></i><div><b>${esc(x.t)}</b><p>${esc(x.d)}</p></div><span>${ago(x.at)}</span></div>`).join('') || '<p class="muted" style="padding:14px 0">Nothing yet. Answers, refunds, new sales and low credits show up here.</p>'}
      ${perm === 'default' ? '<button class="ghost" data-do="notify" style="width:100%;margin-top:10px">Also alert me when this tab is in the background</button>' : perm === 'granted' ? '<p class="muted" style="margin-top:10px;font-size:13px">Background alerts are on while the app is open in a tab.</p>' : ''}`;
  }
  $('#inbox').hidden = !inboxOpen;
}
// Check the agent's on-chain rules before asking the wallet, so a blocked buy says why instead of failing.
const precheck = s => { const a = S.account; if (S.mode !== 'chain' || !a) return;
  if (a.paused) throw new Error('PAUSED'); if (s.price > a.perCall) throw new Error('OVER_CALL_CAP'); if (s.price > a.balance) throw new Error('LOW_BALANCE');
  if (a.spent + s.price > a.dailyCap) throw new Error('OVER_DAILY_CAP'); if (a.allowlistOnly && !(a.allowed || []).includes(s.id)) throw new Error('NOT_ALLOWED'); };
const views = {
  market: () => `${intro()}${guide()}${favBox()}${packBox()}${S.services.length > 1 ? '<p class="muted" style="margin:0 0 10px"><a href="/compare" style="color:inherit">Compare APIs side by side →</a></p>' : ''}<input class="find" id="find" type="search" aria-label="Search services" placeholder="Search services" value="${esc(query)}"><div id="cards">${cards()}</div>`,
  agent: () => {
    const a = S.account, list = S.accounts || (a ? [{ id: a.id, name: a.name, balance: a.balance, paused: a.paused }] : []);
    // Switcher: every agent this wallet owns, plus a new one.
    const chips = list.length ? `<div class="chips">${list.map(x => `<button class="chip${!creating && a && x.id === a.id ? ' on' : ''}" data-pick="${x.id}">${esc(x.name)}<small>${f(x.balance)}</small></button>`).join('')}<button class="chip${creating || !a ? ' on' : ''}" data-do="newagent">+ New agent</button></div>` : '';
    const made = madeKey ? `<div class="panel keybox"><h3>${madeKey.rotated ? 'New key ready: save it now' : 'Agent ready: save its key now'}</h3><p class="muted">This key was made in your browser and is shown only once. Kazvo never sees or stores it. Anyone with it can spend this agent's credits within its limits, never more and never your wallet.</p>
      <pre class="key">${esc(madeKey.env)}</pre><div class="row2"><button data-do="copyenv">Copy</button><button class="ghost" data-do="dlenv">Download .env</button><button class="ghost" data-do="donekey">I saved it</button></div>
      <p class="muted" style="margin-top:14px">${madeKey.rotated ? 'Put it in your agent\'s .env in place of the old one and restart it. ' : ''}Next: send a little ETH on Robinhood Chain to <span class="code">${esc(madeKey.address)}</span> so the agent can pay gas, then fund it with credits below. Use it with the <a href="/docs#mcp" style="color:inherit">MCP server</a>, <a href="/sdk/buyer.mjs" style="color:inherit">buyer.mjs</a> or <a href="/sdk/agent-example.mjs" style="color:inherit">the example agent</a>.</p></div>` : '';
    if (!a || creating) return `${S.mode === 'demo' ? intro() : guide()}${chips}${made}<div class="panel" style="max-width:640px"><h3>${list.length ? 'Another agent' : 'Create an agent'}</h3><p class="muted">Its key can spend within these limits. Only you can change them. Press Make a key and the browser creates a fresh agent wallet for you.</p>
      ${tplBox()}${form('open', input('Name', 'name', tpl ? tpl.name : list.length ? 'agent ' + (list.length + 1) : 'scout', 'maxlength="40"') + `<label>Agent wallet address<span class="keyrow"><input name="key" id="newkey" value="${esc(pendingKey?.address || (S.mode === 'demo' ? '0x0000000000000000000000000000000000000001' : ''))}" required placeholder="0x…" autocomplete="off" spellcheck="false"><button type="button" class="ghost" data-do="genkey">Make a key</button></span></label>` + (pendingKey?.privateKey ? '<p class="muted warn">A new key is ready. You will see it once, right after the agent is created.</p>' : '') + input('Most it may pay per call, USD', 'per', tpl ? tplLimits(tpl).per : '0.02') + input('Daily cap, USD', 'day', tpl ? tplLimits(tpl).day : '1') + (tpl ? `<label class="check"><input type="checkbox" name="lock" checked>Only allow these ${tplIds(tpl).length} APIs${S.mode === 'chain' ? ` (${tplIds(tpl).length + 1} more wallet confirmations)` : ''}</label>` : ''), 'Create agent')}</div>`;
    // History and spending for the selected agent.
    const h = S.history || [], name = id => S.services.find(s => s.id === id)?.name || 'Service ' + id;
    const paid = h.filter(c => c.status === 'Delivered'), back = h.filter(c => c.status === 'Refunded'), open = h.filter(c => c.status === 'Open');
    const by = Object.values(paid.reduce((o, c) => { const k = c.serviceId; o[k] = o[k] || { id: k, n: 0, sum: 0 }; o[k].n++; o[k].sum += c.price; return o; }, {})).sort((x, y) => y.sum - x.sum);
    const cheapest = S.services.filter(x => x.active && !info(x).input && x.price <= a.perCall && (!a.allowlistOnly || a.allowed.includes(x.id))).sort((x, y) => x.price - y.price)[0];
    const low = a.balance < (cheapest?.price || a.perCall) * 3;
    const left = Math.max(0, a.dailyCap - a.spent);
    return `${guide()}${chips}${made}<div class="panels"><div class="panel"><h3>${esc(a.name)}${a.paused ? ' (paused)' : ''}</h3><p class="big">${f(a.balance)}</p>${low ? `<p class="warn">Running low: about ${cheapest ? Math.floor(a.balance / cheapest.price) : 0} cheap calls left. Add credits below.</p>` : ''}<p class="muted">Spent today: ${f(a.spent)} of ${f(a.dailyCap)}, ${f(left)} left</p><progress aria-label="Spent today" max="${a.dailyCap || 1}" value="${a.spent}"></progress>
      <p class="muted" style="margin-top:10px">Agent key <span class="code">${esc(a.agentKey.slice(0, 6) + '…' + a.agentKey.slice(-4))}</span>${S.mode === 'chain' ? ` · <a href="/agent/${a.id}" style="color:inherit">Public page</a>` : ''}</p>
      <div class="row2"><button data-do="pause" class="${a.paused ? '' : 'ghost'}">${a.paused ? 'Resume agent' : 'Pause agent'}</button><button data-do="stop" class="danger">Emergency stop</button><button data-do="rotkey" class="ghost">Replace key</button>${cheapest ? `<button data-do="testcall" data-id="${cheapest.id}" class="ghost">Run test call · ${f(cheapest.price)}</button>` : ''}</div>${field('fund', 'Add credits, USD', '5', 'Fund')}${field('withdraw', 'Take credits back, USD', '1', 'Withdraw')}</div>
    <div class="panel"><h3>Spending</h3><div class="stats"><div><b>${h.length}</b><span>calls</span></div><div><b>${f(paid.reduce((t, c) => t + c.price, 0))}</b><span>paid</span></div><div><b>${back.length}</b><span>refunded</span></div><div><b>${open.length}</b><span>waiting</span></div></div>
      ${by.length ? `<h3 style="margin-top:22px;font-size:16px">By service</h3>${by.map(x => `<div class="line"><span>${esc(name(x.id))} <small>${x.n} call${x.n > 1 ? 's' : ''}</small></span><b>${f(x.sum)}</b></div>`).join('')}` : `<p class="muted" style="margin-top:14px">${h.length ? 'Nothing paid yet. Waiting calls show below.' : 'No calls yet. Try Run test call.'}</p>`}
      ${h.length ? `<h3 style="margin-top:22px;font-size:16px">Latest calls</h3>${h.slice(0, 8).map(c => `<div class="line"><span>#${c.id} ${esc(name(c.serviceId))}</span><span class="st ${c.status}">${c.status}</span></div>`).join('')}` : ''}</div>
    <div class="panel"><h3>Limits</h3>${form('rules', input('Most it may pay per call, USD', 'per', a.perCall / 1e6) + input('Daily cap, USD', 'day', a.dailyCap / 1e6) + `<label class="check"><input type="checkbox" name="allow" ${a.allowlistOnly ? 'checked' : ''}>Only buy from allowed services</label>`, 'Save limits')}${a.allowlistOnly ? `<h3 style="margin-top:26px">Allowed services</h3>${S.services.map(s => `<label class="check" style="margin-top:12px"><input type="checkbox" data-allow="${s.id}" ${a.allowed.includes(s.id) ? 'checked' : ''}>A${s.id} ${esc(s.name)}</label>`).join('')}` : ''}</div>${hookPanel(a)}</div>${starter(a)}`; },
  sell: () => {
    const mine = S.services.filter(s => s.seller === 'you');
    const earned = mine.reduce((t, s) => t + Math.floor(s.volume * 99 / 100), 0), del = mine.reduce((t, s) => t + s.delivered, 0), ref = mine.reduce((t, s) => t + s.refunded, 0);
    const good = mine.reduce((t, s) => t + s.good, 0), rated = good + mine.reduce((t, s) => t + s.bad, 0);
    const kz = v => (Number(BigInt(v || 0) / 10n ** 15n) / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 });
    const card = s => `<div class="panel svcown"><p class="code">A${s.id}<span class="rep">${s.active ? 'Live' : 'Off'}${s.staked ? ' · Staked ' + kz(s.sellerStake) + ' KAZVO' : ''}${s.deposit?.backed ? ' · Deposit backed' : ''}</span></p><h3>${esc(s.name)}</h3>${S.mode === 'chain' ? `<p class="muted" style="margin-top:6px"><a href="/s/${s.id}" style="color:inherit">Public page</a> · <a href="/seller/${esc(S.me)}" style="color:inherit">Your seller profile</a> · <a href="/boost" style="color:inherit">${s.featured ? 'Featured' : 'Burn to Boost'}</a></p>` : ''}
      <div class="stats"><div><b>${f(Math.floor(s.volume * 99 / 100))}</b><span>earned</span></div><div><b>${s.delivered}</b><span>delivered</span></div><div><b>${s.refunded}</b><span>late</span></div><div><b>${s.rankScore ?? '–'}</b><span>rank score</span></div></div>
      <form data-act="upd" data-id="${s.id}">${input('Endpoint URL', 'url', s.endpoint, 'type="url"')}${input('Price per call, USD', 'price', s.price / 1e6)}<label class="check"><input type="checkbox" name="active" ${s.active ? 'checked' : ''}>Live: agents can buy it</label><button>Save changes</button></form><div class="row2"><button class="ghost" data-do="epcheck" data-url="${esc(s.endpoint)}" data-out="ep${s.id}" type="button">Test endpoint</button></div><div id="ep${s.id}"></div></div>`;
    return `${mine.length ? `<div class="panel" style="margin-bottom:14px"><h3>Your sales</h3><div class="stats"><div><b>${f(earned)}</b><span>earned, 99%</span></div><div><b>${del}</b><span>delivered</span></div><div><b>${ref}</b><span>refunded</span></div><div><b>${rated ? Math.round(100 * good / rated) + '%' : '–'}</b><span>rated good</span></div></div>
      <p class="muted" style="margin-top:14px">Rank higher with a KAZVO stake (<a href="/stake" style="color:inherit">Stake</a>), back a listing with a deposit (<a href="/deposit" style="color:inherit">Deposit</a>), and see how you compare on the <a href="/leaderboard" style="color:inherit">leaderboard</a>.</p></div>
      <div class="panels" style="margin-bottom:14px">${mine.map(card).join('')}</div>` : ''}
      <div class="panels"><div class="panel"><h3>List a service</h3><p class="muted">You keep 99% of every delivered call.</p>${form('list', input('Name', 'name', '', 'maxlength="60" placeholder="Page to text"') + input('Endpoint URL', 'url', '', 'type="url" placeholder="https://"') + input('Price per call, USD', 'price', '0.01') + input('Deliver within, seconds', 'win', '120', 'inputmode="numeric"'), 'List service')}<div class="row2"><button class="ghost" data-do="epcheck" type="button">Test endpoint first</button></div><div id="epcheck"></div></div>
      <div class="panel"><h3>${mine.length ? 'Selling tips' : 'Your services'}</h3><p class="muted" style="margin-top:6px">${mine.length ? 'Deliver before the deadline: a late call is refunded and lowers your rank. Wrap your endpoint with seller.mjs and it records each delivery on-chain for you.' : 'Services you list will show up here with their sales, rank, stake and deposit, and you can change the price or switch them off.'} <a href="/sell" style="color:inherit">Seller guide</a></p></div></div>`; },
  credits: () => `<div class="panels"><div class="panel"><h3>Convert</h3><p class="muted">1 USDG makes 1 credit, both ways, no fee.</p>${S.mode === 'chain' && cfg.testnet ? '<button data-do="faucet" class="ghost" style="margin-top:16px">Get 1,000 test USDG</button>' : ''}${field('mint', 'USDG to credits', '10', 'Convert')}${field('redeem', 'Credits to USDG', '1', 'Redeem')}</div>${S.mode === 'chain' && !S.vault ? '<div class="panel"><h3>Vault</h3><p class="muted">The vault is not live yet. Credits and the market work without it.</p></div>' : `<div class="panel"><h3>Vault</h3><p class="big">${f(S.principal)}</p><p class="muted">Interest ready: ${f(S.earned)}. Interest here is simulated, and a real strategy can lose money.</p><div class="row" style="margin-top:18px"><button data-do="claim" ${S.earned ? '' : 'disabled'}>Collect as credits</button><button data-do="drip" class="ghost" ${S.principal ? '' : 'disabled'}>Simulate 1%</button></div>${field('deposit', 'Deposit USDG', '100', 'Deposit')}${field('exit', 'Withdraw USDG', '100', 'Withdraw')}</div>`}</div>`,
  calls: () => lateBox() + answerBox() + (S.calls.length ? callBar() + `<div id="clist">${callList()}</div>` : empty('No calls yet', S.mode === 'live' ? 'Calls bought on the market will show up here.' : 'Calls your agent buys will show up here.', '<button data-tab="market">Browse services</button>'))
};
// draw() reads fresh state and renders. Switching tabs only renders the state already loaded, so it is
// instant; the data refreshes quietly in the background when it is older than 15 seconds.
let loadedAt = 0, refreshing = null;
async function draw() { S = await api.state(); loadedAt = Date.now(); render(); checkAlerts(); }
function refreshSoon() {
  if (refreshing || Date.now() - loadedAt < 15000) return;
  refreshing = api.state().then(x => { S = x; loadedAt = Date.now(); const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || ''); if (!busy && !typing) render(); checkAlerts(); }).catch(e => console.warn('refresh', e)).finally(() => { refreshing = null; });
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
document.oninput = e => { if (e.target.id === 'find') { query = e.target.value; $('#cards').innerHTML = cards(); } if (e.target.id === 'stsvc') { stSvc = e.target.value; return render(); } if (e.target.id === 'stevery') { stEvery = e.target.value; return render(); } if (e.target.id === 'cfind' || e.target.id === 'csvc') { cf[e.target.id === 'cfind' ? 'q' : 'svc'] = e.target.value; $('#clist').innerHTML = callList(); } };
async function doBuy(id, body) {
  lastBuy = id; const s = S.services.find(s => s.id === id); precheck(s);
  const b = body ?? (S.mode === 'chain' ? bodyFor(s) : '{}');
  const r = await api.openCall(id, s.price, s.endpoint, b); keepFav(id, b);
  if (r?.result !== undefined) { answer = { ...r, serviceId: id }; tab = 'calls'; history.replaceState(0, '', '#calls'); }
}
async function run(fn, done) {
  if (busy) return; busy = true; if (S.mode === 'chain') toast('Confirm in your wallet, then wait for the network.');
  lastBuy = null;
  try { await fn(); toast(done); } catch (e) {
    // Wallet errors often hide the real reason one or two levels down.
    const m = [e.reason, e.info?.error?.message, e.error?.message, e.shortMessage, e.message].filter(Boolean).join(' · '), k = Object.keys(WHY).find(k => m.includes(k));
    const rejected = e.code === 'ACTION_REJECTED' || /rejected|denied|cancel/i.test(m);
    const canAllow = k === 'NOT_ALLOWED' && lastBuy && S.account?.allowlistOnly;
    toast(canAllow ? `${svcName(lastBuy)} is not on this agent's allowlist.` : k ? WHY[k] : rejected ? 'You cancelled it in your wallet.' : 'That did not go through: ' + m.slice(0, 160), true, canAllow ? { do: 'allowbuy', id: lastBuy, label: 'Allow it and buy' } : null);
  }
  busy = false; await draw().catch(e => { console.warn(e); if (api.me) $('#connect').textContent = api.me.slice(0, 6) + '\u2026' + api.me.slice(-4); toast('Connected, but the network did not answer (' + String(e?.shortMessage || e?.message || e).slice(0, 80) + '). Pull to refresh in a moment.', true); });
}
const dollars = v => { const n = usd(Number(String(v).replace(',', '.'))); if (!(n > 0)) throw new Error('BAD_AMOUNT'); return n; };
document.onclick = e => {
  const b = e.target.closest('button'); if (!b) return; const id = +b.dataset.id;
  if (b.dataset.cf) { cf.st = b.dataset.cf; document.querySelectorAll('[data-cf]').forEach(x => x.classList.toggle('on', x === b)); $('#clist').innerHTML = callList(); return; }
  if (b.dataset.do === 'csv') return csv();
  if (b.dataset.do === 'hideguide') { try { localStorage.setItem('kazvo-guide-off', '1'); } catch {} return render(); }
  if (b.dataset.pick) { creating = false; api.selectAccount(+b.dataset.pick); return draw().catch(() => toast('Could not read that agent. Try again.', true)); }
  if (b.dataset.do === 'newagent') { creating = true; return render(); }
  if (b.dataset.tpl) { const t = TEMPLATES.find(t => t.k === b.dataset.tpl); tpl = tpl?.k === t.k ? null : t; return render(); }
  if (b.dataset.do === 'allowbuy') { $('#toast').textContent = ''; return run(async () => { await api.setAllowed(id, true); S = await api.state(); await doBuy(id); }, S.mode === 'chain' ? 'Allowed and bought. The result is in the Calls tab.' : 'Allowed. Call opened, payment held.'); }
  if (b.dataset.do === 'rotkey') {
    if (!S.account || !api.newKey) return;
    if (!confirm('Make a new key for this agent? The old key stops working as soon as you confirm. Credits, limits and history stay.')) return;
    const k = api.newKey(), nm = S.account.name;
    return run(async () => { await api.setRules({ agentKey: k.address }); if (k.privateKey) madeKey = { address: k.address, env: envFor(k, nm), rotated: true }; }, 'New key is live. The old one no longer works.');
  }
  if (b.dataset.do === 'hookoff') { if (confirm('Turn off the webhook for this agent?')) saveHook(''); return; }
  if (b.dataset.do === 'copysecret') { navigator.clipboard?.writeText(hookSecret?.secret || '').then(() => toast('Secret copied.')); return; }
  if (b.dataset.do === 'donesecret') { hookSecret = null; return render(); }
  if (b.dataset.do === 'rebuy') { const x = favsShown()[+b.dataset.i]; if (!x) return; return run(() => doBuy(x.sid, x.body), S.mode === 'chain' ? 'Bought again. The result is in the Calls tab.' : 'Call opened, payment held.'); }
  if (b.dataset.do === 'pinfav' || b.dataset.do === 'delfav') { const x = favsShown()[+b.dataset.i]; if (!x) return; const all = favs(), i = all.findIndex(y => y.sid === x.sid && y.body === x.body); if (i < 0) return; if (b.dataset.do === 'delfav') all.splice(i, 1); else all[i].pin = !all[i].pin; setFavs(all.sort((a, c) => (c.pin - a.pin) || c.at - a.at)); return render(); }
  if (b.dataset.do === 'refundall') { const l = lateMine(); if (!l.length) return; return run(async () => { let k = 0; for (const c of l) { if (S.mode === 'chain') toast(`Refund ${++k} of ${l.length}: call #${c.id}. Confirm in your wallet.`); await api.refund(c.id); } }, `${l.length} call${l.length > 1 ? 's' : ''} refunded to the agent.`); }
  if (b.dataset.do === 'genkey') { if (!api.newKey) return; pendingKey = api.newKey(); const el = document.getElementById('newkey'); if (el) el.value = pendingKey.address; return toast(pendingKey.privateKey ? 'New agent key made in your browser. You will see it once, right after the agent is created.' : 'Sandbox address filled in.'); }
  if (b.dataset.do === 'copyenv') { navigator.clipboard?.writeText(madeKey.env).then(() => toast('Copied. Keep it somewhere safe.')); return; }
  if (b.dataset.do === 'dlenv') { const u = URL.createObjectURL(new Blob([madeKey.env], { type: 'text/plain' })); const l = document.createElement('a'); l.href = u; l.download = 'kazvo-agent.env'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); return; }
  if (b.dataset.lang) { stLang = b.dataset.lang; return render(); }
  if (b.dataset.do === 'epcheck') {
    const url = b.dataset.url || b.closest('.panel')?.querySelector('form[data-act="list"] input[name="url"]')?.value?.trim(), out = $('#' + (b.dataset.out || 'epcheck'));
    if (!url) return toast('Type the endpoint URL first.');
    out.innerHTML = '<p class="muted" style="margin-top:12px">Calling your endpoint the way a buyer would…</p>'; b.disabled = true;
    fetch('/api/sellcheck', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) }).then(r => r.json()).then(j => {
      const ic = { pass: '✓', warn: '!', fail: '✕' };
      out.innerHTML = j.error ? `<p class="warn">That is not a valid URL.</p>` : `<div class="epc">${j.checks.map(c => `<p class="${c.level}"><i>${ic[c.level]}</i>${esc(c.text)}</p>`).join('')}<p class="muted">${j.ok ? 'Ready for buyers.' : 'Fix the red items before buyers find it.'} Guide: <a href="/sell" style="color:inherit">kazvo.xyz/sell</a></p></div>`;
    }).catch(() => { out.innerHTML = '<p class="warn">The check could not run. Try again.</p>'; }).finally(() => { b.disabled = false; });
    return;
  }
  if (b.id === 'bell') { inboxOpen = !inboxOpen; return bell(); }
  if (b.dataset.do === 'readall') { const k = AK(), box = k && ls.get(k); if (box) { box.items.forEach(x => x.read = true); ls.set(k, box); } return bell(); }
  if (b.dataset.do === 'notify') { Notification.requestPermission().then(() => bell()); return; }
  if (b.dataset.do === 'copycode') { navigator.clipboard?.writeText($('#stcode').textContent).then(() => toast('Code copied.')); return; }
  if (b.dataset.do === 'stop') {
    const a = S.account; if (!a) return;
    if (!confirm(`Emergency stop for "${a.name}"?\n\n1. Pause it: its key can no longer buy anything.\n2. Take all its credits (${f(a.balance)}) back to your wallet's credits.\n\nYour wallet asks you to confirm each step. Calls already waiting finish or refund to the agent as usual.`)) return;
    return run(async () => { if (!a.paused) await api.setRules({ paused: true }); const now = (await api.state()).account; if (now?.balance > 0) await api.withdraw(now.balance); }, 'Agent stopped: paused and emptied. Resume it any time.');
  }
  if (b.dataset.do === 'donekey') { if (confirm('The key will not be shown again. Did you save it?')) { madeKey = null; render(); } return; }
  if (b.dataset.do === 'testcall') { const s = S.services.find(s => s.id === id); return run(async () => { lastBuy = id; precheck(s); const r = await api.openCall(id, s.price, s.endpoint, '{}'); if (r?.result !== undefined) { answer = { ...r, serviceId: id }; tab = 'calls'; history.replaceState(0, '', '#calls'); } }, S.mode === 'chain' ? 'Test call paid and answered. See the Calls tab.' : 'Test call opened. See the Calls tab.'); }
  if (b.dataset.tab) { tab = b.dataset.tab; history.replaceState(0, '', '#' + tab); scrollTo(0, 0); render(); return refreshSoon(); }
  if (b.id === 'connect' || b.dataset.connect) { if (S.mode === 'chain') return; if (!cfg.market) return toast('Contracts are not deployed yet. Use /deploy first. The demo works without a wallet.', true); return run(async () => { api = await createChain(cfg); remember(true); $('#connect').textContent = api.me.slice(0, 6) + '\u2026' + api.me.slice(-4); toast('Wallet connected. Loading your account…'); }, 'Wallet connected.'); }
  const acts = { setup: [async () => { if (!S.account) await api.openAccount('scout', '0x0000000000000000000000000000000000000001', usd(0.02), usd(1)); await api.mint(usd(10)); await api.fund(usd(5)); }, 'Demo agent ready. Buy any call up to $0.02.'],
    buy: [() => doBuy(id),
      S.mode === 'chain' ? 'Paid and answered. The result is in the Calls tab.' : 'Call opened. Payment is held. See the Calls tab.'], pause: [() => api.setRules({ paused: !S.account.paused }), S.account?.paused ? 'Agent resumed.' : 'Agent paused.'],
    deliver: [() => api.deliver(id), 'Delivered. Seller paid.'], refund: [() => api.refund(id), 'Refunded to the agent.'], good: [() => api.rate(id, true), 'Rating saved.'], bad: [() => api.rate(id, false), 'Rating saved.'],
    claim: [() => api.claim(), 'Interest collected as credits.'], drip: [() => api.simulateYield(), 'Simulated interest added.'], faucet: [() => api.faucet(), '1,000 test USDG added.'] };
  if (acts[b.dataset.do]) run(...acts[b.dataset.do]);
};
document.onsubmit = e => {
  e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)), a = e.target.dataset.act;
  const acts = { open: [async () => { const key = d.key.trim(); await api.openAccount(d.name, key, dollars(d.per), dollars(d.day)); if (pendingKey?.privateKey && pendingKey.address.toLowerCase() === key.toLowerCase()) madeKey = { address: pendingKey.address, env: envFor(pendingKey, d.name) }; pendingKey = null; creating = false;
      const t = tpl; tpl = null; if (t) { const ids = tplIds(t); stSvc = String(ids[0] || ''); if (d.lock && ids.length) { await api.setRules({ allowlistOnly: true }); for (const i of ids) await api.setAllowed(i, true); } } }, 'Agent created. Now fund it.'], rules: [() => api.setRules({ perCall: dollars(d.per), dailyCap: dollars(d.day), allowlistOnly: !!d.allow }), 'Limits saved.'],
    list: [() => api.listService(d.name, d.url, dollars(d.price), Math.round(+d.win)), 'Service listed.'],
    upd: [() => api.updateService(+e.target.dataset.id, d.url.trim(), dollars(d.price), !!d.active), 'Service updated.'], fund: [() => api.fund(dollars(d.a)), 'Agent funded.'], withdraw: [() => api.withdraw(dollars(d.a)), 'Credits withdrawn.'], mint: [() => api.mint(dollars(d.a)), 'Credits added.'],
    redeem: [() => api.redeem(dollars(d.a)), 'Redeemed to USDG.'], deposit: [() => api.deposit(dollars(d.a)), 'Deposited.'], exit: [() => api.exit(dollars(d.a)), 'Withdrawn from the vault.'] };
  if (a === 'hook') return saveHook(d.hookurl.trim());
  if (a === 'pack') return runPack(e.target.dataset.k, (d.v || '').trim());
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

// Keep reading the chain while the app is open, so alerts arrive without switching tabs.
setInterval(() => { if (S && S.mode !== 'live') { loadedAt = 0; refreshSoon(); } }, 30000);
