import { Connection } from "@solana/web3.js";

// Server-side Solana RPC with fallbacks. A server-only RPC (SOLANA_RPC_URL) goes first; then the free public servers;
// the site's browser RPC (Helius, NEXT_PUBLIC_SOLANA_RPC_URL) last, as a backup: its monthly allowance is for visitors'
// own trades, and the robots' reads used it up (Dec 2026: "429 max usage reached" stopped every buy and sell). publicnode
// blocks getTokenLargestAccounts / getTokenAccountsByOwner and api.mainnet-beta rate-limits them, so those reads still
// reach Helius when the public servers refuse. A server that answers "max usage" / 401 / 403 is left out for 30 minutes,
// a plain "too many requests" for 30 seconds (`markOut`).
const OUT = (globalThis.__prRpcOut ||= new Map()); // url -> until
export function markOut(url, ms) {
  if (url) OUT.set(url, Date.now() + ms);
}
export function rpcTrouble(url, msg) {
  const m = String(msg || "");
  if (/indexed requests|personal token/i.test(m)) return; // publicnode refuses wallet token reads only: not the whole server
  if (/max usage|credits|exceeded your|\b401\b|\b403\b|unauthori[sz]ed|forbidden|invalid api key/i.test(m)) markOut(url, 30 * 60000);
  else if (/\b429\b|too many requests|rate limit/i.test(m)) markOut(url, 30000);
}
export const rpcIsOut = (url) => (OUT.get(url) || 0) > Date.now();

// The site's paid server(s) (NEXT_PUBLIC_SOLANA_RPC_URL, NEXT_PUBLIC_SOLANA_RPC_URLS): the server may use them only within an
// hourly budget, so the monthly allowance stays for visitors' trades (measured 31 Dec 2026: with the public servers refusing,
// the tools robot alone sent ~46 reads a minute to Helius, ~2M a month). Total for the whole server SERVER_PAID_RPC_PER_HOUR
// (default 3,000 ≈ 2.2M a month), and each robot its own share (`budget`); over it, the paid server is simply left out.
const PAID = [process.env.NEXT_PUBLIC_SOLANA_RPC_URL, process.env.NEXT_PUBLIC_SOLANA_RPC, ...String(process.env.NEXT_PUBLIC_SOLANA_RPC_URLS || "").split(",")]
  .map((u) => String(u || "").trim())
  .filter((u) => /^https?:\/\//.test(u));
export const isPaid = (url) => PAID.includes(url);
const SPENT = (globalThis.__prRpcPaid ||= new Map()); // name -> { hour, n }
// "0" = the server never uses the paid server (a plain `|| 3000` turned 0 into 3,000)
const TOTAL = /^\d+$/.test(String(process.env.SERVER_PAID_RPC_PER_HOUR || "").trim()) ? Number(process.env.SERVER_PAID_RPC_PER_HOUR) : 3000;
function used(name) {
  const h = Math.floor(Date.now() / 3600000);
  let s = SPENT.get(name);
  if (!s || s.hour !== h) SPENT.set(name, (s = { hour: h, n: 0 }));
  return s;
}
/** budget: [name, perHour] (perHour 0 = never); none = the server-wide total only */
export function paidRoom(budget) {
  if (used("all").n >= TOTAL) return false;
  if (!budget) return true;
  return used(budget[0]).n < budget[1];
}
export function spendPaid(budget, n = 1) {
  used("all").n += n;
  if (budget) used(budget[0]).n += n;
}
export const paidSpent = () => Object.fromEntries([...SPENT].map(([k, v]) => [k, v.n]));
export function rpcUrls(budget) {
  const own = [process.env.SOLANA_RPC_URL].filter((u) => u && u !== process.env.NEXT_PUBLIC_SOLANA_RPC_URL);
  const list = [
    ...own,
    "https://solana-rpc.publicnode.com",
    "https://api.mainnet-beta.solana.com",
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL,
    process.env.NEXT_PUBLIC_SOLANA_RPC,
  ];
  const all = [...new Set(list.filter((u) => typeof u === "string" && /^https?:\/\//.test(u.trim())).map((u) => u.trim()))];
  // servers out of their allowance go to the end (still tried when nothing else answers)
  const ok = paidRoom(budget) ? all : all.filter((u) => !isPaid(u));
  return [...ok.filter((u) => !rpcIsOut(u)), ...ok.filter(rpcIsOut)];
}
// web3.js has no timeout of its own: a public server that hangs would hold the caller
const timedFetch = (input, init = {}) => fetch(input, { ...init, signal: init.signal || AbortSignal.timeout(10000) });
// on a paid server every request counts against the budget, and the read stops once the budget is spent
const paidFetch = (budget) => (input, init = {}) => {
  if (!paidRoom(budget)) return Promise.reject(new Error("429 the site's paid Solana server is kept for visitors' trades this hour"));
  spendPaid(budget);
  return timedFetch(input, init);
};

const HTMLISH = /<!DOCTYPE|<html/i;

// Runs fn(connection) on each RPC in turn until one succeeds. fn should only do reads
// (and return problems as values): any throw is treated as "this server failed".
// opts.skip: hosts to leave out (publicnode returns an empty list for getSignaturesForAddress)
export async function withRpc(fn, opts = {}) {
  let lastErr = null;
  const skip = opts.skip || [];
  for (const url of rpcUrls(opts.budget).filter((u) => !skip.some((h) => u.includes(h)))) {
    try {
      return await fn(new Connection(url, { commitment: "confirmed", disableRetryOnRateLimit: true, fetch: isPaid(url) ? paidFetch(opts.budget) : timedFetch }), url);
    } catch (err) {
      lastErr = err;
      rpcTrouble(url, err?.message);
    }
  }
  const msg = String(lastErr?.message || "");
  throw new Error(HTMLISH.test(msg) || !msg ? "Could not reach Solana right now. Please try again in a moment." : msg);
}
