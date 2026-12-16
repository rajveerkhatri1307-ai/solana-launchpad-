// Fees from a graduated coin's Meteora DAMM v2 pool. At graduation the pool's liquidity is split
// into two permanently locked positions (treasury and creator); each owner collects that
// position's trading fees here. Tested end to end against Meteora's real programs.
import { CpAmm, getTokenProgram } from "@meteora-ag/cp-amm-sdk";

// One claim transaction per position the wallet owns in this pool.
export async function buildClaimPoolFeeTxs(connection, dammPool, owner) {
  const amm = new CpAmm(connection);
  const ps = await amm.fetchPoolState(dammPool);
  const positions = await amm.getUserPositionByPool(dammPool, owner);
  return Promise.all(
    positions.map((p) =>
      amm.claimPositionFee({
        owner,
        position: p.position,
        pool: dammPool,
        positionNftAccount: p.positionNftAccount,
        tokenAMint: ps.tokenAMint,
        tokenBMint: ps.tokenBMint,
        tokenAVault: ps.tokenAVault,
        tokenBVault: ps.tokenBVault,
        tokenAProgram: getTokenProgram(ps.tokenAFlag),
        tokenBProgram: getTokenProgram(ps.tokenBFlag),
      })
    )
  );
}
