"use client";

import { web3Now, loadWeb3 } from "./web3Later";

// Referral rewards: a visitor who opens a link with ?ref=<Solana wallet> is remembered for 30 days
// (first link wins). On their trades in the site's Buy/Sell box, REF_SHARE_BPS of the site fee
// goes straight to that wallet as a SOL transfer in the same transaction (no custody, no claim).
// A wallet never earns from its own trades.

const KEY = "pr_ref_v1";
const DAYS = 30;
export { REF_SHARE_BPS } from "./siteFees"; // 0 while spot is free

// a real wallet (on the curve), not a program-owned address; before web3.js has loaded only the format is checked
const valid = (a) => {
  try {
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return false;
    const W = web3Now();
    return W ? W.PublicKey.isOnCurve(new W.PublicKey(a).toBytes()) : true;
  } catch {
    return false;
  }
};

function stored() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v?.addr && Date.now() - v.at < DAYS * 86400000 ? v : null;
  } catch {
    return null;
  }
}

// Opening a community call: its caller becomes this visitor's referrer, unless one is already kept (first wins)
export async function offerRef(addr) {
  await loadWeb3();
  try {
    if (!valid(addr) || stored()) return;
    localStorage.setItem(KEY, JSON.stringify({ addr, at: Date.now() }));
  } catch {}
}

// Call once on page load: keeps the first ?ref= seen in the last 30 days
export async function captureRef() {
  if (!new URLSearchParams(window.location.search).get("ref")) return;
  await loadWeb3();
  try {
    const ref = new URLSearchParams(window.location.search).get("ref") || "";
    if (!valid(ref) || stored()) return;
    localStorage.setItem(KEY, JSON.stringify({ addr: ref, at: Date.now() }));
  } catch {}
}

// The wallet that referred this visitor, unless it's the visitor's own wallet
export function currentRef(wallet) {
  const v = stored();
  if (!v || !valid(v.addr)) return null;
  return v.addr === String(wallet || "") ? null : v.addr;
}

// A link to the site (or a coin page) that pays `wallet` for the trades it brings
export function refLink(wallet, params = {}) {
  if (typeof window === "undefined") return "";
  // A coin link goes through /c/<coin>, whose tags give WhatsApp/Telegram/X a preview card (logo, price, market cap)
  const { coin, ...rest } = params;
  const q = new URLSearchParams({ ...rest, ...(wallet ? { ref: String(wallet) } : {}) });
  const s = q.toString();
  return `${window.location.origin}/${coin ? `c/${encodeURIComponent(coin)}` : ""}${s ? `?${s}` : ""}`;
}
