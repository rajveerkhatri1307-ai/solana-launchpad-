// Market desk robot (started in instrumentation.js): keeps the market-wide figures of the Pro Hub ready, so its
// pages open at once. Every figure is the source's own, or added up from the source's own figures here:
//   world   CoinGecko's totals (CoinPaprika's when it is busy): value of all coins, 24h volume, Bitcoin's and
//           Ethereum's share; the 24h change
//           weighted by the coins this site follows (cexCoins.js), and this robot's own record of them over time
//   themes  kinds of coins (AI, privacy, memes, gaming…) and whole chains: CoinPaprika's tags, value and moves added up
//           from its coins' own figures (dollar coins and copies of other coins left out)
//   chains  DefiLlama: what decentralised exchanges traded on each chain in 24h, against the average day of the last 30
//   apps    DefiLlama: fees people really paid to each app or network in 24h / 7 days / 30 days
//   stables DefiLlama: stablecoins in circulation, by coin and by chain, against a day, a week and a month ago
//   odds    Polymarket: what people betting real money think about crypto prices and US interest rates
// A source that doesn't answer keeps its last answer (with its time); nothing is filled in. Route: /api/hub-data.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerRobot, beat, easeLevel } from "./robots";
import { cexAll, cexRow } from "./cexCoins";
import { json, num, r2, whole, sum } from "./hubJson";
import { MORE, feeValue } from "./hubMore";

const FILE = path.join(os.tmpdir(), "createcrypto-hub-v1.json");
const TICK_MS = 20000;
const S = (globalThis.__prHub ||= { on: false, busy: false, data: {}, tried: {}, err: {}, hist: [], asked: 0, savedAt: 0 });
S.askedK ||= {};

/* ---------- the whole market ---------- */
// copies of another coin (wrapped, staked, bridged): their value is the original's, counted once
const COPY = /wrapped|staked|bridged|restaked|\bpeg\b|liquid staking|beacon eth|mantle eth|kelp|ether\.fi eeth|renzo/i;
function ownTotals() {
  let now = 0;
  let before = 0;
  let btcNow = 0;
  let btcBefore = 0;
  let up = 0;
  let known = 0;
  for (const c of cexAll()) {
    if (COPY.test(c.baseToken.name)) continue;
    const m = num(c.marketCap);
    const h = num(c.priceChange?.h24);
    if (!(m > 0) || h == null || h <= -100) continue;
    const old = m / (1 + h / 100);
    now += m;
    before += old;
    if (c.cgId === "bitcoin") {
      btcNow = m;
      btcBefore = old;
    }
    if (known < 200) {
      known++;
      if (h > 0) up++;
    }
  }
  if (!(before > 0) || known < 100) return null;
  return { pct: (now / before - 1) * 100, btcShift: btcNow > 0 ? (btcNow / now - btcBefore / before) * 100 : null, up: Math.round((up / known) * 100) };
}
async function world() {
  let t = null;
  try {
    const d = (await json("https://api.coingecko.com/api/v3/global", { "x-pr-prio": "normal" }))?.data;
    if (d?.total_market_cap?.usd > 0) t = { from: "CoinGecko", mcap: d.total_market_cap.usd, vol: d.total_volume?.usd, volPct: num(d.volume_change_percentage_24h_usd), btc: num(d.market_cap_percentage?.btc), eth: num(d.market_cap_percentage?.eth) };
  } catch {}
  if (!t) {
    // CoinPaprika's totals when CoinGecko is busy
    const d = await json("https://api.coinpaprika.com/v1/global");
    const eth = num(cexRow("ethereum")?.marketCap);
    if (d?.market_cap_usd > 0) t = { from: "CoinPaprika", mcap: d.market_cap_usd, vol: d.volume_24h_usd, volPct: num(d.volume_24h_change_24h), btc: num(d.bitcoin_dominance_percentage), eth: eth ? (eth / d.market_cap_usd) * 100 : null };
  }
  if (!t) throw new Error("no totals");
  const own = ownTotals();
  const out = {
    from: t.from,
    mcap: whole(t.mcap),
    vol: whole(t.vol),
    volPct: r2(t.volPct),
    btc: r2(t.btc),
    eth: r2(t.eth),
    pct: own ? r2(own.pct) : null, // weighted by value, coins this site follows
    btcShift: own ? r2(own.btcShift) : null, // change of Bitcoin's share in 24h, in points
    up: own ? own.up : null, // % of the 200 biggest coins that are up over 24h
  };
  // this robot's own record, one point every 15 minutes, 30 days
  const last = S.hist[S.hist.length - 1];
  if (!last || Date.now() - last[0] > 14 * 60000) S.hist.push([Date.now(), out.mcap, out.btc, out.up]);
  while (S.hist.length > 2900) S.hist.shift();
  return out;
}

