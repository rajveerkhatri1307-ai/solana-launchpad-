// Engine for tools 102-118. Every function reads real data (Solana itself, the exchanges, the site's own robots) and
// throws when it can't: a figure nobody has is null and the tool shows "—". The tools robot runs these same functions.
import { PublicKey } from "@solana/web3.js";
import { binanceJson } from "../binance";
import { chainName } from "../chains";
import { rugReport, coinInfo, toPubkey } from "./solanaTools";
import { sipBack } from "./calc";
import { siteJson } from "./siteJson";

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const n = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const same = (a, b) => (EVM.test(a) ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);
export { chainName };

export const search = async (q) => (await siteJson(`/api/search?q=${encodeURIComponent(String(q).trim())}`)).coins || [];
export const topTraders = (mint) => siteJson(`/api/tool-data?kind=traders&mint=${toPubkey(mint, "coin address").toBase58()}`, { ms: 45000 });
export const networkFees = () => siteJson("/api/tool-data?kind=gas", { ms: 25000 });

/* ---------- 103: can it be sold? ---------- */

const verdictKey = (chain, a) => (chain === "solana" ? a : `${chain}:${EVM.test(a) ? a.toLowerCase() : a}`);

/** The site's scam check of one coin, asked again while its test is still running. */
export async function safetyOf(chain, address, status = () => {}, tries = 6) {
  let v = null;
  for (let i = 0; i < tries; i++) {
    const j = await siteJson("/api/coin-safety", { method: "POST", body: { items: [chain === "solana" ? { mint: address } : { mint: address, chain }] }, ms: 25000 });
    v = j.verdicts?.[verdictKey(chain, address)] || null;
    if (v && !v.wait && !(v.ok && v.sell === "pending")) return v;
    if (i < tries - 1) {
      status("Testing a sale of this coin...");
      await sleep(4000);
    }
  }
  return v;
}

/** Every network the address trades on, each one tested. */
export async function honeypotTest(input, status = () => {}) {
  const q = String(input || "").trim();
  if (!q) throw new Error("Paste the coin's address, or type its name.");
  status("Finding the coin...");
  const hits = (await search(q)).filter((c) => !c.cgId && c.baseToken?.address);
  let mine;
  if (MINT.test(q) || EVM.test(q)) {
    mine = hits.filter((c) => same(c.baseToken.address, q));
    // a coin with no market yet can still be tested on Solana
    if (!mine.length && MINT.test(q)) mine = [{ chainId: "solana", baseToken: { address: q, name: "", symbol: "" }, info: {} }];
    if (!mine.length) throw new Error("No market found for this address on any network, so there is nothing to sell into.");
  } else {
    if (!hits.length) throw new Error("No coin found with that name. Paste its address instead.");
    mine = hits.slice(0, 1);
  }
  const seen = new Set();
  const list = mine.filter((c) => !seen.has(c.chainId || "solana") && seen.add(c.chainId || "solana")).slice(0, 4);
  const out = [];
  for (const c of list) {
    const chain = c.chainId || "solana";
    status(`Testing it on ${chainName(chain)}...`);
    const v = await safetyOf(chain, c.baseToken.address, status);
    out.push({
      chain,
      address: c.baseToken.address,
      name: c.baseToken.name,
      symbol: c.baseToken.symbol,
      logo: c.info?.imageUrl || "",
      price: n(c.priceUsd),
      mcap: n(c.marketCap),
      liq: c.onCurve ? null : n(c.liquidity?.usd),
      onCurve: Boolean(c.onCurve),
      buys: n(c.txns?.h24?.buys),
      sells: n(c.txns?.h24?.sells),
      // yes = it can be sold · no = it can't, or it is a trap · wait = the test is still running · none = no test for this network
      sell: !v ? "wait" : v.unchecked ? "none" : v.wait || (v.ok && v.sell === "pending") ? "wait" : v.ok ? "yes" : "no",
      why: v?.why || "",
      tax: v?.tax || null,
    });
  }
  return out;
}

/* ---------- 102: one coin, everything ---------- */

const pctOf = (a, b) => (a != null && b > 0 ? (a / b) * 100 : null);

