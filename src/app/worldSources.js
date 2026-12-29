// Who calls coins in the world feed (Community), shared by the callout robot (api/worldCalls.js) and the page.
// Every callout carries its source's own facts (`f`), and `why()` turns them into one plain sentence.
import { chainName } from "./chains";
import { fmtPct } from "./pctFormat";
import { moneyShort } from "./currency";

export const SOURCES = {
  run: { name: "Big winners", by: "CreateCrypto scanner", about: "A coin rose +100%, +500%, +1,000% or more since it launched or in 24 hours" },
  surge: { name: "Volume surge", by: "CreateCrypto scanner", about: "Trading many times its own normal hour, with buyers ahead" },
  list: { name: "New listing", by: "Exchange price lists", about: "An exchange has just started trading it" },
  ex: { name: "Exchange mover", by: "Exchange price lists", about: "Up strongly today on the big exchanges" },
  ath: { name: "All-time high", by: "Exchange price lists", about: "Trading above its highest price ever" },
  cg: { name: "CoinGecko", by: "CoinGecko searches", about: "Among the most searched coins in the world" },
  gt: { name: "GeckoTerminal", by: "GeckoTerminal trending", about: "In a chain's or the world's trending list" },
  jup: { name: "Jupiter", by: "Jupiter trending", about: "Trending among Solana traders" },
  live: { name: "pump.fun live", by: "pump.fun streams", about: "Its creator is live and people are watching" },
  cto: { name: "Community takeover", by: "DexScreener", about: "Its community has taken the coin over" },
  boost: { name: "Boosted", by: "DexScreener boosts", about: "Its team paid to have it shown", paid: true },
  sig: { name: "CreateCrypto Signals", by: "CreateCrypto signals", about: "Automatic signals from live Solana trading" },
  wallet: { name: "Callers", by: "People", about: "Called by a person with their own wallet" },
  x: { name: "Called on X", by: "X posts", about: "Someone posted about it on X ($TICKER or its contract address)" },
  bsky: { name: "Called on Bluesky", by: "Bluesky posts", about: "Someone posted about it on Bluesky ($TICKER or its contract address)" },
  tg: { name: "Telegram calls", by: "Public Telegram channels", about: "A public Telegram call channel posted it" },
  rug: { name: "RugCheck", by: "RugCheck", about: "Among the coins people check most on RugCheck right now" },
  news: { name: "In the news", by: "News sites and forums", about: "A news site, Hacker News or Lemmy named it in a story" },
};
export const SOURCE_IDS = Object.keys(SOURCES);

const EX = { binance: "Binance", okx: "OKX", bybit: "Bybit", kucoin: "KuCoin", gate: "Gate", bitget: "Bitget", mexc: "MEXC", coindcx: "CoinDCX", wazirx: "WazirX", coinbase: "Coinbase" };
export const exName = (id) => EX[id] || id;
const SPAN = { "5m": "in the last 5 minutes", "1h": "in the last hour", "6h": "in the last 6 hours", "24h": "today" };
// in the visitor's currency in the browser (currency.js); dollars on the server
const usd = (n) => moneyShort(n);
// a price ratio written as a % change (the site never writes gains as "10x"): 11 → "+1,000%"
export const times = (x) => fmtPct((Number(x) - 1) * 100);
export const ageText = (ms) => {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};
const SIG = {
  momentum: "price moving fast across the short windows",
  buys: "buyers clearly outnumbering sellers",
  new: "launched in the last 24 hours and already trading",
  volume: "trading far above the coin's own normal",
  whale: "big average trades, mostly buying",
  reversal: "turning up after a drop, with buyers in control",
  uptrend: "up over 1h, 6h and 24h",
  solid: "deep liquidity and rising",
};

/** One sentence saying why the coin was called: only the source's own figures at that moment */
/** Callouts made by people (a writer, a channel, a coin's own creator streaming, a wallet): the Callouts feed shows only these,
 *  under the person's name. The robots' own finds (big winners, trending lists, boosts…) stay in the boards and records. */
