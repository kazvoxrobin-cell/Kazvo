// Burn to Boost from the browser wallet: send KAZVO to the dead address, then let the site read the burn.
// Addresses are fixed here on purpose: no URL parameter can change them.
import { connectWallet, autoConnect, relaySigner } from '/wallet.js';
import { BrowserProvider, JsonRpcProvider, Contract, formatUnits, parseUnits, getAddress } from '/vendor/ethers.min.js';

const CHAIN = { id: 4663, explorer: 'https://robinhoodchain.blockscout.com' };
const KAZVO = '0x3905174c070469491602736639b6db58efbed62e';
const DEAD = '0x000000000000000000000000000000000000dEaD';
const ERC20 = ['function balanceOf(address) view returns (uint256)', 'function transfer(address,uint256) returns (bool)'];
const ERR = { quota_full: 'This wallet already has the most extra calls a day.', no_burn_in_tx: 'That transaction has no KAZVO burn.', tx_already_used: 'That burn was already used for a boost.', no_burn_from_seller: 'That transaction has no KAZVO burn sent from this listing\'s seller wallet.',
  burn_too_small: 'Below the minimum: burn at least one unit.', boost_full: 'This listing is already boosted as far ahead as allowed.', tx_not_found_yet: 'The network does not show that transaction yet. Try again in a minute.',
  no_such_service: 'There is no listing with that number.', tx_failed: 'That transaction failed on the chain.', bad_tx: 'That is not a transaction hash.' };

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = x => Number(x).toLocaleString('en-US', { maximumFractionDigits: 0 });
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const log = html => $('#log').insertAdjacentHTML('afterbegin', `<li>${html}</li>`);
const txLink = (h, label) => `<a href="${CHAIN.explorer}/tx/${h}" target="_blank" rel="noopener">${label}</a>`;
const date = t => new Date(t * 1000).toUTCString().slice(5, 22) + ' UTC';
const why = e => { const m = String(e?.shortMessage || e?.info?.error?.message || e?.message || e); if (e?.code === 'ACTION_REJECTED' || /rejected|denied/i.test(m)) return 'You cancelled it in your wallet.'; const k = Object.keys(ERR).find(k => m.includes(k)); return k ? ERR[k] : m.slice(0, 160); };
const read = new JsonRpcProvider(location.origin + '/api/rpc', CHAIN.id, { staticNetwork: true });

let me = null, signer = null, bal = 0n, busy = false, rules = { unit: 1000000, daysPerUnit: 7, maxDaysAhead: 84, featuredHolderMin: 10000000, quota: { unit: 500000, extraPerDay: 50, days: 30, maxExtraPerDay: 1000 } }, data = { services: [] }, boosts = {};

async function claim(tx, service, kind) {
  const r = await fetch('/api/boost', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tx, service, kind }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}
async function load() {
  const [b, s] = await Promise.all([fetch('/api/boost').then(r => r.json()).catch(() => null), fetch('/api/services').then(r => r.json()).catch(() => ({ services: [] }))]);
  data = s;
  if (b?.rules) { rules = { ...rules, ...b.rules }; const q = rules.quota; $('#q-unit').textContent = n0(q.unit); $('#q-extra').textContent = q.extraPerDay; $('#q-days').textContent = q.days; $('#q-max').textContent = n0(q.maxExtraPerDay); document.querySelectorAll('.u').forEach(e => e.textContent = n0(rules.unit)); $('#r-max').textContent = rules.maxDaysAhead + ' days'; $('#r-hold').textContent = n0(rules.featuredHolderMin); }
  boosts = Object.fromEntries((b?.boosts || []).map(x => [x.serviceId, x]));
  const f = (s.services || []).filter(x => x.featured && x.active);
  $('#now').innerHTML = f.length ? f.sort((a, b) => (b.featured.by === 'burn') - (a.featured.by === 'burn') || (b.featured.burned || 0) - (a.featured.burned || 0)).map(x => `<li><div class="h"><b><a href="/s/${x.id}" style="color:#fff">${esc(x.name)}</a></b><span class="id">#${x.id}</span></div><div class="s">${x.featured.by === 'burn' ? `Boosted until ${date(x.featured.until)} · ${n0(x.featured.burned)} KAZVO burned` : 'Featured as a large KAZVO holder'}</div></li>`).join('')
    : '<li class="s">No listing is featured yet. The first boost takes the slot.</li>';
  await refresh();
}
async function refresh() {
  const q = rules.quota;
  $('#q-units').innerHTML = [1, 2, 4].map(u => `<option value="${u}">burn ${n0(u * q.unit)} · +${u * q.extraPerDay} calls a day</option>`).join('');
  if (!me) return;
  fetch('/api/me?address=' + me).then(r => r.json()).then(j => { const x = j.burnExtra?.perDay || 0; $('#q-now').textContent = x ? `Your wallet gets +${x} free calls a day from burns (${j.dailyFree} a day in all).` : `No burn extra yet. Your wallet gets ${j.dailyFree || 0} free calls a day now.`; }).catch(() => {});
  bal = await new Contract(KAZVO, ERC20, read).balanceOf(me).catch(() => bal);
  $('#bal').textContent = n0(formatUnits(bal, 18)) + ' KAZVO';
  const mine = (data.services || []).filter(x => x.seller.toLowerCase() === me.toLowerCase()).sort((a, b) => a.id - b.id);
  $('#cnt').textContent = mine.length || 'none from this wallet';
  $('#feat').textContent = mine.filter(x => x.featured).length + ' of ' + mine.length;
  if (!mine.length) { $('#lst').innerHTML = '<li class="s">This wallet has no listings on the Kazvo Market. List a service in the <a href="/app#sell" style="color:#fff">app</a> first.</li>'; return; }
  $('#lst').innerHTML = mine.map(x => {
    const bo = boosts[x.id], st = x.featured?.by === 'holder' ? 'Featured already, as a large holder. A burn adds a boost on top.' : bo ? `Boosted until ${date(bo.until)}.` : 'Not featured.';
    return `<li><div class="h"><b>${esc(x.name)}</b><span class="id">#${x.id}</span></div><div class="s">${st}${x.active ? '' : ' This listing is switched off, so it will not show while off.'}</div>
      <div class="acts" style="flex-wrap:wrap"><select data-units="${x.id}" aria-label="How long" style="min-height:44px;border-radius:12px;background:#0b0b0b;color:#fff;border:1px solid #333;padding:0 10px;font:inherit">${[1, 2, 4].map(u => `<option value="${u}">${u * rules.daysPerUnit} days · burn ${n0(u * rules.unit)}</option>`).join('')}</select><button class="btn" data-do="burn" data-id="${x.id}" type="button"${busy ? ' disabled' : ''}>Burn and boost</button></div></li>`;
  }).join('');
}

