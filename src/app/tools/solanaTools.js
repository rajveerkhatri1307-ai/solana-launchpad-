// Shared on-chain engine for the Tools tab. Everything here reads or writes real Solana
// mainnet data through the site's wallet connection (Helius RPC).
import { PublicKey, SystemProgram, Transaction, TransactionInstruction, ComputeBudgetProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  AuthorityType,
  unpackMint,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createBurnCheckedInstruction,
  createTransferCheckedInstruction,
  createCloseAccountInstruction,
  createSetAuthorityInstruction,
  createMintToCheckedInstruction,
} from "@solana/spl-token";
import { pickTradingPool } from "../pickPool";
import { siteJson } from "./siteJson";
import { ACCOUNT_RENT } from "./calc";

export const METADATA_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const PRIORITY = [
  ComputeBudgetProgram.setComputeUnitLimit({ units: 300000 }),
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100000 }),
];

export function toPubkey(str, label = "address") {
  const s = String(str || "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) throw new Error(`Enter a valid Solana ${label}.`);
  try {
    return new PublicKey(s);
  } catch {
    throw new Error(`Enter a valid Solana ${label}.`);
  }
}

// Exact decimal string -> raw integer amount (no floating-point rounding)
export function parseAmount(str, decimals) {
  const s = String(str || "").trim().replace(/,/g, "");
  if (!/^\d*\.?\d*$/.test(s) || !s || s === ".") throw new Error("Enter a valid amount.");
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) throw new Error(`This token supports at most ${decimals} decimal places.`);
  const raw = BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt((frac + "0".repeat(decimals)).slice(0, decimals) || "0");
  if (raw <= 0n) throw new Error("Amount must be greater than zero.");
  return raw;
}

export function formatRaw(raw, decimals, maxFrac = 4) {
  const n = Number(raw) / 10 ** decimals;
  return n.toLocaleString("en-US", { maximumFractionDigits: maxFrac });
}

export async function getMintMeta(connection, mintStr) {
  const mint = toPubkey(mintStr, "token mint (CA)");
  const acc = await connection.getAccountInfo(mint, "confirmed");
  if (!acc) throw new Error("This token was not found on Solana mainnet.");
  const programId = acc.owner.equals(TOKEN_2022_PROGRAM_ID) ? TOKEN_2022_PROGRAM_ID : acc.owner.equals(TOKEN_PROGRAM_ID) ? TOKEN_PROGRAM_ID : null;
  if (!programId) throw new Error("This address is not an SPL token mint.");
  const info = unpackMint(mint, acc, programId);
  return {
    mint,
    programId,
    is2022: programId.equals(TOKEN_2022_PROGRAM_ID),
    decimals: info.decimals,
    supplyRaw: info.supply,
    supply: Number(info.supply) / 10 ** info.decimals,
    mintAuthority: info.mintAuthority ? info.mintAuthority.toBase58() : null,
    freezeAuthority: info.freezeAuthority ? info.freezeAuthority.toBase58() : null,
  };
}

export function needWallet(wallet) {
  if (!wallet?.publicKey) throw new Error("Connect your wallet first.");
  if (typeof wallet.signAllTransactions !== "function" && typeof wallet.signTransaction !== "function" && typeof wallet.sendTransaction !== "function") {
    throw new Error("This wallet can't sign transactions here.");
  }
  return wallet.publicKey;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function confirmLoop(connection, sig, raw, lastValidBlockHeight, label) {
  for (;;) {
    await sleep(2000);
    const st = (await connection.getSignatureStatuses([sig], { searchTransactionHistory: true }).catch(() => null))?.value?.[0];
    if (st?.err) throw new Error(`${label} failed on-chain: ${JSON.stringify(st.err)}`);
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig;
    const h = await connection.getBlockHeight("confirmed").catch(() => 0);
    if (h && h > lastValidBlockHeight) {
      const last = (await connection.getSignatureStatuses([sig], { searchTransactionHistory: true }).catch(() => null))?.value?.[0];
      if (last && !last.err && last.confirmationStatus) return sig;
      throw new Error(`${label} expired before the network picked it up (nothing was charged). Please try again.`);
    }
    if (raw) connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
  }
}

/**
 * Signs (one wallet approval when possible) and sends transactions in order, re-sending each
 * until confirmed. Each tx is test-run first, so a failing one never reaches the network.
 */
/** SOL locked in every newly opened coin account, at Solana's rate right now. */
let rentJob = null;
export function accountRent(connection) {
  rentJob ||= connection
    .getMinimumBalanceForRentExemption(165)
    .then((l) => (l > 0 ? l / LAMPORTS_PER_SOL : ACCOUNT_RENT))
    .catch(() => {
      rentJob = null;
      return ACCOUNT_RENT;
    });
  return rentJob;
}

// What a failed test run means, in words (the program's own message when it isn't one of the usual reasons)
function whyFailed(err, logs) {
  const t = `${JSON.stringify(err)} ${logs}`;
  if (/InvalidAccountForFee|AccountNotFound|InsufficientFundsForFee/.test(t)) return "this wallet has no SOL to pay the network fee.";
  if (/InsufficientFundsForRent/.test(t)) return "Solana doesn't let a wallet hold less than about 0.0004 SOL. Send a new wallet more than that, and leave more than that in yours.";
  if (/insufficient lamports/i.test(t)) return "this wallet doesn't hold enough SOL for it.";
  if (/insufficient funds|"Custom":1\}/i.test(t)) return "this wallet doesn't hold enough for it.";
  if (/account is frozen|"Custom":17\}/i.test(t)) return "that account is frozen by the coin's creator.";
  return logs || JSON.stringify(err);
}

