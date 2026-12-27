// Engine for the Pro Utilities tab (40-47). Real Solana mainnet data only.
import { PublicKey, TransactionInstruction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, getAssociatedTokenAddressSync, unpackAccount } from "@solana/spl-token";
import { toPubkey, getMintMeta, needWallet, newTx, sendAll, readCoinMetadata, holderSnapshot } from "./solanaTools";
import { currentMetadataJson } from "./advancedEngine";

const isWallet = (o) => {
  try {
    return Boolean(o) && PublicKey.isOnCurve(new PublicKey(o).toBytes());
  } catch {
    return false;
  }
};

// Raw JSON-RPC so every transaction version can be read (web3.js 1.x rejects newer ones)
async function rawTx(connection, sig) {
  const res = await fetch(connection.rpcEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }] }),
  });
  const j = await res.json().catch(() => null);
  return j?.result || null;
}
const keyStr = (k) => (typeof k === "string" ? k : typeof k?.pubkey === "string" ? k.pubkey : k?.pubkey?.toBase58?.() || "");

// ---------- 40. Holder distribution ----------
export async function holderDistribution(connection, mintStr) {
  const { meta, rows } = await holderSnapshot(connection, mintStr);
  // The on-curve check is slow (~0.1 ms each), so it runs once per holder, in batches that
  // keep the page responsive, and only for holders above 0.001% of supply: pools and
  // programs that matter are large holders; the long tail of dust accounts is wallets.
  const wallets = [];
  const programs = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    (r.pct < 0.001 || isWallet(r.owner) ? wallets : programs).push(r);
    if (i % 2000 === 1999) await new Promise((res) => setTimeout(res, 0));
  }
  const buckets = [
    { label: "Whales (over 1%)", test: (p) => p > 1 },
    { label: "Dolphins (0.1–1%)", test: (p) => p > 0.1 && p <= 1 },
    { label: "Fish (0.01–0.1%)", test: (p) => p > 0.01 && p <= 0.1 },
    { label: "Shrimp (under 0.01%)", test: (p) => p <= 0.01 },
  ].map((b) => {
    const list = wallets.filter((w) => b.test(w.pct));
    return { label: b.label, count: list.length, pct: list.reduce((s, w) => s + w.pct, 0) };
  });
  const top = (n) => wallets.slice(0, n).reduce((s, w) => s + w.pct, 0);
  return {
    meta,
    holders: wallets.length,
    programHeld: programs.reduce((s, w) => s + w.pct, 0),
    programCount: programs.length,
    top10: top(10),
    top50: top(50),
    buckets,
  };
}

// ---------- 41. Early buyers / bundle scanner ----------
async function oldestSignatures(connection, mint, onStatus) {
  let before;
  let all = [];
  for (let page = 0; page < 8; page++) {
    onStatus?.(`Reading the token's history (page ${page + 1})...`);
    const sigs = await connection.getSignaturesForAddress(mint, { before, limit: 1000 });
    if (!sigs.length) return all;
    all = sigs; // keep only the latest page fetched (oldest so far)
    before = sigs[sigs.length - 1].signature;
    if (sigs.length < 1000) return all;
  }
  throw new Error("This token has over 8,000 transactions, too many to scan its launch here. Try a newer coin.");
}

