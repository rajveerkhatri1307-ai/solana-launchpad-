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
  if (/max usage|credits|exceeded your|\b401\b|\b403\b|unauthori[sz]ed|forbidden|invalid api key/i.test(m)) markOut(url, 30 * 60000);
  else if (/\b429\b|too many requests|rate limit/i.test(m)) markOut(url, 30000);
}
export const rpcIsOut = (url) => (OUT.get(url) || 0) > Date.now();
export function rpcUrls() {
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
  return [...all.filter((u) => !rpcIsOut(u)), ...all.filter(rpcIsOut)];
}
// web3.js has no timeout of its own: a public server that hangs would hold the caller
const timedFetch = (input, init = {}) => fetch(input, { ...init, signal: init.signal || AbortSignal.timeout(10000) });

const HTMLISH = /<!DOCTYPE|<html/i;

// Runs fn(connection) on each RPC in turn until one succeeds. fn should only do reads
// (and return problems as values): any throw is treated as "this server failed".
// opts.skip: hosts to leave out (publicnode returns an empty list for getSignaturesForAddress)
export async function withRpc(fn, opts = {}) {
  let lastErr = null;
  const skip = opts.skip || [];
  for (const url of rpcUrls().filter((u) => !skip.some((h) => u.includes(h)))) {
    try {
      return await fn(new Connection(url, { commitment: "confirmed", disableRetryOnRateLimit: true, fetch: timedFetch }), url);
    } catch (err) {
      lastErr = err;
      rpcTrouble(url, err?.message);
    }
  }
  const msg = String(lastErr?.message || "");
  throw new Error(HTMLISH.test(msg) || !msg ? "Could not reach Solana right now. Please try again in a moment." : msg);
}
