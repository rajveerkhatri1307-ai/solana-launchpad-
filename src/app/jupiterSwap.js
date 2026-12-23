"use client";

import { REF_SHARE_BPS } from "./referral";
import { ComputeBudgetProgram, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { getTreasuryPubkey } from "./treasury";
import { Buffer } from "buffer";

// Buying and selling through Jupiter. Jupiter finds the best route across every Solana market
// (pump.fun curves, PumpSwap, Raydium, Meteora, Orca...) and, with its Ultra API, also lands
// the signed transaction on-chain. The visitor's own wallet signs every trade, so each one
// shows in that wallet's activity and the coins arrive in that wallet.
// Jupiter's Swap API builds each trade (plus the site's 0.25% fee) and the site sends it; when that
// API has no route, Jupiter Ultra builds and lands it instead.
export const SOL_MINT = "So11111111111111111111111111111111111111112";
const JUP = "https://lite-api.jup.ag";

async function jget(path) {
  const r = await fetch(JUP + path, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => null);
  if (!r.ok) {
    const err = new Error(d?.error || d?.errorMessage || `Jupiter answered ${r.status}`);
    err.status = r.status;
    err.code = d?.errorCode || "";
    throw err;
  }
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
  if (o?.priceImpactPct != null && Number.isFinite(Number(o.priceImpactPct))) return Math.abs(Number(o.priceImpactPct) * 100);
  return null;
};

const routeOf = (o) =>
  Array.from(new Set((o?.routePlan || []).map((r) => r?.swapInfo?.label).filter(Boolean))).join(" → ") || null;

// CreateCrypto's own fee on every trade: 0.25%, always in SOL, sent straight to the treasury wallet
// by a plain SOL transfer inside the same transaction (one signature). Buys: 0.25% of the SOL paid.
// Sells: 0.25% of the SOL the trade is guaranteed to return (its minimum), so never more than 0.25%.
export const SITE_FEE_BPS = 0; // spot is free (0% brokerage) at the owner's request; the fee code stays for a later change
export const NO_SELL_MSG =
  "Buying is blocked: no market can buy this coin back right now (Jupiter has no sell route), so you couldn't sell it. This happens with pump.fun coins whose curve holds no real SOL.";
const siteFee = (lamports) => (BigInt(lamports) * BigInt(SITE_FEE_BPS)) / 10000n;

const ix = (i) =>
  new TransactionInstruction({
    programId: new PublicKey(i.programId),
    keys: (i.accounts || []).map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: !!a.isSigner, isWritable: !!a.isWritable })),
    data: Buffer.from(i.data || "", "base64"),
  });

// Jupiter's compute limit was measured without the fee transfer: leave room for it
function roomierLimit(i) {
  const d = Buffer.from(i.data || "", "base64");
  if (i.programId === ComputeBudgetProgram.programId.toBase58() && d[0] === 2 && d.length >= 5) {
    return ComputeBudgetProgram.setComputeUnitLimit({ units: Math.min(1400000, d.readUInt32LE(1) + 5000) });
  }
  return ix(i);
}

// Solana refuses a transfer that leaves an account below its rent minimum (~0.00089 SOL), so while
// the treasury wallet holds less than that, small fees would make the whole trade fail. Then the fee
// is skipped (the trade still goes through). Once funded, it stays funded: remembered for the session.
const RENT_MIN = 890880n;
let treasuryFunded = false;
async function feeAllowed(connection, feeLamports) {
  if (treasuryFunded) return true;
  try {
    const bal = BigInt(await connection.getBalance(getTreasuryPubkey(), "confirmed"));
    if (bal >= RENT_MIN) treasuryFunded = true;
    return bal + feeLamports >= RENT_MIN;
  } catch {
    // Balance unknown (RPC hiccup): keep the fee. The treasury is funded, and every trade is
    // simulated before signing, so a fee that couldn't land would stop the trade, not lose it.
    return true;
  }
}

// The site fee for a trade worth `lamports` of SOL: 0.25%, or 0 while the treasury can't take it yet.
export async function siteFeeFor(connection, lamports) {
  const fee = siteFee(lamports);
  return fee > 0n && (await feeAllowed(connection, fee)) ? fee : 0n;
}

// A referrer's share of the site fee is sent only to a wallet that already exists on-chain (a
// transfer below the rent minimum to an empty account would make the whole trade fail).
const REF_OK = new Map(); // wallet -> { ok, at }
async function refAllowed(connection, addr) {
  const c = REF_OK.get(addr);
  if (c && Date.now() - c.at < 10 * 60_000) return c.ok;
  let ok = false;
  try {
    ok = BigInt(await connection.getBalance(new PublicKey(addr), "confirmed")) >= RENT_MIN;
  } catch {}
  REF_OK.set(addr, { ok, at: Date.now() });
  return ok;
}

