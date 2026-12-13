import { NextResponse } from "next/server";
import { getSolUsd } from "../solUsd";
import { PublicKey } from "@solana/web3.js";

export const dynamic = "force-dynamic";

const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const SOL_RPC = "https://" + ["api", "mainnet-beta", "solana", "com"].join(".");

function readU64LE(buf, offset) {
  let val = 0n;
  for (let i = 0; i < 8; i++) {
    val |= BigInt(buf[offset + i]) << BigInt(8 * i);
  }
  return Number(val);
}

function cleanLogo(raw) {
  const s = String(raw || "").trim();
  if (!s || s.includes("missing")) return "";
  if (s.startsWith("ipfs://")) return "https://ipfs.io/ipfs/" + s.slice(7).replace(/^ipfs\//, "");
  return s.startsWith("http") ? s : "";
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = String(searchParams.get("q") || "").trim();

  if (q.length < 2) {
    return NextResponse.json({ coins: [] });
  }

  const dexBase = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtBase = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2";
  const pfV3 = "https://" + ["frontend-api-v3", "pump", "fun"].join(".");
  const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);

  const map = new Map();

  const [dexRes, gtRes, pfRes] = await Promise.allSettled([
    fetch(
      isMint
        ? `${dexBase}/latest/dex/tokens/${encodeURIComponent(q)}`
        : `${dexBase}/latest/dex/search?q=${encodeURIComponent(q)}`,
      { cache: "no-store" }
    ).then((r) => (r.ok ? r.json() : null)),
    fetch(
      isMint
        ? `${gtBase}/networks/solana/tokens/${encodeURIComponent(q)}`
        : `${gtBase}/search/pools?query=${encodeURIComponent(q)}&network=solana`,
      { headers: { Accept: "application/json;version=20230302" }, cache: "no-store" }
    ).then((r) => (r.ok ? r.json() : null)),
    isMint
      ? fetch(`${pfV3}/coins/${encodeURIComponent(q)}`, {
          headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
          cache: "no-store",
        }).then((r) => (r.ok ? r.json() : null))
      : Promise.resolve(null),
  ]);

  // 1. Parse DexScreener hits
  if (dexRes.status === "fulfilled" && Array.isArray(dexRes.value?.pairs)) {
    dexRes.value.pairs.forEach((p) => {
      if (p.chainId !== "solana") return;
      const mint = p.baseToken?.address || "";
      const price = Number(p.priceUsd || 0);
      if (!mint || !price) return;
      const existing = map.get(mint);
      if (!existing || Number(p.liquidity?.usd || 0) >= Number(existing.liquidity?.usd || 0)) {
        map.set(mint, {
          pairAddress: p.pairAddress || mint,
          createdAt: p.pairCreatedAt || null,
          isPumpMarket: mint.endsWith("pump"),
          baseToken: {
            address: mint,
            name: (p.baseToken?.name || "Solana Token").slice(0, 28),
            symbol: (p.baseToken?.symbol || "SOL").slice(0, 12),
          },
          info: { imageUrl: cleanLogo(p.info?.imageUrl) },
          priceUsd: price,
          priceChange: {
            m5: Number(p.priceChange?.m5 || 0),
            h1: Number(p.priceChange?.h1 || 0),
            h6: Number(p.priceChange?.h6 || 0),
            h24: Number(p.priceChange?.h24 || 0),
          },
          volume: { h24: Number(p.volume?.h24 || 0) },
          liquidity: { usd: Number(p.liquidity?.usd || 0) },
          marketCap: Number(p.marketCap || p.fdv || 0),
        });
      }
    });
  }

  // 2. Parse Pump.fun direct coin metadata if searched by exact mint
  if (isMint && pfRes.status === "fulfilled" && pfRes.value?.mint && !map.has(q)) {
    const item = pfRes.value;
    const mcapUsd = Number(item.usd_market_cap || 0);
    const exactPrice = mcapUsd > 0 ? mcapUsd / 1e9 : 0;
    if (exactPrice > 0) {
      map.set(q, {
        pairAddress: item.raydium_pool || item.bonding_curve || q,
        createdAt: item.created_timestamp || Date.now(),
        isPumpMarket: true,
        baseToken: {
          address: q,
          name: String(item.name || item.symbol || "Pump Coin").slice(0, 28),
          symbol: String(item.symbol || "PUMP").slice(0, 12),
        },
        info: { imageUrl: cleanLogo(item.image_uri) },
        priceUsd: exactPrice,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
        volume: { h24: Math.round(mcapUsd) },
        liquidity: { usd: Math.round((Number(item.virtual_sol_reserves || 30e9) / 1e9) * 145 * 2) },
        marketCap: Math.round(mcapUsd),
      });
    }
  }

  // 3. Direct Solana RPC Bonding Curve fallback if searched by exact brand-new mint
  if (isMint && !map.has(q)) {
    try {
      const mintPk = new PublicKey(q);
      const [pda] = PublicKey.findProgramAddressSync(
        [Buffer.from("bonding-curve"), mintPk.toBuffer()],
        PUMP_PROGRAM_ID
      );
      const [rpcRes, solRes] = await Promise.all([
        fetch(SOL_RPC, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "getAccountInfo",
            params: [pda.toBase58(), { encoding: "base64" }],
          }),
          cache: "no-store",
        }).then((r) => (r.ok ? r.json() : null)),
        fetch("https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/price?symbol=SOLUSDT", {
          cache: "no-store",
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const b64 = rpcRes?.result?.value?.data?.[0];
      if (b64) {
        const buf = Buffer.from(b64, "base64");
        if (buf.length >= 49) {
          const vTok = readU64LE(buf, 8) / 1e6;
          const vSol = readU64LE(buf, 16) / 1e9;
          const solUsd = Number(solRes?.price || 0) || (await getSolUsd());
          if (vTok > 0 && vSol > 0 && solUsd > 0) {
            const exactPrice = (vSol / vTok) * solUsd;
            const gtAttr = gtRes.status === "fulfilled" ? gtRes.value?.data?.attributes : null;
            map.set(q, {
              pairAddress: pda.toBase58(),
              createdAt: Date.now(),
              isPumpMarket: true,
              baseToken: {
                address: q,
                name: String(gtAttr?.name || q.slice(0, 6)).slice(0, 28),
                symbol: String(gtAttr?.symbol || "PUMP").slice(0, 12),
              },
              info: { imageUrl: cleanLogo(gtAttr?.image_url) },
              priceUsd: exactPrice,
              priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
              volume: { h24: Math.round(vSol * solUsd) },
              liquidity: { usd: Math.round(vSol * solUsd * 2) },
              marketCap: Math.round(exactPrice * 1e9),
            });
          }
        }
      }
    } catch {}
  }

  return NextResponse.json({ coins: Array.from(map.values()) });
}
