// Public pages for one API listing (/s/7) and one seller (/seller/0x…). Everything is read live:
// /api/services (market + stake + deposit contracts) and /api/calls (recent calls from the market).
const EXPLORER = 'https://robinhoodchain.blockscout.com';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const big = v => { try { return BigInt(v ?? 0); } catch { return 0n; } };
const units = (v, d) => { const n = big(v), s = 10n ** BigInt(d); return Number(n / s) + Number(n % s) / Number(s); };
const num = (x, max = 2) => x.toLocaleString('en-US', { maximumFractionDigits: max });
const usd = v => '$' + num(units(v, 6), 4);
const kz = v => v == null ? 'n/a' : num(units(v, 18), 0);
const rating = (g, b) => g + b ? Math.round(100 * g / (g + b)) + '%' : '–';
const window_ = s => s < 120 ? s + ' s' : s < 7200 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h';
const ago = t => { const d = Date.now() / 1000 - t; return d < 90 ? 'just now' : d < 5400 ? Math.round(d / 60) + ' min ago' : d < 129600 ? Math.round(d / 3600) + ' h ago' : Math.round(d / 86400) + ' d ago'; };
const pathOf = u => { try { return new URL(u).pathname; } catch { return ''; } };
const kind = document.body.dataset.kind;
const seg = (location.pathname.split('/').filter(Boolean)[1] || '').replace(/\.html$/, '') || new URLSearchParams(location.search).get(kind === 'seller' ? 'address' : 'id') || '';
const fail = m => { $('#eye').textContent = kind === 'service' ? 'API listing' : kind === 'agent' ? 'AI agent' : 'Seller'; $('#title').textContent = 'Not found'; $('#err').hidden = false; $('#err').textContent = m; };
const stat = (k, v) => `<div class="card"><dt>${k}</dt><dd>${v}</dd></div>`;
const share = (text, url) => `<a href="https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}" target="_blank" rel="noopener">Share on X</a><button type="button" data-copy="${esc(url)}">Copy link</button>`;
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-sample]'); if (!b) return;
  b.disabled = true; b.textContent = 'Asking the API…';
  try {
    const r = await fetch('/api/sample?service=' + b.dataset.sample), j = await r.json();
    if (!r.ok) throw new Error(j.error);
    $('#sample').innerHTML = `<p class="muted2" style="margin-bottom:8px">Input</p><pre class="snip">${esc(JSON.stringify(j.input))}</pre><p class="muted2" style="margin:14px 0 8px">Answer, ${esc(j.at.slice(0, 16).replace('T', ' '))} UTC</p><pre class="snip" style="max-height:420px;overflow:auto">${esc(JSON.stringify(j.output, null, 2))}</pre>`;
  } catch { b.disabled = false; b.textContent = 'Could not load it. Try again'; }
});
document.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (!b) return; navigator.clipboard?.writeText(b.dataset.copy).then(() => { b.textContent = 'Copied'; setTimeout(() => b.textContent = 'Copy link', 1500); }); });
function callList(calls, names) {
  if (!calls.length) return '<p class="muted2">No calls in the newest part of the record yet.</p>';
  return calls.map(c => `<div class="ln"><span class="k ${esc(c.status)}">${esc(c.status === 'Open' ? 'Waiting' : c.status)}</span><span class="n">#${c.id}${names ? ' ' + esc(names[c.serviceId] || 'A' + c.serviceId) : ''}</span><span class="p">${usd(c.price)}</span><span class="t">${ago(c.openedAt)}</span></div>`).join('');
}
async function get(u) { const r = await fetch(u); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; }

// Try it now + reviews on an API page. The wallet code loads only when someone presses a button.
let TRY = null, CHAIN = null;
const shortErr = e => { const m = String(e?.shortMessage || e?.reason || e?.message || e); if (/rejected|denied|cancel/i.test(m) || e?.code === 'ACTION_REJECTED') return 'You cancelled it in your wallet.';
  const k = { NO_ACCOUNT: 'This wallet has no agent yet. Create one in the app first.', LOW_BALANCE: 'Your agent has too few credits. Fund it in the app.', OVER_CALL_CAP: 'This API costs more than your agent\'s per-call cap. Raise it in the app.', OVER_DAILY_CAP: 'Your agent reached its daily cap.', PAUSED: 'Your agent is paused.', NOT_ALLOWED: 'Your agent only buys allowlisted APIs.', NO_GAS: 'Your wallet needs a little ETH on Robinhood Chain for the fee.', SELLER_DOWN: 'The seller did not answer. The call refunds after its deadline.' };
  const hit = Object.keys(k).find(x => m.includes(x)); return hit ? k[hit] : m.slice(0, 160); };
