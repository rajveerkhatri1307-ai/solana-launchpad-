// Engine for the Advanced tools tab (28-39). Real Solana mainnet reads/writes only.
import { PublicKey, SystemProgram, TransactionInstruction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  NATIVE_MINT,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createSyncNativeInstruction,
  createCloseAccountInstruction,
  createBurnCheckedInstruction,
  createRevokeInstruction,
  unpackMint,
} from "@solana/spl-token";
import {
  METADATA_PROGRAM_ID,
  toPubkey,
  getMintMeta,
  needWallet,
  newTx,
  sendAll,
  readMetadata,
  readCoinMetadata,
  token2022Note,
  closableBy,
  formatRaw,
  coinInfo,
  coinPairs,
  ownPools,
} from "./solanaTools";
import { siteJson } from "./siteJson";

const enc = new TextEncoder();
const u32 = (n) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
};
const u16 = (n) => {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, n, true);
  return b;
};
const borshStr = (s) => {
  const bytes = enc.encode(s);
  return [...u32(bytes.length), ...bytes];
};
const opt = (bytes) => (bytes ? [1, ...bytes] : [0]);

// ---------- 28. Update metadata (name / ticker / logo / links) ----------

export async function currentMetadataJson(uri, mint = "") {
  if (!uri) return null;
  try {
    const r = await fetch(uri.replace(/^ipfs:\/\//, "https://gateway.pinata.cloud/ipfs/"), { signal: AbortSignal.timeout(7000) });
    if (r.ok) return await r.json();
  } catch {}
  // many hosts refuse other websites' browsers: the site's server reads it instead
  return mint ? siteJson(`/api/tool-data?kind=meta&mint=${mint}`).then((d) => d.json || null, () => null) : null;
}

// The instruction that changes a coin's name, ticker and details link (UpdateMetadataAccountV2)
export function metadataUpdateIx(meta, owner, { name, symbol, uri }) {
  // { data: Some(DataV2), updateAuthority: None, primarySaleHappened: None, isMutable: None }
  const dataV2 = [
    ...borshStr(name),
    ...borshStr(symbol),
    ...borshStr(uri),
    ...u16(meta.sellerFeeBps || 0),
    ...opt(meta.creators),
    ...opt(meta.collection),
    ...opt(meta.uses),
  ];
  return new TransactionInstruction({
    programId: METADATA_PROGRAM_ID,
    keys: [
      { pubkey: meta.pda, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ],
    data: Uint8Array.from([15, 1, ...dataV2, 0, 0, 0]),
  });
}

export async function updateMetadata(connection, wallet, mintStr, fields, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  const meta = await readMetadata(connection, m.mint);
  if (!meta) {
    const own = await readCoinMetadata(connection, m.mint).catch(() => null);
    throw new Error(own?.kind === "token2022" ? token2022Note(own) : "This coin has no name and logo record on Solana to change.");
  }
  if (!meta.isMutable) throw new Error("This token's metadata is immutable, so it can never be changed.");
  if (meta.updateAuthority !== owner.toBase58()) throw new Error("Your connected wallet is not this token's metadata update authority.");

  const name = String(fields.name || meta.name).trim();
  const symbol = String(fields.symbol || meta.symbol).trim();
  if (enc.encode(name).length > 32) throw new Error("Name can be at most 32 bytes.");
  if (enc.encode(symbol).length > 10) throw new Error("Ticker can be at most 10 characters.");

  onStatus?.("Uploading new metadata to IPFS...");
  const old = (await currentMetadataJson(meta.uri, m.mint.toBase58())) || {};
  const res = await fetch("/api/token-metadata", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      symbol,
      description: fields.description?.trim() || old.description || "",
      image: fields.image || old.image || "",
      website: fields.website?.trim() || old.external_url || old.extensions?.website || "",
      twitter: fields.twitter?.trim() || old.extensions?.twitter || "",
      telegram: fields.telegram?.trim() || old.extensions?.telegram || "",
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.uri) throw new Error(j.error || "Metadata upload failed.");
  if (enc.encode(j.uri).length > 200) throw new Error("Metadata link is too long.");

  const ix = metadataUpdateIx(meta, owner, { name, symbol, uri: j.uri });
  const [sig] = await sendAll(connection, wallet, [newTx(ix)], onStatus);
  return { sig, text: `Metadata updated: ${name} ($${symbol}). Wallets and explorers may take a few minutes to refresh.` };
}

// ---------- shared: token accounts of a wallet ----------

async function tokenAccounts(connection, owner) {
  const lists = await Promise.all(
    [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((programId) =>
      connection.getParsedTokenAccountsByOwner(owner, { programId }).then((r) => r.value.map((a) => ({ ...a, programId })))
    )
  );
  return lists.flat().map((a) => {
    const info = a.account.data.parsed?.info || {};
    return {
      pubkey: a.pubkey,
      programId: a.programId,
      lamports: a.account.lamports,
      mint: info.mint,
      raw: BigInt(info.tokenAmount?.amount || "0"),
      decimals: info.tokenAmount?.decimals ?? 0,
      ui: Number(info.tokenAmount?.uiAmountString || 0),
      frozen: info.state === "frozen",
      native: Boolean(info.isNative),
      delegate: info.delegate || null,
      delegatedUi: Number(info.delegatedAmount?.uiAmountString || 0),
      closable: closableBy(info, owner.toBase58()),
    };
  });
}

// ---------- 29. Dust sweeper (burn tiny balances + close accounts for rent) ----------

export async function listDust(connection, walletStr) {
  const owner = toPubkey(walletStr, "wallet address");
  const accs = (await tokenAccounts(connection, owner)).filter((a) => a.raw > 0n && !a.frozen && !a.native);
  const prices = await coinInfo(accs.map((a) => a.mint));
  return accs
    .map((a) => {
      const p = prices[a.mint];
      return { ...a, symbol: p?.symbol || a.mint.slice(0, 4) + "...", valueUsd: p?.priceUsd > 0 ? a.ui * p.priceUsd : null };
    })
    .sort((a, b) => (a.valueUsd ?? -1) - (b.valueUsd ?? -1));
}

export async function sweepDust(connection, wallet, selected, onStatus) {
  const owner = needWallet(wallet);
  if (!selected.length) throw new Error("Select at least one token to sweep.");
  // each coin's burn and close stay in the same transaction (8 coins a transaction); an account the wallet can't
  // close (another close authority, withheld fees) is only burned
  const groups = selected.map((a) => [
    createBurnCheckedInstruction(a.pubkey, new PublicKey(a.mint), owner, a.raw, a.decimals, [], a.programId),
    ...(a.closable === false ? [] : [createCloseAccountInstruction(a.pubkey, owner, owner, [], a.programId)]),
  ]);
  const txs = [];
  for (let i = 0; i < groups.length; i += 8) txs.push(newTx(...groups.slice(i, i + 8).flat()));
  const lamports = selected.reduce((s, a) => s + (a.closable === false ? 0 : a.lamports), 0);
  const sigs = await sendAll(connection, wallet, txs, onStatus);
  return { sig: sigs.at(-1), text: `Burned ${selected.length} dust balances and got back ${(lamports / LAMPORTS_PER_SOL).toFixed(5)} SOL of rent.` };
}

// ---------- 30. Wrap / unwrap SOL ----------

export async function wsolBalance(connection, owner) {
  const ata = getAssociatedTokenAddressSync(NATIVE_MINT, owner);
  const bal = await connection.getTokenAccountBalance(ata).catch(() => null);
  return { ata, sol: bal ? Number(bal.value.uiAmountString || 0) : 0, exists: Boolean(bal) };
}

export async function wrapSol(connection, wallet, amountStr, onStatus) {
  const owner = needWallet(wallet);
  const sol = Number(String(amountStr).replace(/,/g, ""));
  if (!(sol > 0)) throw new Error("Enter how much SOL to wrap.");
  const lamports = Math.round(sol * LAMPORTS_PER_SOL);
  const ata = getAssociatedTokenAddressSync(NATIVE_MINT, owner);
  const tx = newTx(
    createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, NATIVE_MINT),
    SystemProgram.transfer({ fromPubkey: owner, toPubkey: ata, lamports }),
    createSyncNativeInstruction(ata)
  );
  const [sig] = await sendAll(connection, wallet, [tx], onStatus);
  return { sig, text: `Wrapped ${sol} SOL into wSOL.` };
}

export async function unwrapSol(connection, wallet, onStatus) {
  const owner = needWallet(wallet);
  const w = await wsolBalance(connection, owner);
  if (!w.exists) return { text: "You have no wrapped SOL (wSOL) account." };
  const [sig] = await sendAll(connection, wallet, [newTx(createCloseAccountInstruction(w.ata, owner, owner))], onStatus);
  return { sig, text: `Unwrapped ${w.sol} wSOL back to SOL (plus the account's rent).` };
}

// ---------- 31. Approval (delegate) revoker ----------

export async function listApprovals(connection, walletStr) {
  const owner = toPubkey(walletStr, "wallet address");
  const accs = (await tokenAccounts(connection, owner)).filter((a) => a.delegate);
  const prices = await coinInfo(accs.map((a) => a.mint));
  return accs.map((a) => ({ ...a, symbol: prices[a.mint]?.symbol || a.mint.slice(0, 4) + "..." }));
}

export async function revokeApprovals(connection, wallet, onStatus) {
  const owner = needWallet(wallet);
  const accs = (await tokenAccounts(connection, owner)).filter((a) => a.delegate);
  if (!accs.length) return { text: "No token approvals found. No app can move your tokens." };
  const txs = [];
  for (let i = 0; i < accs.length; i += 20) {
    txs.push(newTx(...accs.slice(i, i + 20).map((a) => createRevokeInstruction(a.pubkey, owner, [], a.programId))));
  }
  const sigs = await sendAll(connection, wallet, txs, onStatus);
  return { sig: sigs.at(-1), text: `Revoked ${accs.length} token approvals. Those apps can no longer move your tokens.` };
}

// ---------- 32. Transaction inspector ----------

export async function inspectTx(connection, sigStr) {
  const sig = String(sigStr || "").trim().replace(/^https?:\/\/\S+\/tx\//, "").split(/[?#]/)[0];
  if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(sig)) throw new Error("Enter a valid transaction signature (or a Solscan tx link).");
  // Raw JSON-RPC so newer transaction versions (which web3.js 1.x rejects) can be read too
  const res = await fetch(connection.rpcEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getTransaction",
      params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }],
    }),
  });
  const body = await res.json().catch(() => null);
  if (body?.error) throw new Error(`Solana RPC: ${body.error.message || "request failed"}`);
  const tx = body?.result;
  if (!tx) throw new Error("Transaction not found. It may be too new, or on another network.");
  const keyStr = (k) => (typeof k === "string" ? k : typeof k?.pubkey === "string" ? k.pubkey : k?.pubkey?.toBase58?.() || "");
  const keys = tx.transaction.message.accountKeys.map(keyStr);
  const solChanges = keys
    .map((k, i) => ({ account: k, sol: ((tx.meta?.postBalances?.[i] ?? 0) - (tx.meta?.preBalances?.[i] ?? 0)) / LAMPORTS_PER_SOL }))
    .filter((c) => Math.abs(c.sol) >= 0.000001);
  const tokenKey = (b) => `${b.owner}|${b.mint}`;
  const map = new Map();
  for (const b of tx.meta?.preTokenBalances || []) map.set(tokenKey(b), { owner: b.owner, mint: b.mint, pre: Number(b.uiTokenAmount?.uiAmountString || 0), post: 0 });
  for (const b of tx.meta?.postTokenBalances || []) {
    const k = tokenKey(b);
    const row = map.get(k) || { owner: b.owner, mint: b.mint, pre: 0, post: 0 };
    row.post = Number(b.uiTokenAmount?.uiAmountString || 0);
    map.set(k, row);
  }
  const tokenChanges = [...map.values()].map((r) => ({ ...r, delta: r.post - r.pre })).filter((r) => r.delta !== 0);
  const prices = await coinInfo(tokenChanges.map((t) => t.mint));
  tokenChanges.forEach((t) => (t.symbol = prices[t.mint]?.symbol || (t.mint === NATIVE_MINT.toBase58() ? "wSOL" : t.mint.slice(0, 4) + "...")));
  const programs = [...new Set(tx.transaction.message.instructions.map((ix) => ix.program || keyStr(ix.programId)).filter(Boolean))];
  return {
    sig,
    ok: !tx.meta?.err,
    err: tx.meta?.err ? JSON.stringify(tx.meta.err) : null,
    time: tx.blockTime ? new Date(tx.blockTime * 1000) : null,
    feeSol: (tx.meta?.fee || 0) / LAMPORTS_PER_SOL,
    signer: keys[0],
    solChanges,
    tokenChanges,
    programs,
  };
}

