import fs from "fs";
import os from "os";
import path from "path";
import { PublicKey } from "@solana/web3.js";
import {
  unpackMint,
  getExtensionTypes,
  ExtensionType,
  getTransferFeeConfig,
  getPermanentDelegate,
  getTransferHook,
  getDefaultAccountState,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  AccountState,
} from "@solana/spl-token";
import { withRpc } from "./solanaRpc";
import { readCurves, curveUnsellable } from "./curveState";
import { getSolUsd } from "./solUsd";

// Coin safety: a Solana coin is shown on the site only when nothing about it lets someone stop
// holders from selling or take their coins. Checks (all real data, nothing guessed):
//   on-chain mint: mint authority still on (more coins can be printed), freeze authority on (holders'
//   coins can be frozen = classic honeypot), Token-2022 traps (permanent delegate, transfer hook,
//   non-transferable, frozen-by-default, pausable, transfer fee over 5%);
//   Jupiter's token data: flagged suspicious (audit.isSus), top holders owning over 60%;
//   Jupiter's router: no route to sell the coin back for SOL (can be bought but not sold);
//   pump.fun coins still on their bonding curve: the curve read on-chain holds no SOL to pay sellers
//   (Mayhem mode, or coins bought out of it with no SOL left): decided at once, without the queue. A live SOL
//   curve that can pay a $2 sell passes the sell test from the curve itself (the curve buys coins back), so a
//   coin launched seconds ago doesn't wait for Jupiter to list it.
// Coins Jupiter marks "verified" (USDC, JUP, big established coins) keep authorities and holder
// concentration that are normal for them; a suspicious flag, a broken sell route, a non-transferable
// coin or a big transfer tax hide any coin.
const FILE = path.join(os.tmpdir(), "createcrypto-coin-safety-v1.json");
const RULES = 4; // raised when decide() gets a new rule: kept passing verdicts are then checked again at once
const OK_TTL = 30 * 60e3; // static checks of a passing coin
const OK_TTL_YOUNG = 5 * 60e3; // a coin under a day old: rugs happen in its first hours (Jupiter flags it, its pool is drained)
const BAD_TTL = 6 * 3600e3; // a failing coin is re-checked after 6 h
// Jupiter's "suspicious" flag on a coin minutes old often clears once its checks finish (a site launch was
// flagged for its first minutes, then not): such a verdict is asked again after 10 min, not 6 h
const SUS_TTL = 10 * 60e3;
const SUS_WHY = "flagged as suspicious by Jupiter's token checks";
// a verdict made without Jupiter's record (it refused, or doesn't know the coin yet) is asked again after a minute
const NOJUP_TTL = 60e3;
const ttlOf = (v, now) => (v.wait || v.noJup ? NOJUP_TTL : v.ok ? (v.born && now - v.born < 86400000 ? OK_TTL_YOUNG : OK_TTL) : v.why === SUS_WHY ? SUS_TTL : BAD_TTL);
const SELL_OK_TTL = 2 * 3600e3;
const SELL_BAD_TTL = 20 * 60e3; // a pool can come back: re-check unsellable coins sooner
const CURVE_NO_TTL = 2 * 60e3; // a bonding curve with no SOL to pay sellers: its curve is read again after 2 min
const JUP = "https://lite-api.jup.ag";
const SOL_MINT = "So11111111111111111111111111111111111111112";

const g = globalThis;
const S = (g.__ccSafety = g.__ccSafety || { map: new Map(), loaded: false, sellQ: new Map(), sellBusy: false, saveT: null });

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const now = Date.now();
    for (const [k, v] of Object.entries(j || {})) if (v && now - (v.at || 0) < BAD_TTL) S.map.set(k, v.ok && j.__rules !== RULES ? { ...v, at: 0 } : v);
  } catch {}
}
function save() {
  if (S.saveT) return;
  S.saveT = setTimeout(() => {
    S.saveT = null;
    // a verdict past the longest wait is asked again anyway: dropped, so the memory stays bounded
    if (S.map.size > 40000) {
      const old = Date.now() - BAD_TTL;
      for (const [k, v] of S.map) if ((v.at || 0) < old) S.map.delete(k);
      while (S.map.size > 40000) S.map.delete(S.map.keys().next().value);
    }
    try {
      const out = { __rules: RULES };
      let n = 0;
      for (const [k, v] of S.map) {
        out[k] = v;
        if (++n > 60000) break;
      }
      fs.writeFileSync(FILE, JSON.stringify(out));
    } catch {}
  }, 30000);
}