/* ---------- themes ---------- */
// CoinPaprika's tags worth a row: tag -> the name shown
const THEMES = {
  "meme-coin": "Memes", "dog-meme-coin": "Dog memes", "cat-meme-coin": "Cat memes", "frog-meme-coin": "Frog memes", "president-meme-coin": "President memes", "pumpfun-ecosystem": "pump.fun coins",
  "artificial-intelligence": "AI", "ai-agents": "AI agents", "x402-ecosystem": "AI payments (x402)", privacy: "Privacy", "zero-knowledge-zk": "Zero knowledge", "play-to-earn-p2e": "Gaming", metaverse: "Metaverse",
  "nft-tokens": "NFTs", "decentralized-exchange-dex": "Decentralised exchanges", perpetuals: "Futures apps", lending: "Lending", "centralized-exchange-cex": "Exchange coins", "real-world-assets-rwa": "Real-world assets",
  "gold-backed": "Digital gold", "xstocks-ecosystem": "Tokenised shares", oracles: "Oracles", depin: "DePIN (real networks)", "computing-cloud-infrastructure": "Cloud computing", "big-data-data-storage": "Data and storage",
  "cross-chain": "Cross-chain", "prediction-market": "Prediction markets", "casino-gambling": "Betting", sports: "Sports", "supply-logistics": "Supply chains", "identity-verification": "Digital identity",
  "energy-utilities": "Energy", "internet-of-things": "Internet of things", "social-network": "Social", "layer-1-l1": "Layer 1 chains", "layer-2-l2": "Layer 2 chains", "layer-0-l0": "Layer 0 networks",
};
const CHAINS = {
  erc20: "Ethereum", "sol-token": "Solana", "base-token": "Base", "bnb-token": "BNB Chain", "arbitrum-ecosystem": "Arbitrum", "op-token": "Optimism", "sui-ecosystem": "Sui", "ton-token": "TON", "tron-token": "TRON",
  "avax-token": "Avalanche", "matic-token": "Polygon", "ada-token": "Cardano", "aptos-ecosystem": "Aptos", "hyperliquid-token": "Hyperliquid", "near-protocol-token": "NEAR", "algo-token": "Algorand", "sei-token": "Sei",
  "berachain-ecosystem": "Berachain", "sonic-token": "Sonic", "mantle-ecosystem": "Mantle", "cronos-token": "Cronos", "pulsechain-token-prc-20": "PulseChain", "xrp-token": "XRP Ledger", "stellar-token": "Stellar",
  brc20bitcointoken: "Bitcoin (BRC-20)", "monad-ecosystem": "Monad", "ftm-token": "Fantom", "zksync-token": "zkSync",
};
// dollar coins and copies of other coins would count money twice (gold and shares are copies by nature)
const NOT_OWN = ["stablecoin", "wrapped-token", "liquid-staking-tokens-lst", "liquid-staking-derivatives-lsd", "liquid-restaking-tokens", "liquid-credit-tokens-lct"];
const COPIES_OK = new Set(["gold-backed", "xstocks-ecosystem"]);
const PAPRIKA = "https://api.coinpaprika.com/v1/";
async function themes() {
  // which coin carries which tag changes slowly: once a day
  if (!S.tags || Date.now() - S.tags.at > 24 * 3600000) {
    const list = await json(`${PAPRIKA}tags?additional_fields=coins`, {}, 40000);
    if (!Array.isArray(list) || list.length < 100) throw new Error("no tags");
    S.tags = { at: Date.now(), of: Object.fromEntries(list.filter((t) => THEMES[t.id] || CHAINS[t.id] || NOT_OWN.includes(t.id)).map((t) => [t.id, t.coins || []])) };
  }
  const list = await json(`${PAPRIKA}tickers`, {}, 40000);
  if (!Array.isArray(list) || list.length < 500) throw new Error("no prices");
  const coins = new Map();
  for (const c of list) {
    const u = c.quotes?.USD || {};
    const p = [num(u.percent_change_24h), num(u.percent_change_7d), num(u.percent_change_30d)];
    // a coin hardly anybody trades has a value nobody tested
    if (!(u.market_cap >= 1e6) || !(u.volume_24h >= 5e4) || p[0] == null || Math.abs(p[0]) > 300) continue;
    const days = (Date.now() - Date.parse(c.first_data_at || "")) / 86400000;
    coins.set(c.id, { id: c.id, sym: c.symbol, price: num(u.price), m: u.market_cap, v: u.volume_24h, p: [p[0], days > 7 ? p[1] : null, days > 30 ? p[2] : null] });
  }
  const copies = new Set(NOT_OWN.flatMap((t) => S.tags.of[t] || []));
  const homes = new Map(); // coin -> how many chains it lives on
  for (const t of Object.keys(CHAINS)) for (const id of S.tags.of[t] || []) homes.set(id, (homes.get(id) || 0) + 1);
  // CoinPaprika's coin -> the coin page here: same ticker and a price within 5%
  const ours = new Map();
  for (const c of cexAll()) {
    const k = String(c.baseToken.symbol).toUpperCase();
    if (!ours.has(k)) ours.set(k, []);
    ours.get(k).push(c);
  }
  const idOf = (c) => ours.get(String(c.sym).toUpperCase())?.find((x) => c.price > 0 && Math.abs(Number(x.priceUsd) / c.price - 1) < 0.05)?.cgId;
  // how the value of a group moved: each coin's value now against the value its own move says it had
  const move = (l, i) => {
    let now = 0;
    let old = 0;
    for (const c of l) {
      if (c.p[i] == null || c.p[i] <= -99.9) continue;
      now += c.m;
      old += c.m / (1 + c.p[i] / 100);
    }
    return old > 0 && now > 0 ? r2((now / old - 1) * 100) : null;
  };
  const rows = [];
  for (const [table, chain] of [[THEMES, false], [CHAINS, true]]) {
    for (const [id, name] of Object.entries(table)) {
      const l = (S.tags.of[id] || []).map((x) => coins.get(x)).filter((c) => c && (COPIES_OK.has(id) || !copies.has(c.id)) && (!chain || homes.get(c.id) === 1));
      const mcap = l.reduce((s, c) => s + c.m, 0);
      if (l.length < 3 || mcap < 3e7) continue;
      const pct = move(l, 0);
      const pull = (c) => (c.m - c.m / (1 + c.p[0] / 100)) * (pct < 0 ? -1 : 1);
      rows.push({
        id, name, chain,
        mcap: whole(mcap),
        vol: whole(l.reduce((s, c) => s + c.v, 0)),
        pct, d7: move(l, 1), d30: move(l, 2),
        up: Math.round((l.filter((c) => c.p[0] > 0).length / l.length) * 100),
        top: [...l].sort((x, y) => y.m - x.m).map(idOf).filter(Boolean).slice(0, 3),
        lead: [...l].sort((x, y) => pull(y) - pull(x)).filter((c) => pull(c) > 0).slice(0, 2).map((c) => c.sym), // the coins that moved it most
      });
    }
  }
  if (rows.length < 15) throw new Error("too few groups");
  return { rows };
}
// the theme's biggest coins with this site's own live figures, added when the answer is sent
const face = (id) => {
  const r = cexRow(id);
  return r ? { id, sym: r.baseToken.symbol, img: r.info.imageUrl, h24: r.priceChange.h24 } : null;
};

