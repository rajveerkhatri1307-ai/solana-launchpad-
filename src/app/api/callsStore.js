// Community callouts, stored on-chain so they can't be faked, edited or lost:
// a call is a tiny Solana transaction signed by the caller's own wallet, with the memo
// "createcrypto-call:v1:<mint>|<note>" and the read-only reference key CALLS_REF (no payment, only the network fee).
// The server reads every such transaction (getSignaturesForAddress on CALLS_REF), keeps one call per wallet
// every 6 hours, records the coin's real price when the call is first seen (Jupiter; for calls it saw late, the
// close of the real 1-minute candle at the call's time from GeckoTerminal) and ranks callers by how their calls
// really did since. Nothing is estimated: a call with no real price at call time is shown but not scored.
import fs from "fs";
import os from "os";
import path from "path";
import { PublicKey } from "@solana/web3.js";
import { checkCoins, checkCoinNow } from "./coinSafety";
import { withRpc } from "./solanaRpc";

export const CALLS_REF = "EB28w3TyQADQAEKrCDj86ZpLGTrqg9rS8bvWMy9EGAFB";
export const CALL_PREFIX = "createcrypto-call:v1:";
export const CALL_GAP_MS = 6 * 3600_000;
const JUDGE_AFTER_MS = 15 * 60_000; // a call is judged after 15 minutes
const WINDOW_MS = 30 * 86400_000; // leaderboard covers the last 30 days
const FILE = path.join(os.tmpdir(), "createcrypto-calls-v1.json");
const isMint = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s || "");

const S = (globalThis.__prCalls ||= { calls: {}, lastSig: null, readAt: 0, reading: null, prices: { at: 0, map: {} }, meta: {}, loaded: false });

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const d = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (d?.calls) {
      S.calls = d.calls;
      S.lastSig = d.lastSig || null;
    }
  } catch {}
}
function save() {
  try {
    fs.writeFileSync(FILE, JSON.stringify({ calls: S.calls, lastSig: S.lastSig }));
  } catch {}
}

// Memo text of a call: "createcrypto-call:v1:<mint>|<note>"
export function parseMemo(text) {
  const t = String(text || "");
  const i = t.indexOf(CALL_PREFIX);
  if (i < 0) return null;
  const [mint, ...rest] = t.slice(i + CALL_PREFIX.length).split("|");
  if (!isMint(mint)) return null;
  const note = rest.join("|").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
  return { mint, note };
}

