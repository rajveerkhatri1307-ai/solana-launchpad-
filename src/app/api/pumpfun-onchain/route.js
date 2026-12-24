import { NextResponse } from "next/server";
import { getSolUsd } from "../solUsd";
import { PublicKey } from "@solana/web3.js";
import { freshTrades, ageFor } from "../tradeStore";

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

    const tradePricedAll = [];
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
        if (p.liquidity?.usd != null && liq < 500) return; // near-empty side pool: not the coin's price
        if (!prices[mint] || liq >= (prices[mint].liq || 0)) {
          prices[mint] = {
            priceUsd: price,
            mcap: mcap || (mint.endsWith("pump") ? Math.round(price * 1e9) : 0),
            liq,
            h1: p.priceChange?.h1 ?? null,
            h24: p.priceChange?.h24 ?? null,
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

        // pump.fun custom pairs: some curves are priced in another token, not SOL. Its mint
        // sits at bytes 82..114 of the curve account (all zeros = SOL). Price those with the
        // quote token's own USD price and decimals; with no real quote price, no price at all.
        const quoteOf = (buf) => {
          if (buf.length < 114) return null;
          const key = buf.subarray(82, 114);
          return key.some((x) => x !== 0) ? new PublicKey(key).toBase58() : null;
        };
        const quoteMints = new Set();
        accounts.forEach((acc) => {
          const b64 = acc?.data?.[0];
          if (!b64) return;
          const q = quoteOf(Buffer.from(b64, "base64"));
          if (q) quoteMints.add(q);
        });
        const quoteInfo = {}; // mint -> { usd, decimals }
        if (quoteMints.size > 0) {
          const list = [...quoteMints].slice(0, 30);
          const [qDex, qAcc] = await Promise.all([
            fetch(`${dexBase}/${list.join(",")}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
            fetch(SOL_RPC, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "getMultipleAccounts", params: [list, { encoding: "jsonParsed" }] }),
              cache: "no-store",
            }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          ]);
          const best = {};
          for (const p of qDex?.pairs || []) {
            const m = p.baseToken?.address;
            if (p.chainId !== "solana" || !list.includes(m) || !(Number(p.priceUsd) > 0)) continue;
            if (!best[m] || Number(p.liquidity?.usd || 0) > Number(best[m].liquidity?.usd || 0)) best[m] = p;
          }
          (qAcc?.result?.value || []).forEach((a, i) => {
            const dec = a?.data?.parsed?.info?.decimals;
            const usd = Number(best[list[i]]?.priceUsd || 0);
            if (Number.isInteger(dec) && usd > 0) quoteInfo[list[i]] = { usd, decimals: dec };
          });
        }

        const tradePriced = tradePricedAll; // curves priced in a token nobody quotes in USD
        accounts.forEach((acc, i) => {
          const b64 = acc?.data?.[0];
          if (!b64) return;
          const buf = Buffer.from(b64, "base64");
          if (buf.length < 49) return;

          // Pump.fun BondingCurve layout: 8-byte discriminator + u64 virtualTokenReserves + u64 virtualSolReserves
          const quote = quoteOf(buf);
          const q = quote ? quoteInfo[quote] : { usd: solUsd, decimals: 9 };
          if (!q) {
            if (buf[48] !== 1) tradePriced.push({ mint: validMints[i], supply: readU64LE(buf, 40) / 1e6 });
            return;
          }
          const vTok = readU64LE(buf, 8) / 1e6;
          const vSol = readU64LE(buf, 16) / 10 ** q.decimals; // quote reserves (SOL or the pair token)
          const realSol = readU64LE(buf, 32) / 10 ** q.decimals;
          const complete = buf[48] === 1;
          const quoteUsd = q.usd;

          if (quoteUsd > 0 && !complete && vTok > 0 && vSol > 0) {
            const exactPriceUsd = (vSol / vTok) * quoteUsd;
            const exactMcapUsd = Math.round(exactPriceUsd * (readU64LE(buf, 40) / 1e6 || 1e9));
            // Reserves give price, market cap and liquidity exactly; % changes need the coin's age,
            // so they are left to the caller (which keeps the last real figures it has).
            prices[validMints[i]] = {
              priceUsd: exactPriceUsd,
              mcap: exactMcapUsd,
              liq: realSol > 0 ? Math.round(realSol * quoteUsd * 2) : null,
              h1: null,
              h24: null,
              onCurve: true,
              source: "pump_curve",
            };
          }
        });
      }
    }

    // Curves priced in a token with no USD quote: pump.fun's own latest trade price
    if (tradePricedAll.length > 0) {
      const got = await Promise.all(tradePricedAll.slice(0, 10).map((t) => lastTradeUsd(t.mint)));
      tradePricedAll.slice(0, 10).forEach((t, n) => {
        if (got[n] > 0 && !prices[t.mint]) {
          prices[t.mint] = { priceUsd: got[n], mcap: Math.round(got[n] * (t.supply || 1e9)), liq: null, h1: null, h24: null, onCurve: true, source: "pump_trade" };
        }
      });
    }

    return NextResponse.json({ prices });
  } catch {
    return NextResponse.json({ prices: {} });
  }
}

// pump.fun's own latest trade carries its USD price: used for curves priced in a token
// with no USD quote anywhere
// The newest real trade's USD price, from the server's shared trade store (api/tradeStore.js), so
// this costs pump.fun no extra read when a chart, the tape or the price check already has the coin
async function lastTradeUsd(mint) {
  try {
    const c = await freshTrades(mint, { prio: "line", maxAgeMs: ageFor(10000) });
    const p = Number(c?.trades?.[c.trades.length - 1]?.price || 0);
    return p > 0 ? p : 0;
  } catch {
    return 0;
  }
}