/** Good, careful and bad points, each from a figure that was really read, and a plain verdict from them. */
export function judgeCoin({ rug, info, safe, traders, creator }) {
  const good = [];
  const warn = [];
  const bad = [];
  const mk = rug?.market;
  const m = rug?.meta;
  if (safe && !safe.ok && !safe.wait && !safe.unchecked) bad.push(`Our scam check fails it: ${safe.why || "unsafe"}.`);
  else if (safe?.sell === "yes") good.push("A test sale went through: it can be sold.");
  if (m) {
    if (m.mintAuthority) (info?.verified ? warn : bad).push("Its creator can still print more coins.");
    else good.push("Nobody can print more coins.");
    if (m.freezeAuthority) (info?.verified ? warn : bad).push("Its creator can freeze your coins.");
    else good.push("Nobody can freeze your coins.");
  }
  if (rug?.walletHolders?.length) {
    const p = rug.top10Pct;
    (p > 50 ? bad : p > 30 ? warn : good).push(`The 10 biggest wallets own ${p.toFixed(1)}% of it.`);
  }
  if (mk) {
    const liq = mk.liquidityUsd;
    const share = pctOf(liq, mk.marketCap);
    if (mk.onCurve) warn.push("It is still on its launch curve: small, young and easy to move.");
    else if (liq < 5000) bad.push(`Only $${Math.round(liq).toLocaleString("en-US")} in its pool: a small sale crashes it.`);
    else if (share != null && share < 3) warn.push(`Its pool holds only ${share.toFixed(1)}% of its market cap: big sales hit hard.`);
    else good.push(`$${Math.round(liq).toLocaleString("en-US")} of liquidity to sell into.`);
    const h = mk.createdAt ? (Date.now() - mk.createdAt) / 3600000 : null;
    if (h != null && h < 24) warn.push(`It is only ${h < 1 ? "minutes" : `${Math.round(h)} hours`} old.`);
    if (mk.buys24 != null && mk.sells24 != null && mk.buys24 > 50 && mk.sells24 < mk.buys24 * 0.1) bad.push("Almost nobody has sold: often a sign that selling is blocked.");
  } else if (rug && rug.market === null && rug.checks?.some((c) => c.ok === false && /pool/i.test(c.detail || ""))) bad.push("No pool was found, so it can't be sold.");
  const org = pctOf(info?.organic24, info?.volume24);
  if (org != null && info.volume24 > 20000) {
    if (org < 10) warn.push(`Only ${org.toFixed(0)}% of its volume looks like real people; the rest is mostly bots.`);
    else if (org > 40) good.push(`${org.toFixed(0)}% of its volume looks like real people.`);
  }
  if (creator?.pct != null) {
    if (creator.pct > 10) (creator.pct > 25 ? bad : warn).push(`Its creator still holds ${creator.pct.toFixed(1)}%.`);
    else if (creator.pct < 0.01) good.push("Its creator has sold or given away all their coins.");
  }
  if (traders?.trades > 50 && traders.sellUsd > traders.buyUsd * 1.5) warn.push("More money left than came in during its latest trades.");
  if (info?.verified) good.push("Jupiter has verified it as the coin it claims to be.");
  const level = bad.length ? "bad" : warn.length > 2 ? "careful" : warn.length ? "ok" : "good";
  const say = {
    bad: "Stay away unless you know exactly what you are doing.",
    careful: "Risky: only money you can lose.",
    ok: "No trap found, with something to keep an eye on.",
    good: "Nothing wrong found. Any coin can still fall.",
  }[level];
  return { level, say, good, warn, bad };
}

export async function coinXray(connection, mintStr, status = () => {}) {
  const mint = toPubkey(mintStr, "coin address").toBase58();
  status("Reading the coin, its holders and its pools...");
  const quiet = (p) => p.catch(() => null);
  const [rug, infos, safe, traders] = await Promise.all([rugReport(connection, mint), quiet(coinInfo([mint])), quiet(safetyOf("solana", mint, status, 4)), quiet(topTraders(mint))]);
  const info = infos?.[mint] || null;
  // The creator's own wallet: what it still holds
  let creator = null;
  if (info?.dev && MINT.test(info.dev)) {
    status("Checking the creator's wallet...");
    const held = await quiet(connection.getParsedTokenAccountsByOwner(new PublicKey(info.dev), { mint: new PublicKey(mint) }));
    const amount = held ? held.value.reduce((s, a) => s + Number(a.account.data.parsed?.info?.tokenAmount?.uiAmount || 0), 0) : null;
    creator = { wallet: info.dev, amount, pct: amount != null && rug.meta.supply > 0 ? (amount / rug.meta.supply) * 100 : null };
  }
  return { mint, name: rug.metadata?.name || info?.name || "", symbol: rug.metadata?.symbol || info?.symbol || "", rug, info, safe, traders, creator, verdict: judgeCoin({ rug, info, safe, traders, creator }) };
}