export async function sendAll(connection, wallet, txs, onStatus = () => {}) {
  const payer = needWallet(wallet);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  txs.forEach((t) => {
    t.recentBlockhash = blockhash;
    t.feePayer = payer;
  });

  for (let i = 0; i < txs.length; i++) {
    let sim = await connection.simulateTransaction(txs[i]).catch(() => null);
    if (!sim || sim.value?.err === "BlockhashNotFound") {
      await sleep(1200);
      sim = await connection.simulateTransaction(txs[i]).catch(() => null);
    }
    // never signed blind: burning or revoking can't be undone
    if (!sim?.value) throw new Error("Solana didn't answer the test run, so nothing was sent. Please try again in a minute.");
    if (sim.value.err) {
      const logs = (sim.value.logs || []).filter((l) => /error|failed|insufficient/i.test(l)).slice(-2).join(" | ");
      throw new Error(`Test run failed${txs.length > 1 ? ` for transaction ${i + 1}` : ""}, so nothing was sent: ${whyFailed(sim.value.err, logs)}`);
    }
  }

  const sigs = [];
  if (typeof wallet.signAllTransactions === "function" || typeof wallet.signTransaction === "function") {
    onStatus(txs.length > 1 ? `Approve ${txs.length} transactions in your wallet...` : "Approve in your wallet...");
    const signed = typeof wallet.signAllTransactions === "function" ? await wallet.signAllTransactions(txs) : [];
    for (let i = 0; i < txs.length; i++) {
      const tx = signed[i] || (await wallet.signTransaction(txs[i]));
      const raw = tx.serialize();
      onStatus(txs.length > 1 ? `Confirming ${i + 1} of ${txs.length} on Solana...` : "Confirming on Solana...");
      const sig = await connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 });
      sigs.push(await confirmLoop(connection, sig, raw, lastValidBlockHeight, txs.length > 1 ? `Transaction ${i + 1}` : "Transaction"));
    }
  } else {
    for (let i = 0; i < txs.length; i++) {
      onStatus(`Approve transaction ${i + 1} of ${txs.length}...`);
      const sig = await wallet.sendTransaction(txs[i], connection, { skipPreflight: true, maxRetries: 5 });
      sigs.push(await confirmLoop(connection, sig, null, lastValidBlockHeight, `Transaction ${i + 1}`));
    }
  }
  return sigs;
}

export const newTx = (...ixs) => new Transaction().add(...PRIORITY, ...ixs);

// ---------- creator actions ----------

export async function burnTokens(connection, wallet, mintStr, amountStr, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  const raw = parseAmount(amountStr, m.decimals);
  const ata = getAssociatedTokenAddressSync(m.mint, owner, false, m.programId);
  const bal = await connection.getTokenAccountBalance(ata).catch(() => null);
  if (!bal || BigInt(bal.value.amount) < raw) {
    throw new Error(`You only hold ${bal ? bal.value.uiAmountString : "0"} of this token.`);
  }
  const tx = newTx(createBurnCheckedInstruction(ata, m.mint, owner, raw, m.decimals, [], m.programId));
  const [sig] = await sendAll(connection, wallet, [tx], onStatus);
  return { sig, text: `Burned ${formatRaw(raw, m.decimals)} tokens permanently.` };
}

// lines: "address, amount" (comma, space or tab separated)
export function parseRecipients(text, label = "amount") {
  const rows = [];
  String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const [addr, amt] = line.split(/[\s,;]+/);
      if (!amt) throw new Error(`Line ${i + 1}: add an ${label} after the address.`);
      rows.push({ to: toPubkey(addr, `address on line ${i + 1}`), amount: amt });
    });
  if (!rows.length) throw new Error("Add at least one recipient line: address, amount");
  if (rows.length > 500) throw new Error("Up to 500 recipients per run.");
  return rows;
}

