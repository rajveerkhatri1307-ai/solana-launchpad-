// Engine for tools 48-101. Every function reads real Solana mainnet / market data, or
// builds a real transaction that sendAll() test-runs before the wallet signs.
import { PublicKey, SystemProgram, LAMPORTS_PER_SOL, StakeProgram, TransactionInstruction } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  AuthorityType,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  createSetAuthorityInstruction,
  createFreezeAccountInstruction,
  createThawAccountInstruction,
} from "@solana/spl-token";
import bs58 from "bs58";
import { isOtherCurve } from "../curveDex";
import { toPubkey, parseAmount, getMintMeta, needWallet, sendAll, newTx, walletHoldings, coinPairs, ownPools, coinInfo } from "./solanaTools";
import { siteJson } from "./siteJson";

const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const PUMP_PROGRAM = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const INCINERATOR = new PublicKey("1nc1nerator11111111111111111111111111111111");
const PUMP_INITIAL_REAL_TOKENS = 793_100_000; // tokens a pump.fun curve sells before it graduates

const num = (v) => Number(v);
const getJson = async (url, opts) => {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(`The data source answered ${r.status}. Please try again in a minute.`);
  return r.json();
};

// Recent transactions in full. Batch request first; some RPCs refuse batches, then one by one.
async function fetchTxs(connection, sigs) {
  const out = await connection.getTransactions(sigs, { maxSupportedTransactionVersion: 0 }).catch(() => null);
  if (Array.isArray(out) && out.some(Boolean)) return out;
  const res = [];
  for (const s of sigs) res.push(await connection.getTransaction(s, { maxSupportedTransactionVersion: 0 }).catch(() => null));
  return res;
}

// ---------- DexScreener ----------

export async function dexPairs(mintStr) {
  const pairs = await coinPairs(mintStr);
  pairs.sort((a, b) => num(b.volume?.h24 || 0) - num(a.volume?.h24 || 0));
  return pairs;
}

// 66
export async function trendingTokens() {
  const j = await getJson("https://api.dexscreener.com/token-boosts/top/v1");
  const sol = (Array.isArray(j) ? j : []).filter((t) => t.chainId === "solana").slice(0, 25);
  if (!sol.length) return [];
  const info = await coinInfo(sol.map((t) => t.tokenAddress));
  return sol
    .map((t) => {
      const p = info[t.tokenAddress];
      return p?.priceUsd > 0 ? { mint: t.tokenAddress, symbol: p.symbol, name: p.name, price: p.priceUsd, change24: p.change24, volume24: p.volume24, mcap: p.marketCap, boosts: num(t.totalAmount) || null } : null;
    })
    .filter(Boolean);
}

// 67
const NEW_POOLS = "https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=1";
export async function newPools() {
  // the site's server reads the list once for everyone; the visitor's own connection is the backup
  const mine = await siteJson("/api/tool-data?kind=new", { ms: 12000 }).catch(() => null);
  if (mine?.rows?.length) return mine.rows;
  const gt = await getJson(NEW_POOLS, { headers: { Accept: "application/json" } }).then(newPoolRows, () => []);
  return gt.length ? gt : newCoinRows(await getJson(NEW_COINS));
}
// Jupiter's newest coins, in the same shape: used when GeckoTerminal has no room for one more read
export const NEW_COINS = "https://lite-api.jup.ag/tokens/v2/recent";
export function newCoinRows(list) {
  return (Array.isArray(list) ? list : [])
    .filter((t) => t.firstPool?.id && t.firstPool?.createdAt)
    .sort((a, b) => Date.parse(b.firstPool.createdAt) - Date.parse(a.firstPool.createdAt))
    .slice(0, 25)
    .map((t) => ({
      pool: t.firstPool.id,
      name: String(t.symbol || t.name || "").slice(0, 24),
      dex: String(t.launchpad || "").replace(/\./g, "-"),
      createdAt: t.firstPool.createdAt,
      price: num(t.usdPrice || 0),
      curve: Boolean(t.launchpad) && !t.graduatedPool, // still on its launchpad's curve
      liquidity: t.liquidity == null ? null : num(t.liquidity),
      volume24: num(t.stats24h?.buyVolume || 0) + num(t.stats24h?.sellVolume || 0),
      tx24: num(t.stats24h?.numBuys || 0) + num(t.stats24h?.numSells || 0),
    }));
}
export function newPoolRows(j) {
  return (j?.data || []).slice(0, 25).map((p) => {
    const a = p.attributes || {};
    return {
      pool: a.address,
      name: a.name,
      dex: p.relationships?.dex?.data?.id || "",
      createdAt: a.pool_created_at,
      price: num(a.base_token_price_usd || 0),
      curve: /^pump-fun$/i.test(p.relationships?.dex?.data?.id || "") || isOtherCurve(p.relationships?.dex?.data?.id), // a launch curve: its "reserve" isn't liquidity
      liquidity: a.reserve_in_usd == null ? null : num(a.reserve_in_usd),
      volume24: num(a.volume_usd?.h24 || 0),
      tx24: (num(a.transactions?.h24?.buys || 0) + num(a.transactions?.h24?.sells || 0)) || 0,
    };
  });
}