/* ---------- 104: the real coin and the copies ---------- */

const plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const PLATFORM = { ethereum: "Ethereum", base: "Base", "binance-smart-chain": "BNB Chain", "arbitrum-one": "Arbitrum", "polygon-pos": "Polygon", avalanche: "Avalanche", "optimistic-ethereum": "Optimism" };

export async function realOrFake(input) {
  const q = String(input || "").trim().replace(/^\$/, "");
  if (q.length < 2) throw new Error("Type the coin's name or ticker.");
  const rows = await search(q);
  const k = plain(q);
  const isIt = (c) => plain(c.baseToken?.symbol) === k || plain(c.baseToken?.name) === k;
  const big = rows.filter((c) => c.cgId && isIt(c)).sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0))[0] || rows.find((c) => c.cgId) || null;
  const official = [];
  let native = "";
  if (big) {
    const s = await siteJson(`/api/solana-mint?id=${encodeURIComponent(big.cgId)}&sym=${encodeURIComponent(big.baseToken.symbol)}&price=${big.priceUsd || 0}`, { ms: 30000 }).catch(() => null);
    native = s?.native || "";
    if (s?.mint && !s.wrapped) official.push({ chain: "Solana", address: s.mint });
    for (const [c, a] of Object.entries(s?.platforms || {})) official.push({ chain: PLATFORM[c] || c, address: a });
  }
  const others = rows.filter((c) => !c.cgId && isIt(c) && !official.some((o) => same(o.address, c.baseToken.address)));
  // "Verified" on Solana is Jupiter's own list, checked by people
  const mints = others.filter((c) => (c.chainId || "solana") === "solana").map((c) => c.baseToken.address);
  const info = mints.length ? await coinInfo(mints).catch(() => ({})) : {};
  const copies = others
    .map((c) => ({ chain: c.chainId || "solana", address: c.baseToken.address, name: c.baseToken.name, symbol: c.baseToken.symbol, logo: c.info?.imageUrl || "", mcap: n(c.marketCap), liq: c.onCurve ? null : n(c.liquidity?.usd), created: c.createdAt || c.pairCreatedAt || null, verified: Boolean(info[c.baseToken.address]?.verified) }))
    .sort((a, b) => Number(b.verified) - Number(a.verified) || (b.liq || 0) - (a.liq || 0));
  return {
    q,
    real: big ? { id: big.cgId, name: big.baseToken.name, symbol: big.baseToken.symbol, logo: big.info?.imageUrl || "", mcap: n(big.marketCap), price: n(big.priceUsd), on: big.cex?.on || [], native, official } : null,
    copies,
  };
}

/* ---------- 106, 107: exchanges ---------- */

export async function venuesOf(id) {
  const j = await siteJson(`/api/cex-market?id=${encodeURIComponent(id)}&venues=1`, { ms: 25000 });
  const v = (j.venues || []).filter((x) => x.price > 0).sort((a, b) => a.price - b.price);
  if (!v.length && !(j.venues || []).length) throw new Error("No exchange we follow gives a price for this coin right now.");
  const low = v[0]?.price || 0;
  return { venues: v.map((x) => ({ ...x, over: low > 0 ? (x.price / low - 1) * 100 : null })), rupee: (j.venues || []).filter((x) => x.inr > 0), gap: v.length > 1 ? (v.at(-1).price / low - 1) * 100 : null };
}

/** What Indian exchanges charge in rupees against the world price at the bank rate. */
export async function indiaPremium(rate) {
  if (!(rate > 0)) throw new Error("The dollar-rupee rate can't be read right now. Try again in a minute.");
  const j = await siteJson("/api/cex-coins?india=1", { ms: 25000 });
  const rows = (j.rows || [])
    .filter((r) => r.inr > 0 && r.usd > 0)
    .map((r) => ({ ...r, world: r.usd * rate, over: (r.inr / (r.usd * rate) - 1) * 100 }))
    // a "premium" beyond any real one is a stale price in a market nobody trades
    .filter((r) => Math.abs(r.over) < 40);
  if (!rows.length) throw new Error("The Indian exchanges didn't answer just now. Try again in a minute.");
  const usdt = Object.entries(j.usdtInr || {}).filter(([, v]) => v > 0).map(([ex, v]) => ({ ex, inr: v, over: (v / rate - 1) * 100 }));
  const vol = rows.filter((r) => r.vol > 0);
  const w = vol.reduce((s, r) => s + r.vol, 0);
  return { rate, rows, usdt, avg: w > 0 ? vol.reduce((s, r) => s + r.over * r.vol, 0) / w : null };
}