export async function earlyBuyers(connection, mintStr, onStatus) {
  const m = await getMintMeta(connection, mintStr);
  const mintStrClean = m.mint.toBase58();
  const page = await oldestSignatures(connection, m.mint, onStatus);
  const firsts = page.filter((s) => !s.err).reverse().slice(0, 40); // oldest first
  if (!firsts.length) throw new Error("No transactions found for this token.");
  onStatus?.("Reading the first trades...");
  const txs = [];
  for (let i = 0; i < firsts.length; i += 8) {
    txs.push(...(await Promise.all(firsts.slice(i, i + 8).map((s) => rawTx(connection, s.signature).catch(() => null)))));
  }
  const createSlot = firsts[0].slot;
  const createTime = firsts[0].blockTime || 0;
  const creator = txs[0] ? keyStr(txs[0].transaction.message.accountKeys[0]) : "";
  const buyers = new Map();
  txs.forEach((tx, i) => {
    if (!tx) return;
    const payer = keyStr(tx.transaction.message.accountKeys[0]);
    if (!payer || payer === creator) return;
    const pre = (tx.meta?.preTokenBalances || []).filter((b) => b.mint === mintStrClean && b.owner === payer).reduce((s, b) => s + Number(b.uiTokenAmount?.uiAmountString || 0), 0);
    const post = (tx.meta?.postTokenBalances || []).filter((b) => b.mint === mintStrClean && b.owner === payer).reduce((s, b) => s + Number(b.uiTokenAmount?.uiAmountString || 0), 0);
    const got = post - pre;
    if (got <= 0) return;
    const prev = buyers.get(payer);
    if (prev) prev.bought += got;
    else buyers.set(payer, { wallet: payer, bought: got, slot: firsts[i].slot, seconds: (firsts[i].blockTime || createTime) - createTime });
  });
  const list = [...buyers.values()].slice(0, 15);
  onStatus?.("Checking what they still hold...");
  await Promise.all(
    list.map(async (b) => {
      const accs = await connection.getParsedTokenAccountsByOwner(new PublicKey(b.wallet), { mint: m.mint }).catch(() => ({ value: [] }));
      b.holds = accs.value.reduce((s, a) => s + Number(a.account.data.parsed?.info?.tokenAmount?.uiAmountString || 0), 0);
      b.boughtPct = m.supply ? (b.bought / m.supply) * 100 : 0;
      b.holdsPct = m.supply ? (b.holds / m.supply) * 100 : 0;
      b.sameBlock = b.slot <= createSlot + 1;
    })
  );
  const bundled = list.filter((b) => b.sameBlock);
  return {
    creator,
    createdAt: createTime ? new Date(createTime * 1000) : null,
    buyers: list,
    bundledCount: bundled.length,
    bundledPct: bundled.reduce((s, b) => s + b.boughtPct, 0),
    stillHeldPct: list.reduce((s, b) => s + b.holdsPct, 0),
  };
}

// ---------- 42. Multi-wallet balance checker ----------
export async function multiBalance(connection, text, mintStr) {
  const wallets = [...new Set(String(text || "").split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean))];
  if (!wallets.length) throw new Error("Paste at least one wallet address.");
  if (wallets.length > 200) throw new Error("Check up to 200 wallets at a time.");
  const keys = wallets.map((w) => toPubkey(w, "wallet address"));
  const m = String(mintStr || "").trim() ? await getMintMeta(connection, mintStr) : null;
  const out = keys.map((k) => ({ wallet: k.toBase58(), sol: 0, tokens: m ? 0 : null }));
  for (let i = 0; i < keys.length; i += 100) {
    const chunk = keys.slice(i, i + 100);
    const infos = await connection.getMultipleAccountsInfo(chunk);
    infos.forEach((a, j) => (out[i + j].sol = (a?.lamports || 0) / LAMPORTS_PER_SOL));
    if (m) {
      const atas = chunk.map((k) => getAssociatedTokenAddressSync(m.mint, k, true, m.programId));
      const tinfos = await connection.getMultipleAccountsInfo(atas);
      tinfos.forEach((a, j) => {
        if (!a) return;
        try {
          out[i + j].tokens = Number(unpackAccount(atas[j], a, m.programId).amount) / 10 ** m.decimals;
        } catch {}
      });
    }
  }
  return {
    rows: out,
    symbolMint: m ? m.mint.toBase58() : null,
    totalSol: out.reduce((s, r) => s + r.sol, 0),
    totalTokens: m ? out.reduce((s, r) => s + (r.tokens || 0), 0) : null,
  };
}

// ---------- 43. Network & priority fee monitor ----------
const pct = (arr, p) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

