// Listing deposit (KAZVO stage 2) from the browser wallet. Addresses are fixed here on purpose: no URL parameter can change them.
import { connectWallet, autoConnect, relaySigner } from '/wallet.js';
import { BrowserProvider, JsonRpcProvider, Contract, formatUnits, getAddress } from '/vendor/ethers.min.js';

const CHAIN = { id: 4663, hex: '0x1237', name: 'Robinhood Chain', rpc: 'https://rpc.mainnet.chain.robinhood.com', explorer: 'https://robinhoodchain.blockscout.com' };
const KAZVO = '0x3905174c070469491602736639b6db58efbed62e';
const DEPOSIT = '0x10C2Fd3c5Fc7D86433787f727c544938cC4A1B2a';
const ERC20 = ['function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)', 'function approve(address,uint256) returns (bool)'];
const DEP = ['function amount() view returns (uint256)', 'function deliveriesToReturn() view returns (uint64)', 'function maxRefunds() view returns (uint64)', 'function maxLock() view returns (uint64)',
  'function deposits(uint256) view returns (address depositor, uint128 amount, uint64 since, uint64 delivered0, uint64 refunded0)',
  'function status(uint256) view returns (bool active, uint256 deliveredSince, uint256 refundedSince, bool earned, bool unlocked, bool claimable, bool burnable)',
  'function deposit(uint256)', 'function claim(uint256,address)', 'function burn(uint256)'];
const ERR = { NOT_SELLER: 'Only the seller of this listing can do that.', NOT_ACTIVE: 'This listing is switched off. Turn it on in the app first.', ALREADY_DEPOSITED: 'This listing already has a deposit.',
  NOT_CLAIMABLE: 'Not yet: the listing needs more on-time deliveries, or the 90 days are not over.', NOT_DEPOSITOR: 'Only the wallet that put the deposit down can take it back.', NOT_BURNABLE: 'This deposit has not crossed the refund limit.',
  TOKEN_CALL: 'The token transfer failed. Check your KAZVO balance and approval.' };

const $ = s => document.querySelector(s);
$('#ka').textContent = KAZVO; $('#da').textContent = DEPOSIT;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = v => Number(formatUnits(v, 18)).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' KAZVO';
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const log = html => $('#log').insertAdjacentHTML('afterbegin', `<li>${html}</li>`);
const txLink = (h, label) => `<a href="${CHAIN.explorer}/tx/${h}" target="_blank" rel="noopener">${label}</a>`;
const why = e => { const m = String(e?.shortMessage || e?.info?.error?.message || e?.message || e); if (e?.code === 'ACTION_REJECTED' || /rejected|denied/i.test(m)) return 'You cancelled it in your wallet.'; const k = Object.keys(ERR).find(k => m.includes(k)); return k ? ERR[k] : m.slice(0, 160); };

const read = new JsonRpcProvider(location.origin + '/api/rpc', CHAIN.id, { staticNetwork: true });
// Reads go straight to the chain's RPC (fast); if the browser cannot reach it in 4 s, through the wallet instead.
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
const fast = async f => { try { return await within(f(read), 4000); } catch (e) { if (!signer) throw e; return f(signer.provider); } };
// Wallet stays disconnected on this site after the person presses Disconnect, until they connect again.
const walletOff = () => { try { return localStorage.getItem('kazvo-wallet-off') === '1'; } catch { return false; } };
const walletOn = () => { try { localStorage.removeItem('kazvo-wallet-off'); } catch {} };

let me = null, signer = null, bal = 0n, busy = false;
let rules = { amount: null, ret: 25, refunds: 3, lock: 90 * 86400 };

