import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

// The official Solana token address of an exchange-listed coin (CoinGecko id -> its "solana"
// platform address), so the coin page can trade the coin's real Solana version through Jupiter.
// CoinGecko's full coin list (with platforms) is fetched at most once every 12 h, kept in memory
// and in a temp file across restarts. Coins with no Solana version return { mint: null }.
export const dynamic = "force-dynamic";

const FILE = path.join(os.tmpdir(), "pr_cg_solana_mints.json");
const TTL = 12 * 3600 * 1000;
let map = null; // { id: mint }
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
          const sol = c?.platforms?.solana;
          if (c?.id && typeof sol === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(sol.trim())) m[c.id] = sol.trim();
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

export async function GET(req) {
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!/^[a-z0-9-]{1,80}$/.test(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const m = await load();
  if (!m) return NextResponse.json({ id, mint: null, pending: true }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ id, mint: m[id] || null }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