// ---------- 33. All pools for a token ----------

export async function allPools(mintStr) {
  const pairs = await coinPairs(mintStr);
  return pairs
    .map((p) => ({
      dex: p.dexId,
      pair: p.pairAddress,
      quote: p.quoteToken?.symbol,
      priceUsd: Number(p.priceUsd || 0),
      liquidityUsd: p.liquidity?.usd == null ? null : Number(p.liquidity.usd), // a bonding curve reports none
      volume24: Number(p.volume?.h24 || 0),
      createdAt: p.pairCreatedAt || null,
    }))
    .sort((a, b) => (b.liquidityUsd || 0) - (a.liquidityUsd || 0) || b.volume24 - a.volume24);
}

// ---------- 34. Dev wallet finder ----------

const PUMP_PROGRAM = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
// The creator a pump.fun coin's bonding curve keeps (bytes 49-80 of the curve account), or ""
async function curveCreator(connection, mint) {
  try {
    const [pda] = PublicKey.findProgramAddressSync([new TextEncoder().encode("bonding-curve"), mint.toBytes()], PUMP_PROGRAM);
    const acc = await connection.getAccountInfo(pda, "confirmed");
    if (!acc?.owner?.equals?.(PUMP_PROGRAM) || acc.data.length < 81) return "";
    const key = acc.data.subarray(49, 81);
    return key.every((b) => b === 0) ? "" : new PublicKey(key).toBase58();
  } catch {
    return "";
  }
}
// Jupiter's record of a coin (its creator "dev" and "createdAt"), or null
async function jupiterToken(mint) {
  try {
    const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${mint}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return ((await r.json()) || []).find((t) => t?.id === mint) || null;
  } catch {
    return null;
  }
}

