import { NextResponse } from "next/server";
import { PublicKey, SystemProgram, Transaction, ComputeBudgetProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getMint, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import BN from "bn.js";
import AmmPkg from "@mercurial-finance/dynamic-amm-sdk";
import { withRpc } from "../solanaRpc";

export const dynamic = "force-dynamic";

const AmmImpl = AmmPkg?.default || AmmPkg;
const AMM_PROGRAM = new PublicKey("Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB");
const SOL_MINT = new PublicKey("So11111111111111111111111111111111111111112");
const COMPUTE_BUDGET = ComputeBudgetProgram.programId.toBase58();

// Meteora's public Dynamic AMM config: 1% trade fee, trading opens immediately.
// (The old key in this file did not exist on mainnet, so every pool failed.)
// Other public configs can be used through METEORA_POOL_CONFIG.
const POOL_CONFIG = new PublicKey(process.env.METEORA_POOL_CONFIG || "87umT3FP4ezojp6p1e5ALXGSJWmn3h7pusmuk6t3o3Jg");
const FALLBACK_TREASURY = "14jfSysw4Gds2SzNf7oP1AXLEC7ePJC79MG9gnGemAxj";

const SERVICE_FEE_SOL = 0.01;
// Starting SOL the creator puts in the pool (their choice; more SOL = deeper, easier-to-trade pool)
const LIQUIDITY_OPTIONS = [0.01, 0.1, 0.25, 0.5, 1, 2, 5];
// The pool gets 80% of the coin's creator supply. Coins made on pump.royal mint the creator's
// supply plus a 1% platform allocation, so 80% of creator supply = total supply x 0.8 / 1.01
// (exactly 800M for the default 1B coin).
const POOL_SHARE = 0.8 / 1.01;
// Measured by simulation: ~0.027 SOL rent for vault + pool + LP accounts + lock escrow,
// plus the 0.01 fee and priority fees, on top of the starting liquidity.
const OVERHEAD_SOL = 0.04;
const CU_LIMIT = 600000;
const CU_PRICE = 250000; // micro-lamports per CU (~0.00015 SOL per transaction)

const isAddr = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const fail = (error, status = 400, extra = {}) => ({ error, status, ...extra });

function poolAddressFor(mint) {
  const a = mint.toBuffer();
  const b = SOL_MINT.toBuffer();
  const [first, second] = Buffer.compare(a, b) === 1 ? [a, b] : [b, a];
  return PublicKey.findProgramAddressSync([first, second, POOL_CONFIG.toBuffer()], AMM_PROGRAM)[0];
}

function treasury() {
  try {
    return new PublicKey((process.env.NEXT_PUBLIC_TREASURY_WALLET || "").trim() || FALLBACK_TREASURY);
  } catch {
    return new PublicKey(FALLBACK_TREASURY);
  }
}

function withBudget(instructions, extra = []) {
  return new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: CU_LIMIT }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE }),
    ...extra,
    // The SDK adds its own compute-budget instructions; two of the same kind make Solana
    // reject the whole transaction, so only ours are kept.
    ...instructions.filter((ix) => ix.programId.toBase58() !== COMPUTE_BUDGET)
  );
}

function serialize(tx) {
  return Buffer.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false })).toString("base64");
}

function fits(tx) {
  try {
    return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).length <= 1232;
  } catch {
    return false;
  }
}

function explainSimulation(sim, walletSol, MIN_REQUIRED_SOL) {
  const logs = sim?.value?.logs || [];
  const short = logs.find((l) => /insufficient lamports (\d+), need (\d+)/.test(l));
  if (short) {
    const [, have, need] = short.match(/insufficient lamports (\d+), need (\d+)/);
    // The test stops at the first shortfall; later steps need more, so ask for the full amount
    const more = Math.max((Number(need) - Number(have)) / LAMPORTS_PER_SOL, MIN_REQUIRED_SOL - walletSol) + 0.003;
    return `Not enough SOL: add at least ${more.toFixed(3)} SOL to your wallet and try again.`;
  }
  if (logs.some((l) => /already in use/i.test(l))) return "A Meteora pool for this coin already exists.";
  const detail = logs.filter((l) => /Error|failed|error:/i.test(l)).slice(-2).join(" | ");
  return `Meteora rejected the pool in a test run, so nothing was sent to your wallet.${detail ? ` (${detail.slice(0, 220)})` : ""}`;
}