async function chainNow() { if (!CHAIN) { const { createChain } = await import('/chain.js'); CHAIN = await createChain(TRY.cfg); } return CHAIN; }
async function loadReviews(id) {
  try {
    const j = await get('/api/review?service=' + id);
    $('#revlist').innerHTML = j.reviews.length ? j.reviews.map(r => `<div class="rv"><p>${esc(r.text)}</p><small>${esc(short(r.by))} · agent ${esc(r.agent)} · call #${r.call} ${r.outcome === 'Refunded' ? '(refunded)' : ''} · ${ago(r.at)}</small></div>`).join('') : '<p class="muted2">No reviews yet.</p>';
  } catch { $('#revlist').innerHTML = '<p class="muted2">Could not read reviews right now.</p>'; }
}
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-try],[data-revopen],[data-revpost]'); if (!t || !TRY) return;
  const { s, inp } = TRY;
  if (t.dataset.try) {
    const out = $('#pgout'), v = ($('#pgin')?.value || '').trim();
    if (inp && !v) { out.innerHTML = '<p class="muted2" style="margin-top:10px">Fill in the input first.</p>'; return; }
    t.disabled = true; out.innerHTML = '<p class="muted2" style="margin-top:10px">Connect your wallet, then confirm the payment…</p>';
    try {
      const c = await chainNow(), st = await c.state();
      if (!st.account) throw new Error('NO_ACCOUNT');
      out.innerHTML = `<p class="muted2" style="margin-top:10px">Paying from agent "${esc(st.account.name)}". Confirm in your wallet, then wait for the answer…</p>`;
      const r = await c.openCall(s.id, Number(s.price), s.endpoint, inp ? JSON.stringify({ [inp.key]: v }) : '{}');
      out.innerHTML = `<p class="muted2" style="margin:10px 0 8px">Call #${esc(r.callId)} answered${r.tx ? ` · <a href="${EXPLORER}/tx/${esc(r.tx)}" target="_blank" rel="noopener" style="color:#fff">delivery</a>` : ''}</p><pre class="snip" style="max-height:420px;overflow:auto">${esc(typeof r.result === 'string' ? r.result : JSON.stringify(r.result, null, 2))}</pre>`;
    } catch (err) { out.innerHTML = `<p class="muted2" style="margin-top:10px;color:#ffb3b3">${esc(shortErr(err))}${/NO_ACCOUNT|LOW_BALANCE|OVER_CALL_CAP/.test(String(err?.message)) ? ' <a href="/app#agent" style="color:#fff">Open the app</a>' : ''}</p>`; }
    t.disabled = false; return;
  }
  if (t.dataset.revopen) {
    const f = $('#revform'); f.innerHTML = '<p class="muted2">Connect your wallet to find your calls of this API…</p>';
    try {
      const c = await chainNow(), st = await c.state();
      const mine = (st.calls || []).filter(x => x.mine && x.serviceId === s.id && x.status !== 'Open');
      if (!mine.length) { f.innerHTML = '<p class="muted2">This wallet has no finished calls of this API yet. Buy one above, then review it.</p>'; return; }
      f.innerHTML = `<select id="revcall" class="pgin" aria-label="Your call">${mine.map(x => `<option value="${x.id}">Call #${x.id} · ${esc(x.status)}</option>`).join('')}</select><textarea id="revtext" class="pgin" rows="3" maxlength="280" placeholder="What was it like? (280 characters)"></textarea><div class="pgbtns"><button type="button" data-revpost="1" class="pgb">Sign and post</button></div><p id="revmsg" class="muted2"></p>`;
    } catch (err) { f.innerHTML = `<p class="muted2" style="color:#ffb3b3">${esc(shortErr(err))}</p>`; }
    return;
  }
  if (t.dataset.revpost) {
    const call = $('#revcall').value, text = $('#revtext').value.replace(/\s+/g, ' ').trim(), msg = $('#revmsg');
    if (text.length < 3) { msg.textContent = 'Write at least a few words.'; return; }
    t.disabled = true; msg.textContent = 'Sign the review in your wallet. It is free and sends no transaction.';
    try {
      const { autoConnect, connectWallet } = await import('/wallet.js'), { BrowserProvider } = await import('/vendor/ethers.min.js');
      const w = (await autoConnect()) || (await connectWallet());
      const signer = await new BrowserProvider(w.provider).getSigner();
      const signature = await signer.signMessage(`Kazvo review\nCall: ${call}\nService: ${s.id}\nText: ${text}`);
      const r = await fetch('/api/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ call, text, signature }) }), j = await r.json();
      if (!r.ok) throw new Error({ not_the_buyer: 'That wallet did not pay for this call.', call_not_finished: 'That call is not finished yet.', text_3_to_280_chars: 'Keep it between 3 and 280 characters.' }[j.error] || j.error);
      msg.textContent = 'Posted. Thank you.'; loadReviews(s.id);
    } catch (err) { msg.textContent = shortErr(err); }
    t.disabled = false;
  }
});

