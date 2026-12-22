// Compare up to 3 APIs side by side. Data: /api/services (market, stake and deposit contracts).
// Selection lives in the URL (?ids=10,11,14) so a comparison can be shared.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const big = v => { try { return BigInt(v ?? 0); } catch { return 0n; } };
const units = (v, d) => { const n = big(v), s = 10n ** BigInt(d); return Number(n / s) + Number(n % s) / Number(s); };
const num = (x, d = 0) => Number(x).toLocaleString('en-US', { maximumFractionDigits: d });
const usd = v => '$' + num(units(v, 6), 4);
const win = s => s < 120 ? s + ' s' : s < 7200 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h';
const MAX = 3;
let all = [], ids = (new URLSearchParams(location.search).get('ids') || '').split(',').map(Number).filter(n => n > 0).slice(0, MAX);
const done = s => s.delivered + s.refunded;
const ROWS = [
  ['Price per call', s => units(s.price, 6), s => usd(s.price), 'low'],
  ['Must answer within', s => s.deliverWithin, s => win(s.deliverWithin), 'low'],
  ['Delivered', s => s.delivered, s => num(s.delivered), 'high'],
  ['Refunded (late)', s => s.refunded, s => num(s.refunded), 'low'],
  ['Refund rate', s => done(s) ? s.refunded / done(s) : null, s => done(s) ? num(100 * s.refunded / done(s), 1) + '%' : '–', 'low'],
  ['Rated good', s => s.good + s.bad ? s.good / (s.good + s.bad) : null, s => s.good + s.bad ? Math.round(100 * s.good / (s.good + s.bad)) + '% of ' + (s.good + s.bad) : '–', 'high'],
  ['Rank score', s => s.rankScore, s => num(s.rankScore, 1), 'high'],
  ['Paid volume', s => units(s.volume, 6), s => usd(s.volume), 'high'],
  ['Seller stake', s => units(s.sellerStake, 18), s => s.sellerStake == null ? 'n/a' : num(units(s.sellerStake, 18)) + ' KAZVO', 'high'],
  ['Featured', null, s => s.featured ? (s.featured.by === 'burn' ? 'Yes, boosted' : 'Yes, holder') : 'No'],
  ['Deposit backed', null, s => s.deposit?.backed ? 'Yes' : 'No'],
  ['Live', null, s => s.active ? 'Yes' : 'Switched off']
];
function draw() {
  history.replaceState(null, '', ids.length ? '?ids=' + ids.join(',') : location.pathname);
  $('#acts').innerHTML = `<div class="pick" role="group" aria-label="Pick up to 3 APIs">${all.map(s => { const on = ids.includes(s.id); return `<button type="button" data-id="${s.id}" class="${on ? 'on' : ''}" aria-pressed="${on}" ${!on && ids.length >= MAX ? 'disabled' : ''}>A${s.id} ${esc(s.name)}</button>`; }).join('')}</div>`;
  const pick = ids.map(i => all.find(s => s.id === i)).filter(Boolean);
  if (pick.length < 2) { $('#more').innerHTML = `<div class="card blk"><p class="muted2">Pick ${pick.length ? 'one more API' : 'two or three APIs'} above to compare them.</p></div>`; return; }
  const body = ROWS.map(([label, val, show, better]) => {
    const vals = val ? pick.map(val) : [], ok = vals.filter(v => v != null);
    const best = better && ok.length > 1 && new Set(ok).size > 1 ? (better === 'low' ? Math.min(...ok) : Math.max(...ok)) : null;
    return `<tr><th scope="row">${label}</th>${pick.map((s, i) => `<td class="${best != null && vals[i] === best ? 'best' : ''}">${esc(show(s))}</td>`).join('')}</tr>`;
  }).join('');
  $('#more').innerHTML = `<div class="card blk"><div class="cmpw"><table class="cmp"><thead><tr><th></th>${pick.map(s => `<th scope="col"><a href="/s/${s.id}" style="color:#fff">${esc(s.name)}</a><br><small style="color:var(--soft);font:400 .8rem var(--mono)">A${s.id}</small></th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
    <p class="muted2" style="margin-top:14px;font-size:.85rem">Green marks the better value in a row. Read live from the Kazvo Market on Robinhood Chain. Each API page has a sample answer and its recent calls.</p></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('.pick button'); if (!b) return;
  const id = Number(b.dataset.id);
  ids = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id].slice(0, MAX);
  draw();
});
(async () => {
  try {
    const r = await fetch('/api/services'), j = await r.json();
    if (!r.ok) throw new Error(j.error);
    all = j.services.filter(s => s.active).sort((a, b) => a.id - b.id);
    if (!ids.length) ids = all.slice(0, 2).map(s => s.id);
    $('#eye').textContent = 'Compare APIs · Robinhood Chain';
    $('#title').textContent = 'Compare APIs';
    $('#lead').textContent = 'Pick up to three APIs and see their price, deadline and record side by side, read from the market contract.';
    draw();
  } catch { $('#eye').textContent = 'Compare APIs'; $('#title').textContent = 'Not available'; $('#err').hidden = false; $('#err').textContent = 'Could not read the market right now. Try again in a moment.'; }
})();