async function buildWithFee({ quote, taker, feeLamports, refLamports = 0n, referrer = null, connection }) {
  const s = await jpost("/swap/v1/swap-instructions", {
    quoteResponse: quote,
    userPublicKey: taker,
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
    dynamicSlippage: true,
    prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1000000, priorityLevel: "high" } },
  });
  if (!s?.swapInstruction) throw new Error(s?.error || "Jupiter couldn't build this trade");
  const user = new PublicKey(taker);
  const list = [
    ...(s.computeBudgetInstructions || []).map(roomierLimit),
    ...(s.setupInstructions || []).map(ix),
    ix(s.swapInstruction),
    ...(s.cleanupInstruction ? [ix(s.cleanupInstruction)] : []),
    ...(s.otherInstructions || []).map(ix),
  ];
  if (feeLamports > 0n) {
    const toRef = referrer && refLamports > 0n && refLamports < feeLamports ? refLamports : 0n;
    list.push(SystemProgram.transfer({ fromPubkey: user, toPubkey: getTreasuryPubkey(), lamports: feeLamports - toRef }));
    if (toRef > 0n) list.push(SystemProgram.transfer({ fromPubkey: user, toPubkey: new PublicKey(referrer), lamports: toRef }));
  }
  const alts = (
    await Promise.all((s.addressLookupTableAddresses || []).map((a) => connection.getAddressLookupTable(new PublicKey(a)).then((r) => r.value)))
  ).filter(Boolean);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({ payerKey: user, recentBlockhash: blockhash, instructions: list }).compileToV0Message(alts);
  return { tx: new VersionedTransaction(msg), lastValidBlockHeight };
}

// Can `coinsRaw` of `mint` be sold back for SOL right now? Some coins can be bought but not sold
// (e.g. pump.fun "Mayhem mode" curves holding no real SOL): buying those would trap the visitor.
// "no" only when Jupiter itself says there's no route; a busy or unreachable API gives "unknown".
const SELL_CHECK = new Map(); // mint -> { v, at }
export async function sellRoute(mint, coinsRaw) {
  const c = SELL_CHECK.get(mint);
  if (c && c.v !== "unknown" && Date.now() - c.at < 60000) return c.v;
  const ask = async (path) => {
    try {
      const r = await fetch(JUP + path, { cache: "no-store", signal: AbortSignal.timeout(15000) });
      const d = await r.json().catch(() => null);
      if (Number(d?.outAmount) > 0) return "yes";
      const m = String(d?.error || d?.errorMessage || d?.errorCode || "");
      if (/no route|not tradable|could not find any route|failed to get quotes|ROUTE_NOT_FOUND|TOKEN_NOT_TRADABLE/i.test(m)) return "no";
      return "unknown";
    } catch {
      return "unknown";
    }
  };
  let v = await ask(`/swap/v1/quote?inputMint=${mint}&outputMint=${SOL_MINT}&amount=${coinsRaw}&slippageBps=150&restrictIntermediateTokens=true`);
  if (v !== "yes") {
    const u = await ask(`/ultra/v1/order?inputMint=${mint}&outputMint=${SOL_MINT}&amount=${coinsRaw}`);
    v = u === "yes" ? "yes" : v === "no" && u === "no" ? "no" : "unknown";
  }
  SELL_CHECK.set(mint, { v, at: Date.now() });
  return v;
}

