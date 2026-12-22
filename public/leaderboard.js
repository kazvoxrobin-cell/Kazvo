// Seller leaderboard. Reads /api/services (live from the Market and KazvoStake contracts) and ranks in the browser.
const EXPLORER = 'https://robinhoodchain.blockscout.com';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const big = v => { try { return BigInt(v ?? 0); } catch { return 0n; } };
const units = (v, d) => { const n = big(v), s = 10n ** BigInt(d), w = n / s, f = Number(n % s) / Number(s); return Number(w) + f; };
const num = (x, max = 2) => x.toLocaleString('en-US', { maximumFractionDigits: max });
const kazvo = v => v == null ? 'n/a' : num(units(v, 18), 0);
const credit = v => '$' + num(units(v, 6), 3);
// Same formula as lib/rank.js: on-time share of finished calls (smoothed, new = 50) times the stake boost.
const boost = stake => { const k = units(stake, 18); return k >= 1e7 ? 1.5 : k >= 1e6 ? 1.25 : k >= 1e5 ? 1.1 : 1; };
const score = r => Math.round(100 * (r.delivered + 1) / (r.delivered + r.refunded + 2) * boost(r.stake ?? r.sellerStake) * 10) / 10;
const rank = (a, b) => (score(b) - score(a)) || (big(b.volume) > big(a.volume) ? 1 : big(b.volume) < big(a.volume) ? -1 : 0);
const bst = r => { const x = boost(r.stake ?? r.sellerStake); return x > 1 ? ` <span class="bst">x${x}</span>` : ''; };
const rating = r => r.good + r.bad ? Math.round(100 * r.good / (r.good + r.bad)) + '%' : '–';
const stk = r => (r.staked ? ' <em class="stk">Staked</em>' : '') + (r.sellerTier ? ` <em class="stk tier">${esc(r.sellerTier)}</em>` : '') + (r.featured ? ' <em class="stk ft">Featured</em>' : '');
let data = null, view = 'sellers', stakers = null, stakersBusy = false, holders = null, holdersBusy = false;
// Holder board from /api/holderboard, loaded the first time its tab opens.
async function loadHolders() {
  if (holdersBusy) return; holdersBusy = true;
  try { const r = await fetch('/api/holderboard'); const j = await r.json(); if (r.ok && Array.isArray(j.board)) { holders = j; if (view === 'holders') draw(); } else throw 0; }
  catch { if (view === 'holders') $('#rows').innerHTML = '<tr><td colspan="6" style="text-align:left">Could not read the holder list right now.</td></tr>'; }
  holdersBusy = false;
}
// Staker board from /api/stakers, loaded the first time its tab opens.
async function loadStakers() {
  if (stakersBusy) return; stakersBusy = true;
  try { const r = await fetch('/api/stakers'); const j = await r.json(); if (r.ok && Array.isArray(j.board)) { stakers = j; if (view === 'stakers') draw(); } else throw 0; }
  catch { if (view === 'stakers') $('#rows').innerHTML = '<tr><td colspan="8" style="text-align:left">Could not read KazvoStake right now.</td></tr>'; }
  stakersBusy = false;
}

function sellers(list) {
  const by = new Map();
  for (const s of list) {
    const r = by.get(s.seller) || { seller: s.seller, names: [], delivered: 0, refunded: 0, good: 0, bad: 0, volume: 0n, stake: s.sellerStake, staked: s.staked ? 1 : 0, sellerTier: s.sellerTier };
    r.names.push(s.name); r.delivered += s.delivered; r.refunded += s.refunded; r.good += s.good; r.bad += s.bad; r.volume += big(s.volume);
    by.set(s.seller, r);
  }
  return [...by.values()].sort(rank);
}

