// Site doctor robot (started in instrumentation.js): checks the whole site the way a visitor uses it, all day.
//   - Every 5 minutes it asks this server for each important page and feed (coin tables, charts, small charts,
//     search, prices, safety checks, King of the Hill, launches, callouts, futures and options data, wallet
//     holdings, AI) and checks the ANSWER, not just that one came: enough coins, a price on each, candles that
//     are recent, Bitcoin's price matching Binance's.
//   - Every 10 minutes it asks the outside sources the site lives on (Binance, CoinGecko, DexScreener, Jupiter,
//     pump.fun, Solana, Lighter, Derive, LI.FI, GoPlus, Google News, the AI providers, Pinata).
//   - It watches the other robots and starts one that has stopped again (robots.js).
//   - A problem must show twice in a row before it counts, and every problem is logged with how long it lasted.
// AI and Pinata keys are only used to ask "is this key still good" (free calls that cost no tokens); no key is
// ever part of a result. Status: /api/site-health, card on /admin. With TELEGRAM_ADMIN_CHAT set (and the bot
// token), the owner gets a private message when something is down for 15 minutes and when it is back.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { askSelf } from "./speedGuard";
import { registerRobot, beat, robotList, reviveRobots, easeLevel } from "./robots";
import { withRpc } from "./solanaRpc";
import { chainSafetyStatus } from "./chainSafety";
import { TREASURY_ADDRESS } from "../treasury";

const FILE = path.join(os.tmpdir(), "createcrypto-doctor-v1.json");
const OWN_MS = 5 * 60000;
const OUT_MS = 10 * 60000;
const SOL = "So11111111111111111111111111111111111111112";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

const S = (globalThis.__prDoctor ||= {
  started: false,
  checks: new Map(), // id -> { id, group, name, ok, slow, ms, at, err, bad (times in a row), downSince, log: [[t, ok]] }
  incidents: [], // { id, name, from, to, err }
  repairs: [], // { t, text }
  busy: false,
  ownAt: 0,
  outAt: 0,
  told: new Map(), // id -> time the owner was told
  sample: null, // a coin from the live table, for the small-coin chart check
});

const coinsOf = (j) => (Array.isArray(j) ? j : j?.coins) || [];
const priced = (list) => list.filter((c) => Number(c?.priceUsd) > 0).length;
function coinList(min) {
  return (j) => {
    const c = coinsOf(j);
    if (c.length < min) return `only ${c.length} coins`;
    const p = priced(c);
    return p < c.length * 0.9 ? `${c.length - p} coins without a price` : null;
  };
}
const candles = (j) => j?.candles || j?.c || [];
const tOf = (c) => Number(Array.isArray(c) ? c[0] : c?.time || c?.t || 0) * ((Array.isArray(c) ? c[0] : c?.time || c?.t || 0) > 1e12 ? 0.001 : 1);
const cOf = (c) => Number(Array.isArray(c) ? c[4] : c?.close ?? c?.c);
function chart(min, maxAgeSec) {
  return (j) => {
    const c = candles(j);
    if (c.length < min) return `only ${c.length} candles`;
    const age = Date.now() / 1000 - tOf(c.at(-1));
    return age > maxAgeSec ? `the last candle is ${Math.round(age / 60)} minutes old` : null;
  };
}