export async function airdropTokens(connection, wallet, mintStr, listText, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  const rows = parseRecipients(listText).map((r) => ({ ...r, raw: parseAmount(r.amount, m.decimals) }));
  const total = rows.reduce((s, r) => s + r.raw, 0n);
  const fromAta = getAssociatedTokenAddressSync(m.mint, owner, false, m.programId);
  const bal = await connection.getTokenAccountBalance(fromAta).catch(() => null);
  if (!bal || BigInt(bal.value.amount) < total) {
    throw new Error(`The airdrop needs ${formatRaw(total, m.decimals)} tokens; you hold ${bal ? bal.value.uiAmountString : "0"}.`);
  }
  // 5 recipients per transaction (each may need a new token account) keeps every tx under Solana's size limit
  const txs = [];
  for (let i = 0; i < rows.length; i += 5) {
    const ixs = rows.slice(i, i + 5).flatMap((r) => {
      const toAta = getAssociatedTokenAddressSync(m.mint, r.to, true, m.programId);
      return [
        createAssociatedTokenAccountIdempotentInstruction(owner, toAta, r.to, m.mint, m.programId),
        createTransferCheckedInstruction(fromAta, m.mint, toAta, owner, r.raw, m.decimals, [], m.programId),
      ];
    });
    txs.push(newTx(...ixs));
  }
  const sigs = await sendAll(connection, wallet, txs, onStatus);
  return { sig: sigs.at(-1), text: `Sent ${formatRaw(total, m.decimals)} tokens to ${rows.length} wallets in ${txs.length} transaction(s).` };
}

export async function multiSendSol(connection, wallet, listText, onStatus) {
  const owner = needWallet(wallet);
  const rows = parseRecipients(listText, "SOL amount").map((r) => ({ ...r, lamports: parseAmount(r.amount, 9) }));
  const total = rows.reduce((s, r) => s + r.lamports, 0n);
  const bal = BigInt(await connection.getBalance(owner, "confirmed"));
  const feeBuffer = BigInt(Math.ceil(rows.length / 18) * 50000);
  if (bal < total + feeBuffer) {
    throw new Error(`You need ${(Number(total + feeBuffer) / LAMPORTS_PER_SOL).toFixed(4)} SOL; your wallet has ${(Number(bal) / LAMPORTS_PER_SOL).toFixed(4)} SOL.`);
  }
  const txs = [];
  for (let i = 0; i < rows.length; i += 18) {
    txs.push(newTx(...rows.slice(i, i + 18).map((r) => SystemProgram.transfer({ fromPubkey: owner, toPubkey: r.to, lamports: r.lamports }))));
  }
  const sigs = await sendAll(connection, wallet, txs, onStatus);
  return { sig: sigs.at(-1), text: `Sent ${(Number(total) / LAMPORTS_PER_SOL).toLocaleString("en-US", { maximumFractionDigits: 9 })} SOL to ${rows.length} wallets.` };
}

async function emptyAccounts(connection, owner) {
  const lists = await Promise.all(
    [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((programId) =>
      connection.getParsedTokenAccountsByOwner(owner, { programId }).then((r) => r.value.map((a) => ({ ...a, programId })))
    )
  );
  const me = owner.toBase58();
  return lists.flat().filter((a) => {
    const info = a.account.data.parsed?.info;
    return info && info.tokenAmount?.amount === "0" && info.state !== "frozen" && !info.isNative && closableBy(info, me);
  });
}

/** Whether `owner` can close this token account (parsed info): its own close authority, no withheld transfer fees,
 *  no confidential balance. One account another key controls made a whole batch fail its test run. */
export function closableBy(info, owner) {
  if (info?.closeAuthority && info.closeAuthority !== owner) return false;
  for (const x of info?.extensions || []) {
    if (x?.extension === "transferFeeAmount" && Number(x.state?.withheldAmount || 0) > 0) return false;
    if (x?.extension === "confidentialTransferAccount") return false;
  }
  return true;
}

export async function previewReclaim(connection, owner) {
  const empty = await emptyAccounts(connection, owner);
  const lamports = empty.reduce((s, a) => s + a.account.lamports, 0);
  return { count: empty.length, sol: lamports / LAMPORTS_PER_SOL };
}

export async function reclaimRent(connection, wallet, onStatus) {
  const owner = needWallet(wallet);
  const empty = await emptyAccounts(connection, owner);
  if (!empty.length) return { text: "No empty token accounts found. Your wallet is already clean." };
  const lamports = empty.reduce((s, a) => s + a.account.lamports, 0);
  const txs = [];
  for (let i = 0; i < empty.length; i += 20) {
    txs.push(newTx(...empty.slice(i, i + 20).map((a) => createCloseAccountInstruction(a.pubkey, owner, owner, [], a.programId))));
  }
  const sigs = await sendAll(connection, wallet, txs, onStatus);
  return { sig: sigs.at(-1), text: `Closed ${empty.length} empty token accounts and got back ${(lamports / LAMPORTS_PER_SOL).toFixed(5)} SOL.` };
}

export async function revokeAuthority(connection, wallet, mintStr, kind, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  const current = kind === "mint" ? m.mintAuthority : m.freezeAuthority;
  const label = kind === "mint" ? "Mint authority" : "Freeze authority";
  if (!current) return { text: `${label} is already revoked for this token.` };
  if (current !== owner.toBase58()) throw new Error(`${label} belongs to ${current.slice(0, 4)}...${current.slice(-4)}, not your connected wallet.`);
  const tx = newTx(
    createSetAuthorityInstruction(m.mint, owner, kind === "mint" ? AuthorityType.MintTokens : AuthorityType.FreezeAccount, null, [], m.programId)
  );
  const [sig] = await sendAll(connection, wallet, [tx], onStatus);
  return { sig, text: `${label} revoked permanently.` };
}

export async function mintMore(connection, wallet, mintStr, amountStr, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  if (!m.mintAuthority) throw new Error("Mint authority is revoked, so no more tokens can ever be minted.");
  if (m.mintAuthority !== owner.toBase58()) throw new Error("Your connected wallet is not this token's mint authority.");
  const raw = parseAmount(amountStr, m.decimals);
  const ata = getAssociatedTokenAddressSync(m.mint, owner, false, m.programId);
  const tx = newTx(
    createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, m.mint, m.programId),
    createMintToCheckedInstruction(m.mint, ata, owner, raw, m.decimals, [], m.programId)
  );
  const [sig] = await sendAll(connection, wallet, [tx], onStatus);
  return { sig, text: `Minted ${formatRaw(raw, m.decimals)} new tokens to your wallet.` };
}

