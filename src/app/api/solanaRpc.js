import { Connection } from "@solana/web3.js";

// Server-side Solana RPC with fallbacks. The site's own RPC (Helius, set on Hostinger)
// goes first; the free public servers are backups only: publicnode blocks
// getTokenLargestAccounts / getTokenAccountsByOwner, and api.mainnet-beta rate-limits them.
export function rpcUrls() {
  const list = [
    process.env.SOLANA_RPC_URL,
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL,
    process.env.NEXT_PUBLIC_SOLANA_RPC,
    "https://api.mainnet-beta.solana.com",
    "https://solana-rpc.publicnode.com",
  ];
  return [...new Set(list.filter((u) => typeof u === "string" && /^https?:\/\//.test(u.trim())).map((u) => u.trim()))];
}

const HTMLISH = /<!DOCTYPE|<html/i;

// Runs fn(connection) on each RPC in turn until one succeeds. fn should only do reads
// (and return problems as values): any throw is treated as "this server failed".
// opts.skip: hosts to leave out (publicnode returns an empty list for getSignaturesForAddress)
export async function withRpc(fn, opts = {}) {
  let lastErr = null;
  const skip = opts.skip || [];
  for (const url of rpcUrls().filter((u) => !skip.some((h) => u.includes(h)))) {
    try {
      return await fn(new Connection(url, { commitment: "confirmed", disableRetryOnRateLimit: true }), url);
    } catch (err) {
      lastErr = err;
    }
  }
  const msg = String(lastErr?.message || "");
  throw new Error(HTMLISH.test(msg) || !msg ? "Could not reach Solana right now. Please try again in a moment." : msg);
}