/* ---------- DefiLlama: money by chain, apps' fees, stablecoins ---------- */
const CHAIN_NAMES = { bsc: "BNB Chain", avax: "Avalanche", hyperliquid: "Hyperliquid", robinhood: "Robinhood Chain", op_mainnet: "Optimism", optimism: "Optimism", zksync_era: "zkSync", era: "zkSync", near: "NEAR", xdai: "Gnosis", polygon: "Polygon", ton: "TON", sui: "Sui", thorchain: "THORChain", arbitrum: "Arbitrum", ink: "Ink", wc: "World Chain", unichain: "Unichain", monad: "Monad" };
const title = (s) => s.replace(/[_-]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
const chainNameOf = (slug) => CHAIN_NAMES[slug] || title(slug);
const LLAMA = "excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true";
async function chains() {
  const j = await json(`https://api.llama.fi/overview/dexs?${LLAMA}`, {}, 40000);
  if (!Array.isArray(j?.protocols) || j.protocols.length < 100) throw new Error("an empty list");
  const now = {};
  const month = {};
  for (const p of j.protocols) {
    // exchanges and launchpads only: apps that pass orders on to them (aggregators, trading bots) would count twice
    if (p.category !== "Dexs" && p.category !== "Launchpad") continue;
    for (const [ch, v] of Object.entries(p.breakdown24h || {})) now[ch] = (now[ch] || 0) + sum(v);
    for (const [ch, v] of Object.entries(p.breakdown30d || {})) month[ch] = (month[ch] || 0) + sum(v);
  }
  delete now.off_chain;
  const rows = Object.entries(now)
    .filter(([, v]) => v >= 1e6)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([ch, v]) => ({ id: ch, name: chainNameOf(ch), vol: whole(v), avg: month[ch] > 0 ? whole(month[ch] / 30) : null }));
  const dexs = j.protocols
    .filter((p) => (p.category === "Dexs" || p.category === "Launchpad") && num(p.total24h) >= 3e6)
    .sort((a, b) => b.total24h - a.total24h)
    .slice(0, 20)
    .map((p) => ({ name: p.displayName || p.name, vol: whole(p.total24h), d7: whole(num(p.total7d)), avg: num(p.total30d) > 0 ? whole(p.total30d / 30) : null, chains: (p.chains || []).slice(0, 4) }));
  return { total: whole(sum(now)), rows, dexs };
}
const PARENTS = { circle: "Circle (USDC)", polymarket: "Polymarket", hyperliquid: "Hyperliquid", pump: "pump.fun", lido: "Lido", uniswap: "Uniswap", aave: "Aave", maker: "Sky (Maker)", ethena: "Ethena", paxos: "Paxos", morpho: "Morpho", "ether-fi": "ether.fi", raydium: "Raydium", jupiter: "Jupiter", pancakeswap: "PancakeSwap", aerodrome: "Aerodrome", meteora: "Meteora", jito: "Jito", curve: "Curve", gmx: "GMX", lighter: "Lighter", axiom: "Axiom" };
async function apps() {
  const j = await json(`https://api.llama.fi/overview/fees?${LLAMA}&dataType=dailyFees`, {}, 45000);
  if (!Array.isArray(j?.protocols) || j.protocols.length < 100) throw new Error("an empty list");
  const by = new Map();
  for (const p of j.protocols) {
    if (/physical tcg/i.test(p.category || "") || !(num(p.total30d) > 0)) continue;
    const key = p.parentProtocol || p.name;
    const g = by.get(key) || { key, name: "", d1: 0, d7: 0, d30: 0, was7: 0, best: 0, kind: "" };
    g.d1 += num(p.total24h) || 0;
    g.d7 += num(p.total7d) || 0;
    g.d30 += num(p.total30d) || 0;
    g.was7 += num(p.total14dto7d) || 0;
    if (p.total30d > g.best) {
      g.best = p.total30d;
      g.kind = p.category || "";
      g.name = p.parentProtocol ? PARENTS[key.replace("parent#", "")] || title(key.replace("parent#", "")) : p.displayName || p.name;
    }
    by.set(key, g);
  }
  const rows = [...by.values()]
    .filter((g) => g.d7 > 0)
    .sort((a, b) => b.d7 - a.d7)
    .slice(0, 40)
    .map((g) => ({ name: g.name, key: g.key, kind: g.kind, d1: whole(g.d1), d7: whole(g.d7), d30: whole(g.d30), chg: g.was7 > 1000 ? r2((g.d7 / g.was7 - 1) * 100) : null }));
  return { rows };
}
async function stables() {
  const j = await json("https://stablecoins.llama.fi/stablecoins?includePrices=false", {}, 30000);
  if (!Array.isArray(j?.peggedAssets) || j.peggedAssets.length < 20) throw new Error("an empty list");
  const usd = j.peggedAssets.filter((a) => a.pegType === "peggedUSD");
  const tot = { now: 0, d1: 0, d7: 0, d30: 0 };
  const by = {};
  const coins = [];
  for (const a of usd) {
    const now = sum(a.circulating);
    const was = [sum(a.circulatingPrevDay), sum(a.circulatingPrevWeek), sum(a.circulatingPrevMonth)];
    tot.now += now;
    tot.d1 += was[0];
    tot.d7 += was[1];
    tot.d30 += was[2];
    if (now >= 200e6) coins.push({ sym: a.symbol, name: a.name, now: whole(now), d7: was[1] > 0 ? whole(now - was[1]) : null, d30: was[2] > 0 ? whole(now - was[2]) : null });
    for (const [ch, v] of Object.entries(a.chainCirculating || {})) {
      const c = (by[ch] ||= { now: 0, d7: 0, d30: 0 });
      c.now += sum(v.current);
      c.d7 += sum(v.circulatingPrevWeek);
      c.d30 += sum(v.circulatingPrevMonth);
    }
  }
  return {
    total: whole(tot.now),
    d1: whole(tot.now - tot.d1),
    d7: whole(tot.now - tot.d7),
    d30: whole(tot.now - tot.d30),
    coins: coins.sort((a, b) => b.now - a.now).slice(0, 14),
    chains: Object.entries(by)
      .filter(([, c]) => c.now >= 100e6)
      .sort((a, b) => b[1].now - a[1].now)
      .slice(0, 24)
      .map(([name, c]) => ({ name: name === "BSC" ? "BNB Chain" : name, now: whole(c.now), d7: whole(c.now - c.d7), d30: whole(c.now - c.d30) })),
  };
}