const isMint = (a) => typeof a === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);

// --- on-chain mint checks (100 accounts per RPC call) ---
function mintVerdict(addr, info) {
  if (!info) return { gone: true };
  const prog = info.owner?.equals?.(TOKEN_2022_PROGRAM_ID) ? TOKEN_2022_PROGRAM_ID : info.owner?.equals?.(TOKEN_PROGRAM_ID) ? TOKEN_PROGRAM_ID : null;
  if (!prog) return { notToken: true };
  let mint;
  try {
    mint = unpackMint(new PublicKey(addr), info, prog);
  } catch {
    return { notToken: true };
  }
  const r = { decimals: mint.decimals, mintAuth: !!mint.mintAuthority, freezeAuth: !!mint.freezeAuthority, t22: [] };
  if (prog === TOKEN_2022_PROGRAM_ID && mint.tlvData?.length) {
    let types = [];
    try {
      types = getExtensionTypes(mint.tlvData);
    } catch {}
    if (types.includes(ExtensionType.NonTransferable)) r.t22.push({ hard: true, why: "can't be transferred or sold (non-transferable token)" });
    const fee = types.includes(ExtensionType.TransferFeeConfig) ? getTransferFeeConfig(mint) : null;
    if (fee) {
      const bps = Math.max(Number(fee.newerTransferFee?.transferFeeBasisPoints || 0), Number(fee.olderTransferFee?.transferFeeBasisPoints || 0));
      if (bps > 1000) r.t22.push({ hard: true, why: `takes a ${(bps / 100).toFixed(1)}% tax on every transfer` });
      else if (bps > 500) r.t22.push({ why: `takes a ${(bps / 100).toFixed(1)}% tax on every transfer` });
    }
    const del = types.includes(ExtensionType.PermanentDelegate) ? getPermanentDelegate(mint) : null;
    if (del?.delegate && !del.delegate.equals(PublicKey.default)) r.t22.push({ why: "its creator can move or burn anyone's coins (permanent delegate)" });
    const hook = types.includes(ExtensionType.TransferHook) ? getTransferHook(mint) : null;
    if (hook?.programId && !hook.programId.equals(PublicKey.default)) r.t22.push({ why: "every transfer runs the creator's own program, which can block sells (transfer hook)" });
    const das = types.includes(ExtensionType.DefaultAccountState) ? getDefaultAccountState(mint) : null;
    if (das && das.state === AccountState.Frozen) r.t22.push({ why: "new holders' coins start frozen" });
    if (types.includes(26)) r.t22.push({ why: "its creator can pause all transfers (pausable)" });
  }
  return r;
}

async function readMints(addrs, opts = {}) {
  const out = new Map();
  for (let i = 0; i < addrs.length; i += 100) {
    const part = addrs.slice(i, i + 100);
    const infos = await withRpc((c) => c.getMultipleAccountsInfo(part.map((a) => new PublicKey(a))), opts.publicRpc ? { skip: ["helius"] } : {});
    part.forEach((a, j) => out.set(a, mintVerdict(a, infos[j])));
  }
  return out;
}