export async function devWallet(connection, mintStr, onStatus) {
  const m = await getMintMeta(connection, mintStr);
  let before;
  let oldest = null;
  let reachedStart = false;
  for (let page = 0; page < 8; page++) {
    onStatus?.(`Searching the token's history (page ${page + 1})...`);
    const sigs = await connection.getSignaturesForAddress(m.mint, { before, limit: 1000 });
    if (!sigs.length) {
      reachedStart = true;
      break;
    }
    oldest = sigs[sigs.length - 1];
    before = oldest.signature;
    if (sigs.length < 1000) {
      reachedStart = true;
      break;
    }
  }
  if (!oldest) throw new Error("No transactions found for this token.");
  let creator = "";
  let createdAt = oldest.blockTime ? new Date(oldest.blockTime * 1000) : null;
  let createSig = oldest.signature;
  let source = "its first transaction";
  if (reachedStart) {
    const tx = await connection.getParsedTransaction(oldest.signature, { maxSupportedTransactionVersion: 0 });
    const first = tx?.transaction.message.accountKeys[0];
    creator = first?.pubkey ? first.pubkey.toBase58() : String(first || "");
  } else {
    // Too long a history to read back to the start: the creator kept in its pump.fun curve, else Jupiter's record
    onStatus?.("Reading the creator from the coin's own records...");
    const [curve, jup] = await Promise.all([curveCreator(connection, m.mint), jupiterToken(m.mint.toBase58())]);
    creator = curve || jup?.dev || "";
    source = curve ? "its pump.fun curve" : "Jupiter's record of the coin";
    createdAt = jup?.createdAt ? new Date(jup.createdAt) : null;
    createSig = null;
    if (!creator) throw new Error("This token has over 8,000 transactions and no record of its creator, too many to trace it here.");
  }
  if (!creator) throw new Error("Couldn't read the token's first transaction.");
  const owner = new PublicKey(creator);
  const [bal, accs] = await Promise.all([
    connection.getBalance(owner),
    connection.getParsedTokenAccountsByOwner(owner, { mint: m.mint }).catch(() => ({ value: [] })),
  ]);
  const heldRaw = accs.value.reduce((s, a) => s + BigInt(a.account.data.parsed?.info?.tokenAmount?.amount || "0"), 0n);
  return {
    creator,
    source,
    createdAt,
    createSig,
    sol: bal / LAMPORTS_PER_SOL,
    held: formatRaw(heldRaw, m.decimals),
    heldPct: m.supplyRaw > 0n ? (Number(heldRaw) / Number(m.supplyRaw)) * 100 : 0,
    mintAuthority: m.mintAuthority,
    freezeAuthority: m.freezeAuthority,
  };
}