// 68
export async function priceCheck(text) {
  const mints = [...new Set(String(text || "").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean))];
  if (!mints.length) throw new Error("Paste at least one token CA.");
  if (mints.length > 30) throw new Error("Up to 30 tokens at a time.");
  mints.forEach((m) => toPubkey(m, "token mint (CA)"));
  const info = await coinInfo(mints);
  return mints.map((m) => {
    const p = info[m];
    return { mint: m, symbol: p?.symbol || "", price: p?.priceUsd > 0 ? p.priceUsd : null, change24: p?.change24 ?? null, mcap: p?.marketCap ?? null };
  });
}

// 69
export async function poolInspect(pairStr) {
  const pair = toPubkey(pairStr, "pool / pair address").toBase58();
  const j = await getJson(`https://api.dexscreener.com/latest/dex/pairs/solana/${pair}`);
  const p = (j?.pairs || [])[0];
  if (!p) throw new Error("DexScreener doesn't know this pool.");
  return p;
}

// 70, 71, 74, 75, 80, 81 all read the coin's pools
export async function tokenPools(mintStr) {
  const mint = toPubkey(mintStr, "token mint (CA)").toBase58();
  const [all, jup] = await Promise.all([dexPairs(mint), coinInfo([mint]).then((r) => r[mint] || null, () => null)]);
  // the pool the site prices the coin from (pickPool.js): its busiest one, never a finished launch curve
  const { main, own } = ownPools(all, mint);
  if (!main) throw new Error("No trading pool found for this coin.");
  // all its pools together: Jupiter's figure (every pool), else DexScreener's real pools (at most 30 listed)
  return { pairs: own, main, allLiquidity: jup?.liquidityUsd > 0 ? jup.liquidityUsd : null };
}

// 72
export async function compareTokens(a, b) {
  const [pa, pb] = await Promise.all([tokenPools(a), tokenPools(b)]);
  return [pa.main, pb.main];
}

// 73: real recent trades of the coin's busiest pool (GeckoTerminal)
export async function recentTrades(mintStr) {
  const { main } = await tokenPools(mintStr);
  try {
    return await gtTrades(main);
  } catch {
    // GeckoTerminal busy for this browser: the site's own trade feed for the same pool
    const r = await siteJson(`/api/live-trades?n=30&mint=${encodeURIComponent(main.baseToken?.address || "")}&pool=${encodeURIComponent(main.pairAddress)}`);
    const rows = (r?.trades || []).slice(0, 30).map((t) => ({ time: t.time ? t.time * 1000 : null, side: t.side, usd: num(t.usd || 0), price: num(t.price || 0), wallet: t.wallet || t.owner || "", tx: t.sig }));
    if (!rows.length) throw new Error("No recent trades found right now. Try again in a minute.");
    return rows;
  }
}