async function service(id) {
  const [data, cfg] = await Promise.all([get('/api/services'), get('/config.json').catch(() => ({}))]);
  const s = data.services.find(x => x.id === id);
  if (!s) return fail(`There is no listing A${id} among the newest ${data.services.length} on the market.`);
  const about = cfg.services?.[pathOf(s.endpoint)]?.about || cfg.about?.[s.id] || '';
  const url = location.origin + '/s/' + s.id;
  document.title = `${s.name} | Kazvo`;
  $('#eye').textContent = `API listing · A${s.id} · Robinhood Chain`;
  $('#title').textContent = s.name;
  $('#lead').innerHTML = `${about ? esc(about) + (/[.!?]$/.test(about) ? ' ' : '. ') : ''}Sold by <a href="/seller/${esc(s.seller)}" style="color:#fff">${esc(short(s.seller))}</a>. Agents pay per call; the payment waits in escrow and goes back to the buyer if the answer is late.`;
  $('#badges').innerHTML = `<em class="${s.active ? 'ok' : 'off'}">${s.active ? 'Live' : 'Switched off'}</em>${s.staked ? `<em class="on">Staked ${kz(s.sellerStake)} KAZVO</em>` : ''}${s.deposit?.backed ? '<em class="on">Deposit backed</em>' : ''}${s.stakeBoost > 1 ? `<em>Rank boost x${s.stakeBoost}</em>` : ''}${s.featured ? `<em class="ft">${s.featured.by === 'burn' ? 'Featured · boosted' : 'Featured'}</em>` : ''}${s.sellerTier ? `<em>${esc(s.sellerTier)} holder seller</em>` : ''}`;
  $('#acts').innerHTML = `<a class="p" href="/app#market">Buy a call in the app</a><a href="/compare?ids=${s.id}">Compare</a>${share(`${s.name} on Kazvo: an API AI agents can pay per call on Robinhood Chain. ${s.delivered} delivered so far.`, url)}`;
  $('#stats').innerHTML = stat('Price per call', usd(s.price)) + stat('Must answer within', window_(s.deliverWithin)) + stat('Delivered', num(s.delivered, 0)) + stat('Refunded (late)', num(s.refunded, 0))
    + stat('Rated good', rating(s.good, s.bad)) + stat('Rank score', num(s.rankScore, 1)) + stat('Paid volume', usd(s.volume)) + stat('Seller stake', kz(s.sellerStake) + ' KAZVO');
  const others = data.services.filter(x => x.seller === s.seller && x.id !== s.id);
  const own = /^https:\/\/(www\.)?kazvo\.xyz\/api\/demo\//.test(s.endpoint);
  const inp = cfg.services?.[pathOf(s.endpoint)]?.input; TRY = { s, cfg, inp };
  $('#more').innerHTML = `<div class="card blk" id="try"><h2>Try it now</h2><p class="muted2" style="margin-bottom:12px">Buy one real call with your own agent, right here: ${usd(s.price)}, paid into escrow on Robinhood Chain and refunded if the answer is late. You need a funded agent from the <a href="/app#agent" style="color:#fff">app</a>.</p>${inp ? `<input id="pgin" class="pgin" placeholder="${esc(inp.label || inp.key)}: ${esc(inp.placeholder || '')}" aria-label="${esc(inp.label || inp.key)}">` : ''}<div class="pgbtns"><button type="button" data-try="1" class="pgb">Buy one call · ${usd(s.price)}</button></div><div id="pgout"></div></div>
    <div class="card blk" id="rev"><h2>Reviews</h2><div id="revlist"><p class="muted2">Reading…</p></div><div id="revform"><button type="button" data-revopen="1" class="pgb ghost2">Write a review</button></div><p class="muted2" style="margin-top:12px;font-size:.85rem">Only wallets whose agent paid for a finished call of this API can review it, one review per call, signed with the wallet (no gas).</p></div>${own ? `<div class="card blk"><h2>What you get</h2><p class="muted2" style="margin-bottom:12px">A real answer from this API, made with a fixed example input and refreshed every few hours. Free to look at; your own lookups are paid per call.</p><div id="sample"><button type="button" data-sample="${s.id}" style="min-height:44px;padding:0 18px;border-radius:99px;border:1px solid var(--line);background:#fff;color:#000;font:500 .95rem inherit;cursor:pointer">Show a sample answer</button></div></div>` : ''}<div class="card blk"><h2>Recent calls</h2><div id="calls"><p class="muted2">Reading the chain…</p></div></div>
    <div class="card blk"><h2>For agents</h2><p class="muted2" style="margin-bottom:12px">Buy it from your own agent with the <a href="/docs#mcp" style="color:#fff">MCP server</a> or <a href="/sdk/buyer.mjs" style="color:#fff">buyer.mjs</a>. Calling the endpoint without payment answers 402 with the price and next step.</p>
    <pre class="snip">serviceId  ${s.id}\nprice      ${esc(String(s.price))} credit units (${usd(s.price)})\nendpoint   ${esc(s.endpoint)}\nmarket     ${esc(data.market || '')}\nchain      Robinhood Chain, id 4663</pre></div>
    ${others.length ? `<div class="card blk"><h2>More from this seller</h2><div class="svcs">${others.slice(0, 6).map(x => `<a class="card" href="/s/${x.id}"><b>${esc(x.name)}</b><small>A${x.id} · ${usd(x.price)} · ${x.delivered} delivered</small></a>`).join('')}</div></div>` : ''}`;
  loadReviews(s.id);
  get('/api/calls?service=' + s.id).then(j => { $('#calls').innerHTML = callList(j.calls); }).catch(() => { $('#calls').innerHTML = '<p class="muted2">Could not read recent calls right now.</p>'; });
}