/* ---------- what people betting real money think ---------- */
const COINS = [["bitcoin", "BTC", /bitcoin|\bbtc\b/i], ["ethereum", "ETH", /ethereum|\beth\b/i], ["solana", "SOL", /solana/i], ["ripple", "XRP", /\bxrp\b/i], ["dogecoin", "DOGE", /dogecoin/i], ["binancecoin", "BNB", /\bbnb\b/i], ["hyperliquid", "HYPE", /hyperliquid/i]];
const yesOf = (m) => {
  try {
    const p = JSON.parse(m.outcomePrices || "null");
    const o = JSON.parse(m.outcomes || '["Yes","No"]');
    const i = Math.max(0, o.findIndex((x) => /^yes$/i.test(x)));
    const v = Number(p?.[i]);
    return v >= 0 && v <= 1 ? v : null;
  } catch {
    return null;
  }
};
export function oddsEvent(e) {
  const now = Date.now();
  const end = Date.parse(e?.endDate || "");
  if (!e?.title || !(end > now)) return null;
  const t = String(e.title);
  const coin = COINS.find(([, , re]) => re.test(t));
  const open = (e.markets || []).filter((m) => m.active !== false && !m.closed);
  const lv = (m) => /^\s*([↑↓]?)\s*\$?([\d,.]+)\s*([kmb]?)\s*$/i.exec(m.groupItemTitle || "");
  const level = (m) => {
    const x = lv(m);
    return x ? { dir: x[1] === "↓" ? "down" : "up", k: Number(x[2].replace(/,/g, "")) * ({ k: 1e3, m: 1e6, b: 1e9 }[x[3].toLowerCase()] || 1) } : null;
  };
  const base = { id: String(e.id), title: t, end, vol24: whole(num(e.volume24hr)) || 0, vol: whole(num(e.volume)) || 0, coin: coin ? coin[0] : null, sym: coin ? coin[1] : null };
  // "Bitcoin above ___ on December 30?": one Yes/No market per price level
  if (coin && /\babove\b/i.test(t)) {
    const rows = open.map((m) => ({ ...level(m), yes: yesOf(m) })).filter((r) => r.k > 0 && r.yes != null).sort((a, b) => a.k - b.k);
    return rows.length >= 3 ? { ...base, kind: "above", rows } : null;
  }
  // "What price will Bitcoin hit in January?": levels above and below, some already reached
  if (coin && /what price will/i.test(t)) {
    const rows = open.map((m) => ({ ...level(m), yes: yesOf(m) })).filter((r) => r.k > 0 && r.yes != null && r.yes >= 0.005 && r.yes < 0.995);
    const best = new Map(); // a level can be listed twice (added again later): the busier one counts
    for (const r of rows) best.set(`${r.dir}${r.k}`, r);
    const all = [...best.values()].sort((a, b) => b.k - a.k);
    return all.length >= 2 ? { ...base, kind: "hit", rows: all } : null;
  }
  const rows = open.map((m) => ({ name: String(m.groupItemTitle || (open.length > 1 ? m.question : "Yes")).slice(0, 70), yes: yesOf(m) })).filter((r) => r.yes != null);
  if (!rows.length || rows.every((r) => r.yes < 0.01 || r.yes > 0.99)) return null;
  return { ...base, kind: rows.length > 1 ? "pick" : "yesno", rows: rows.sort((a, b) => b.yes - a.yes).slice(0, 7) };
}
async function odds() {
  const q = (tag, n) => json(`https://gamma-api.polymarket.com/events?tag_slug=${tag}&closed=false&active=true&order=volume24hr&ascending=false&limit=${n}`, {}, 25000);
  const [crypto, fed] = await Promise.all([q("crypto", 45), q("fed", 4).catch(() => [])]);
  if (!Array.isArray(crypto) || !crypto.length) throw new Error("no markets");
  const seen = new Set();
  const pack = (l, tag, min) =>
    (Array.isArray(l) ? l : [])
      .filter((e) => num(e.volume24hr) >= min && !seen.has(e.id) && !/up or down/i.test(e.title))
      .map((e) => {
        const x = oddsEvent(e);
        if (x) seen.add(e.id);
        return x && { ...x, tag };
      })
      .filter(Boolean);
  return { rows: [...pack(crypto, "crypto", 3000), ...pack(fed, "rates", 3000)] };
}

