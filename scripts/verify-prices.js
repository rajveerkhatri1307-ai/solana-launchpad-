#!/usr/bin/env node
// Checks the coin table's prices and 24h gains on a running site against independent real
// sources, using the site's own /api/verify-prices (DexScreener's most-traded pool, pump.fun's
// newest real trades in that pool, GeckoTerminal).
//
//   npm run verify:prices                       (the live site)
//   npm run verify:prices -- http://localhost:3000
//
// Exits with code 1 when a listed price is off by more than 5% from a verified one.
const site = (process.argv[2] || "https://fun-yellowgreen-deer-52.hostingersite.com").replace(/\/$/, "");

async function json(url, init) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}

(async () => {
  const lists = await Promise.all(["pumpfun-exact", "pumpfun-live"].map((r) => json(`${site}/api/${r}`).catch(() => null)));
  const coins = new Map();
  for (const d of lists) {
    const L = Array.isArray(d) ? d : d?.coins || d?.pairs || [];
    for (const c of L) {
      const mint = c?.baseToken?.address;
      if (mint && !coins.has(mint)) coins.set(mint, { mint, name: c.baseToken.symbol || c.baseToken.name, price: Number(c.priceUsd) || null, h24: c.priceChange?.h24 ?? null });
    }
  }
  const all = [...coins.values()].slice(0, 90);
  if (!all.length) throw new Error("the site returned no coins");
  let bad = 0;
  const tally = {};
  for (let i = 0; i < all.length; i += 30) {
    const batch = all.slice(i, i + 30);
    const { results } = await json(`${site}/api/verify-prices`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coins: batch }) });
    for (const c of batch) {
      const v = results[c.mint];
      if (!v) continue;
      tally[v.status] = (tally[v.status] || 0) + 1;
      const off = v.priceOffPct;
      // a verified price (two sources agree) may differ by 5%; one source alone by 20%
      const flag = off != null && ((Math.abs(off) > 5 && v.status === "verified") || (Math.abs(off) > 20 && v.status === "single"));
      if (flag) bad += 1;
      const src = Object.entries(v.sources || {}).map(([k, p]) => `${k} ${p.toPrecision(4)}`).join(", ");
      console.log(`${flag ? "✗" : "✓"} ${String(c.name).slice(0, 14).padEnd(14)} listed ${c.price?.toPrecision(4) ?? "—"}  verified ${v.price?.toPrecision(4) ?? "—"} (${v.status}; ${src})  ${off != null ? `${off > 0 ? "+" : ""}${off}%` : ""}  24h listed ${c.h24 ?? "—"} / source ${v.h24 ?? "—"} (${v.h24Status})`);
    }
  }
  console.log(`\nChecked ${Object.values(tally).reduce((a, b) => a + b, 0)} listed coins: ${JSON.stringify(tally)}; listed price off >5% from a verified one (>20% from a single source): ${bad}`);
  console.log("The table in the browser corrects such rows itself every 8 s (15 s on phones).");
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e.message);
  process.exit(2);
});
