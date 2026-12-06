import { NextResponse } from "next/server";
import { Connection, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getMint } from "@solana/spl-token";
import BN from "bn.js";
import AmmImpl from "@mercurial-finance/dynamic-amm-sdk";

export const dynamic = "force-dynamic";

const SOL_MINT = new PublicKey("So11111111111111111111111111111111111111112");
const METEORA_PUBLIC_CONFIG = new PublicKey("FiENCCbPi3rFh5pW2AJ59HC53yM32eLaCjMKxRqanEJj");
const DEFAULT_TREASURY = "6h18oT2y311f21A910d0f3A8245B559887C1D7D12345";
const SERVICE_FEE_SOL = 0.004;

export async function POST(request) {
  try {
    const body = await request.json();
    const creatorWallet = String(body?.creatorWallet || "").trim();
    const tokenMint = String(body?.tokenMint || "").trim();
    const solAmount = Number(body?.solAmount || 0);
    const tokenAmount = Number(body?.tokenAmount || 0);

    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(creatorWallet)) {
      return NextResponse.json({ error: "Invalid creator wallet address." }, { status: 400 });
    }
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(tokenMint)) {
      return NextResponse.json({ error: "Invalid Solana SPL token contract address." }, { status: 400 });
    }
    if (solAmount <= 0 || tokenAmount <= 0) {
      return NextResponse.json({ error: "Initial SOL and token deposit must be greater than 0." }, { status: 400 });
    }

    const rpcUrl = process.env.NEXT_PUBLIC_SOLANA_RPC || "https://publicnode.com";
    const connection = new Connection(rpcUrl, "confirmed");

    const payerPubkey = new PublicKey(creatorWallet);
    const tokenAMint = new PublicKey(tokenMint);

    const mintInfo = await getMint(connection, tokenAMint);
    if (mintInfo.freezeAuthority) {
      return NextResponse.json(
        { error: "Freeze Authority is still enabled on this token. Revoke Freeze Authority before creating a Meteora pool." },
        { status: 400 }
      );
    }

    const tokenAAmountBN = new BN(Math.floor(tokenAmount)).mul(new BN(10).pow(new BN(mintInfo.decimals)));
    const tokenBAmountBN = new BN(Math.round(solAmount * LAMPORTS_PER_SOL));

    const poolTx = await AmmImpl.createPermissionlessConstantProductPoolWithConfig2(
      connection,
      payerPubkey,
      tokenAMint,
      SOL_MINT,
      tokenAAmountBN,
      tokenBAmountBN,
      METEORA_PUBLIC_CONFIG
    );

    const treasuryAddr = process.env.NEXT_PUBLIC_TREASURY_WALLET || DEFAULT_TREASURY;
    const finalTx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: payerPubkey,
        toPubkey: new PublicKey(treasuryAddr),
        lamports: Math.round(SERVICE_FEE_SOL * LAMPORTS_PER_SOL),
      }),
      ...poolTx.instructions
    );

    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    finalTx.recentBlockhash = blockhash;
    finalTx.feePayer = payerPubkey;

    const serialized = finalTx.serialize({ requireAllSignatures: false, verifySignatures: false });
    return NextResponse.json({
      txBase64: Buffer.from(serialized).toString("base64"),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to construct Meteora pool transaction." },
      { status: 500 }
    );
  }
}
