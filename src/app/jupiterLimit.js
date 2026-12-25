import { ComputeBudgetProgram, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { checkAndSign, plain, toTx, siteFeeFor, SOL_MINT } from "./jupiterSwap";
import { getTreasuryPubkey } from "./treasury";
import { Buffer } from "buffer";

// Limit orders through Jupiter's Trigger API. The order sits in Jupiter's on-chain limit-order
// program; Jupiter fills it when the market reaches the price (with 0 slippage) and the coins or
// SOL arrive in the visitor's wallet. Jupiter charges 0.1% when an order fills. Orders need to
// be worth at least $5 (Jupiter's minimum). The wallet signs both placing and cancelling.
// CreateCrypto's 0.25% is a SOL transfer to the treasury added to the order transaction itself
// (buys: 0.25% of the SOL put in; sells: 0.25% of the SOL asked for), paid when the order is
// placed. Jupiter's own fee option can't be used: it pays the fee in the coin received, into a
// Jupiter referral token account that has to exist for every coin.
const JUP = "https://lite-api.jup.ag/trigger/v1";
export const MIN_ORDER_USD = 5;

async function call(path, body) {
  const r = await fetch(JUP + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok || d?.error) {
    const m = String(d?.error || d?.message || `Jupiter answered ${r.status}`);
    throw new Error(/at least 5 USD/i.test(m) ? "Limit orders must be worth at least $5." : /Too many/i.test(m) ? "Jupiter is busy; try again in a few seconds." : m.replace(/^Invalid create order request:\s*/i, ""));
  }
  return d;
}

async function confirmOwn(raw, connection, onStep) {
  const signature = await connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 });
  onStep("Confirming on Solana…");
  const until = Date.now() + 60000;
  while (Date.now() < until) {
    const st = (await connection.getSignatureStatuses([signature]).catch(() => null))?.value?.[0];
    if (st?.err) throw new Error(`The order failed on Solana: ${JSON.stringify(st.err)}`);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return signature;
    await connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("The order wasn't confirmed in time. Check Open orders before trying again.");
}

// ownSend: the site also sends the same signed transaction itself, at the same time as Jupiter
// (one signature, so it can only ever land once); whichever confirms first wins.
async function submit({ tx, requestId, wallet, connection, onStep, ownSend = false, expect = null }) {
  const raw = await checkAndSign({ tx, wallet, connection, onStep, expect });
  onStep("Sending…");
  const viaJup = call("/execute", { signedTransaction: raw.toString("base64"), requestId }).then((r) => {
    if (r?.status && r.status !== "Success") throw new Error(plain(r?.error || `Failed (${r?.code ?? "unknown"})`));
    if (!r?.signature) throw new Error("Jupiter didn't confirm the order");
    return r.signature;
  });
  if (!ownSend) return viaJup;
  const own = confirmOwn(raw, connection, onStep);
  try {
    return await Promise.any([viaJup, own]);
  } catch {
    return own; // both failed: report the site's own error (from Solana itself)
  }
}

// Adds the site fee transfer to Jupiter's order transaction, with room for it in the compute limit.
async function withSiteFee(tx, payer, feeLamports, connection) {
  const alts = [];
  for (const l of tx.message.addressTableLookups || []) {
    const t = (await connection.getAddressLookupTable(l.accountKey)).value;
    if (!t) throw new Error("Couldn't add the fee to this order");
    alts.push(t);
  }
  const msg = TransactionMessage.decompile(tx.message, { addressLookupTableAccounts: alts });
  const ixs = msg.instructions.map((ix) =>
    ix.programId.equals(ComputeBudgetProgram.programId) && ix.data[0] === 2
      ? ComputeBudgetProgram.setComputeUnitLimit({ units: Buffer.from(ix.data).readUInt32LE(1) + 1000 })
      : ix
  );
  ixs.push(SystemProgram.transfer({ fromPubkey: payer, toPubkey: getTreasuryPubkey(), lamports: feeLamports }));
  return new VersionedTransaction(
    new TransactionMessage({ payerKey: msg.payerKey, recentBlockhash: msg.recentBlockhash, instructions: ixs }).compileToV0Message(alts)
  );
}

// makingAmount: what the wallet puts in (smallest units of inputMint); takingAmount: what it
// wants back (smallest units of outputMint). expiredAt: unix seconds, or null for no expiry.
// Returns { order, signature, siteFeeLamports }.
export async function buildLimitOrder({ inputMint, outputMint, makingAmount, takingAmount, expiredAt, maker, payerKey, connection }) {
  const params = { makingAmount: String(makingAmount), takingAmount: String(takingAmount) };
  if (expiredAt) params.expiredAt = String(expiredAt);
  const solSide = inputMint === SOL_MINT ? makingAmount : outputMint === SOL_MINT ? takingAmount : 0;
  const [d, fee] = await Promise.all([
    call("/createOrder", { inputMint, outputMint, maker, payer: maker, params, computeUnitPrice: "auto", wrapAndUnwrapSol: true }),
    solSide ? siteFeeFor(connection, solSide) : Promise.resolve(0n),
  ]);
  if (!d?.transaction) throw new Error("Jupiter couldn't build this order");
  let tx = toTx(d.transaction);
  if (fee > 0n) tx = await withSiteFee(tx, payerKey, fee, connection);
  return { tx, requestId: d.requestId, order: d.order, fee };
}

export async function placeLimitOrder({ inputMint, outputMint, makingAmount, takingAmount, expiredAt, wallet, connection, onStep = () => {} }) {
  onStep("Building the order with Jupiter…");
  const b = await buildLimitOrder({ inputMint, outputMint, makingAmount, takingAmount, expiredAt, maker: wallet.publicKey.toBase58(), payerKey: wallet.publicKey, connection });
  const signature = await submit({ tx: b.tx, requestId: b.requestId, wallet, connection, onStep, ownSend: b.fee > 0n, expect: { side: inputMint === SOL_MINT ? "buy" : "sell", mint: inputMint === SOL_MINT ? null : inputMint, inRaw: makingAmount } });
  return { order: b.order, signature, siteFeeLamports: b.fee };
}

export async function cancelLimitOrder({ order, wallet, connection, onStep = () => {} }) {
  onStep("Building the cancel with Jupiter…");
  const d = await call("/cancelOrder", { maker: wallet.publicKey.toBase58(), computeUnitPrice: "auto", order });
  if (!d?.transaction) throw new Error("Jupiter couldn't cancel this order");
  return submit({ tx: toTx(d.transaction), requestId: d.requestId, wallet, connection, onStep });
}

// Orders that are over (filled, cancelled, expired), newest first, with what each one really gave
export async function pastLimitOrders(user) {
  const d = await call(`/getTriggerOrders?user=${user}&orderStatus=history`);
  return Array.isArray(d?.orders) ? d.orders : [];
}

// The wallet's open orders (Jupiter returns amounts both raw and in whole coins)
export async function openLimitOrders(user) {
  const d = await call(`/getTriggerOrders?user=${user}&orderStatus=active`);
  return Array.isArray(d?.orders) ? d.orders : [];
}
