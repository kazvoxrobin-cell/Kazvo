import { createDemo, usd } from '/engine.js';
import { start } from '/k3d.js';
const $ = s => document.querySelector(s), all = s => document.querySelectorAll(s);
const f = n => '$' + (n / 1e6).toFixed(n % 1000 ? 5 : 3), wait = t => new Promise(r => setTimeout(r, t));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
try { start($('#k3d')); } catch (e) { console.warn('3D off', e.message); }
// The navbar's scroll state lives in nav.js.

const CODE = {
  sell: `import { sell, bad } from './seller.mjs'

// 'auto' finds your listing by this endpoint's path
export default sell('auto', async ({ url }) => {
  if (!url) throw bad('send {"url": "..."}')
  const page = await fetch(url)
  return { text: await page.text() }
})`,
  buy: `import { buy } from './buyer.mjs'

const { result } = await buy({
  url: 'https://www.kazvo.xyz/api/demo/page-to-text',
  input: { url: 'https://example.com' },
  accountId: 1,            // your agent
  serviceId: 2,            // Page to text
  maxPrice: 4000,          // $0.004
  agentKey: process.env.AGENT_KEY,
  trusted: { market, rpc, chainId: 4663 }
})`,
  http: `POST /api/demo/page-to-text

402 Payment Required
{
  "scheme": "kazvo-escrow",
  "serviceId": "2",
  "price": "4000",
  "inputHash": "0x..."
}

// Open the call on-chain, then retry with
X-Call-Id: 381
X-Call-Signature: 0x...`
};
$('#code').textContent = CODE.sell;
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; all('#tabs button').forEach(x => x.setAttribute('aria-selected', x === b)); $('#code').textContent = CODE[b.dataset.c]; };
$('#copy').onclick = async () => { try { await navigator.clipboard.writeText($('#code').textContent); $('#copy').textContent = 'Copied'; } catch { $('#copy').textContent = 'Select to copy'; } setTimeout(() => $('#copy').textContent = 'Copy', 1800); };