async function gtTrades(main) {
  const j = await getJson(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${main.pairAddress}/trades`, { headers: { Accept: "application/json" } });
  const mint = main.baseToken?.address;
  return (j?.data || [])
    .map((t) => t.attributes || {})
    .filter((a) => !a.is_anomalous)
    .slice(0, 30)
    .map((a) => {
      const buy = a.kind === "buy";
      const price = a.to_token_address === mint ? num(a.price_to_in_usd) : num(a.price_from_in_usd);
      return { time: a.block_timestamp, side: buy ? "BUY" : "SELL", usd: num(a.volume_in_usd || 0), price, wallet: a.tx_from_address, tx: a.tx_hash };
    });
}

// 76: any big coin by name/ticker (CoinGecko)
export async function bigCoinLookup(q) {
  const s = String(q || "").trim();
  if (!s) throw new Error("Type a coin name or ticker.");
  // the site's own exchange list first (a price seen on real exchanges within the last minutes)
  const mine = await siteJson(`/api/cex-coins?q=${encodeURIComponent(s)}`, { ms: 9000 }).catch(() => null);
  const rows = (mine?.coins || []).slice(0, 5).map((c, i) => ({
    id: c.cgId || c.baseToken?.address || String(i),
    name: c.baseToken?.name,
    symbol: c.baseToken?.symbol,
    current_price: num(c.priceUsd),
    market_cap: c.marketCap ? num(c.marketCap) : null,
    market_cap_rank: null,
    volume24: c.volume?.h24 ?? null,
    ath: c.cex?.ath ?? null,
    athPct: c.cex?.athPct ?? null,
    on: c.cex?.on || [],
    price_change_percentage_1h_in_currency: c.priceChange?.h1 ?? null,
    price_change_percentage_24h_in_currency: c.priceChange?.h24 ?? null,
    price_change_percentage_7d_in_currency: null,
  }));
  if (rows.length) return rows;
  try {
    const j = await getJson(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(s)}`);
    const ids = (j?.coins || []).slice(0, 5).map((c) => c.id);
    if (!ids.length) throw new Error("No coin found.");
    const m = await getJson(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids.join(",")}&price_change_percentage=1h,24h,7d`);
    return (Array.isArray(m) ? m : []).sort((a, b) => num(b.market_cap || 0) - num(a.market_cap || 0));
  } catch (e) {
    if (e.message === "No coin found.") throw e;
    // CoinGecko busy for this browser: the site's cached CoinGecko top-250 list
    const d = await siteJson("/api/big-coins");
    const q = s.toLowerCase();
    const hits = (d?.coins || []).filter((c) => [c.cgId, c.baseToken?.name, c.baseToken?.symbol].some((x) => String(x || "").toLowerCase() === q || String(x || "").toLowerCase().includes(q)));
    if (!hits.length) throw new Error("CoinGecko is busy and this coin isn't in the top 250. Try again in a minute.");
    return hits.slice(0, 5).map((c, i) => ({
      id: c.cgId || c.baseToken?.address || String(i),
      name: c.baseToken?.name,
      symbol: c.baseToken?.symbol,
      current_price: num(c.priceUsd),
      market_cap: c.marketCap ? num(c.marketCap) : null,
      market_cap_rank: null,
      price_change_percentage_1h_in_currency: c.priceChange?.h1 ?? null,
      price_change_percentage_24h_in_currency: c.priceChange?.h24 ?? null,
      price_change_percentage_7d_in_currency: null,
    }));
  }
}

// 77
export async function solMarket() {
  for (const host of ["https://api.binance.com", "https://data-api.binance.vision"]) {
    try {
      const t = await getJson(`${host}/api/v3/ticker/24hr?symbol=SOLUSDT`);
      if (t?.lastPrice) return { source: "Binance", price: num(t.lastPrice), change24: num(t.priceChangePercent), high: num(t.highPrice), low: num(t.lowPrice), volumeUsd: num(t.quoteVolume) };
    } catch {}
  }
  const g = await getJson("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=solana");
  const c = g?.[0];
  if (!c) throw new Error("SOL price sources are busy. Try again in a minute.");
  return { source: "CoinGecko", price: num(c.current_price), change24: num(c.price_change_percentage_24h), high: num(c.high_24h), low: num(c.low_24h), volumeUsd: num(c.total_volume) };
}

// 78, 79
export async function bigMovers() {
  const d = await siteJson("/api/big-coins");
  const coins = (d?.coins || []).filter((c) => Number.isFinite(c?.priceChange?.h24));
  const rows = coins.map((c) => ({ name: c.baseToken?.name, symbol: c.baseToken?.symbol, price: num(c.priceUsd), change24: c.priceChange.h24, mcap: num(c.marketCap || 0) }));
  return {
    gainers: [...rows].sort((a, b) => b.change24 - a.change24).slice(0, 15),
    losers: [...rows].sort((a, b) => a.change24 - b.change24).slice(0, 15),
  };
}

// 82: supply sent to Solana's incinerator (provably unspendable)
export async function burnedSupply(connection, mintStr) {
  const m = await getMintMeta(connection, mintStr);
  const ata = getAssociatedTokenAddressSync(m.mint, INCINERATOR, true, m.programId);
  const bal = await connection.getTokenAccountBalance(ata).catch(() => null);
  const burned = bal ? num(bal.value.uiAmount || 0) : 0;
  return { supply: m.supply, burnedToIncinerator: burned, pct: m.supply + burned > 0 ? (burned / (m.supply + burned)) * 100 : 0, decimals: m.decimals };
}

// 83: pump.fun bonding curve progress from the curve account itself
export async function curveProgress(connection, mintStr) {
  const mint = toPubkey(mintStr, "token mint (CA)");
  const [curve] = PublicKey.findProgramAddressSync([Buffer.from("bonding-curve"), mint.toBuffer()], PUMP_PROGRAM);
  const acc = await connection.getAccountInfo(curve);
  if (!acc) throw new Error("This coin has no pump.fun bonding curve.");
  const d = Buffer.from(acc.data);
  const u64 = (o) => Number(d.readBigUInt64LE(o));
  const vToken = u64(8), vSol = u64(16), realToken = u64(24), realSol = u64(32), totalSupply = u64(40);
  const complete = d[48] === 1;
  // Curves priced in another token (not SOL) keep a quote mint at bytes 83..115
  const customQuote = d.length >= 115 && d.slice(83, 115).some((b) => b !== 0);
  const left = realToken / 1e6;
  const pct = complete ? 100 : Math.max(0, Math.min(100, (1 - left / PUMP_INITIAL_REAL_TOKENS) * 100));
  return {
    curve: curve.toBase58(),
    complete,
    pct,
    tokensLeft: left,
    realQuote: realSol / (customQuote ? 1e6 : LAMPORTS_PER_SOL),
    quoteLabel: customQuote ? "quote tokens" : "SOL",
    priceInQuote: vToken > 0 ? vSol / (customQuote ? 1e6 : LAMPORTS_PER_SOL) / (vToken / 1e6) : 0,
    totalSupply: totalSupply / 1e6,
  };
}

// ---------- wallet ----------

// 48
export async function portfolio(connection, walletStr, solPrice) {
  const h = await walletHoldings(connection, walletStr);
  const info = await coinInfo(h.tokens.map((t) => t.mint).slice(0, 400));
  const rows = h.tokens.map((t) => {
    const p = info[t.mint];
    const price = p?.priceUsd > 0 ? p.priceUsd : null;
    const amount = num(t.amount);
    // more than the coin's whole pool holds can't be sold at this price: its value is what a buyer could never pay
    const thin = price != null && p.liquidityUsd != null && price * amount > p.liquidityUsd;
    return { mint: t.mint, symbol: p?.symbol || "", name: p?.name || "", icon: p?.icon || "", amount, price, change24: p?.change24 ?? null, value: price != null ? price * amount : null, thin };
  });
  rows.sort((a, b) => (b.value || 0) - (a.value || 0));
  const tokensValue = rows.reduce((s, r) => s + (r.value || 0), 0);
  return { sol: h.sol, solValue: solPrice > 0 ? h.sol * solPrice : null, tokensValue, rows, unpriced: rows.filter((r) => r.value == null).length };
}

// 49
export async function sendToken(connection, wallet, mintStr, toStr, amountStr, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  const to = toPubkey(toStr, "recipient wallet");
  const raw = parseAmount(amountStr, m.decimals);
  const from = getAssociatedTokenAddressSync(m.mint, owner, false, m.programId);
  const dest = getAssociatedTokenAddressSync(m.mint, to, true, m.programId);
  const tx = newTx(
    createAssociatedTokenAccountIdempotentInstruction(owner, dest, to, m.mint, m.programId),
    createTransferCheckedInstruction(from, m.mint, dest, owner, raw, m.decimals, [], m.programId)
  );
  const [sig] = await sendAll(connection, wallet, [tx], onStatus);
  return { sig, text: `Sent ${amountStr} tokens to ${to.toBase58().slice(0, 4)}...${to.toBase58().slice(-4)}.` };
}

// 50
export async function sendSol(connection, wallet, toStr, amountStr, memo, onStatus) {
  const owner = needWallet(wallet);
  const to = toPubkey(toStr, "recipient wallet");
  const lamports = parseAmount(amountStr, 9);
  const ixs = [SystemProgram.transfer({ fromPubkey: owner, toPubkey: to, lamports: Number(lamports) })];
  const m = String(memo || "").trim();
  if (m) ixs.push(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: owner, isSigner: true, isWritable: false }], data: Buffer.from(m.slice(0, 200), "utf8") }));
  const [sig] = await sendAll(connection, wallet, [newTx(...ixs)], onStatus);
  return { sig, text: `Sent ${amountStr} SOL.` };
}

// 51, 52
export async function txHistory(connection, walletStr, limit = 25) {
  const owner = toPubkey(walletStr, "wallet address");
  const sigs = await connection.getSignaturesForAddress(owner, { limit });
  return sigs.map((s) => ({ sig: s.signature, time: s.blockTime ? s.blockTime * 1000 : null, ok: !s.err, memo: s.memo || "" }));
}

export async function feeSpend(connection, walletStr, onStatus) {
  const owner = toPubkey(walletStr, "wallet address");
  const sigs = await connection.getSignaturesForAddress(owner, { limit: 50 });
  let fees = 0, paid = 0, failed = 0, n = 0;
  for (let i = 0; i < sigs.length; i += 10) {
    onStatus?.(`Reading transactions ${i + 1}-${Math.min(i + 10, sigs.length)} of ${sigs.length}...`);
    const txs = await fetchTxs(connection, sigs.slice(i, i + 10).map((s) => s.signature));
    for (const t of txs) {
      if (!t?.meta) continue;
      n++;
      const payer = t.transaction.message.staticAccountKeys?.[0] || t.transaction.message.accountKeys?.[0];
      if (payer?.toBase58?.() === owner.toBase58()) {
        fees += t.meta.fee;
        paid++;
      }
      if (t.meta.err) failed++;
    }
  }
  return { checked: n, paidByWallet: paid, feesSol: fees / LAMPORTS_PER_SOL, failed };
}

// 53: walks back through history to the wallet's first transaction (up to 10 pages)
export async function walletAge(connection, walletStr, onStatus) {
  const owner = toPubkey(walletStr, "wallet address");
  let before, oldest = null, count = 0;
  for (let page = 0; page < 10; page++) {
    onStatus?.(`Reading history page ${page + 1}...`);
    const sigs = await connection.getSignaturesForAddress(owner, { limit: 1000, before });
    if (!sigs.length) break;
    count += sigs.length;
    oldest = sigs[sigs.length - 1];
    before = oldest.signature;
    if (sigs.length < 1000) {
      return { complete: true, count, first: oldest.blockTime ? oldest.blockTime * 1000 : null, firstSig: oldest.signature };
    }
  }
  return { complete: false, count, first: oldest?.blockTime ? oldest.blockTime * 1000 : null, firstSig: oldest?.signature || "" };
}

// 54
export async function tokenBalance(connection, walletStr, mintStr) {
  const owner = toPubkey(walletStr, "wallet address");
  const m = await getMintMeta(connection, mintStr);
  const r = await connection.getParsedTokenAccountsByOwner(owner, { mint: m.mint });
  const amount = r.value.reduce((s, a) => s + num(a.account.data.parsed?.info?.tokenAmount?.uiAmount || 0), 0);
  return { amount, accounts: r.value.length, pctOfSupply: m.supply > 0 ? (amount / m.supply) * 100 : 0 };
}

// 55
export async function stakeAccounts(connection, walletStr) {
  const owner = toPubkey(walletStr, "wallet address");
  const accs = await connection.getParsedProgramAccounts(StakeProgram.programId, {
    filters: [{ memcmp: { offset: 44, bytes: owner.toBase58() } }],
  });
  return accs.map((a) => {
    const info = a.account.data.parsed?.info;
    const del = info?.stake?.delegation;
    return { account: a.pubkey.toBase58(), sol: a.account.lamports / LAMPORTS_PER_SOL, state: a.account.data.parsed?.type || "", voter: del?.voter || "", activeSol: del ? num(del.stake) / LAMPORTS_PER_SOL : 0 };
  });
}

// 56
export async function transferMintAuthority(connection, wallet, mintStr, newStr, kind, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  const current = kind === "freeze" ? m.freezeAuthority : m.mintAuthority;
  if (!current) throw new Error(`This token's ${kind} authority is already revoked.`);
  if (current !== owner.toBase58()) throw new Error(`Your connected wallet isn't this token's ${kind} authority.`);
  const to = toPubkey(newStr, "new authority wallet");
  const tx = newTx(createSetAuthorityInstruction(m.mint, owner, kind === "freeze" ? AuthorityType.FreezeAccount : AuthorityType.MintTokens, to, [], m.programId));
  const [sig] = await sendAll(connection, wallet, [tx], onStatus);
  return { sig, text: `${kind === "freeze" ? "Freeze" : "Mint"} authority moved to ${to.toBase58().slice(0, 4)}...${to.toBase58().slice(-4)}.` };
}