// --- Jupiter's token data (100 mints per call) ---
/** What the checks need from one Jupiter token record */
export function jupVerdictOf(t) {
  const tags = Array.isArray(t?.tags) ? t.tags : [];
  return {
    verified: tags.includes("verified") || tags.includes("strict"),
    sus: !!t?.audit?.isSus,
    top: Number(t?.audit?.topHoldersPercentage),
    price: Number(t?.usdPrice) || 0,
    // the real money side of its pools against its market cap (not for a coin still on a launch curve)
    backed: t?.liquidity != null && Number(t.mcap) >= 100000 && !(t.launchpad && !t.graduatedPool) ? Number(t.liquidity) / Number(t.mcap) : null,
    // money left in all its pools (not for a coin still on a launch curve, whose SOL is read on-chain)
    liq: t?.liquidity != null && !(t.launchpad && !t.graduatedPool) ? Number(t.liquidity) : null,
    born: Date.parse(t?.firstPool?.createdAt || t?.createdAt || "") || 0,
  };
}
// out.failed = coins Jupiter didn't answer for (refused, busy, timed out): Hostinger's address is refused about half
// the time at busy moments, and a coin decided without Jupiter's record skipped its "suspicious" flag and its real
// liquidity (copies named Pepe, Dogecoin, ApeCoin and SOL with $15-$7K of real money passed as safe). Asked once more
// after 1.5 s; still no answer = not decided this time.
async function readJup(addrs) {
  const out = new Map();
  out.failed = new Set();
  for (let i = 0; i < addrs.length; i += 100) {
    const part = addrs.slice(i, i + 100);
    let ok = false;
    for (let t = 0; t < 2 && !ok; t++) {
      if (t) await new Promise((r) => setTimeout(r, 1500));
      try {
        const r = await fetch(`${JUP}/tokens/v2/search?query=${part.join(",")}`, { cache: "no-store", signal: AbortSignal.timeout(12000) });
        if (!r.ok) continue;
        const list = await r.json();
        if (!Array.isArray(list)) continue;
        for (const x of list) if (x?.id) out.set(x.id, jupVerdictOf(x));
        ok = true;
      } catch {}
    }
    if (!ok) for (const a of part) out.failed.add(a);
  }
  return out;
}

// The rules only Jupiter's record decides
function jupWhy(jv) {
  if (!jv) return null;
  const v = jv.verified;
  if (jv.sus) return SUS_WHY;
  if (!v && Number.isFinite(jv.top) && jv.top > 60) return `the top holders own ${Math.round(jv.top)}% of the supply`;
  // same limits as coinQuality.js: under 1.5% in its first week, 0.1% later
  if (!v && jv.liq != null && jv.liq < 300) return "its pools hold almost no money: it can't really be sold";
  if (!v && jv.backed != null && jv.backed < (jv.born && Date.now() - jv.born > 7 * 86400000 ? 0.001 : 0.015)) return "its market cap is only on paper: there is almost no real money in its pools";
  return null;
}

/** Jupiter's records of coins that passed before Jupiter knew them (a launch seconds old): a coin they fail is
 *  failed now, not at its next check. Returns { mint: why } of the coins failed. */
export function noteJupAudit(records) {
  load();
  const now = Date.now();
  const failed = {};
  for (const t of records || []) {
    const a = t?.id;
    const v = a && S.map.get(a);
    if (!v?.ok) continue;
    const jv = jupVerdictOf(t);
    const why = jupWhy(isSiteLaunch(a) ? { ...jv, sus: false } : jv);
    if (!why) continue;
    S.map.set(a, { ...v, ok: false, why, at: now, sell: undefined });
    failed[a] = why;
  }
  if (Object.keys(failed).length) save();
  return failed;
}

/** Coins launched with CreateCrypto's own launch settings (the curve route marks each one it reads on that config):
 *  their rules are fixed on-chain (no mint or freeze authority, a fixed supply, a normal SPL token, a curve that buys
 *  coins back), so they are judged from the chain at once: never left waiting for Jupiter's record, and Jupiter's early
 *  "suspicious" flag (which it raises on many coins in their first minutes) doesn't hide them. Every other rule applies. */
const SITE = (globalThis.__prSiteMints ||= new Map());
export function noteSiteLaunch(mints) {
  for (const m of mints || []) {
    if (!isMint(m)) continue;
    if (!SITE.has(m)) {
      const v = S.map.get(m);
      if (v && !v.ok && (v.wait || v.why === SUS_WHY)) S.map.delete(m);
    }
    SITE.set(m, Date.now());
  }
  while (SITE.size > 20000) SITE.delete(SITE.keys().next().value);
}
const isSiteLaunch = (a) => SITE.has(a);

