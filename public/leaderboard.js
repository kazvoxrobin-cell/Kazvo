// Seller leaderboard. Reads /api/services (live from the Market and KazvoStake contracts) and ranks in the browser.
const EXPLORER = 'https://robinhoodchain.blockscout.com';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const big = v => { try { return BigInt(v ?? 0); } catch { return 0n; } };
const units = (v, d) => { const n = big(v), s = 10n ** BigInt(d), w = n / s, f = Number(n % s) / Number(s); return Number(w) + f; };
const num = (x, max = 2) => x.toLocaleString('en-US', { maximumFractionDigits: max });
const kazvo = v => v == null ? 'n/a' : num(units(v, 18), 0);
const credit = v => '$' + num(units(v, 6));
const score = r => r.delivered - 3 * r.refunded + 2 * r.good - 5 * r.bad;
const rank = (a, b) => (b.staked - a.staked) || (score(b) - score(a)) || (big(b.volume) > big(a.volume) ? 1 : big(b.volume) < big(a.volume) ? -1 : 0);
const rating = r => r.good + r.bad ? Math.round(100 * r.good / (r.good + r.bad)) + '%' : '–';
const stk = r => r.staked ? ' <em class="stk">Staked</em>' : '';
let data = null, view = 'sellers';

function sellers(list) {
  const by = new Map();
  for (const s of list) {
    const r = by.get(s.seller) || { seller: s.seller, names: [], delivered: 0, refunded: 0, good: 0, bad: 0, volume: 0n, stake: s.sellerStake, staked: s.staked ? 1 : 0 };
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
    $('#rows').innerHTML = rows.map((r, i) => `<tr><td class="rk">${i + 1}</td><td>${addr(r.seller)}${stk(r)}<span class="svc">${r.names.length} service${r.names.length > 1 ? 's' : ''}: ${esc(r.names.slice(0, 4).join(', '))}${r.names.length > 4 ? '…' : ''}</span></td><td>${num(r.delivered, 0)}</td><td>${num(r.refunded, 0)}</td><td>${rating(r)}</td><td>${credit(r.volume)}</td><td>${kazvo(r.stake)}</td><td>${num(score(r), 0)}</td></tr>`).join('') || '<tr><td colspan="8">No sellers yet.</td></tr>';
  } else {
    $('#head').innerHTML = '<tr><th>#</th><th>Service</th><th>Delivered</th><th>Refunded</th><th>Rating</th><th>Volume</th><th>Price</th><th>Score</th></tr>';
    const rows = data.services.filter(s => s.active).map(s => ({ ...s, staked: s.staked ? 1 : 0 })).sort(rank);
    $('#rows').innerHTML = rows.map((s, i) => `<tr><td class="rk">${i + 1}</td><td>${esc(s.name)}${stk(s)}<span class="svc">#${s.id} · ${addr(s.seller)}</span></td><td>${num(s.delivered, 0)}</td><td>${num(s.refunded, 0)}</td><td>${rating(s)}</td><td>${credit(s.volume)}</td><td>${credit(s.price)}</td><td>${num(score(s), 0)}</td></tr>`).join('') || '<tr><td colspan="8">No active services.</td></tr>';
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