// 57
export async function freezeThaw(connection, wallet, mintStr, holderStr, freeze, onStatus) {
  const owner = needWallet(wallet);
  const m = await getMintMeta(connection, mintStr);
  if (!m.freezeAuthority) throw new Error("This token's freeze authority is revoked, so nobody can freeze or thaw.");
  if (m.freezeAuthority !== owner.toBase58()) throw new Error("Your connected wallet isn't this token's freeze authority.");
  const holder = toPubkey(holderStr, "holder wallet");
  const ata = getAssociatedTokenAddressSync(m.mint, holder, true, m.programId);
  const ix = freeze ? createFreezeAccountInstruction(ata, m.mint, owner, [], m.programId) : createThawAccountInstruction(ata, m.mint, owner, [], m.programId);
  const [sig] = await sendAll(connection, wallet, [newTx(ix)], onStatus);
  return { sig, text: freeze ? "Holder's token account frozen." : "Holder's token account thawed." };
}

// 58
export async function rentFor(connection, bytes) {
  const n = Math.max(0, Math.floor(num(bytes) || 0));
  if (n > 10 * 1024 * 1024) throw new Error("Solana accounts are at most 10 MB.");
  const lamports = await connection.getMinimumBalanceForRentExemption(n);
  return { bytes: n, lamports, sol: lamports / LAMPORTS_PER_SOL };
}