function draw() {
  if (!data) return;
  const addr = a => `<a href="${EXPLORER}/address/${esc(a)}" target="_blank" rel="noopener">${esc(short(a))}</a>`;
  if (view === 'sellers') {
    $('#head').innerHTML = '<tr><th>#</th><th>Seller</th><th>Delivered</th><th>Refunded</th><th>Rating</th><th>Volume</th><th>KAZVO staked</th><th>Score</th></tr>';
    const rows = sellers(data.services);
    $('#rows').innerHTML = rows.map((r, i) => `<tr><td class="rk">${i + 1}</td><td><a href="/seller/${esc(r.seller)}">${esc(short(r.seller))}</a>${stk(r)}<span class="svc">${r.names.length} service${r.names.length > 1 ? 's' : ''}: ${esc(r.names.slice(0, 4).join(', '))}${r.names.length > 4 ? '…' : ''}</span></td><td>${num(r.delivered, 0)}</td><td>${num(r.refunded, 0)}</td><td>${rating(r)}</td><td>${credit(r.volume)}</td><td>${kazvo(r.stake)}${bst(r)}</td><td>${num(score(r), 1)}</td></tr>`).join('') || '<tr><td colspan="8">No sellers yet.</td></tr>';
  } else if (view === 'holders') {
    $('#head').innerHTML = '<tr><th>#</th><th>Holder</th><th>In wallet</th><th>Staked</th><th>Counted</th><th>Tier</th></tr>';
    if (!holders) { $('#rows').innerHTML = '<tr><td colspan="6" style="text-align:left">Reading KAZVO holders…</td></tr>'; loadHolders(); return; }
    $('#rows').innerHTML = holders.board.map(r => `<tr><td class="rk">${r.rank}</td><td>${addr(r.wallet)}${r.team ? ' <em class="stk">TEAM</em>' : ''}${r.holdBadge ? ` <em class="stk tier" title="${r.daysHeld} days without selling">${esc(r.holdBadge)}</em>` : ''}</td><td>${num(r.held, 0)}</td><td>${r.staked ? num(r.staked, 0) : '–'}</td><td>${num(r.counted, 0)}</td><td>${r.tier ? '<em class="stk">' + esc(r.tier.toUpperCase()) + '</em>' : '–'}</td></tr>`).join('') || '<tr><td colspan="6">No holders yet.</td></tr>';
    $('#rows').insertAdjacentHTML('beforeend', `<tr><td colspan="6" style="text-align:left;color:var(--soft)">${holders.wallets} wallets. Counted = wallet + ${holders.stakeBonus} x staked. Pools and other contracts (${holders.contractsLeftOut}) and the burn address are left out.</td></tr>`);
  } else if (view === 'stakers') {
    $('#head').innerHTML = '<tr><th>#</th><th>Staker</th><th>KAZVO staked</th><th>Share</th><th>Unstaking</th><th>Seller boost</th><th>Counts for tier</th><th>Since</th></tr>';
    if (!stakers) { $('#rows').innerHTML = '<tr><td colspan="8" style="text-align:left">Reading KazvoStake…</td></tr>'; loadStakers(); return; }
    const day = t => t ? new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '–';
    $('#rows').innerHTML = stakers.board.map(r => `<tr><td class="rk">${r.rank}</td><td>${addr(r.wallet)}</td><td>${num(r.staked, 0)}</td><td>${num(r.share, 1)}%</td><td>${r.leaving ? num(r.leaving, 0) : '–'}</td><td>${r.rankBoost > 1 ? 'x' + r.rankBoost : '–'}</td><td>${num(r.countsForTier, 0)}${r.tierFromStakeAlone ? ' <em class="stk">' + esc(r.tierFromStakeAlone) + '</em>' : ''}</td><td>${day(r.since)}</td></tr>`).join('') || '<tr><td colspan="8">No stakers yet. <a href="/stake" style="color:#fff">Be the first</a>.</td></tr>';
  } else {
    $('#head').innerHTML = '<tr><th>#</th><th>Service</th><th>Delivered</th><th>Refunded</th><th>Rating</th><th>Volume</th><th>Price</th><th>Score</th></tr>';
    const rows = data.services.filter(s => s.active).map(s => ({ ...s, staked: s.staked ? 1 : 0 })).sort(rank);
    $('#rows').innerHTML = rows.map((s, i) => `<tr><td class="rk">${i + 1}</td><td><a href="/s/${s.id}">${esc(s.name)}</a>${stk(s)}${s.deposit?.backed ? ' <em class="stk dep">Deposit</em>' : ''}<span class="svc">#${s.id} · <a href="/seller/${esc(s.seller)}">${esc(short(s.seller))}</a></span></td><td>${num(s.delivered, 0)}</td><td>${num(s.refunded, 0)}</td><td>${rating(s)}</td><td>${credit(s.volume)}</td><td>${credit(s.price)}</td><td>${num(score(s), 1)}${bst(s)}</td></tr>`).join('') || '<tr><td colspan="8">No active services.</td></tr>';
  }
}

