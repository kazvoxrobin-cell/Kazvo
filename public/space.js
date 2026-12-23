// Deep space behind every page: drifting stars in three depths, a slow planet horizon that rises as you reach
// the end of the page, the odd shooting star, a scroll progress line, and content that eases in as it scrolls
// into view. Black and white only. Respects reduced motion and pauses when the tab is hidden.
(() => {
  if (window.__space || /^\/app/.test(location.pathname)) return; window.__space = 1;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const st = document.createElement('style');
  st.textContent = `html{background:#000}body,footer{background:transparent!important}
#space{position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;display:block}
#sprog{position:fixed;top:0;left:0;height:2px;width:100%;transform-origin:0 50%;transform:scaleX(0);background:linear-gradient(90deg,rgba(255,255,255,.25),#fff);z-index:200;pointer-events:none}
.sv{opacity:0;transform:translateY(28px);transition:opacity .9s cubic-bezier(.2,.8,.2,1),transform .9s cubic-bezier(.2,.8,.2,1);transition-delay:var(--sd,0s)}.sv.in{opacity:1;transform:none}
nav.toc a.on{color:#fff;border-color:#fff}
main li code,main p code,main .note code{overflow-wrap:anywhere}
body{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
::selection{background:#fff;color:#000}
html{scrollbar-width:thin;scrollbar-color:#333 transparent}::-webkit-scrollbar{width:8px}::-webkit-scrollbar-thumb{background:#2a2a2a;border-radius:8px}::-webkit-scrollbar-track{background:transparent}
:focus-visible{outline:2px solid #fff;outline-offset:3px}
#grain{position:fixed;inset:-50%;width:200%;height:200%;pointer-events:none;z-index:150;opacity:.045;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");animation:grain 1.2s steps(6) infinite}
@keyframes grain{0%{transform:translate(0,0)}20%{transform:translate(-3%,2%)}40%{transform:translate(2%,-3%)}60%{transform:translate(-2%,-1%)}80%{transform:translate(3%,3%)}100%{transform:translate(0,0)}}
@media(prefers-reduced-motion:reduce){#grain{animation:none}}`;
  document.head.appendChild(st);
  const cv = document.createElement('canvas'); cv.id = 'space'; cv.setAttribute('aria-hidden', 'true');
  const bar = document.createElement('div'); bar.id = 'sprog'; bar.setAttribute('aria-hidden', 'true');
  document.body.prepend(cv); document.body.appendChild(bar);
  const gr = document.createElement('div'); gr.id = 'grain'; gr.setAttribute('aria-hidden', 'true'); document.body.appendChild(gr);
  const cx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const LAYERS = [{ n: 170, s: .04, r: [.4, .9], a: [.25, .6] }, { n: 80, s: .1, r: [.7, 1.3], a: [.35, .8] }, { n: 26, s: .22, r: [1.1, 1.9], a: [.6, 1] }];
  const stars = LAYERS.map(L => Array.from({ length: L.n }, () => ({ x: Math.random(), y: Math.random(), r: rnd(...L.r), a: rnd(...L.a), f: rnd(.6, 2.4), p: rnd(0, 6.3) })));
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size(); addEventListener('resize', size, { passive: true });
  let shoot = null, nextShoot = performance.now() + rnd(2500, 6000);
  const progress = () => { const m = document.documentElement.scrollHeight - innerHeight; return m > 0 ? Math.min(1, scrollY / m) : 0; };
  function draw(t) {
    cx.clearRect(0, 0, W, H);
    const sy = scrollY, ty = H * 1.15;
    // faint band of light across the sky
    const g = cx.createLinearGradient(0, H * .1, W, H * .7);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.035)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    LAYERS.forEach((L, i) => {
      for (const s of stars[i]) {
        const y = ((s.y * ty - sy * L.s) % ty + ty) % ty - H * .07;
        const tw = reduce ? 1 : .55 + .45 * Math.sin(t / 1000 * s.f + s.p);
        cx.globalAlpha = s.a * tw; cx.fillStyle = '#fff';
        cx.beginPath(); cx.arc(s.x * W, y, s.r, 0, 6.283); cx.fill();
      }
    });
    cx.globalAlpha = 1;
    // planet horizon: rises into view near the end of the page
    const p = progress(), R = Math.max(W, H) * 1.6, top = H + 140 - (H * .22 + 140) * Math.pow(p, 2.2);
    if (top < H + 40) {
      const pcx = W / 2, pcy = top + R;
      const pg = cx.createRadialGradient(pcx, pcy, R * .985, pcx, pcy, R * 1.06);
      pg.addColorStop(0, 'rgba(255,255,255,.22)'); pg.addColorStop(.25, 'rgba(255,255,255,.07)'); pg.addColorStop(1, 'rgba(255,255,255,0)');
      cx.fillStyle = pg; cx.beginPath(); cx.arc(pcx, pcy, R * 1.06, 0, 6.283); cx.fill();
      cx.fillStyle = '#050505'; cx.beginPath(); cx.arc(pcx, pcy, R, 0, 6.283); cx.fill();
      cx.strokeStyle = 'rgba(255,255,255,.55)'; cx.lineWidth = 1.2; cx.beginPath(); cx.arc(pcx, pcy, R, Math.PI * 1.25, Math.PI * 1.75); cx.stroke();
    }
    // shooting star
    if (!reduce) {
      if (!shoot && t > nextShoot) shoot = { x: rnd(W * .15, W * .95), y: rnd(0, H * .45), t0: t, a: rnd(2.5, 2.9) };
      if (shoot) {
        const q = (t - shoot.t0) / 900;
        if (q >= 1) { shoot = null; nextShoot = t + rnd(5000, 11000); }
        else {
          const L = 160, d = 520 * q, x = shoot.x + Math.cos(shoot.a) * d, y = shoot.y + Math.sin(shoot.a) * d;
          const lg = cx.createLinearGradient(x, y, x - Math.cos(shoot.a) * L, y - Math.sin(shoot.a) * L);
          lg.addColorStop(0, `rgba(255,255,255,${.9 * (1 - q)})`); lg.addColorStop(1, 'rgba(255,255,255,0)');
          cx.strokeStyle = lg; cx.lineWidth = 1.4; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x - Math.cos(shoot.a) * L, y - Math.sin(shoot.a) * L); cx.stroke();
        }
      }
    }
    bar.style.transform = `scaleX(${p})`;
  }
  if (reduce) { const once = () => draw(0); once(); addEventListener('scroll', once, { passive: true }); addEventListener('resize', once); }
  else { const loop = t => { if (!document.hidden) draw(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }

  // Ease content in as it scrolls into view (the homepage has its own version).
  if (!reduce && 'IntersectionObserver' in window && !document.querySelector('.hero')) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
    const pick = [...document.querySelectorAll('main section, main .card, main .panel, main table, main .note, main pre, footer .fcard, footer > .wrap')];
    const seen = new Set();
    pick.forEach(el => {
      if ([...seen].some(p => p.contains(el))) return; seen.add(el);
      if (el.getBoundingClientRect().top < innerHeight * .92) return;
      el.classList.add('sv'); io.observe(el);
    });
  }
  // Cards lean in 3D toward the finger or mouse, with a soft light following it.
  if (!reduce) {
    const TILT = '.playc,.steps3 li,.whoc,.slot,.tokc,.fcard,main .card,main .panel';
    let cur = null;
    const leave = el => { el.style.transition = 'transform .7s cubic-bezier(.2,.8,.2,1)'; el.style.transform = ''; };
    addEventListener('pointermove', e => {
      const el = e.target.closest && e.target.closest(TILT);
      if (cur && cur !== el) { leave(cur); cur = null; }
      if (!el) return; cur = el;
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      const mx = Math.max(2, Math.min(11, 2600 / Math.max(r.width, r.height)));
      el.style.transition = 'transform .12s ease-out';
      el.style.transform = `perspective(900px) rotateX(${((.5 - y) * mx).toFixed(2)}deg) rotateY(${((x - .5) * mx).toFixed(2)}deg)`;
      el.style.setProperty('--gx', (x * 100).toFixed(1) + '%'); el.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
    }, { passive: true });
    const end = () => { if (cur) { leave(cur); cur = null; } };
    addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') end(); }, { passive: true });
    addEventListener('pointercancel', end, { passive: true });
    document.addEventListener('pointerleave', end);
  }
  // Docs: mark the section you are reading in the table of contents.
  const toc = document.querySelectorAll('nav.toc a[href^="#"]');
  if (toc.length && 'IntersectionObserver' in window) {
    const map = new Map([...toc].map(a => [a.getAttribute('href').slice(1), a]));
    const so = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { toc.forEach(a => a.classList.remove('on')); map.get(e.target.id)?.classList.add('on'); } }), { rootMargin: '-40% 0px -55% 0px' });
    map.forEach((_, id) => { const s = document.getElementById(id); if (s) so.observe(s); });
  }
})();
