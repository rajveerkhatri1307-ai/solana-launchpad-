// What a Solana wallet really paid for its coins, read from its own transactions on Solana (My portfolio's
// "Invested", returns since buying and the History tab). Nothing is estimated:
//   - each transaction is read from Solana (public server first: api.mainnet-beta keeps the whole history and counts
//     each visitor's own address; the site's RPC only when it refuses), a few at a time, newest first;
//   - a transaction where the wallet's coin balance rose while its SOL (or USDC / USDT) went down is a buy, the
//     other way round a sale; the SOL is the wallet's real change with the network fee and without the deposits of
//     token accounts it opened or closed (those come back); coins that arrived with nothing paid are "received"
//     (no cost known), a coin-for-coin swap too;
//   - SOL is priced in dollars at the minute the trade landed (Binance's SOLUSDT 1-minute close; past minutes never
//     change), USDC and USDT at $1.
// Transactions never change, so each wallet's results are kept in this browser (pr_whist_v1:<wallet>, a data cache)
// and a later visit reads only what is new. Pure parts (parseTx, historyLedger) run in Node for tests.

const SOL_MINT = "So11111111111111111111111111111111111111112";
const STABLES = new Set(["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";
const MAX_TXS = 1500; // the newest 1,500 transactions of a wallet (about a year for most traders)
const KEY = (w) => `pr_whist_v1:${w}`;

const keyOf = (k) => (typeof k === "string" ? k : k?.pubkey ? String(k.pubkey) : "");

/**
 * One transaction (getTransaction, jsonParsed) seen from `owner`: null when it moved none of its coins, else
 * { s, t, coins: [[mint, qtyChange]], sol: SOL change (fee in, token-account deposits out), usd: USDC/USDT change }.
 */
export function parseTx(tx, owner, sig) {
  const meta = tx?.meta;
  if (!meta || meta.err || !tx.blockTime) return null;
  const keys = (tx.transaction?.message?.accountKeys || []).map(keyOf);
  const me = keys.indexOf(owner);
  const pre = meta.preBalances || [];
  const post = meta.postBalances || [];
  let lamports = me >= 0 ? (post[me] || 0) - (pre[me] || 0) : 0;
  const acc = new Map(); // accountIndex -> { mint, pre, post, dec } of the owner's token accounts
  const take = (list, side) => {
    for (const b of list || []) {
      if (b?.owner !== owner || !b.mint) continue;
      const a = acc.get(b.accountIndex) || { mint: b.mint, pre: 0n, post: 0n, dec: Number(b.uiTokenAmount?.decimals) || 0 };
      a[side] = BigInt(b.uiTokenAmount?.amount || "0");
      acc.set(b.accountIndex, a);
    }
  };
  take(meta.preTokenBalances, "pre");
  take(meta.postTokenBalances, "post");
  const coins = new Map();
  let usd = 0;
  for (const [i, a] of acc) {
    const wsol = a.mint === SOL_MINT;
    // a token account's lamports are its deposit (plus, for wrapped SOL, the SOL it wraps): a deposit paid or
    // refunded is neither a cost nor proceeds, the wrapped SOL is the wallet's SOL
    const rentPre = (pre[i] || 0) - (wsol ? Number(a.pre) : 0);
    const rentPost = (post[i] || 0) - (wsol ? Number(a.post) : 0);
    lamports += rentPost - rentPre;
    const d = a.post - a.pre;
    if (wsol) lamports += Number(d);
    else if (d !== 0n) {
      const q = Number(d) / 10 ** a.dec;
      if (STABLES.has(a.mint)) usd += q;
      else coins.set(a.mint, (coins.get(a.mint) || 0) + q);
    }
  }
  const list = [...coins].filter(([, q]) => q !== 0);
  if (!list.length) return null;
  // A launch (the coin's own mint account was made in this transaction): the wallet also paid the deposits of the
  // coin's new accounts (mint, pool, vaults), which aren't the coins' price. Its cost is the SOL the first buy put
  // into the curve: the rise of the pool's wrapped-SOL vaults (the trading fee included).
  const mintAt = list.length === 1 ? keys.indexOf(list[0][0]) : -1;
  if (mintAt >= 0 && !(pre[mintAt] > 0) && post[mintAt] > 0) {
    let into = 0n;
    const before = new Map((meta.preTokenBalances || []).map((b) => [b.accountIndex, BigInt(b.uiTokenAmount?.amount || "0")]));
    for (const b of meta.postTokenBalances || [])
      if (b.mint === SOL_MINT && b.owner !== owner) {
        const d = BigInt(b.uiTokenAmount?.amount || "0") - (before.get(b.accountIndex) || 0n);
        if (d > 0n) into += d;
      }
    return { s: sig || tx.transaction?.signatures?.[0] || "", t: tx.blockTime, coins: list, sol: -Number(into) / 1e9, usd, launch: true };
  }
  return { s: sig || tx.transaction?.signatures?.[0] || "", t: tx.blockTime, coins: list, sol: lamports / 1e9, usd };
}

/** What a parsed transaction was for one coin: "b" buy, "l" launch (with its first buy), "s" sale, "i" received, "o" sent away, with its dollar value. */
export function eventsOf(p, solUsd) {
  if (!p) return [];
  const dust = 0.00002; // the network fee alone isn't a payment
  if (p.coins.length !== 1) return p.coins.map(([m, q]) => ({ s: p.s, t: p.t, m, q: Math.abs(q), k: q > 0 ? "i" : "o", u: null }));
  const [m, q] = p.coins[0];
  const value = (solPart, usdPart) => (solPart > 0 && !(solUsd > 0) ? null : solPart * (solUsd || 0) + usdPart);
  if (q > 0 && (p.sol < -dust || p.usd < 0)) return [{ s: p.s, t: p.t, m, q, k: p.launch ? "l" : "b", u: value(Math.max(0, -p.sol), Math.max(0, -p.usd)) }];
  if (q < 0 && (p.sol > dust || p.usd > 0)) return [{ s: p.s, t: p.t, m, q: -q, k: "s", u: value(Math.max(0, p.sol), Math.max(0, p.usd)) }];
  return [{ s: p.s, t: p.t, m, q: Math.abs(q), k: q > 0 ? "i" : "o", u: null }];
}

/**
 * Average-cost ledger per coin from the wallet's events (oldest first): { qty (coins with a known cost), unk (coins
 * received with none), cost, realized, buys, sells }. A sale takes known and unknown coins in proportion.
 */
export function historyLedger(events) {
  const by = {};
  for (const e of [...(events || [])].sort((a, b) => a.t - b.t)) {
    const b = (by[e.m] ||= { qty: 0, unk: 0, cost: 0, realized: 0, buys: 0, sells: 0, from: e.t });
    if (e.k === "l") b.launched = true;
    if ((e.k === "b" || e.k === "l") && e.u != null) {
      b.qty += e.q;
      b.cost += e.u;
      b.buys++;
    } else if (e.k === "b" || e.k === "l" || e.k === "i") b.unk += e.q;
    else {
      const held = b.qty + b.unk;
      if (!(held > 0)) continue;
      const out = Math.min(e.q, held);
      const known = out * (b.qty / held);
      const basis = b.qty > 0 ? b.cost * (known / b.qty) : 0;
      if (e.k === "s" && e.u != null && known > 0) {
        b.realized += e.u * (known / e.q) - basis;
        b.sells++;
      }
      b.cost -= basis;
      b.qty -= known;
      b.unk = Math.max(0, b.unk - (out - known));
    }
  }
  return by;
}

// ---- browser side ----

function loadSaved(w) {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(w)) || "null");
    if (d?.v === 1 && Array.isArray(d.ev)) return d;
  } catch {}
  return { v: 1, top: "", bottom: "", end: false, n: 0, ev: [] };
}
function save(w, d) {
  try {
    localStorage.setItem(KEY(w), JSON.stringify(d));
  } catch {
    // a full storage keeps the newest 2,000 events
    try {
      localStorage.setItem(KEY(w), JSON.stringify({ ...d, ev: d.ev.slice(-2000) }));
    } catch {}
  }
}
const pack = (e) => [e.s, e.t, e.m, +e.q.toPrecision(10), e.k, e.u == null ? null : +e.u.toFixed(6)];
export const unpack = (a) => ({ s: a[0], t: a[1], m: a[2], q: a[3], k: a[4], u: a[5] });

