// The trade robot's two hands, used in the visitor's browser and by the server robot (api/tradeBot.js) alike,
// so what the robot tries all day is exactly what a visitor's trade goes through (no React, no `window`):
//   testRun + judge : before the wallet is asked, Solana itself runs the finished transaction without sending it and
//                     says what would leave and enter the wallet. More out or less in than the screen said = stopped.
//   readReceipt     : after the trade, what really moved, read from the transaction on the chain.
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";

export const WSOL = "So11111111111111111111111111111111111111112";
const raw64 = (data) => {
  const b = data ? Uint8Array.from(typeof data === "string" ? atob(data) : data, (c) => (typeof c === "string" ? c.charCodeAt(0) : c)) : null;
  if (!b || b.length < 72) return 0n;
  let n = 0n;
  for (let i = 7; i >= 0; i--) n = (n << 8n) | BigInt(b[64 + i]);
  return n;
};

/** Runs `tx` on Solana without sending it.
 *  -> { ok: true, sol, coin } what the wallet's SOL (lamports) and coins (smallest units) would change by
 *     { ok: false, err, logs } it would fail   ·   null: this RPC server couldn't try it */
export async function testRun({ tx, owner, mint = null, connection }) {
  const me = typeof owner === "string" ? new PublicKey(owner) : owner;
  const at = [me, getAssociatedTokenAddressSync(new PublicKey(WSOL), me, true)]; // SOL can sit in the wrapped-SOL account too
  if (mint && mint !== WSOL) for (const p of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) at.push(getAssociatedTokenAddressSync(new PublicKey(mint), me, true, p));
  let pre;
  let sim;
  try {
    [pre, sim] = await Promise.all([
      connection.getMultipleAccountsInfo(at, "processed"),
      connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "processed", accounts: { encoding: "base64", addresses: at.map((a) => a.toBase58()) } }),
    ]);
  } catch {
    return null;
  }
  const v = sim?.value;
  if (!v) return null;
  if (v.err) return { ok: false, err: typeof v.err === "string" ? v.err : JSON.stringify(v.err), logs: (v.logs || []).join(" ") };
  const post = v.accounts;
  if (!Array.isArray(post) || post.length !== at.length) return { ok: true, sol: null, coin: null };
  const lamports = (l) => l.slice(0, 2).reduce((n, a) => n + BigInt(a?.lamports || 0), 0n);
  const coins = (l, get) => l.slice(2).reduce((n, a) => n + (a ? raw64(get(a)) : 0n), 0n);
  return { ok: true, sol: lamports(post) - lamports(pre), coin: mint ? coins(post, (a) => a.data?.[0]) - coins(pre, (a) => a.data) : null };
}

const ROOM = 12_000_000n; // SOL a trade may use beside its price: network fee, priority fee, a new coin account (0.012 SOL)
/** Does the test run match what the visitor reviewed? null = yes, else the reason it was stopped (plain words). */
export function judge(run, { side, inRaw, minOut = 0n, room = ROOM }) {
  if (!run?.ok || run.sol == null) return null;
  const amount = BigInt(inRaw || 0);
  const least = BigInt(minOut || 0);
  const stop = (why) => `The trade robot stopped this trade: in the test run on Solana ${why}. Nothing was signed or spent; please review it again.`;
  if (side === "buy") {
    if (-run.sol > amount + room) return stop("it would have taken more SOL than the review showed");
    if (run.coin != null && run.coin < least) return stop("you would have received fewer coins than the least shown");
    return null;
  }
  if (run.coin != null && -run.coin > amount) return stop("it would have taken more coins than the review showed");
  if (run.sol < least - room) return stop("you would have received less SOL than the least shown");
  return null;
}

/* ---------- after the trade ---------- */
// The programs trades of this site go through: Jupiter's swap (all versions in use), its Ultra order engine and its limit orders
const SWAP = new Set(["JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", "61DFfeTKM7trxYcPQCM78bJ794ddZprZpAwAnLiwTpYH", "DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH", "proVF4pMXVaYqmy4NjniPh4pqKNfMmsihgd4wdkCX3u"]);
const LIMIT = "j1o2qRpjcyUwEvwtcfhEQefh773ZgjxcVRry7LDqg5X";
const keyOf = (k) => (typeof k === "string" ? k : k?.pubkey?.toBase58?.() || String(k?.pubkey || ""));