// ---------- 35. Bulk token checker ----------

export async function bulkCheck(connection, text) {
  const mints = [...new Set(String(text || "").split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean))];
  if (!mints.length) throw new Error("Paste at least one token CA.");
  if (mints.length > 25) throw new Error("Check up to 25 tokens at a time.");
  const keys = mints.map((s) => toPubkey(s, "token mint (CA)"));
  const [infos, prices] = await Promise.all([connection.getMultipleAccountsInfo(keys), coinInfo(mints)]);
  return keys.map((k, i) => {
    const acc = infos[i];
    const mint = k.toBase58();
    const p = prices[mint];
    if (!acc) return { mint, error: "Not found" };
    const programId = acc.owner.equals(TOKEN_2022_PROGRAM_ID) ? TOKEN_2022_PROGRAM_ID : acc.owner.equals(TOKEN_PROGRAM_ID) ? TOKEN_PROGRAM_ID : null;
    if (!programId) return { mint, error: "Not a token mint" };
    const info = unpackMint(k, acc, programId);
    return {
      mint,
      symbol: p?.symbol || "?",
      mintRevoked: !info.mintAuthority,
      freezeRevoked: !info.freezeAuthority,
      is2022: programId.equals(TOKEN_2022_PROGRAM_ID),
      liquidityUsd: p?.liquidityUsd ?? null,
      marketCap: p?.marketCap ?? null,
    };
  });
}

