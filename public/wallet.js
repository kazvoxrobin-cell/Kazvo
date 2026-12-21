// One wallet login for every Kazvo page: Privy first (works in Safari and any phone browser, with wallets
// or email), the browser's own wallet as the fallback. After one connect, every page reconnects quietly,
// without a login window, until the navbar's Disconnect is pressed.
const CFG = fetch('/config.json').then(r => r.json()).catch(() => ({}));
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
export const walletOff = () => get('kazvo-wallet-off') === '1';
const remembered = () => get('kazvo-app-wallet') === '1';
const chainOf = v => typeof v === 'number' ? v : /^0x/i.test(String(v)) ? parseInt(v, 16) : Number(v);

async function injected(cfg, silent) {
  const eth = window.ethereum;
  if (!eth) throw new Error('NO_WALLET');
  const [a] = await eth.request({ method: silent ? 'eth_accounts' : 'eth_requestAccounts' });
  if (!a) throw new Error('NOT_SIGNED_IN');
  if (chainOf(await eth.request({ method: 'eth_chainId' })) !== cfg.chainId) {
    if (silent) throw new Error('WRONG_NETWORK');
    const hex = '0x' + cfg.chainId.toString(16);
    try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }); }
    catch (e) {
      if (e?.code === 4001) throw e;
      await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: cfg.name || 'Robinhood Chain', rpcUrls: [cfg.rpc], blockExplorerUrls: [cfg.explorer], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 } }] });
    }
  }
  return { provider: eth, address: a };
}

/** Connect a wallet. Returns { provider (EIP-1193), address }. silent: only reuse an earlier login, never ask. */
export async function connectWallet({ silent = false } = {}) {
  const cfg = await CFG;
  let w = null;
  if (cfg.privyAppId) {
    try { const r = await (await import('/privy.js')).connect(cfg, { silent }); w = { provider: r.provider, address: r.address }; }
    catch (e) {
      const m = String(e?.message);
      // A closed login or a refusal is the person's answer; only fall back when Privy itself could not run.
      if (/LOGIN_CLOSED|WRONG_NETWORK|rejected/i.test(m) || (!window.ethereum && !silent)) throw e;
      if (!window.ethereum) throw e;
      if (!/NOT_SIGNED_IN/.test(m)) console.warn('Privy unavailable, using the browser wallet', e);
    }
  }
  if (!w) w = await injected(cfg, silent);
  if (!silent) { set('kazvo-app-wallet', '1'); set('kazvo-wallet-off', null); }
  return w;
}

/** Reconnect quietly if this device connected before and did not press Disconnect. Resolves null otherwise. */
export function autoConnect() {
  if (!remembered() || walletOff()) return Promise.resolve(null);
  return connectWallet({ silent: true }).catch(() => null);
}