// ---------- Metaplex metadata ----------

export function metadataPda(mint) {
  return PublicKey.findProgramAddressSync([new TextEncoder().encode("metadata"), METADATA_PROGRAM_ID.toBuffer(), mint.toBuffer()], METADATA_PROGRAM_ID)[0];
}

export async function readMetadata(connection, mint) {
  const pda = metadataPda(mint);
  const acc = await connection.getAccountInfo(pda, "confirmed");
  if (!acc || acc.data.length < 70) return null;
  const d = acc.data;
  let o = 1;
  const updateAuthority = new PublicKey(d.subarray(o, o + 32)).toBase58();
  o += 64; // update authority + mint
  const str = () => {
    const len = d.readUInt32LE(o);
    o += 4;
    const s = new TextDecoder().decode(d.subarray(o, o + len)).replace(/\0/g, "").trim();
    o += len;
    return s;
  };
  const name = str();
  const symbol = str();
  const uri = str();
  const sellerFeeBps = d.readUInt16LE(o);
  o += 2;
  let creators = null; // raw Borsh bytes of Vec<Creator>, kept as-is on updates
  if (d[o++] === 1) {
    const n = d.readUInt32LE(o);
    creators = d.subarray(o, o + 4 + n * 34);
    o += 4 + n * 34;
  }
  o += 1; // primary sale happened
  const isMutable = d[o++] === 1;
  // Optional tail (editionNonce, tokenStandard, collection, uses): kept so updates don't erase them
  let collection = null;
  let uses = null;
  try {
    if (d[o++] === 1) o += 1; // edition nonce
    if (d[o++] === 1) o += 1; // token standard
    if (d[o++] === 1) {
      collection = d.subarray(o, o + 33);
      o += 33;
    }
    if (d[o++] === 1) uses = d.subarray(o, o + 17);
  } catch {}
  return { pda, updateAuthority, name, symbol, uri, isMutable, sellerFeeBps, creators, collection, uses };
}

// A Token-2022 coin's own metadata (the TokenMetadata extension inside the mint account), or null.
// Mint layout: 82 bytes, padding to 165, account type at 165, then [type u16][length u16][value] entries.
export function token2022Metadata(data) {
  const d = data instanceof Uint8Array ? data : null;
  if (!d || d.length < 170) return null;
  const view = new DataView(d.buffer, d.byteOffset, d.byteLength);
  let o = 166;
  while (o + 4 <= d.length) {
    const type = view.getUint16(o, true);
    const len = view.getUint16(o + 2, true);
    const v = o + 4;
    if (v + len > d.length) return null;
    if (type === 19 && len >= 76) {
      let p = v + 64; // update authority, then the mint
      const str = () => {
        const n = view.getUint32(p, true);
        p += 4;
        const x = new TextDecoder().decode(d.subarray(p, p + n)).replace(/\0/g, "").trim();
        p += n;
        return x;
      };
      const ua = d.subarray(v, v + 32);
      const name = str();
      const symbol = str();
      const uri = str();
      return { updateAuthority: ua.every((b) => b === 0) ? null : new PublicKey(ua).toBase58(), name, symbol, uri };
    }
    if (type === 0) return null;
    o = v + len;
  }
  return null;
}

/** A coin's name, ticker, logo address and whether they can still change: its Metaplex record, else (Token-2022
 *  coins, e.g. pump.fun's newer ones and PUMP itself) the metadata stored inside the token. kind: "metaplex" | "token2022".
 *  Only the Metaplex kind can be edited or locked with tools 3 and 28. */
export async function readCoinMetadata(connection, mint) {
  const meta = await readMetadata(connection, mint).catch(() => null);
  if (meta) return { ...meta, kind: "metaplex" };
  const acc = await connection.getAccountInfo(mint, "confirmed");
  if (!acc?.owner?.equals?.(TOKEN_2022_PROGRAM_ID)) return null;
  const t = token2022Metadata(acc.data);
  if (!t) return null;
  return { kind: "token2022", pda: mint, ...t, isMutable: Boolean(t.updateAuthority), sellerFeeBps: 0, creators: null, collection: null, uses: null };
}