// 59
export function validateAddresses(text) {
  const items = String(text || "").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
  if (!items.length) throw new Error("Paste some addresses.");
  const seen = new Set();
  return items.slice(0, 500).map((a) => {
    let valid = false, onCurve = null;
    try {
      const pk = new PublicKey(a);
      valid = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
      onCurve = PublicKey.isOnCurve(pk.toBytes());
    } catch {}
    const dup = seen.has(a);
    seen.add(a);
    return { address: a, valid, kind: !valid ? "invalid" : onCurve ? "wallet" : "program-owned (PDA)", dup };
  });
}

// 60
export async function signMessage(wallet, text) {
  if (!wallet?.publicKey) throw new Error("Connect your wallet first.");
  if (typeof wallet.signMessage !== "function") throw new Error("This wallet can't sign messages.");
  const msg = String(text || "").trim();
  if (!msg) throw new Error("Type a message to sign.");
  const sig = await wallet.signMessage(new TextEncoder().encode(msg));
  return { signer: wallet.publicKey.toBase58(), message: msg, signature: bs58.encode(sig) };
}

// 61
export async function verifyMessage(signerStr, text, sigStr) {
  const signer = toPubkey(signerStr, "signer wallet");
  let sig;
  try {
    sig = bs58.decode(String(sigStr || "").trim());
  } catch {
    throw new Error("The signature isn't valid base58.");
  }
  if (sig.length !== 64) throw new Error("A Solana signature is 64 bytes.");
  const nacl = (await import("tweetnacl")).default;
  return nacl.sign.detached.verify(new TextEncoder().encode(String(text || "").trim()), sig, signer.toBytes());
}