export async function networkStatus(connection) {
  const [perf, epoch, fees, height] = await Promise.all([
    connection.getRecentPerformanceSamples(10).catch(() => null),
    connection.getEpochInfo().catch(() => null),
    // Fees paid by transactions touching busy trading programs (network-wide minimum is usually 0)
    connection
      .getRecentPrioritizationFees({
        lockedWritableAccounts: [new PublicKey("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4"), new PublicKey("pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA")],
      })
      .catch(() => null),
    connection.getBlockHeight().catch(() => null),
  ]);
  if (!perf && !epoch && !fees) throw new Error("Solana's servers are busy right now. Try again in a few seconds.");
  const tps = perf?.length ? perf.reduce((s, x) => s + x.numTransactions / x.samplePeriodSecs, 0) / perf.length : null;
  const slotTime = perf?.length ? perf.reduce((s, x) => s + x.samplePeriodSecs / Math.max(1, x.numSlots), 0) / perf.length : null;
  let known = Boolean(fees); // a fee that couldn't be read is never shown as "the minimum"
  const nonZero = (fees || []).map((f) => f.prioritizationFee).filter((f) => f > 0);
  let low = pct(nonZero, 25);
  let med = pct(nonZero, 50);
  let high = pct(nonZero, 75);
  let source = "Lowest fees paid per block (standard RPC)";
  // Helius (the site's RPC) has a real fee estimate based on what recent transactions paid
  try {
    const r = await fetch(connection.rpcEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getPriorityFeeEstimate",
        params: [{ accountKeys: ["JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"], options: { includeAllPriorityFeeLevels: true } }],
      }),
    });
    const lv = (await r.json().catch(() => null))?.result?.priorityFeeLevels;
    if (lv && Number.isFinite(Number(lv.medium))) {
      low = Math.round(Number(lv.low) || 0);
      med = Math.round(Number(lv.medium) || 0);
      high = Math.round(Number(lv.high) || 0);
      known = true;
      source = "Helius estimate from recent DEX transactions";
    }
  } catch {}
  const feeFor = (microLamports) => (5000 + (microLamports * 200000) / 1e6) / LAMPORTS_PER_SOL; // 200k compute units
  return {
    tps,
    slotTime,
    slot: epoch?.absoluteSlot ?? null,
    blockHeight: height,
    epoch: epoch?.epoch ?? null,
    epochPct: epoch ? (epoch.slotIndex / epoch.slotsInEpoch) * 100 : null,
    epochHoursLeft: epoch && slotTime ? ((epoch.slotsInEpoch - epoch.slotIndex) * slotTime) / 3600 : null,
    fees: known ? { low, med, high, lowSol: feeFor(low), medSol: feeFor(med), highSol: feeFor(high), sample: fees?.length || 0, source } : null,
  };
}

// ---------- 44. Token metadata viewer ----------
function parseCreators(bytes) {
  if (!bytes || bytes.length < 4) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = view.getUint32(0, true);
  const out = [];
  for (let i = 0; i < n; i++) {
    const o = 4 + i * 34;
    out.push({ address: new PublicKey(bytes.subarray(o, o + 32)).toBase58(), verified: bytes[o + 32] === 1, share: bytes[o + 33] });
  }
  return out;
}

export async function metadataView(connection, mintStr) {
  const m = await getMintMeta(connection, mintStr);
  const meta = await readCoinMetadata(connection, m.mint);
  const json = meta ? await currentMetadataJson(meta.uri, m.mint.toBase58()) : null;
  return {
    mint: m.mint.toBase58(),
    program: m.is2022 ? "Token-2022" : "SPL Token",
    decimals: m.decimals,
    supply: m.supply,
    mintAuthority: m.mintAuthority,
    freezeAuthority: m.freezeAuthority,
    meta: meta
      ? {
          name: meta.name,
          symbol: meta.symbol,
          uri: meta.uri,
          isMutable: meta.isMutable,
          updateAuthority: meta.updateAuthority,
          royaltyPct: (meta.sellerFeeBps || 0) / 100,
          creators: parseCreators(meta.creators),
          inToken: meta.kind === "token2022", // stored inside the token (Token-2022), not in a Metaplex record
        }
      : null,
    json,
  };
}

