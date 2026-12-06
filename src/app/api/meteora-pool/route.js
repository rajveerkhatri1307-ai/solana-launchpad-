import { NextResponse } from "next/server";
import { Connection, PublicKey, SystemProgram, Transaction, ComputeBudgetProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getMint } from "@solana/spl-token";
import BN from "bn.js";
import AmmImpl from "@mercurial-finance/dynamic-amm-sdk";

export const dynamic = "force-dynamic";

const SOL_MINT = new PublicKey("So11111111111111111111111111111111111111112");
const METEORA_PUBLIC_CONFIG = new PublicKey("FiENCCbPi3rFh5pW2AJ59HC53yM32eLaCjMKxRqanEJj");
const DEFAULT_TREASURY = "6h18oT2y311f21A910d0f3A8245B559887C1D7D12345";
const SERVICE_FEE_SOL = 0.004;

async function getWorkingConnection(tokenAMint) {
  const rpcPublicNode = "https://" + ["solana-rpc", "publicnode", "com"].join(".");
  const rpcMainnet = "https://" + ["api", "mainnet-beta", "solana", "com"].join(".");
  const rpcAnkr = "https://" + ["rpc", "ankr", "com"].join(".") + "/solana";

  const candidates = [
    process.env.NEXT_PUBLIC_SOLANA_RPC,
    rpcPublicNode,
    rpcMainnet,
    rpcAnkr,
  ].filter((u) => typeof u === "string" && u.startsWith("http"));

  let lastMsg = "Could not reach Solana Mainnet RPC.";
  for (const url of candidates) {
    try {
      const conn = new Connection(url, "confirmed");
      const mintInfo = await getMint(conn, tokenAMint);
      return { connection: conn, mintInfo };
    } catch (err) {
      const raw = String(err?.message || "");
      if (!raw.includes("<!DOCTYPE") && !raw.includes("<html")) {
        lastMsg = raw;
      }
    }
  }
  throw new Error(lastMsg);
}

async function buildPoolResponse({ creatorWallet, tokenMint, solAmount, tokenAmount }) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(creatorWallet)) {
    return NextResponse.json({ error: "Invalid creator wallet address." }, { status: 400 });
  }
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(tokenMint)) {
    return NextResponse.json({ error: "Invalid Solana SPL token contract address." }, { status: 400 });
  }
  if (solAmount <= 0 || tokenAmount <= 0) {
    return NextResponse.json({ error: "Initial SOL and token deposit must be greater than 0." }, { status: 400 });
  }

  const payerPubkey = new PublicKey(creatorWallet);
  const tokenAMint = new PublicKey(tokenMint);

  let connection;
  let mintInfo;
  try {
    const resolved = await getWorkingConnection(tokenAMint);
    connection = resolved.connection;
    mintInfo = resolved.mintInfo;
  } catch (err) {
    return NextResponse.json(
      { error: `Mint lookup failed: ${err?.message || "Token mint not found on Solana Mainnet."}` },
      { status: 400 }
    );
  }

  if (mintInfo.freezeAuthority) {
    return NextResponse.json(
      { error: "Freeze Authority is still enabled on this token. Revoke Freeze Authority before creating a Meteora pool." },
      { status: 400 }
    );
  }

  const tokenAAmountBN = new BN(Math.floor(tokenAmount)).mul(new BN(10).pow(new BN(mintInfo.decimals)));
  const tokenBAmountBN = new BN(Math.round(solAmount * LAMPORTS_PER_SOL));

  const poolResult = await AmmImpl.createPermissionlessConstantProductPoolWithConfig2(
    connection,
    payerPubkey,
    tokenAMint,
    SOL_MINT,
    tokenAAmountBN,
    tokenBAmountBN,
    METEORA_PUBLIC_CONFIG
  );

  const poolInstructions = Array.isArray(poolResult)
    ? poolResult.flatMap((t) => t?.instructions || [])
    : poolResult?.instructions || [];

  if (poolInstructions.length === 0) {
    return NextResponse.json(
      { error: "Meteora SDK returned no pool instructions. Please verify your token & SOL amounts." },
      { status: 400 }
    );
  }

  const treasuryAddr = process.env.NEXT_PUBLIC_TREASURY_WALLET || DEFAULT_TREASURY;
  const finalTx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 150000 }),
    SystemProgram.transfer({
      fromPubkey: payerPubkey,
      toPubkey: new PublicKey(treasuryAddr),
      lamports: Math.round(SERVICE_FEE_SOL * LAMPORTS_PER_SOL),
    }),
    ...poolInstructions
  );

  const { blockhash } = await connection.getLatestBlockhash("finalized");
  finalTx.recentBlockhash = blockhash;
  finalTx.feePayer = payerPubkey;

  const serialized = finalTx.serialize({ requireAllSignatures: false, verifySignatures: false });
  return NextResponse.json({
    txBase64: Buffer.from(serialized).toString("base64"),
  });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    return await buildPoolResponse({
      creatorWallet: String(searchParams.get("creatorWallet") || "").trim(),
      tokenMint: String(searchParams.get("tokenMint") || "").trim(),
      solAmount: Number(searchParams.get("solAmount") || 0),
      tokenAmount: Number(searchParams.get("tokenAmount") || 0),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to construct Meteora pool transaction." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    return await buildPoolResponse({
      creatorWallet: String(body?.creatorWallet || "").trim(),
      tokenMint: String(body?.tokenMint || "").trim(),
      solAmount: Number(body?.solAmount || 0),
      tokenAmount: Number(body?.tokenAmount || 0),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to construct Meteora pool transaction." },
      { status: 500 }
    );
  }
}