// 62
export async function compareWallets(connection, a, b) {
  const [ha, hb] = await Promise.all([walletHoldings(connection, a), walletHoldings(connection, b)]);
  const setB = new Map(hb.tokens.map((t) => [t.mint, t.amount]));
  const both = ha.tokens.filter((t) => setB.has(t.mint)).map((t) => ({ mint: t.mint, a: t.amount, b: setB.get(t.mint) }));
  return { aSol: ha.sol, bSol: hb.sol, aTokens: ha.tokens.length, bTokens: hb.tokens.length, both };
}

// 63: net SOL change per recent transaction
export async function solFlow(connection, walletStr, onStatus) {
  const owner = toPubkey(walletStr, "wallet address");
  const sigs = await connection.getSignaturesForAddress(owner, { limit: 30 });
  const rows = [];
  for (let i = 0; i < sigs.length; i += 10) {
    onStatus?.(`Reading transactions ${i + 1}-${Math.min(i + 10, sigs.length)}...`);
    const txs = await fetchTxs(connection, sigs.slice(i, i + 10).map((s) => s.signature));
    txs.forEach((t, k) => {
      if (!t?.meta) return;
      const keys = t.transaction.message.staticAccountKeys || t.transaction.message.accountKeys || [];
      const idx = keys.findIndex((x) => x?.toBase58?.() === owner.toBase58());
      if (idx < 0) return;
      const change = (t.meta.postBalances[idx] - t.meta.preBalances[idx]) / LAMPORTS_PER_SOL;
      rows.push({ sig: sigs[i + k].signature, time: t.blockTime ? t.blockTime * 1000 : null, change });
    });
  }
  return { rows, net: rows.reduce((s, r) => s + r.change, 0) };
}

