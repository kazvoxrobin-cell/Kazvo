// Site navbar: marks the current page, turns the bar solid on scroll, and runs the phone menu.
(() => {
  const top = document.querySelector('.top'), btn = top && top.querySelector('.menu');
  if (!top) return;
  const CA = '0x3905174c070469491602736639b6db58efbed62e';
  const LINKS = [['/#market', 'Market'], ['/#token', 'Token'], ['/stake', 'Stake'], ['/holders', 'Holders'], ['/leaderboard', 'Leaderboard'], ['/docs', 'Docs'], ['/app', 'Open app']];
  const here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  const current = href => !href.includes('#') && href === here;
  top.querySelectorAll('.nl a').forEach(a => { if (current(a.getAttribute('href'))) a.setAttribute('aria-current', 'page'); });

  const solid = () => top.classList.toggle('on', scrollY > 20);
  addEventListener('scroll', solid, { passive: true }); solid();
  if (!btn) return;

  const sheet = document.createElement('div');
  sheet.className = 'sheet'; sheet.id = 'sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'Menu');
  sheet.innerHTML = '<nav>' + LINKS.map(([h, t], i) => `<a href="${h}" style="--i:${i}"${current(h) ? ' aria-current="page"' : ''}><span>${String(i + 1).padStart(2, '0')}</span>${t}</a>`).join('') + '</nav>' +
    `<div class="sf"><div class="sca"><div><small>KAZVO CA</small><code>${CA.slice(0, 10)}…${CA.slice(-8)}</code></div><button type="button">Copy</button></div>` +
    '<div class="sbt"><a href="https://ponsfamily.com/launchpad/' + CA + '" target="_blank" rel="noopener">Trade on Pons</a>' +
    '<a href="https://x.com/kazvorobin" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.19L2 3h6.33l4.37 5.77zm-1.08 16.17h1.7L7.4 4.73H5.58z"/></svg>@kazvorobin</a></div></div>';
  sheet.hidden = false; document.body.appendChild(sheet);

  const set = open => {
    sheet.classList.toggle('open', open); document.body.classList.toggle('menu-open', open);
    btn.setAttribute('aria-expanded', String(open)); btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (open) sheet.querySelector('nav a').focus({ preventScroll: true });
  };
  btn.addEventListener('click', () => set(!sheet.classList.contains('open')));
  sheet.querySelectorAll('nav a').forEach(a => a.addEventListener('click', () => set(false)));
  addEventListener('keydown', e => { if (e.key === 'Escape' && sheet.classList.contains('open')) { set(false); btn.focus(); } });
  matchMedia('(min-width:1081px)').addEventListener('change', e => { if (e.matches) set(false); });
  const copy = sheet.querySelector('.sca button');
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(CA); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy failed'; }
    setTimeout(() => { copy.textContent = 'Copy'; }, 1600);
  });
})();
