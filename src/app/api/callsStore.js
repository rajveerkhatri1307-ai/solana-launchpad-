// Community callouts, stored on-chain so they can't be faked, edited or lost:
// a call is a tiny Solana transaction signed by the caller's own wallet, with the memo
// "createcrypto-call:v1:<mint>|<note>" and the read-only reference key CALLS_REF (no payment, only the network fee).
// The server reads every such transaction (getSignaturesForAddress on CALLS_REF), keeps one call per wallet
// every 2 hours, records the coin's real price when the call is first seen (Jupiter; for calls it saw late, the
// close of the real 1-minute candle at the call's time from GeckoTerminal) and ranks callers by how their calls
// really did since. Nothing is estimated: a call with no real price at call time is shown but not scored.
import fs from "fs";
import os from "os";
import path from "path";
import { PublicKey } from "@solana/web3.js";
import { checkCoins, checkCoinNow } from "./coinSafety";
import { withRpc } from "./solanaRpc";
import { addMeta } from "./curveData";
import { recentQuote } from "./priceBot";
import { askSelf } from "./speedGuard";

export const CALLS_REF = "EB28w3TyQADQAEKrCDj86ZpLGTrqg9rS8bvWMy9EGAFB";
export const CALL_PREFIX = "createcrypto-call:v1:";
export const CALL_GAP_MS = 2 * 3600_000;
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
      for (const m of want.slice(i, i + 50)) if (Number(d?.[m]?.usdPrice) > 0) map[m] = Number(d[m].usdPrice);
      else if (r.ok) map[m] = null;
    } catch {}
  }
  // Jupiter refused or doesn't price the coin yet: the price robot's own recent quote, else (a few at a time) the
  // coin's curve or pool when it was launched here
  const left = want.filter((m) => !(map[m] > 0));
  for (const m of left) {
    const q = recentQuote(m, 60000);
    if (q?.price > 0 && q.status !== "conflict") map[m] = q.price;
  }
  for (const m of left.filter((x) => !(map[x] > 0)).slice(0, 5)) {
    const p = await sitePrice(m);
    if (p > 0) map[m] = p;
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
        { skip: ["publicnode"], budget: ["calls", 300] }
      );
      if (fresh.newest) S.lastSig = fresh.newest;
      const recent = fresh.out.filter((c) => Date.now() - c.at < JUDGE_AFTER_MS);
      const prices = recent.length ? await pricesNow(recent.map((c) => c.mint)) : {};
      for (const c of fresh.out) {
        // Seen within 15 min of the call: today's real price is the price at the call
        const p = Date.now() - c.at < JUDGE_AFTER_MS ? prices[c.mint] : null;
        S.calls[c.sig] = { ...c, priceAt: p || null, priceSrc: p ? "live" : null };
      }
      // The caller's real holding of the coin when the call was made (read on-chain, only for calls seen within
      // 15 minutes): "Profit since call" is that holding × the price move since. Older calls show no profit.
      for (const c of recent.slice(0, 20)) {
        const bal = await balanceOf(c.wallet, c.mint).catch(() => null);
        if (bal != null && S.calls[c.sig]) S.calls[c.sig].balAt = bal;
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

// A wallet's balance of one coin (all its token accounts, both token programs), from the chain
async function balanceOf(wallet, mint) {
  return withRpc(
    async (connection) => {
      const r = await connection.getParsedTokenAccountsByOwner(new PublicKey(wallet), { mint: new PublicKey(mint) });
      return r.value.reduce((t, a) => t + (Number(a.account.data?.parsed?.info?.tokenAmount?.uiAmount) || 0), 0);
    },
    { skip: ["publicnode"], budget: ["calls", 300] }
  );
}
// Callers' holdings now, for the calls on screen: { "wallet:mint": { bal, balAt } }, cached 60 s each
const POS = (globalThis.__prCallPos ||= new Map());
export async function positionsOf(keys) {
  load();
  const want = [...new Set(keys)].filter((k) => /^[1-9A-HJ-NP-Za-km-z]{32,44}:[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(k)).slice(0, 30);
  const out = {};
  const todo = [];
  for (const k of want) {
    const hit = POS.get(k);
    if (hit && Date.now() - hit.at < 60_000) out[k] = hit.bal;
    else todo.push(k);
  }
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(
      todo.slice(i, i + 4).map(async (k) => {
        const [w, m] = k.split(":");
        const bal = await balanceOf(w, m).catch(() => null);
        if (bal != null) {
          POS.set(k, { at: Date.now(), bal });
          out[k] = bal;
        }
      })
    );
  }
  if (POS.size > 3000) for (const k of [...POS.keys()].slice(0, 1000)) POS.delete(k);
  return out;
}

// One call per wallet every 2 hours: later ones inside the window don't count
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

/** Calls that count (one per wallet every 2 hours), oldest first: also shown in the world feed (worldCalls.js) */
export const countedCalls = () => (load(), counted());

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null;
};

