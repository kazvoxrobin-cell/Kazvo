import { build } from 'esbuild';
// Privy login bundle, loaded by chain.js only when someone connects.
// Kazvo is EVM only, so Privy's optional Solana and smart-wallet peers resolve to an empty module.
const optional = /^(@solana\/|@solana-program\/|permissionless|@farcaster\/|@abstract-foundation\/)/;
const stub = { name: 'optional-peers', setup(b) {
  b.onResolve({ filter: optional }, a => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports = {};', loader: 'js' }));
} };
await build({
  entryPoints: ['src/privy.jsx'], outfile: 'public/privy.js', bundle: true, format: 'esm', minify: true,
  platform: 'browser', target: 'es2020', logLevel: 'warning', plugins: [stub],
  define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' }
});
console.log('bundled privy.js');