/* ---------- 108: SIP ---------- */

const DAYS = new Map(); // coin -> its real daily closes, for this visit
/** Real daily closes of an exchange coin, oldest first: Binance's whole history, else its busiest exchange's. */
export async function dailyCloses(row, status = () => {}) {
  const id = row.cgId;
  const hit = DAYS.get(id);
  if (hit && Date.now() - hit.at < 600000) return hit.v;
  const sym = String(row.baseToken?.symbol || "").toUpperCase();
  const px = Number(row.priceUsd) || 0;
  const out = [];
  let source = "";
  let end = 0;
  for (let i = 0; i < 8; i++) {
    status(`Reading its price history${i ? ` (${out.length.toLocaleString("en-US")} days)` : ""}...`);
    const k = await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(sym)}USDT&interval=1d&limit=1000${end ? `&endTime=${end}` : ""}`, 9000);
    if (!Array.isArray(k) || !k.length) break;
    // the same coin only: another coin can carry the same ticker there
    if (!i && px > 0 && Math.abs(Number(k.at(-1)[4]) / px - 1) > 0.1) break;
    out.unshift(...k.map((c) => ({ t: Number(c[0]), c: Number(c[4]) })));
    source = "Binance";
    if (k.length < 1000) break;
    end = Number(k[0][0]) - 1;
  }
  if (!out.length) {
    let last = 0;
    for (let i = 0; i < 8; i++) {
      const j = await siteJson(`/api/cex-market?id=${encodeURIComponent(id)}&tf=1d${last ? `&end=${last}` : ""}`, { ms: 25000 }).catch(() => null);
      const c = (j?.candles || []).map((x) => ({ t: x.time * 1000, c: x.close })).filter((x) => !out.length || x.t < out[0].t);
      if (!c.length) break;
      out.unshift(...c);
      source = j.name || "its exchange";
      last = Math.floor(out[0].t / 1000) - 1;
    }
  }
  if (out.length < 2) throw new Error("No daily price history found for this coin.");
  const v = { rows: out, source };
  DAYS.set(id, { at: Date.now(), v });
  return v;
}

/** (t) => rupees per dollar that day, from the official daily rates (weekends use the last working day). null = unreadable */
export async function rupeeRates() {
  const j = await siteJson("/api/tool-data?kind=inr", { ms: 25000 }).catch(() => null);
  const d = j?.days;
  if (!d?.length) return null;
  const keyOf = (t) => Number(new Date(t).toISOString().slice(0, 10).replace(/-/g, ""));
  return (t) => {
    const k = keyOf(t);
    let lo = 0;
    let hi = d.length - 1;
    if (d[0][0] > k) return null;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (d[m][0] <= k) lo = m;
      else hi = m - 1;
    }
    return d[lo][1];
  };
}

export async function sipTest(row, { amount, every, years, money }, status = () => {}) {
  if (!(amount > 0)) throw new Error("Enter an amount.");
  const { rows, source } = await dailyCloses(row, status);
  const from = years > 0 ? Date.now() - years * 365.25 * 86400000 : 0;
  let rate = () => 1;
  let rupees = money === "inr";
  if (rupees) {
    status("Reading the rupee's daily rates...");
    const r = await rupeeRates();
    if (r) rate = (t) => (r(t) > 0 ? 1 / r(t) : 0);
    else rupees = false;
  }
  const out = sipBack(rows, { amount, every, from, rate });
  if (!out) throw new Error("There is no price history for that period.");
  return { ...out, source, rupees, asked: money, start: Math.max(from, rows[0].t), full: rows[0].t, name: row.baseToken.name, symbol: row.baseToken.symbol };
}

/* ---------- 111: funding ---------- */

export async function fundingBoard() {
  const j = await siteJson("/api/derivatives", { ms: 25000 });
  if (!j.highestFunding?.length) throw new Error(j.error || "Binance's futures data isn't answering right now. Try again in a minute.");
  return j;
}

/* ---------- 112: listings ---------- */

export const newListings = () => siteJson("/api/cex-coins?new=1", { ms: 20000 });

/* ---------- 114: is the ticker taken? ---------- */

export async function tickerCheck(input) {
  const q = String(input || "").trim().replace(/^\$/, "");
  if (plain(q).length < 2) throw new Error("Type a ticker or a name (2 letters or more).");
  const k = plain(q);
  const rows = (await search(q)).map((c) => ({ id: c.cgId || "", chain: c.cgId ? "" : c.chainId || "solana", address: c.baseToken.address, name: c.baseToken.name, symbol: c.baseToken.symbol, logo: c.info?.imageUrl || "", mcap: n(c.marketCap), vol: n(c.volume?.h24), sameTicker: plain(c.baseToken.symbol) === k, sameName: plain(c.baseToken.name) === k }));
  const hits = rows.filter((r) => r.sameTicker || r.sameName).sort((a, b) => Boolean(b.id) - Boolean(a.id) || (b.mcap || 0) - (a.mcap || 0));
  const top = hits[0];
  const level = !hits.length ? "free" : hits.some((h) => h.id || (h.mcap || 0) > 1e6) ? "taken" : "used";
  return { q, hits, level, top };
}

/* ---------- 115: when Solana trades ---------- */

/** Average traded dollars of SOL per weekday and hour over the last 30 days, in the visitor's own time zone. */
export async function busyHours(offsetMin = -new Date().getTimezoneOffset()) {
  const k = await binanceJson("/api/v3/klines?symbol=SOLUSDT&interval=1h&limit=720", 9000);
  if (!Array.isArray(k) || k.length < 200) throw new Error("Binance isn't answering right now. Try again in a minute.");
  const sum = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const cnt = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const c of k.slice(0, -1)) {
    const d = new Date(Number(c[0]) + offsetMin * 60000);
    const w = (d.getUTCDay() + 6) % 7; // Monday first
    sum[w][d.getUTCHours()] += Number(c[7]) || 0;
    cnt[w][d.getUTCHours()]++;
  }
  const grid = sum.map((r, w) => r.map((v, h) => (cnt[w][h] ? v / cnt[w][h] : null)));
  const hour = Array.from({ length: 24 }, (_, h) => {
    const s = sum.reduce((a, r) => a + r[h], 0);
    const c = cnt.reduce((a, r) => a + r[h], 0);
    return c ? s / c : null;
  });
  const day = sum.map((r, w) => {
    const c = cnt[w].reduce((a, b) => a + b, 0);
    return c ? r.reduce((a, b) => a + b, 0) / c : null;
  });
  const avg = hour.reduce((a, b) => a + (b || 0), 0) / 24;
  // the best three hours in a row
  let best = 0;
  let bestV = 0;
  for (let h = 0; h < 24; h++) {
    const v = (hour[h] + hour[(h + 1) % 24] + hour[(h + 2) % 24]) / 3;
    if (v > bestV) [best, bestV] = [h, v];
  }
  return { grid, hour, day, best, times: avg > 0 ? bestV / avg : null, quiet: hour.indexOf(Math.min(...hour)), bestDay: day.indexOf(Math.max(...day)) };
}

/* ---------- 117: words by the site's AI ---------- */

const KINDS = {
  x: "3 different launch posts for X (Twitter), each under 270 characters, numbered 1 to 3",
  telegram: "a Telegram welcome message to pin, short lines, with a safety line that admins never message first",
  about: "a description of the coin for its page, 2 to 3 short sentences, under 400 characters",
  story: "a short origin story of the coin people will want to share, 90 to 130 words",
  thread: "an X thread of 5 short posts, numbered, that explains the coin from start to finish",
};
const LANGS = { en: "simple English", hinglish: "Hinglish (Hindi written in English letters, as young Indians text)", hi: "Hindi in Devanagari script" };
export const writerPrompt = ({ kind, lang, name, ticker, idea, facts }) =>
  `Write ${KINDS[kind] || KINDS.x} for a new meme coin on Solana. Language: ${LANGS[lang] || LANGS.en}.
Coin name: ${name || "(not given)"}. Ticker: $${String(ticker || "").replace(/^\$/, "").toUpperCase() || "TICKER"}.
What it is about: ${idea || "(not given: base it on the name)"}.
${facts ? `Facts confirmed on-chain that you may mention: ${facts}.` : ""}
Rules: never promise a price, profit, listing, partnership or roadmap, and never call it an investment. Don't invent facts, numbers or people. No links unless one is given above. Answer with the text only: no introduction, no notes, no suggestions after it.`;

/** Asks the Copilot's AI and hands the text over as it is written. */
export async function aiWrite(prompt, onText = () => {}) {
  let res;
  const body = JSON.stringify({ messages: [{ role: "user", text: prompt }], context: "The visitor is using the AI Launch Writer tool: answer with the requested text only." });
  if (typeof window === "undefined") {
    const a = await globalThis.__prAskSelf("/api/ai-chat", { method: "POST", body: JSON.parse(body), timeoutMs: 60000 });
    return readStream(a.text || "", onText);
  }
  res = await fetch("/api/ai-chat", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(90000) });
  if (!(res.headers.get("content-type") || "").includes("ndjson")) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.nokey ? "The AI isn't switched on yet." : j.reply || "The AI is busy right now. Try again in a minute.");
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let raw = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += dec.decode(value, { stream: true });
    readStream(raw, onText, true);
  }
  return readStream(raw, onText);
}
function readStream(raw, onText, partial = false) {
  let text = "";
  let err = "";
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (e.t === "d") text += e.v || "";
      else if (e.t === "nl") text += "\n";
      else if (e.t === "e") err = e.v || "The AI stopped early.";
      else if (e.nokey) err = "The AI isn't switched on yet.";
      else if (e.limited) err = e.reply;
    } catch {}
  }
  // the chat's own "ask next" line isn't part of the text
  text = text.replace(/(^|\n)[ \t]*>>[^\n]*$/, "").trim();
  onText(text);
  if (!partial && !text) throw new Error(err || "The AI gave no answer. Try again.");
  return text;
}

