// Holder voting: read the polls from /api/vote, sign a choice with the connected wallet, post it back.
const $ = s => document.querySelector(s);
// Wallet stays disconnected on this site after the person presses Disconnect, until they connect again.
const walletOff = () => { try { return localStorage.getItem('kazvo-wallet-off') === '1'; } catch { return false; } };
const walletOn = () => { try { localStorage.removeItem('kazvo-wallet-off'); } catch {} };

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = x => Number(x).toLocaleString('en-US', { maximumFractionDigits: 0 });
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const hex = s => '0x' + [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('');
const when = iso => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
const voteMessage = (poll, choice, a) => `Kazvo vote\nPoll: ${poll}\nChoice: ${choice}\nWallet: ${a.toLowerCase()}`;
let me = null, data = null, busy = false, note = {};

function draw() {
  if (!data) return;
  if (!data.live) { $('#polls').innerHTML = '<div class="card poll"><p class="hint" style="margin:0">Voting opens when KAZVO is live.</p></div>'; return; }
  $('#polls').innerHTML = data.polls.map(p => {
    const open = p.state === 'open', can = open && me && !busy;
    const choices = p.results.map(c => `<button class="ch${p.yourChoice === c.id ? ' mine' : ''}" data-poll="${esc(p.id)}" data-choice="${esc(c.id)}" ${can ? '' : 'disabled'}><span class="fill" style="width:${c.share}%"></span><span class="in"><span><b>${esc(c.label)}${p.yourChoice === c.id ? '<span class="you">YOUR VOTE</span>' : ''}</b><small>${esc(c.about)}</small></span><span class="pc">${c.share}%<span>${num(c.weight)} KAZVO · ${c.voters} voter${c.voters === 1 ? '' : 's'}</span></span></span></button>`).join('');
    const status = open ? `Open until ${when(p.closes)}` : p.state === 'closed' ? `Closed ${when(p.closes)} · final count` : `Opens ${when(p.opens)}`;
    const help = !open ? '' : !me ? 'Connect a wallet to vote.' : `Tap a choice to sign your vote. You need ${num(p.minToVote)} KAZVO (wallet + 2 x staked).`;
    return `<div class="card poll"><p class="eyebrow">${esc(status)}</p><h2 style="margin-top:10px">${esc(p.question)}</h2><div class="meta"><span>${num(p.totalWeight)} KAZVO voted</span><span>${p.voters} voter${p.voters === 1 ? '' : 's'}</span><span>min ${num(p.minToVote)} KAZVO</span></div>${choices}<p class="msg${note[p.id]?.bad ? ' bad' : ''}">${esc(note[p.id]?.t || help)}</p></div>`;
  }).join('');
  document.querySelectorAll('.ch:not([disabled])').forEach(b => b.addEventListener('click', () => vote(b.dataset.poll, b.dataset.choice)));
}

async function load() {
  data = await fetch('/api/vote' + (me ? '?address=' + me : '')).then(r => r.json()).catch(() => null);
  if (!data) { $('#polls').innerHTML = '<div class="card poll"><p class="hint" style="margin:0">Could not load the polls. Try again in a moment.</p></div>'; return; }
  draw();
}

async function vote(poll, choice) {
  if (!me) return;
  busy = true; note[poll] = { t: 'Sign the vote in your wallet. It is free and sends no transaction.' }; draw();
  try {
    const sig = await window.ethereum.request({ method: 'personal_sign', params: [hex(voteMessage(poll, choice, me)), me] });
    const r = await fetch('/api/vote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ poll, choice, address: me, signature: sig }) });
    const j = await r.json();
    note[poll] = r.ok ? { t: `Vote saved with ${num(j.weight)} KAZVO. You can change it until the poll closes.` } : { t: j.error || 'The vote failed.', bad: true };
  } catch { note[poll] = { t: 'You cancelled the signature.', bad: true }; }
  busy = false; await load();
}

async function connect() {
  const eth = window.ethereum;
  if (!eth) { note = Object.fromEntries((data?.polls || []).map(p => [p.id, { t: 'No browser wallet found. Open this page in MetaMask, Rabby or another wallet browser.', bad: true }])); return draw(); }
  try { const [a] = await eth.request({ method: 'eth_requestAccounts' }); walletOn(); me = a; $('#connect').textContent = short(a); await load(); } catch {}
}

$('#connect').addEventListener('click', connect);
if (window.ethereum && !walletOff()) window.ethereum.request({ method: 'eth_accounts' }).then(a => { if (a?.length) { me = a[0]; $('#connect').textContent = short(me); } return load(); }).catch(load); else load();
window.ethereum?.on?.('accountsChanged', a => { me = a[0] || null; $('#connect').textContent = me ? short(me) : 'Connect wallet'; load(); });
