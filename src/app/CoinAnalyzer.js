"use client";

import SupplyBox from "./SupplyBox";
import { refLink } from "./referral";
import { useWallet } from "@solana/wallet-adapter-react";
import CopyText from "./CopyText";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import TradePanel, { useTradeCheck } from "./TradePanel";
import CrossChainPanel from "./CrossChainPanel";
import { lifiChainId, ZERO, NATIVE_TOKEN, PASTE_NET } from "./lifi";
import {
  ArrowLeft, Star, Copy, Check, ExternalLink, ShieldCheck, ShieldAlert, Activity, Users,
  Share2, RefreshCw, FlaskConical,
} from "lucide-react";
import TokenLogo from "./TokenLogo";
import AnalyzerChart from "./AnalyzerChart";
import BinanceTVChart from "./BinanceTVChart";
import ChartAlertsCard from "./ChartAlertsCard";
import CoinCallouts from "./CoinCallouts";
import LiveTradesList from "./LiveTradesList";
import { useLiveCandleStream, applyLiveTickToCandles, TF_SECONDS } from "./useLiveCandleStream";
import { liveQuote } from "./liveQuotes";
import { useChartHistory, TIMEFRAMES, BINANCE_SOLANA_MINTS } from "./useChartHistory";
import { formatExactPrice } from "./chartHelpers";
import { lineOf } from "./CoinTable";
import { cleanCandles } from "./analyzerMath";
import { fakeReason } from "./coinQuality";
import { useCoinSafety } from "./coinSafety";
import { lazyPart } from "./lazyPart";
import { setChartFocus } from "./gtPriority";
import { coinChain, gtNetworkOf, chainLabel, explorerUrl } from "./chains";
import { fmtPct } from "./pctFormat";
import { useUsdInr } from "./fx";
import { useCexMarket, CexStrip, CexBook, CexInfo, FuturesCard, CEX_RANGES, CANDLE_WORDS } from "./CexTrade";
import { openTf, openRange, rowBorn, YOUNG_MS } from "./chartOpen";
import { useOlderCandles } from "./olderCandles";
import { moneyShort } from "./currency";
import { pickWrapped } from "./wrappedPick";

// Full-screen Coin Analyzer: opens when any coin is clicked. Every figure is real:
// candles from Binance / GeckoTerminal / pump.fun / on-chain swaps, pool stats from
// DexScreener, safety and holders read from Solana. Missing data shows "—".

// in the visitor's currency (currency.js)
const money = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : moneyShort(Number(v)));
const pct = (v) => fmtPct(v);
const pctColor = (v) => (v == null ? "text-gray-400" : Number(v) >= 0 ? "text-emerald-400" : "text-red-400");
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const toMs = (t) => {
  const n = Number(t || 0);
  if (!n) return null;
  return n < 1e12 ? n * 1000 : n;
};
const ageText = (ms) => {
  if (!ms) return "—";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 60) return `${Math.floor(s / 86400)}d`;
  if (s < 86400 * 730) return `${Math.floor(s / (86400 * 30))}mo`;
  return `${(s / (86400 * 365)).toFixed(1)}y`;
};
const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");

const CoinPosts = lazyPart(() => import("./social/CoinPosts"));

function Card({ icon: Icon, title, right, children, className = "" }) {
  return (
    <section className={`bg-[#06100b] border border-emerald-900/60 rounded-2xl p-3.5 ${className}`}>
      <div className="flex items-center justify-between mb-2.5">
        <h3 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-200/80">
          {Icon && <Icon className="w-3.5 h-3.5 text-emerald-400" />}
          {title}
        </h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, short, value, shortValue, sub, cls = "text-white", phoneHide }) {
  return (
    <div className={`${phoneHide ? "hidden sm:block " : ""}bg-[#06100b] border border-emerald-900/50 rounded-lg sm:rounded-xl px-1 sm:px-3 py-1.5 sm:py-2 min-w-0 text-center sm:text-left`}>
      <div className="text-[8px] sm:text-[9px] uppercase sm:tracking-wider text-emerald-200/45 font-bold truncate">
        <span className="sm:hidden">{short || label}</span>
        <span className="hidden sm:inline">{label}</span>
      </div>
      <div className={`text-[11px] sm:text-sm font-black font-mono tracking-tight sm:tracking-normal truncate ${cls}`}>{shortValue ? <><span className="sm:hidden">{shortValue}</span><span className="hidden sm:inline">{value}</span></> : value}</div>
      {sub && <div className="hidden sm:block text-[10px] font-mono text-emerald-200/40 truncate">{sub}</div>}
    </div>
  );
}

