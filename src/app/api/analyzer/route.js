import { NextResponse } from "next/server";
import { withRpc } from "../solanaRpc";
import { rugReport } from "../../tools/solanaTools";

import { namesSoon, walletNamesStatus } from "../walletNames";
import { deepenTrades, freshTrades } from "../tradeStore";
export const dynamic = "force-dynamic";

// Real on-chain safety + holder snapshot and every DexScreener pool for one coin.
// Cached per mint for 2 minutes so many viewers of the same coin cost one lookup.
const CACHE = new Map();
const TTL = 120000;

async function pools(mint) {
  const r = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`, { cache: "no-store" });
  const list = r.ok ? await r.json().catch(() => []) : [];
  return (Array.isArray(list) ? list : [])
    .filter((p) => p?.baseToken?.address === mint || p?.quoteToken?.address === mint)
    .map((p) => {
      // DexScreener prices a pool's base token. Where this coin is the quote side, the price,
      // market cap and % changes describe the other token, so the coin's price is base ÷ native.
      const isBase = p.baseToken?.address === mint;
      const native = Number(p.priceNative);
      return {
      pair: p.pairAddress,
      dex: p.dexId,
      label: (p.labels || []).join(" "),
      quote: isBase ? p.quoteToken?.symbol : p.baseToken?.symbol,
      priceUsd: p.priceUsd == null ? null : isBase ? Number(p.priceUsd) : native > 0 ? Number(p.priceUsd) / native : null,
      liquidityUsd: p.liquidity?.usd != null ? Number(p.liquidity.usd) : null,
      fdv: isBase && p.fdv != null ? Number(p.fdv) : null,
      marketCap: isBase && p.marketCap != null ? Number(p.marketCap) : null,
      volume: p.volume || {},
      priceChange: isBase ? p.priceChange || {} : {},
      txns: p.txns || {},
      createdAt: p.pairCreatedAt || null,
      url: p.url || null,
      info: p.info || null,
      };
    })
    .sort((a, b) => (b.liquidityUsd || 0) - (a.liquidityUsd || 0));
}

// the names holders gave themselves in public (pump.fun profile, .sol): walletNames.js; never invented
const DEEP = (globalThis.__prNamesDeep ||= new Map()); // mint -> when its older trades were last read for names
async function withNames(data) {
  const hs = data?.safety?.holders;
  if (!hs?.length) return data;
  // big holders often bought early: read the coin's older pump.fun trades (once per 10 min, background priority),
  // so their own pump.fun names are known on the next read
  if (data.mint && Date.now() - (DEEP.get(data.mint) || 0) > 600000) {
    DEEP.set(data.mint, Date.now());
    if (DEEP.size > 2000) DEEP.delete(DEEP.keys().next().value);
    freshTrades(data.mint, { prio: "back", maxAgeMs: 60000 })
      .then(() => deepenTrades(data.mint, 5, "back"))
      .catch(() => {});
  }
  const names = await namesSoon(hs.map((h) => h.owner).filter(Boolean), 1500).catch(() => ({}));
  return { ...data, safety: { ...data.safety, holders: hs.map((h) => (names[h.owner] ? { ...h, name: names[h.owner].name, nameSrc: names[h.owner].src } : h)) } };
}

export async function GET(req) {
  if (new URL(req.url).searchParams.get("names")) return NextResponse.json(walletNamesStatus());
  const mint = new URL(req.url).searchParams.get("mint") || "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return NextResponse.json({ error: "bad mint" }, { status: 400 });
  const hit = CACHE.get(mint);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json(await withNames(hit.data));

  const [safety, poolList] = await Promise.all([
    withRpc((conn) => rugReport(conn, mint)).catch((e) => ({ error: String(e?.message || e) })),
    pools(mint).catch(() => []),
  ]);

  let s = null;
  if (safety && !safety.error) {
    s = {
      score: safety.score,
      // Token-2022 is the standard pump.fun now uses: say so plainly instead of "unknown"
      checks: safety.checks.map((c) =>
        c.label === "Standard SPL token" && safety.meta?.is2022
          ? { label: "Token program", ok: null, detail: "Token-2022 (used by new pump.fun coins). Check extensions such as transfer fees." }
          : c.label === "Metadata immutable" && !safety.metadata && safety.meta?.is2022
          ? { ...c, detail: "Token-2022 metadata is stored on the mint; not checked here" }
          : c
      ),
      top10Pct: safety.walletHolders?.length ? safety.top10Pct : null,
      decimals: safety.meta?.decimals ?? null,
      supply: safety.meta ? Number(safety.meta.supplyRaw) / 10 ** safety.meta.decimals : null,
      is2022: Boolean(safety.meta?.is2022),
      holders: (safety.holders || []).slice(0, 20).map((h) => ({ owner: h.owner, account: h.account, pct: h.pct, amount: h.amount })),
      walletOwners: (safety.walletHolders || []).map((h) => h.owner),
      metadata: safety.metadata ? { name: safety.metadata.name, symbol: safety.metadata.symbol, uri: safety.metadata.uri, isMutable: safety.metadata.isMutable } : null,
    };
  }
  const data = { mint, safety: s, safetyError: safety?.error || null, pools: poolList, at: Date.now() };
  if (s || poolList.length) {
    CACHE.set(mint, { at: Date.now(), data });
    if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value);
  }
  return NextResponse.json(await withNames(data));
}