async function build(connection, payer, mint, initialSol) {
  const MIN_REQUIRED_SOL = Number((initialSol + OVERHEAD_SOL).toFixed(3));
  // 1. The coin: must be a classic SPL token (Meteora Dynamic AMM pools don't support Token-2022)
  const mintAcc = await connection.getAccountInfo(mint, "confirmed");
  if (!mintAcc) return fail("This contract address was not found on Solana mainnet. Check the CA.");
  if (mintAcc.owner.equals(TOKEN_2022_PROGRAM_ID)) {
    return fail("This coin is a Token-2022 token. Meteora Dynamic AMM pools only support standard SPL tokens.");
  }
  if (!mintAcc.owner.equals(TOKEN_PROGRAM_ID)) return fail("This address is not an SPL token mint.");
  const mintInfo = await getMint(connection, mint, "confirmed");
  if (mintInfo.freezeAuthority) {
    return fail("Freeze Authority is still enabled on this coin. Revoke it first (Tools tab), then create the pool.");
  }

  const poolAddress = poolAddressFor(mint);
  const userAta = getAssociatedTokenAddressSync(mint, payer);
  const [lamports, poolAcc, tokenBal] = await Promise.all([
    connection.getBalance(payer, "confirmed"),
    connection.getAccountInfo(poolAddress, "confirmed"),
    connection.getTokenAccountBalance(userAta, "confirmed").catch((e) => {
      if (/could not find account|Invalid param/i.test(String(e?.message))) return null; // no ATA = holds none
      throw e;
    }),
  ]);
  const sol = lamports / LAMPORTS_PER_SOL;

  // 2. Pool already exists: finish locking the creator's liquidity if that step didn't land
  if (poolAcc) {
    const amm = await AmmImpl.create(connection, poolAddress);
    const lpAta = getAssociatedTokenAddressSync(amm.poolState.lpMint, payer, true);
    const lpBal = await connection.getTokenAccountBalance(lpAta, "confirmed").catch(() => null);
    const lpRaw = new BN(lpBal?.value?.amount || "0");
    if (lpRaw.gtn(0)) {
      if (sol < 0.005) return fail(`Locking your liquidity needs about 0.005 SOL; your wallet has ${sol.toFixed(4)} SOL.`);
      const lockTx = await amm.lockLiquidity(payer, lpRaw);
      const tx = withBudget(lockTx.instructions);
      return { mode: "lock", poolAddress: poolAddress.toBase58(), txs: [tx] };
    }
    return fail("A Meteora pool for this coin already exists and is live.", 409, {
      poolAddress: poolAddress.toBase58(),
      exists: true,
    });
  }

  // 3. Balances, checked before the wallet opens (tokens first: wrong wallet is the usual cause)
  const unit = 10n ** BigInt(mintInfo.decimals);
  const poolTokens = Math.floor((Number(mintInfo.supply / unit) * POOL_SHARE));
  if (poolTokens < 1) return fail("This coin has no supply to put in a pool.");
  const requiredRaw = BigInt(poolTokens) * unit;
  const heldRaw = BigInt(tokenBal?.value?.amount || "0");
  if (heldRaw < requiredRaw) {
    const held = Number(heldRaw) / 10 ** mintInfo.decimals;
    return fail(
      held > 0
        ? `Not enough tokens: this wallet holds ${held.toLocaleString("en-US")}, and the pool needs ${poolTokens.toLocaleString("en-US")} (80%).`
        : "The connected wallet holds none of this coin. Connect the wallet that created it."
    );
  }
  if (sol < MIN_REQUIRED_SOL) {
    return fail(
      `Not enough SOL: your wallet has ${sol.toFixed(4)} SOL, and creating the pool needs about ${MIN_REQUIRED_SOL} SOL ` +
        `(${initialSol} SOL liquidity + 0.01 SOL fee + ~0.03 SOL Solana/Meteora account rent).`
    );
  }

  // 4. Official Meteora constant-product pool, with the creator's LP locked forever
  const created = await AmmImpl.createPermissionlessConstantProductPoolWithConfig2(
    connection,
    payer,
    mint,
    SOL_MINT,
    new BN(requiredRaw.toString()),
    new BN(Math.round(initialSol * LAMPORTS_PER_SOL)),
    POOL_CONFIG,
    { lockLiquidity: true }
  );
  const parts = (Array.isArray(created) ? created : [created]).filter(Boolean);
  if (!parts.length) return fail("Meteora returned no pool instructions. Please try again.", 502);

  const feeIx = SystemProgram.transfer({
    fromPubkey: payer,
    toPubkey: treasury(),
    lamports: Math.round(SERVICE_FEE_SOL * LAMPORTS_PER_SOL),
  });
  const { blockhash } = await connection.getLatestBlockhash("confirmed");

  // One transaction if it fits, otherwise create pool first, then lock (signed together)
  const single = withBudget(parts.flatMap((t) => t.instructions || []), [feeIx]);
  single.recentBlockhash = blockhash;
  single.feePayer = payer;
  let txs = [single];
  if (!fits(single)) {
    txs = parts.map((p, i) => {
      const t = withBudget(p.instructions || [], i === 0 ? [feeIx] : []);
      t.recentBlockhash = blockhash;
      t.feePayer = payer;
      return t;
    });
  }

  // 5. Test-run the first transaction on mainnet; nothing reaches the wallet if it would fail
  const sim = await connection.simulateTransaction(txs[0]);
  if (sim?.value?.err) return fail(explainSimulation(sim, sol, MIN_REQUIRED_SOL));

  return { mode: "create", poolAddress: poolAddress.toBase58(), txs, poolTokens, initialSol };
}