function decide(addr, mv, jv) {
  if (mv?.notToken) return { ok: false, why: "not a Solana token" };
  if (mv?.gone) return { ok: false, why: "the token no longer exists on Solana" };
  const v = jv?.verified;
  if (jv?.sus && !isSiteLaunch(addr)) return { ok: false, why: SUS_WHY };
  for (const t of mv?.t22 || []) if (t.hard || !v) return { ok: false, why: t.why };
  if (!v && mv?.freezeAuth) return { ok: false, why: "its creator can freeze holders' coins so they can't sell (freeze authority on)" };
  if (!v && mv?.mintAuth) return { ok: false, why: "its creator can still print unlimited new coins (mint authority on)" };
  const why = jupWhy(jv && isSiteLaunch(addr) ? { ...jv, sus: false } : jv);
  return why ? { ok: false, why } : { ok: true };
}

// --- sell route: can Jupiter sell about $2 of the coin for SOL? (background, ~1 check a second) ---
async function sellCheck(addr) {
  const v = S.map.get(addr);
  if (!v || !v.ok) return;
  const price = Number(v.price) || 0;
  const dec = Number(v.decimals);
  if (!(price > 0) || !Number.isFinite(dec)) return;
  // "yes" | "no" (Jupiter answered: no route / not tradable) | null (busy or any other error: ask again later)
  const quote = async (usdAmt) => {
    const raw = BigInt(Math.max(1, Math.round((usdAmt / price) * 10 ** Math.min(dec, 12))));
    const r = await fetch(`${JUP}/swap/v1/quote?inputMint=${addr}&outputMint=${SOL_MINT}&amount=${raw}&slippageBps=500`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => null);
    if (Number(j?.outAmount) > 0) return "yes";
    return ["NO_ROUTES_FOUND", "COULD_NOT_FIND_ANY_ROUTE", "TOKEN_NOT_TRADABLE"].includes(j?.errorCode) ? "no" : null;
  };
  try {
    const at2 = await quote(2);
    if (at2 === null) return;
    const cur = S.map.get(addr) || v;
    if (at2 === "yes") {
      S.map.set(addr, { ...cur, sell: "yes", sellAt: Date.now() });
    } else {
      // can't sell $2: is there any market at all, or just almost no money in it?
      await new Promise((r) => setTimeout(r, 1100));
      const small = await quote(0.2).catch(() => null);
      const why = small === "yes" ? "its pools hold so little money that even $2 of it can't be sold" : "no market can buy it back right now, so it can't be sold";
      S.map.set(addr, { ...cur, ok: false, why, sell: "no", sellAt: Date.now(), at: Date.now() });
    }
    save();
  } catch {}
}
// --- the sell guard (api/sellGuard.js) ---
// Urgent sell tests skip the queue, within their own budget (Jupiter's free API is shared with the price robot)
const URGENT_PER_MIN = 24;
S.urgent ||= [];
/** Test this coin's sell route now, ahead of the queue. false = over the urgent budget (tried again later) */
export async function retestSell(mint) {
  load();
  const now = Date.now();
  S.urgent = S.urgent.filter((t) => now - t < 60000);
  if (S.urgent.length >= URGENT_PER_MIN) return false;
  const v = S.map.get(mint);
  if (!v?.ok || v.sellBy === "curve") return true;
  S.urgent.push(now);
  S.sellQ.delete(mint);
  await sellCheck(mint);
  return true;
}
/** A bonding curve read on-chain that can't pay a $2 sell: failed at once (read again after 2 min, as in checkCoins) */
export function failCurve(mint) {
  load();
  const v = S.map.get(mint);
  if (!v || (!v.ok && v.curveNo)) return;
  const now = Date.now();
  S.map.set(mint, { ...v, ok: false, why: "its bonding curve holds almost no SOL to pay sellers, so it can be bought but not sold", sell: "no", sellAt: now, at: now, curveNo: true, sellBy: undefined });
  save();
}
/** What the guard needs to know of a coin: passing, how it sells, when its sell route was last tested */
export function sellStateOf(mint) {
  load();
  const v = S.map.get(mint);
  return v ? { ok: !!v.ok, sell: v.sell || null, sellAt: v.sellAt || 0, by: v.sellBy || null } : null;
}
/** The coins of this list that are failed now: sent to browsers with every price answer, so they hide them within a second */
export function failedOf(mints) {
  load();
  const out = {};
  for (const m of mints || []) {
    const v = S.map.get(m);
    if (v && !v.ok && v.why) out[m] = v.why;
  }
  return out;
}
/** The trade robot found no way to sell this coin: its "can be sold" is taken back and tested again right now */
export async function doubtSell(mint) {
  load();
  const v = S.map.get(mint);
  if (!v?.ok) return;
  S.map.set(mint, { ...v, sell: "pending", sellAt: 0 });
  await sellCheck(mint);
}
function queueSell(addrs) {
  for (const a of addrs) if (!S.sellQ.has(a)) S.sellQ.set(a, Date.now());
  if (S.sellBusy) return;
  S.sellBusy = true;
  S.sellDone = Date.now();
  (async () => {
    while (S.sellQ.size) {
      // newest requests first: coins people are looking at now
      const a = [...S.sellQ.entries()].sort((x, y) => y[1] - x[1])[0][0];
      S.sellQ.delete(a);
      await sellCheck(a);
      S.sellDone = Date.now(); // the site doctor: a long queue is work, one that doesn't move is trouble
      await new Promise((r) => setTimeout(r, 1100));
    }
    S.sellBusy = false;
  })();
}