/** What a finished trade really did (tx: getParsedTransaction). Amounts in whole coins and SOL.
 *  -> { kind: "buy" | "sell" | "swap" | "order" | "other", ok, mint, decimals, coins, sol, netFee, opened, price, at, slot } */
export function readReceipt(tx) {
  const m = tx?.meta;
  const keys = tx?.transaction?.message?.accountKeys || [];
  if (!m || !keys.length) return null;
  const all = [...(tx.transaction.message.instructions || []), ...(m.innerInstructions || []).flatMap((i) => i.instructions || [])].map((i) => i.programId?.toBase58?.() || String(i.programId || ""));
  const swap = all.some((p) => SWAP.has(p));
  const limit = all.includes(LIMIT);
  const out = { kind: "other", ok: !m.err, at: tx.blockTime ? tx.blockTime * 1000 : null, slot: tx.slot || 0 };
  if (!swap && !limit) return out;
  const moved = new Map(); // owner -> mint -> { raw, dec }
  const add = (list, sign) => {
    for (const b of list || []) {
      const o = moved.get(b.owner) || moved.set(b.owner, new Map()).get(b.owner);
      const e = o.get(b.mint) || o.set(b.mint, { raw: 0n, dec: b.uiTokenAmount?.decimals ?? 0 }).get(b.mint);
      e.raw += sign * BigInt(b.uiTokenAmount?.amount || 0);
    }
  };
  add(m.postTokenBalances, 1n);
  add(m.preTokenBalances, -1n);
  // the trader: the signer whose own coins moved (someone else may pay the network fee), else the fee payer
  const signers = keys.map((k, i) => ({ a: keyOf(k), i, s: k?.signer ?? i === 0 })).filter((k) => k.s);
  const coinsOf = (a) => [...(moved.get(a) || [])].filter(([mint, e]) => mint !== WSOL && e.raw !== 0n);
  const who = signers.find((k) => coinsOf(k.a).length) || signers[0];
  if (!who) return out;
  const had = new Set((m.preTokenBalances || []).map((b) => b.accountIndex));
  const has = new Set((m.postTokenBalances || []).map((b) => b.accountIndex));
  // accounts of the trader opened or closed on the way: their small deposits aren't part of the price
  let opened = 0;
  for (const b of m.postTokenBalances || []) if (b.owner === who.a && b.mint !== WSOL && !had.has(b.accountIndex) && !m.preBalances[b.accountIndex]) opened += m.postBalances[b.accountIndex];
  for (const b of m.preTokenBalances || []) if (b.owner === who.a && b.mint !== WSOL && !has.has(b.accountIndex) && !m.postBalances[b.accountIndex]) opened -= m.preBalances[b.accountIndex];
  const paidFee = who.i === 0 ? m.fee || 0 : 0;
  const wsol = Number(moved.get(who.a)?.get(WSOL)?.raw || 0n);
  const lam = m.postBalances[who.i] - m.preBalances[who.i] + wsol + paidFee + opened; // what the trade itself moved
  out.netFee = paidFee / 1e9;
  out.opened = opened / 1e9;
  const list = coinsOf(who.a).sort((x, y) => Number((y[1].raw < 0n ? -y[1].raw : y[1].raw) - (x[1].raw < 0n ? -x[1].raw : x[1].raw)));
  if (limit && !swap) return { ...out, kind: "order", sol: Math.abs(lam) / 1e9 };
  if (list.length > 1) return { ...out, kind: "swap" };
  if (!list.length) return { ...out, kind: out.ok ? "other" : "failed" };
  const [mint, e] = list[0];
  const coins = Number(e.raw < 0n ? -e.raw : e.raw) / 10 ** e.dec;
  const sol = Math.abs(lam) / 1e9;
  const kind = e.raw > 0n && lam < 0 ? "buy" : e.raw < 0n && lam > 0 ? "sell" : "other";
  return { ...out, kind, mint, decimals: e.dec, coins, sol, price: coins > 0 ? sol / coins : 0 };
}