// A price for `amount` (smallest units) of inputMint, the site fee included. With `taker` (the
// wallet) and `connection`, also builds the transaction for that wallet to sign.
export async function getQuote({ inputMint, outputMint, amount, taker, connection, referrer = null }) {
  const buying = inputMint === SOL_MINT;
  const total = BigInt(amount);
  const buyFee = buying ? siteFee(total) : 0n;
  const swapIn = total - buyFee;
  // The Swap API route carries the site's 0.25% fee. Only a real "no route" answer from Jupiter
  // sends the trade to Ultra (no site fee); a busy or slow answer is retried, and a trade about
  // to be signed is never moved to the fee-less route just because Jupiter was briefly busy.
  let quote = null;
  let noRoute = false;
  for (let i = 0; i < 3 && !quote && !noRoute; i++) {
    try {
      quote = await jget(`/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${swapIn}&slippageBps=150&restrictIntermediateTokens=true`);
      if (!(Number(quote?.outAmount) > 0)) {
        quote = null;
        noRoute = true;
      }
    } catch (e) {
      if (e?.code || e?.status === 400 || e?.status === 404) noRoute = true;
      else await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
  if (!quote && !noRoute && taker) throw new Error("Jupiter is busy right now. Please try again in a few seconds.");
  if (quote) {
    const sellFee = buying ? 0n : siteFee(quote.otherAmountThreshold || quote.outAmount);
    const feeLamports = buying ? buyFee : sellFee;
    // Buying: make sure the coins could be sold back; if not, refuse to build the trade
    const canSell = buying ? await sellRoute(outputMint, quote.outAmount) : "yes";
    if (canSell === "no" && taker) throw new Error(NO_SELL_MSG);
    let transaction = null;
    let fee = feeLamports;
    let refFee = 0n;
    let refTo = null;
    if (taker && connection) {
      if (fee > 0n && !(await feeAllowed(connection, fee))) fee = 0n;
      // The referrer's part of the 0.25% (never the trader's own wallet or the treasury)
      if (fee > 0n && referrer && referrer !== taker && referrer !== getTreasuryPubkey().toBase58() && (await refAllowed(connection, referrer))) {
        refFee = (fee * BigInt(REF_SHARE_BPS)) / BigInt(SITE_FEE_BPS);
        refTo = refFee > 0n ? referrer : null;
      }
      transaction = (await buildWithFee({ quote, taker, feeLamports: fee, refLamports: refFee, referrer: refTo, connection })).tx;
    }
    return {
      via: "swap",
      inAmount: String(total),
      outAmount: String(BigInt(quote.outAmount) - sellFee),
      minOut: String(BigInt(quote.otherAmountThreshold || quote.outAmount) - sellFee),
      slippageBps: Number(quote.slippageBps || 150),
      priceImpact: pct(quote),
      feeBps: 0,
      siteFeeLamports: String(fee),
      refFeeLamports: String(refFee),
      referrer: refTo,
      noSellRoute: canSell === "no",
      route: routeOf(quote),
      transaction,
      requestId: null,
    };
  }

  // Fallback when the Swap API has no route: Jupiter Ultra (lands the trade itself). Ultra only
  // accepts integrator fees of 0.5% or more, so these rare trades carry no site fee.
  const q = new URLSearchParams({ inputMint, outputMint, amount: String(total) });
  if (taker) q.set("taker", taker);
  const o = await jget(`/ultra/v1/order?${q}`);
  if (taker && o?.errorMessage) throw new Error(o.errorMessage);
  const ultraSell = buying && Number(o?.outAmount) > 0 ? await sellRoute(outputMint, o.outAmount) : "yes";
  if (ultraSell === "no" && taker) throw new Error(NO_SELL_MSG);
  if (!(Number(o?.outAmount) > 0) || (taker && !o.transaction)) throw new Error("Jupiter found no route for this coin right now");
  return {
    via: "ultra",
    inAmount: String(o.inAmount),
    outAmount: String(o.outAmount),
    minOut: String(o.otherAmountThreshold || o.outAmount),
    slippageBps: Number(o.slippageBps || 0),
    priceImpact: pct(o),
    feeBps: Number(o.feeBps || 0),
    siteFeeLamports: "0",
    noSellRoute: ultraSell === "no",
    route: routeOf(o),
    transaction: o.transaction || null,
    requestId: o.requestId,
    gasless: !!o.gasless,
  };
}

// A coin's decimals from Jupiter's token list (used when the RPC can't be asked)
export async function jupDecimals(mint) {
  const d = await jget(`/tokens/v2/search?query=${mint}`);
  const t = (Array.isArray(d) ? d : []).find((x) => x?.id === mint || x?.address === mint);
  return Number.isInteger(t?.decimals) ? t.decimals : null;
}

// Reads a wallet error in plain words
export function plain(e) {
  const m = String(e?.message || e || "");
  if (/reject|denied|cancel/i.test(m)) return "You cancelled the trade in your wallet.";
  if (/insufficient|0x1\b|Attempt to debit/i.test(m)) return "Not enough SOL in your wallet for this trade and its network fee.";
  if (/slippage|0x1771|6001|exceeds desired slippage/i.test(m)) return "The price moved too much while trading. Nothing was spent; try again.";
  if (/blockhash|expired/i.test(m)) return "The trade took too long and expired. Nothing was spent; try again.";
  return m.slice(0, 180) || "The trade failed.";
}

// Simulates a transaction, then has the wallet sign it. A failed simulation stops it before the
// wallet is asked; an RPC that can't simulate doesn't. Returns the signed bytes.
export async function checkAndSign({ tx, wallet, connection, onStep = () => {} }) {
  onStep("Checking the transaction…");
  try {
    const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "processed" });
    if (sim?.value?.err) {
      const logs = (sim.value.logs || []).join(" ");
      throw new Error(/insufficient|Attempt to debit/i.test(logs) ? "Attempt to debit: insufficient funds" : `Simulation failed: ${JSON.stringify(sim.value.err)} ${logs.slice(-160)}`);
    }
  } catch (e) {
    if (/Simulation failed|insufficient|Attempt to debit/i.test(String(e?.message))) throw new Error(plain(e));
  }
  onStep("Approve in your wallet…");
  try {
    return Buffer.from((await wallet.signTransaction(tx)).serialize());
  } catch (e) {
    throw new Error(plain(e));
  }
}
export const toTx = (b64) => VersionedTransaction.deserialize(Buffer.from(b64, "base64"));

// Simulates, has the wallet sign, then sends: Ultra trades go to Jupiter, which lands them;
// Swap API trades are sent by the site (resent every 2 s until confirmed, up to 60 s).
// onStep(text) reports progress. Returns { signature, inAmount, outAmount }.
export async function executeTrade({ quote, wallet, connection, onStep = () => {} }) {
  if (!quote?.transaction) throw new Error("No trade to sign");
  const tx = typeof quote.transaction === "string" ? toTx(quote.transaction) : quote.transaction;
  const raw = await checkAndSign({ tx, wallet, connection, onStep });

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
    const list = [t, ...savedTrades(wallet)].slice(0, 300);
    localStorage.setItem(KEY(wallet), JSON.stringify(list));
  } catch {}
}