/* ---------- 118: India tax ---------- */

const FY = (t) => {
  const d = new Date(t);
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
};

/** Every sale made on this site, matched with the oldest coins bought here first (first in, first out).
 *  trades: savedTrades(wallet) · rate(t): rupees per dollar that day */
export function taxReport(trades, rate) {
  const lots = new Map(); // coin -> [{ left, cost per coin in ₹ }]
  const sales = [];
  let noPrice = 0;
  for (const t of [...trades].filter((x) => x.kind !== "limit" && x.spent > 0 && x.got > 0).sort((a, b) => a.t - b.t)) {
    const inr = t.solUsd > 0 ? t.solUsd * (rate(t.t) || 0) : 0; // one SOL in rupees at the time of the trade
    if (!(inr > 0)) {
      noPrice++;
      continue;
    }
    if (t.side === "buy") {
      const l = lots.get(t.mint) || [];
      l.push({ left: t.got, each: (t.spent * inr) / t.got, t: t.t });
      lots.set(t.mint, l);
      continue;
    }
    let need = t.spent;
    let cost = 0;
    let first = 0;
    for (const lot of lots.get(t.mint) || []) {
      if (!(need > 1e-12)) break;
      const take = Math.min(lot.left, need);
      if (!(take > 0)) continue;
      cost += take * lot.each;
      lot.left -= take;
      need -= take;
      first ||= lot.t;
    }
    const covered = 1 - need / t.spent; // the share of the coins sold that were bought here
    const got = t.got * inr;
    const part = got * covered;
    const gain = part - cost;
    sales.push({ t: t.t, fy: FY(t.t), mint: t.mint, symbol: t.symbol || "", coins: t.spent, sale: got, cost, gain, covered, bought: first || null, tax: Math.max(0, gain) * 0.312, tds: got * 0.01, sig: t.signature || "" });
  }
  const years = [...new Set(sales.map((s) => s.fy))].sort().reverse().map((fy) => {
    const l = sales.filter((s) => s.fy === fy);
    const sum = (k) => l.reduce((a, s) => a + s[k], 0);
    return { fy, n: l.length, sale: sum("sale"), cost: sum("cost"), gains: l.reduce((a, s) => a + Math.max(0, s.gain), 0), losses: l.reduce((a, s) => a + Math.min(0, s.gain), 0), tax: sum("tax"), tds: sum("tds") };
  });
  return { sales: sales.reverse(), years, noPrice };
}
export const taxCsv = (r) =>
  [
    "Date,Financial year,Coin,Coin address,Coins sold,Sale value INR,Cost INR (first in first out),Gain INR,Tax 30% + 4% cess INR,TDS 1% INR,Share with known cost,Transaction",
    ...r.sales.map((s) => [new Date(s.t).toISOString().slice(0, 16).replace("T", " "), s.fy, s.symbol, s.mint, s.coins, s.sale.toFixed(2), s.cost.toFixed(2), s.gain.toFixed(2), s.tax.toFixed(2), s.tds.toFixed(2), `${Math.round(s.covered * 100)}%`, s.sig].map((x) => (/[",\n=+@]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : x)).join(",")),
  ].join("\n");
