"use client";

// The coins a post talks about, so every Community post can offer Buy on them: cashtags ($BONK) of any listed coin,
// and the big coins by their ticker in capitals (BTC) or their full name (Bitcoin). Only coins the site lists (they
// passed the scam check) are offered, never a dollar coin; a cashtag shared by several coins goes to the exchange coin, else the coin
// with the most money in its pools. Common words that are also tickers (LINK, DOT, NEAR, "stellar", "optimism") count
// only as cashtags.
import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import TokenLogo from "../TokenLogo";
import { coinChain } from "../chains";
import { withLiveQuote } from "../liveQuotes";
import { fmtPct } from "../pctFormat";
import { isDollarCoin } from "../coinQuality";

// big coins by name or capital ticker → their CoinGecko id (the exchange coin's row)
const NAMES = [
  ["bitcoin cash", "bitcoin-cash"],
  ["ethereum classic", "ethereum-classic"],
  ["shiba inu", "shiba-inu"],
  ["bitcoin", "bitcoin"],
  ["ethereum", "ethereum"],
  ["solana", "solana"],
  ["ripple", "ripple"],
  ["dogecoin", "dogecoin"],
  ["cardano", "cardano"],
  ["chainlink", "chainlink"],
  ["polkadot", "polkadot"],
  ["litecoin", "litecoin"],
  ["toncoin", "the-open-network"],
  ["hedera", "hedera-hashgraph"],
  ["monero", "monero"],
  ["uniswap", "uniswap"],
  ["aptos", "aptos"],
  ["arbitrum", "arbitrum"],
  ["hyperliquid", "hyperliquid"],
  ["zcash", "zcash"],
  ["kaspa", "kaspa"],
  ["dogwifhat", "dogwifcoin"],
];
const TICKERS = {
  BTC: "bitcoin", ETH: "ethereum", SOL: "solana", XRP: "ripple", BNB: "binancecoin", DOGE: "dogecoin", ADA: "cardano", TRX: "tron",
  AVAX: "avalanche-2", LTC: "litecoin", SHIB: "shiba-inu", XLM: "stellar", HBAR: "hedera-hashgraph", XMR: "monero", BCH: "bitcoin-cash",
  SUI: "sui", PEPE: "pepe", BONK: "bonk", WIF: "dogwifcoin", ZEC: "zcash", KAS: "kaspa", USDT: "", USDC: "", // dollar coins: never offered
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAME_RE = new RegExp(`\\b(${NAMES.map(([n]) => esc(n).replace(/ /g, "\\s+")).join("|")})\\b`, "gi");
// (no look-behind: older iPhones can't read it)
const TICKER_RE = new RegExp(`(^|[^$\\w])(${Object.keys(TICKERS).join("|")})(?![\\w])`, "g");
const CASHTAG_RE = /\$([A-Za-z][A-Za-z0-9]{1,11})\b/g;
const NAME_ID = Object.fromEntries(NAMES);

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const addrOf = (c) => String(c?.baseToken?.address || "");

// one index of the listed coins: exchange coins by id, and the best coin of each ticker
function buildIndex(coins) {
  const byId = new Map();
  const bySym = new Map();
  const better = (a, b) => {
    const ax = !coinChain(a), bx = !coinChain(b);
    if (ax !== bx) return ax; // an exchange coin wins its ticker
    return ax ? num(a.marketCap) > num(b.marketCap) : num(a.liquidity?.usd) > num(b.liquidity?.usd);
  };
  for (const c of coins) {
    if (!(num(c.priceUsd) > 0) || isDollarCoin(c)) continue; // dollar coins are never offered
    const a = addrOf(c);
    if (!a) continue;
    if (!coinChain(c)) byId.set(a, c);
    const s = String(c.baseToken?.symbol || "").toUpperCase();
    if (!s || s.length > 12) continue;
    const cur = bySym.get(s);
    if (!cur || better(c, cur)) bySym.set(s, c);
  }
  return { byId, bySym };
}

// The coins a text mentions, in the order they appear (at most `max`), leaving out those already shown (`skip`: addresses)
function findIn(index, text, skip = [], max = 3) {
  if (!index || !text) return [];
  const hits = [];
  const add = (at, c) => c && hits.push([at, c]);
  let m;
  CASHTAG_RE.lastIndex = 0;
  while ((m = CASHTAG_RE.exec(text))) {
    const sym = m[1].toUpperCase();
    if (TICKERS[sym] === "") continue;
    add(m.index, TICKERS[sym] ? index.byId.get(TICKERS[sym]) || index.bySym.get(sym) : index.bySym.get(sym));
  }
  TICKER_RE.lastIndex = 0;
  while ((m = TICKER_RE.exec(text))) if (TICKERS[m[2]]) add(m.index + m[1].length, index.byId.get(TICKERS[m[2]]));
  NAME_RE.lastIndex = 0;
  while ((m = NAME_RE.exec(text))) {
    const name = m[1].toLowerCase().replace(/\s+/g, " ");
    add(m.index, index.byId.get(NAME_ID[name]));
  }
  hits.sort((a, b) => a[0] - b[0]);
  const seen = new Set(skip.map((s) => String(s).toLowerCase()));
  const out = [];
  for (const [, c] of hits) {
    const k = addrOf(c).toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(c);
    if (out.length >= max) break;
  }
  return out;
}

// Futures on Lighter that a post can name in words: commodities, big US stocks and indices, forex and pre-IPO markets.
// Each opens Trade → Futures on that market. [pattern, Lighter symbol, label]; names are matched case-blind, tickers
// only in capitals.
const FUT = [
  [/\bgold\b|\bXAU(?:USD)?\b/i, "XAU", "Gold"],
  [/\bsilver\b|\bXAG(?:USD)?\b/i, "XAG", "Silver"],
  [/\bbrent\b/i, "BRENTOIL", "Brent oil"],
  [/\bcrude\b|\boil prices?\b|\bWTI\b/i, "WTI", "Crude oil"],
  [/\bnatural gas\b|\bnat ?gas\b/i, "NATGAS", "Natural gas"],
  [/\bcopper\b/i, "XCU", "Copper"],
  [/\bplatinum\b/i, "XPT", "Platinum"],
  [/\bpalladium\b/i, "XPD", "Palladium"],
  [/\bS&P ?500\b|\bSPX\b/i, "US500", "S&P 500"],
  [/\bnasdaq\b/i, "US100", "Nasdaq-100"],
  [/\bnvidia\b|\bNVDA\b/i, "NVDA", "Nvidia"],
  [/\btesla\b|\bTSLA\b/i, "TSLA", "Tesla"],
  [/\bapple inc\b|\bAAPL\b/i, "AAPL", "Apple"],
  [/\bmicrosoft\b|\bMSFT\b/i, "MSFT", "Microsoft"],
  [/\balphabet\b|\bGOOGL?\b/i, "GOOGL", "Alphabet"],
  [/\bamazon\b|\bAMZN\b/i, "AMZN", "Amazon"],
  [/\bmeta platforms\b/i, "META", "Meta"],
  [/\bmicrostrategy\b|\bMSTR\b/i, "MSTR", "Strategy (MSTR)"],
  [/\bcoinbase\b/i, "COIN", "Coinbase stock"],
  [/\brobinhood\b/i, "HOOD", "Robinhood"],
  [/\bCRCL\b|\bcircle internet\b/i, "CRCL", "Circle"],
  [/\bpalantir\b|\bPLTR\b/i, "PLTR", "Palantir"],
  [/\bEUR\/?USD\b/i, "EURUSD", "EUR/USD"],
  [/\bGBP\/?USD\b/i, "GBPUSD", "GBP/USD"],
  [/\bUSD\/?JPY\b/i, "USDJPY", "USD/JPY"],
  [/\bopenai\b/i, "OPENAI", "OpenAI"],
  [/\banthropic\b/i, "ANT", "Anthropic"],
  [/\bspacex\b/i, "SPCX", "SpaceX"],
];
// coins that also have a futures market on Lighter (a "Futures" button beside Buy)
const FUT_COINS = new Set(["BTC", "ETH", "SOL", "XRP", "DOGE", "BNB", "HYPE", "ZEC", "XMR", "LINK", "AAVE", "NEAR", "SUI", "AVAX", "LTC", "ENA", "ARB", "UNI", "TAO", "WLD", "PUMP", "XLM", "FIL", "ONDO"]);
export function futuresIn(text, max = 2) {
  if (!text) return [];
  const hits = [];
  for (const [re, sym, label] of FUT) {
    const m = re.exec(text);
    if (m) hits.push([m.index, sym, label]);
  }
  return hits.sort((a, b) => a[0] - b[0]).slice(0, max).map(([, sym, label]) => ({ sym, label }));
}
export function openFutures(sym, side) {
  window.__prOpenTrade = { tab: "futures", market: sym, side, at: Date.now() };
  try {
    localStorage.setItem("pr_trade_tab", "futures");
  } catch {}
  window.dispatchEvent(new CustomEvent("pr:goto", { detail: "trade" }));
  setTimeout(() => window.dispatchEvent(new Event("pr:trade")), 50);
}

// A stable finder for the cards: re-made when the listed coins first arrive and then at most once a minute
export function useMentionFinder(coins) {
  const latest = useRef(coins);
  latest.current = coins;
  const [index, setIndex] = useState(() => (coins?.length ? buildIndex(coins) : null));
  const builtAt = useRef(0);
  useEffect(() => {
    if (!coins?.length) return undefined;
    const wait = index ? Math.max(0, 60000 - (Date.now() - builtAt.current)) : 0;
    const t = setTimeout(() => {
      builtAt.current = Date.now();
      setIndex(buildIndex(latest.current));
    }, wait);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coins, !index]);
  return useMemo(() => (index ? (text, skip, max) => findIn(index, text, skip, max) : null), [index]);
}

// The strip under a post: each coin it mentions with its live 24h move and Buy (plus Futures when Lighter lists it), and
// each futures market it names (gold, oil, Nvidia…) with Long / Short
export const MentionStrip = memo(function MentionStrip({ coins, futures, onCoin }) {
  if ((!coins?.length || !onCoin) && !futures?.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-t border-purple-500/15 bg-purple-500/[0.04]">
      <span className="text-[10.5px] font-black uppercase tracking-wide text-purple-100/45 mr-0.5">Mentioned</span>
      {onCoin &&
        (coins || []).map((raw) => {
          const c = coinChain(raw) === "solana" ? withLiveQuote(raw) : raw;
          const b = c.baseToken || {};
          const v = c.priceChange?.h24;
          const fut = !coinChain(c) && FUT_COINS.has(String(b.symbol || "").toUpperCase()) ? String(b.symbol).toUpperCase() : "";
          return (
            <span key={addrOf(c)} className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/25 bg-[#0c0716] pl-1 pr-1 py-1">
              <button type="button" onClick={() => onCoin(c)} className="inline-flex items-center gap-1.5 min-w-0" title={`Open ${b.name || b.symbol}`}>
                <TokenLogo src={c.info?.imageUrl} mint={b.address} symbol={b.symbol} sizeClass="w-5 h-5 rounded-full text-[8px]" />
                <span className="text-[12px] font-black text-white">{b.symbol}</span>
                {v != null && <span className={`text-[11px] font-mono font-black ${Number(v) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{fmtPct(v)}</span>}
              </button>
              <button type="button" onClick={() => onCoin(c, "buy")} className="px-3.5 py-1 rounded-lg text-[16px] font-black text-white" style={{ background: "#16c784" }}>
                Buy
              </button>
              {fut && (
                <button type="button" onClick={() => openFutures(fut)} title={`${fut} futures on Lighter, 0% fees`} className="px-3.5 py-1 rounded-lg text-[16px] font-black text-amber-200 bg-amber-500/15 border border-amber-400/30">
                  Futures
                </button>
              )}
            </span>
          );
        })}
      {(futures || []).map((f) => (
        <span key={f.sym} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/25 bg-[#0c0716] pl-2 pr-1 py-1" title={`${f.label} futures on Lighter, 0% fees`}>
          <span className="text-[12px] font-black text-white">{f.label}</span>
          <span className="text-[10px] font-black text-amber-300/80">futures</span>
          <button type="button" onClick={() => openFutures(f.sym, "long")} className="px-3.5 py-1 rounded-lg text-[16px] font-black text-white" style={{ background: "#16c784" }}>
            Long
          </button>
          <button type="button" onClick={() => openFutures(f.sym, "short")} className="px-3.5 py-1 rounded-lg text-[16px] font-black text-white" style={{ background: "#ea3943" }}>
            Short
          </button>
        </span>
      ))}
    </div>
  );
});
