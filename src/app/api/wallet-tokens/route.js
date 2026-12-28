import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { withRpc } from "../solanaRpc";
import { tooMany } from "../visitor";

// What a Solana wallet holds right now: SOL balance and every token (both token programs), read
// on-chain through the site's RPC (Helius first). Used by My wallet in My Coins. Cached 10 s.
export const dynamic = "force-dynamic";

const CACHE = new Map(); // owner -> { at, body }

export async function GET(req) {
  const busy = tooMany(req, "wallet-tokens", 240);
  if (busy) return busy;
  const owner = new URL(req.url).searchParams.get("owner") || "";
  let pk;
  try {
    pk = new PublicKey(owner);
  } catch {
    return NextResponse.json({ error: "Not a Solana address" }, { status: 400 });
  }
  const hit = CACHE.get(owner);
  if (hit && Date.now() - hit.at < 10_000) return NextResponse.json(hit.body);
  try {
    const body = await withRpc(async (c) => {
      const [lamports, a, b] = await Promise.all([
        c.getBalance(pk),
        c.getParsedTokenAccountsByOwner(pk, { programId: TOKEN_PROGRAM_ID }),
        c.getParsedTokenAccountsByOwner(pk, { programId: TOKEN_2022_PROGRAM_ID }),
      ]);
      const byMint = {};
      for (const acc of [...(a?.value || []), ...(b?.value || [])]) {
        const info = acc?.account?.data?.parsed?.info;
        const ui = Number(info?.tokenAmount?.uiAmountString ?? info?.tokenAmount?.uiAmount ?? 0);
        if (!info?.mint || !(ui > 0)) continue;
        byMint[info.mint] = (byMint[info.mint] || 0) + ui;
      }
      return { sol: lamports / 1e9, tokens: Object.entries(byMint).map(([mint, amount]) => ({ mint, amount })) };
    });
    CACHE.set(owner, { at: Date.now(), body });
    if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value);
    return NextResponse.json(body);
  } catch (e) {
    return NextResponse.json({ error: String(e?.message || "Could not read the wallet") }, { status: 502 });
  }
}
