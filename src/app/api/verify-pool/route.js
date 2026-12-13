import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { getMint, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { withRpc } from "../solanaRpc";

export const dynamic = "force-dynamic";

const AMM_PROGRAM = new PublicKey("Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB");
const SOL_MINT = new PublicKey("So11111111111111111111111111111111111111112");
const POOL_CONFIG = new PublicKey(process.env.METEORA_POOL_CONFIG || "87umT3FP4ezojp6p1e5ALXGSJWmn3h7pusmuk6t3o3Jg");

function poolAddressFor(mint) {
  const a = mint.toBuffer();
  const b = SOL_MINT.toBuffer();
  const [first, second] = Buffer.compare(a, b) === 1 ? [a, b] : [b, a];
  return PublicKey.findProgramAddressSync([first, second, POOL_CONFIG.toBuffer()], AMM_PROGRAM)[0];
}

async function dexPairFor(mint) {
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(mint)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const pairs = (await res.json())?.pairs || [];
    return pairs.find((p) => p.chainId === "solana" && p.dexId === "meteora") || pairs.find((p) => p.chainId === "solana") || null;
  } catch {
    return null;
  }
}

export async function GET(request) {
  const mint = String(new URL(request.url).searchParams.get("mint") || "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return NextResponse.json({ verified: false, error: "Invalid Solana token mint address." }, { status: 400 });
  }
  let mintPk;
  try {
    mintPk = new PublicKey(mint);
  } catch {
    return NextResponse.json({ verified: false, error: "Invalid Solana token mint address." }, { status: 400 });
  }

  const poolPk = poolAddressFor(mintPk);
  const dexPromise = dexPairFor(mint);

  try {
    const chain = await withRpc(async (connection) => {
      const [mintAcc, poolAcc] = await connection.getMultipleAccountsInfo([mintPk, poolPk], "confirmed");
      if (!mintAcc) return { found: false };
      const is2022 = mintAcc.owner.equals(TOKEN_2022_PROGRAM_ID);
      if (!is2022 && !mintAcc.owner.equals(TOKEN_PROGRAM_ID)) return { found: false };
      const info = await getMint(connection, mintPk, "confirmed", is2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID);
      return { found: true, is2022, info, poolExists: Boolean(poolAcc && poolAcc.owner.equals(AMM_PROGRAM)) };
    });
    const dex = await dexPromise;

    if (!chain.found) {
      return NextResponse.json({ verified: false, error: "Token not found on Solana mainnet." }, { status: 404 });
    }
    const dec = chain.info.decimals || 0;
    const supply = Number(chain.info.supply) / 10 ** dec;
    const poolAddress = chain.poolExists ? poolPk.toBase58() : "";

    return NextResponse.json({
      verified: chain.poolExists || Boolean(dex && Number(dex.liquidity?.usd || 0) > 0),
      mint,
      tokenProgram: chain.is2022 ? "token-2022" : "spl-token",
      totalSupply: supply,
      meteoraPoolAddress: poolAddress,
      meteoraVaultAddress: poolAddress, // kept for older pages
      mintAuthorityRevoked: chain.info.mintAuthority === null,
      freezeAuthorityRevoked: chain.info.freezeAuthority === null,
      indexedOnDex: Boolean(dex),
      pairAddress: dex?.pairAddress || poolAddress || "",
      livePriceUsd: Number(dex?.priceUsd || 0),
      liveLiquidityUsd: Number(dex?.liquidity?.usd || 0),
      liveMarketCapUsd: Number(dex?.marketCap || dex?.fdv || 0),
    });
  } catch (err) {
    return NextResponse.json(
      { verified: false, error: err?.message || "On-chain pool check failed. Please try again." },
      { status: 503 }
    );
  }
}