// items: [{ mint, price }] -> { mint: { ok, why?, sell } }
// opts (the new-coin robot): infos = Map mint -> mint account it read itself; jup = Map mint -> jupVerdictOf();
// noJup = don't ask Jupiter (it doesn't know a coin launched seconds ago); publicRpc = public servers only;
// fresh = these coins were seen launched moments ago: one this server can't see yet is asked again, never failed
export async function checkCoins(items, opts = {}) {
  load();
  const now = Date.now();
  const want = new Map();
  for (const it of items || []) if (isMint(it?.mint) && !want.has(it.mint)) want.set(it.mint, Number(it.price) || 0);
  const need = [];
  for (const [a] of want) {
    const v = S.map.get(a);
    if (!v || now - (v.at || 0) > ttlOf(v, now)) need.push(a);
  }
  if (need.length) {
    const pre = opts.infos instanceof Map ? opts.infos : null;
    const toRead = pre ? need.filter((a) => !pre.has(a)) : need;
    const askJup = opts.noJup ? [] : need.filter((a) => !opts.jup?.has?.(a));
    const [read, jv] = await Promise.all([toRead.length ? readMints(toRead, opts).catch(() => null) : new Map(), askJup.length ? readJup(askJup) : new Map()]);
    const mv = new Map(read || []);
    if (pre) for (const [a, info] of pre) mv.set(a, mintVerdict(a, info));
    let n = 0;
    for (const a of need) {
      const m = mv.get(a);
      if (!m) continue; // not read (the chain couldn't be reached): unknown, asked again
      if (m.gone && opts.fresh) continue;
      const j = opts.jup?.get?.(a) || jv.get(a);
      const prev = S.map.get(a);
      // Jupiter didn't answer for this coin: keep a verdict that had Jupiter's record, else wait (hidden), asked again in a minute
      if (!j && jv.failed?.has(a) && !isSiteLaunch(a)) {
        if (prev?.jupSeen) S.map.set(a, { ...prev, at: now - ttlOf(prev, now) + NOJUP_TTL });
        else S.map.set(a, { ...(prev || {}), ok: false, wait: true, why: "being checked", at: now, decimals: m.decimals, sell: undefined, sellBy: undefined, curveNo: undefined });
        n++;
        continue;
      }
      const d = decide(a, m, j);
      S.map.set(a, {
        ...d,
        at: now,
        decimals: m.decimals,
        born: j?.born || opts.born?.get?.(a) || prev?.born || 0,
        price: j?.price || want.get(a) || prev?.price || 0,
        sell: d.ok ? (prev?.sell === "yes" && now - (prev.sellAt || 0) < SELL_OK_TTL ? "yes" : "pending") : undefined,
        sellAt: prev?.sellAt,
        sellBy: d.ok ? prev?.sellBy : undefined,
        // Jupiter's record was read (or not asked: a launch seconds old, judged from the chain)
        jupSeen: Boolean(j) || undefined,
        noJup: !j && !opts.noJup ? true : undefined,
        wait: undefined,
      });
      n++;
    }
    if (n) save();
  }
  // Bonding curves that can't pay sellers (read on-chain, shared with the coin lists' curve reads;
  // a curve's state up to a minute old is fine here): failed at once instead of waiting in the sell
  // queue, and read again after 2 min (a curve that gets real buyers is shown again)
  // (every passing coin: an earlier "sellable" answer can be out of date; and unsellable coins whose
  // second chance is due, so they don't show for a moment before the queue fails them again)
  const maybe = [...want.keys()].filter((a) => {
    const v = S.map.get(a);
    return v && (v.ok || (v.sell === "no" && now - (v.sellAt || 0) > (v.curveNo ? CURVE_NO_TTL : SELL_BAD_TTL)));
  });
  if (maybe.length) {
    const [st, sol] = await Promise.all([readCurves(maybe, { ttl: 60000 }).catch(() => null), getSolUsd().catch(() => 0)]);
    for (const a of maybe) {
      const v = S.map.get(a);
      const cs = st?.get(a);
      if (curveUnsellable(cs, Number(sol) || 0)) {
        S.map.set(a, { ...v, ok: false, why: "its bonding curve holds almost no SOL to pay sellers, so it can be bought but not sold", sell: "no", sellAt: now, at: now, curveNo: true, sellBy: undefined });
      } else if (cs && !cs.complete && cs.solQuote && (v.ok || v.sell === "no")) {
        // a live SOL curve that can pay a $2 sell buys coins back itself: sellable without Jupiter's quote
        if (v.sellBy !== "curve" || !v.ok) S.map.set(a, { ...v, ok: true, why: undefined, sell: "yes", sellAt: now, sellBy: "curve", curveNo: false });
      } else if (v.curveNo && cs) {
        S.map.set(a, { ...v, ok: true, why: undefined, sell: "pending", curveNo: false });
      } else if (v.sellBy === "curve" && cs?.complete) {
        // graduated: its new pool is tested by Jupiter like any pool
        S.map.set(a, { ...v, sell: "pending", sellBy: undefined });
      }
    }
  }
  const out = {};
  const toSell = [];
  for (const [a, price] of want) {
    const v = S.map.get(a);
    if (!v) continue; // the chain couldn't be read: unknown, the browser asks again
    if (v.ok && price > 0 && !(v.price > 0)) v.price = price;
    if (v.ok && v.sellBy !== "curve" && (v.sell !== "yes" || now - (v.sellAt || 0) > SELL_OK_TTL)) toSell.push(a);
    if (!v.ok && v.sell === "no" && !v.curveNo && now - (v.sellAt || 0) > SELL_BAD_TTL) {
      // an unsellable coin gets another chance once its time is up
      S.map.set(a, { ...v, ok: true, why: undefined, sell: "pending" });
      toSell.push(a);
    }
    const cur = S.map.get(a);
    if (cur.wait) { out[a] = { ok: false, wait: true, why: cur.why }; continue; }
    out[a] = cur.ok ? { ok: true, sell: cur.sell || "pending" } : cur.why === SUS_WHY ? { ok: false, why: cur.why, soon: true } : { ok: false, why: cur.why };
  }
  if (toSell.length) queueSell(toSell);
  return out;
}

// One coin, waiting for the sell check too (used before taking a King of the Hill payment)
export async function checkCoinNow(mint, price = 0) {
  const r = (await checkCoins([{ mint, price }]))[mint];
  if (!r || !r.ok || r.sell === "yes") return r || null;
  await sellCheck(mint);
  const v = S.map.get(mint);
  return v ? (v.ok ? { ok: true, sell: v.sell || "pending" } : { ok: false, why: v.why }) : r;
}