export async function callsView({ limit = 300 } = {}) {
  await readCalls();
  const list = counted().filter((c) => Date.now() - c.at < WINDOW_MS);
  const prices = await pricesNow(list.map((c) => c.mint));
  // calls on coins that have since failed the safety check are left out of the board
  const safety = await checkCoins([...new Set(list.map((c) => c.mint))].map((mint) => ({ mint }))).catch(() => ({}));
  const safe = list.filter((c) => safety[c.mint]?.ok !== false);
  // the feed shows calls of the last 48 hours only (the records below still judge their whole window)
  const latest = safe.filter((c) => Date.now() - c.at < 2 * 86400_000).slice(-limit).reverse();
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
      balAt: c.balAt ?? null,
      priceNow: now,
      move: c.priceAt > 0 && now > 0 ? ((now - c.priceAt) / c.priceAt) * 100 : null,
      judged,
      name: meta.name || "",
      symbol: meta.symbol || "",
      icon: meta.icon || "",
      mcapNow: now > 0 && meta.supply > 0 ? now * meta.supply : null,
      mcapAt: c.priceAt > 0 && meta.supply > 0 ? c.priceAt * meta.supply : null,
    };
  };
  const views = safe.map(view);
  // Leaderboards for the last 24 hours, 7 days and 30 days: callers ranked by the median move of their judged
  // calls (3+ calls first), then win rate
  const board = (ms) => {
    const by = {};
    for (const v of views) if (v.judged && Date.now() - v.at < ms) (by[v.wallet] ||= []).push(v);
    return Object.entries(by)
      .map(([wallet, vs]) => {
        const moves = vs.map((v) => v.move);
        const best = vs.reduce((a, b) => (b.move > a.move ? b : a));
        return { wallet, calls: vs.length, wins: moves.filter((m) => m > 0).length, median: median(moves), best: { mint: best.mint, symbol: S.meta[best.mint]?.symbol || "", move: best.move } };
      })
      .sort((a, b) => (b.calls >= 3) - (a.calls >= 3) || b.median - a.median || b.wins / b.calls - a.wins / a.calls)
      .slice(0, 50);
  };
  const leadersBy = { day: board(86400_000), week: board(7 * 86400_000), month: board(WINDOW_MS) };
  const rank = Object.fromEntries(leadersBy.month.map((l, i) => [l.wallet, { rank: i + 1, winRate: l.calls ? Math.round((l.wins / l.calls) * 100) : null, judgedCalls: l.calls }]));
  const calls = latest.map((c) => ({ ...view(c), caller: rank[c.wallet] || null }));
  // Hot coins: called by the most different wallets in the last 24 hours
  const day = views.filter((v) => Date.now() - v.at < 86400_000);
  const byCoin = {};
  for (const v of day) {
    const h = (byCoin[v.mint] ||= { mint: v.mint, name: v.name, symbol: v.symbol, icon: v.icon, priceNow: v.priceNow, mcapNow: v.mcapNow, wallets: new Set(), calls: 0, moves: [], lastAt: 0, lastNote: "" });
    h.wallets.add(v.wallet);
    h.calls++;
    if (v.judged) h.moves.push(v.move);
    if (v.at > h.lastAt) Object.assign(h, { lastAt: v.at, lastNote: v.note || h.lastNote });
  }
  const hot = Object.values(byCoin)
    .map(({ wallets, moves, ...h }) => ({ ...h, callers: wallets.size, median: moves.length ? median(moves) : null }))
    .sort((a, b) => b.callers - a.callers || b.calls - a.calls || b.lastAt - a.lastAt)
    .slice(0, 30);
  const judgedDay = day.filter((v) => v.judged);
  const bestDay = judgedDay.reduce((a, b) => (!a || b.move > a.move ? b : a), null);
  const stats = {
    calls24h: day.length,
    callers24h: new Set(day.map((v) => v.wallet)).size,
    winRate24h: judgedDay.length ? Math.round((judgedDay.filter((v) => v.move > 0).length / judgedDay.length) * 100) : null,
    best24h: bestDay ? { mint: bestDay.mint, symbol: bestDay.symbol, move: bestDay.move, wallet: bestDay.wallet } : null,
  };
  return { ref: CALLS_REF, prefix: CALL_PREFIX, gapHours: CALL_GAP_MS / 3600_000, calls, leaders: leadersBy.month, leadersBy, hot, stats, updatedAt: Date.now() };
}

