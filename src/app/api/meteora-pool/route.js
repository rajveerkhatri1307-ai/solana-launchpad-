import { NextResponse } from "next/server";
import { Connection, PublicKey, SystemProgram, Transaction, ComputeBudgetProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getMint, getAssociatedTokenAddress, getAccount } from "@solana/spl-token";
import BN from "bn.js";
import AmmImpl from "@mercurial-finance/dynamic-amm-sdk";

export const dynamic = "force-dynamic";

const SOL_MINT = new PublicKey("So11111111111111111111111111111111111111112");
const METEORA_PUBLIC_CONFIG = new PublicKey("FiENCCbPi3rFh5pW2AJ59HC53yM32eLaCjMKxRqanEJj");
const DEFAULT_TREASURY = "6h18oT2y311f21A910d0f3A8245B559887C1D7D12345";

// 100% Locked Pool Parameters
const FIXED_SERVICE_FEE_SOL = 0.01;
const FIXED_INITIAL_SOL = 0.01;
const FIXED_POOL_TOKENS = 800000000;
const MIN_REQUIRED_SOL = 0.044;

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

async function buildPoolResponse({ creatorWallet, tokenMint }) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(creatorWallet)) {
    return NextResponse.json({ error: "Invalid creator wallet address." }, { status: 400 });
  }
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(tokenMint)) {
    return NextResponse.json({ error: "Invalid Solana SPL token contract address." }, { status: 400 });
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
      { error: `Token not found on Solana Mainnet (${err?.message || "check CA"}).` },
      { status: 400 }
    );
  }

  if (mintInfo.freezeAuthority) {
    return NextResponse.json(
      { error: "Freeze Authority is enabled on this token. Meteora requires Freeze Authority to be revoked." },
      { status: 400 }
    );
  }

  // 1. Verify creator holds enough SOL (~0.044 SOL) and >= 800,000,000 tokens before opening wallet
  const [solLamports, userAta] = await Promise.all([
    connection.getBalance(payerPubkey, "confirmed"),
    getAssociatedTokenAddress(tokenAMint, payerPubkey),
  ]);

  const userSol = solLamports / LAMPORTS_PER_SOL;
  if (userSol < MIN_REQUIRED_SOL) {
    return NextResponse.json(
      {
        error: `Insufficient SOL balance: your wallet has ${userSol.toFixed(4)} SOL, but deploying the pool requires at least ${MIN_REQUIRED_SOL} SOL (0.01 SOL liquidity + 0.01 SOL fee + ~0.023 SOL Solana rent).`,
      },
      { status: 400 }
    );
  }

  try {
    const tokenAcc = await getAccount(connection, userAta, "confirmed");
    const requiredRaw = BigInt(FIXED_POOL_TOKENS) * BigInt(Math.pow(10, mintInfo.decimals));
    if (tokenAcc.amount < requiredRaw) {
      const heldUi = Number(tokenAcc.amount) / Math.pow(10, mintInfo.decimals);
      return NextResponse.json(
        { error: `Insufficient token balance: you hold ${heldUi.toLocaleString("en-US")} tokens, need 800,000,000 (80%).` },
        { status: 400 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Your connected wallet does not hold any of this token. Connect the creator wallet." },
      { status: 400 }
    );
  }

  // 2. Build official Meteora Constant Product Pool instructions
  const tokenAAmountBN = new BN(FIXED_POOL_TOKENS).mul(new BN(10).pow(new BN(mintInfo.decimals)));
  const tokenBAmountBN = new BN(Math.round(FIXED_INITIAL_SOL * LAMPORTS_PER_SOL));

  const poolResult = await AmmImpl.createPermissionlessConstantProductPoolWithConfig2(
    connection,
    payerPubkey,
    tokenAMint,
    SOL_MINT,
    tokenAAmountBN,
    tokenBAmountBN,
    METEORA_PUBLIC_CONFIG
  );

  const rawTxs = Array.isArray(poolResult) ? poolResult.filter(Boolean) : poolResult ? [poolResult] : [];
  if (rawTxs.length === 0) {
    return NextResponse.json({ error: "Meteora SDK returned no pool instructions." }, { status: 400 });
  }

  const treasuryAddr = process.env.NEXT_PUBLIC_TREASURY_WALLET || DEFAULT_TREASURY;
  const feeIx = SystemProgram.transfer({
    fromPubkey: payerPubkey,
    toPubkey: new PublicKey(treasuryAddr),
    lamports: Math.round(FIXED_SERVICE_FEE_SOL * LAMPORTS_PER_SOL),
  });

  const { blockhash } = await connection.getLatestBlockhash("confirmed");

  // Try combining into a single atomic transaction first; if > 1232 bytes, keep split transactions
  const allInstructions = rawTxs.flatMap((t) => t?.instructions || []);
  const singleTx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 600000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 250000 }),
    feeIx,
    ...allInstructions
  );
  singleTx.recentBlockhash = blockhash;
  singleTx.feePayer = payerPubkey;

  let txListBase64 = [];
  let serializedSingle = null;
  try {
    serializedSingle = singleTx.serialize({ requireAllSignatures: false, verifySignatures: false });
  } catch {}

  if (serializedSingle && serializedSingle.length <= 1232) {
    // Run on-chain simulation before sending to wallet so errors never fail silently
    const sim = await connection.simulateTransaction(singleTx);
    if (sim?.value?.err) {
      const logs = (sim.value.logs || []).slice(-3).join(" | ");
      return NextResponse.json(
        { error: `Meteora simulation failed: ${JSON.stringify(sim.value.err)} ${logs ? `(${logs})` : ""}` },
        { status: 400 }
      );
    }
    txListBase64 = [Buffer.from(serializedSingle).toString("base64")];
  } else {
    // Split cleanly into individual transactions under 1232 bytes
    txListBase64 = rawTxs.map((subTx, idx) => {
      const t = new Transaction().add(
        ComputeBudgetProgram.setComputeUnitLimit({ units: 500000 }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 250000 }),
        ...(idx === 0 ? [feeIx] : []),
        ...(subTx.instructions || [])
      );
      t.recentBlockhash = blockhash;
      t.feePayer = payerPubkey;
      const raw = t.serialize({ requireAllSignatures: false, verifySignatures: false });
      return Buffer.from(raw).toString("base64");
    });
  }

  return NextResponse.json({
    txBase64: txListBase64[0],
    txListBase64,
  });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    return await buildPoolResponse({
      creatorWallet: String(searchParams.get("creatorWallet") || "").trim(),
      tokenMint: String(searchParams.get("tokenMint") || "").trim(),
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
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to construct Meteora pool transaction." },
      { status: 500 }
    );
  }
}
