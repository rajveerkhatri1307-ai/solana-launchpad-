import { REF_SHARE_BPS, SITE_FEE_BPS } from "./siteFees";
import { testRun, judge } from "./tradeGuard";
import { sendEverywhere } from "./rpcFallback";
import { ComputeBudgetProgram, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { getTreasuryPubkey } from "./treasury";
import { Buffer } from "buffer";

// Buying and selling through Jupiter. Jupiter finds the best route across every Solana market
// (pump.fun curves, PumpSwap, Raydium, Meteora, Orca...) and, with its Ultra API, also lands
// the signed transaction on-chain. The visitor's own wallet signs every trade, so each one
// shows in that wallet's activity and the coins arrive in that wallet.
// Jupiter's Swap API builds each trade (plus the site's 0.25% fee) and the site sends it; when that
// API has no route, Jupiter Ultra builds and lands it instead.
// (No "use client" here: the server's trade robot, api/tradeBot.js, builds and test-runs trades with this very code.)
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
export { SITE_FEE_BPS }; // siteFees.js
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

// Deposits back in the same trade (no new cost, only SOL the wallet would otherwise leave locked):
// - a multi-step route (SOL > USDC > coin) opens an account in the wallet for each in-between coin and
//   leaves it empty, locking ~0.00075 SOL each; those that didn't exist before the trade are closed at its end.
// - selling the whole balance closes the coin's own account too, so its deposit comes back.
// A close is only added where the account ends empty; if Solana's test run says otherwise the trade is
// built again without the closes (never fails because of them).
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const TOKEN_PROGRAMS = new Set(["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]);
const closeIx = (account, owner, programId) =>
  new TransactionInstruction({
    programId: new PublicKey(programId),
    keys: [
      { pubkey: account, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ],
    data: Buffer.from([9]), // CloseAccount (same for Token and Token-2022)
  });
async function depositCloses({ s, quote, user, connection, sellAll }) {
  const out = [];
  try {
    const skip = new Set([SOL_MINT, quote.inputMint, quote.outputMint]);
    const mids = (s.setupInstructions || [])
      .filter((i) => i.programId === ATA_PROGRAM && i.accounts?.length >= 6 && i.accounts[2].pubkey === user.toBase58() && !skip.has(i.accounts[3].pubkey) && TOKEN_PROGRAMS.has(i.accounts[5].pubkey))
      .map((i) => ({ acct: new PublicKey(i.accounts[1].pubkey), prog: i.accounts[5].pubkey }));
    if (mids.length) {
      const pre = await connection.getMultipleAccountsInfo(mids.map((m) => m.acct), "confirmed");
      mids.forEach((m, k) => !pre[k] && out.push(closeIx(m.acct, user, m.prog))); // opened by this trade: empty again at its end
    }
    if (sellAll && quote.inputMint !== SOL_MINT) {
      const info = await connection.getAccountInfo(new PublicKey(quote.inputMint), "confirmed");
      const prog = info?.owner?.toBase58();
      if (TOKEN_PROGRAMS.has(prog)) {
        const [ata] = PublicKey.findProgramAddressSync([user.toBuffer(), new PublicKey(prog).toBuffer(), new PublicKey(quote.inputMint).toBuffer()], new PublicKey(ATA_PROGRAM));
        out.push(closeIx(ata, user, prog));
      }
    }
  } catch {
    return [];
  }
  return out;
}

// The "go faster" (priority) fee: Jupiter's "high" estimate, never more than 0.2% of the trade
// (0.00015 SOL at least, 0.001 SOL at most), so a small order isn't charged a big order's rush fee.
const rushCap = (quote) => {
  const solSide = BigInt(quote.inputMint === SOL_MINT ? quote.inAmount || 0 : quote.outAmount || 0);
  const cap = Number(solSide / 500n);
  return Math.max(150000, Math.min(1000000, cap));
};

async function buildWithFee({ quote, taker, feeLamports, refLamports = 0n, referrer = null, connection, sellAll = false, closes = true }) {
  const s = await jpost("/swap/v1/swap-instructions", {
    quoteResponse: quote,
    userPublicKey: taker,
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
    dynamicSlippage: true,
    prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: rushCap(quote), priorityLevel: "high" } },
  });
  if (!s?.swapInstruction) throw new Error(s?.error || "Jupiter couldn't build this trade");
  const user = new PublicKey(taker);
  const back = closes ? await depositCloses({ s, quote, user, connection, sellAll }) : [];
  const list = [
    ...(s.computeBudgetInstructions || []).map(roomierLimit),
    ...(s.setupInstructions || []).map(ix),
    ix(s.swapInstruction),
    ...(s.cleanupInstruction ? [ix(s.cleanupInstruction)] : []),
    ...(s.otherInstructions || []).map(ix),
    ...back,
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
  const tx = new VersionedTransaction(msg);
  if (back.length) {
    // the closes must never be why a trade fails: if Solana's test run refuses it, build it without them
    const v = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "processed" }).then((r) => r?.value).catch(() => null);
    if (!v || v.err) return buildWithFee({ quote, taker, feeLamports, refLamports, referrer, connection, sellAll, closes: false });
  }
  return { tx, lastValidBlockHeight, depositsBack: back.length };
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
export async function getQuote({ inputMint, outputMint, amount, taker, connection, referrer = null, sellAll = false }) {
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
    let depositsBack = 0;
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
      const built = await buildWithFee({ quote, taker, feeLamports: fee, refLamports: refFee, referrer: refTo, connection, sellAll });
      transaction = built.tx;
      depositsBack = built.depositsBack || 0;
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
      sellBack: canSell, // "yes" | "no" | "unknown"
      route: routeOf(quote),
      transaction,
      depositsBack, // accounts this trade closes again, each giving its ~0.00075 SOL deposit back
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
  if (/trade robot|nothing was (sent|signed|spent)/i.test(m)) return m;
  if (/slippage|0x1771|6001|exceeds desired slippage/i.test(m)) return "The price moved too much while trading. Nothing was spent; try again.";
  if (/blockhash|expired/i.test(m)) return "The trade took too long and expired. Nothing was spent; try again.";
  return m.slice(0, 180) || "The trade failed.";
}

// Solana's test run of a finished transaction (tradeGuard.js). Throws, in plain words, when it would fail or
// when it wouldn't do what the visitor reviewed (expect: { side, mint, inRaw, minOut }); returns the run, or
// null when this RPC server can't try it.
export async function tryOut({ tx, owner, connection, expect = null }) {
  const run = await testRun({ tx, owner, mint: expect?.mint || null, connection });
  if (run && !run.ok) {
    const text = plain(/insufficient|Attempt to debit/i.test(run.logs) ? "Attempt to debit: insufficient funds" : `Simulation failed: ${run.err} ${run.logs.slice(-160)}`);
    throw Object.assign(new Error(text), { moved: /moved too much/i.test(text) }); // moved: a fresh price is worth another try
  }
  const wrong = run && expect ? judge(run, expect) : null;
  if (wrong) throw new Error(wrong);
  return run;
}

// Test-runs a transaction, then has the wallet sign it. A failed or surprising test run stops it before the
// wallet is asked; an RPC that can't try it doesn't. Returns the signed bytes.
export async function checkAndSign({ tx, wallet, connection, onStep = () => {}, expect = null, onRun = () => {} }) {
  onStep("Test run on Solana…");
  onRun(await tryOut({ tx, owner: wallet.publicKey, connection, expect }));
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
// onStep(text) reports progress; beforeSend() may still stop a signed trade (it throws, nothing is sent);
// onSent(signature) is told the moment it is on its way; known(signature) may answer first with what the trade robot
// saw ({ state, why }), when the visitor's own Solana server is slow. Returns { signature, inAmount, outAmount }.
export async function executeTrade({ quote, wallet, connection, onStep = () => {}, expect = null, onRun, beforeSend = null, onSent = () => {}, known = null }) {
  if (!quote?.transaction) throw new Error("No trade to sign");
  const tx = typeof quote.transaction === "string" ? toTx(quote.transaction) : quote.transaction;
  const raw = await checkAndSign({ tx, wallet, connection, onStep, expect, onRun });
  if (beforeSend) await beforeSend();

  if (quote.via === "ultra") {
    onStep("Sending through Jupiter…");
    const r = await jpost("/ultra/v1/execute", { signedTransaction: raw.toString("base64"), requestId: quote.requestId });
    if (r?.status !== "Success") throw new Error(plain(r?.error || r?.errorMessage || `Trade failed (${r?.code ?? "unknown"})`));
    onSent(r.signature);
    return { signature: r.signature, inAmount: r.inputAmountResult || quote.inAmount, outAmount: r.outputAmountResult || quote.outAmount };
  }

  onStep("Sending…");
  // to every Solana server at once (rpcFallback.js): one slow or refusing server no longer holds a trade back
  const signature = await sendEverywhere(connection, raw);
  onSent(signature);
  onStep("Confirming on Solana…");
  const until = Date.now() + 60000;
  for (let i = 0; Date.now() < until; i++) {
    const k = known?.(signature);
    if (k?.state === "landed") return { signature, inAmount: quote.inAmount, outAmount: quote.outAmount };
    if (k?.state === "failed") throw new Error(k.why);
    const st = (await connection.getSignatureStatuses([signature]).catch(() => null))?.value?.[0];
    if (st?.err) throw new Error(plain(JSON.stringify(st.err)));
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
      return { signature, inAmount: quote.inAmount, outAmount: quote.outAmount };
    }
    if (i % 2) sendEverywhere(connection, raw).catch(() => {});
    await new Promise((r) => setTimeout(r, 1000));
  }
  const late = new Error("Solana hasn't confirmed this trade yet. The trade robot keeps watching it and tells you here what happened; please don't send it again until then.");
  late.pending = signature;
  throw late;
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
    const kept = savedTrades(wallet);
    if (!t.exact && kept.some((x) => x.exact && x.signature === t.signature)) return; // the chain's own figures are already in
    const list = [t, ...kept.filter((x) => x.signature !== t.signature)].slice(0, 300);
    localStorage.setItem(KEY(wallet), JSON.stringify(list));
  } catch {}
}
/** Puts the exact figures read from the chain into a saved trade */
export function updateTrade(wallet, signature, patch) {
  try {
    const list = savedTrades(wallet);
    if (!list.some((x) => x.signature === signature)) return false;
    localStorage.setItem(KEY(wallet), JSON.stringify(list.map((x) => (x.signature === signature ? { ...x, ...patch } : x))));
    return true;
  } catch {
    return false;
  }
}
