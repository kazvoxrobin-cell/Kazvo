import { createDemo, usd } from '/engine.js';
import { start } from '/k3d.js';
const $ = s => document.querySelector(s), all = s => document.querySelectorAll(s);
const f = n => '$' + (n / 1e6).toFixed(n % 1000 ? 5 : 3), wait = t => new Promise(r => setTimeout(r, t));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
try { start($('#k3d')); } catch (e) { console.warn('3D off', e.message); }
const bar = () => $('.top').classList.toggle('on', scrollY > 40); addEventListener('scroll', bar, { passive: true }); bar();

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

// The live market's services, so the samples match what agents can really buy. Falls back to examples offline.
async function liveList() {
  try {
    const [r, c] = await Promise.all([fetch('/api/services').then(r => r.json()), fetch('/config.json').then(r => r.json())]);
    const about = u => { try { return c.services?.[new URL(u).pathname]?.about; } catch {} };
    const l = r.services.filter(s => s.active).sort((a, b) => a.id - b.id).map(s => [s.name, about(s.endpoint) || 'Listed on Kazvo', s.price / 1e6]);
    return l.length ? l : undefined;
  } catch { return undefined; }
}
(async () => {
  const list = await liveList(), make = () => createDemo(undefined, list);
  const d = make(); await d.openAccount('scout', 'demo', usd(1), usd(100)); await d.mint(usd(100)); await d.fund(usd(100));
  const { services } = await d.state(); let busy = false;
  $('#slots').innerHTML = services.map(s => `<button class="card slot" data-id="${s.id}" aria-pressed="false"><i>A${s.id}</i><span><b>${s.name}</b><small>${s.about}</small></span><span>${f(s.price)}</span></button>`).join('');
  $('#slots').onclick = async e => {
    const b = e.target.closest('.slot'); if (!b || busy) return; busy = true;
    all('.slot').forEach(x => x.setAttribute('aria-pressed', x === b));
    const s = services[b.dataset.id - 1], t = $('#tray'); t.innerHTML = '';
    const line = (a, c) => t.insertAdjacentHTML('beforeend', `<div><span>${a}</span><span>${c}</span></div>`);
    const id = await d.openCall(s.id, s.price);
    line('Sample call ' + id, s.name); await wait(350); line('Held in escrow', f(s.price)); await wait(800);
    const r = await d.deliver(id); line('Paid to seller', f(r.paid)); await wait(250); line('Marketplace fee', f(r.fee)); await wait(250);
    t.insertAdjacentHTML('beforeend', '<p class="end">Delivered. In the app, the buyer can now rate this call.</p>'); busy = false;
  };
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
