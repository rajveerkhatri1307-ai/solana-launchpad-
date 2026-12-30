import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { pickWrapped } from "../../wrappedPick";
import { tooMany } from "../visitor";

// Where an exchange-listed coin (CoinGecko id) can be traded from a visitor's own wallet:
// - mint: its Solana token, traded through Jupiter. CoinGecko's official "solana" address first;
//   coins with none (BTC, ETH, XRP…) get their most-traded wrapped version on Solana that Jupiter
//   verified, only when its price matches the coin's (within 3%) and its pools hold $100K+.
// - platforms: its token address on the other blockchains the cross-chain box (LI.FI) trades on.
// - native: the blockchain whose own coin it is (BTC on Bitcoin, ETH on Ethereum…), or null.
// CoinGecko's full list (with platforms) is fetched at most once every 12 h, kept in memory and in
// a temp file across restarts; Jupiter look-ups are kept 1 h per coin (10 min when none matched).
// A look-up Jupiter refused or didn't answer is never kept: Hostinger's shared address is often
// refused for a moment, and keeping that as "no Solana version" hid the trade box of XRP and ETH
// for an hour. Then the answer says `pending` and the coin page asks again a few seconds later.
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
  tron: "tron",
  sui: "sui",
};
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const HEX = /^0x[0-9a-fA-F]{40}$/;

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
// priced like the coin, and the deepest pools. Jupiter's list is kept per ticker (10 min) and every
// request checks it against its OWN price: keeping the pick made one request's odd price (a stale
// tick, a typo) hide the coin's trade box from everyone for 10 minutes.
const LISTS = new Map(); // ticker -> { list, at }
async function searchJup(q) {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(q)}`, { cache: "no-store", signal: AbortSignal.timeout(12000) });
      const list = r.ok ? await r.json() : null;
      if (Array.isArray(list)) return list;
    } catch {}
    if (!i) await new Promise((res) => setTimeout(res, 1200));
  }
  return null; // refused or no answer: not the same as "nothing found"
}
/** -> { mint } (mint null = Jupiter has no matching wrapped version) or { failed: true } */
async function wrappedMint(sym, price) {
  const key = sym.toUpperCase();
  let c = LISTS.get(key);
  let mint = c && Date.now() - c.at < 600e3 ? pickWrapped(c.list, sym, price) : null;
  // nothing in a list over a minute old: its prices may have moved past the 3% check, read it again
  if (!mint && (!c || Date.now() - c.at > 60e3)) {
    const list = await searchJup(sym);
    if (!list) {
      const old = c ? pickWrapped(c.list, sym, price) : null;
      return old ? { mint: old } : { failed: true }; // never a "none" that wasn't read
    }
    c = { list: list.slice(0, 40), at: Date.now() };
    LISTS.set(key, c);
    if (LISTS.size > 500) LISTS.delete(LISTS.keys().next().value);
    mint = pickWrapped(c.list, sym, price);
  }
  return { mint };
}

export async function GET(req) {
  const busy = tooMany(req, "solana-mint", 240);
  if (busy) return busy;
  const u = new URL(req.url);
  const id = u.searchParams.get("id") || "";
  const sym = (u.searchParams.get("sym") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
  const price = Number(u.searchParams.get("price") || 0);
  if (!/^[a-z0-9-]{1,80}$/.test(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const m = await load();
  const e = m?.[id] || {};
  let mint = e.s || null;
  let wrapped = false;
  let failed = false;
  if (!mint && id !== "solana" && sym && price > 0) {
    const w = await wrappedMint(sym, price);
    failed = Boolean(w.failed);
    mint = w.mint || null;
    wrapped = Boolean(mint);
  }
  const pending = !m || failed;
  return NextResponse.json(
    { id, mint, wrapped, platforms: e.p || {}, native: NATIVE[id] || null, pending: pending || undefined },
    { headers: { "Cache-Control": pending ? "no-store" : "public, max-age=600" } }
  );
}