// When this wallet may call again (one call per 2 hours)
export async function nextCallAt(wallet) {
  await readCalls();
  const mine = counted().filter((c) => c.wallet === wallet);
  const last = mine[mine.length - 1];
  return last ? last.at + CALL_GAP_MS : 0;
}

// A coin launched on CreateCrypto's own launch settings, read on its curve (or its pool once it graduated): price in
// dollars, name, ticker and logo. Jupiter's price API refuses this server about half the time at busy moments, and a
// coin minutes old may not be priced there yet: calling the site's own launches never waits for it.
async function sitePrice(mint) {
  try {
    const r = await askSelf(`/api/curve?mint=${mint}`, { timeoutMs: 12000 });
    const c = r?.json?.coin;
    const solUsd = Number(r?.json?.solUsd) || 0;
    return c && c.priceSol > 0 && solUsd > 0 ? c.priceSol * solUsd : 0;
  } catch {
    return 0;
  }
}
async function siteCoin(mint) {
  try {
    const price = await sitePrice(mint);
    if (!(price > 0)) return null;
    const [meta] = await withRpc((conn) => addMeta(conn, [{ mint }]), { skip: ["publicnode"] }).catch(() => [null]);
    return { price, name: meta?.name || "", symbol: meta?.symbol || "", icon: meta?.image || "" };
  } catch {
    return null;
  }
}

// A coin can be called only if it passed the scam check and has a real price right now.
// -> { coin } or { coin: null, why: "unsafe" | "checking" | "noprice", reason }
export async function checkCoinWhy(mint) {
  if (!isMint(mint)) return { coin: null, why: "noprice" };
  const sv = await checkCoinNow(mint).catch(() => null);
  // still being checked (Jupiter's record didn't come in yet): not a refusal, asked again in a minute
  if (sv && !sv.ok && sv.wait) return { coin: null, why: "checking" };
  if (sv && !sv.ok) return { coin: null, why: "unsafe", reason: sv.why || "" }; // honeypot, can't be sold or flagged
  const prices = await pricesNow([mint]);
  const price = prices[mint] > 0 ? prices[mint] : 0;
  let site = null;
  if (!(price > 0)) return { coin: null, why: "noprice" };
  let meta = await metaOf(mint);
  if (!meta?.symbol) {
    site ||= await siteCoin(mint);
    if (site?.symbol) meta = site;
  }
  return { coin: { mint, price, name: meta?.name || "", symbol: meta?.symbol || "", icon: meta?.icon || "" } };
}

export async function checkCoin(mint) {
  return (await checkCoinWhy(mint)).coin;
}
