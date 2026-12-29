"use client";

// Resolves once the wallet library (WalletBridge.js) has filled in the site's wallet contexts. The big
// sections (lazyPart.js) wait for it, so a trade box never reads a wallet or Solana connection that isn't
// there yet. It loads alongside them, so this adds no wait in practice.
let done = false;
let resolve = null;
const ready = new Promise((r) => (resolve = r));
export function setWalletReady() {
  if (done) return;
  done = true;
  resolve();
}
export const walletReady = () => (typeof window === "undefined" || done ? Promise.resolve() : ready);
