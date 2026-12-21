// Everything a coin's creator can collect, read on-chain and claimed in one go ("Claim everything"):
//   - curve trading fees (Meteora Dynamic Bonding Curve, creator's 0.4% of every trade before graduation)
//   - pool trading fees of the creator's locked position in the graduated DAMM v2 pool
//   - the creator's 5% in its Jupiter Lock escrow (released at graduation)
// One transaction per claim (they don't fit in one), signed together with one wallet approval.
// Each pays straight to the creator's wallet; the site never holds anything.
import { PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { NATIVE_MINT } from "@solana/spl-token";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { CpAmm, getUnClaimLpFee } from "@meteora-ag/cp-amm-sdk";
import { buildClaimPoolFeeTxs } from "./poolFees";
import { readCreatorLock, buildClaimCreatorLockTx } from "./creatorLock";

const MAX_U64 = new BN("18446744073709551615");
const MIN_SOL = 0.000_01; // below this a claim isn't worth its network fee

// { curveSol, poolSol, lockTokens, lockClaimed, total } for the creator `owner`.
export async function readCreatorEarnings(connection, { pool, dammPool, mint, owner, graduated }) {
  const out = { curveSol: 0, poolSol: 0, lockTokens: 0, lockClaimed: 0 };
  const client = new DynamicBondingCurveClient(connection, "confirmed");
  const jobs = [
    client.state.getPool(new PublicKey(pool)).then((p) => {
      const st = p?.poolState || p;
      out.curveSol = Number(st?.creatorQuoteFee?.toString?.() || 0) / 1e9;
    }),
  ];
  if (graduated && dammPool) {
    jobs.push(
      (async () => {
        const amm = new CpAmm(connection);
        const positions = await amm.getUserPositionByPool(new PublicKey(dammPool), new PublicKey(owner));
        if (!positions.length) return;
        const ps = await amm.fetchPoolState(new PublicKey(dammPool));
        const solIsA = ps.tokenAMint.equals(NATIVE_MINT);
        const now = Math.floor(Date.now() / 1000);
        for (const pos of positions) {
          const f = getUnClaimLpFee(ps, pos.positionState, now);
          out.poolSol += Number((solIsA ? f.feeTokenA : f.feeTokenB).toString()) / 1e9;
        }
      })()
    );
    jobs.push(
      readCreatorLock(connection, pool, mint).then((l) => {
        if (l.exists && l.recipient === new PublicKey(owner).toBase58()) {
          out.lockTokens = l.remaining;
          out.lockClaimed = l.claimed;
        }
      })
    );
  }
  await Promise.allSettled(jobs);
  return out;
}

// The claims worth sending right now, as [{ label, tx }], from the earnings read above.
export async function buildCreatorClaims(connection, { pool, dammPool, mint, owner, graduated }, earnings) {
  const me = new PublicKey(owner);
  const out = [];
  if (earnings.curveSol >= MIN_SOL) {
    const client = new DynamicBondingCurveClient(connection, "confirmed");
    const tx = await client.creator.claimCreatorTradingFee({ creator: me, payer: me, pool: new PublicKey(pool), maxBaseAmount: new BN(0), maxQuoteAmount: MAX_U64 });
    out.push({ label: `${earnings.curveSol.toFixed(4)} SOL trading fees`, tx });
  }
  if (graduated && dammPool && earnings.poolSol >= MIN_SOL) {
    for (const tx of await buildClaimPoolFeeTxs(connection, new PublicKey(dammPool), me)) out.push({ label: `${earnings.poolSol.toFixed(4)} SOL pool fees`, tx });
  }
  if (graduated && earnings.lockTokens > 0) {
    out.push({ label: `${Math.round(earnings.lockTokens).toLocaleString("en-US")} tokens (your 5%)`, tx: await buildClaimCreatorLockTx(connection, pool, mint, me) });
  }
  return out;
}