// ---------- 39. Live launch checklist ----------

export async function launchChecklist(connection, mintStr) {
  const m = await getMintMeta(connection, mintStr);
  const meta = await readCoinMetadata(connection, m.mint).catch(() => null);
  const mint = m.mint.toBase58();
  const [json, infos, pairs, largest] = await Promise.all([
    meta ? currentMetadataJson(meta.uri, mint) : null,
    coinInfo([mint]).catch(() => ({})),
    coinPairs(mint).catch(() => null), // null = couldn't be read
    connection.getTokenLargestAccounts(m.mint).catch(() => null),
  ]);
  const { main, own } = ownPools(pairs, mint);
  const p = infos[mint]?.priceUsd > 0 ? infos[mint] : null;
  const info = own.find((x) => (x.info?.websites || []).length || (x.info?.socials || []).length)?.info || main?.info || {};
  const live = Boolean(main || p) || (pairs ? false : null);
  const liq = p?.liquidityUsd ?? (main?.liquidity?.usd != null ? Number(main.liquidity.usd) : null);
  const holders = infos[mint]?.holders ?? (largest?.value || []).filter((a) => Number(a.amount) > 0).length;
  const fix = (n) => `use tool ${n}`;
  return [
    {
      label: "Name, ticker and logo on-chain",
      ok: meta ? (json ? Boolean(meta.name && meta.symbol && json.image) : null) : false,
      detail: !meta ? "No name and logo record found" : !json ? `${meta.name} ($${meta.symbol}); couldn't load the logo file to check it` : json.image ? `${meta.name} ($${meta.symbol})` : "Logo missing from metadata: " + fix(28),
    },
    { label: "Mint authority revoked", ok: !m.mintAuthority, detail: m.mintAuthority ? fix(1) : "Supply is fixed" },
    { label: "Freeze authority revoked", ok: !m.freezeAuthority, detail: m.freezeAuthority ? fix(2) + " (needed for pools)" : "Holders can't be frozen" },
    {
      label: "Metadata locked",
      ok: meta ? !meta.isMutable : false,
      detail: !meta ? "No name and logo record to lock" : !meta.isMutable ? (meta.kind === "token2022" ? "Name and logo locked (stored inside the token)" : "Name and logo locked") : meta.kind === "token2022" ? "Stored inside the token: only its update authority can lock it" : `Do this last, once name and logo are final: ${fix(3)}`,
    },
    { label: "Trading now", ok: live, detail: live ? `${main?.dexId || "On Jupiter"}${liq != null ? `, $${Math.round(liq).toLocaleString("en-US")} liquidity` : ""}` : live === null ? "Couldn't read its pools right now" : "No pool yet (curve coins trade on their bonding curve until graduation)" },
    { label: "Liquidity over $1k", ok: liq != null ? liq >= 1000 : live ? null : live, detail: liq != null ? `$${Math.round(liq).toLocaleString("en-US")}` : live ? "On its bonding curve: no pool figure yet" : "No pool yet" },
    { label: "Website or socials on DexScreener", ok: Boolean((info.websites || []).length || (info.socials || []).length), detail: (info.socials || []).length || (info.websites || []).length ? "Profile links found" : "Claim your token's DexScreener profile and add links" },
    { label: "More than 5 holders", ok: holders > 5 || (largest || infos[mint]?.holders != null ? holders > 5 : null), detail: infos[mint]?.holders != null ? `${holders.toLocaleString("en-US")} holders` : largest ? `${holders >= 20 ? "20+" : holders} holders found` : "Holder data unavailable" },
  ];
}