document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
  view = b.dataset.v; document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw();
}));

async function load() {
  try {
    const r = await fetch('/api/services'); const j = await r.json();
    if (!r.ok || !Array.isArray(j.services)) throw new Error(j.error || 'bad response');
    data = j; $('#err').hidden = true;
    const s = j.services;
    $('#s-sellers').textContent = new Set(s.map(x => x.seller)).size;
    $('#s-svcs').textContent = s.filter(x => x.active).length;
    $('#s-del').textContent = num(s.reduce((a, x) => a + x.delivered, 0), 0);
    $('#s-stk').textContent = j.totalStaked == null ? 'n/a' : kazvo(j.totalStaked);
    draw();
  } catch (e) {
    if (!data) $('#rows').innerHTML = '<tr><td colspan="8" style="text-align:left">Could not read the chain right now.</td></tr>';
    $('#err').hidden = false; $('#err').textContent = 'Live data did not load (' + String(e.message || e).slice(0, 80) + '). Retrying in 30 s.';
  }
}
load(); setInterval(load, 30000);

// Recent activity: stake events from KazvoStake and calls from the market, newest first.
const LABEL = { stake: 'Staked', unstake: 'Unstaking', cancel: 'Kept stake', withdraw: 'Withdrew', opened: 'Call open', delivered: 'Delivered', refunded: 'Refunded' };
const since = t => { if (!t) return ''; const s = Math.max(0, Date.now() / 1000 - t); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + 'm ago' : s < 86400 ? Math.round(s / 3600) + 'h ago' : Math.round(s / 86400) + 'd ago'; };
async function feed() {
  const [st, ac] = await Promise.all([fetch('/api/stakes').then(r => r.ok ? r.json() : null).catch(() => null), fetch('/api/activity').then(r => r.ok ? r.json() : null).catch(() => null)]);
  if (!st && !ac) { $('#feed').innerHTML = '<li class="fe">Activity could not be read right now. Retrying in a minute.</li>'; return; }
  const rows = [];
  for (const e of st?.events || []) rows.push({ at: e.at, k: e.type, who: `<a href="${EXPLORER}/address/${esc(e.seller)}" target="_blank" rel="noopener">${esc(short(e.seller))}</a>`, what: '', amt: num(e.amount, 0) + ' KAZVO', tx: e.tx });
  for (const c of ac?.latest || []) {
    const k = c.status === 'Delivered' ? 'delivered' : c.status === 'Refunded' ? 'refunded' : 'opened';
    rows.push({ at: c.openedAt, k, who: esc(c.service), what: `#${c.id}`, amt: credit(c.price), tx: c.tx?.[k] || c.tx?.opened });
  }
  rows.sort((a, b) => (b.at || 0) - (a.at || 0));
  $('#feed').innerHTML = rows.slice(0, 15).map(r => `<li><span class="k ${r.k}">${LABEL[r.k]}</span><span class="w">${r.who}${r.what ? `<small>${r.what}</small>` : ''}</span><span class="a">${r.amt}</span><span class="t">${r.tx ? `<a href="${EXPLORER}/tx/${esc(r.tx)}" target="_blank" rel="noopener">${since(r.at)} ↗</a>` : since(r.at)}</span></li>`).join('') || '<li class="fe">No activity yet.</li>';
}
feed(); setInterval(feed, 60000);