async function loadRules() {
  // The site's API first (the browser may not reach the RPC before a wallet is connected), then the chain.
  try {
    const j = await fetch('/api/services').then(r => r.json());
    if (j.depositRules?.amount) rules = { ...rules, amount: BigInt(j.depositRules.amount), ret: j.depositRules.deliveriesToReturn, refunds: j.depositRules.maxRefunds };
  } catch {}
  if (rules.amount === null) try {
    const c = new Contract(DEPOSIT, DEP, signer?.provider || read);
    const [a, r, f, l] = await Promise.all([c.amount(), c.deliveriesToReturn(), c.maxRefunds(), c.maxLock()]);
    rules = { amount: a, ret: Number(r), refunds: Number(f), lock: Number(l) };
  } catch {}
  $('#r-amt').textContent = rules.amount === null ? 'n/a' : fmt(rules.amount);
  $('#r-ret').textContent = rules.ret + ' on-time calls';
  $('#r-ref').textContent = 'more than ' + rules.refunds + ' refunds';
}

async function refresh() {
  if (!me) return;
  const [b, s] = await Promise.all([fast(p => new Contract(KAZVO, ERC20, p).balanceOf(me)), fetch('/api/services').then(r => r.json()).catch(() => ({ services: [] }))]);
  bal = b; $('#bal').textContent = fmt(bal);
  const mine = (s.services || []).filter(x => x.seller.toLowerCase() === me.toLowerCase()).sort((a, b) => a.id - b.id);
  $('#cnt').textContent = mine.length || 'none from this wallet';
  if (!mine.length) { $('#lst').innerHTML = '<li class="s">This wallet has no listings on the Kazvo Market. List a service in the <a href="/app#sell" style="color:#fff">app</a> first.</li>'; $('#backed').textContent = '0'; return; }
  const rows = await Promise.all(mine.map(async x => {
    const [st, d] = await fast(p => { const dep = new Contract(DEPOSIT, DEP, p); return Promise.all([dep.status(x.id), dep.deposits(x.id)]); });
    return { x, st, d };
  }));
  $('#backed').textContent = rows.filter(r => r.st.active && !r.st.burnable).length + ' of ' + rows.length;
  const now = Math.max(Date.now() / 1000, await fast(p => p.getBlock('latest')).then(b => b.timestamp).catch(() => 0));
  $('#lst').innerHTML = rows.map(({ x, st, d }) => {
    const id = x.id; let s, act;
    if (!st.active) {
      s = x.active ? 'No deposit yet.' : 'No deposit. This listing is switched off, so it cannot take one.';
      act = x.active ? `<button class="btn" data-do="deposit" data-id="${id}" type="button"${busy ? ' disabled' : ''}>Deposit ${rules.amount === null ? '' : fmt(rules.amount)}</button>` : '';
    } else {
      const del = Number(st.deliveredSince), ref = Number(st.refundedSince), pct = Math.min(100, Math.round(100 * del / rules.ret));
      const unlock = Number(d.since) + rules.lock, days = Math.max(0, Math.ceil((unlock - now) / 86400));
      s = `Deposit ${fmt(d.amount)} held · ${del}/${rules.ret} on-time deliveries · ${ref}/${rules.refunds} refunds allowed<div class="bar"><i style="width:${pct}%"></i></div>`;
      if (st.burnable) { s += '<br>Crossed the refund limit: this deposit can be burned.'; act = `<button class="btn alt" data-do="burn" data-id="${id}" type="button"${busy ? ' disabled' : ''}>Burn deposit</button>`; }
      else if (st.claimable) { s += `<br>${st.earned ? 'Earned back. You can take it now.' : 'The 90 days are over. You can take it back now.'}`; act = `<button class="btn" data-do="claim" data-id="${id}" type="button"${busy ? ' disabled' : ''}>Take deposit back</button>`; }
      else { s += `<br>Comes back after ${rules.ret - del} more on-time deliveries, or in ${days} days if the listing stays quiet.`; act = ''; }
    }
    return `<li><div class="h"><b>${esc(x.name)}</b><span class="id">#${id}</span></div><div class="s">${s}</div>${act ? `<div class="acts">${act}</div>` : ''}</li>`;
  }).join('');
}

