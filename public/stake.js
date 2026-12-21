// Stake KAZVO from the browser wallet. Addresses are fixed here on purpose: no URL parameter can change them.
import { connectWallet, autoConnect, relaySigner } from '/wallet.js';
import { BrowserProvider, JsonRpcProvider, Contract, formatUnits, parseUnits, getAddress } from '/vendor/ethers.min.js';

const CHAIN = { id: 4663, hex: '0x1237', name: 'Robinhood Chain', rpc: 'https://rpc.mainnet.chain.robinhood.com', explorer: 'https://robinhoodchain.blockscout.com' };
const KAZVO = '0x3905174c070469491602736639b6db58efbed62e';
const STAKE = '0xEB8da2e09f22f090B9b215cc91189d959972Bfd9';
const ERC20 = ['function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)', 'function approve(address,uint256) returns (bool)', 'function decimals() view returns (uint8)'];
const STK = ['function stakes(address) view returns (uint128 staked, uint128 leaving, uint64 unlockAt)', 'function totalStaked() view returns (uint256)', 'function stake(uint256)', 'function requestUnstake(uint256)', 'function cancelUnstake()', 'function withdraw(address)'];
const ERR = { TOO_MUCH: 'That is more than you have staked.', COOLDOWN: 'The 7 days are not over yet.', NOTHING_LEAVING: 'Nothing is waiting to be withdrawn.', ZERO: 'Enter an amount above 0.', TOKEN_CALL: 'The token transfer failed. Check your KAZVO balance and approval.' };

const $ = s => document.querySelector(s);
$('#ka').textContent = KAZVO; $('#sa').textContent = STAKE;
let me = null, signer = null, dec = 18, st = { staked: 0n, leaving: 0n, unlockAt: 0n }, bal = 0n, busy = false;
const fmt = v => Number(formatUnits(v, dec)).toLocaleString('en-US', { maximumFractionDigits: 4 }) + ' KAZVO';
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const log = (html) => $('#log').insertAdjacentHTML('afterbegin', `<li>${html}</li>`);
const txLink = (h, label) => `<a href="${CHAIN.explorer}/tx/${h}" target="_blank" rel="noopener">${label}</a>`;
const why = e => { const m = String(e?.shortMessage || e?.info?.error?.message || e?.message || e); if (e?.code === 'ACTION_REJECTED' || /rejected|denied/i.test(m)) return 'You cancelled it in your wallet.'; const k = Object.keys(ERR).find(k => m.includes(k)); return k ? ERR[k] : m.slice(0, 160); };

const read = new JsonRpcProvider(location.origin + '/api/rpc', CHAIN.id, { staticNetwork: true });
const reader = p => ({ token: new Contract(KAZVO, ERC20, p), stake: new Contract(STAKE, STK, p) });
// Reads go straight to the chain's RPC (fast); if the browser cannot reach it in 4 s, through the wallet instead.
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
const fast = async f => { try { return await within(f(read), 4000); } catch (e) { if (!signer) throw e; return f(signer.provider); } };
// Wallet stays disconnected on this site after the person presses Disconnect, until they connect again.
const walletOff = () => { try { return localStorage.getItem('kazvo-wallet-off') === '1'; } catch { return false; } };
const walletOn = () => { try { localStorage.removeItem('kazvo-wallet-off'); } catch {} };


async function refresh() {
  // Before a wallet is connected, the browser may not be allowed to call the RPC directly, so fall back to the site's API.
  try { $('#total').textContent = fmt(await fast(p => reader(p).stake.totalStaked())); }
  catch { try { const t = (await fetch('/api/services').then(r => r.json())).totalStaked; $('#total').textContent = t == null ? 'n/a' : fmt(BigInt(t)); } catch { $('#total').textContent = 'n/a'; } }
  if (!me) return;
  [bal, st] = await fast(p => Promise.all([reader(p).token.balanceOf(me), reader(p).stake.stakes(me)]));
  $('#bal').textContent = fmt(bal); $('#staked').textContent = fmt(st.staked);
  $('#badge').innerHTML = st.staked > 0n ? '<span class="badge">STAKED</span>' : '';
  // The chain's clock decides; the latest block can lag on a quiet chain, so use whichever is later.
  const blockTs = st.leaving > 0n ? await fast(p => p.getBlock('latest')).then(b => b.timestamp).catch(() => 0) : 0;
  const left = Number(st.unlockAt) - Math.max(Date.now() / 1000, blockTs);
  $('#leaving').textContent = st.leaving > 0n ? fmt(st.leaving) : 'none';
  $('#exit').hidden = st.leaving === 0n;
  if (st.leaving > 0n) {
    const when = new Date(Number(st.unlockAt) * 1000);
    $('#exitnote').textContent = left > 0 ? `Withdraw opens ${when.toLocaleString()} (in ${Math.ceil(left / 3600)} h).` : 'The 7 days are over. You can withdraw now.';
    $('#withdraw').disabled = left > 0;
  }
  $('#stake').disabled = busy; $('#unstake').disabled = busy || st.staked === 0n;
  // The listing count is slower (the API reads the whole market), so it fills in on its own.
  fetch('/api/services').then(r => r.json()).then(s => {
    const mine = (s.services || []).filter(x => x.active && x.seller.toLowerCase() === me.toLowerCase());
    $('#svcs').textContent = mine.length ? mine.length + (mine.length > 1 ? ' services' : ' service') : 'none from this wallet';
  }).catch(() => { $('#svcs').textContent = 'n/a'; });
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
  if (busy) return; busy = true; $('#stake').disabled = $('#unstake').disabled = true;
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

const amount = (sel, cap) => {
  let v; try { v = parseUnits(($(sel).value || '').trim().replace(/,/g, ''), dec); } catch { log('Enter a number, like 100 or 2500.5'); return null; }
  if (v <= 0n) { log(ERR.ZERO); return null; }
  if (cap !== undefined && v > cap) { log('That is more than you have (' + fmt(cap) + ').'); return null; }
  return v;
};

$('#connect').onclick = () => me ? refresh() : connect();
$('#max').onclick = () => { if (me) $('#amt').value = formatUnits(bal, dec); };
$('#umax').onclick = () => { if (me) $('#uamt').value = formatUnits(st.staked, dec); };
$('#stake').onclick = async () => {
  if (!me) return connect();
  const v = amount('#amt', bal); if (v === null) return;
  const token = new Contract(KAZVO, ERC20, signer), stake = new Contract(STAKE, STK, signer);
  const steps = [];
  if ((await token.allowance(me, STAKE)) < v) steps.push(['Step 1 of 2, allow', () => token.approve(STAKE, v)]);
  steps.push([steps.length ? 'Step 2 of 2, stake' : 'Stake', () => stake.stake(v)]);
  await run('Stake ' + fmt(v), steps);
};
$('#unstake').onclick = async () => {
  if (!me) return connect();
  const v = amount('#uamt', st.staked); if (v === null) return;
  if (!confirm(`Unstake ${fmt(v)}? It stops counting now and can be withdrawn after 7 days.`)) return;
  await run('Unstake request', [['Request unstake', () => new Contract(STAKE, STK, signer).requestUnstake(v)]]);
};
$('#cancel').onclick = () => run('Cancel unstake', [['Cancel unstake', () => new Contract(STAKE, STK, signer).cancelUnstake()]]);
$('#withdraw').onclick = () => run('Withdraw', [['Withdraw', () => new Contract(STAKE, STK, signer).withdraw(me)]]);
$('#stake').disabled = false;
refresh().catch(() => {});
connect(true);
