import { PublicKey, Transaction } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddress,
  createBurnInstruction,
  createTransferInstruction,
  createAssociatedTokenAccountInstruction,
  createCloseAccountInstruction,
} from "@solana/spl-token";

export async function scanMintSafety(connection, mintStr) {
  const info = await connection.getParsedAccountInfo(new PublicKey(mintStr.trim()));
  const parsed = info?.value?.data?.parsed?.info;
  if (!parsed) throw new Error("Token mint not found on Solana Mainnet.");
  return {
    supply: (Number(parsed.supply || 0) / Math.pow(10, parsed.decimals || 6)).toLocaleString("en-US"),
    mintRevoked: !parsed.mintAuthority,
    freezeRevoked: !parsed.freezeAuthority,
  };
}

export async function executeBurnTokens(connection, wallet, mintStr, amount) {
  const mintPk = new PublicKey(mintStr.trim());
  const info = await connection.getParsedAccountInfo(mintPk);
  const decimals = info?.value?.data?.parsed?.info?.decimals ?? 6;
  const ata = await getAssociatedTokenAddress(mintPk, wallet.publicKey);
  const rawAmt = BigInt(Math.round(Number(amount) * Math.pow(10, decimals)));
  const tx = new Transaction().add(createBurnInstruction(ata, mintPk, wallet.publicKey, rawAmt));
  const sig = await wallet.sendTransaction(tx, connection);
  await connection.confirmTransaction(sig, "confirmed");
}

export async function executeBulkAirdrop(connection, wallet, mintStr, lines) {
  const mintPk = new PublicKey(mintStr.trim());
  const info = await connection.getParsedAccountInfo(mintPk);
  const decimals = info?.value?.data?.parsed?.info?.decimals ?? 6;
  const senderAta = await getAssociatedTokenAddress(mintPk, wallet.publicKey);
  const tx = new Transaction();

  for (const line of lines) {
    const parts = line.split(/[,\s]+/);
    const destPk = new PublicKey(parts.at(0));
    const qty = Number(parts.at(1) || 0);
    if (!qty || qty <= 0) continue;
    const destAta = await getAssociatedTokenAddress(mintPk, destPk);
    const destInfo = await connection.getAccountInfo(destAta);
    if (!destInfo) {
      tx.add(createAssociatedTokenAccountInstruction(wallet.publicKey, destAta, destPk, mintPk));
    }
    tx.add(createTransferInstruction(senderAta, destAta, wallet.publicKey, BigInt(Math.round(qty * Math.pow(10, decimals)))));
  }

  const sig = await wallet.sendTransaction(tx, connection);
  await connection.confirmTransaction(sig, "confirmed");
}

export async function executeReclaimRent(connection, wallet) {
  const accounts = await connection.getParsedTokenAccountsByOwner(wallet.publicKey, { programId: TOKEN_PROGRAM_ID });
  const empty = accounts.value.filter((a) => Number(a.account.data.parsed.info.tokenAmount.uiAmount || 0) === 0);
  if (empty.length === 0) return "No empty token accounts found—your wallet is already clean!";
  const batch = empty.slice(0, 12);
  const tx = new Transaction();
  batch.forEach((acc) => tx.add(createCloseAccountInstruction(acc.pubkey, wallet.publicKey, wallet.publicKey)));
  const sig = await wallet.sendTransaction(tx, connection);
  await connection.confirmTransaction(sig, "confirmed");
  return `Closed ${batch.length} empty accounts and reclaimed ~${(batch.length * 0.002039).toFixed(4)} SOL!`;
}