// 64: token balance changes of the wallet in recent transactions
export async function tokenTransfers(connection, walletStr, onStatus) {
  const owner = toPubkey(walletStr, "wallet address").toBase58();
  const sigs = await connection.getSignaturesForAddress(new PublicKey(owner), { limit: 25 });
  const rows = [];
  for (let i = 0; i < sigs.length; i += 10) {
    onStatus?.(`Reading transactions ${i + 1}-${Math.min(i + 10, sigs.length)}...`);
    const txs = await fetchTxs(connection, sigs.slice(i, i + 10).map((s) => s.signature));
    txs.forEach((t, k) => {
      if (!t?.meta) return;
      const pre = new Map((t.meta.preTokenBalances || []).filter((b) => b.owner === owner).map((b) => [b.mint, num(b.uiTokenAmount?.uiAmount || 0)]));
      for (const b of (t.meta.postTokenBalances || []).filter((x) => x.owner === owner)) {
        const d = num(b.uiTokenAmount?.uiAmount || 0) - (pre.get(b.mint) || 0);
        pre.delete(b.mint);
        if (Math.abs(d) > 0) rows.push({ sig: sigs[i + k].signature, time: t.blockTime ? t.blockTime * 1000 : null, mint: b.mint, change: d });
      }
      for (const [mint, amt] of pre) if (amt > 0) rows.push({ sig: sigs[i + k].signature, time: t.blockTime ? t.blockTime * 1000 : null, mint, change: -amt });
    });
  }
  return rows;
}