// Real prices now: Jupiter's price API (50 coins per request), cached 20 s
async function pricesNow(mints) {
  const want = [...new Set(mints)].filter(isMint);
  if (Date.now() - S.prices.at < 20_000 && want.every((m) => m in S.prices.map)) return S.prices.map;
  const map = { ...S.prices.map };
  for (let i = 0; i < want.length; i += 50) {
    try {
      const r = await fetch(`https://lite-api.jup.ag/price/v3?ids=${want.slice(i, i + 50).join(",")}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
      const d = r.ok ? await r.json() : {};
      for (const m of want.slice(i, i + 50)) map[m] = Number(d?.[m]?.usdPrice) > 0 ? Number(d[m].usdPrice) : null;
    } catch {}
  }
  S.prices = { at: Date.now(), map };
  return map;
}

// Name, ticker, logo and supply (Jupiter), cached 6 h
async function metaOf(mint) {
  const m = S.meta[mint];
  if (m && Date.now() - m.at < 6 * 3600_000) return m;
  try {
    const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${mint}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    const t = (r.ok ? await r.json() : []).find((x) => x.id === mint);
    if (t) {
      const supply = Number(t.mcap) > 0 && Number(t.usdPrice) > 0 ? Number(t.mcap) / Number(t.usdPrice) : null;
      S.meta[mint] = { at: Date.now(), name: t.name || "", symbol: t.symbol || "", icon: t.icon || "", supply };
      return S.meta[mint];
    }
  } catch {}
  return m || null;
}

// Price at a past minute: close of the coin's real 1-minute candle on its busiest GeckoTerminal pool
async function candleClose(mint, atMs) {
  try {
    const p = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${mint}/pools?page=1`, { signal: AbortSignal.timeout(8000) });
    const pool = p.ok ? (await p.json())?.data?.[0]?.attributes?.address : null;
    if (!pool) return null;
    const before = Math.floor(atMs / 1000) + 60;
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${pool}/ohlcv/minute?aggregate=1&limit=3&before_timestamp=${before}&token=${mint}`, { signal: AbortSignal.timeout(8000) });
    const list = r.ok ? (await r.json())?.data?.attributes?.ohlcv_list || [] : [];
    // the newest candle that started at or before the call
    const c = list.filter((k) => k[0] * 1000 <= atMs + 59_000).sort((a, b) => b[0] - a[0])[0];
    return c && Number(c[4]) > 0 ? Number(c[4]) : null;
  } catch {
    return null;
  }
}

// Reads new call transactions from the chain (at most every 15 s unless forced)
export async function readCalls(force = false) {
  load();
  if (S.reading) return S.reading;
  if (!force && Date.now() - S.readAt < 15_000) return;
  S.reading = (async () => {
    try {
      const fresh = await withRpc(
        async (connection) => {
          const ref = new PublicKey(CALLS_REF);
          const sigs = [];
          let before;
          for (let page = 0; page < 10; page++) {
            const list = await connection.getSignaturesForAddress(ref, { limit: 1000, before, until: S.lastSig || undefined });
            sigs.push(...list);
            if (list.length < 1000) break;
            before = list[list.length - 1].signature;
          }
          const ok = sigs.filter((s) => !s.err && !S.calls[s.signature]);
          const out = [];
          let missing = ok.length > 400; // the rest is read on the next pass
          for (let i = 0; i < Math.min(ok.length, 400); i += 4) {
            // one by one (4 at a time): public RPCs refuse batched transaction reads
            const txs = await Promise.all(
              ok.slice(i, i + 4).map((s) => connection.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 1, commitment: "confirmed" }).catch(() => null))
            );
            txs.forEach((tx, k) => {
              if (!tx) missing = true; // not served yet: read this stretch again next time
              if (!tx || tx.meta?.err) return;
              const memoIx = tx.transaction.message.instructions.find((ix) => ix.program === "spl-memo" && typeof ix.parsed === "string");
              const call = memoIx && parseMemo(memoIx.parsed);
              if (!call) return;
              const wallet = tx.transaction.message.accountKeys[0]?.pubkey?.toBase58?.();
              if (!wallet) return;
              out.push({ sig: ok[i + k].signature, wallet, mint: call.mint, note: call.note, at: (tx.blockTime || ok[i + k].blockTime || Math.floor(Date.now() / 1000)) * 1000 });
            });
          }
          return { out, newest: missing ? null : sigs[0]?.signature || null };
        },
        { skip: ["publicnode"] }
      );
      if (fresh.newest) S.lastSig = fresh.newest;
      const recent = fresh.out.filter((c) => Date.now() - c.at < JUDGE_AFTER_MS);
      const prices = recent.length ? await pricesNow(recent.map((c) => c.mint)) : {};
      for (const c of fresh.out) {
        // Seen within 15 min of the call: today's real price is the price at the call
        const p = Date.now() - c.at < JUDGE_AFTER_MS ? prices[c.mint] : null;
        S.calls[c.sig] = { ...c, priceAt: p || null, priceSrc: p ? "live" : null };
      }
      // Calls seen late (e.g. after a restart): the real 1-minute candle at the call's time, 5 per read
      const missing = Object.values(S.calls)
        .filter((c) => !c.priceAt && !c.noCandle && Date.now() - c.at < 7 * 86400_000 && Date.now() - c.at >= JUDGE_AFTER_MS)
        .slice(0, 5);
      for (const c of missing) {
        const p = await candleClose(c.mint, c.at);
        if (p) Object.assign(c, { priceAt: p, priceSrc: "candle" });
        else c.noCandle = true;
      }
      if (fresh.out.length || missing.length) save();
    } catch {
      // keep what we have; the next read tries again
    } finally {
      S.readAt = Date.now();
      S.reading = null;
    }
  })();
  return S.reading;
}

// One call per wallet every 6 hours: later ones inside the window don't count
function counted() {
  const list = Object.values(S.calls).sort((a, b) => a.at - b.at);
  const last = {};
  const out = [];
  for (const c of list) {
    if (last[c.wallet] && c.at - last[c.wallet] < CALL_GAP_MS) continue;
    last[c.wallet] = c.at;
    out.push(c);
  }
  return out;
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null;
};

export async function callsView({ limit = 120 } = {}) {
  await readCalls();
  const list = counted().filter((c) => Date.now() - c.at < WINDOW_MS);
  const prices = await pricesNow(list.map((c) => c.mint));
  // calls on coins that have since failed the safety check are left out of the board
  const safety = await checkCoins([...new Set(list.map((c) => c.mint))].map((mint) => ({ mint }))).catch(() => ({}));
  const latest = list.filter((c) => safety[c.mint]?.ok !== false).slice(-limit).reverse();
  await Promise.all([...new Set(latest.map((c) => c.mint))].map((m) => metaOf(m)));
  const view = (c) => {
    const now = prices[c.mint] || null;
    const meta = S.meta[c.mint] || {};
    const judged = c.priceAt > 0 && now > 0 && Date.now() - c.at >= JUDGE_AFTER_MS;
    return {
      sig: c.sig,
      wallet: c.wallet,
      mint: c.mint,
      note: c.note,
      at: c.at,
      priceAt: c.priceAt || null,
      priceNow: now,
      move: c.priceAt > 0 && now > 0 ? ((now - c.priceAt) / c.priceAt) * 100 : null,
      judged,
      name: meta.name || "",
      symbol: meta.symbol || "",
      icon: meta.icon || "",
      mcapNow: now > 0 && meta.supply > 0 ? now * meta.supply : null,
    };
  };
  const calls = latest.map(view);
  // Leaderboard: callers ranked by the median move of their judged calls (3+ calls), then win rate
  const by = {};
  for (const c of list) {
    const v = view(c);
    if (!v.judged) continue;
    (by[c.wallet] ||= []).push(v);
  }
  const leaders = Object.entries(by)
    .map(([wallet, vs]) => {
      const moves = vs.map((v) => v.move);
      const best = vs.reduce((a, b) => (b.move > a.move ? b : a));
      return { wallet, calls: vs.length, wins: moves.filter((m) => m > 0).length, median: median(moves), best: { mint: best.mint, symbol: S.meta[best.mint]?.symbol || "", move: best.move } };
    })
    .sort((a, b) => (b.calls >= 3) - (a.calls >= 3) || b.median - a.median || b.wins / b.calls - a.wins / a.calls)
    .slice(0, 50);
  return { ref: CALLS_REF, prefix: CALL_PREFIX, gapHours: CALL_GAP_MS / 3600_000, calls, leaders, updatedAt: Date.now() };
}

// When this wallet may call again (one call per 6 hours)
export async function nextCallAt(wallet) {
  await readCalls();
  const mine = counted().filter((c) => c.wallet === wallet);
  const last = mine[mine.length - 1];
  return last ? last.at + CALL_GAP_MS : 0;
}

// A coin can be called only if it has a real price right now
export async function checkCoin(mint) {
  if (!isMint(mint)) return null;
  const sv = await checkCoinNow(mint).catch(() => null);
  if (sv && !sv.ok) return null; // honeypot, can't be sold or flagged: can't be called
  const prices = await pricesNow([mint]);
  if (!(prices[mint] > 0)) return null;
  const meta = await metaOf(mint);
  return { mint, price: prices[mint], name: meta?.name || "", symbol: meta?.symbol || "", icon: meta?.icon || "" };
}
