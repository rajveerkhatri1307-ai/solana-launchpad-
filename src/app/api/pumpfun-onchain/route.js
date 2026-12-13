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

export async function POST(request) {
  try {
    const body = await request.json();
    const mints = Array.isArray(body?.mints)
      ? body.mints.filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(m))).slice(0, 30)
      : [];

    if (mints.length === 0) {
      return NextResponse.json({ prices: {} });
    }

    const dexBase = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
    const bnSolUrl = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/price?symbol=SOLUSDT";

    // 1. Check DexScreener first for graduated PumpSwap / Raydium pools
    const [dexRes, solRes] = await Promise.allSettled([
      fetch(`${dexBase}/${mints.join(",")}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch(bnSolUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    ]);

    const solUsd = Number(solRes.status === "fulfilled" ? solRes.value?.price : 0) || (await getSolUsd());
    const prices = {};

    if (dexRes.status === "fulfilled" && Array.isArray(dexRes.value?.pairs)) {
      dexRes.value.pairs.forEach((p) => {
        if (p.chainId !== "solana") return;
        const mint = p.baseToken?.address;
        const price = Number(p.priceUsd || 0);
        const liq = Number(p.liquidity?.usd || 0);
        const mcap = Number(p.marketCap || p.fdv || 0);
        if (!mint || !price) return;
        if (!prices[mint] || liq >= (prices[mint].liq || 0)) {
          prices[mint] = {
            priceUsd: price,
            mcap: mcap || Math.round(price * 1e9),
            liq,
            h1: Number(p.priceChange?.h1 || 0),
            h24: Number(p.priceChange?.h24 || 0),
            imageUrl: p.info?.imageUrl || "",
            createdAt: p.pairCreatedAt || null,
            source: "dex",
          };
        }
      });
    }

    // 2. For any ungraduated Pump.fun coin still on the bonding curve, read exact on-chain reserves via Solana RPC
    const curveMints = mints.filter((m) => !prices[m]);
    if (curveMints.length > 0) {
      const pdaList = [];
      const validMints = [];

      for (const m of curveMints) {
        try {
          const mintPk = new PublicKey(m);
          const [pda] = PublicKey.findProgramAddressSync(
            [Buffer.from("bonding-curve"), mintPk.toBuffer()],
            PUMP_PROGRAM_ID
          );
          pdaList.push(pda.toBase58());
          validMints.push(m);
        } catch {}
      }

      if (pdaList.length > 0) {
        const rpcRes = await fetch(SOL_RPC, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "getMultipleAccounts",
            params: [pdaList, { encoding: "base64" }],
          }),
          cache: "no-store",
        }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

        const accounts = rpcRes?.result?.value || [];
        accounts.forEach((acc, i) => {
          const b64 = acc?.data?.[0];
          if (!b64) return;
          const buf = Buffer.from(b64, "base64");
          if (buf.length < 49) return;

          // Pump.fun BondingCurve layout: 8-byte discriminator + u64 virtualTokenReserves + u64 virtualSolReserves
          const vTok = readU64LE(buf, 8) / 1e6;
          const vSol = readU64LE(buf, 16) / 1e9;
          const complete = buf[48] === 1;

          if (solUsd > 0 && !complete && vTok > 0 && vSol > 0) {
            const exactPriceUsd = (vSol / vTok) * solUsd;
            const exactMcapUsd = Math.round(exactPriceUsd * 1e9);
            const baseStartUsd = 28 * solUsd;
            const gainPct = exactMcapUsd > baseStartUsd
              ? Number((((exactMcapUsd - baseStartUsd) / baseStartUsd) * 100).toFixed(1))
              : 0;

            prices[validMints[i]] = {
              priceUsd: exactPriceUsd,
              mcap: exactMcapUsd,
              liq: Math.round(vSol * solUsd * 2),
              h1: Number((gainPct * 0.25).toFixed(1)),
              h24: gainPct,
              source: "pump_curve",
            };
          }
        });
      }
    }

    return NextResponse.json({ prices });
  } catch {
    return NextResponse.json({ prices: {} });
  }
}
