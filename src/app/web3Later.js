"use client";

// Solana's web3.js is a big download that the first screen doesn't need: parts of the page that use it
// before a wallet or a trade box is open (the live curve stream, referral links) load it a moment later.
let W = null;
let job = null;
export const web3Now = () => W;
export const loadWeb3 = () =>
  (job ||= import("@solana/web3.js")
    .then((m) => (W = m))
    .catch(() => {
      job = null;
      return null;
    }));
