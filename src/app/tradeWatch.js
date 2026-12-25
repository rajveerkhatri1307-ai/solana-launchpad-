"use client";

// The browser's end of the trade robot (api/tradeBot.js). Every trade that was sent is followed until Solana has it (or
// never can), also when the box, the page or the browser was closed meanwhile; then the exact amounts read from the chain
// replace the estimates everywhere (success screen, My trades, profit and loss). Limit orders are watched the same way:
// when Jupiter fills one, the site says so. Kept on this device only: `pr_trade_open_v1`, `pr_limit_open_v1`.
import { saveTrade, updateTrade, SOL_MINT } from "./jupiterSwap";
import { pastLimitOrders, openLimitOrders } from "./jupiterLimit";

const OPEN = "pr_trade_open_v1"; // [{ sig, owner, mint, symbol, side, spent, got, solUsd, t }]
const LIMITS = "pr_limit_open_v1"; // [{ order, owner, mint, symbol, side, sig, t }]
const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k) || "[]");
  } catch {
    return [];
  }
};
const write = (k, l) => {
  try {
    localStorage.setItem(k, JSON.stringify(l.slice(0, 40)));
  } catch {}
};
const tell = (type, detail) => window.dispatchEvent(new CustomEvent(type, { detail }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ask = (url, opts) => fetch(url, { cache: "no-store", signal: AbortSignal.timeout(9000), ...opts }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

export const anythingOpen = () => typeof window !== "undefined" && (read(OPEN).length > 0 || read(LIMITS).length > 0);

/* ---------- market trades ---------- */
const RESULT = new Map(); // signature -> what became of it
export const tradeResult = (sig) => RESULT.get(sig) || null;
// Trades whose own box is still open and tells the visitor itself; let go when that box is gone or gave up waiting
const HELD = new Set();
export const isHeld = (sig) => HELD.has(sig);
export function letGo(sig) {
  if (HELD.delete(sig) && RESULT.has(sig)) tell("pr:receipt", RESULT.get(sig));
}
const busy = new Set();

/** Follows a sent trade. `t` = what the box knows of it; the answer comes as the event "pr:receipt". */
export function followTrade(t) {
  HELD.add(t.sig);
  if (!read(OPEN).some((x) => x.sig === t.sig)) write(OPEN, [{ ...t, t: Date.now() }, ...read(OPEN)]);
  tell("pr:watch", {});
  chase(t);
}
const dropTrade = (sig) => write(OPEN, read(OPEN).filter((x) => x.sig !== sig));

async function chase(t) {
  if (busy.has(t.sig)) return;
  busy.add(t.sig);
  let s = await ask("/api/trade-bot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sig: t.sig }) });
  const until = Date.now() + 6 * 60000;
  while (Date.now() < until && (!s || s.state === "waiting")) {
    await wait(s ? 1500 : 5000);
    s = await ask(`/api/trade-bot?sig=${t.sig}`);
  }
  busy.delete(t.sig);
  if (!s || s.state === "waiting") return; // still open: asked again at the next visit
  const mine = read(OPEN).find((x) => x.sig === t.sig) || t;
  dropTrade(t.sig);
  const r = s.receipt;
  if (s.state === "landed" && r?.mint === mine.mint && r.kind === mine.side) {
    const exact = { spent: r.kind === "buy" ? r.sol : r.coins, got: r.kind === "buy" ? r.coins : r.sol, solUsd: r.solUsd || mine.solUsd || 0, netFee: r.netFee, exact: true };
    // a trade the box had given up on (no confirmation in time) is saved now that it is known to have happened
    if (!updateTrade(mine.owner, t.sig, exact)) saveTrade(mine.owner, { mint: mine.mint, symbol: mine.symbol, side: mine.side, kind: "market", signature: t.sig, t: r.at || Date.now(), ...exact });
  }
  RESULT.set(t.sig, { ...s, sig: t.sig, trade: mine });
  tell("pr:receipt", RESULT.get(t.sig));
}

/* ---------- limit orders ---------- */
export function watchLimit(o) {
  if (o?.order) write(LIMITS, [{ ...o, t: Date.now() }, ...read(LIMITS).filter((x) => x.order !== o.order)]);
  tell("pr:watch", {});
}
/** Open orders found in the wallet (placed before, or on another device) are watched too */
export function noteLimits(list) {
  const have = new Set(read(LIMITS).map((x) => x.order));
  const more = list.filter((o) => o.order && !have.has(o.order));
  if (!more.length) return;
  write(LIMITS, [...more.map((o) => ({ ...o, t: Date.now() })), ...read(LIMITS)]);
  tell("pr:watch", {});
}
export const forgetLimit = (order) => write(LIMITS, read(LIMITS).filter((x) => x.order !== order));

async function lookAtLimits() {
  const list = read(LIMITS);
  for (const owner of new Set(list.map((o) => o.owner))) {
    const mine = list.filter((o) => o.owner === owner);
    const open = await openLimitOrders(owner).catch(() => null);
    if (!open) continue;
    const live = new Set(open.map((o) => o.orderKey));
    const over = mine.filter((o) => !live.has(o.order) && Date.now() - o.t > 45000); // a new order needs a moment to be listed
    if (!over.length) continue;
    const past = await pastLimitOrders(owner).catch(() => null);
    if (!past) continue;
    for (const o of over) {
      const h = past.find((x) => x.orderKey === o.order);
      if (!h) {
        if (Date.now() - o.t > 30 * 86400000) forgetLimit(o.order);
        continue;
      }
      forgetLimit(o.order);
      const fills = (h.trades || []).filter((x) => x.action === "Fill" || !x.action);
      const sum = (k) => fills.reduce((n, x) => n + (Number(x[k]) || 0), 0);
      const paid = sum("inputAmount");
      const got = sum("outputAmount") - fills.reduce((n, x) => n + (x.feeMint === x.outputMint ? Number(x.feeAmount) || 0 : 0), 0);
      const filled = fills.length > 0 && paid > 0 && got > 0;
      if (filled) {
        const px = await ask(`https://lite-api.jup.ag/price/v3?ids=${SOL_MINT}`);
        const at = Date.parse(fills[fills.length - 1].confirmedAt) || Date.now();
        // the dollar value of a fill long ago isn't known here: no figure is better than a wrong one
        const solUsd = Date.now() - at < 15 * 60000 ? Number(px?.[SOL_MINT]?.usdPrice) || 0 : 0;
        const patch = { spent: paid, got, solUsd, filled: true, exact: true, t: at };
        const sig = o.sig || h.openTx || h.closeTx;
        if (!updateTrade(owner, sig, patch)) saveTrade(owner, { mint: o.mint, symbol: o.symbol, side: o.side, kind: "limit", signature: sig, ...patch });
      }
      tell("pr:limit", { ...o, status: filled ? (h.status === "Completed" ? "filled" : "part") : /expire/i.test(h.status) ? "expired" : "cancelled", paid, got });
    }
  }
}

/** Runs while something is open: asks again about trades of an earlier visit, looks at limit orders every 30 seconds */
export function startWatching() {
  for (const t of read(OPEN)) {
    if (Date.now() - t.t < 7 * 86400000) chase(t);
    else dropTrade(t.sig);
  }
  let off = false;
  let at = 0;
  const look = async () => {
    if (off || document.visibilityState !== "visible" || Date.now() - at < 25000 || !read(LIMITS).length) return;
    at = Date.now();
    await lookAtLimits().catch(() => {});
  };
  look();
  const id = setInterval(look, 30000);
  // a trade or an order added while this runs
  const again = () => read(OPEN).forEach((t) => chase(t));
  window.addEventListener("pr:watch", again);
  return () => {
    off = true;
    clearInterval(id);
    window.removeEventListener("pr:watch", again);
  };
}