async function handle({ creatorWallet, tokenMint, solAmount }) {
  const initialSol = solAmount == null || solAmount === "" ? 0.01 : Number(solAmount);
  if (!LIQUIDITY_OPTIONS.includes(initialSol)) {
    return NextResponse.json({ error: `Starting liquidity must be one of: ${LIQUIDITY_OPTIONS.join(", ")} SOL.` }, { status: 400 });
  }
  if (!isAddr(creatorWallet)) return NextResponse.json({ error: "Invalid creator wallet address." }, { status: 400 });
  if (!isAddr(tokenMint)) return NextResponse.json({ error: "Invalid Solana SPL token contract address." }, { status: 400 });

  let payer;
  let mint;
  try {
    payer = new PublicKey(creatorWallet);
    mint = new PublicKey(tokenMint);
  } catch {
    return NextResponse.json({ error: "Invalid Solana address." }, { status: 400 });
  }

  const out = await withRpc((connection) => build(connection, payer, mint, initialSol));
  if (out.error) {
    const { status, ...body } = out;
    return NextResponse.json(body, { status });
  }
  const txListBase64 = out.txs.map(serialize);
  return NextResponse.json({
    mode: out.mode,
    poolAddress: out.poolAddress,
    poolTokens: out.poolTokens || null,
    initialSol: out.initialSol || null,
    txBase64: txListBase64[0],
    txListBase64,
  });
}

async function respond(getParams) {
  try {
    return await handle(await getParams());
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Could not prepare the Meteora pool. Please try again." },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  return respond(async () => {
    const { searchParams } = new URL(request.url);
    return {
      creatorWallet: String(searchParams.get("creatorWallet") || "").trim(),
      tokenMint: String(searchParams.get("tokenMint") || "").trim(),
      solAmount: searchParams.get("solAmount"),
    };
  });
}

export async function POST(request) {
  return respond(async () => {
    const body = await request.json().catch(() => ({}));
    return {
      creatorWallet: String(body?.creatorWallet || "").trim(),
      tokenMint: String(body?.tokenMint || "").trim(),
      solAmount: body?.solAmount,
    };
  });
}