// "Checked 8s ago": the chart robot (server, api/chartBot.js) compared this chart's last candle with
// the coin's newest real trade (or live price) in the same pool. Shown only while that check passed.
function CheckedChip({ check }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(id);
  }, []);
  if (!check || check.ok !== true || !check.at) return null;
  const sec = Math.max(0, Math.round((Date.now() - check.at) / 1000));
  if (sec > 300) return null;
  const ago = sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m`;
  const diff = Number(check.diffPct);
  return (
    <span
      title={`The chart robot compared this chart's last candle with the coin's ${check.ref || "live price"}${Number.isFinite(diff) ? `: ${Math.abs(diff).toFixed(2)}% apart` : ""}. It rebuilds any chart that falls behind the real price.`}
      className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-emerald-300/80 px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/[0.06]"
    >
      <span aria-hidden="true">✓</span> Checked {ago} ago
    </span>
  );
}

// "✓ On-chain price" / "✓ Price verified": the server's price robot (api/priceBot.js) read this coin's
// bonding curve on-chain (exact), or confirmed the shown price with two real sources (newest trades in
// its most-traded pool, Jupiter, DexScreener). Shown only while that holds for the price on screen.
function PriceChip({ quote, exactAt, price }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 2000);
    return () => clearInterval(id);
  }, []);
  const now = Date.now();
  if (exactAt && now - exactAt < 15000) {
    return (
      <span
        title="This coin is still on its pump.fun bonding curve: its price, market cap and liquidity are read from the curve on-chain every few seconds (exact, not a data feed's copy)."
        className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-300/90 px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/[0.06] self-center"
      >
        <span aria-hidden="true">✓</span> On-chain<span className="hidden sm:inline"> price</span>
      </span>
    );
  }
  if (!quote || !(quote.price > 0) || !(price > 0) || now - (quote.seenAt || 0) > 20000) return null;
  if (quote.status !== "verified" && quote.status !== "exact") return null;
  if (Math.abs(price / quote.price - 1) > 0.02) return null;
  const sec = Math.max(0, Math.round((now - quote.seenAt) / 1000));
  const names = { trades: "newest trades", jup: "Jupiter", dex: "DexScreener", curve: "curve on-chain" };
  const used = Object.keys(quote.sources || {}).map((k) => names[k] || k).join(", ");
  return (
    <span
      title={`The price robot checked this price ${sec}s ago against ${used || "real sources"}: they agree within 3%.`}
      className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-300/90 px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/[0.06] self-center"
    >
      <span aria-hidden="true">✓</span> Verified<span className="hidden sm:inline"> {sec < 2 ? "just now" : `${sec}s ago`}</span>
    </span>
  );
}

// a pool holder named by its exchange (DexScreener's dexId)
const DEX_NAMES = { pumpswap: "PumpSwap", pumpfun: "pump.fun curve", raydium: "Raydium", meteora: "Meteora", orca: "Orca", meteoradbc: "Meteora curve", launchlab: "LaunchLab" };

export default function CoinAnalyzer({ coin, onClose, watchlist = [], onToggleWatch, alerts = [], onAddAlert, onDeleteAlert }) {
  // a coin that failed the safety check (opened from a direct link): warned, and buying is off
  const coinCheck = useCoinSafety(coin);
  const unsafe = coinCheck.state === "bad";
  // the opening view from the first frame (chartOpen.js), so no request goes out for another candle size first
  const firstTf = () => openTf((coin?.baseToken?.address || "").length >= 32 ? rowBorn(coin) : 0);
  const [tf, setTf] = useState(firstTf);
  const [effectiveTf, setEffectiveTf] = useState(firstTf);
  const [candles, setCandles] = useState([]);
  const pickedRange = useRef(false); // the visitor chose a period (the opening view is then never changed)
  const [loadingChart, setLoadingChart] = useState(true);
  const [livePrice, setLivePrice] = useState(0);
  const [liveMcap, setLiveMcap] = useState(0);
  const [liveH24, setLiveH24] = useState(null);
  // the pool this page settled on, remembered with the coin it belongs to (see resolvedPool below)
  const [resolvedPoolState, setResolvedPoolState] = useState({ addr: "", pool: "" });
  const pickedPool = useRef(false); // the visitor chose a pool from the list
  const [chartSource, setChartSource] = useState("");
  const [chartCheck, setChartCheck] = useState(null); // the chart robot's last check of this coin
  const [chartView, setChartView] = useState("pro"); // big coins: our chart of Binance's real candles first; TradingView optional
  const [poolStats, setPoolStats] = useState(null);
  const [quote, setQuote] = useState(null); // the price robot's last verdict on this coin
  const [exact, setExact] = useState(null); // { liq, at }: the bonding curve's exact on-chain figures
  const [copied, setCopied] = useState("");
  const [intelState, setIntel] = useState(null); // { ...answer, addr }: used only for the coin it belongs to
  const [intelLoading, setIntelLoading] = useState(false);

  const { publicKey: sharer } = useWallet();
  const addr = coin?.baseToken?.address || "";
  const sym = (coin?.baseToken?.symbol || "TOKEN").toUpperCase();
  const name = coin?.baseToken?.name || sym;
  const initialPair = coin?.pairAddress && coin.pairAddress !== addr ? coin.pairAddress : "";
  // Opening another coin never starts with the previous coin's pool: before, the first chart
  // requests of the new coin went to the old coin's pool and came back empty, delaying its chart
  const addrNowRef = useRef(addr);
  addrNowRef.current = addr;
  const resolvedPool = resolvedPoolState.addr === addr ? resolvedPoolState.pool : "";
  // an answer that belongs to a coin no longer open is dropped (bound to the coin it was made for)
  const setResolvedPool = useCallback((pool) => addrNowRef.current === addr && setResolvedPoolState({ addr, pool: String(pool || "") }), [addr]);
  // The last coin's pools stayed in memory when the page closed, and the next coin opened with one of them:
  // its chart asked for the wrong pool, and a coin on another chain never got one
  const intel = intelState?.addr === addr ? intelState : null;
  const activePool = resolvedPool || initialPair;
  // Solana, another chain's DEX coin (Ethereum, BSC, Base…), or an exchange-listed coin ("")
  const chain = coinChain(coin);
  const isSolana = chain === "solana";
  // Buying and selling (through Jupiter) for Solana coins with a mint address, and for
  // exchange-listed coins that have an official Solana version (CoinGecko's "solana" platform)
  // (or, for BTC/ETH/XRP…, their most-traded wrapped Solana version), plus where the real coin
  // trades on its own blockchain (the cross-chain box, LI.FI)
  const [cexMint, setCexMint] = useState("");
  const [cexWrapped, setCexWrapped] = useState(false);
  const [cexTarget, setCexTarget] = useState(null);
  const [cexLooked, setCexLooked] = useState(false); // the trade-route lookup has answered
  const coinPrice0 = Number(coin?.priceUsd || 0);
  useEffect(() => {
    setCexMint("");
    setCexWrapped(false);
    setCexTarget(null);
    setCexLooked(false);
    if (chain || !/^[a-z0-9-]{1,80}$/.test(addr)) return;
    let off = false;
    let tries = 0;
    const ask = () =>
      fetch(`/api/solana-mint?id=${addr}&sym=${encodeURIComponent(sym)}&price=${coinPrice0 || ""}`)
        .then((r) => r.json())
        .then(async (d) => {
          if (off) return;
          // The server couldn't reach Jupiter just now: after two tries the browser asks Jupiter
          // itself, with the same rule (wrappedPick.js), so BTC/ETH/XRP never lose their trade box.
          if (d?.pending && !d.mint && tries >= 2 && sym && coinPrice0 > 0) {
            try {
              const list = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(sym)}`).then((r) => (r.ok ? r.json() : null));
              const m = pickWrapped(list, sym, coinPrice0);
              if (m && !off) d = { ...d, mint: m, wrapped: true, pending: false };
            } catch {}
          }
          if (off) return;
          if (d?.pending && !d.mint && tries++ < 4) return setTimeout(ask, 4000);
          setCexLooked(true);
          if (d?.mint) {
            setCexMint(d.mint);
            setCexWrapped(Boolean(d.wrapped));
          }
          if (d?.native) {
            setCexTarget({ chain: d.native, token: NATIVE_TOKEN[d.native] || ZERO, symbol: sym });
          } else {
            const k = ["ethereum", "base", "binance-smart-chain", "arbitrum-one", "polygon-pos", "avalanche", "optimistic-ethereum"].find((c) => d?.platforms?.[c]);
            if (k) setCexTarget({ chain: k, token: d.platforms[k], symbol: sym });
          }
        })
        .catch(() => {});
    ask();
    return () => {
      off = true;
    };
  }, [addr, chain, sym, coinPrice0 > 0]);
  // Coins on another chain's DEX trade there (or from SOL) through the cross-chain box
  const xTarget = isSolana ? null : chain ? (lifiChainId(chain) ? { chain, token: addr, symbol: sym } : null) : cexTarget;
  // BTC, ETH, BNB…: the real coin on its own network comes first; the wrapped Solana version is
  // offered underneath on request, so nobody buys the wrapped one thinking it's the real coin.
  const realFirst = Boolean(xTarget && !chain && cexWrapped);
  const [showWrapped, setShowWrapped] = useState(false);
  const tradeBoxes = () => {
    const solBox = tradable ? <TradePanel mint={tradeMint} symbol={sym} priceUsd={price} solanaVersion={!isSolana} wrapped={cexWrapped} sideReq={sideReq} sellOnly={unsafe} /> : null;
    // a coin on another chain that failed its check: its box only sells (where the chain allows selling)
    const realBox = xTarget ? <CrossChainPanel target={xTarget} priceUsd={price} heading={chain ? "" : xTarget.chain === "solana" ? `Buy or sell ${sym} with ETH or BNB` : `Real ${sym} on its own network`} sideReq={sideReq} sellOnly={unsafe && !isSolana && Boolean(chain)} /> : null;
    // an exchange coin none of the partners can route: say so plainly instead of leaving the space empty
    if (!solBox && !realBox && !chain && cexLooked)
      return (
        <div id="pr-trade-box" className="rounded-2xl border border-emerald-900/60 bg-[#08130e] p-4 text-[12px] text-emerald-100/80 leading-relaxed">
          <p className="font-black text-white text-[13px] mb-1">Buying {sym} isn&apos;t possible here yet</p>
          <p>
            {sym} lives on its own blockchain, and none of our trading partners (Jupiter on Solana, LI.FI across networks) can deliver it right now. Its live
            price, chart and order book above are real; you can trade it on an exchange that lists it, or follow it with a price alert.
          </p>
        </div>
      );
    if (!realFirst) return <div id="pr-trade-box" className="space-y-4 scroll-mt-24">{solBox}{realBox}</div>;
    return (
      <div id="pr-trade-box" className="space-y-4 scroll-mt-24">
        {realBox}
        {solBox && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowWrapped((v) => !v)}
              className="w-full text-left text-[11px] font-bold text-emerald-200/80 bg-[#08130e] border border-emerald-900/60 rounded-xl px-3 py-2"
            >
              {showWrapped ? "▾" : "▸"} Or buy wrapped {sym} on Solana instead (a Solana token backed 1:1 by real {sym}, lands in your Solana wallet)
            </button>
            {showWrapped && <div id="pr-trade-wrapped" className="scroll-mt-24">{solBox}</div>}
          </div>
        )}
      </div>
    );
  };
  const tradeMint = isSolana ? addr : cexMint;
  const tradable = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(tradeMint) && tradeMint !== "So11111111111111111111111111111111111111112";
  // CoinDCX-style bar: green Buy / red Sell, always at the bottom of the coin page. It switches
  // the trade box's side and scrolls to it. Selling real BTC isn't possible (Bitcoin has no
  // wallet connection here), so Sell opens the wrapped BTC box, which can sell it.
  const [sideReq, setSideReq] = useState({ side: "buy", n: 0 });
  const tradeCheck = useTradeCheck(tradable ? tradeMint : "");
  const showBar = Boolean(xTarget || (tradable && tradeCheck !== "no"));
  // Sell only where this page can really sell: a Solana coin (or wrapped version), an EVM coin, or SOL itself (TRX / SUI are bought only)
  const canSellHere = Boolean((tradable && tradeCheck !== "no") || (xTarget && !PASTE_NET[xTarget.chain]));
  const pickSide = (side, extra = {}) => {
    const sellWrapped = side === "sell" && realFirst && xTarget?.chain === "bitcoin";
    if (sellWrapped) setShowWrapped(true);
    setSideReq((r) => ({ side, n: r.n + 1, ...extra }));
    setTimeout(() => {
      const el = document.getElementById(sellWrapped ? "pr-trade-wrapped" : "pr-trade-box");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };
  // Opened from Trade → Spot's Buy / Sell buttons: switch to that side once the trade box is ready
  const sideFromList = useRef("");
  useEffect(() => {
    const want = coin?.tradeSide;
    const key = `${addr}:${want}:${coin?.sellN || ""}`;
    if (!showBar || !want || sideFromList.current === key) return;
    sideFromList.current = key;
    // a trailing stop that went off asks for a market sale of its share of the holding
    const t = setTimeout(() => pickSide(want, coin?.sellPct > 0 ? { pct: coin.sellPct } : {}), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showBar, addr, coin?.tradeSide, coin?.sellN]);
  const [wide, setWide] = useState(false); // the side column sits next to the chart
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const mp = window.matchMedia("(max-width: 767px)");
    const on = () => {
      setWide(mq.matches);
      setPhone(mp.matches);
    };
    on();
    mq.addEventListener?.("change", on);
    mp.addEventListener?.("change", on);
    return () => {
      mq.removeEventListener?.("change", on);
      mp.removeEventListener?.("change", on);
    };
  }, []);
  // An exchange coin (Bitcoin, Ethereum, Kaspa…) gets the exchange screen: live order book, trades, depth, its price
  // on every exchange (CexTrade.js), laid out like Futures
  const cexId = !chain && addr && addr.length < 32 ? coin?.cgId || addr : "";
  const market = useCexMarket(cexId, sym, coin?.cex?.live || "", phone);
  const rate = useUsdInr();
  const [range, setRange] = useState(() => openRange((coin?.baseToken?.address || "").length >= 32 ? rowBorn(coin) : 0)); // the chosen period ("1d" = 24 hours)
  const otherChain = Boolean(chain) && !isSolana;
  const gtNet = gtNetworkOf(chain);
  const isWatched = watchlist.includes(addr);
  const useBinanceSource = !chain || Boolean(BINANCE_SOLANA_MINTS[addr]);
  // the table's real 24h line of this coin, drawn until the candles arrive
  const previewLine = useMemo(() => (addr ? lineOf(addr) : null), [addr]);

  useEffect(() => {
    if (!coin) return;
    // start from the table's live figure for this coin, when it has one
    const q = liveQuote(addr);
    lastTickRef.current = q ? { price: Number(q.priceUsd), t: q.t } : null;
    setLivePrice(Number(coin.priceUsd || 0));
    setLiveMcap(Number(coin.marketCap || coin.fdv || 0));
    setLiveH24(num(coin.priceChange?.h24));
    setResolvedPool(initialPair);
    pickedPool.current = false;
    setChartSource("");
    setChartCheck(null);
    setCandles([]);
    // every coin opens on its last 24 hours in 15-minute candles, a coin under 15 hours old on its last hour in
    // 1-minute candles (chartOpen.js: the same view the table's hover, the link and the chart robot fetch ahead)
    const bornAt = addr && addr.length >= 32 ? rowBorn(coin) : 0;
    setTf(openTf(bornAt));
    setEffectiveTf(openTf(bornAt));
    setRange(openRange(bornAt));
    pickedRange.current = false;
    setIntel(null);
    setPoolStats(null);
    setQuote(null);
    setExact(null);
  }, [coin, initialPair]);

  // Full-screen page: lock the page behind it, give its chart this browser's GeckoTerminal
  // allowance, and close on Escape
  useEffect(() => {
    if (!coin) return;
    setChartFocus(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => {
      setChartFocus(false);
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [coin, onClose]);

  useEffect(() => {
    setCandles([]);
    setLoadingChart(true);
    setEffectiveTf(tf);
  }, [tf]);

  // History (GeckoTerminal/pump.fun candles, a few seconds to a minute behind) is drawn up to the
  // live price the table and the header show, so the chart's last price is the same number
  const lastTickRef = useRef(null);
  const setHistoryCandles = useCallback((update) => {
    setCandles((prev) => {
      const next = typeof update === "function" ? update(prev) : update;
      const tk = lastTickRef.current;
      if (!tk || Date.now() - tk.t > 90000 || !Array.isArray(next) || next.length < 2) return next;
      const n = next.length;
      let step = Infinity;
      for (let i = Math.max(1, n - 6); i < n; i++) step = Math.min(step, next[i].time - next[i - 1].time);
      const tfKey = Object.keys(TF_SECONDS).find((k) => TF_SECONDS[k] === step);
      return tfKey ? applyLiveTickToCandles(next, tk.price, tfKey) : next;
    });
  }, []);
  useChartHistory({ coin, addr, sym, tf, activePool, isSolana, network: gtNet, useBinanceSource, setResolvedPool, setCandles: setHistoryCandles, setLoadingChart, setEffectiveTf, setSource: setChartSource, setCheck: setChartCheck });

  const onTick = useCallback(
    (tick) => {
      if (!tick) return;
      if (tick.quote) setQuote({ ...tick.quote, seenAt: Date.now() });
      if (tick.poolAddress && !resolvedPool) setResolvedPool(tick.poolAddress);
      if (tick.stats) setPoolStats(tick.stats);
      if (!tick.price) return;
      lastTickRef.current = { price: tick.price, t: Date.now() };
      setLivePrice(tick.price);
      if (tick.mcap > 0) setLiveMcap(tick.mcap);
      if (tick.h24 !== undefined && tick.h24 !== null) setLiveH24(Number(tick.h24));
      if (tick.exact) setExact({ liq: tick.liq ?? null, at: Date.now() });
      setCandles((prev) => applyLiveTickToCandles(prev, tick.price, effectiveTf, tick.volDelta || 0));
    },
    [effectiveTf, resolvedPool]
  );
  // Live updates follow where the candles really came from (Binance can be blocked in some countries)
  const binanceLive = useBinanceSource && chartSource === "binance";
  // an exchange coin Binance doesn't trade: its price on the exchange it trades on most
  const exLive = useBinanceSource && !isSolana && (chartSource.startsWith("ex:") || chartSource === "coingecko") ? coin?.cgId || addr : "";
  // Other chains: no live tick feed; the real candles refresh every 20s
  useLiveCandleStream({ addr: coin && !otherChain ? addr : "", symbol: sym, pair: binanceLive ? `${BINANCE_SOLANA_MINTS[addr] || sym}USDT` : activePool, isSolana: !binanceLive && isSolana, cexId: exLive, onTick });

  // On-chain safety, holders and every pool (refreshed each minute)
  useEffect(() => {
    if (!coin || !isSolana) return;
    let dead = false;
    const load = async () => {
      setIntelLoading(true);
      try {
        const r = await fetch(`/api/analyzer?mint=${addr}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (!dead && d) setIntel({ ...d, addr });
      } catch {}
      if (!dead) setIntelLoading(false);
    };
    load();
    const id = setInterval(load, 60000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [coin, addr, isSolana]);

  // Chart the coin's deepest pool (where its price is really set), unless the visitor picked one
  useEffect(() => {
    if (pickedPool.current || binanceLive) return;
    const list = (intel?.pools || []).filter((p) => p.pair && p.liquidityUsd > 0);
    const deepest = list[0];
    if (!deepest || deepest.pair === activePool) return;
    const current = list.find((p) => p.pair === activePool);
    if (!current || deepest.liquidityUsd > current.liquidityUsd * 1.5) setResolvedPool(deepest.pair);
  }, [intel, activePool, binanceLive]);

  // A different pool's candles never mix with the previous pool's
  const shownPool = useRef("");
  useEffect(() => {
    if (binanceLive) return;
    if (shownPool.current && shownPool.current !== activePool) setCandles([]);
    shownPool.current = activePool;
  }, [activePool, binanceLive]);

  const clean = useMemo(() => cleanCandles(candles), [candles]);
  // exchange coins: scrolling back loads older real candles, as far as the exchange has them
  const [allCandles, needOlder] = useOlderCandles({ id: cexId, sym, tf: effectiveTf, source: chartSource, candles });

  // A coin opened by its link before any list knew its age (a launch seconds old): its real candles tell. When the
  // first one is under 15 hours old, the chart moves to the young coins' view (last hour, 1-minute candles) once.
  useEffect(() => {
    if (pickedRange.current || range !== "1d" || !candles.length || !addr || addr.length < 32 || rowBorn(coin)) return;
    const first = Number(candles[0]?.time) * 1000;
    if (!(first > 0) || Date.now() - first > YOUNG_MS) return;
    pickedRange.current = true;
    setCandles([]);
    setLoadingChart(true);
    setRange("1hr");
    setTf("1m");
    setEffectiveTf("1m");
  }, [candles, range, addr, coin]);

  if (!coin) return null;

  // Price: the live feed, else the close of the latest real candle (some pools have no
  // DexScreener price, but their trades still produce candles)
  const price = livePrice > 0 ? livePrice : clean.at(-1)?.close || 0;
  const supply = intel?.safety?.supply > 0 ? intel.safety.supply : null;

  const pools = intel?.pools || [];
  const main = pools.find((p) => p.pair === activePool) || pools[0] || null;
  // On its bonding curve with the exact on-chain price: the % changes are the pool's own, re-based by
  // the price robot to that price (DexScreener measures them from its own, sometimes older, price)
  const exactFresh = Boolean(exact && Date.now() - exact.at < 30000);
  const robotPc = exactFresh && quote?.src === "curve" && quote.pc ? Object.fromEntries(Object.entries(quote.pc).filter(([, v]) => v != null)) : {};
  const pc = { ...(coin.priceChange || {}), ...(main?.priceChange || {}), ...robotPc };
  // 24h / 1h: from the reference prices the price robot checked against the coin's real history
  // (where the price was 24h / 1h ago, or a young coin's first trade), at the price shown here
  const quoteFresh = isSolana && !useBinanceSource && quote && Date.now() - (quote.at || 0) < 20000;
  const checkedPc = (k) => {
    if (!quoteFresh) return undefined;
    const st = quote.pcStatus?.[k];
    if (st === "wrong") return null; // no source matches the coin's real history
    const b = num(quote.pcBase?.[k]);
    if ((st === "verified" || st === "history" || (k === "h24" && st === "single")) && b > 0 && price > 0) return Number(((price / b - 1) * 100).toFixed(2));
    return undefined;
  };
  const c24 = checkedPc("h24");
  const c1 = checkedPc("h1");
  const changes = [
    { k: "5M", v: num(pc.m5) },
    { k: "1H", v: c1 !== undefined ? c1 : num(pc.h1) },
    { k: "6H", v: num(pc.h6) },
    { k: "24H", v: c24 !== undefined ? c24 : liveH24 != null ? liveH24 : num(pc.h24) },
  ];
  // Only real, positive figures count; anything else is "unknown" and its box is hidden
  const pos = (...vals) => {
    for (const v of vals) if (num(v) > 0) return num(v);
    return null;
  };
  const onCurve = exactFresh || main?.dex === "pumpfun" || coin.onCurve === true || coin.dexId === "pumpfun";
  // a curve's liquidity: the real SOL it holds x 2 (none: the "Bonding curve" box shows instead)
  const liq = exactFresh && exact.liq != null ? pos(exact.liq) : pos(main?.liquidityUsd, poolStats?.liq, coin.liquidity?.usd);
  const vol24 = pos(main?.volume?.h24, poolStats?.vol24, coin.volume?.h24);
  const fdv = pos(main?.fdv, coin.fdv);
  // Market cap: a source's figure, else real price × the on-chain supply
  const mcap = pos(liveMcap, main?.marketCap, coin.marketCap, price > 0 && supply ? price * supply : null);
  const totalLiq = pos(pools.reduce((s, p) => s + (p.liquidityUsd || 0), 0));
  const totalVol = pos(pools.reduce((s, p) => s + (num(p.volume?.h24) || 0), 0));
  const created = pools.length ? Math.min(...pools.map((p) => toMs(p.createdAt) || Infinity)) : toMs(coin.pairCreatedAt || coin.createdAt);
  const createdMs = Number.isFinite(created) ? created : null;
  const supplyMultiplier = supply || (price > 0 && liveMcap > 0 ? liveMcap / price : 0);
  const tfLabel = (id) => (TIMEFRAMES.find((t) => t.id === id) || {}).label || id;

  const tx = main?.txns || coin.txns || {};
  const allWindows = ["m5", "h1", "h6", "h24"].map((w) => {
    const b = num(tx[w]?.buys), s = num(tx[w]?.sells);
    return { key: w, w: w.toUpperCase(), buys: b, sells: s, vol: pos(main?.volume?.[w], coin.volume?.[w]) };
  });
  const windows = allWindows.filter((w) => (w.buys || 0) + (w.sells || 0) > 0);
  const day = allWindows[3];
  // A % change is shown only when the source has one, and a 0% only when trades happened then
  // (DexScreener reports 0% for windows it has no data for, e.g. bonding-curve coins)
  const tradedIn = (key) => {
    const w = allWindows.find((x) => x.key === key);
    return w && (w.buys || 0) + (w.sells || 0) > 0;
  };
  const shownChanges = changes.filter((c, i) => c.v != null && (c.v !== 0 || tradedIn(["m5", "h1", "h6", "h24"][i])));

  const qualityInput = { ...coin, priceUsd: price || coin.priceUsd, liquidity: { usd: liq }, marketCap: mcap, volume: { h24: vol24 }, priceChange: { h24: changes[3].v }, createdAt: createdMs };
  // The listing check needs a known liquidity figure (or a bonding curve) to say anything
  const warn = isSolana && (liq || onCurve) ? fakeReason(qualityInput) : null;

  const safety = intel?.safety;
  // Show only checks with a real answer; liquidity doesn't apply to bonding-curve coins
  const shownChecks = (safety?.checks || []).filter((c) => c.ok !== null && !((onCurve || !liq) && c.label.startsWith("Liquidity")));
  const known = shownChecks;
  const passed = known.filter((c) => c.ok).length;
  const safetyText = safety && known.length ? `${passed}/${known.length} passed` : null;
  const safetyCls = !safety ? "text-white" : passed === known.length ? "text-emerald-400" : passed >= known.length - 1 ? "text-amber-300" : "text-red-400";
  const walletSet = new Set(safety?.walletOwners || []);
  const poolPairs = new Set(pools.map((p) => p.pair));
  const poolDex = new Map(pools.map((p) => [p.pair, p.dex]));

  const copy = (text, key) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(""), 1600);
  };
  const share = () => {
    // A connected wallet's shared links pay it part of the site fee on the trades they bring
    const url = typeof window !== "undefined" ? refLink(sharer?.toBase58(), otherChain ? { coin: addr, chain } : { coin: addr }) : "";
    const text = `$${sym} on CreateCrypto: ${formatExactPrice(price)} (${pct(changes[3].v)} 24h)`;
    if (navigator.share) navigator.share({ title: name, text, url }).catch(() => {});
    else copy(`${text} ${url}`, "share");
  };

  // "View on Chart Lab": the Pro Hub's Chart Lab opens on this coin and candle size
  const openLab = () => {
    window.__prOpenLab = { coin, tf: effectiveTf, at: Date.now() };
    try { localStorage.setItem("pr_hub_tab", "lab"); } catch {}
    window.dispatchEvent(new CustomEvent("pr:goto", { detail: "home" }));
    window.dispatchEvent(new CustomEvent("pr:lab"));
  };

  // Every coin: every button is a stretch of time (the last 1 minute … 1 year), drawn with candles small enough to fill
  // it; the candle size in use is written at the end of the row. Second candles come only from Binance, so most DEX
  // coins start at "1 hour".
  const secsOk = chartSource === "binance" || ["binance", "bn"].includes(coin?.cex?.live || "");
  const sizeRow = (
    <div className="order-last w-full flex items-center gap-1 overflow-x-auto no-scrollbar">
      {Object.entries(CEX_RANGES)
        .filter(([id, r]) => !r.sec || secsOk || range === id)
        .map(([id, r]) => (
          <button key={id} type="button" aria-pressed={range === id} title={`The last ${r.label}, in ${CANDLE_WORDS[r.tf] || r.tf} candles`} onClick={() => {
            // another candle size: the old candles go at once, so the chart is never fitted to them for the new period
            if (r.tf !== tf) {
              setCandles([]);
              setLoadingChart(true);
              setEffectiveTf(r.tf);
            }
            pickedRange.current = true;
            setRange(id);
            setTf(r.tf);
          }} className={`px-1.5 py-0.5 rounded-md text-[11.5px] font-black whitespace-nowrap border ${range === id ? "bg-emerald-500 text-black border-emerald-500" : "border-transparent text-emerald-200/60 hover:text-white"}`}>{r.label}</button>
        ))}
      {candles.length > 0 && <span className="ml-auto pl-2 shrink-0 text-[10.5px] font-bold text-emerald-200/45 whitespace-nowrap">{CANDLE_WORDS[effectiveTf] || effectiveTf} candles</span>}
    </div>
  );

  const chartCard = (
            <section className="bg-[#06100b] border border-emerald-900/60 rounded-2xl p-2 sm:p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {sizeRow}
                {chartSource === "binance" && (
                <div className="flex items-center gap-1 text-[11px] font-bold mr-auto">
                  {[["pro", "Chart"], ["binance", "TradingView"]].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setChartView(id)}
                      className={`px-2 py-1 rounded-md border transition ${chartView === id ? "bg-amber-400/15 border-amber-400/60 text-amber-200" : "border-emerald-900/50 text-emerald-200/70 hover:text-white"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
                {chartSource !== "binance" && <CheckedChip check={chartCheck} />}
                <span className="text-[10px] font-mono text-emerald-400/80 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> Live
                </span>
                <button
                  type="button"
                  onClick={openLab}
                  aria-label="View on Chart Lab"
                  className="group relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-900/60 bg-[#040a07] text-emerald-300 hover:text-white hover:border-emerald-400 transition"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span className="pointer-events-none absolute right-0 top-full z-30 mt-1.5 whitespace-nowrap rounded-md border border-emerald-500/40 bg-[#06100b] px-2 py-1 text-[10.5px] font-bold text-emerald-100 opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    View on Chart Lab
                  </span>
                </button>
              </div>
              {effectiveTf !== tf && candles.length > 0 && (
                <div className="text-[10px] font-mono text-amber-300/80">
                  {chartSource === "coingecko"
                    ? `CoinGecko gives ${tfLabel(effectiveTf)} candles for this range. Showing its real ${tfLabel(effectiveTf)} candles.`
                    : /^\d+s$/.test(tf) && effectiveTf === "1m"
                      ? "No second-by-second candles came for this coin here. Showing its real 1-minute candles."
                      : `Not enough ${tfLabel(tf)} history yet. Showing real ${tfLabel(effectiveTf)} candles.`}
                </div>
              )}
              {chartSource === "binance" && chartView === "binance" ? (
                <BinanceTVChart pair={`${BINANCE_SOLANA_MINTS[addr] || sym}USDT`} tf={tf} />
              ) : (
              <AnalyzerChart title={`$${sym}`} onPriceMenu={tradable && !realFirst ? {
                  buy: !unsafe,
                  sell: true,
                  go: (side, usd) => {
                    setSideReq((r) => ({ side, n: r.n + 1, limitUsd: usd }));
                    setTimeout(() => document.getElementById("pr-trade-box")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
                  },
                } : null} onAlertAt={onAddAlert ? (target) => {
                  if (!(target > 0)) return;
                  if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => {});
                  onAddAlert({ id: `${addr}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, addr, chain: chain || "", img: coin?.info?.imageUrl || "", symbol: sym, target, direction: target >= price ? "above" : "below", triggered: false });
                } : undefined} storageKey={`${chain || "solana"}:${addr}`} key={`${addr}:${range}`} candles={allCandles} onNeedOlder={needOlder} visibleSecs={range ? CEX_RANGES[range].secs : 0} height={cexId ? (phone ? 340 : 540) : 420} loading={loadingChart} previewLine={previewLine} supplyMultiplier={supplyMultiplier} intervalSec={TF_SECONDS[effectiveTf] || 60} emptyText={isSolana ? "" : otherChain ? (gtNet ? "No real candles for this pool yet. They load on the next refresh (20s)." : "Charts for this chain are not available yet.") : "Waiting for real candles from Binance or CoinGecko. They load on the next refresh (20s)."} />
              )}
              {(onAddAlert || (tradable && !realFirst)) && !(chartSource === "binance" && chartView === "binance") && (
                <p className="mt-1.5 text-[10.5px] text-gray-500">
                  Tip: right-click the chart (long-press on a phone) at a price to {tradable && !realFirst ? "buy the dip, take profit or " : ""}set an alert there.
                </p>
              )}
            </section>
  );


  return (
    <div className={`fixed inset-0 z-50 bg-[#020604] overflow-y-auto ${showBar ? "pb-20" : ""}`} role="dialog" aria-label={`${name} analyzer`}>
      {/* Header */}
      <header className="relative lg:sticky top-0 z-20 bg-[#020604] border-b border-emerald-900/60">
        <div className="max-w-[1600px] mx-auto px-2 sm:px-5 py-2 sm:py-2.5 flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1.5 sm:gap-y-2">
          <button type="button" onClick={onClose} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#06100b] border border-emerald-900/70 text-emerald-200 hover:text-white text-xs font-bold">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            <TokenLogo src={coin.info?.imageUrl} mint={addr} symbol={sym} sizeClass="w-10 h-10 rounded-xl text-sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-white truncate max-w-[220px]">{name}</h1>
                <span className="text-xs font-mono text-emerald-300/80">${sym}</span>
                <button type="button" onClick={() => onToggleWatch?.(addr)} title="Watchlist" className="p-1 rounded-lg bg-[#06100b] border border-emerald-900/70">
                  <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-yellow-400 text-yellow-400" : "text-gray-400"}`} />
                </button>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono text-emerald-200/50">
                {otherChain && <span className="px-1 rounded border border-sky-500/50 text-sky-300">{chainLabel(chain)}</span>}
                {(main?.dex || (otherChain && coin.dexId)) && <span className="uppercase">{main?.dex || coin.dexId}</span>}
                {chartSource === "binance" && <span className="text-amber-300">Binance feed</span>}
                {chartSource === "coingecko" && <span className="text-amber-300">CoinGecko feed</span>}
                {chartSource.startsWith("ex:") && <span className="text-amber-300">{chartSource.slice(3)} feed</span>}
              </div>
            </div>
          </div>
          <div className="flex items-baseline gap-2 font-mono">
            <span className="text-lg sm:text-2xl font-black text-white">{price > 0 ? formatExactPrice(price) : "—"}</span>
            {changes[3].v != null && <span className={`text-sm font-black ${pctColor(changes[3].v)}`}>{pct(changes[3].v)}</span>}
            {isSolana && <PriceChip quote={quote} exactAt={exactFresh ? exact.at : 0} price={price} />}
          </div>
          <div className={cexId ? "hidden" : "flex gap-1.5"}>
            {shownChanges.map((c) => (
              <div key={c.k} className="px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-lg bg-[#06100b] border border-emerald-900/50 text-center">
                <div className="text-[9px] text-emerald-200/45 font-bold">{c.k}</div>
                <div className={`text-[11px] font-black font-mono ${pctColor(c.v)}`}>{pct(c.v)}</div>
              </div>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            {(isSolana || otherChain) && (
              <button type="button" onClick={() => copy(addr, "ca")} title="Copy contract address" className="inline-flex items-center gap-1 p-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-[#06100b] border border-emerald-800/80 text-emerald-300 text-[11px] font-bold font-mono">
                {copied === "ca" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copied === "ca" ? "Copied" : short(addr)}</span>
              </button>
            )}
            <button type="button" onClick={share} title="Share" className="p-2 rounded-lg bg-[#06100b] border border-emerald-900/70 text-emerald-200 hover:text-white">
              {copied === "share" ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>
      {unsafe && (
        <div className="max-w-[1600px] mx-auto px-2 sm:px-5 pt-2">
          <div className="rounded-xl border border-red-500/60 bg-red-500/10 px-3 py-2 text-[12.5px] text-red-100 flex items-start gap-2">
            <span className="font-black text-red-300 shrink-0">Hidden from CreateCrypto:</span>
            <span>{coinCheck.why}. Buying is turned off. If you already hold it, you can still try to sell.</span>
          </div>
        </div>
      )}

      <main className="max-w-[1600px] mx-auto px-2 sm:px-5 py-3 sm:py-4 space-y-3 sm:space-y-4">
        {warn && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/40 text-red-200 text-xs">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span><b>Caution:</b> {warn}. The market cap shown may not be sellable at this price.</span>
          </div>
        )}

        {cexId ? (
          <>
            <CexStrip coin={coin} market={market} price={price} h1={changes[1].v} h24={changes[3].v} rate={rate} />
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_300px_360px] gap-2 items-start">
              <div className="min-w-0 md:col-span-2 xl:col-span-1">{chartCard}</div>
              <CexBook market={market} sym={sym} price={price} phone={phone} rows={phone ? 9 : wide ? 15 : 12} />
              <div className="space-y-2 min-w-0 xl:row-span-2">
                {tradeBoxes()}
                <FuturesCard futures={market.info?.futures} sym={sym} />
                <ChartAlertsCard addr={addr} chain={chain} img={coin?.info?.imageUrl} sym={sym} livePrice={price} alerts={alerts} onAddAlert={onAddAlert} onDeleteAlert={onDeleteAlert} />
              </div>
              <div className="min-w-0 md:col-span-2">
                <CexInfo coin={coin} id={cexId} market={market} price={price} rate={rate} />
              </div>
            </div>
          </>
        ) : (
          <>
        <div className="grid grid-flow-col auto-cols-fr sm:grid-flow-row sm:grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-1 sm:gap-2">
          {[
            mcap && { label: "Market cap", short: "MCap", value: money(mcap) },
            liq ? { label: "Liquidity", short: "Liq", value: money(liq), sub: pools.length > 1 && totalLiq ? `${money(totalLiq)} all pools` : null } : onCurve ? { label: "Market", short: "Market", value: "Bonding curve", shortValue: "Curve", sub: "launchpad curve, not yet graduated", cls: "text-lime-300" } : null,
            vol24 && { label: "Volume 24h", short: "Vol 24h", value: money(vol24), sub: pools.length > 1 && totalVol && totalVol > vol24 ? `${money(totalVol)} all pools` : null },
            (day.buys || 0) + (day.sells || 0) > 0 && { label: "Txns 24h", short: "Txns", value: (day.buys + day.sells).toLocaleString(), sub: `${day.buys.toLocaleString()} buys` },
            safety?.top10Pct != null && { label: "Top-10 holders", phoneHide: true, value: safety.top10Pct.toFixed(1) + "%", cls: safety.top10Pct > 30 ? "text-amber-300" : "text-white" },
            createdMs && { label: "Age", value: ageText(createdMs) },
          ]
            .filter(Boolean)
            .map((st) => (
              <Stat key={st.label} label={st.label} short={st.short} shortValue={st.shortValue} phoneHide={st.phoneHide} value={st.value} sub={st.sub} cls={st.cls} />
            ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4">
          {/* Left: chart + trades */}
          <div className="space-y-4 min-w-0">
            {chartCard}

            {!wide && tradeBoxes()}
            <LiveTradesList mint={addr} pair={activePool} symbol={sym} isSolana={isSolana} network={otherChain ? gtNet : ""} chain={chain} />
            <CoinCallouts addr={addr} chain={chain || "solana"} sym={sym} price={price} isSolana={isSolana} me={sharer?.toBase58() || ""} />
          </div>

          {/* Right: real-data panels */}
          <div className="space-y-4">
            {wide && tradeBoxes()}
            {windows.length > 0 && (
            <Card icon={Activity} title="Buy / sell pressure" right={<span className="text-[9px] text-emerald-200/40 font-mono">DexScreener · main pool</span>}>
              {(
                <div className="space-y-2">
                  {windows.map((w) => {
                    const t = (w.buys || 0) + (w.sells || 0);
                    const bp = t ? (w.buys / t) * 100 : 50;
                    return (
                      <div key={w.w}>
                        <div className="flex justify-between text-[10px] font-mono mb-0.5">
                          <span className="text-emerald-200/60 font-bold w-8">{w.w}</span>
                          <span className="text-emerald-400">{w.buys ?? "—"} buys</span>
                          <span className="text-red-400">{w.sells ?? "—"} sells</span>
                          <span className="text-emerald-200/60 w-16 text-right">{w.vol ? money(w.vol) : ""}</span>
                        </div>
                        <div className="h-2 rounded-full overflow-hidden bg-red-500/70">
                          <div className="h-full bg-emerald-500" style={{ width: `${t ? bp : 0}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
            )}

            {isSolana && (!intel || known.length > 0) && (
            <Card icon={safety && passed === known.length ? ShieldCheck : ShieldAlert} title="On-chain safety" right={!intel ? <RefreshCw className="w-3 h-3 animate-spin text-emerald-400" /> : <span className={`text-xs font-black ${safetyCls}`}>{safetyText}</span>}>
              {!safety ? (
                <p className="text-xs text-emerald-200/60">Reading the token from Solana…</p>
              ) : (
                <ul className="space-y-1.5">
                  {shownChecks.map((c) => (
                    <li key={c.label} className="flex items-start gap-2 text-[11px]">
                      <span className={`mt-0.5 w-4 h-4 shrink-0 rounded-full flex items-center justify-center text-[10px] font-black ${c.ok === true ? "bg-emerald-500/20 text-emerald-400" : c.ok === false ? "bg-red-500/20 text-red-400" : "bg-gray-500/20 text-gray-400"}`}>
                        {c.ok === true ? "✓" : c.ok === false ? "!" : "?"}
                      </span>
                      <div>
                        <div className="text-white font-bold">{c.label}</div>
                        <div className="text-emerald-200/50">{c.detail}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            )}

            {isSolana && <SupplyBox mint={addr} />}

            {isSolana && (!intel || safety?.holders?.length > 0) && (
              <Card icon={Users} title="Top holders" right={safety?.supply ? <span className="text-[9px] text-emerald-200/40 font-mono">supply {Number(safety.supply).toLocaleString(undefined, { maximumFractionDigits: 0 })}</span> : null}>
                {!safety?.holders?.length ? (
                  <p className="text-xs text-emerald-200/60">Loading holders…</p>
                ) : (
                  <div className="space-y-1">
                    {safety.holders.slice(0, 12).map((h, i) => {
                      const isPool = poolPairs.has(h.owner) || !walletSet.has(h.owner);
                      return (
                        <div key={h.account} className="text-[10px] font-mono">
                          <div className="flex justify-between">
                            <CopyText value={h.owner || h.account} title={`Copy wallet address ${h.owner || h.account}`} className="text-emerald-200/80 hover:text-white min-w-0 truncate">
                              {i + 1}.{" "}
                              {h.name ? (
                                // the name the wallet's owner gave it in public: their pump.fun profile, or their .sol name
                                <>
                                  <b className="font-sans text-white" title={h.nameSrc === "sns" ? "Its .sol name (Solana Name Service)" : "Its pump.fun profile name"}>
                                    {h.nameSrc === "sns" ? h.name : `@${h.name}`}
                                  </b>{" "}
                                  <span className="text-emerald-200/40">{short(h.owner || h.account)}</span>
                                </>
                              ) : (
                                short(h.owner || h.account)
                              )}
                              {isPool && (
                                <span className="ml-1 px-1 rounded bg-sky-500/20 text-sky-300">
                                  {poolDex.get(h.owner) ? `${DEX_NAMES[poolDex.get(h.owner)] || poolDex.get(h.owner)} pool` : "pool/program"}
                                </span>
                              )}
                            </CopyText>
                            <span className="text-white">{h.pct.toFixed(2)}%</span>
                          </div>
                          <div className="h-1 rounded-full bg-[#030806] overflow-hidden">
                            <div className={isPool ? "h-full bg-sky-500/70" : h.pct > 5 ? "h-full bg-red-500/80" : "h-full bg-emerald-500/80"} style={{ width: `${Math.min(100, h.pct)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}

            <ChartAlertsCard addr={addr} chain={chain} img={coin?.info?.imageUrl} sym={sym} livePrice={price} alerts={alerts} onAddAlert={onAddAlert} onDeleteAlert={onDeleteAlert} />

            <CoinPosts addr={addr} chain={chain} sym={sym} />

            {main?.info?.socials?.length || main?.info?.websites?.length ? (
              <Card icon={ExternalLink} title="Links">
                <div className="flex flex-wrap gap-1.5">
                  {[...(main.info.websites || []).map((w) => ({ label: w.label || "Website", url: w.url })), ...(main.info.socials || []).map((s) => ({ label: s.type, url: s.url }))]
                    .filter((l) => /^https?:\/\//.test(l.url || ""))
                    .map((l) => (
                      <CopyText key={l.url} value={l.url} title={`Copy ${l.url}`} className="px-2 py-1 rounded-lg bg-[#030806] border border-emerald-900/60 text-[10px] font-bold text-emerald-200 hover:text-white capitalize">
                        {l.label}
                      </CopyText>
                    ))}
                </div>
              </Card>
            ) : null}
          </div>
        </div>
          </>
        )}
      </main>

      {showBar && (
        // Fixed to the bottom, but only as wide as the trade column (the right column on wide
        // screens, the page column on narrower ones)
        <div className="fixed bottom-0 inset-x-0 z-[60] pointer-events-none">
          <div className={`max-w-[1600px] mx-auto sm:px-5 xl:grid ${cexId ? "xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-2" : "xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-4"}`}>
            <div className="xl:col-start-2 pointer-events-auto flex items-center gap-2 bg-[#020604] border-t sm:border sm:border-b-0 border-emerald-900/70 sm:rounded-t-xl px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            {!unsafe && <button
              type="button"
              onClick={() => pickSide("buy")}
              style={{ backgroundColor: "#16c784" }}
              className={`flex-1 py-3 rounded-xl text-black text-sm font-black uppercase tracking-wide hover:brightness-110 active:scale-[0.98] transition ${sideReq.side === "buy" && sideReq.n ? "ring-2 ring-white/70" : ""}`}
            >
              Buy
            </button>}
            {canSellHere && <button
              type="button"
              onClick={() => pickSide("sell")}
              style={{ backgroundColor: "#ea3943" }}
              className={`flex-1 py-3 rounded-xl text-white text-sm font-black uppercase tracking-wide hover:brightness-110 active:scale-[0.98] transition ${sideReq.side === "sell" ? "ring-2 ring-white/70" : ""}`}
            >
              Sell
            </button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
