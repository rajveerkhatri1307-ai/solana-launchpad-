import { PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getMint } from "@solana/spl-token";

export async function analyzeWhaleConcentration(connection, mintStr) {
  const mintPk = new PublicKey(mintStr.trim());
  const [mintInfo, largest] = await Promise.all([
    getMint(connection, mintPk),
    connection.getTokenLargestAccounts(mintPk),
  ]);
  const totalSupply = Number(mintInfo.supply) / Math.pow(10, mintInfo.decimals);
  const top10 = (largest.value || new Array()).slice(0, 10).map((acc) => {
    const amt = Number(acc.amount) / Math.pow(10, mintInfo.decimals);
    const pct = totalSupply > 0 ? (amt / totalSupply) * 100 : 0;
    return { address: acc.address.toString(), amount: amt, pct };
  });
  const top10Pct = top10.reduce((s, x) => s + x.pct, 0);
  return { totalSupply, decimals: mintInfo.decimals, top10, top10Pct };
}

export async function inspectWalletHoldings(connection, walletStr) {
  const ownerPk = new PublicKey(walletStr.trim());
  const [lamports, tokenAccts] = await Promise.all([
    connection.getBalance(ownerPk),
    connection.getParsedTokenAccountsByOwner(ownerPk, { programId: TOKEN_PROGRAM_ID }),
  ]);
  const tokens = (tokenAccts.value || new Array())
    .map((item) => {
      const info = item.account?.data?.parsed?.info || {};
      return {
        mint: info.mint || "",
        amount: Number(info.tokenAmount?.uiAmount || 0),
      };
    })
    .filter((t) => t.amount > 0)
    .slice(0, 20);
  return { sol: lamports / LAMPORTS_PER_SOL, totalAccounts: tokenAccts.value?.length || 0, tokens };
}