export const PEOPLE = new Set(["x", "bsky", "tg", "news", "live", "wallet"]);
const PLACE = { x: "on X", bsky: "on Bluesky", tg: "on Telegram", news: "in the news", live: "streaming on pump.fun", wallet: "on CreateCrypto" };
const shortAddr = (a) => (a && a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a || "");
/** Who made a people's callout: { name, place } (the server adds `who` = a wallet's public pump.fun or .sol name). */
export function caller(x) {
  const f = x?.f || {};
  if (x?.s === "live") return { name: x.who?.name || (f.u ? `Creator ${shortAddr(f.u)}` : "The coin's creator"), place: PLACE.live, wallet: f.u || "" };
  if (x?.s === "wallet") return { name: x.who?.name || shortAddr(f.w), place: PLACE.wallet, wallet: f.w || "" };
  return { name: String(f.w || "").trim() || "Someone", place: PLACE[x?.s] || "" };
}
/** What the person said or did, without repeating their name. */
export function said(x) {
  const f = x?.f || {};
  const age = f.age ? ` · posted ${ageText(f.age)} before we saw it` : "";
  if (x?.s === "live") return `Live with ${f.v} watching`;
  if (x?.s === "wallet") return f.note || "Called this coin";
  // quotes kept before the reader decoded numeric entities ("&#33;") are decoded here
  const text = String(f.q || "").replace(/&#(\d{1,6});/g, (m, n) => (Number(n) < 0x110000 ? String.fromCodePoint(Number(n)) : " ")).replace(/&amp;/g, "&");
  const q = text ? `“${text}”` : "Posted the coin's contract address";
  return `${q}${f.paid ? " (a trending list whose places are paid for)" : ""}${age}`;
}

export function why(c) {
  const f = c.f || {};
  switch (c.s) {
    case "run":
      return `${times(f.x)} ${f.age ? `since it launched ${ageText(f.age)} earlier` : "in 24 hours"}`;
    case "surge":
      return `Trading ${Math.round(f.k)} times its normal hour: ${usd(f.v)} in one hour, ${f.b}% of trades were buys`;
    case "list":
      return `Now trading on ${exName(f.on)}`;
    case "ex":
      return `Up ${f.g >= 100 ? Math.round(f.g) : Number(f.g).toFixed(1)}% in 24 hours on ${(f.on || []).slice(0, 3).map(exName).join(", ")}`;
    case "ath":
      return "New all-time high";
    case "cg":
      return `#${f.r} most searched coin in the world on CoinGecko`;
    case "gt":
      return `#${f.r} trending ${f.n ? `on ${chainName(f.n)}` : "in the world"} ${SPAN[f.d] || "today"} on GeckoTerminal`;
    case "jup":
      return f.o ? `#${f.r} on Jupiter by real (not bot) trading in the last hour` : `#${f.r} trending on Jupiter in the last hour`;
    case "live":
      return `Live on pump.fun with ${f.v} watching`;
    case "cto":
      return "Its community took the coin over (DexScreener)";
    case "boost":
      return `Boosted ${Number(f.b).toLocaleString("en-US")} times on DexScreener, paid for by its team`;
    case "sig":
      return `Signal: ${SIG[f.k] || "unusual trading"}`;
    case "wallet":
      return f.note || "Called by a wallet";
    case "x":
    case "bsky":
      return `${f.q ? `${f.w ? `${f.w}: ` : ""}“${f.q}”` : `${f.w || "Someone"} posted its contract address`}${f.age ? ` (posted ${ageText(f.age)} earlier)` : ""}`;
    case "news":
      return `${f.w ? `${f.w}: ` : ""}“${f.q || ""}”`;
    case "tg":
      return `${f.q ? `${f.w ? `${f.w}: ` : ""}“${f.q}”` : `${f.w || "A Telegram channel"} posted its contract address`}${f.paid ? " (a trending list whose places are paid for)" : ""}${f.age ? ` (posted ${ageText(f.age)} earlier)` : ""}`;
    case "rug":
      return `#${f.r} most checked coin on RugCheck right now`;
    default:
      return "";
  }
}