// Plain words for a Token-2022 coin whose details tools 3 and 28 can't change
export const token2022Note = (meta) =>
  meta.updateAuthority
    ? `${meta.name || "This coin"} keeps its name, ticker and logo inside the token (Token-2022). Only its update authority (${meta.updateAuthority.slice(0, 4)}...${meta.updateAuthority.slice(-4)}) can change or lock them, with the tool of the site that made it.`
    : `${meta.name || "This coin"}'s name, ticker and logo are stored inside the token (Token-2022) and are already locked: nobody can change them.`;

export async function lockMetadata(connection, wallet, mintStr, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  const meta = await readMetadata(connection, m.mint);
  if (!meta) {
    const own = await readCoinMetadata(connection, m.mint).catch(() => null);
    if (own?.kind === "token2022") {
      if (!own.updateAuthority) return { text: token2022Note(own) };
      throw new Error(token2022Note(own));
    }
    throw new Error("This coin has no name and logo record on Solana to lock.");
  }
  if (!meta.isMutable) return { text: "Metadata is already immutable." };
  if (meta.updateAuthority !== owner.toBase58()) throw new Error("Your connected wallet is not this token's metadata update authority.");
  // UpdateMetadataAccountV2: data=None, newUpdateAuthority=None, primarySaleHappened=None, isMutable=Some(false)
  const ix = new TransactionInstruction({
    programId: METADATA_PROGRAM_ID,
    keys: [
      { pubkey: meta.pda, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ],
    data: Uint8Array.from([15, 0, 0, 0, 1, 0]),
  });
  const [sig] = await sendAll(connection, wallet, [newTx(ix)], onStatus);
  return { sig, text: "Metadata is now immutable: name, ticker and logo can never be changed." };
}

// ---------- read-only analysis ----------

export async function walletHoldings(connection, walletStr) {
  const owner = toPubkey(walletStr, "wallet address");
  const [lamports, ...lists] = await Promise.all([
    connection.getBalance(owner, "confirmed"),
    ...[TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((programId) => connection.getParsedTokenAccountsByOwner(owner, { programId })),
  ]);
  const all = lists.flatMap((l) => l.value);
  const tokens = all
    .map((a) => a.account.data.parsed?.info)
    .filter((i) => i && Number(i.tokenAmount?.amount) > 0)
    .map((i) => ({ mint: i.mint, amount: i.tokenAmount.uiAmountString }))
    .sort((a, b) => Number(b.amount) - Number(a.amount));
  const emptyCount = all.filter((a) => a.account.data.parsed?.info?.tokenAmount?.amount === "0").length;
  return { sol: lamports / LAMPORTS_PER_SOL, totalAccounts: all.length, emptyCount, tokens };
}

// Pools, lockers and launch curves are owned by programs: their addresses can't be a person's wallet
const isProgramOwner = (o) => {
  try {
    return Boolean(o) && !PublicKey.isOnCurve(new PublicKey(o).toBytes());
  } catch {
    return false;
  }
};
export async function topHolders(connection, m) {
  let largest;
  try {
    largest = await connection.getTokenLargestAccounts(m.mint, "confirmed");
  } catch (e) {
    // The browser's RPC refused (busy or rate-limited): the site's server reads holders itself
    if (typeof window === "undefined") throw e;
    const r = await fetch(`/api/analyzer?mint=${m.mint.toBase58()}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    const rows = r?.holders || r?.safety?.holders;
    if (!Array.isArray(rows) || !rows.length) throw e;
    return rows.slice(0, 20).map((h) => ({ account: h.account || "", owner: h.owner || "", amount: Number(h.amount) || 0, pct: Number(h.pct) || 0, program: isProgramOwner(h.owner) }));
  }
  const total = Number(m.supplyRaw) || 1;
  const accounts = (largest.value || []).slice(0, 20);
  // Owners of the top token accounts (pools are owned by programs/PDAs)
  const infos = await connection.getMultipleParsedAccounts(accounts.map((a) => a.address)).catch(() => ({ value: [] }));
  return accounts.map((a, i) => ({
    account: a.address.toBase58(),
    owner: infos.value?.[i]?.data?.parsed?.info?.owner || "",
    amount: Number(a.amount) / 10 ** m.decimals,
    pct: (Number(a.amount) / total) * 100,
    program: isProgramOwner(infos.value?.[i]?.data?.parsed?.info?.owner),
  }));
}

const MAX_HOLDERS = 60000; // a full list bigger than this would freeze a phone (JUP: 834,000 holders, a 500 MB answer)
const MAX_LIST_BYTES = 60e6;
const tooManyHolders = (n) => `This coin has ${n ? n.toLocaleString("en-US") : "too many"} holders${n ? "" : " to list here"}. A full list works for coins with up to about ${MAX_HOLDERS.toLocaleString("en-US")}. See its biggest ones with Top Holders & Whales.`;
/** How many wallets hold a coin (Jupiter's index), null when it isn't known. */
export async function holderCount(mint) {
  try {
    const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${mint}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    const t = ((await r.json()) || []).find((x) => x?.id === mint);
    return Number(t?.holderCount) > 0 ? Number(t.holderCount) : null;
  } catch {
    return null;
  }
}
// A JSON answer read up to `max` bytes: a longer one is dropped instead of freezing the page
async function jsonUpTo(res, max, why) {
  if (!res.body?.getReader) return res.json().catch(() => null);
  const reader = res.body.getReader();
  const text = new TextDecoder();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      reader.cancel().catch(() => {});
      throw new Error(why);
    }
    parts.push(text.decode(value, { stream: true }));
  }
  try {
    return JSON.parse(parts.join("") + text.decode());
  } catch {
    return null;
  }
}

export async function holderSnapshot(connection, mintStr) {
  const m = await getMintMeta(connection, mintStr);
  const count = await holderCount(m.mint.toBase58());
  if (count > MAX_HOLDERS) throw new Error(tooManyHolders(count));
  const filters = [{ memcmp: { offset: 0, bytes: m.mint.toBase58() } }];
  if (!m.is2022) filters.unshift({ dataSize: 165 });
  // Only the owner (bytes 32-63) and amount (64-71) of each token account: big coins have
  // hundreds of thousands of holders, and the full parsed accounts froze the browser.
  // Raw JSON-RPC call: web3.js validates every account in the reply, which alone froze the
  // page for coins with hundreds of thousands of holders.
  const res = await fetch(connection.rpcEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getProgramAccounts",
      params: [m.programId.toBase58(), { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 32, length: 40 }, filters }],
    }),
  });
  const json = await jsonUpTo(res, MAX_LIST_BYTES, tooManyHolders(count));
  if (!res.ok || !json || json.error) throw new Error(json?.error?.message || `The Solana server refused the holder list (HTTP ${res.status}). Try again in a minute.`);
  const accs = json.result || [];
  // some servers answer an empty list instead of an error: try another (a coin always has a holder)
  if (!accs.length) throw new Error("The Solana server sent back an empty holder list. Try again in a minute.");
  const byOwner = new Map();
  const b64 = (str) => {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
    return out;
  };
  for (let i = 0; i < accs.length; i++) {
    const enc = accs[i]?.account?.data?.[0];
    const d = enc ? b64(enc) : null;
    if (!d || d.length < 40) continue;
    // 40 bytes = owner + amount as asked; a server that ignores the slice sends the whole account (165+ bytes:
    // mint 0-31, owner 32-63, amount 64-71), which read as the slice made every holder the coin itself
    const o = d.length >= 72 ? 32 : 0;
    let raw = 0n;
    for (let j = 7; j >= 0; j--) raw = (raw << 8n) | BigInt(d[o + 32 + j]);
    if (raw > 0n) {
      const owner = new PublicKey(d.subarray(o, o + 32)).toBase58();
      byOwner.set(owner, (byOwner.get(owner) || 0n) + raw);
    }
    if (i % 5000 === 4999) await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
  }
  const rows = [...byOwner]
    .map(([owner, raw]) => ({ owner, amount: Number(raw) / 10 ** m.decimals, pct: (Number(raw) / Number(m.supplyRaw || 1n)) * 100 }))
    .sort((a, b) => b.amount - a.amount);
  // every balance read as held by the coin's own address = a misread answer, not a fact: try another server
  // (a coin can truly have one holder: an unbought launch has only its bonding curve)
  if (rows.length === 1 && rows[0].owner === m.mint.toBase58()) throw new Error("The Solana server's holder list couldn't be read. Try again in a minute.");
  return { meta: m, rows, accounts: accs.length };
}

// Every pool of a coin on DexScreener. Throws when it can't be read, so a busy source is never shown as "no pool".
export async function coinPairs(mintStr) {
  const mint = toPubkey(mintStr, "token mint (CA)").toBase58();
  for (const url of [`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`, `https://api.dexscreener.com/latest/dex/tokens/${mint}`]) {
    try {
      const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(9000) });
      if (!r.ok) continue;
      const j = await r.json();
      return (Array.isArray(j) ? j : j?.pairs || []).filter((p) => p?.chainId === "solana");
    } catch {}
  }
  throw new Error("DexScreener is busy right now. Try again in a minute.");
}

// The coin's own pools (it is the coin being priced), its busiest one first
export function ownPools(pairs, mint) {
  const own = (pairs || []).filter((p) => p.baseToken?.address === mint && Number(p.priceUsd) > 0);
  const main = pickTradingPool(own, mint) || [...own].sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0))[0] || null;
  return { main, own };
}