const TEXT = {
  ok: ['Deliver', 'The seller records a fingerprint of the result on-chain, then returns the answer.', 'Settle', 'The seller receives 99% straight away. 1% goes to the marketplace.'],
  late: ['Miss', 'The deadline passes without a result. The seller can no longer claim the payment.', 'Refund', "Anyone can trigger the refund. The full price returns to the buyer's agent account."]
};
let timer;
function flow(v) {
  all('#seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
  all('[data-ok]').forEach(x => x.setAttribute('class', v === 'ok' ? 'lit' : 'dim')); all('[data-late]').forEach(x => x.setAttribute('class', v === 'late' ? 'lit' : 'dim'));
  [$('#s2').textContent, $('#p2').textContent, $('#s3').textContent, $('#p3').textContent] = TEXT[v];
  const path = v === 'ok' ? [[34, 24], [34, 186], [34, 186], [34, 348]] : [[34, 24], [34, 186], [34, 186], [6, 186], [6, 24], [34, 24]];
  cancelAnimationFrame(timer); const coin = $('#coin');
  const put = p => { coin.setAttribute('cx', p[0]); coin.setAttribute('cy', p[1]); };
  if (still) return put(path[path.length - 1]);
  const legs = path.slice(1).map((p, i) => ({ a: path[i], b: p, ms: i === 1 ? 700 : Math.max(260, Math.hypot(p[0] - path[i][0], p[1] - path[i][1]) * 7) }));
  const total = legs.reduce((s, l) => s + l.ms, 0) + 1500; let t0;
  const step = t => { t0 ??= t; let q = (t - t0) % total, l = legs.find(l => q < l.ms || (q -= l.ms, false)); if (!l) { put(path[path.length - 1]); } else { const k = q / l.ms, e = k * k * (3 - 2 * k); put([l.a[0] + (l.b[0] - l.a[0]) * e, l.a[1] + (l.b[1] - l.a[1]) * e]); } timer = requestAnimationFrame(step); };
  timer = requestAnimationFrame(step);
}
$('#seg').onclick = e => { const b = e.target.closest('button'); if (b) flow(b.dataset.v); };
flow('ok');

// Stake-weighted order from /api/services: on-time record times the seller's stake boost. Both lists below use it.
// Featured listings (Burn to Boost first, then large holders) lead; the rest by rank score.
const feat = s => s.featured ? (s.featured.by === 'burn' ? 2 : 1) : 0;
const rank = (a, b) => (feat(b) - feat(a)) || ((b.rankScore ?? 0) - (a.rankScore ?? 0)) || a.id - b.id;
// The live market's services, so the samples match what agents can really buy. Falls back to examples offline.
async function liveList() {
  try {
    const [r, c] = await Promise.all([fetch('/api/services').then(r => r.json()), fetch('/config.json').then(r => r.json())]);
    const about = u => { try { return c.services?.[new URL(u).pathname]?.about; } catch {} };
    const l = r.services.filter(s => s.active).sort(rank).map(s => [s.name, about(s.endpoint) || 'Listed on Kazvo', s.price / 1e6]);
    return l.length ? l : undefined;
  } catch { return undefined; }
}
(async () => {
  // Real receipts: each card shows the service's on-chain record and its latest call, with explorer links.
  const EXP = 'https://robinhoodchain.blockscout.com';
  const [list, act, raw] = await Promise.all([liveList(), fetch('/api/activity').then(r => r.json()).catch(() => null), fetch('/api/services').then(r => r.json()).catch(() => null)]);
  // If the server could not read transaction hashes, ask the explorer from the browser.
  if (act?.latest?.some(c => !c.tx?.opened)) try {
    const { id } = await import('/vendor/ethers.min.js');
    const EV = { [id('CallOpened(uint256,uint256,uint256,uint256,bytes32)')]: 'opened', [id('CallDelivered(uint256,bytes32,uint256,uint256)')]: 'delivered', [id('CallRefunded(uint256)')]: 'refunded' };
    const byId = Object.fromEntries(act.latest.map(c => [c.id, c]));
    let url = `${EXP}/api/v2/addresses/${act.market}/logs`;
    for (let n = 0; n < 5 && url; n++) {
      const j = await fetch(url).then(r => r.json());
      for (const l of j.items || []) { const k = EV[l.topics?.[0]], c = k && l.topics[1] && byId[Number(BigInt(l.topics[1]))]; if (c) { c.tx ||= {}; c.tx[k] ||= l.transaction_hash; } }
      url = j.next_page_params && !act.latest.every(c => c.tx.opened) ? url.split('?')[0] + '?' + new URLSearchParams(j.next_page_params) : null;
    }
  } catch (e) { console.warn('explorer logs', e.message); }
  const make = () => createDemo(undefined, list);
  const d = make(); const { services } = await d.state();
  const real = (raw?.services || []).filter(s => s.active).sort(rank);
  const ids = real.length === services.length ? real.map(s => s.id) : services.map(s => s.id);
  const link = (tx, label) => tx ? `<a href="${EXP}/tx/${tx}" target="_blank" rel="noopener" style="color:inherit">${label}</a>` : label;
  const kz = v => { const n = Number(BigInt(v) / 10n ** 14n) / 1e4; return n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 4 : 0 }) + ' KAZVO'; };
  $('#slots').innerHTML = services.map((s, k) => `<button class="card slot" data-k="${k}" aria-pressed="false"><i>A${ids[k]}${real[k]?.featured ? '<em class="stk ft" title="Featured: Burn to Boost or a large KAZVO holder">Featured</em>' : ''}${real[k]?.staked ? '<em class="stk" title="Seller has KAZVO staked">Staked</em>' : ''}${real[k]?.deposit?.backed ? '<em class="stk dep" title="Listing has a KAZVO deposit">Deposit</em>' : ''}</i><span><b>${s.name}</b><small>${s.about}</small></span><span>${f(s.price)}</span></button>`).join('');
  $('#slots').onclick = e => {
    const b = e.target.closest('.slot'); if (!b) return;
    all('.slot').forEach(x => x.setAttribute('aria-pressed', x === b));
    const k = +b.dataset.k, s = services[k], id = ids[k], r = real[k], t = $('#tray'); t.innerHTML = '';
    const line = (a, c) => t.insertAdjacentHTML('beforeend', `<div><span>${a}</span><span>${c}</span></div>`);
    const fee = Math.floor(s.price / 100);
    line('A' + id + ' ' + s.name, f(s.price) + ' a call');
    line('Seller gets', f(s.price - fee)); line('Marketplace fee', f(fee));
    line('Delivered on-chain', r ? r.delivered + (r.refunded ? ', ' + r.refunded + ' refunded' : '') : 'n/a');
    if (r && r.sellerStake != null) line('Seller stake', r.staked ? kz(r.sellerStake) : 'Not staked');
    if (r && r.deposit) line('Listing deposit', r.deposit.backed ? `${kz(r.deposit.amount)}, ${r.deposit.deliveredSince}/25 deliveries` : 'None');
    const c = act?.latest?.find(x => x.serviceId === id);
    if (c) line('Latest call', link(c.tx.delivered || c.tx.opened, '#' + c.id + ' ' + c.status.toLowerCase()));
    t.insertAdjacentHTML('beforeend', `<p class="end">Read from the market contract on Robinhood Chain. <a href="/app" style="color:inherit">Buy this call in the app</a>.</p>`);
  };
  if (act && $('#activity')) {
    const ago = s => { const m = Math.max(1, Math.round((Date.now() / 1000 - s) / 60)); return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
    $('#act-sum').textContent = `${act.calls} calls opened, ${act.delivered} delivered on time, ${act.refunded} refunded, ${f(act.volume)} paid through escrow. ${act.accounts} agent accounts.`;
    $('#activity').innerHTML = act.latest.slice(0, 6).map(c => `<li><b>#${c.id}</b><span>${c.service}</span><span>${f(+c.price)}</span><em>${link(c.tx.delivered || c.tx.refunded || c.tx.opened, c.status)}</em><small>${ago(c.openedAt)}</small></li>`).join('') || '<li><span>No calls yet.</span></li>';
  }
  const WHY = { OVER_CALL_CAP: 'Blocked, over the price per call', OVER_DAILY_CAP: 'Blocked, would pass the daily cap', PAUSED: 'Blocked, agent is paused' };
  let run = 0;
  const check = async () => {
    const me = ++run, per = usd($('#r1').value / 1000), day = usd($('#r2').value / 1000);
    $('#o1').textContent = f(per); $('#o2').textContent = f(day);
    all('input[type=range]').forEach(r => r.style.setProperty('--p', (r.value - r.min) / (r.max - r.min) * 100 + '%'));
    const t = make(); await t.openAccount('scout', 'demo', per, day); await t.mint(usd(10)); await t.fund(usd(10)); await t.setRules({ paused: $('#r3').checked });
    let ok = 0, out = '';
    for (const s of services) { let why = ''; try { await t.openCall(s.id, s.price); ok++; } catch (e) { why = WHY[e.message] || e.message; } out += `<li class="${why ? 'no' : ''}"><b>${s.name}</b><span>${f(s.price)}</span><em>${why || 'Allowed'}</em></li>`; }
    if (me === run) { $('#rules').innerHTML = out; $('#sum').textContent = ok + ' of ' + services.length + ' allowed'; }
  };
  all('#r1,#r2,#r3').forEach(x => x.oninput = check); check();
})();
