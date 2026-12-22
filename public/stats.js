// Market stats page: everything from /api/stats, which reads the KazvoMarket contract.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (x, d = 0) => Number(x).toLocaleString('en-US', { maximumFractionDigits: d });
const usd = x => '$' + num(x, x < 1 ? 4 : 2);
const stat = (k, v) => `<div class="card"><dt>${k}</dt><dd>${v}</dd></div>`;
const G = '#3ddc84', R = '#ff7b7b', Y = '#ffd166';
function chart(daily) {
  const W = 440, H = 200, P = { l: 30, r: 6, t: 10, b: 26 }, n = daily.length, bw = (W - P.l - P.r) / n;
  const max = Math.max(1, ...daily.map(d => d.calls)), y = v => P.t + (H - P.t - P.b) * (1 - v / max);
  const ticks = [...new Set([0, Math.ceil(max / 2), max])];
  const grid = ticks.map(t => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" stroke="rgba(255,255,255,.08)"/><text x="${P.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('');
  const bars = daily.map((d, i) => {
    const x = P.l + i * bw + bw * .15, w = bw * .7; let top = H - P.b, out = '';
    for (const [v, c] of [[d.delivered, G], [d.refunded, R], [d.open, Y]]) { if (!v) continue; const h = (H - P.t - P.b) * v / max; top -= h; out += `<rect x="${x}" y="${top}" width="${w}" height="${h}" rx="2" fill="${c}"/>`; }
    return `<g><title>${d.day}: ${d.calls} calls, ${d.delivered} delivered, ${d.refunded} refunded, ${usd(d.volumeUsd)}</title><rect x="${P.l + i * bw}" y="${P.t}" width="${bw}" height="${H - P.t - P.b}" fill="transparent"/>${out}</g>`;
  }).join('');
  const lab = daily.map((d, i) => i % 10 === 0 || i === n - 1 ? `<text x="${i === n - 1 ? W - P.r : P.l + i * bw + bw / 2}" y="${H - 8}" text-anchor="${i === n - 1 ? 'end' : 'middle'}">${d.day.slice(5)}</text>` : '').join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Paid API calls per day, last 30 days">${grid}${bars}${lab}</svg>
    <div class="lgd"><span><i style="background:${G}"></i>Delivered</span><span><i style="background:${R}"></i>Refunded (late)</span><span><i style="background:${Y}"></i>Waiting</span></div>`;
}
(async () => {
  try {
    const r = await fetch('/api/stats'), j = await r.json();
    if (!r.ok) throw new Error(j.error);
    const t = j.totals;
    $('#eye').textContent = 'Market stats · Robinhood Chain';
    $('#title').textContent = `${num(t.calls)} paid API calls`;
    $('#lead').innerHTML = `Everything here is read from the Kazvo Market contract, updated every minute. Agents pay per call into escrow; a late answer is refunded.`;
    $('#badges').innerHTML = `<em class="ok">${t.liveApis} live APIs</em><em>${t.sellers} seller${t.sellers > 1 ? 's' : ''}</em><em>${t.agents} agents</em>`;
    $('#acts').innerHTML = `<a class="p" href="/app#market">Browse the market</a><a href="https://x.com/intent/post?text=${encodeURIComponent(`Kazvo on Robinhood Chain: ${num(t.calls)} paid API calls by AI agents, ${t.refundRatePct ?? 0}% refunded for being late.`)}&url=${encodeURIComponent(location.origin + '/stats')}" target="_blank" rel="noopener">Share on X</a>`;
    $('#stats').innerHTML = stat('Paid calls', num(t.calls)) + stat('Delivered', num(t.delivered)) + stat('Refunded (late)', num(t.refunded)) + stat('Refund rate', t.refundRatePct == null ? '–' : t.refundRatePct + '%')
      + stat('Paid volume', usd(t.paidVolumeUsd)) + stat('Sellers earned', usd(t.sellersEarnedUsd)) + stat('Agents', num(t.agents)) + stat('Agents that bought', num(t.agentsThatBought));
    $('#more').innerHTML = `<div class="card blk"><h2>Calls per day, last 30 days</h2>${chart(j.daily)}</div>
      <div class="card blk"><h2>Most used APIs</h2><div class="svcs">${j.topApis.map(a => `<a class="card" href="/s/${a.id}"><b>${esc(a.name)}</b><small>A${a.id} · ${a.delivered} delivered · ${a.refunded} refunded</small><small>${usd(a.volumeUsd)} paid</small></a>`).join('')}</div>
      <p class="muted2" style="margin-top:14px;font-size:.85rem">Read from the newest ${num(j.scannedCalls)} calls at ${j.at.slice(11, 16)} UTC.</p></div>`;
  } catch (e) { $('#eye').textContent = 'Market stats'; $('#title').textContent = 'Not available'; $('#err').hidden = false; $('#err').textContent = 'Could not read the market right now. Try again in a moment.'; }
})();