// Price, market cap, liquidity, holders and 24h figures of many coins at once: Jupiter's (every pool of the coin
// together, 100 coins a call), DexScreener's busiest pool for the ones Jupiter can't price. A figure nobody has is null.
export async function coinInfo(mints) {
  const out = {};
  const list = [...new Set((mints || []).filter(Boolean))];
  const n = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const parts = [];
  for (let i = 0; i < list.length; i += 100) parts.push(list.slice(i, i + 100));
  await Promise.all(
    parts.map(async (part) => {
      const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${part.join(",")}`, { cache: "no-store", signal: AbortSignal.timeout(9000) }).catch(() => null);
      const j = r?.ok ? await r.json().catch(() => null) : null;
      for (const t of Array.isArray(j) ? j : []) {
        const d = t.stats24h || {};
        out[t.id] = {
          symbol: t.symbol || "",
          name: t.name || "",
          icon: t.icon || "",
          priceUsd: n(t.usdPrice),
          marketCap: n(t.mcap) ?? n(t.fdv),
          liquidityUsd: n(t.liquidity),
          change24: n(d.priceChange),
          volume24: d.buyVolume != null || d.sellVolume != null ? (n(d.buyVolume) || 0) + (n(d.sellVolume) || 0) : null,
          organic24: d.buyOrganicVolume != null || d.sellOrganicVolume != null ? (n(d.buyOrganicVolume) || 0) + (n(d.sellOrganicVolume) || 0) : null,
          traders24: n(d.numTraders),
          buys24: n(d.numBuys),
          sells24: n(d.numSells),
          holders: n(t.holderCount),
          dev: t.dev || "",
          verified: Boolean(t.isVerified),
          createdAt: Date.parse(t.firstPool?.createdAt || t.createdAt || "") || null,
          source: "Jupiter",
        };
      }
    })
  );
  const rest = list.filter((m) => !(out[m]?.priceUsd > 0));
  const groups = [];
  for (let i = 0; i < rest.length && i < 60; i += 10) groups.push(rest.slice(i, i + 10));
  await Promise.all(
    groups.map(async (part) => {
      const r = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${part.join(",")}`, { cache: "no-store", signal: AbortSignal.timeout(9000) }).catch(() => null);
      const pairs = ((r?.ok ? await r.json().catch(() => null) : null)?.pairs || []).filter((p) => p?.chainId === "solana");
      for (const m of part) {
        const { main: p } = ownPools(pairs, m);
        if (!p) continue;
        out[m] = {
          ...(out[m] || {}),
          symbol: out[m]?.symbol || p.baseToken?.symbol || "",
          name: out[m]?.name || p.baseToken?.name || "",
          icon: out[m]?.icon || p.info?.imageUrl || "",
          priceUsd: n(p.priceUsd),
          marketCap: n(p.marketCap) ?? n(p.fdv),
          liquidityUsd: n(p.liquidity?.usd),
          change24: n(p.priceChange?.h24),
          volume24: n(p.volume?.h24),
          buys24: n(p.txns?.h24?.buys),
          sells24: n(p.txns?.h24?.sells),
          createdAt: p.pairCreatedAt || out[m]?.createdAt || null,
          source: "DexScreener",
        };
      }
    })
  );
  return out;
}

