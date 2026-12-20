"use client";

import { VersionedTransaction } from "@solana/web3.js";
import { Buffer } from "buffer";

// Buying and selling through Jupiter. Jupiter finds the best route across every Solana market
// (pump.fun curves, PumpSwap, Raydium, Meteora, Orca...) and, with its Ultra API, also lands
// the signed transaction on-chain. The visitor's own wallet signs every trade, so each one
// shows in that wallet's activity and the coins arrive in that wallet.
// If Ultra can't build a trade, Jupiter's Swap API builds it and the site sends it.
export const SOL_MINT = "So11111111111111111111111111111111111111112";
const JUP = "https://lite-api.jup.ag";

async function jget(path) {
  const r = await fetch(JUP + path, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || d?.errorMessage || `Jupiter answered ${r.status}`);
  return d;
}
async function jpost(path, body) {
  const r = await fetch(JUP + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || d?.errorMessage || `Jupiter answered ${r.status}`);
  return d;
}

const pct = (o) => {
  if (o?.priceImpact != null && Number.isFinite(Number(o.priceImpact))) return Math.abs(Number(o.priceImpact));
  if (o?.priceImpactPct != null && Number.isFinite(Number(o.priceImpactPct))) return Math.abs(Number(o.priceImpactPct) * 100);
  return null;
};

const routeOf = (o) =>
  Array.from(new Set((o?.routePlan || []).map((r) => r?.swapInfo?.label).filter(Boolean))).join(" → ") || null;

// A price for `amount` (smallest units) of inputMint. With `taker` (the wallet), Ultra also builds
// the transaction for that wallet.
export async function getQuote({ inputMint, outputMint, amount, taker }) {
  const q = new URLSearchParams({ inputMint, outputMint, amount: String(amount) });
  if (taker) q.set("taker", taker);
  try {
    const o = await jget(`/ultra/v1/order?${q}`);
    if (o?.outAmount && Number(o.outAmount) > 0 && (!taker || o.transaction)) {
      return {
        via: "ultra",
        inAmount: String(o.inAmount),
        outAmount: String(o.outAmount),
        minOut: String(o.otherAmountThreshold || o.outAmount),
        slippageBps: Number(o.slippageBps || 0),
        priceImpact: pct(o),
        feeBps: Number(o.feeBps || 0),
        route: routeOf(o),
        transaction: o.transaction || null,
        requestId: o.requestId,
        gasless: !!o.gasless,
      };
    }
    if (taker && o?.errorMessage) throw new Error(o.errorMessage);
  } catch (e) {
    // The wallet can't afford it: the Swap API would say the same, so stop here
    if (!taker || /insufficient/i.test(String(e?.message))) throw e;
  }
  // Fallback: Jupiter's Swap API (the site sends the signed transaction itself)
  const quote = await jget(`/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=150&restrictIntermediateTokens=true`);
  if (!(Number(quote?.outAmount) > 0)) throw new Error("Jupiter found no route for this coin right now");
  let transaction = null;
  if (taker) {
    const s = await jpost("/swap/v1/swap", {
      quoteResponse: quote,
      userPublicKey: taker,
      dynamicComputeUnitLimit: true,
      dynamicSlippage: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1000000, priorityLevel: "high" } },
    });
    transaction = s?.swapTransaction || null;
    if (!transaction) throw new Error("Jupiter couldn't build this trade");
  }
  return {
    via: "swap",
    inAmount: String(quote.inAmount),
    outAmount: String(quote.outAmount),
    minOut: String(quote.otherAmountThreshold || quote.outAmount),
    slippageBps: Number(quote.slippageBps || 150),
    priceImpact: pct(quote),
    feeBps: 0,
    route: routeOf(quote),
    transaction,
    requestId: null,
  };
}

// A coin's decimals from Jupiter's token list (used when the RPC can't be asked)
export async function jupDecimals(mint) {
  const d = await jget(`/tokens/v2/search?query=${mint}`);
  const t = (Array.isArray(d) ? d : []).find((x) => x?.id === mint || x?.address === mint);
  return Number.isInteger(t?.decimals) ? t.decimals : null;
}

// Reads a wallet error in plain words
function plain(e) {
  const m = String(e?.message || e || "");
  if (/reject|denied|cancel/i.test(m)) return "You cancelled the trade in your wallet.";
  if (/insufficient|0x1\b|Attempt to debit/i.test(m)) return "Not enough SOL in your wallet for this trade and its network fee.";
  if (/slippage|0x1771|6001|exceeds desired slippage/i.test(m)) return "The price moved too much while trading. Nothing was spent; try again.";
  if (/blockhash|expired/i.test(m)) return "The trade took too long and expired. Nothing was spent; try again.";
  return m.slice(0, 180) || "The trade failed.";
}

// Simulates, has the wallet sign, then sends: Ultra trades go to Jupiter, which lands them;
// Swap API trades are sent by the site (resent every 2 s until confirmed, up to 60 s).
// onStep(text) reports progress. Returns { signature, inAmount, outAmount }.
export async function executeTrade({ quote, wallet, connection, onStep = () => {} }) {
  if (!quote?.transaction) throw new Error("No trade to sign");
  const tx = VersionedTransaction.deserialize(Buffer.from(quote.transaction, "base64"));

  onStep("Checking the trade…");
  try {
    const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "processed" });
    if (sim?.value?.err) {
      const logs = (sim.value.logs || []).join(" ");
      throw new Error(/insufficient|Attempt to debit/i.test(logs) ? "Attempt to debit: insufficient funds" : `Simulation failed: ${JSON.stringify(sim.value.err)} ${logs.slice(-160)}`);
    }
  } catch (e) {
    // An RPC that can't simulate doesn't block the trade; a failed simulation does
    if (/Simulation failed|insufficient|Attempt to debit/i.test(String(e?.message))) throw new Error(plain(e));
  }

  onStep("Approve the trade in your wallet…");
  let signed;
  try {
    signed = await wallet.signTransaction(tx);
  } catch (e) {
    throw new Error(plain(e));
  }
  const raw = Buffer.from(signed.serialize());

  if (quote.via === "ultra") {
    onStep("Sending through Jupiter…");
    const r = await jpost("/ultra/v1/execute", { signedTransaction: raw.toString("base64"), requestId: quote.requestId });
    if (r?.status !== "Success") throw new Error(plain(r?.error || r?.errorMessage || `Trade failed (${r?.code ?? "unknown"})`));
    return { signature: r.signature, inAmount: r.inputAmountResult || quote.inAmount, outAmount: r.outputAmountResult || quote.outAmount };
  }

  onStep("Sending…");
  const signature = await connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 });
  onStep("Confirming on Solana…");
  const until = Date.now() + 60000;
  while (Date.now() < until) {
    const st = (await connection.getSignatureStatuses([signature]).catch(() => null))?.value?.[0];
    if (st?.err) throw new Error(plain(JSON.stringify(st.err)));
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
      return { signature, inAmount: quote.inAmount, outAmount: quote.outAmount };
    }
    connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("The trade wasn't confirmed within a minute. Check your wallet's activity before trying again.");
}

// Trades made on this device, per wallet (newest first, at most 50)
const KEY = (w) => `pr_trades_v1:${w}`;
export function savedTrades(wallet) {
  try {
    return JSON.parse(localStorage.getItem(KEY(wallet)) || "[]");
  } catch {
    return [];
  }
}
export function saveTrade(wallet, t) {
  try {
    const list = [t, ...savedTrades(wallet)].slice(0, 50);
    localStorage.setItem(KEY(wallet), JSON.stringify(list));
  } catch {}
}
