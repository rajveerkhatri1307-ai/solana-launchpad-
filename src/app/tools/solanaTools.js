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
export async function sendAll(connection, wallet, txs, onStatus = () => {}) {
  const payer = needWallet(wallet);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  txs.forEach((t) => {
    t.recentBlockhash = blockhash;
    t.feePayer = payer;
  });

  for (let i = 0; i < txs.length; i++) {
    const sim = await connection.simulateTransaction(txs[i]).catch(() => null);
    if (sim?.value?.err) {
      const logs = (sim.value.logs || []).filter((l) => /error|failed|insufficient/i.test(l)).slice(-2).join(" | ");
      throw new Error(`Test run failed${txs.length > 1 ? ` for transaction ${i + 1}` : ""}, so nothing was sent: ${logs || JSON.stringify(sim.value.err)}`);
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
  return lists.flat().filter((a) => {
    const info = a.account.data.parsed?.info;
    return info && info.tokenAmount?.amount === "0" && info.state !== "frozen" && !info.isNative;
  });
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

export async function lockMetadata(connection, wallet, mintStr, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  const meta = await readMetadata(connection, m.mint);
  if (!meta) throw new Error("This token has no Metaplex metadata account.");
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
    return rows.slice(0, 20).map((h) => ({ account: h.account || "", owner: h.owner || "", amount: Number(h.amount) || 0, pct: Number(h.pct) || 0 }));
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
  }));
}

export async function holderSnapshot(connection, mintStr) {
  const m = await getMintMeta(connection, mintStr);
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
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.error) throw new Error(json?.error?.message || `The Solana server refused the holder list (HTTP ${res.status}). Try again in a minute.`);
  const accs = json.result || [];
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
    let raw = 0n;
    for (let j = 7; j >= 0; j--) raw = (raw << 8n) | BigInt(d[32 + j]);
    if (raw > 0n) {
      const owner = new PublicKey(d.subarray(0, 32)).toBase58();
      byOwner.set(owner, (byOwner.get(owner) || 0n) + raw);
    }
    if (i % 5000 === 4999) await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
  }
  const rows = [...byOwner]
    .map(([owner, raw]) => ({ owner, amount: Number(raw) / 10 ** m.decimals, pct: (Number(raw) / Number(m.supplyRaw || 1n)) * 100 }))
    .sort((a, b) => b.amount - a.amount);
  return { meta: m, rows };
}

export async function marketInfo(mintStr) {
  const mint = toPubkey(mintStr, "token mint (CA)").toBase58();
  const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`);
  const pairs = ((await res.json().catch(() => null))?.pairs || []).filter((p) => p.chainId === "solana");
  if (!pairs.length) return null;
  // Only pools where this coin is the base token describe its price and market cap, and a pool whose
  // price is far from the others' (e.g. a mispriced coin-vs-coin pool) is skipped.
  const own = pairs.filter((x) => x.baseToken?.address === mint && Number(x.priceUsd) > 0);
  const prices = own.map((x) => Number(x.priceUsd)).sort((a, b) => a - b);
  const mid = prices.length ? prices[Math.floor(prices.length / 2)] : 0;
  const sane = own.filter((x) => { const r = Number(x.priceUsd) / mid; return r > 0.5 && r < 2; });
  const pick = (sane.length ? sane : own.length ? own : pairs).slice();
  pick.sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0));
  const p = pick[0];
  return {
    pools: pairs.length,
    dex: p.dexId,
    pair: p.pairAddress,
    priceUsd: Number(p.priceUsd || 0),
    liquidityUsd: Number(p.liquidity?.usd || 0),
    marketCap: Number(p.marketCap || p.fdv || 0),
    volume24: Number(p.volume?.h24 || 0),
    change24: p.priceChange?.h24,
    buys24: p.txns?.h24?.buys ?? null,
    sells24: p.txns?.h24?.sells ?? null,
    createdAt: p.pairCreatedAt || null,
    name: p.baseToken?.name,
    symbol: p.baseToken?.symbol,
  };
}

export async function rugReport(connection, mintStr) {
  const m = await getMintMeta(connection, mintStr);
  const [holders, meta, market] = await Promise.all([
    topHolders(connection, m).catch(() => []),
    readMetadata(connection, m.mint).catch(() => null),
    marketInfo(mintStr).catch(() => null),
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
    { label: "Liquidity over $5k", ok: market ? market.liquidityUsd >= 5000 : false, detail: market ? `$${Math.round(market.liquidityUsd).toLocaleString("en-US")} in the main pool` : "No trading pool found" },
    { label: "Standard SPL token", ok: !m.is2022 || null, detail: m.is2022 ? "Token-2022: check its extensions (transfer fees, hooks)" : "Classic SPL token" },
  ];
  const scored = checks.filter((c) => c.ok !== null);
  const score = Math.round((scored.filter((c) => c.ok).length / (scored.length || 1)) * 100);
  return { meta: m, metadata: meta, market, holders, walletHolders, top10Pct, checks, score };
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
