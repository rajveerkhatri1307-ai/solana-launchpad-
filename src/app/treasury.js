import { PublicKey } from "@solana/web3.js";

export const TREASURY_ADDRESS =
  (process.env.NEXT_PUBLIC_TREASURY_WALLET || "").trim() ||
  "14jfSysw4Gds2Sznf7oP1AXLEC7ePJC79MG9gnGemAxj";

export function getTreasuryPubkey() {
  return new PublicKey(TREASURY_ADDRESS);
}
