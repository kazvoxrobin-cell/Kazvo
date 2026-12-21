// Privy login for Kazvo. Bundled at build time into /privy.js and loaded only when someone presses Connect.
import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { PrivyProvider, usePrivy, useWallets, useModalStatus } from '@privy-io/react-auth';
import { defineChain } from 'viem';

let state = { ready: false, authenticated: false, wallets: [], login: null, open: false };
const waiters = new Set();
const notify = () => waiters.forEach(f => f());

function Bridge() {
  const { ready, authenticated, login } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { isOpen } = useModalStatus();
  useEffect(() => { state = { ready: ready && walletsReady, authenticated, wallets, login, open: isOpen }; notify(); }, [ready, walletsReady, authenticated, wallets, login, isOpen]);
  return null;
}

let mounted = null;
function mount(cfg) {
  if (mounted) return mounted;
  const chain = defineChain({
    id: cfg.chainId, name: cfg.name || 'Robinhood Chain',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    // Privy's own reads go through this site's read-only relay: phone browsers often cannot reach the
    // chain's RPC directly ("Load failed"). Wallet apps still get the public RPC when the network is added.
    rpcUrls: { default: { http: [location.origin + '/api/rpc'] } },
    blockExplorers: { default: { name: 'Explorer', url: cfg.explorer } }
  });
  const el = document.createElement('div'); document.body.append(el);
  createRoot(el).render(
    <PrivyProvider appId={cfg.privyAppId} config={{
      loginMethods: ['wallet', 'email'],
      appearance: { theme: 'dark', accentColor: '#ffffff', walletChainType: 'ethereum-only', showWalletLoginFirst: true },
      embeddedWallets: { ethereum: { createOnLogin: 'users-without-wallets' } },
      defaultChain: chain, supportedChains: [chain]
    }}><Bridge /></PrivyProvider>);
  mounted = until(() => state.ready, 20000, 'Privy did not load. Check that this domain is allowed in the Privy dashboard.');
  return mounted;
}

function until(test, ms, msg) {
  return new Promise((res, rej) => {
    const check = () => { if (test()) { waiters.delete(check); clearTimeout(t); res(); } };
    const t = setTimeout(() => { waiters.delete(check); rej(new Error(msg)); }, ms);
    waiters.add(check); check();
  });
}

/** Opens the Privy login if needed and returns an EIP-1193 provider on the configured chain.
 *  With { silent: true } it only reuses an existing login and never opens the login window. */
export async function connect(cfg, { silent = false } = {}) {
  await mount(cfg);
  if (!state.authenticated || !state.wallets.length) {
    if (silent) throw new Error('NOT_SIGNED_IN');
    state.login();
    let seenOpen = false;
    await new Promise((res, rej) => {
      const check = () => {
        if (state.open) seenOpen = true;
        if (state.authenticated && state.wallets.length) { waiters.delete(check); res(); }
        else if (seenOpen && !state.open && !state.authenticated) {
          // Give Privy a moment: the window can close just before the login is recorded.
          setTimeout(() => { if (!state.open && !(state.authenticated && state.wallets.length)) { waiters.delete(check); rej(new Error('LOGIN_CLOSED')); } }, 2500);
        }
      };
      waiters.add(check); check();
    });
  }
  const w = state.wallets[0];
  try { await w.switchChain(cfg.chainId); } catch (e) { console.warn('switchChain', e); }
  const provider = await w.getEthereumProvider();
  await ensureChain(provider, cfg);
  return { provider, address: w.address, kind: w.walletClientType };
}

// Some wallets (MetaMask without Robinhood Chain saved) need the network added before they can switch.
// Wallets answer eth_chainId as a hex string ("0x1237"), a decimal string or a plain number; read all three.
const chainOf = v => typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : /^0x/i.test(String(v)) ? parseInt(v, 16) : Number(v);
async function ensureChain(p, cfg) {
  const hex = '0x' + cfg.chainId.toString(16);
  if (chainOf(await p.request({ method: 'eth_chainId' })) === cfg.chainId) return;
  try { await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }); }
  catch (e) {
    if (e?.code === 4001) throw new Error('WRONG_NETWORK');
    await p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: cfg.name || 'Robinhood Chain', rpcUrls: [cfg.rpc], blockExplorerUrls: [cfg.explorer], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 } }] });
    await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }).catch(() => {});
  }
  if (chainOf(await p.request({ method: 'eth_chainId' })) !== cfg.chainId) throw new Error('WRONG_NETWORK');
}