// ---- the site's own pages and feeds: [id, name, request, check of the answer, "slow" from (ms)] ----
const OWN = [
  ["home", "Home page opens", { url: "/" }, (j, r) => (/CreateCrypto/.test(r.text) ? null : "the page looks wrong"), 1500],
  ["homemood", "Home: market today (Fear & Greed)", { url: "/api/hub-data?k=mood" }, (j) => (j?.mood?.days?.length ? null : "no Fear & Greed figure"), 3000],
  ["first", "Coin table: first screen", { url: "/api/first-screen" }, coinList(10), 800],
  ["exact", "Coin table: pump.fun coins", { url: "/api/pumpfun-exact" }, (j) => coinList(20)(j) || (keepSample(j), null), 3000],
  ["live", "Coin table: gainers and new coins", { url: "/api/pumpfun-live" }, coinList(20), 4000],
  ["launchbot", "Launch robot: coins launched here", { url: "/api/launch-bot" }, (j) => (!j?.running ? "not running" : (j.coins || []).some((c) => !c.ok && Date.now() - c.at < 30 * 60000 && (c.problems || []).some((p) => /^(details|logo|safety|price):/.test(p)) && (c.young ?? false)) ? "a new launch is failing a check" : null), 3000],
  ["newcoins", "Coin table: coins launched seconds ago", { url: "/api/new-coins?status=1" }, (j) => (j?.newestListedSecondsAgo != null && j.newestListedSecondsAgo <= 180 ? null : "no new coin listed in 3 minutes"), 1500],
  ["jup", "Coin table: every tradable Solana coin", { url: "/api/jup-coins" }, coinList(300), 4000],
  ["chains", "Coin table: other blockchains", { url: "/api/all-chains" }, (j) => (coinsOf(j).length ? coinList(1)(j) : "no coins yet"), 3000],
  ["big", "Big Market Cap list", { url: "/api/big-coins" }, async (j) => coinList(200)(j) || (await btcMatches(j)), 4000],
  ["cex", "Every exchange coin", { url: "/api/cex-coins?from=250&n=100" }, coinList(20), 1500],
  ["cexlive", "Live prices of exchange coins", { url: "/api/cex-live?ids=bitcoin,okb,hyperliquid&bn=1" }, (j) => (Number(j?.prices?.bitcoin?.p) > 0 ? null : "no Bitcoin price"), 4000],
  ["cexbook", "Order book of big coins", { url: "/api/cex-market?id=ethereum" }, (j) => (j?.book?.bids?.length && j?.book?.asks?.length ? null : "no order book"), 4000],
  ["venues", "Big coins: price on every exchange", { url: "/api/cex-market?id=bitcoin&venues=1" }, (j) => (j?.venues?.length >= 4 ? null : `only ${j?.venues?.length || 0} exchanges`), 4000],
  ["spark", "Small charts", () => ({ url: "/api/sparklines", method: "POST", body: { items: [{ addr: S.sample?.addr || BONK }] } }), (j) => (j?.sparks ? null : "no answer"), 6000],
  ["btc", "Chart: Bitcoin", { url: "/api/chart-candles?cg=bitcoin&tf=1d" }, chart(100, 2 * 86400), 3000],
  ["solchart", "Chart: Solana", { url: `/api/chart-candles?mint=${SOL}&symbol=SOL&tf=15m` }, chart(50, 3600), 4000],
  ["small", "Chart: a pump.fun coin", () => (S.sample ? { url: `/api/chart-candles?mint=${S.sample.addr}&pair=${S.sample.pair}&tf=15m` } : null), (j) => (candles(j).length >= 2 && cOf(candles(j).at(-1)) > 0 ? null : "no candles"), 7000],
  ["search", "Search", { url: "/api/search?q=bonk" }, (j) => (coinsOf(j).some((c) => c.baseToken?.address === BONK) ? null : "BONK not found"), 6000],
  ["quote", "Live price (price robot)", { url: `/api/quote?mint=${BONK}` }, (j) => (Number(j?.quote?.price ?? j?.price) > 0 ? null : "no price"), 5000],
  ["safety", "Scam and honeypot check", { url: "/api/coin-safety", method: "POST", body: { items: [{ mint: BONK }] } }, (j) => (j?.verdicts?.[BONK] ? (j.verdicts[BONK].ok === false ? "BONK marked unsafe" : null) : "no verdict"), 8000],
  ["logos", "Coin logos", { url: "/api/logo-batch", method: "POST", body: { keys: ["bitcoin", BONK] } }, (j) => (j?.logos ? null : "no answer"), 1500],
  ["king", "King of the Hill", { url: "/api/king-throne" }, (j) => (j && !j.error ? null : j?.error || "no answer"), 6000],
  ["curve", "Coin launches", { url: "/api/curve" }, (j) => (j?.treasury || j?.config ? null : j?.error || "no answer"), 6000],
  ["calls", "Community callouts", { url: "/api/calls" }, (j) => (Array.isArray(j?.calls) ? null : "no answer"), 6000],
  ["signals", "Automatic signals", { url: "/api/signal-log" }, (j) => (j && !j.error ? null : "no answer"), 4000],
  ["world", "Callouts from the whole world", { url: "/api/world-calls?n=5" }, (j) => (Array.isArray(j?.calls) ? null : "no answer"), 3000],
  ["social", "Posts and reels behind coins", { url: "/api/social?status=1" }, (j) => (!j?.running ? "the robot isn't running" : j.x?.shown > 0 || j.turns < 60 ? null : "no posts"), 1500],
  ["blueskyposts", "Bluesky posts", { url: "/api/social?status=1" }, (j) => (!j?.bluesky?.running ? "the robot isn't running" : j.bluesky.shown > 0 || j.bluesky.turns < 60 ? null : "no posts"), 1500],
  ["ytlive", "YouTube live button", { url: "/api/yt-live?status=1" }, (j) => (!j ? "no answer" : !j.on ? null : j.err && j.failed > j.calls / 2 ? j.err : null), 1500],
  ["newsposts", "News & forums", { url: "/api/social?status=1" }, (j) => (!j?.news?.running ? "the robot isn't running" : j.news.shown > 0 || j.news.turns < 60 ? null : "no news"), 1500],
  ["deriv", "Pro Hub: futures data", { url: "/api/derivatives" }, (j) => (j && !j.error && Object.keys(j).length > 1 ? null : j?.error || "no answer"), 6000],
  ["hub", "Pro Hub: market desk", { url: "/api/hub-data?k=world,themes,chains,stables,odds" }, (j) => (!(j?.world?.mcap > 0) ? "no market totals" : ["themes", "chains", "stables", "odds"].filter((k) => !j?.[k]?.rows?.length && !j?.[k]?.total).length > 1 ? "two or more of its sources are missing" : null), 7000],
  ["fx", "Currency picker: exchange rates", { url: "/api/fx" }, (j) => (Number(j?.rates?.INR) > 0 && Number(j?.rates?.EUR) > 0 ? null : j?.err || "no rates")],
  ["radar", "Pro Hub: Radar (big coins on Binance, network fees)", { url: "/api/radar?k=day,fees" }, (j) => (!j?.day?.d?.coins?.length ? j?.day?.error || "no Binance candles" : !j?.fees?.d?.rows?.length ? j?.fees?.error || "no network fees" : null), 9000],
  ["radar2", "Pro Hub: Radar (funding on four exchanges, other chains, callouts)", { url: "/api/radar?k=funding,chains,calls" }, (j) => (!j?.funding?.d?.rows?.length ? j?.funding?.error || "no funding rates" : !j?.chains?.d?.chains ? j?.chains?.error || "no other-chain coins" : !j?.calls?.d ? j?.calls?.error || "no callouts" : null), 9000],
  ["ethnet", "Pro Hub: Ethereum network", { url: "/api/hub-data?k=eth" }, (j) => (j?.eth?.hourly?.length >= 12 ? null : j?.eth?.error || "no Ethereum blocks"), 20000],
  ["stats", "Pro Hub: market statistics", { url: "/api/hub-stats?k=health,btc" }, (j) => (!(j?.health?.coins > 50) ? j?.health?.error || "no market health" : !(j?.btc?.c?.length > 5000) ? "no Bitcoin history" : null), 6000],
  ["brain", "Pro Hub: market brain", { url: "/api/market-brain?status=1" }, (j) => (!j?.running ? "the robot isn't running" : j.coins >= 60 && !j.outlooks ? "no outlooks" : null), 1500],
  ["outlook", "AI Analyst: price outlook", { url: "/api/market-brain?id=bitcoin" }, (j) => (j?.horizons?.length >= 6 && j.close > 0 ? null : j?.error || "no ranges for Bitcoin"), 3000],
  ["analyst", "AI Analyst: research data", { url: "/api/analyst-research?sym=BTC&id=bitcoin" }, (j) => (j && !j.error ? null : j?.error || "no answer"), 12000],
  ["options", "Options prices", { url: "/api/derive-chain?sym=BTC" }, (j) => (j && !j.error && JSON.stringify(j).length > 500 ? null : j?.error || "no options"), 8000],
  ["logoart", "Logo maker: pictures", { url: "/logo-art/lion.svg" }, (j, r) => (/<svg/.test(r.text) ? null : "the logo maker's pictures don't load"), 1500],
  ["lab", "Chart Lab: search in every coin's history", { url: "/api/lab" }, (j) => (j && "coins" in j ? null : "no answer"), 1500],
  ["labai", "Chart Lab: AI", { url: "/api/lab-ai" }, (j) => (!j ? "no answer" : j.on && j.failed > 5 && j.failed > j.done * 2 ? `the chart AI keeps failing (${j.lastError?.why || "no reason given"}); short orders still work` : null), 1500],
  ["xkit", "Launch form: AI X kit", { url: "/api/x-kit" }, (j) => (!j ? "no answer" : j.on && j.failed > 5 && j.failed > j.done * 2 ? `the X kit's AI writer keeps failing (${j.lastError?.why || "no reason given"}); its first drafts still work` : null), 1500],
  ["logoai", "Logo maker: AI designer", { url: "/api/logo-ai" }, (j) => (!j?.library ? "no answer" : j.text && j.failed > 5 && j.failed > j.done * 2 ? `the AI designer keeps failing (${j.lastError?.why || "no reason given"}); instant designs still work` : null), 1500],
  ["tools", "Tools page", { url: "/api/tools-bot" }, (j) => (!j?.running ? "the tools robot isn't running" : j.down?.length > 4 ? `${j.down.length} tools aren't working: ${j.down.slice(0, 3).join(", ")}…` : null), 1500],
  ["trade", "Buying and selling", { url: "/api/trade-bot" }, (j) => (!j?.on ? "the trade robot isn't running" : j.down?.length ? `not working: ${j.down.join(", ")}` : null), 1500],
  ["wallet", "My Coins: wallet holdings", { url: `/api/wallet-tokens?owner=${TREASURY_ADDRESS}` }, (j) => (j && !j.error ? null : j?.error || "no answer"), 8000],
];