// ---------- 45. On-chain message (memo) ----------
const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export async function sendMemo(connection, wallet, text, onStatus) {
  const owner = needWallet(wallet);
  const msg = String(text || "").trim();
  if (!msg) throw new Error("Write a message first.");
  const bytes = new TextEncoder().encode(msg);
  if (bytes.length > 500) throw new Error("Message is too long (500 bytes max).");
  const ix = new TransactionInstruction({ programId: MEMO_PROGRAM_ID, keys: [{ pubkey: owner, isSigner: true, isWritable: false }], data: bytes });
  const [sig] = await sendAll(connection, wallet, [newTx(ix)], onStatus);
  return { sig, text: "Your message is now permanently on Solana, signed by your wallet." };
}

// ---------- 47. Address identifier ----------
const KNOWN_PROGRAMS = {
  "11111111111111111111111111111111": "System Program",
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "SPL Token Program",
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: "Token-2022 Program",
  metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s: "Metaplex Token Metadata",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "pump.fun",
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap AMM",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM v4",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium CLMM",
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: "Raydium CPMM",
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: "Meteora Dynamic AMM",
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora DLMM",
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca Whirlpools",
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: "Jupiter Aggregator",
};

export async function identifyAddress(connection, addrStr) {
  const key = toPubkey(addrStr, "address");
  const addr = key.toBase58();
  const acc = await connection.getParsedAccountInfo(key);
  const info = acc.value;
  const onCurve = isWallet(addr);
  if (KNOWN_PROGRAMS[addr]) return { kind: "Program", label: KNOWN_PROGRAMS[addr], lines: [["Executable", "Yes"]] };
  if (!info) return { kind: onCurve ? "Empty wallet" : "Unused address", label: onCurve ? "A wallet with no SOL and no history on its account yet" : "No account exists here", lines: [] };
  const owner = info.owner.toBase58();
  const sol = info.lamports / LAMPORTS_PER_SOL;
  const parsed = info.data?.parsed;
  if (info.executable) return { kind: "Program", label: "Executable program", lines: [["Loader", owner]] };
  if (owner === "11111111111111111111111111111111") {
    return { kind: onCurve ? "Wallet" : "System account", label: onCurve ? "A normal wallet" : "A program-derived system account", lines: [["SOL balance", sol.toLocaleString("en-US", { maximumFractionDigits: 6 })]] };
  }
  if ((owner === TOKEN_PROGRAM_ID.toBase58() || owner === TOKEN_2022_PROGRAM_ID.toBase58()) && parsed) {
    if (parsed.type === "mint") {
      const p = parsed.info;
      return {
        kind: "Token mint",
        label: owner === TOKEN_2022_PROGRAM_ID.toBase58() ? "Token-2022 token" : "SPL token",
        lines: [
          ["Supply", (Number(p.supply) / 10 ** p.decimals).toLocaleString("en-US")],
          ["Decimals", String(p.decimals)],
          ["Mint authority", p.mintAuthority || "Revoked"],
          ["Freeze authority", p.freezeAuthority || "Revoked"],
        ],
      };
    }
    if (parsed.type === "account") {
      const p = parsed.info;
      return {
        kind: "Token account",
        label: "Holds one token for a wallet",
        lines: [
          ["Owner", p.owner],
          ["Token", p.mint],
          ["Amount", p.tokenAmount?.uiAmountString || "0"],
          ["State", p.state],
        ],
      };
    }
  }
  const prog = KNOWN_PROGRAMS[owner];
  return {
    kind: prog ? `${prog} account` : "Program account",
    label: prog ? `Data account owned by ${prog}${/AMM|DLMM|Whirlpool|CLMM|CPMM|PumpSwap/.test(prog) ? " (likely a pool or position)" : /pump\.fun/.test(prog) ? " (likely a bonding curve)" : ""}` : "Data account owned by a program",
    lines: [
      ["Owner program", owner],
      ["SOL held", sol.toLocaleString("en-US", { maximumFractionDigits: 6 })],
      ["Data size", `${info.data?.length ?? (Array.isArray(info.data) ? "" : "?")} bytes`],
    ],
  };
}
