// "Try it" on the homepage: a dial to pick an API, an agent run that ticks through a real call, and the
// money moving through escrow. All in the browser, nothing on-chain. The three cards share the picked API.
(() => {
  const $ = id => document.getElementById(id);
  if (!$('dial')) return;
  const APIS = [
    { name: 'Token safety', price: 0.007, about: 'Holders, burns and contract flags for any token.' },
    { name: 'Stock price', price: 0.003, about: 'Live price of any Robinhood stock token, with bid and ask.' },
    { name: 'Chain pulse', price: 0.002, about: 'Latest block, gas and load on Robinhood Chain.' },
    { name: 'Approval check', price: 0.004, about: 'Open token approvals of a wallet, unlimited ones flagged.' }];
  let pick = 0, turn = 0;
  const usd = v => '$' + v.toFixed(3);
  // ---- dial
  const ticks = $('ticks');
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2, r1 = i % 12 ? 112 : 104, l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', 150 + Math.sin(a) * r1); l.setAttribute('y1', 150 - Math.cos(a) * r1); l.setAttribute('x2', 150 + Math.sin(a) * 120); l.setAttribute('y2', 150 - Math.cos(a) * 120);
    ticks.appendChild(l);
  }
  const labels = [...document.querySelectorAll('.dl')];
  function choose(i) {
    // turn the shortest way round
    const target = i * 90, cur = ((turn % 360) + 360) % 360; let d = target - cur; if (d > 180) d -= 360; if (d < -180) d += 360; turn += d;
    pick = i; $('needle').style.transform = `rotate(${turn}deg)`;
    labels.forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-checked', String(k === i)); });
    $('dname').textContent = APIS[i].name; $('dprice').textContent = usd(APIS[i].price); $('dabout').textContent = APIS[i].about;
    document.querySelectorAll('.fp').forEach(e => e.textContent = usd(APIS[i].price));
    if (!running) drawOut(-1);
    if (navigator.vibrate) try { navigator.vibrate(8); } catch {}
  }
  labels.forEach(b => { b.setAttribute('role', 'radio'); b.addEventListener('click', e => { e.stopPropagation(); choose(+b.dataset.i); }); });
  const dial = $('dial'); let dragging = false;
  const angle = e => { const r = dial.getBoundingClientRect(); return (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI + 360) % 360; };
  dial.addEventListener('pointerdown', e => { if (e.target.closest('.dl')) return; dragging = true; dial.setPointerCapture(e.pointerId); });
  dial.addEventListener('pointermove', e => { if (!dragging) return; const i = Math.round(angle(e) / 90) % 4; if (i !== pick) choose(i); });
  addEventListener('pointerup', () => { dragging = false; });
  // ---- agent run
  const ICON = { pick: 'M2 2h12v12H2z', lim: 'M2 7h12v2H2z', pay: 'M8 1l7 7-7 7-7-7z', ans: 'M3 2l11 6-11 6z', paid: 'M8 1a7 7 0 1 0 .01 0z' };
  const steps = () => [['pick', `pick API: ${APIS[pick].name}`], ['lim', 'check limits: under the cap'], ['pay', `pay ${usd(APIS[pick].price)} into escrow`], ['ans', 'answer delivered on time'], ['paid', `seller paid $${(APIS[pick].price * .99).toFixed(5)}`]];
  let running = false;
  function drawOut(done) {
    $('out').innerHTML = steps().map(([k, t], i) => `<li class="${i <= done ? 'done' : i === done + 1 && running ? 'now' : ''}"><span class="ic"><svg viewBox="0 0 16 16"><path d="${ICON[k]}"/></svg></span>${t}<span class="ck"><svg viewBox="0 0 16 16"><path d="M3 8.5l3 3 7-7"/></svg></span></li>`).join('');
  }
  drawOut(-1);
  $('runbtn').addEventListener('click', async () => {
    if (running) return; running = true; $('runbtn').disabled = true; $('rstate').textContent = 'running';
    for (let i = -1; i < 5; i++) { drawOut(i); await new Promise(r => setTimeout(r, i < 0 ? 250 : 650)); }
    running = false; drawOut(4); $('rstate').innerHTML = `answer ready &middot; cost <b style="color:#fff">${usd(APIS[pick].price)}</b>`; $('runbtn').disabled = false; $('runbtn').textContent = 'Run again';
  });
  // ---- money lane
  const coin = $('coin2'), nodes = [...document.querySelectorAll('.lane .node')];
  const at = i => { const lane = coin.parentElement, n = nodes[i]; coin.style.left = (n.offsetLeft + n.offsetWidth / 2 - 12) + 'px'; nodes.forEach((x, k) => x.classList.toggle('hot', k === i)); };
  const reset = () => { at(0); $('fpay').disabled = false; $('fok').disabled = $('flate').disabled = true; };
  requestAnimationFrame(() => at(0)); addEventListener('resize', () => at(nodes.findIndex(n => n.classList.contains('hot')) || 0));
  $('fpay').addEventListener('click', () => { at(1); $('fnote').textContent = `${usd(APIS[pick].price)} is held in escrow. Not with the seller yet.`; $('fpay').disabled = true; $('fok').disabled = $('flate').disabled = false; });
  $('fok').addEventListener('click', () => { at(2); $('fnote').textContent = `Answer on time: the seller gets $${(APIS[pick].price * .99).toFixed(5)}, 1% goes to the market.`; $('fok').disabled = $('flate').disabled = true; setTimeout(reset, 2600); });
  $('flate').addEventListener('click', () => { at(0); $('fnote').textContent = `Deadline missed: the full ${usd(APIS[pick].price)} goes back to the agent.`; $('fok').disabled = $('flate').disabled = true; setTimeout(() => { $('fpay').disabled = false; }, 1200); });
  choose(0);
})();
