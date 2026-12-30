import { NextResponse } from "next/server";
import { failedOf } from "../coinSafety";
import { getSolUsd } from "../solUsd";
import { PublicKey } from "@solana/web3.js";
import { freshTrades, ageFor } from "../tradeStore";
import { curveQuotes, robotPrice } from "../priceBot";
import { peekCurve, noCurve } from "../curveState";
import { bodyJson } from "../reqBody";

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
    const body = await bodyJson(request);
    const mints = Array.isArray(body?.mints)
      ? body.mints.filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(m))).slice(0, 30)
      : [];
    if (mints.length === 0) {
      return NextResponse.json({ prices: {} });
    }

    const dexBase = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
    const prices = {};

    // 1. Coins still on a SOL bonding curve: the curve account on-chain is the market. The price robot
    //    reads them every 2.5 s while they're on screen (one read for every visitor); DexScreener lists
    //    such curves too but can be minutes behind, so its figure never replaces the on-chain one.
    const exact = await curveQuotes(mints).catch(() => ({}));
    for (const [m, q] of Object.entries(exact)) {
      prices[m] = { priceUsd: q.priceUsd, mcap: q.mcap, liq: q.liq, h1: null, h24: null, onCurve: true, source: "pump_curve", ...(q.pda ? { pda: q.pda } : {}), ...(q.slot ? { slot: q.slot } : {}) };
    }
    // a coin DexScreener just said it has no pool for (another launchpad's new coin): the price robot's own
    // recent figure (Jupiter / real trades), without asking DexScreener again
    const fromRobot = (m, q) => {
      prices[m] = { priceUsd: q.price, ...(q.mcap > 0 ? { mcap: q.mcap } : {}), h1: null, h24: null, source: "robot" };
    };
    for (const m of mints) {
      const q = !prices[m] && robotPrice(m, { knownNone: true });
      if (q) fromRobot(m, q);
    }
    const rest = mints.filter((m) => !prices[m]);

    // 2. DexScreener for everything else (graduated PumpSwap / Raydium / Meteora pools)
    const [dexRes] = await Promise.allSettled([
      rest.length ? fetch(`${dexBase}/${rest.join(",")}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null),
    ]);

    const tradePricedAll = [];
    const solUsd = await getSolUsd();

    if (dexRes.status === "fulfilled" && Array.isArray(dexRes.value?.pairs)) {
      dexRes.value.pairs.forEach((p) => {
        if (p.chainId !== "solana") return;
        const mint = p.baseToken?.address;
        if (!rest.includes(mint)) return;
        // a finished bonding curve keeps its frozen pre-graduation price on DexScreener
        if (p.dexId === "pumpfun" && peekCurve(mint)?.complete) return;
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
            // the coin's bonding curve is finished (graduated): it is never asked for its curve again soon
            ...(peekCurve(mint)?.complete ? { curveDone: true } : {}),
          };
        }
      });
    }

    // 3. Curves priced in another token (not SOL), or not read yet: exact on-chain reserves via Solana RPC
    //    (coins known to have no curve, or a SOL curve the robot already read, are not asked again)
    const curveMints = mints.filter((m) => {
      if (prices[m] || noCurve(m)) return false;
      const st = peekCurve(m);
      return !st || (!st.complete && st.solQuote === false);
    });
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
        // sits at bytes 83..115 of the curve account (all zeros = SOL; byte 82 is another flag). Price those with the
        // quote token's own USD price and decimals; with no real quote price, no price at all.
        const quoteOf = (buf) => {
          if (buf.length < 115) return null;
          const key = buf.subarray(83, 115);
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

    // nothing else answered for a coin: the robot's recent price, if its sources agree or it has only one
    for (const m of mints) {
      const q = !prices[m] && robotPrice(m);
      if (q) fromRobot(m, q);
    }

    // SOL/USD the curve prices were computed with: the browser prices the curves it follows live with it
    const curveSol = Object.values(exact).find((q) => q.sol > 0)?.sol;
    // coins asked for that the safety robot or the sell guard failed: the browser hides them within the second
    const bad = failedOf(mints);
    return NextResponse.json({ prices, solUsd: curveSol || (solUsd > 0 ? solUsd : null), ...(Object.keys(bad).length ? { bad } : {}) });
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

