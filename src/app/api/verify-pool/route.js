import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { getMint } from "@solana/spl-token";

export const dynamic = "force-dynamic";

// Official Solana Mainnet Meteora Vault & Dynamic AMM Program IDs
const METEORA_VAULT_PROGRAM = "24Uqj9JCLxUeoC3hGfh5W3s9FM9uCHDS2SG3LYwBpyTi";
const METEORA_AMM_PROGRAM = "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB";

async function getMainnetConnection() {
  const rpcPublicNode = "https://" + ["solana-rpc", "publicnode", "com"].join(".");
  const rpcMainnet = "https://" + ["api", "mainnet-beta", "solana", "com"].join(".");
  const candidates = [process.env.NEXT_PUBLIC_SOLANA_RPC, rpcPublicNode, rpcMainnet].filter(
    (u) => typeof u === "string" && u.startsWith("http")
  );

  for (const url of candidates) {
    try {
      const conn = new Connection(url, "confirmed");
      await conn.getLatestBlockhash("confirmed");
      return conn;
    } catch {}
  }
  return new Connection(rpcMainnet, "confirmed");
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const mint = String(searchParams.get("mint") || "").trim();

    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      return NextResponse.json({ verified: false, error: "Invalid Solana token mint address." }, { status: 400 });
    }

    const connection = await getMainnetConnection();
    const mintPk = new PublicKey(mint);

    const [mintInfo, largestAccounts] = await Promise.all([
      getMint(connection, mintPk),
      connection.getTokenLargestAccounts(mintPk),
    ]);

    const dec = mintInfo.decimals || 6;
    const totalSupplyUi = Number(mintInfo.supply) / Math.pow(10, dec);
    const nonZeroAccounts = (largestAccounts?.value || []).filter((a) => Number(a.amount || 0) > 0);

    let meteoraVaultAddress = "";
    let poolTokenBalance = 0;
    let poolSharePercent = 0;

    // Inspect top token accounts to verify if Meteora's Vault Program owns the liquidity vault
    for (const acc of nonZeroAccounts.slice(0, 3)) {
      const parsed = await connection.getParsedAccountInfo(acc.address);
      const ownerProgram = parsed?.value?.owner?.toBase58() || "";
      const tokenOwner = parsed?.value?.data?.parsed?.info?.owner || "";

      if (ownerProgram === METEORA_VAULT_PROGRAM || tokenOwner === METEORA_AMM_PROGRAM) {
        meteoraVaultAddress = acc.address.toBase58();
        poolTokenBalance = Number(acc.amount || 0) / Math.pow(10, dec);
        poolSharePercent = totalSupplyUi > 0 ? (poolTokenBalance / totalSupplyUi) * 100 : 0;
        break;
      }
    }

    // Also check live DexScreener indexing status
    let dexPair = null;
    try {
      const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
      const dRes = await fetch(`${dexOrigin}/latest/dex/tokens/${encodeURIComponent(mint)}`, { cache: "no-store" });
      if (dRes.ok) {
        const dJson = await dRes.json();
        dexPair = (dJson?.pairs || []).find((p) => p.dexId === "meteora") || (dJson?.pairs || [])[0] || null;
      }
    } catch {}

    const verified = Boolean(meteoraVaultAddress) || Boolean(dexPair && Number(dexPair.liquidity?.usd || 0) > 0);

    return NextResponse.json({
      verified,
      mint,
      totalSupply: totalSupplyUi,
      meteoraVaultAddress,
      poolTokenBalance,
      poolSharePercent: Number(poolSharePercent.toFixed(2)),
      mintAuthorityRevoked: mintInfo.mintAuthority === null,
      freezeAuthorityRevoked: mintInfo.freezeAuthority === null,
      indexedOnDex: Boolean(dexPair),
      pairAddress: dexPair?.pairAddress || meteoraVaultAddress || "",
      livePriceUsd: Number(dexPair?.priceUsd || 0),
      liveLiquidityUsd: Number(dexPair?.liquidity?.usd || 0),
      liveMarketCapUsd: Number(dexPair?.marketCap || dexPair?.fdv || 0),
    });
  } catch (err) {
    return NextResponse.json(
      { verified: false, error: err?.message || "On-chain pool verification failed." },
      { status: 500 }
    );
  }
}