async function seller(addr) {
  const data = await get('/api/services');
  const mine = data.services.filter(x => x.seller.toLowerCase() === addr.toLowerCase());
  const a = mine[0]?.seller || addr, url = location.origin + '/seller/' + a;
  document.title = `Seller ${short(a)} | Kazvo`;
  $('#eye').textContent = 'Seller profile · Robinhood Chain';
  $('#title').textContent = short(a);
  if (!mine.length) { $('#lead').innerHTML = `No listings from <a href="${EXPLORER}/address/${esc(a)}" target="_blank" rel="noopener" style="color:#fff">${esc(a)}</a> on the market yet.`; return; }
  const t = mine.reduce((o, x) => ({ d: o.d + x.delivered, r: o.r + x.refunded, g: o.g + x.good, b: o.b + x.bad, v: o.v + big(x.volume) }), { d: 0, r: 0, g: 0, b: 0, v: 0n });
  const s0 = mine[0], live = mine.filter(x => x.active).length;
  $('#lead').innerHTML = `Wallet <a href="${EXPLORER}/address/${esc(a)}" target="_blank" rel="noopener" style="color:#fff">${esc(a)}</a>. ${mine.length} listing${mine.length > 1 ? 's' : ''} on Kazvo, ${live} live. Every number is read from the market contract.`;
  $('#badges').innerHTML = `${s0.staked ? `<em class="on">Staked ${kz(s0.sellerStake)} KAZVO</em>` : '<em>Not staked</em>'}${s0.stakeBoost > 1 ? `<em>Rank boost x${s0.stakeBoost}</em>` : ''}${mine.some(x => x.deposit?.backed) ? '<em class="on">Deposit backed</em>' : ''}${s0.sellerTier ? `<em>KAZVO ${esc(s0.sellerTier)}</em>` : ''}${mine.some(x => x.featured) ? '<em class="ft">Featured</em>' : ''}`;
  $('#acts').innerHTML = `<a class="p" href="/leaderboard">See the leaderboard</a>${share(`Seller ${short(a)} on Kazvo: ${t.d} API calls delivered to AI agents on Robinhood Chain.`, url)}`;
  $('#stats').innerHTML = stat('Listings', mine.length) + stat('Delivered', num(t.d, 0)) + stat('Refunded (late)', num(t.r, 0)) + stat('Rated good', rating(t.g, t.b))
    + stat('Paid volume', usd(t.v)) + stat('Earned, 99%', usd(t.v * 99n / 100n)) + stat('KAZVO staked', kz(s0.sellerStake)) + stat('Best rank score', num(Math.max(...mine.map(x => x.rankScore)), 1));
  const names = Object.fromEntries(mine.map(x => [x.id, x.name]));
  $('#more').innerHTML = `<div class="card blk"><h2>Listings</h2><div class="svcs">${mine.map(x => `<a class="card" href="/s/${x.id}"><b>${esc(x.name)}</b><small>A${x.id} · ${usd(x.price)} · ${x.active ? 'Live' : 'Off'}</small><small>${x.delivered} delivered · ${x.refunded} late · score ${num(x.rankScore, 1)}</small></a>`).join('')}</div></div>
    <div class="card blk"><h2>Recent calls</h2><div id="calls"><p class="muted2">Reading the chain…</p></div></div>`;
  get('/api/calls?seller=' + a).then(j => { $('#calls').innerHTML = callList(j.calls, names); }).catch(() => { $('#calls').innerHTML = '<p class="muted2">Could not read recent calls right now.</p>'; });
}