async function toChain(eth) {
  const id = await eth.request({ method: 'eth_chainId' });
  // Wallets answer as a hex string, a decimal string or a number.
  if ((typeof id === 'number' ? id : /^0x/i.test(String(id)) ? parseInt(id, 16) : Number(id)) === CHAIN.id) return;
  try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN.hex }] }); }
  catch (e) {
    if (e.code !== 4902 && !/Unrecognized|not been added|unknown chain/i.test(e.message || '')) throw e;
    await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN.hex, chainName: CHAIN.name, rpcUrls: [CHAIN.rpc], blockExplorerUrls: [CHAIN.explorer], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 } }] });
  }
}

// Same login as the rest of the site (wallet.js): Privy in any browser, or the browser's own wallet.
let eth = null;
async function connect(silent = false) {
  try {
    const w = silent ? await autoConnect() : await connectWallet();
    if (!w) return;
    eth = w.provider; me = getAddress(w.address);
    $('#who').textContent = 'Connected ' + short(me); $('#connect').textContent = short(me);
    signer = relaySigner(await new BrowserProvider(eth, CHAIN.id).getSigner(), read);
    if (eth === window.ethereum) { eth.on?.('accountsChanged', () => location.reload()); eth.on?.('chainChanged', () => location.reload()); }
    await refresh();
  } catch (e) {
    log('Could not connect: ' + why(e));
    if (!signer) { me = null; $('#who').textContent = 'Not connected'; $('#connect').textContent = 'Connect wallet'; }
  }
}

async function run(label, steps) {
  if (busy) return; busy = true; await refresh().catch(() => {});
  try {
    for (const [name, send] of steps) {
      log(`${name}: confirm in your wallet…`);
      const tx = await send();
      log(`${name}: sent, waiting… ${txLink(tx.hash, 'view')}`);
      // Wait through the site's relay, not the wallet: some phone wallets cannot read the chain.
      const rc = await read.waitForTransaction(tx.hash, 1, 180000).catch(() => null) || await tx.wait();
      if (rc.status !== 1) throw new Error('reverted');
      log(`${name}: done ✓ ${txLink(tx.hash, 'view')}`);
    }
    log(`<b>${label} complete.</b>`);
  } catch (e) { log(`${label} stopped: ${why(e)}`); }
  busy = false; await refresh().catch(() => {});
}

$('#lst').addEventListener('click', async e => {
  const b = e.target.closest('button[data-do]'); if (!b || !me) return;
  const id = Number(b.dataset.id), dep = new Contract(DEPOSIT, DEP, signer);
  if (b.dataset.do === 'deposit') {
    if (rules.amount === null) return log('Could not read the deposit amount. Reload and try again.');
    if (bal < rules.amount) return log(`You need ${fmt(rules.amount)} and have ${fmt(bal)}.`);
    if (!confirm(`Deposit ${fmt(rules.amount)} for listing #${id}? It comes back after ${rules.ret} on-time deliveries, and can be burned if the listing gets more than ${rules.refunds} refunds first.`)) return;
    const token = new Contract(KAZVO, ERC20, signer), steps = [];
    if ((await token.allowance(me, DEPOSIT)) < rules.amount) steps.push(['Step 1 of 2, allow', () => token.approve(DEPOSIT, rules.amount)]);
    steps.push([steps.length ? 'Step 2 of 2, deposit' : 'Deposit', () => dep.deposit(id)]);
    await run(`Deposit for #${id}`, steps);
  } else if (b.dataset.do === 'claim') {
    await run(`Take back deposit #${id}`, [['Take deposit back', () => dep.claim(id, me)]]);
  } else if (b.dataset.do === 'burn') {
    if (!confirm(`Send the deposit of listing #${id} to the burn address? This cannot be undone.`)) return;
    await run(`Burn deposit #${id}`, [['Burn deposit', () => dep.burn(id)]]);
  }
});
$('#connect').onclick = () => me ? refresh() : connect();
loadRules();
connect(true);