/* ---------- the robot ---------- */
// kind -> [reader, every (ms), how long an old answer may still be shown (ms)]
const KINDS = {
  world: [world, 5 * 60000, 6 * 3600000],
  themes: [themes, 12 * 60000, 12 * 3600000],
  odds: [odds, 5 * 60000, 3 * 3600000],
  stables: [stables, 60 * 60000, 48 * 3600000],
  chains: [chains, 60 * 60000, 48 * 3600000],
  apps: [apps, 90 * 60000, 48 * 3600000],
  ...MORE, // Bitcoin's network, options, world markets, DeFi… (hubMore.js)
};
async function read(kind) {
  S.tried[kind] = Date.now();
  try {
    const v = await KINDS[kind][0](S.data);
    S.data[kind] = { at: Date.now(), ...v };
    delete S.err[kind];
    return true;
  } catch (e) {
    S.err[kind] = String(e?.message || e).slice(0, 120);
    return false;
  }
}
const reading = new Map();
const readOnce = (kind) => {
  if (!reading.has(kind)) reading.set(kind, read(kind).finally(() => reading.delete(kind)));
  return reading.get(kind);
};
async function tick() {
  if (S.busy) return;
  S.busy = true;
  try {
    const now = Date.now();
    const seen = now - S.asked < 15 * 60000; // someone has the Pro Hub open
    const ease = easeLevel();
    for (const [kind, [, every, , idle]] of Object.entries(KINDS)) {
      const looked = idle == null ? seen : now - (S.askedK[kind] || 0) < 15 * 60000;
      if (!looked && idle === 0) continue; // only read while someone looks at it
      const wait = S.err[kind] ? Math.min(every, 90000 * (looked ? 1 : 6)) : every * (looked ? 1 : idle ?? 3) * (1 + ease);
      if (now - (S.tried[kind] || 0) < wait) continue;
      // the big DefiLlama answers are read one per turn, never while the server is short of breath
      if (ease >= 2 && kind !== "world") continue;
      await readOnce(kind);
      break;
    }
    if (now - S.savedAt > 6 * 60000 && Object.keys(S.data).length) {
      S.savedAt = now;
      await fs.promises.writeFile(FILE, JSON.stringify({ data: S.data, hist: S.hist })).catch(() => {});
    }
    beat("hub");
  } catch (e) {
    beat("hub", e);
  } finally {
    S.busy = false;
  }
}
function start(again) {
  if (S.on && !again) return;
  S.on = true;
  if (S.timer) clearInterval(S.timer);
  if (!Object.keys(S.data).length) {
    try {
      const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
      for (const [k, v] of Object.entries(j?.data || {})) if (KINDS[k] && v?.at) S.data[k] = v;
      if (Array.isArray(j?.hist)) S.hist = j.hist.filter((p) => Date.now() - p[0] < 31 * 86400000);
      // what was read lately isn't read again after a deploy
      for (const [k, v] of Object.entries(S.data)) S.tried[k] = v.at;
    } catch {}
  }
  S.timer = setInterval(tick, TICK_MS);
  S.timer.unref?.();
  setTimeout(tick, 9000).unref?.();
}
export function startHubData() {
  registerRobot({ id: "hub", name: "Market desk robot", job: "Keeps Pro Hub's market-wide figures ready: totals, themes, money by chain, real earners, stablecoins, betting odds, Bitcoin's network, options, world markets", everyMs: TICK_MS, restart: () => start(true) });
  start(false);
}