function keepSample(j) {
  const c = coinsOf(j).filter((x) => x?.pairAddress && Number(x.liquidity?.usd) > 5000 && Number(x.volume?.h24) > 20000).sort((a, b) => Number(b.volume.h24) - Number(a.volume.h24))[0];
  if (c) S.sample = { addr: c.baseToken.address, pair: c.pairAddress, sym: c.baseToken.symbol };
}

async function getJson(url, opt = {}) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(opt.timeout || 10000), ...opt });
  if (!r.ok) throw new Error(`answered ${r.status}`);
  return r.json();
}
async function btcMatches(j) {
  const ours = Number(coinsOf(j).find((c) => c.cgId === "bitcoin" || c.baseToken?.address === "bitcoin")?.priceUsd);
  if (!(ours > 0)) return "Bitcoin is missing";
  const b = await getJson("https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT").catch(() => null);
  const real = Number(b?.price);
  if (!(real > 0)) return null; // Binance has its own check
  return Math.abs(ours / real - 1) > 0.03 ? `Bitcoin is ${((ours / real - 1) * 100).toFixed(1)}% away from Binance's price` : null;
}

// ---- outside sources: [id, name, what stops working without it, check] ----
const key = (...names) => names.map((n) => process.env[n]).find(Boolean);
const OUT = [
  ["binance", "Binance", "big-coin charts and live prices", async () => Number((await getJson("https://data-api.binance.vision/api/v3/ticker/price?symbol=SOLUSDT"))?.price) > 0 || "no price"],
  ["coingecko", "CoinGecko", "Big Market Cap list", async () => Boolean((await getJson("https://api.coingecko.com/api/v3/ping"))?.gecko_says) || "no answer"],
  ["dexscreener", "DexScreener", "live prices and pools", async () => ((await getJson(`https://api.dexscreener.com/tokens/v1/solana/${BONK}`)) || []).length > 0 || "no pools"],
  ["jupprice", "Jupiter prices", "price checks", async () => Number((await getJson(`https://lite-api.jup.ag/price/v3?ids=${SOL}`))?.[SOL]?.usdPrice) > 0 || "no price"],
  ["jupswap", "Jupiter trading", "Buy and Sell", async () => Number((await getJson(`https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOL}&outputMint=${BONK}&amount=10000000&slippageBps=100`))?.outAmount) > 0 || "no route"],
  ["pumpfun", "pump.fun", "new coins and their trades", async () => ((await getJson("https://frontend-api-v3.pump.fun/coins/currently-live?limit=1&offset=0", { headers: { Origin: "https://pump.fun" } })) || []).length > 0 || "no coins"],
  ["solana", "Solana network (RPC)", "wallets, trades, launches", async () => Boolean((await withRpc((c) => c.getLatestBlockhash("confirmed")))?.blockhash) || "no answer"],
  // the site's own paid server (Helius): visitors' trades go through it first. Trades fall back to the public servers when
  // it refuses, but the owner should top it up: this line turns red (and alerts on Telegram) when it says "max usage"
  ["siterpc", "Site's own Solana server (Helius)", "fast trades and launches (the free public servers stand in while it refuses)", async () => {
    const url = process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
    if (!url) return true;
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot" }), cache: "no-store", signal: AbortSignal.timeout(8000) });
    const t = await r.text().catch(() => "");
    if (/max usage|credits/i.test(t)) return "out of its monthly allowance (max usage reached): top it up on helius.dev; trades use the free public servers meanwhile";
    if (r.status === 401 || r.status === 403) return `refuses this server (${r.status}): check the key's allowed domains`;
    if (!r.ok) return `answered ${r.status}`;
    return /"result":\s*\d+/.test(t) || "no answer";
  }],
  ["lighter", "Lighter", "Futures", async () => ((await getJson("https://mainnet.zklighter.elliot.ai/api/v1/orderBooks"))?.order_books || []).length > 0 || "no markets"],
  ["derive", "Derive", "Options orders", async () => Boolean((await getJson("https://api.derive.xyz/v3/public/get_time", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }))?.result) || "no answer"],
  ["fxrates", "Exchange rates", "the currency picker (prices in every currency)", async () => Number((await getJson("https://open.er-api.com/v6/latest/USD"))?.rates?.INR) > 0 || "no rates"],
  ["lifi", "LI.FI", "real BTC, ETH and other-chain trades", async () => ((await getJson("https://li.quest/v1/chains"))?.chains || []).length > 5 || "no chains"],
  ["deribit", "Deribit", "Pro Hub options figures", async () => Number((await getJson("https://www.deribit.com/api/v2/public/get_index_price?index_name=btc_usd"))?.result?.index_price) > 0 || "no price"],
  ["mempool", "mempool.space", "Pro Hub Bitcoin network", async () => Number(await getJson("https://mempool.space/api/blocks/tip/height")) > 900000 || "no block height"],
  ["llama", "DefiLlama", "Pro Hub money in apps, digital dollars, hacks", async () => ((await getJson("https://stablecoins.llama.fi/stablecoins?includePrices=false"))?.peggedAssets || []).length > 20 || "no answer"],
  ["goplus", "GoPlus", "honeypot check on other blockchains", async () => {
    const s = chainSafetyStatus();
    return Number(s.supportedChains) > 0 || "no answer";
  }],
  ["news", "Google News", "headlines for the AI", async () => {
    const r = await fetch("https://news.google.com/rss/search?q=bitcoin&hl=en-IN&gl=IN&ceid=IN:en", { signal: AbortSignal.timeout(10000) });
    return (r.ok && /<item>/.test(await r.text())) || `answered ${r.status}`;
  }],
  ["groq", "AI: Groq", "Copilot and AI Analyst (first choice)", async () => {
    const k = key("GROQ_API_KEY");
    if (!k) return { off: "no key set" };
    const r = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${k}` }, signal: AbortSignal.timeout(10000) });
    return r.ok || (r.status === 401 ? "the key isn't accepted" : `answered ${r.status}`);
  }],
  ["gemini", "AI: Gemini", "pictures, web search and the AI's second choice", async () => {
    const k = key("GEMINI_API_KEY");
    if (!k) return { off: "no key set" };
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": k }, signal: AbortSignal.timeout(10000) });
    return r.ok || (r.status === 400 || r.status === 403 ? "the key isn't accepted" : `answered ${r.status}`);
  }],
  ["pinata", "Pinata (IPFS)", "logos of new coin launches", async () => {
    const k = key("PINATA_JWT", "NEXT_PUBLIC_PINATA_JWT");
    if (!k) return { off: "no key set" };
    const r = await fetch("https://api.pinata.cloud/data/testAuthentication", { headers: { Authorization: `Bearer ${k}` }, signal: AbortSignal.timeout(10000) });
    return r.ok || (r.status === 401 || r.status === 403 ? "the key isn't accepted" : `answered ${r.status}`);
  }],
  ["bluesky", "Bluesky", "Community: posts on Bluesky", async () => ((await getJson("https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?uris=at%3A%2F%2Fdid%3Aplc%3Az72i7hdynmk6r22z27h6tvur%2Fapp.bsky.feed.post%2F3l6oveex3ii2l"))?.posts || []).length > 0 || "no answer"],
  ["hackernews", "Hacker News", "Community: forum threads (News)", async () => Array.isArray((await getJson("https://hn.algolia.com/api/v1/search_by_date?query=bitcoin&tags=story&hitsPerPage=1"))?.hits) || "no answer"],
  ["lemmy", "Lemmy", "Community: forum threads (News)", async () => Array.isArray((await getJson("https://lemmy.world/api/v3/post/list?community_name=crypto%40lemmy.ml&sort=New&limit=1&type_=All"))?.posts) || "no answer"],
  ["xposts", "X (post viewer)", "Community: posts on X", async () => Boolean((await getJson("https://publish.x.com/oembed?url=https%3A%2F%2Fx.com%2Fi%2Fstatus%2F20&omit_script=1&dnt=true"))?.html) || "no answer"],
];

// Error texts can quote the request: never let a key through
const clean = (e) =>
  String(e?.message || e || "failed")
    .replace(/(key|token|bearer|authorization)[=:\s]+[\w.-]+/gi, "$1 …")
    .replace(/https?:\/\/\S+/g, (u) => u.split("?")[0])
    .replace(/^The operation was aborted due to timeout$/, "no answer in time")
    .slice(0, 140);

function record(id, group, name, what, res) {
  const now = Date.now();
  const c = S.checks.get(id) || { id, group, name, what, bad: 0, downSince: 0, log: [] };
  const wasDown = c.downSince > 0;
  Object.assign(c, { name, what, group, at: now, ms: res.ms ?? null, slow: Boolean(res.slow), off: res.off || null });
  if (res.off) {
    c.ok = null;
    c.err = null;
    c.bad = 0;
    c.downSince = 0;
  } else if (res.ok) {
    c.ok = true;
    c.err = null;
    c.bad = 0;
    if (wasDown) {
      const inc = [...S.incidents].reverse().find((x) => x.id === id && !x.to);
      if (inc) inc.to = now;
      if (S.told.has(id)) tell(`✅ ${name} works again (it was down for ${mins(now - c.downSince)}).`);
      S.told.delete(id);
    }
    c.downSince = 0;
  } else {
    c.bad++;
    c.err = clean(res.err);
    // one miss can be a hiccup: it counts as a problem from the second in a row
    if (c.bad >= 2 && !wasDown) {
      c.downSince = c.firstBadAt || now;
      S.incidents.push({ id, name, from: c.downSince, to: 0, err: c.err });
      if (S.incidents.length > 80) S.incidents.shift();
    }
    if (c.bad === 1) c.firstBadAt = now;
    c.ok = c.bad < 2 && c.ok !== false ? c.ok ?? null : false;
    if (c.downSince && now - c.downSince > 15 * 60000 && !S.told.has(id)) {
      S.told.set(id, now);
      tell(`⚠️ ${name} has not worked for ${mins(now - c.downSince)}: ${c.err}${what ? ` (needed for ${what})` : ""}`);
    }
  }
  if (!res.off) {
    c.log.push([now, res.ok ? 1 : 0]);
    c.log = c.log.filter((x) => now - x[0] < 864e5).slice(-400);
  }
  S.checks.set(id, c);
}
const mins = (ms) => (ms < 5400000 ? `${Math.max(1, Math.round(ms / 60000))} min` : `${Math.round(ms / 3600000)} h`);

async function tell(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_ADMIN_CHAT;
  if (!token || !chat) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text: `CreateCrypto site doctor\n${text}` }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => {});
}

async function runOwn(only = null) {
  for (const [id, name, req0, check, slowFrom] of OWN) {
    if (only && !only.has(id)) continue;
    const req = typeof req0 === "function" ? req0() : req0;
    if (!req) continue;
    const r = await askSelf(req.url, { method: req.method, body: req.body, timeoutMs: 25000 });
    let err = null;
    if (r.error) err = r.error;
    else if (r.status !== 200) err = `answered ${r.status}`;
    else {
      try {
        err = await check(r.json, r);
      } catch (e) {
        err = "the answer can't be read";
      }
    }
    record(id, "site", name, null, { ok: !err, err, ms: r.ms, slow: !err && r.ms > slowFrom });
    await new Promise((s) => setTimeout(s, easeLevel() ? 1500 : 250)); // never in visitors' way
  }
}

async function runOutside(only = null) {
  for (const [id, name, what, check] of OUT) {
    if (only && !only.has(id)) continue;
    const t0 = Date.now();
    let res;
    try {
      const x = await check();
      res = x && typeof x === "object" && x.off ? { off: x.off } : { ok: x === true, err: x === true ? null : x };
    } catch (e) {
      res = { ok: false, err: e };
    }
    record(id, "source", name, what, { ...res, ms: Date.now() - t0, slow: Date.now() - t0 > 5000 });
    await new Promise((s) => setTimeout(s, 200));
  }
}

async function round() {
  if (S.busy) return;
  S.busy = true;
  try {
    const again = reviveRobots();
    for (const n of again) {
      S.repairs.push({ t: Date.now(), text: `${n} had stopped: started again` });
      if (S.repairs.length > 40) S.repairs.shift();
    }
    if (easeLevel() < 2) {
      const now = Date.now();
      if (now - S.outAt > OUT_MS) {
        S.outAt = now;
        await runOutside();
      }
      if (now - S.ownAt > OWN_MS) {
        S.ownAt = now;
        await runOwn();
      } else {
        // something missed a minute ago: asked again now, so a real problem is known quickly and a hiccup forgotten
        const again = (g) => new Set([...S.checks.values()].filter((c) => c.group === g && c.bad > 0 && !c.off && now - c.at > 50000).map((c) => c.id));
        const own = again("site");
        const out = again("source");
        if (out.size) await runOutside(out);
        if (own.size) await runOwn(own);
      }
    }
  } finally {
    S.busy = false;
    beat("doctor");
    save();
  }
}

function save() {
  const checks = [...S.checks.values()].map((c) => ({ ...c, log: c.log.slice(-300) }));
  fs.promises.writeFile(FILE, JSON.stringify({ t: Date.now(), checks, incidents: S.incidents, repairs: S.repairs })).catch(() => {});
}
function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (Date.now() - j.t > 864e5) return;
    for (const c of j.checks || []) S.checks.set(c.id, c);
    S.incidents = j.incidents || [];
    S.repairs = j.repairs || [];
  } catch {}
}

export function startSiteDoctor() {
  if (S.started) return;
  S.started = true;
  load();
  let timer = null;
  const go = () => {
    clearInterval(timer);
    S.busy = false;
    timer = setInterval(() => round().catch((e) => beat("doctor", e)), 30000);
    timer.unref?.();
  };
  setTimeout(() => round().catch(() => {}), 45000);
  go();
  registerRobot({ id: "doctor", name: "Site doctor", job: "Checks every page, chart, price feed, AI key and data source all day and starts stopped robots again", everyMs: 60000, restart: go });
  // the two safety checkers work when there are coins to check: stuck = coins waiting, nothing answered
  registerRobot({ id: "safety", name: "Safety robot (Solana)", job: "Hides coins that can't be sold, honeypots and scams", everyMs: 60000, alive: () => !(globalThis.__ccSafety?.sellQ?.size > 0 && Date.now() - (globalThis.__ccSafety.sellDone || Date.now()) > 120000) });
  registerRobot({
    id: "chainsafety",
    name: "Safety robot (other blockchains)",
    job: "Contract check of every coin on other chains (honeypots, taxes, hidden owners)",
    everyMs: 60000,
    alive: () => {
      const s = chainSafetyStatus();
      return !(s.queued > 0 && s.callsLastMinute === 0 && !s.paused && s.supportedChains === null);
    },
  });
}

/** For the tools robot and pages: is this source or page working right now? (null = not checked yet) */
export const sourceOk = (id) => S.checks.get(id)?.ok ?? null;

export function siteHealth() {
  const now = Date.now();
  const checks = [...S.checks.values()].map((c) => {
    const n = c.log.length;
    return {
      id: c.id,
      group: c.group,
      name: c.name,
      neededFor: c.what || undefined,
      state: c.off ? "off" : c.ok === false ? "down" : c.slow ? "slow" : c.ok ? "ok" : "checking",
      note: c.off || c.err || null,
      ms: c.ms,
      checkedSecondsAgo: c.at ? Math.round((now - c.at) / 1000) : null,
      worked24h: n ? Math.round((c.log.filter((x) => x[1]).length / n) * 1000) / 10 : null, // % of checks
      downSince: c.downSince ? new Date(c.downSince).toISOString() : null,
    };
  });
  const robots = robotList();
  const problems = [...checks.filter((c) => c.state === "down").map((c) => c.name), ...robots.filter((r) => r.state === "stopped").map((r) => r.name)];
  return {
    ts: now,
    ok: problems.length === 0,
    problems,
    checks,
    robots,
    incidents: S.incidents.slice(-25).reverse().map((x) => ({ name: x.name, from: new Date(x.from).toISOString(), minutes: Math.max(1, Math.round(((x.to || now) - x.from) / 60000)), over: Boolean(x.to), err: x.err })),
    repairs: S.repairs.slice(-15).reverse().map((x) => ({ at: new Date(x.t).toISOString(), text: x.text })),
  };
}
