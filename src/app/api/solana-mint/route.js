import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

// Where an exchange-listed coin (CoinGecko id) can be traded from a visitor's own wallet:
// - mint: its Solana token, traded through Jupiter. CoinGecko's official "solana" address first;
//   coins with none (BTC, ETH, XRP…) get their most-traded wrapped version on Solana that Jupiter
//   verified, only when its price matches the coin's (within 3%) and its pools hold $100K+.
// - platforms: its token address on the other blockchains the cross-chain box (LI.FI) trades on.
// - native: the blockchain whose own coin it is (BTC on Bitcoin, ETH on Ethereum…), or null.
// CoinGecko's full list (with platforms) is fetched at most once every 12 h, kept in memory and in
// a temp file across restarts; Jupiter look-ups are kept 1 h per coin.
export const dynamic = "force-dynamic";

const FILE = path.join(os.tmpdir(), "pr_cg_platforms_v2.json");
const TTL = 12 * 3600 * 1000;
const EVM = ["ethereum", "base", "binance-smart-chain", "arbitrum-one", "polygon-pos", "avalanche", "optimistic-ethereum"];
const NATIVE = {
  bitcoin: "bitcoin",
  ethereum: "ethereum",
  binancecoin: "bsc",
  "avalanche-2": "avalanche",
  "polygon-ecosystem-token": "polygon",
  "matic-network": "polygon",
  solana: "solana",
};
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const HEX = /^0x[0-9a-fA-F]{40}$/;
const WSOL = "So11111111111111111111111111111111111111112";

let map = null; // { id: { s?: mint, p?: { chain: address } } }
let at = 0;
let loading = null;

async function load() {
  if (map && Date.now() - at < TTL) return map;
  if (!map) {
    try {
      const f = JSON.parse(await fs.readFile(FILE, "utf8"));
      if (f?.map) {
        map = f.map;
        at = f.at || 0;
        if (Date.now() - at < TTL) return map;
      }
    } catch {}
  }
  if (!loading) {
    loading = (async () => {
      try {
        const r = await fetch("https://api.coingecko.com/api/v3/coins/list?include_platform=true", { cache: "no-store", signal: AbortSignal.timeout(30000) });
        const list = await r.json();
        if (!Array.isArray(list)) throw new Error("no list");
        const m = {};
        for (const c of list) {
          if (!c?.id) continue;
          const e = {};
          const sol = String(c.platforms?.solana || "").trim();
          if (B58.test(sol)) e.s = sol;
          for (const k of EVM) {
            const a = String(c.platforms?.[k] || "").trim();
            if (HEX.test(a)) (e.p ||= {})[k] = a;
          }
          if (e.s || e.p) m[c.id] = e;
        }
        map = m;
        at = Date.now();
        fs.writeFile(FILE, JSON.stringify({ at, map })).catch(() => {});
      } catch {
        // CoinGecko busy: keep the last list (if any) and try again in 2 minutes
        at = map ? Date.now() - TTL + 120000 : 0;
      } finally {
        loading = null;
      }
    })();
  }
  if (map) return map;
  await loading;
  return map;
}

// The coin's wrapped Solana version on Jupiter: same ticker (or wTICKER / cbTICKER…), verified,
// priced like the coin, and the deepest pools.
const WRAPPED = new Map(); // id -> { mint, at }
async function wrappedMint(id, sym, price) {
  const c = WRAPPED.get(id);
  if (c && Date.now() - c.at < 3600e3) return c.mint;
  let mint = null;
  try {
    const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(sym)}`, { cache: "no-store", signal: AbortSignal.timeout(12000) });
    const list = await r.json();
    const S = sym.toUpperCase();
    const names = new Set([S, `W${S}`, `CB${S}`, `X${S}`, `SO${S}`]);
    const ok = (Array.isArray(list) ? list : []).filter(
      (t) =>
        t?.id !== WSOL &&
        t?.isVerified &&
        names.has(String(t.symbol || "").toUpperCase()) &&
        Number(t.liquidity || 0) >= 100000 &&
        Number(t.usdPrice) > 0 &&
        Math.abs(Number(t.usdPrice) / price - 1) <= 0.03
    );
    ok.sort((a, b) => Number(b.liquidity || 0) - Number(a.liquidity || 0));
    mint = ok[0]?.id || null;
    WRAPPED.set(id, { mint, at: Date.now() });
  } catch {}
  return mint;
}

export async function GET(req) {
  const u = new URL(req.url);
  const id = u.searchParams.get("id") || "";
  const sym = (u.searchParams.get("sym") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
  const price = Number(u.searchParams.get("price") || 0);
  if (!/^[a-z0-9-]{1,80}$/.test(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const m = await load();
  const e = m?.[id] || {};
  let mint = e.s || null;
  let wrapped = false;
  if (!mint && id !== "solana" && sym && price > 0) {
    mint = await wrappedMint(id, sym, price);
    wrapped = Boolean(mint);
  }
  return NextResponse.json(
    { id, mint, wrapped, platforms: e.p || {}, native: NATIVE[id] || null, pending: !m || undefined },
    { headers: { "Cache-Control": m ? "public, max-age=600" : "no-store" } }
  );
}
