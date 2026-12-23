// Site navbar. Builds the same header on every page from one config: grouped dropdown menus on desktop,
// a sectioned sheet on phones, and the current page marked. Loaded with defer.
(() => {
  const top = document.querySelector('header.top'), bar = top && top.querySelector('.bar');
  if (!bar) return;
  const CA = '0x3905174c070469491602736639b6db58efbed62e';
  const I = {
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    flame: '<path d="M12 3c1 3 4 5 4 9a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 0-8z"/>',
    shield: '<path d="M12 3l7 3v6c0 4.2-3 7.6-7 9-4-1.4-7-4.8-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
    code: '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>',
    plug: '<path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 01-10 0V8zM12 16v5"/>',
    coin: '<circle cx="12" cy="12" r="8"/><path d="M9.5 9.5h3.75a1.75 1.75 0 010 3.5H10.5h3a1.75 1.75 0 010 3.5H9.5M12 8v1.5M12 16.5V18"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2 2M14 9l2 2"/>',
    chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    book: '<path d="M5 4h9a4 4 0 014 4v12H9a4 4 0 01-4-4V4z"/><path d="M5 16a4 4 0 014-4h9"/>',
    pulse: '<path d="M3 12h4l2-6 4 12 2-6h6"/>',
    git: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M6 8.2v7.6M18 10.2c0 4-6 3-11 6"/>',
    vote: '<path d="M4 14h16v6H4z"/><path d="M8 14V5h8v9M10.5 9.5l1.5 1.5 3-3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>'
  };
  const svg = (k, c = '') => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const X = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.19L2 3h6.33l4.37 5.77zm-1.08 16.17h1.7L7.4 4.73H5.58z"/></svg>';
  const GROUPS = [
    { label: 'Product', items: [
      ['/#market', 'grid', 'Market', 'Live API services with on-chain records'],
      ['/#payments', 'shield', 'Escrow and limits', 'Paid only on delivery, refunds if late'],
      ['/sell', 'code', 'Sell an API', 'Put a price on any function'],
      ['/docs#mcp', 'plug', 'MCP server', 'Let Claude and Cursor agents buy calls']] },
    { label: 'KAZVO', items: [
      ['/#token', 'coin', 'Token', 'Official contract and where to trade'],
      ['/stake', 'lock', 'Stake', 'Lock KAZVO for the Staked seller badge'],
      ['/deposit', 'shield', 'Listing deposit', 'Back a listing with KAZVO, earn it back'],
      ['/boost', 'flame', 'Burn to Boost', 'Burn KAZVO to feature a listing'],
      ['/me', 'user', 'My KAZVO', 'Your tier, stake, votes and holder proof'],
      ['/holders', 'key', 'Holder access', 'Free daily lookups by tier, API key'],
      ['/vote', 'vote', 'Vote', 'Holders choose what ships next'],
      ['/leaderboard', 'chart', 'Leaderboard', 'Sellers, services, stakers, holders'],
      ['/stats', 'pulse', 'Market stats', 'Paid calls per day, volume, refund rate'],
      ['/compare', 'grid', 'Compare APIs', 'Price and record side by side']] },
    { label: 'Developers', items: [
      ['/docs', 'book', 'Docs', 'Buy, sell and the HTTP 402 flow'],
      ['/changelog', 'code', 'Changelog', 'Everything shipped, newest first'],
      ['/status', 'pulse', 'Status', 'Contracts, services and uptime'],
      ['https://github.com/kazvoxrobin-cell/Kazvo', 'git', 'GitHub', 'All code is open source']] }
  ];
  const here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  const isHere = h => !h.includes('#') && !h.startsWith('http') && h === here;
  const ext = h => h.startsWith('http') ? ' target="_blank" rel="noopener"' : '';
  const item = ([h, ic, t, d]) => `<a class="ni" href="${h}"${ext(h)}${isHere(h) ? ' aria-current="page"' : ''}><span class="ic">${svg(ic)}</span><span><b>${t}</b><small>${d}</small></span></a>`;

  // Keep a page's own action (Connect wallet on /stake and /holders); otherwise the CTA is Open app.
  const own = bar.querySelector('#connect');
  const logo = bar.querySelector('.logo');
  const nav = document.createElement('nav'); nav.className = 'links'; nav.setAttribute('aria-label', 'Main');
  nav.innerHTML = '<ul class="nl">' + GROUPS.map((g, i) => {
    const cur = g.items.some(x => isHere(x[0]));
    return `<li class="dd"><button type="button" class="dt${cur ? ' cur' : ''}" aria-expanded="false" aria-controls="dd${i}">${g.label}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>` +
      `<div class="dp${g.items.length > 3 ? ' two' : ''}" id="dd${i}">${g.items.map(item).join('')}${g.label === 'KAZVO' ? `<div class="dca"><span>CA</span><code>${CA}</code><button type="button" data-copy>Copy</button></div>` : ''}</div></li>`;
  }).join('') + '</ul>' +
    `<div class="nr"><span class="net" title="Kazvo runs on Robinhood Chain mainnet"><i></i>Mainnet</span><a class="xlink" href="https://x.com/kazvorobin" target="_blank" rel="noopener" aria-label="Kazvo on X">${X}</a><span class="sep"></span>` +
    (own ? '' : `<a class="btn cta" href="/app">Open app${svg('arrow', 'ar')}</a>`) +
    '<button class="menu" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="sheet"><i></i><i></i></button></div>';
  bar.querySelectorAll(':scope > nav').forEach(n => n.remove());
  bar.appendChild(nav);
  if (own) { own.classList.add('cta'); nav.querySelector('.menu').before(own); }

  // Disconnect: shown next to the wallet button once a wallet is connected. The site forgets the wallet
  // (no auto-connect on the next visit, holder signatures cleared) and asks the wallet to drop this site's
  // permission where it supports that. Connecting again undoes it.
  if (own) {
    const off = document.createElement('button');
    off.type = 'button'; off.className = 'wout'; off.hidden = true; off.title = 'Disconnect wallet'; off.setAttribute('aria-label', 'Disconnect wallet');
    off.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/></svg>';
    own.after(off);
    const sync = () => { off.hidden = !/^0x[0-9a-fA-F]{2,}…/.test(own.textContent.trim()); };
    new MutationObserver(sync).observe(own, { childList: true, characterData: true, subtree: true }); sync();
    off.addEventListener('click', async () => {
      try { localStorage.setItem('kazvo-wallet-off', '1'); } catch {}
      try { Object.keys(sessionStorage).filter(k => k.startsWith('kazvo-holder:')).forEach(k => sessionStorage.removeItem(k)); } catch {}
      try { await window.ethereum?.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }); } catch {}
      location.reload();
    });
  }

  // Dropdowns: hover on mouse, click on touch and keyboard
  const dds = [...nav.querySelectorAll('.dd')];
  let timer;
  const close = except => dds.forEach(d => { if (d !== except) { d.classList.remove('open'); d.querySelector('.dt').setAttribute('aria-expanded', 'false'); } });
  const open = d => { close(d); d.classList.add('open'); d.querySelector('.dt').setAttribute('aria-expanded', 'true'); };
  const fine = matchMedia('(hover:hover) and (pointer:fine)');
  dds.forEach(d => {
    const b = d.querySelector('.dt');
    b.addEventListener('click', () => d.classList.contains('open') ? close() : open(d));
    d.addEventListener('mouseenter', () => { if (fine.matches) { clearTimeout(timer); open(d); } });
    d.addEventListener('mouseleave', () => { if (fine.matches) timer = setTimeout(close, 140); });
    d.addEventListener('focusout', e => { if (!d.contains(e.relatedTarget)) d.classList.remove('open'), b.setAttribute('aria-expanded', 'false'); });
  });
  document.addEventListener('click', e => { if (!nav.contains(e.target)) close(); });

  // Phone sheet
  const btn = nav.querySelector('.menu');
  const sheet = document.createElement('div');
  sheet.className = 'sheet'; sheet.id = 'sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'Menu');
  sheet.innerHTML = '<div class="si">' + GROUPS.map(g => `<section><h3>${g.label}</h3>${g.items.map(item).join('')}</section>`).join('') +
    `<div class="sf"><div class="dca"><span>KAZVO CA</span><code>${CA.slice(0, 12)}…${CA.slice(-8)}</code><button type="button" data-copy>Copy</button></div>` +
    `<div class="sbt"><a href="https://ponsfamily.com/launchpad/${CA}" target="_blank" rel="noopener">Trade on Pons</a><a href="/app" class="w">Open app${svg('arrow')}</a></div>` +
    `<a class="sx" href="https://x.com/kazvorobin" target="_blank" rel="noopener">${X}Follow @kazvorobin</a></div></div>`;
  document.body.appendChild(sheet);
  const setSheet = on => {
    sheet.classList.toggle('open', on); document.body.classList.toggle('menu-open', on);
    btn.setAttribute('aria-expanded', String(on)); btn.setAttribute('aria-label', on ? 'Close menu' : 'Open menu');
  };
  btn.addEventListener('click', () => setSheet(!sheet.classList.contains('open')));
  sheet.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setSheet(false)));
  nav.querySelectorAll('.dp a').forEach(a => a.addEventListener('click', () => close()));
  addEventListener('keydown', e => { if (e.key !== 'Escape') return; close(); if (sheet.classList.contains('open')) { setSheet(false); btn.focus(); } });
  matchMedia('(min-width:1025px)').addEventListener('change', e => { if (e.matches) setSheet(false); });

  document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(CA); b.textContent = 'Copied'; } catch { b.textContent = 'Failed'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 1600);
  }));

  const solid = () => top.classList.toggle('on', scrollY > 12);
  addEventListener('scroll', solid, { passive: true }); solid();
  top.classList.add('ready');
  // Deep-space backdrop, scroll progress and reveal-on-scroll for every page that uses this nav.
  if (!document.getElementById('space')) { const sp = document.createElement('script'); sp.src = '/space.js'; sp.defer = true; document.head.appendChild(sp); }
})();