/** The events already read for this wallet (instant, from this browser). */
export function savedHistory(w) {
  const d = w ? loadSaved(w) : null;
  return d ? { events: d.ev.map(unpack), n: d.n, end: d.end } : { events: [], n: 0, end: false };
}

let siteOutUntil = 0;
let siteUsed = 0; // the site's RPC is a backup here, at most 200 history reads a visit (its monthly allowance is for trades)
async function rpc(method, params, signal) {
  const site = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "";
  const urls = [PUBLIC_RPC, PUBLIC_RPC, ...(site && Date.now() > siteOutUntil && siteUsed < 200 ? [site] : [])];
  let last = null;
  for (let i = 0; i < urls.length; i++) {
    if (signal?.aborted) throw new Error("stopped");
    try {
      const r = await fetch(urls[i], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: signal ? AbortSignal.any?.([signal, AbortSignal.timeout(15000)]) || signal : AbortSignal.timeout(15000),
      });
      if (urls[i] === site) siteUsed++;
      const j = r.ok ? await r.json() : null;
      if (j && !j.error) return j.result;
      last = j?.error?.message || `HTTP ${r.status}`;
      if (urls[i] === site && /max usage|credits|429|401|403/i.test(String(last) + r.status)) siteOutUntil = Date.now() + 30 * 60_000;
    } catch (e) {
      if (signal?.aborted) throw e;
      last = e?.message;
    }
    if (i === 0) await new Promise((res) => setTimeout(res, 1500)); // the public server's per-second limit
  }
  throw new Error(last || "Solana didn't answer");
}

