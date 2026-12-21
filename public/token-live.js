// Live KAZVO numbers on the homepage token card, from /api/token (cached for a minute at the edge).
(() => {
  const box = document.getElementById('tst'); if (!box) return;
  const set = (k, html) => { const el = box.querySelector(`[data-k="${k}"]`); if (el) el.innerHTML = html; };
  const usd = v => v == null ? '–' : '$' + (v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : v.toFixed(v < 1 ? 2 : 0));
  const price = v => { if (v == null) return '–'; if (v >= 0.01) return '$' + v.toFixed(4); const s = v.toFixed(12).replace(/0+$/, ''); const m = s.match(/^0\.(0+)(\d{1,4})/); return m && m[1].length >= 3 ? `$0.0<sub>${m[1].length}</sub>${m[2]}` : '$' + v.toPrecision(3); };
  const big = v => v == null ? '–' : v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : Math.round(v).toLocaleString('en-US');
  const ago = t => { const s = Math.max(0, (Date.now() - Date.parse(t)) / 1000); return s < 90 ? 'just now' : Math.round(s / 60) + ' min ago'; };
  async function load() {
    try {
      const r = await fetch('/api/token'); const j = await r.json(); if (!r.ok) throw 0;
      const ch = j.change24hPct == null ? '' : `<span class="${j.change24hPct >= 0 ? 'up' : 'dn'}">${j.change24hPct >= 0 ? '+' : ''}${j.change24hPct.toFixed(1)}%</span>`;
      set('price', price(j.priceUsd) + ch); set('mcap', usd(j.marketCapUsd)); set('liq', usd(j.liquidityUsd)); set('vol', usd(j.volume24hUsd));
      set('holders', j.holders == null ? '–' : j.holders.toLocaleString('en-US'));
      set('staked', j.staked == null ? '–' : big(j.staked));
      document.getElementById('tsrc').textContent = `Live from DexScreener, Blockscout and Robinhood Chain · updated ${ago(j.asOf)}. Not financial advice.`;
    } catch { document.getElementById('tsrc').textContent = 'Live numbers are not available right now. Check Pons or the explorer.'; }
  }
  load(); setInterval(load, 60000);
})();
