"use client";

import { checkAndSign, plain, toTx } from "./jupiterSwap";

// Limit orders through Jupiter's Trigger API. The order sits in Jupiter's on-chain limit-order
// program; Jupiter fills it when the market reaches the price (with 0 slippage) and the coins or
// SOL arrive in the visitor's wallet. Jupiter charges 0.1% when an order fills. Orders need to
// be worth at least $5 (Jupiter's minimum). The wallet signs both placing and cancelling.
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

async function submit({ b64, requestId, wallet, connection, onStep }) {
  const raw = await checkAndSign({ tx: toTx(b64), wallet, connection, onStep });
  onStep("Sending through Jupiter…");
  const r = await call("/execute", { signedTransaction: raw.toString("base64"), requestId });
  if (r?.status && r.status !== "Success") throw new Error(plain(r?.error || `Failed (${r?.code ?? "unknown"})`));
  return r?.signature;
}

// makingAmount: what the wallet puts in (smallest units of inputMint); takingAmount: what it
// wants back (smallest units of outputMint). expiredAt: unix seconds, or null for no expiry.
export async function placeLimitOrder({ inputMint, outputMint, makingAmount, takingAmount, expiredAt, wallet, connection, onStep = () => {} }) {
  const maker = wallet.publicKey.toBase58();
  onStep("Building the order with Jupiter…");
  const params = { makingAmount: String(makingAmount), takingAmount: String(takingAmount) };
  if (expiredAt) params.expiredAt = String(expiredAt);
  const d = await call("/createOrder", { inputMint, outputMint, maker, payer: maker, params, computeUnitPrice: "auto", wrapAndUnwrapSol: true });
  if (!d?.transaction) throw new Error("Jupiter couldn't build this order");
  const signature = await submit({ b64: d.transaction, requestId: d.requestId, wallet, connection, onStep });
  return { order: d.order, signature };
}

export async function cancelLimitOrder({ order, wallet, connection, onStep = () => {} }) {
  onStep("Building the cancel with Jupiter…");
  const d = await call("/cancelOrder", { maker: wallet.publicKey.toBase58(), computeUnitPrice: "auto", order });
  if (!d?.transaction) throw new Error("Jupiter couldn't cancel this order");
  return submit({ b64: d.transaction, requestId: d.requestId, wallet, connection, onStep });
}

// The wallet's open orders (Jupiter returns amounts both raw and in whole coins)
export async function openLimitOrders(user) {
  const d = await call(`/getTriggerOrders?user=${user}&orderStatus=active`);
  return Array.isArray(d?.orders) ? d.orders : [];
}