const MINUTE = new Map(); // unix minute -> SOL/USD close
async function solUsdAt(times, signal) {
  const need = [...new Set(times.map((t) => Math.floor(t / 60)))].filter((m) => !MINUTE.has(m)).sort((a, b) => a - b);
  // one Binance call covers 1,000 minutes; at most 40 calls a run, the rest next run
  const starts = [];
  for (const m of need) if (!starts.length || m >= starts[starts.length - 1] + 1000) starts.push(m);
  for (const s of starts.slice(0, 40)) {
    if (signal?.aborted) return;
    for (const host of ["https://data-api.binance.vision", "https://api.binance.com"]) {
      try {
        const r = await fetch(`${host}/api/v3/klines?symbol=SOLUSDT&interval=1m&startTime=${s * 60000}&limit=1000`, { signal: AbortSignal.timeout(10000) });
        const k = r.ok ? await r.json() : null;
        if (!Array.isArray(k)) continue;
        for (const c of k) MINUTE.set(Math.floor(c[0] / 60000), Number(c[4]));
        // minutes Binance has no candle for (none exist since 2020) stay unknown, never filled in
        for (let m = s; m < s + 1000 && m <= need[need.length - 1]; m++) if (!MINUTE.has(m)) MINUTE.set(m, 0);
        break;
      } catch {}
    }
  }
}
const priceAt = (t) => MINUTE.get(Math.floor(t / 60)) || 0;

const running = new Map(); // wallet -> promise

/**
 * Reads what is new in the wallet's history (and older pages until MAX_TXS), calling onUpdate({ events, n, end,
 * busy }) as results arrive. One run per wallet at a time; stop with the AbortSignal.
 */
export function readHistory(w, onUpdate, signal) {
  if (!w) return Promise.resolve();
  if (running.has(w)) return running.get(w).then(() => onUpdate?.({ ...savedHistory(w), busy: false }));
  const job = (async () => {
    const d = loadSaved(w);
    const have = new Set(d.ev.map((a) => `${a[0]}:${a[2]}`));
    const tell = (busy) => onUpdate?.({ events: d.ev.map(unpack), n: d.n, end: d.end, busy });
    let lastTell = 0;
    const work = async (sigs, onDone) => {
      for (let i = 0; i < sigs.length; i += 3) {
        if (signal?.aborted) return false;
        const part = sigs.slice(i, i + 3);
        const txs = await Promise.all(
          part.map((x) => rpc("getTransaction", [x.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }], signal).catch(() => undefined))
        );
        if (txs.some((t) => t === undefined)) return false; // Solana refused: stop here, the rest next time
        const parsed = txs.map((t, j) => parseTx(t, w, part[j].signature)).filter(Boolean);
        if (parsed.length) await solUsdAt(parsed.filter((p) => p.sol !== 0).map((p) => p.t), signal);
        for (const p of parsed)
          for (const e of eventsOf(p, priceAt(p.t))) {
            if (have.has(`${e.s}:${e.m}`)) continue;
            have.add(`${e.s}:${e.m}`);
            d.ev.push(pack(e));
          }
        d.n += part.length;
        onDone(part[part.length - 1].signature);
        if (Date.now() - lastTell > 800) {
          lastTell = Date.now();
          save(w, d);
          tell(true);
        }
      }
      return true;
    };
    try {
      // new transactions since the last visit
      if (d.top) {
        const fresh = ((await rpc("getSignaturesForAddress", [w, { until: d.top, limit: 1000 }], signal)) || []).filter((x) => !x.err);
        if (fresh.length) {
          const ok = await work(fresh, () => {});
          if (ok) d.top = fresh[0].signature;
        }
      }
      // older pages, newest first, until the wallet's start or MAX_TXS
      while (!d.end && d.n < MAX_TXS && !signal?.aborted) {
        const page = (await rpc("getSignaturesForAddress", [w, { ...(d.bottom ? { before: d.bottom } : {}), limit: 1000 }], signal)) || [];
        if (!d.top && page[0]) d.top = page[0].signature;
        if (!page.length) {
          d.end = true;
          break;
        }
        const good = page.filter((x) => !x.err);
        const ok = await work(good, (s) => (d.bottom = s));
        if (!ok) break;
        d.bottom = page[page.length - 1].signature;
        if (page.length < 1000) d.end = true;
      }
    } catch {}
    save(w, d);
    tell(false);
  })().finally(() => running.delete(w));
  running.set(w, job);
  return job;
}