// The coin's figures now: its pools (DexScreener) with the site's own verified quote on top (the price robot's:
// on-chain for a coin on its bonding curve), so a tool shows the same price as the coin's page. null = no market.
// quote tokens whose dollar value pools can't fake: SOL, USDC, USDT, USD1, PYUSD
const DEEP_QUOTES = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
]);

/** A coin's liquidity, 24h volume and trades over all its real pools (DexScreener pairs of the coin, `main` = its
 *  busiest one). A coin's price is where it trades most right now, but its liquidity is all its pools together:
 *  PUMP's busiest pool by trades held $36K of its $28M. Only pools against SOL or a dollar coin count (a pool
 *  against a token with a made-up price can claim any liquidity), plus the main pool itself. null = no figure. */
export function poolTotals(own, main) {
  const real = (own || []).filter((x) => (x === main || DEEP_QUOTES.has(x.quoteToken?.address)) && x.liquidity?.usd != null && Number(x.liquidity.usd) >= 500);
  if (!real.length) return null;
  const total = (f) => real.reduce((s, x) => s + (Number(f(x)) || 0), 0);
  return { count: real.length, liquidity: total((x) => x.liquidity.usd), volume24: total((x) => x.volume?.h24), buys24: total((x) => x.txns?.h24?.buys), sells24: total((x) => x.txns?.h24?.sells) };
}

