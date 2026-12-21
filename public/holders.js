// KAZVO holder access: sign one message a day, then call the free Pons services through /api/holder.
const $ = s => document.querySelector(s);
const num = x => Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const today = () => new Date().toISOString().slice(0, 10);
const say = (t, bad = false) => { $('#status').textContent = t; $('#status').classList.toggle('bad', bad); };
let me = null, info = null, sig = null, busy = false;
const key = a => `kazvo-holder:${a.toLowerCase()}:${today()}`;
const hex = s => '0x' + [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('');

function buttons() {
  const ok = !!(me && info?.holder && sig && info.leftToday > 0 && !busy);
  $('#run-token').disabled = $('#run-launches').disabled = !ok;
  $('#sign').disabled = !(me && info?.holder && !sig && !busy);
}

async function load() {
  const base = await fetch('/api/holder').then(r => r.json()).catch(() => null);
  if (base) { $('#req').textContent = num(base.required); $('#daily').textContent = base.dailyFree; $('#need').textContent = num(base.required) + ' KAZVO'; }
  if (base && !base.live) say(base.note || 'Holder access is not on yet.');
  if (!me) return buttons();
  const r = await fetch('/api/holder?address=' + me).then(r => r.json()).catch(() => null);
  if (!r || r.error) { say('Could not read your balance right now. Try again in a moment.', true); return buttons(); }
  info = r;
  $('#bal').textContent = num(r.balance) + ' ' + (r.symbol || 'KAZVO');
  $('#left').textContent = r.holder ? `${r.leftToday} of ${r.dailyFree}` : '–';
  $('#badge').innerHTML = r.holder ? '<span class="badge">HOLDER</span>' : '';
  sig = sessionStorage.getItem(key(me));
  if (!r.holder) say(`This wallet holds ${num(r.balance)} KAZVO. Free lookups need ${num(r.required)}.`);
  else if (!sig) say('You hold enough KAZVO. Sign today\'s message to start.');
  else if (r.leftToday <= 0) say('No free lookups left today. They reset at 00:00 UTC.');
  else say('Ready. Pick a service.');
  buttons();
}

async function connect() {
  const eth = window.ethereum;
  if (!eth) { say('No browser wallet found. Open this page in MetaMask, Rabby or another wallet browser.', true); return; }
  try {
    const [a] = await eth.request({ method: 'eth_requestAccounts' });
    me = a; $('#who').textContent = short(a); $('#connect').textContent = short(a); await load();
  } catch { say('You cancelled the connection.', true); }
}

async function sign() {
  if (!me || !info) return;
  busy = true; buttons();
  try {
    const msg = info.message || `Kazvo holder access\nWallet: ${me.toLowerCase()}\nDay: ${today()}`;
    sig = await window.ethereum.request({ method: 'personal_sign', params: [hex(msg), me] });
    sessionStorage.setItem(key(me), sig); say('Signed. Pick a service.');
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

$('#connect').addEventListener('click', connect);
$('#sign').addEventListener('click', sign);
$('#run-token').addEventListener('click', () => {
  const t = $('#tok').value.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(t)) return say('Enter a token address (0x followed by 40 characters).', true);
  call('pons-token', { token: t });
});
$('#run-launches').addEventListener('click', () => call('pons-launches', { type: $('#ltype').value, limit: Number($('#limit').value) }));
if (window.ethereum) window.ethereum.request({ method: 'eth_accounts' }).then(a => a?.length ? connect() : load()).catch(load); else load();
window.ethereum?.on?.('accountsChanged', a => { me = a[0] || null; sig = null; info = null; if (me) { $('#who').textContent = short(me); $('#connect').textContent = short(me); } load(); });