/** The answers for the kinds asked for; one never read yet is read now (the visitor waits at most 6 s). */
export async function hubData(kinds) {
  S.asked = Date.now();
  if (!S.on) start(false);
  const want = kinds.filter((k) => KINDS[k]);
  for (const k of want) {
    S.askedK[k] = Date.now();
    // an old answer is shown at once while the new one is read
    if (S.data[k] && Date.now() - S.data[k].at > KINDS[k][1] && Date.now() - (S.tried[k] || 0) > Math.min(KINDS[k][1], 90000)) readOnce(k);
  }
  const missing = want.filter((k) => !S.data[k]);
  if (missing.length) await Promise.race([Promise.all(missing.map(readOnce)), new Promise((r) => setTimeout(r, 6000))]);
  const out = {};
  for (const k of want) {
    const d = S.data[k];
    if (!d || Date.now() - d.at > KINDS[k][2]) {
      out[k] = { error: S.err[k] ? "This source isn't answering right now." : "Still loading.", at: d?.at || null };
      continue;
    }
    out[k] = k === "themes" ? { ...d, rows: d.rows.map((r) => ({ ...r, top: r.top.map(face).filter(Boolean) })) } : k === "world" ? { ...d, hist: thin(S.hist, 200) } : k === "defi" ? { ...d, cg: undefined, value: feeValue(d.cg, S.data.apps?.rows) } : d;
  }
  return out;
}
const thin = (a, n) => (a.length <= n ? a : a.filter((_, i) => i % Math.ceil(a.length / n) === 0 || i === a.length - 1));
export const hubStatus = () => ({
  running: S.on,
  kinds: Object.fromEntries(Object.keys(KINDS).map((k) => [k, { minutesOld: S.data[k] ? Math.round((Date.now() - S.data[k].at) / 6000) / 10 : null, error: S.err[k] }])),
  points: S.hist.length,
});