export async function marketInfo(mintStr) {
  const mint = toPubkey(mintStr, "token mint (CA)").toBase58();
  const [pairs, q, jup] = await Promise.all([
    coinPairs(mint).catch((e) => e),
    siteJson(`/api/quote?mint=${mint}`, { ms: 9000 }).then((d) => d?.quote || null, () => null),
    coinInfo([mint]).then((r) => r[mint] || null, () => null),
  ]);
  if (pairs instanceof Error && !q) throw pairs;
  const { main: p, own } = ownPools(pairs instanceof Error ? [] : pairs, mint);
  if (!p && !q) return null;
  const sure = q?.price > 0 && ["verified", "exact"].includes(q.status);
  const pick = (a, b) => (sure && a != null ? Number(a) : b != null ? Number(b) : a != null ? Number(a) : null);
  const born = [Number(q?.born) || 0, ...own.map((x) => Number(x.pairCreatedAt) || 0)].filter((t) => t > 0);
  const onCurve = Boolean(q?.onCurve);
  const tot = onCurve ? null : poolTotals(own, p);
  // Jupiter's figure covers every pool of the coin; DexScreener lists at most 30 of them (BONK: $0.6M of $5.5M)
  const allLiq = onCurve ? null : jup?.liquidityUsd > 0 ? jup.liquidityUsd : tot ? tot.liquidity : null;
  return {
    pools: own.length,
    dex: onCurve ? "pump.fun curve" : p?.dexId || "",
    pair: q?.pool || p?.pairAddress || "",
    onCurve,
    checked: sure,
    priceUsd: pick(q?.price, p?.priceUsd) || 0,
    liquidityUsd: allLiq ?? (pick(q?.liq, p?.liquidity?.usd) || 0),
    mainLiquidityUsd: pick(q?.liq, p?.liquidity?.usd) || 0,
    liquidityPools: allLiq != null ? Math.max(tot?.count || 0, 2) : 1, // 2+ = "across its pools"
    marketCap: pick(q?.mcap, p?.marketCap || p?.fdv) || 0,
    volume24: tot ? Math.max(tot.volume24, Number(p?.volume?.h24) || 0) : pick(q?.vol, p?.volume?.h24) || 0,
    change24: pick(q?.pc?.h24, p?.priceChange?.h24),
    change1: pick(q?.pc?.h1, p?.priceChange?.h1),
    buys24: tot ? tot.buys24 : p?.txns?.h24?.buys ?? null,
    sells24: tot ? tot.sells24 : p?.txns?.h24?.sells ?? null,
    createdAt: born.length ? Math.min(...born) : null,
    name: p?.baseToken?.name || "",
    symbol: p?.baseToken?.symbol || "",
  };
}

export async function rugReport(connection, mintStr) {
  const m = await getMintMeta(connection, mintStr);
  const [holders, meta, market] = await Promise.all([
    topHolders(connection, m).catch(() => []),
    readCoinMetadata(connection, m.mint).catch(() => null),
    marketInfo(mintStr).catch(() => undefined), // undefined: couldn't be read (never shown as "no pool")
  ]);
  // Exclude accounts owned by programs/pools (off-curve owners) from "whale" concentration
  const isWallet = (o) => {
    try {
      return o && PublicKey.isOnCurve(new PublicKey(o).toBytes());
    } catch {
      return false;
    }
  };
  const walletHolders = holders.filter((h) => isWallet(h.owner));
  const top10Pct = walletHolders.slice(0, 10).reduce((s, h) => s + h.pct, 0);
  const checks = [
    { label: "Mint authority revoked", ok: !m.mintAuthority, detail: m.mintAuthority ? "Creator can mint unlimited new tokens" : "Supply is fixed forever" },
    { label: "Freeze authority revoked", ok: !m.freezeAuthority, detail: m.freezeAuthority ? "Creator can freeze holders' tokens" : "Nobody can freeze your tokens" },
    { label: "Metadata immutable", ok: meta ? !meta.isMutable : null, detail: meta ? (meta.isMutable ? "Name/logo can still be changed" : "Name/logo locked") : "No metadata found" },
    { label: "Top-10 wallets under 30%", ok: walletHolders.length ? top10Pct < 30 : null, detail: walletHolders.length ? `Top-10 wallets hold ${top10Pct.toFixed(1)}% (pools excluded)` : "Holder data unavailable" },
    {
      label: "Liquidity over $5k",
      ok: market ? market.liquidityUsd >= 5000 : market === undefined ? null : false,
      detail: market ? `$${Math.round(market.liquidityUsd).toLocaleString("en-US")} ${market.onCurve ? "in its bonding curve" : market.liquidityPools > 1 ? "across all its pools" : "in its pool"}` : market === undefined ? "Couldn't read its pools right now" : "No trading pool found",
    },
    { label: "Standard SPL token", ok: !m.is2022 || null, detail: m.is2022 ? "Token-2022: check its extensions (transfer fees, hooks)" : "Classic SPL token" },
  ];
  const scored = checks.filter((c) => c.ok !== null);
  const score = Math.round((scored.filter((c) => c.ok).length / (scored.length || 1)) * 100);
  return { meta: m, metadata: meta, market: market || null, holders, walletHolders, top10Pct, checks, score };
}

export function toCsv(rows) {
  const head = "rank,owner,amount,percent";
  return [head, ...rows.map((r, i) => `${i + 1},${r.owner},${r.amount},${r.pct.toFixed(6)}`)].join("\n");
}

export function downloadText(filename, text, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