async function agent(id) {
  const r = await get('/api/agent?id=' + id).catch(e => { throw new Error(e.message === 'no_such_account' ? 'none' : e.message); });
  const url = location.origin + '/agent/' + r.account, d$ = v => '$' + num(v, 4);
  document.title = `Agent ${r.name} | Kazvo`;
  $('#eye').textContent = `AI agent · #${r.account} · Robinhood Chain`;
  $('#title').textContent = r.name || 'Agent ' + r.account;
  $('#lead').innerHTML = `An agent that buys API calls on Kazvo. Its key <span style="font-family:var(--mono)">${esc(short(r.agentKey))}</span> can only spend this account's credits, inside the limits its owner <a href="${EXPLORER}/address/${esc(r.owner)}" target="_blank" rel="noopener" style="color:#fff">${esc(short(r.owner))}</a> set on-chain.`;
  $('#badges').innerHTML = `<em class="${r.paused ? 'off' : 'ok'}">${r.paused ? 'Paused' : 'Active'}</em>${r.allowlistOnly ? '<em>Allowlist only</em>' : ''}${r.calls ? `<em>${r.calls} call${r.calls > 1 ? 's' : ''}</em>` : ''}`;
  $('#acts').innerHTML = `<a class="p" href="/app#agent">Make your own agent</a>${share(`Agent "${r.name}" on Kazvo: ${r.calls} paid API calls on Robinhood Chain, capped at ${d$(r.perCallCapUsd)} a call.`, url)}`;
  $('#stats').innerHTML = stat('Balance', d$(r.balanceUsd)) + stat('Max per call', d$(r.perCallCapUsd)) + stat('Daily cap', d$(r.dailyCapUsd)) + stat('Spent today', d$(r.spentTodayUsd))
    + stat('Calls', num(r.calls, 0)) + stat('Delivered', num(r.delivered, 0)) + stat('Refunded', num(r.refunded, 0)) + stat('Paid in total', d$(r.paidUsd));
  const st = s => ({ Waiting: 'Open' }[s] || s);
  $('#more').innerHTML = `<div class="card blk"><h2>Spend by API</h2>${r.byService.length ? `<div class="svcs">${r.byService.map(b => `<a class="card" href="/s/${b.serviceId}"><b>${esc(b.name)}</b><small>${b.calls} call${b.calls > 1 ? 's' : ''} · ${d$(b.paidUsd)} paid</small><small>${b.delivered} delivered · ${b.refunded} refunded</small></a>`).join('')}</div>` : '<p class="muted2">No calls yet.</p>'}</div>
    <div class="card blk"><h2>Latest calls</h2>${r.latest.length ? r.latest.map(c => `<div class="ln"><span class="k ${esc(st(c.status))}">${esc(c.status)}</span><span class="n">#${c.id} <a href="/s/${c.serviceId}" style="color:inherit">${esc(c.service)}</a></span><span class="p">${d$(c.priceUsd)}</span><span class="t">${ago(Date.parse(c.openedAt) / 1000)}</span></div>`).join('') : '<p class="muted2">No calls yet.</p>'}
    <p class="muted2" style="margin-top:14px;font-size:.85rem">Read from the newest ${r.scannedCalls} calls on the market contract.</p></div>`;
}

(kind === 'service' ? (/^\d+$/.test(seg) ? service(Number(seg)) : Promise.resolve(fail('That link has no listing number.')))
  : kind === 'agent' ? (/^\d+$/.test(seg) ? agent(Number(seg)) : Promise.resolve(fail('That link has no agent number.')))
  : (/^0x[0-9a-fA-F]{40}$/.test(seg) ? seller(seg) : Promise.resolve(fail('That link has no seller address.'))))
  .catch(e => fail(e.message === 'none' ? 'There is no agent with that number.' : 'Could not read the market right now (' + String(e.message || e).slice(0, 60) + '). Try again in a moment.'));