let eth = null;
async function connect(silent = false) {
  try {
    const w = silent ? await autoConnect() : await connectWallet();
    if (!w) return;
    eth = w.provider; me = getAddress(w.address);
    $('#who').textContent = 'Connected ' + short(me); $('#connect').textContent = short(me);
    signer = relaySigner(await new BrowserProvider(eth, CHAIN.id).getSigner(), read);
    if (eth === window.ethereum) { eth.on?.('accountsChanged', () => location.reload()); eth.on?.('chainChanged', () => location.reload()); }
    await refresh();
  } catch (e) {
    log('Could not connect: ' + why(e));
    if (!signer) { me = null; $('#who').textContent = 'Not connected'; $('#connect').textContent = 'Connect wallet'; }
  }
}

$('#lst').addEventListener('click', async e => {
  const b = e.target.closest('button[data-do="burn"]'); if (!b || !me || busy) return;
  const id = Number(b.dataset.id), units = Number($(`[data-units="${id}"]`).value), amount = parseUnits(String(units * rules.unit), 18);
  if (bal < amount) return log(`You need ${n0(units * rules.unit)} KAZVO and have ${n0(formatUnits(bal, 18))}.`);
  if (!confirm(`Burn ${n0(units * rules.unit)} KAZVO to boost listing #${id} for ${units * rules.daysPerUnit} days?\n\nThe tokens go to ${DEAD} and cannot be recovered.`)) return;
  busy = true; await refresh();
  try {
    log('Burn: confirm in your wallet…');
    const tx = await new Contract(KAZVO, ERC20, signer).transfer(DEAD, amount);
    log(`Burn: sent, waiting… ${txLink(tx.hash, 'view')}`);
    const rc = await read.waitForTransaction(tx.hash, 1, 180000);
    if (!rc || rc.status !== 1) throw new Error('tx_failed');
    let r;
    for (let i = 0; i < 4; i++) { try { r = await claim(tx.hash, id); break; } catch (e) { if (!/tx_not_found_yet/.test(e.message) || i === 3) throw e; await new Promise(z => setTimeout(z, 4000)); } }
    log(`<b>Boosted #${id} until ${date(r.until)}.</b> ${txLink(tx.hash, 'burn')}`);
  } catch (e) { log('Boost stopped: ' + why(e)); }
  busy = false; await load();
});
$('#q-burn').onclick = async () => {
  if (!me) return connect();
  if (busy) return;
  const q = rules.quota, units = Number($('#q-units').value), amount = parseUnits(String(units * q.unit), 18);
  if (bal < amount) return log(`You need ${n0(units * q.unit)} KAZVO and have ${n0(formatUnits(bal, 18))}.`);
  if (!confirm(`Burn ${n0(units * q.unit)} KAZVO for +${units * q.extraPerDay} free calls a day for ${q.days} days?\n\nThe tokens go to ${DEAD} and cannot be recovered.`)) return;
  busy = true;
  try {
    log('Burn: confirm in your wallet…');
    const tx = await new Contract(KAZVO, ERC20, signer).transfer(DEAD, amount);
    log(`Burn: sent, waiting… ${txLink(tx.hash, 'view')}`);
    const rc = await read.waitForTransaction(tx.hash, 1, 180000);
    if (!rc || rc.status !== 1) throw new Error('tx_failed');
    let r;
    for (let i = 0; i < 4; i++) { try { r = await claim(tx.hash, 0, 'quota'); break; } catch (e) { if (!/tx_not_found_yet/.test(e.message) || i === 3) throw e; await new Promise(z => setTimeout(z, 4000)); } }
    log(`<b>+${r.extraPerDay} free calls a day until ${date(r.until)}.</b> ${txLink(tx.hash, 'burn')}`);
  } catch (e) { log('Burn stopped: ' + why(e)); }
  busy = false; await load();
};
$('#mclaim').onclick = async () => {
  const tx = $('#mtx').value.trim(), id = Number($('#mid').value);
  try { const r = await claim(tx, id); log(`<b>Boosted #${id} until ${date(r.until)}.</b>`); await load(); } catch (e) { log('Claim failed: ' + why(e)); }
};
$('#connect').onclick = () => me ? refresh() : connect();
load(); connect(true);
