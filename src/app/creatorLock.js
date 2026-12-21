// The creator's 5% of a coin launched on CreateCrypto. At graduation Meteora's program moves it into a
// Jupiter Lock escrow (program LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn) whose recipient is the
// coin's creator; our settings release all of it one second after graduation. These helpers read
// that escrow and build the same claim lock.jup.ag sends (claim_v2), so creators claim on our site.
// Tested against the real Jupiter Lock program in a local Solana (LiteSVM).
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { deriveLockerEscrowAddress, deriveBaseKeyForLocker } from "@meteora-ag/dynamic-bonding-curve-sdk";

export const LOCKER_PROGRAM = new PublicKey("LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn");
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const CLAIM_V2 = Uint8Array.from([229, 87, 46, 162, 21, 157, 231, 114]);
const ESCROW_DISC = [244, 119, 183, 4, 73, 116, 135, 195];

export function lockEscrowOf(pool) {
  return deriveLockerEscrowAddress(deriveBaseKeyForLocker(new PublicKey(pool)));
}

const u64 = (buf, off) => {
  let v = 0n;
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(buf[off + i]);
  return v;
};

// { exists, recipient, claimed, remaining } in base units (6 decimals), or { exists: false }.
export async function readCreatorLock(connection, pool, mint) {
  const escrow = lockEscrowOf(pool);
  const acc = await connection.getAccountInfo(escrow);
  if (!acc || !acc.owner.equals(LOCKER_PROGRAM) || !ESCROW_DISC.every((b, i) => acc.data[i] === b)) return { exists: false, escrow: escrow.toBase58() };
  const d = acc.data;
  const recipient = new PublicKey(d.subarray(8, 40));
  const mintKey = new PublicKey(mint);
  const mintAcc = await connection.getAccountInfo(mintKey);
  const tokenProgram = mintAcc?.owner || TOKEN_PROGRAM_ID;
  const escrowToken = getAssociatedTokenAddressSync(mintKey, escrow, true, tokenProgram);
  const bal = await connection.getTokenAccountBalance(escrowToken).catch(() => null);
  return {
    exists: true,
    escrow: escrow.toBase58(),
    recipient: recipient.toBase58(),
    claimed: Number(u64(d, 184)) / 1e6,
    remaining: Number(bal?.value?.amount || 0) / 1e6,
  };
}

// The claim transaction: creates the creator's token account if needed, then claims everything released.
export async function buildClaimCreatorLockTx(connection, pool, mint, owner) {
  const escrow = lockEscrowOf(pool);
  const mintKey = new PublicKey(mint);
  const mintAcc = await connection.getAccountInfo(mintKey);
  const tokenProgram = mintAcc?.owner || TOKEN_PROGRAM_ID;
  const escrowToken = getAssociatedTokenAddressSync(mintKey, escrow, true, tokenProgram);
  const recipientToken = getAssociatedTokenAddressSync(mintKey, owner, true, tokenProgram);
  const [eventAuthority] = PublicKey.findProgramAddressSync([new TextEncoder().encode("__event_authority")], LOCKER_PROGRAM);
  const data = new Uint8Array(8 + 8 + 1);
  data.set(CLAIM_V2, 0);
  data.fill(0xff, 8, 16); // max_amount = u64::MAX (all that is released)
  data[16] = 0; // remaining_accounts_info = None
  const claim = new TransactionInstruction({
    programId: LOCKER_PROGRAM,
    keys: [
      { pubkey: escrow, isSigner: false, isWritable: true },
      { pubkey: mintKey, isSigner: false, isWritable: false },
      { pubkey: escrowToken, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: recipientToken, isSigner: false, isWritable: true },
      { pubkey: MEMO_PROGRAM, isSigner: false, isWritable: false },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
      { pubkey: eventAuthority, isSigner: false, isWritable: false },
      { pubkey: LOCKER_PROGRAM, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });
  return new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(owner, recipientToken, owner, mintKey, tokenProgram),
    claim
  );
}