// ---------- utilities ----------

// 97
export async function slotTime(connection, slotStr) {
  const slot = Math.floor(num(slotStr));
  if (!(slot > 0)) {
    const cur = await connection.getSlot();
    const t = await connection.getBlockTime(cur).catch(() => null);
    return { slot: cur, time: t ? t * 1000 : null, current: true };
  }
  const t = await connection.getBlockTime(slot).catch(() => null);
  if (!t) throw new Error("No block time for that slot (skipped slot, or too old for this RPC).");
  return { slot, time: t * 1000, current: false };
}

// 98
export async function sigStatus(connection, sigStr) {
  const s = String(sigStr || "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(s)) throw new Error("Enter a valid transaction signature.");
  const st = (await connection.getSignatureStatuses([s], { searchTransactionHistory: true }))?.value?.[0];
  if (!st) return { found: false };
  return { found: true, status: st.err ? "Failed" : st.confirmationStatus || "processed", slot: st.slot, err: st.err ? JSON.stringify(st.err) : "" };
}

// 99
export async function accountInspect(connection, addrStr) {
  const pk = toPubkey(addrStr, "account address");
  const acc = await connection.getAccountInfo(pk);
  if (!acc) return { exists: false };
  const rent = await connection.getMinimumBalanceForRentExemption(acc.data.length);
  return { exists: true, owner: acc.owner.toBase58(), lamports: acc.lamports, sol: acc.lamports / LAMPORTS_PER_SOL, bytes: acc.data.length, executable: acc.executable, rentExempt: acc.lamports >= rent, rentSol: rent / LAMPORTS_PER_SOL };
}

// 101
export async function epochInfo(connection) {
  const [e, perf] = await Promise.all([connection.getEpochInfo(), connection.getRecentPerformanceSamples(10).catch(() => [])]);
  const slotsPerSec = perf.length ? perf.reduce((s, p) => s + p.numSlots, 0) / perf.reduce((s, p) => s + p.samplePeriodSecs, 0) : 2.5;
  const left = e.slotsInEpoch - e.slotIndex;
  return { epoch: e.epoch, pct: (e.slotIndex / e.slotsInEpoch) * 100, slotsLeft: left, etaSec: left / slotsPerSec, blockHeight: e.blockHeight, slot: e.absoluteSlot };
}

// 95: SOL in rupees: its live exchange price times the day's USD -> INR bank rate (CoinGecko when that fails)
export async function solInr() {
  try {
    const [sol, fx] = await Promise.all([solMarket(), getJson("https://open.er-api.com/v6/latest/USD")]);
    const rate = num(fx?.rates?.INR);
    if (sol?.price > 0 && rate > 0) return { inr: sol.price * rate, usd: sol.price, rate, source: `${sol.source} × USD/INR ${rate.toFixed(2)}` };
  } catch {}
  const j = await getJson("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=inr,usd");
  const inr = num(j?.solana?.inr), usd = num(j?.solana?.usd);
  if (!(inr > 0) || !(usd > 0)) throw new Error("Exchange-rate sources are busy. Try again in a minute.");
  return { inr, usd, rate: inr / usd, source: "CoinGecko" };
}

export function hexToBase58(hex) {
  const h = String(hex || "").trim().replace(/^0x/, "");
  if (!/^[0-9a-fA-F]*$/.test(h) || h.length % 2) throw new Error("Enter valid hex (even length).");
  return bs58.encode(Buffer.from(h, "hex"));
}
export function base58ToHex(s) {
  try {
    return Buffer.from(bs58.decode(String(s || "").trim())).toString("hex");
  } catch {
    throw new Error("Enter valid base58.");
  }
}
