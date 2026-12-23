import { connectWallet, autoConnect } from '/wallet.js';
// KAZVO holder access: tiers by KAZVO held (wallet + staked), sign one message a day to use the free
// Pons services here, or sign once for an API key that bots and the MCP server can use.
const $ = s => document.querySelector(s);
// Wallet stays disconnected on this site after the person presses Disconnect, until they connect again.
const walletOff = () => { try { return localStorage.getItem('kazvo-wallet-off') === '1'; } catch { return false; } };
const walletOn = () => { try { localStorage.removeItem('kazvo-wallet-off'); } catch {} };

const num = x => Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const today = () => new Date().toISOString().slice(0, 10);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const say = (t, bad = false) => { $('#status').textContent = t; $('#status').classList.toggle('bad', bad); };
let me = null, info = null, sig = null, busy = false, tiers = [], svcs = {};
const key = a => `kazvo-holder:${a.toLowerCase()}:${today()}`;
const hex = s => '0x' + [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('');
const keyMessage = (a, t) => `Kazvo holder API key\nWallet: ${a.toLowerCase()}\nIssued: ${t}\nA new key replaces any older one.`;

function buttons() {
  const ok = !!(me && info?.holder && sig && info.leftToday > 0 && !busy);
  $('#run-token').disabled = $('#run-launches').disabled = $('#run-more').disabled = !ok;
  $('#sign').disabled = !(me && info?.holder && !sig && !busy);
  $('#mkkey').disabled = !(me && info?.holder && !busy);
}

function drawTiers() {
  if (!tiers.length) return;
  $('#tiers').innerHTML = tiers.map(t => `<div class="tier${info?.tier === t.name ? ' me' : ''}"><b>${esc(t.name)}</b><span>${num(t.min)} KAZVO</span><em>${t.daily} calls a day</em></div>`).join('');
}

async function load() {
  const base = await fetch('/api/holder').then(r => r.json()).catch(() => null);
  if (base?.tiers) { tiers = base.tiers; drawTiers(); }
  if (Array.isArray(base?.services)) { svcs = Object.fromEntries(base.services.map(x => [x.id, x])); more(); }
  if (base && !base.live) say(base.note || 'Holder access is not on yet.');
  if (!me) return buttons();
  const r = await fetch('/api/holder?address=' + me).then(r => r.json()).catch(() => null);
  if (!r || r.error) { say('Could not read your balance right now. Try again in a moment.', true); return buttons(); }
  info = r; drawTiers();
  $('#bal').textContent = num(r.balance) + ' KAZVO';
  $('#stk').textContent = num(r.staked || 0) + ' KAZVO';
  $('#tier').textContent = r.tier ? `${r.tier} · ${r.dailyFree} a day` : 'None yet';
  $('#left').textContent = r.holder ? `${r.leftToday} of ${r.dailyFree}` : '–';
  $('#next').textContent = r.nextTier ? `${r.nextTier.name}: ${num(r.nextTier.needMore)} more` : (r.tier ? 'Top tier' : '–');
  $('#badge').innerHTML = r.tier ? `<span class="badge">${esc(r.tier.toUpperCase())}</span>` : '';
  sig = sessionStorage.getItem(key(me));
  if (!r.holder) say(`This wallet counts ${num(r.counted)} KAZVO (wallet + 2 x staked). Free lookups start at ${num(r.required)}.`);
  else if (!sig) say('You hold enough KAZVO. Sign today\'s message to start, or create an API key below.');
  else if (r.leftToday <= 0) say('No free lookups left today. They reset at 00:00 UTC.');
  else say('Ready. Pick a service.');
  buttons();
}

// Same login as the rest of the site (wallet.js): Privy in any browser, or the browser's own wallet.
let eth = null;
async function connect(silent = false) {
  try {
    const w = silent ? await autoConnect() : await connectWallet();
    if (!w) return load();
    eth = w.provider; const a = w.address; me = a; $('#who').textContent = short(a); $('#connect').textContent = short(a); await load();
  } catch (e) { say(/NO_WALLET/.test(String(e?.message)) ? 'No wallet found on this device.' : 'You cancelled the connection.', true); load(); }
}

async function sign() {
  if (!me || !info) return;
  busy = true; buttons();
  try {
    const msg = info.message || `Kazvo holder access\nWallet: ${me.toLowerCase()}\nDay: ${today()}`;
    sig = await eth.request({ method: 'personal_sign', params: [hex(msg), me] });
    sessionStorage.setItem(key(me), sig); say('Signed. Pick a service.');
  } catch { say('You cancelled the signature.', true); }
  busy = false; buttons();
}

async function makeKey() {
  if (!me || !info?.holder) return;
  if (info.hasKey && !confirm('This wallet already has an API key. A new one replaces it, and the old key stops working. Continue?')) return;
  busy = true; buttons(); say('Sign the message in your wallet. It is free and sends no transaction.');
  try {
    const issued = Math.floor(Date.now() / 1000);
    const s = await eth.request({ method: 'personal_sign', params: [hex(keyMessage(me, issued)), me] });
    const r = await fetch('/api/holder', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'key', address: me, signature: s, issued }) });
    const j = await r.json();
    if (!r.ok) say(j.error || 'Could not create the key.', true);
    else {
      info.hasKey = true; $('#keybox').hidden = false; $('#key').value = j.key;
      $('#curl').textContent = `curl -X POST https://www.kazvo.xyz/api/holder \\\n  -H "Authorization: Bearer ${j.key}" \\\n  -H "content-type: application/json" \\\n  -d '{"service":"pons-token","input":{"token":"0x3905174c070469491602736639b6db58efbed62e"}}'`;
      $('#mcpenv').textContent = `"env": { "KAZVO_HOLDER_KEY": "${j.key}" }`;
      say(`API key created for the ${j.tier} tier (${j.dailyFree} calls a day). Copy it now, it is not shown again.`);
    }
  } catch { say('You cancelled the signature.', true); }
  busy = false; buttons();
}

