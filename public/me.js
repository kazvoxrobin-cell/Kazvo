import { connectWallet, autoConnect } from '/wallet.js';
// My KAZVO: one wallet's tier, quota, stake, votes, and (signed) API key status, lookup history and holder proofs.
const $ = s => document.querySelector(s);
// Wallet stays disconnected on this site after the person presses Disconnect, until they connect again.
const walletOff = () => { try { return localStorage.getItem('kazvo-wallet-off') === '1'; } catch { return false; } };
const walletOn = () => { try { localStorage.removeItem('kazvo-wallet-off'); } catch {} };

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = x => Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const today = () => new Date().toISOString().slice(0, 10);
const hex = s => '0x' + [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('');
const b64u = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const when = t => new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
const say = (t, bad = false) => { $('#status').textContent = t; $('#status').classList.toggle('bad', bad); };
const boost = k => k >= 1e7 ? 'x1.5' : k >= 1e6 ? 'x1.25' : k >= 1e5 ? 'x1.1' : 'none yet';
let me = null, sig = null, busy = false;
const sigKey = a => `kazvo-holder:${a.toLowerCase()}:${today()}`;
const holderMessage = a => `Kazvo holder access\nWallet: ${a.toLowerCase()}\nDay: ${today()}`;
const proofMessage = (a, app, t) => `Kazvo holder proof\nWallet: ${a.toLowerCase()}\nFor: ${app}\nIssued: ${t}`;
const buttons = () => { $('#sign').disabled = !me || !!sig || busy; $('#mkproof').disabled = !me || busy; };

async function load() {
  buttons();
  if (!me) return;
  say('Reading the chain…');
  const r = await fetch(`/api/me?address=${me}${sig ? '&signature=' + sig : ''}`).then(r => r.json()).catch(() => null);
  if (!r || r.error) return say(r?.error || 'Could not read this wallet right now. Try again in a moment.', true);
  if (r.signatureError) { sessionStorage.removeItem(sigKey(me)); sig = null; buttons(); }
  say('');
  $('#tier').textContent = r.tier || 'No tier yet';
  $('#badge').innerHTML = (r.tier ? `<span class="badge">${esc(r.tier.toUpperCase())}</span>` : '') + (r.holdBadge ? ` <span class="badge">${esc(r.holdBadge.toUpperCase())}</span>` : '');
  $('#tierhint').textContent = r.nextTier ? `${num(r.nextTier.needMore)} more counted KAZVO to ${r.nextTier.name} (${r.nextTier.daily} calls a day)` : 'Top tier.';
  $('#tierbar').style.width = (r.nextTier ? Math.min(100, 100 * r.counted / r.nextTier.min) : 100) + '%';
  $('#held').textContent = num(r.held) + ' KAZVO'; $('#staked').textContent = num(r.staked) + ' KAZVO'; $('#counted').textContent = num(r.counted) + ' KAZVO';
  $('#left').textContent = r.dailyFree ? `${r.leftToday} / ${r.dailyFree}` : '0';
  const bx = r.burnExtra || { perDay: 0, grants: [] };
  $('#extra').innerHTML = bx.perDay ? `+${bx.perDay} a day, until ${when(Math.min(...bx.grants.map(g => g.until)))}` : '<a href="/boost#quota" style="color:inherit">none, burn for more</a>';
  $('#held-days').textContent = r.daysHeld == null ? '–' : `${r.daysHeld} day${r.daysHeld === 1 ? '' : 's'}${r.holdBadge ? ' · ' + r.holdBadge : ''}`;
  $('#used').textContent = r.usedToday; $('#daily').textContent = r.dailyFree ? r.dailyFree + ' a day' : 'needs 1,000,000 counted KAZVO';
  const s = r.stake || { staked: r.staked, leaving: 0, unlockAt: null };
  $('#s-staked').textContent = num(s.staked) + ' KAZVO'; $('#s-leaving').textContent = s.leaving ? num(s.leaving) + ' KAZVO' : 'none';
  $('#s-unlock').textContent = s.leaving && s.unlockAt ? when(s.unlockAt) : '–'; $('#s-boost').textContent = boost(s.staked);
  $('#votes').innerHTML = r.votes.map(v => `<li><span>${esc(v.question)}</span><span>${v.choice ? esc(v.choice) : 'not voted'}</span></li>`).join('') || '<li><span>No polls</span><span></span></li>';
  if (r.private) {
    $('#key').textContent = r.apiKey?.active ? `active, created ${new Date(r.apiKey.issuedAt).toUTCString().slice(5, 22)} UTC` : 'none, create one on /holders';
    $('#hist').innerHTML = (r.history || []).map(x => `<li><span>${esc(x.service)} · ${esc(x.via)}</span><span>${when(x.at)}</span></li>`).join('') || '<li><span>No free lookups yet</span><span></span></li>';
  } else { $('#key').textContent = 'sign to see'; $('#hist').innerHTML = ''; }
}

// Same login as the rest of the site (wallet.js): Privy in any browser, or the browser's own wallet.
let eth = null;
async function connect(silent = false) {
  try { const w = silent ? await autoConnect() : await connectWallet(); if (!w) return buttons(); eth = w.provider; const a = w.address; me = a; $('#connect').textContent = short(a); sig = sessionStorage.getItem(sigKey(a)); await load(); }
  catch (e) { say(/NO_WALLET/.test(String(e?.message)) ? 'No wallet found on this device.' : 'You cancelled the connection.', true); buttons(); }
}
async function sign() {
  busy = true; buttons();
  try { sig = await eth.request({ method: 'personal_sign', params: [hex(holderMessage(me)), me] }); sessionStorage.setItem(sigKey(me), sig); }
  catch { say('You cancelled the signature.', true); }
  busy = false; await load();
}
async function proof() {
  const app = $('#app').value.trim().replace(/\s+/g, ' ');
  if (!app) return say('Type the app or group name first.', true);
  busy = true; buttons();
  try {
    const t = Math.floor(Date.now() / 1000);
    const s = await eth.request({ method: 'personal_sign', params: [hex(proofMessage(me, app, t)), me] });
    const p = 'kzp_' + b64u(JSON.stringify({ a: me, f: app, i: t, s }));
    $('#proofout').hidden = false; $('#proofacts').hidden = false; $('#proofout').textContent = p;
    say(`Proof ready for "${app}". Paste it there within 15 minutes.`);
  } catch { say('You cancelled the signature.', true); }
  busy = false; buttons();
}
$('#connect').addEventListener('click', () => connect());
$('#sign').addEventListener('click', sign);
$('#mkproof').addEventListener('click', proof);
$('#copyproof').addEventListener('click', () => navigator.clipboard?.writeText($('#proofout').textContent).then(() => { $('#copyproof').textContent = 'Copied'; setTimeout(() => { $('#copyproof').textContent = 'Copy proof'; }, 1500); }));
connect(true);
window.ethereum?.on?.('accountsChanged', a => { me = a[0] || null; sig = me ? sessionStorage.getItem(sigKey(me)) : null; $('#connect').textContent = me ? short(me) : 'Connect wallet'; load(); });