async function call(service, input) {
  busy = true; buttons(); say('Working…');
  try {
    const r = await fetch('/api/holder', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: me, signature: sig, service, input }) });
    const j = await r.json();
    if (r.status === 401) { sessionStorage.removeItem(key(me)); sig = null; say('Your signature is for another day. Sign again.', true); }
    else if (!r.ok) say(j.error || 'The lookup failed.', true);
    else { info.leftToday = j.leftToday; $('#left').textContent = `${j.leftToday} of ${info.dailyFree}`; say(`Done. ${j.leftToday} free calls left today.`); $('#out').hidden = false; $('#out').textContent = JSON.stringify(j.result, null, 2); }
  } catch { say('Network error. Try again.', true); }
  busy = false; buttons();
}

$('#connect').addEventListener('click', () => connect());
$('#sign').addEventListener('click', sign);
$('#mkkey').addEventListener('click', makeKey);
$('#copykey').addEventListener('click', () => { navigator.clipboard?.writeText($('#key').value).then(() => { $('#copykey').textContent = 'Copied'; setTimeout(() => { $('#copykey').textContent = 'Copy'; }, 1500); }); });
$('#run-token').addEventListener('click', () => {
  const t = $('#tok').value.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(t)) return say('Enter a token address (0x followed by 40 characters).', true);
  call('pons-token', { token: t });
});
// "More free data": one picker, one input whose meaning follows the service.
const FIELD = { 'token-burns': ['token', 'Token address 0x…', '0x3905174c070469491602736639b6db58efbed62e'], 'token-lookup': ['token', 'Token address 0x…', '0x3905174c070469491602736639b6db58efbed62e'],
  'wallet-check': ['address', 'Wallet or contract 0x…', ''], 'stock-price': ['symbol', 'Stock symbol, e.g. NVDA', 'NVDA'], 'stock-basket': ['symbols', 'Symbols, e.g. NVDA,AAPL,TSLA', 'NVDA,AAPL,TSLA'], 'agent-report': ['account', 'Agent account number, e.g. 1', '1'], 'token-safety': ['token', 'Token address', '0x3905174c070469491602736639b6db58efbed62e'], 'contract-check': ['address', 'Contract address', '0x37E5C58A8bB69185aDaD7e9455a32f5D6d292d23'], 'token-holders': ['token', 'Token address', '0x3905174c070469491602736639b6db58efbed62e'], 'tx-explain': ['tx', 'Transaction hash 0x…', ''], 'wallet-activity': ['address', 'Wallet address 0x…', ''], 'approval-check': ['address', 'Wallet address 0x…', ''] };
function more() {
  const id = $('#msvc').value, f = FIELD[id], s = svcs[id];
  $('#minput').hidden = !f; if (f) { $('#minput').placeholder = f[1]; $('#minput').value = f[2]; }
  $('#mabout').textContent = (s?.about || '') + (s?.earlyAccessUntil ? ` · Holder early access until ${new Date(s.earlyAccessUntil).toUTCString().slice(5, 22)} UTC.` : '');
  [...$('#msvc').options].forEach(o => { const e = svcs[o.value]?.earlyAccessUntil; o.textContent = o.textContent.replace(/ · early access$/, '') + (e ? ' · early access' : ''); });
}
$('#msvc').addEventListener('change', more);
$('#run-more').addEventListener('click', () => {
  const id = $('#msvc').value, f = FIELD[id], v = $('#minput').value.trim();
  if (f && !v) return say('Fill in the field first.', true);
  call(id, f ? { [f[0]]: v } : {});
});
$('#run-launches').addEventListener('click', () => call('pons-launches', { type: $('#ltype').value, limit: Number($('#limit').value) }));
connect(true);
window.ethereum?.on?.('accountsChanged', a => { me = a[0] || null; sig = null; info = null; $('#keybox').hidden = true; if (me) { $('#who').textContent = short(me); $('#connect').textContent = short(me); } load(); });
