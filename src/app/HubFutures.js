"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Wallet, ShieldAlert, Zap, ArrowDownToLine, ArrowUpFromLine, X, Check, Loader2, Info, LogOut, Star, Pencil, Smartphone, Calculator, PlusCircle } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import { formatExactPrice } from "./chartHelpers";
import { evmWallets, evmConnect, ensureChain } from "./lifi";
import { evmDisconnect } from "./walletConnect";
import { useUsdInr, inr } from "./fx";
import {
  HL_WS, HL_FEE_ON, HL_FEE_PCT, siteFeeTenths, cdcxPct, HL_REFERRAL_CODE, HL_TAKER_PCT, HL_MAKER_PCT, hlUserFees, hlReferral, setReferrer, HL_INTERVALS, MIN_DEPOSIT, MIN_ORDER_USD, ARB_CHAIN,
  hlMarkets, hlCandles, hlBook, hlWalletView, hlFills, hlRecentTrades, hlOrderHistory, hlFundingHistory, hlLedger,
  moveUsdc, HL_GROUPS, XYZ_DEX, savedAgent, forgetAgent, agentActive, enableAgent,
  builderReady, builderApproved, approveBuilder, withdrawUsdc, setLeverage, placeOrder, placeStopOrder, updateIsolatedMargin, setPositionTpsl, closePositions, marketPrice, cancelOrder, cancelOrders,
  estLiqPrice, arbUsdcBalance, depositTx, roundSz, plainHl,
} from "./hyperliquid";

// Futures (perpetuals) through Hyperliquid, from the visitor's own wallet. Every figure is Hyperliquid's own:
// prices, candles, order book, trades, funding, open interest, positions, liquidation prices and fills.
const LONG = "#16c784", SHORT = "#ea3943";
const usd = (n, d = 2) => (n == null || !Number.isFinite(n) ? "—" : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e4 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(d)}`);
const signedUsd = (n) => (Number.isFinite(n) ? `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}` : "—");
const pct = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`);
const px = (v) => (v > 0 ? formatExactPrice(v) : "—");
const num = (v) => Number(String(v || "").replace(/,/g, "")) || 0;
const WALLET_KEY = "pr_hl_wallet_v1";
const FAV_KEY = "pr_hl_fav_v1";
const tk = (c) => String(c || "").replace(/^[^:]+:/, ""); // "xyz:GOLD" → "GOLD"

// Market icons are Hyperliquid's own (app.hyperliquid.xyz/coins/<coin>.svg covers crypto, gold, oil, stocks, indices and forex).
// Tried straight from Hyperliquid, then through our logo proxy; "kPEPE"-style markets (1,000 units) use the coin's icon; else a letter.
const HL_ICON = "https://app.hyperliquid.xyz/coins/";
const LOGO_DEAD = new Set();
function hlLogoUrls(coin) {
  const names = [coin];
  if (/^k[A-Z]/.test(coin)) names.push(coin.slice(1));
  const out = [];
  for (const n of names) {
    const u = `${HL_ICON}${encodeURIComponent(n).replace(/%3A/g, ":")}.svg`;
    out.push(u, `/api/logo-proxy?url=${encodeURIComponent(u)}`);
  }
  return out.filter((u) => !LOGO_DEAD.has(u));
}
function HlLogo({ coin, size = 20 }) {
  const urls = useMemo(() => hlLogoUrls(String(coin || "")), [coin]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [coin]);
  const style = { width: size, height: size };
  if (i >= urls.length) {
    return (
      <span style={{ ...style, fontSize: Math.round(size * 0.45) }} className="shrink-0 inline-grid place-items-center rounded-full bg-emerald-500/15 text-emerald-200 font-black">
        {tk(coin).replace(/^k(?=[A-Z])/, "").slice(0, 1)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={urls[i]}
      alt=""
      loading="lazy"
      decoding="async"
      // a light circle behind every icon: several of Hyperliquid's (ETH, XRP, NEAR…) are dark grey and vanish on the dark theme
      style={{ ...style, background: "#eef3f1", padding: Math.max(1, Math.round(size * 0.06)) }}
      className="shrink-0 rounded-full object-contain"
      onError={() => {
        LOGO_DEAD.add(urls[i]);
        setI((n) => n + 1);
      }}
    />
  );
}
const GROUP_FIRST = { crypto: "BTC", metals: "xyz:GOLD", energy: "xyz:CL", indices: "xyz:SP500" }; // otherwise the busiest
const POOL_LABEL = { "": "Crypto", [XYZ_DEX]: "Gold & stocks", spot: "Spot" };
const SORTS = [
  ["vol", "Volume"],
  ["up", "Gainers"],
  ["down", "Losers"],
  ["oi", "Open interest"],
  ["fund", "Funding"],
];
const KINDS = [
  ["market", "Market"],
  ["limit", "Limit"],
  ["stopMarket", "Stop market"],
  ["stopLimit", "Stop limit"],
];
const isStop = (k) => k === "stopMarket" || k === "stopLimit";
// Order book grouping: Hyperliquid's nSigFigs (5 = finest step it can group to) or every level (null)
const GROUPS = [null, 5, 4, 3, 2];
const groupStep = (mid, n) => (n && mid > 0 ? 10 ** (Math.floor(Math.log10(mid)) - n + 1) : 0);
const stepLabel = (v) => (!v ? "Exact" : v >= 1 ? `$${v.toLocaleString("en-US")}` : `$${Number(v.toPrecision(1))}`);
const levChips = (max) => {
  const l = [1, 2, 3, 5, 10, 20, 25, 40, 50].filter((x) => x <= max);
  if (!l.includes(max)) l.push(max);
  return l.slice(-6);
};
const TABS_KEY = "pr_hl_tabs_v1";
// Period buttons under the chart: each shows that stretch of real candles at a timeframe that suits it
const RANGES = { "1d": ["15m", 96], "7d": ["1h", 168], "1m": ["4h", 180], "3m": ["1d", 90], "1y": ["1d", 365] };
// The visitor's local time and UTC offset, like an exchange's chart footer
function ChartClock() {
  const [t, setT] = useState(null);
  useEffect(() => {
    setT(new Date());
    const id = setInterval(() => setT(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!t) return null;
  const off = -t.getTimezoneOffset();
  const tz = `UTC${off >= 0 ? "+" : "−"}${Math.floor(Math.abs(off) / 60)}${Math.abs(off) % 60 ? `:${String(Math.abs(off) % 60).padStart(2, "0")}` : ""}`;
  return <span className="font-mono text-[11px] text-emerald-100/60">{t.toLocaleTimeString([], { hour12: false })} {tz}</span>;
}
// Indian short form for rupee totals: ₹2.4K, ₹3.1L (lakh), ₹1.2Cr (crore)
const inrShort = (v) => {
  const a = Math.abs(v);
  if (!(a > 0)) return "₹0";
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)}Cr`;
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(2)}L`;
  if (a >= 1e3) return `₹${(v / 1e3).toFixed(1)}K`;
  return `₹${v.toFixed(0)}`;
};
// What each Hyperliquid ledger entry means for this account, in plain words, and its signed USDC amount
function ledgerRow(d, me) {
  const n = (x) => Number(x || 0);
  switch (d?.type) {
    case "deposit": return { what: "Deposit (from Arbitrum)", amt: n(d.usdc) };
    case "withdraw": return { what: "Withdrawal (to Arbitrum)", amt: -n(d.usdc), fee: n(d.fee) };
    case "accountClassTransfer": return { what: d.toPerp ? "Spot → Futures" : "Futures → Spot", amt: d.toPerp ? n(d.usdc) : -n(d.usdc) };
    case "send": {
      const val = n(d.usdcValue || d.amount), out = String(d.user || "").toLowerCase() === me;
      if (String(d.user || "").toLowerCase() === String(d.destination || "").toLowerCase()) return { what: `Moved between balances${d.sourceDex || d.destinationDex ? ` (${d.sourceDex || "crypto"} → ${d.destinationDex || "crypto"})` : ""}`, amt: 0, moved: val };
      return out ? { what: `Sent to ${String(d.destination).slice(0, 6)}…${String(d.destination).slice(-4)}`, amt: -val, fee: n(d.fee) } : { what: `Received from ${String(d.user).slice(0, 6)}…${String(d.user).slice(-4)}`, amt: val };
    }
    case "internalTransfer": return String(d.user || "").toLowerCase() === me ? { what: "Sent (internal)", amt: -n(d.usdc), fee: n(d.fee) } : { what: "Received (internal)", amt: n(d.usdc) };
    case "spotTransfer": return String(d.user || "").toLowerCase() === me ? { what: `Sent ${d.token}`, amt: -n(d.usdcValue), fee: n(d.fee) } : { what: `Received ${d.token}`, amt: n(d.usdcValue) };
    case "liquidation": return { what: "Liquidation", amt: -n(d.accountValue) };
    case "vaultDeposit": return { what: "Vault deposit", amt: -n(d.usdc) };
    case "vaultWithdraw": return { what: "Vault withdrawal", amt: n(d.netWithdrawnUsd || d.usdc) };
    case "subAccountTransfer": return String(d.user || "").toLowerCase() === me ? { what: "To sub-account", amt: -n(d.usdc) } : { what: "From sub-account", amt: n(d.usdc) };
    default: return { what: String(d?.type || "Other"), amt: n(d?.usdc) };
  }
}
// Size units: position value in USD, the coin, rupees, or the margin put in ($ of your own money; position = margin × leverage).
// Hyperliquid's $10 minimum is on the position value, so at 10× a $1 margin is enough.
const UNITS = [["margin", "Margin $"], ["usd", "USD"], ["coin", "COIN"], ["inr", "₹"]];
const isTp = (o) => o?.isTrigger && /take profit/i.test(o.orderType || "");
const isSl = (o) => o?.isTrigger && /stop/i.test(o.orderType || "");
const timeAgo = (t) => {
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

function useHlCandles(coin, interval) {
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!coin) return;
    let dead = false, ws = null, poll = null, retry = null;
    setCandles([]);
    setLoading(true);
    const load = () =>
      hlCandles(coin, interval, 500)
        .then((c) => !dead && setCandles(c))
        .catch(() => {})
        .finally(() => !dead && setLoading(false));
    load();
    const apply = (k) => {
      const c = { time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v * +k.c };
      if (!(c.close > 0)) return;
      setCandles((prev) => {
        if (!prev.length) return prev; // live ticks only extend real history
        const last = prev[prev.length - 1];
        if (c.time === last.time) return [...prev.slice(0, -1), c];
        if (c.time > last.time) return [...prev, c].slice(-1000);
        return prev;
      });
    };
    const open = () => {
      try {
        ws = new WebSocket(HL_WS);
        ws.onopen = () => ws.send(JSON.stringify({ method: "subscribe", subscription: { type: "candle", coin, interval } }));
        ws.onmessage = (e) => {
          try {
            const m = JSON.parse(e.data);
            if (m.channel === "candle" && m.data?.s === coin) apply(m.data);
          } catch {}
        };
        ws.onclose = () => {
          if (!dead) retry = setTimeout(open, 3000);
        };
      } catch {}
    };
    open();
    // backup: if the stream is blocked, the latest candles are re-read every 10 s
    poll = setInterval(() => {
      if (!ws || ws.readyState !== 1) load();
    }, 10000);
    return () => {
      dead = true;
      clearInterval(poll);
      clearTimeout(retry);
      try {
        ws && (ws.onclose = null, ws.close());
      } catch {}
    };
  }, [coin, interval]);
  return { candles, loading };
}

// Hyperliquid's real trades for one market: the latest from the API, then every new one from its WebSocket
// (re-read every 5 s if the stream is blocked)
function useHlTrades(coin) {
  const [trades, setTrades] = useState([]);
  useEffect(() => {
    if (!coin) return;
    let dead = false, ws = null, retry = null;
    setTrades([]);
    const merge = (rows) =>
      setTrades((prev) => {
        const seen = new Set(prev.map((t) => t.tid));
        const add = rows.filter((t) => t && !seen.has(t.tid) && t.coin === coin);
        if (!add.length) return prev;
        return [...add, ...prev].sort((a, b) => b.time - a.time).slice(0, 60);
      });
    const load = () => hlRecentTrades(coin).then((r) => !dead && Array.isArray(r) && merge(r)).catch(() => {});
    load();
    const open = () => {
      try {
        ws = new WebSocket(HL_WS);
        ws.onopen = () => ws.send(JSON.stringify({ method: "subscribe", subscription: { type: "trades", coin } }));
        ws.onmessage = (e) => {
          try {
            const m = JSON.parse(e.data);
            if (m.channel === "trades" && Array.isArray(m.data)) merge(m.data);
          } catch {}
        };
        ws.onclose = () => {
          if (!dead) retry = setTimeout(open, 3000);
        };
      } catch {}
    };
    open();
    const poll = setInterval(() => {
      if ((!ws || ws.readyState !== 1) && document.visibilityState === "visible") load();
    }, 5000);
    return () => {
      dead = true;
      clearInterval(poll);
      clearTimeout(retry);
      try {
        ws && (ws.onclose = null, ws.close());
      } catch {}
    };
  }, [coin]);
  return trades;
}

// The last 24 hours' real high and low, from Hyperliquid's hourly candles (re-read every minute)
function useDayRange(coin) {
  const [r, setR] = useState(null);
  useEffect(() => {
    let dead = false;
    setR(null);
    const run = () =>
      hlCandles(coin, "1h", 24)
        .then((c) => {
          if (dead || !c.length) return;
          setR({ high: Math.max(...c.map((k) => k.high)), low: Math.min(...c.map((k) => k.low)) });
        })
        .catch(() => {});
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), 60000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [coin]);
  return r;
}

// Hyperliquid pays funding every hour, on the hour
function FundingCountdown() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = 3600 - Math.floor((now / 1000) % 3600);
  return <span className="font-mono">{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</span>;
}

function Stat({ label, value, sub, cls = "text-white", hideOnPhone = false }) {
  return (
    <div className={`min-w-0 ${hideOnPhone ? "hidden sm:block" : ""}`}>
      <p className="text-[10px] uppercase tracking-wide font-bold text-emerald-200/50 truncate">{label}</p>
      <p className={`font-black text-[13px] truncate ${cls}`}>{value}</p>
      {sub && <p className="text-[10px] text-emerald-100/45 truncate">{sub}</p>}
    </div>
  );
}

// What a take-profit / stop-loss would make or lose, from the real entry, size and margin
function tpslOutcome({ isLong, entry, size, margin, price }) {
  if (!(price > 0) || !(entry > 0) || !(size > 0)) return null;
  const pnl = (price - entry) * size * (isLong ? 1 : -1);
  return { pnl, roe: margin > 0 ? (pnl / margin) * 100 : null, move: ((price - entry) / entry) * 100 };
}
// Why a take-profit / stop-loss can't be used ("" when fine). ref = the price it must be measured from.
function tpslProblem({ isLong, ref, tp, sl, liq }) {
  if (tp > 0 && (isLong ? tp <= ref : tp >= ref)) return isLong ? "Take profit must be above the current price." : "Take profit must be below the current price.";
  if (sl > 0 && (isLong ? sl >= ref : sl <= ref)) return isLong ? "Stop loss must be below the current price." : "Stop loss must be above the current price.";
  if (sl > 0 && liq > 0 && (isLong ? sl <= liq : sl >= liq)) return "Stop loss is past the liquidation price, so you'd be liquidated first. Move it closer or lower the leverage.";
  return "";
}

function TpslInputs({ isLong, entry, size, margin, tp, setTp, sl, setSl }) {
  const out = (v) => tpslOutcome({ isLong, entry, size, margin, price: num(v) });
  const chip = (target, move) => {
    if (!(entry > 0)) return;
    const up = target === "tp" ? isLong : !isLong;
    const p = entry * (1 + ((up ? 1 : -1) * move) / 100);
    (target === "tp" ? setTp : setSl)(String(Number(p.toPrecision(5))));
  };
  const row = (label, target, value, set, color) => {
    const o = out(value);
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10.5px] font-bold">
          <span style={{ color }}>{label}</span>
          {o && (
            <span className="font-mono" style={{ color: o.pnl >= 0 ? LONG : SHORT }}>
              {signedUsd(o.pnl)}
              {o.roe != null ? ` (${pct(o.roe, 1)} ROE)` : ""}
            </span>
          )}
        </div>
        <div className="flex gap-1">
          <input value={value} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Price (USD)" className="flex-1 min-w-0 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2 py-1.5 text-xs text-white font-mono outline-none" />
          {[2, 5, 10].map((m) => (
            <button key={m} type="button" onClick={() => chip(target, m)} title={`${m}% ${(target === "tp") === isLong ? "above" : "below"} the entry`} className="px-1.5 rounded-md text-[10px] font-black text-emerald-200/70 border border-emerald-900/70 hover:text-white">
              {(target === "tp") === isLong ? "+" : "−"}
              {m}%
            </button>
          ))}
          {value && (
            <button type="button" onClick={() => set("")} title="Clear" className="px-1 text-emerald-200/50 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="space-y-2 bg-[#040a07]/60 border border-emerald-900/60 rounded-lg p-2">
      {row("Take profit", "tp", tp, setTp, LONG)}
      {row("Stop loss", "sl", sl, setSl, SHORT)}
      <p className="text-[10px] text-emerald-100/45">Each closes the whole position at market when Hyperliquid's mark price reaches it. % chips move the price from the entry.</p>
    </div>
  );
}

function MarketPicker({ markets, coin, onPick, favs, toggleFav, onClose, rate }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState(() => (favs.length ? "fav" : "crypto"));
  const [sort, setSort] = useState("vol");
  const groups = useMemo(() => HL_GROUPS.filter(([g]) => markets.some((m) => m.group === g)), [markets]);
  const list = useMemo(() => {
    const s = q.trim().toUpperCase();
    let l = s ? markets.filter((m) => m.ticker.toUpperCase().includes(s) || m.name.toUpperCase().includes(s)) : tab === "fav" ? markets.filter((m) => favs.includes(m.coin)) : markets.filter((m) => m.group === tab);
    const key = { vol: (m) => -m.vol24, up: (m) => -(m.chg24 ?? -1e9), down: (m) => m.chg24 ?? 1e9, oi: (m) => -m.oiUsd, fund: (m) => -Math.abs(m.funding || 0) }[sort];
    return [...l].sort((a, b) => key(a) - key(b)).slice(0, 150);
  }, [markets, q, tab, sort, favs]);
  return (
    <div className="absolute z-40 mt-1 left-0 w-[min(96vw,640px)] bg-[#040a07] border border-emerald-500/40 rounded-xl shadow-2xl p-2">
      <div className="flex gap-1.5 mb-1.5">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search (BTC, GOLD, SILVER, NVDA, NIFTY…)" className="flex-1 min-w-0 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-2 text-xs text-white outline-none" />
        <button type="button" onClick={onClose} className="px-2 text-emerald-200/60 hover:text-white" title="Close">
          <X className="w-4 h-4" />
        </button>
      </div>
      {!q && (
        <div className="flex gap-1 overflow-x-auto pb-1.5 no-scrollbar">
          <button type="button" onClick={() => setTab("fav")} className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-black ${tab === "fav" ? "bg-amber-400 text-black" : "text-amber-200/80 border border-emerald-900/70"}`}>
            <Star className="w-3 h-3" /> Favourites
          </button>
          {groups.map(([g, label]) => (
            <button key={g} type="button" onClick={() => setTab(g)} className={`shrink-0 px-2 py-1 rounded-md text-[11px] font-black ${tab === g ? "bg-emerald-500 text-black" : "text-emerald-200/70 border border-emerald-900/70"}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-1 overflow-x-auto pb-1.5 mb-1 no-scrollbar">
        {SORTS.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSort(id)} className={`shrink-0 px-2 py-0.5 rounded-md text-[10.5px] font-bold ${sort === id ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/50" : "text-emerald-200/55 border border-transparent"}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-[20px_1fr_auto_64px] sm:grid-cols-[20px_1fr_auto_64px_72px_70px] gap-2 px-1 text-[10px] font-bold text-emerald-200/45">
        <span />
        <span>Market</span>
        <span className="text-right">Price</span>
        <span className="text-right">24h</span>
        <span className="text-right hidden sm:block">Volume</span>
        <span className="text-right hidden sm:block">Funding/h</span>
      </div>
      <div className="max-h-[60vh] sm:max-h-96 overflow-y-auto">
        {list.map((m) => (
          <div key={m.coin} className={`grid grid-cols-[20px_1fr_auto_64px] sm:grid-cols-[20px_1fr_auto_64px_72px_70px] gap-2 items-center px-1 py-1.5 rounded-lg text-xs hover:bg-emerald-500/10 ${m.coin === coin ? "bg-emerald-500/10" : ""}`}>
            <button type="button" onClick={() => toggleFav(m.coin)} title={favs.includes(m.coin) ? "Remove from favourites" : "Add to favourites"}>
              <Star className={`w-3.5 h-3.5 ${favs.includes(m.coin) ? "text-amber-300 fill-amber-300" : "text-emerald-200/30"}`} />
            </button>
            <button type="button" onClick={() => onPick(m)} className="text-left min-w-0">
              <span className="flex items-center gap-2 min-w-0">
                <HlLogo coin={m.coin} size={22} />
                <span className="min-w-0">
                  <span className="font-black text-white">
                    {m.ticker} <span className="text-emerald-200/45 font-bold">{m.maxLeverage}×</span>
                  </span>
                  {m.name ? <span className="block text-[10px] font-bold text-emerald-200/45 truncate">{m.name}</span> : null}
                </span>
              </span>
            </button>
            <button type="button" onClick={() => onPick(m)} className="text-right font-mono text-white/85">
              {px(m.mark)}
              {rate > 0 && <span className="block text-[9.5px] text-emerald-200/40">{inr(m.mark, rate, m.mark * rate < 100 ? 2 : 0)}</span>}
            </button>
            <span className={`font-black text-right ${m.chg24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(m.chg24)}</span>
            <span className="text-right text-white/70 hidden sm:block">{usd(m.vol24, 0)}</span>
            <span className={`text-right font-mono hidden sm:block ${m.funding >= 0 ? "text-amber-300/90" : "text-sky-300/90"}`}>{(m.funding * 100).toFixed(4)}%</span>
          </div>
        ))}
        {!list.length && <p className="text-xs text-emerald-200/50 p-2">{!markets.length ? "Loading markets…" : tab === "fav" && !q ? "Tap the ☆ next to a market to keep it here." : "No market matches."}</p>}
      </div>
    </div>
  );
}

// Futures calculator: profit/loss, the price for a target return, and the liquidation price (isolated), from the
// numbers typed in and the market's real fee and maximum leverage. Nothing is sent anywhere.
function FuturesCalculator({ market, coin, mark, rate, onClose }) {
  const [mode, setMode] = useState("pnl");
  const [long, setLong] = useState(true);
  const [lev, setLev] = useState("10");
  const [entry, setEntry] = useState(mark ? String(Number(mark.toPrecision(6))) : "");
  const [exit, setExit] = useState("");
  const [size, setSize] = useState("1000");
  const [roe, setRoe] = useState("50");
  const L = Math.min(Math.max(1, num(lev)), market?.maxLeverage || 50), E = num(entry), XP = num(exit), N = num(size);
  const dir = long ? 1 : -1;
  const qty = E > 0 ? N / E : 0;
  const margin = N / L;
  const takerPct = HL_TAKER_PCT * (market?.feeMult || 1);
  const pnl = XP > 0 && qty ? (XP - E) * qty * dir : null;
  const fees = XP > 0 && qty ? ((N + XP * qty) * takerPct) / 100 : null;
  const target = E > 0 ? E * (1 + (dir * num(roe)) / 100 / L) : null;
  const liq = E > 0 && market ? estLiqPrice({ price: E, isLong: long, leverage: L, maxLeverage: market.maxLeverage }) : null;
  const field = (label, v, set, ph) => (
    <label className="block">
      <span className="text-[10.5px] font-bold text-emerald-200/55">{label}</span>
      <input value={v} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={ph} className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-sm text-white font-mono outline-none" />
    </label>
  );
  const row = (k, v, color) => (
    <div className="flex justify-between gap-3">
      <span className="text-emerald-200/55">{k}</span>
      <b className="font-mono text-right" style={color ? { color } : undefined}>{v}</b>
    </div>
  );
  return (
    <div className="fixed inset-0 z-[80] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-sm bg-[#08130e] border border-emerald-500/40 rounded-t-2xl sm:rounded-2xl p-4 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="font-black text-white flex items-center gap-1.5"><Calculator className="w-4 h-4 text-emerald-300" /> Calculator · {tk(coin)}</p>
          <button type="button" onClick={onClose} className="text-emerald-200/60"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex border-b border-emerald-900/70">
          {[["pnl", "Profit / loss"], ["target", "Target price"], ["liq", "Liquidation"]].map(([id, label]) => (
            <button key={id} type="button" onClick={() => setMode(id)} className={`flex-1 pb-1.5 text-[11.5px] font-black border-b-2 -mb-px ${mode === id ? "text-white border-emerald-400" : "text-emerald-200/50 border-transparent"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#040a07] rounded-xl">
          {[[true, "Long"], [false, "Short"]].map(([v, label]) => (
            <button key={label} type="button" onClick={() => setLong(v)} className={`py-1.5 rounded-lg text-xs font-black ${long === v ? "text-white" : "text-emerald-100/55"}`} style={long === v ? { background: v ? LONG : SHORT } : undefined}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {field(`Leverage (max ${market?.maxLeverage || "—"}×)`, lev, setLev, "10")}
          {field("Entry price (USD)", entry, setEntry, "")}
          {mode !== "liq" && field("Position size (USD)", size, setSize, "1000")}
          {mode === "pnl" && field("Exit price (USD)", exit, setExit, "")}
          {mode === "target" && field("Target return on margin (%)", roe, setRoe, "50")}
        </div>
        <div className="text-[12px] space-y-1 bg-[#040a07] border border-emerald-900/60 rounded-lg p-2.5">
          {mode === "pnl" && (
            <>
              {row("Margin", `${usd(margin)}${rate > 0 ? ` · ${inr(margin, rate)}` : ""}`)}
              {row("Profit / loss", pnl == null ? "—" : `${signedUsd(pnl)}${rate > 0 ? ` · ${inr(pnl, rate)}` : ""}`, pnl == null ? undefined : pnl >= 0 ? LONG : SHORT)}
              {row("Return on margin", pnl == null ? "—" : pct((pnl / margin) * 100), pnl == null ? undefined : pnl >= 0 ? LONG : SHORT)}
              {row(`Fees in + out (${takerPct.toFixed(3)}% each)`, fees == null ? "—" : usd(fees, 3))}
              {row("After fees", pnl == null ? "—" : signedUsd(pnl - fees))}
            </>
          )}
          {mode === "target" && (
            <>
              {row("Exit price needed", target ? px(target) : "—", long ? LONG : SHORT)}
              {row("Price move", target && E ? pct(((target - E) / E) * 100) : "—")}
              {row("Profit", `${signedUsd((margin * num(roe)) / 100)} on ${usd(margin)} margin`)}
            </>
          )}
          {mode === "liq" && (
            <>
              {row("Liquidation price (isolated)", liq ? px(liq) : "—", SHORT)}
              {row("Move to liquidation", liq && E ? pct(((liq - E) / E) * 100) : "—")}
            </>
          )}
        </div>
        <p className="text-[10.5px] text-emerald-100/45">
          Estimates from the numbers above and Hyperliquid's market fee and margin rules; funding payments aren't included. A cross position's real liquidation price depends on your whole account.
        </p>
      </div>
    </div>
  );
}

export default function HubFutures() {
  const [markets, setMarkets] = useState([]);
  const [mErr, setMErr] = useState("");
  const [coin, setCoin] = useState("BTC");
  const [pick, setPick] = useState(false);
  const [interval, setIntervalId] = useState("15m");
  const [period, setPeriod] = useState("");
  const [book, setBook] = useState(null);
  const [bookGroup, setBookGroup] = useState(null);
  const [bookTab, setBookTab] = useState("book");
  const [favs, setFavs] = useState([]);
  const [openTabs, setOpenTabs] = useState(["BTC", "ETH"]);
  const [bookView, setBookView] = useState("both");
  const [sizeUnit, setSizeUnit] = useState("margin");
  const [levOpen, setLevOpen] = useState(false);
  const [hideOther, setHideOther] = useState(false);
  const [quickQty, setQuickQty] = useState("");
  const [bookCcy, setBookCcy] = useState("usd");
  const [ledger, setLedger] = useState(null);
  const [posSort, setPosSort] = useState({ key: "", dir: -1 });
  const [myFees, setMyFees] = useState(null); // this wallet's Hyperliquid rates and discounts
  const rate = useUsdInr();
  const phone = useIsPhone();

  // wallet + account
  const [wallets, setWallets] = useState([]);
  const [wallet, setWallet] = useState(null); // { name, provider, user }
  const [acct, setAcct] = useState(null); // hlWalletView: both market groups
  const [moveFrom, setMoveFrom] = useState("");
  const [ready, setReady] = useState({ agent: false, feeOn: false, feeOk: false, checked: false });
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null); // { ok, text }

  // order box
  const [side, setSide] = useState("long");
  const [kind, setKind] = useState("market");
  const [sizeUsd, setSizeUsd] = useState("");
  const [limitPx, setLimitPx] = useState("");
  const [stopPx, setStopPx] = useState("");
  const [postOnly, setPostOnly] = useState(false);
  const [reduceOnly, setReduceOnly] = useState(false);
  const [levText, setLevText] = useState("");
  const [calc, setCalc] = useState(false);
  const [lev, setLev] = useState(3);
  const [cross, setCross] = useState(true);
  const [tpslOn, setTpslOn] = useState(false);
  const [tpPx, setTpPx] = useState("");
  const [slPx, setSlPx] = useState("");
  const [review, setReview] = useState(null);
  const [agree, setAgree] = useState(false);
  const [sheet, setSheet] = useState(false); // phones/tablets: the order box opens as a bottom sheet
  const levSet = useRef({});
  const accountRef = useRef(null);

  // positions area
  const [tab, setTab] = useState("positions");
  const [fills, setFills] = useState(null);
  const [orderHist, setOrderHist] = useState(null);
  const [fundHist, setFundHist] = useState(null);
  const [marginBox, setMarginBox] = useState(null); // { coin, asset, add: true|false, amt, margin, liq, isLong }
  const [editTpsl, setEditTpsl] = useState(null); // { coin, isLong, size, entry, margin, liq, tp, sl, tpOrders, slOrders }

  // deposit / withdraw
  const [moneyBox, setMoneyBox] = useState(""); // "deposit" | "withdraw" | "move"
  const [amt, setAmt] = useState("");
  const [arbBal, setArbBal] = useState(null);

  const market = useMemo(() => markets.find((m) => m.coin === coin) || null, [markets, coin]);
  const { candles, loading } = useHlCandles(coin, interval);
  const trades = useHlTrades(coin);
  const day = useDayRange(coin);

  useEffect(() => {
    try {
      const f = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
      if (Array.isArray(f)) setFavs(f.slice(0, 60));
    } catch {}
  }, []);
  useEffect(() => {
    try {
      const t = JSON.parse(localStorage.getItem(TABS_KEY) || "null");
      if (Array.isArray(t) && t.length) {
        setOpenTabs(t.slice(0, 8));
        setCoin(t[0]);
      }
    } catch {}
  }, []);
  const saveTabs = (next) => {
    setOpenTabs(next);
    try {
      localStorage.setItem(TABS_KEY, JSON.stringify(next));
    } catch {}
  };
  const closeTab = (c) => {
    const next = openTabs.filter((x) => x !== c);
    if (!next.length) next.push("BTC");
    saveTabs(next);
    if (c === coin) setCoin(next[Math.max(0, openTabs.indexOf(c) - 1)] || next[0]);
  };
  const toggleFav = (c) =>
    setFavs((prev) => {
      const next = prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c];
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

  // The phone Long/Short bar: lift the AI button above it while this page is open
  useEffect(() => {
    document.body.classList.add("trade-bar-on");
    return () => document.body.classList.remove("trade-bar-on");
  }, []);
  // Escape closes the top-most window
  useEffect(() => {
    const key = (e) => {
      if (e.key !== "Escape" || busy) return;
      if (review) setReview(null);
      else if (calc) setCalc(false);
      else if (editTpsl) setEditTpsl(null);
      else if (sheet) setSheet(false);
      else if (pick) setPick(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  // No page scroll behind an open sheet
  useEffect(() => {
    if (!sheet) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sheet]);

  // markets every 5 s
  useEffect(() => {
    let dead = false;
    const run = () =>
      hlMarkets()
        .then((m) => {
          if (dead) return;
          setMarkets(m);
          setMErr("");
        })
        .catch(() => !dead && setMErr("Hyperliquid isn't answering right now. Retrying…"));
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), 5000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, []);

  // order book every 2 s (grouped into wider price steps when picked)
  useEffect(() => setBookGroup(null), [coin]);
  useEffect(() => {
    let dead = false;
    setBook(null);
    const run = () => hlBook(coin, bookGroup).then((b) => !dead && setBook(b)).catch(() => {});
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), 2000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [coin, bookGroup]);

  useEffect(() => {
    if (market) {
      setLev((l) => Math.min(l, market.maxLeverage));
      if (market.onlyIsolated) setCross(false);
    }
  }, [market?.coin]); // eslint-disable-line react-hooks/exhaustive-deps

  // reconnect the wallet used last time (no popup if it's still allowed)
  useEffect(() => {
    evmWallets().then(async (list) => {
      setWallets(list);
      try {
        const last = localStorage.getItem(WALLET_KEY);
        const w = list.find((x) => x.name === last);
        if (!w) return;
        const accts = await w.provider.request({ method: "eth_accounts" });
        if (accts?.[0]) setWallet({ name: w.name, provider: w.provider, user: accts[0].toLowerCase() });
      } catch {}
    });
  }, []);

  const refreshAccount = useCallback(async () => {
    if (!wallet) return;
    const v = await hlWalletView(wallet.user).catch(() => null);
    if (v) setAcct(v);
  }, [wallet]);

  useEffect(() => {
    if (!wallet) return;
    let dead = false;
    refreshAccount();
    const id = setInterval(() => !dead && document.visibilityState === "visible" && refreshAccount(), 4000);
    (async () => {
      const [agent, feeOn] = await Promise.all([agentActive(wallet.user), builderReady()]);
      const feeOk = feeOn ? await builderApproved(wallet.user) : false;
      if (!dead) setReady({ agent, feeOn, feeOk, checked: true });
    })();
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [wallet, refreshAccount]);

  // Trade history: the wallet's real fills from Hyperliquid, while that tab is open
  useEffect(() => {
    if (!wallet || tab !== "history") return;
    let dead = false;
    const run = () =>
      hlFills(wallet.user)
        .then((f) => !dead && setFills(Array.isArray(f) ? f.slice(0, 100) : []))
        .catch(() => !dead && setFills((x) => x || []));
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), 15000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [wallet, tab]);

  // Order history and funding payments: Hyperliquid's own records, while their tab is open
  useEffect(() => {
    if (!wallet || (tab !== "orderHistory" && tab !== "funding" && tab !== "ledger")) return;
    let dead = false;
    const run = () =>
      tab === "ledger"
        ? hlLedger(wallet.user, Date.now() - 180 * 86400_000)
            .then((l) => !dead && setLedger(Array.isArray(l) ? [...l].sort((a, b) => b.time - a.time).slice(0, 200) : []))
            .catch(() => !dead && setLedger((x) => x || []))
        : tab === "orderHistory"
        ? hlOrderHistory(wallet.user)
            .then((h) => !dead && setOrderHist(Array.isArray(h) ? h.slice(0, 100) : []))
            .catch(() => !dead && setOrderHist((x) => x || []))
        : hlFundingHistory(wallet.user, Date.now() - 7 * 86400_000)
            .then((f) => !dead && setFundHist(Array.isArray(f) ? [...f].sort((a, b) => b.time - a.time).slice(0, 200) : []))
            .catch(() => !dead && setFundHist((x) => x || []));
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), 20000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [wallet, tab]);

  const connect = async (w) => {
    setMsg(null);
    try {
      const user = (await evmConnect(w.provider)).toLowerCase();
      setWallet({ name: w.name, provider: w.provider, user });
      localStorage.setItem(WALLET_KEY, w.name);
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    }
  };
  const disconnect = () => {
    if (wallet) evmDisconnect(wallet.provider);
    setWallet(null);
    setAcct(null);
    setFills(null);
    setOrderHist(null);
    setFundHist(null);
    setLedger(null);
    setReady({ agent: false, feeOn: false, feeOk: false, checked: false });
    try {
      localStorage.removeItem(WALLET_KEY);
    } catch {}
  };

  const equity = acct ? acct.equity : 0;
  const withdrawable = acct ? acct.withdrawable : 0;
  const marginUsed = acct ? acct.marginUsed : 0;
  const positions = acct?.positions || [];
  const orders = acct?.orders || [];
  const upnl = positions.reduce((t, p) => t + Number(p.unrealizedPnl || 0), 0);
  // Standard accounts keep a separate USDC balance per market group; unified accounts share one.
  const split = Boolean(acct && !acct.unified);
  const freeHere = acct && market ? acct.freeFor(market.dex) : 0;
  const otherDex = market?.dex ? "" : XYZ_DEX;
  const freeOther = split ? acct.groups[otherDex]?.free || 0 : 0;
  const hasFunds = equity >= 1 || (acct?.spotUsdc || 0) >= 1; // Hyperliquid refuses actions from accounts that never deposited; dust (<$1) counts as empty
  const tradeReady = ready.agent && (!ready.feeOn || ready.feeOk);

  // The wallet's own Hyperliquid fee rates (volume tier) and active discounts, re-read every 5 minutes
  useEffect(() => {
    if (!wallet) return setMyFees(null);
    let dead = false;
    const run = () =>
      hlUserFees(wallet.user)
        .then((f) => {
          if (dead || !f) return;
          const r = (x) => (Number.isFinite(Number(x)) ? Number(x) * 100 : null);
          setMyFees({
            taker: r(f.userCrossRate) ?? HL_TAKER_PCT,
            maker: r(f.userAddRate) ?? HL_MAKER_PCT,
            refDisc: Number(f.activeReferralDiscount || 0) * 100,
            stakeDisc: Number(f.activeStakingDiscount?.discount || 0) * 100,
          });
        })
        .catch(() => {});
    run();
    const id = setInterval(run, 300000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [wallet]);

  // CreateCrypto's Hyperliquid referral (when set): joined once trading is enabled, for Hyperliquid's referral fee discount.
  // Best effort and silent: an account that already has a referrer, or that Hyperliquid won't let join, is left as it is.
  useEffect(() => {
    if (!HL_REFERRAL_CODE || !wallet || !ready.agent) return;
    const k = `pr_hl_ref_v1:${wallet.user}`;
    try {
      if (localStorage.getItem(k)) return;
    } catch {}
    let dead = false;
    hlReferral(wallet.user)
      .then(async (r) => {
        if (dead || !r) return;
        if (!r.referredBy) await setReferrer(wallet.user, HL_REFERRAL_CODE).catch(() => {});
        try {
          localStorage.setItem(k, "1");
        } catch {}
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [wallet, ready.agent]);
  const withFee = ready.feeOn && ready.feeOk;
  // Hyperliquid's own fee for this wallet (volume tier; discounts not subtracted, so the total can only end lower) and the
  // site fee that keeps the total 1% under CoinDCX's (siteFeeTenths), in tenths of a basis point
  const hlPctFor = (m, maker) => (maker ? myFees?.maker ?? HL_MAKER_PCT : myFees?.taker ?? HL_TAKER_PCT) * (m?.feeMult || 1);
  const siteFor = (m, maker) => (withFee && m ? siteFeeTenths(m, hlPctFor(m, maker), maker) : 0);

  const enable = async () => {
    if (!wallet) return;
    setBusy("enable");
    setMsg(null);
    try {
      if (!ready.agent) {
        await enableAgent(wallet.provider, wallet.user);
      }
      let feeOk = ready.feeOk;
      if (ready.feeOn && !feeOk) {
        await approveBuilder(wallet.provider, wallet.user);
        feeOk = await builderApproved(wallet.user);
      }
      setReady((r) => ({ ...r, agent: true, feeOk }));
      setMsg({ ok: true, text: "Trading is enabled in this browser. Orders now go through without a wallet popup each time." });
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    } finally {
      setBusy("");
    }
  };

  // ---- order figures (all from Hyperliquid's live book / mark) ----
  const isLong = side === "long";
  const bestAsk = Number(book?.levels?.[1]?.[0]?.px || 0), bestBid = Number(book?.levels?.[0]?.[0]?.px || 0);
  const mid = bestAsk && bestBid ? (bestAsk + bestBid) / 2 : market?.mid || 0;
  const stopKind = isStop(kind);
  // "Low fee": a post-only limit at the best price on your own side of the book (best bid to buy, best ask to sell), so it
  // never crosses the spread and pays Hyperliquid's maker fee (0.015% at the base tier) instead of the taker fee (0.045%)
  const entry =
    kind === "limit" || kind === "stopLimit" ? num(limitPx) : kind === "stopMarket" ? num(stopPx) : kind === "maker" ? (isLong ? bestBid : bestAsk) || mid : isLong ? bestAsk || mid : bestBid || mid;
  // size typed in USD, in the coin, or in rupees (converted at the live rate; trades are in USDC)
  const notional =
    sizeUnit === "coin" ? num(sizeUsd) * entry : sizeUnit === "inr" ? (rate > 0 ? num(sizeUsd) / rate : 0) : sizeUnit === "margin" ? num(sizeUsd) * lev : num(sizeUsd);
  // Smallest size Hyperliquid accepts: $10 at the order's price (a market sell is sent 2% under the mid), rounded UP to the coin's size step.
  const minCoin = market && entry > 0 ? Math.ceil((MIN_ORDER_USD / (entry * (kind === "market" && !isLong ? 0.98 : 1))) * 10 ** market.szDecimals - 1e-9) / 10 ** market.szDecimals : 0;
  const minMarginUsd = minCoin * entry / lev;
  // Rounding the size down could drop a $10 order to $9.55; when what was typed reaches $10, use at least the minimum size.
  const sizeCoin = market && entry > 0 ? Math.max(roundSz(notional / entry, market.szDecimals), notional >= MIN_ORDER_USD ? minCoin : 0) : 0;
  const realNotional = sizeCoin * entry;
  const margin = lev > 0 ? realNotional / lev : 0;
  const liq = market ? estLiqPrice({ price: entry, isLong, leverage: lev, maxLeverage: market.maxLeverage }) : null;
  const takerPct = hlPctFor(market, false), makerPct = hlPctFor(market, true);
  const isMakerOrder = kind === "maker" || (kind === "limit" && postOnly);
  const restsInBook = kind === "maker" || kind === "limit" || kind === "stopLimit"; // these carry the maker-target site fee
  const hlRate = isMakerOrder || kind === "limit" ? makerPct : takerPct; // a limit that crosses, and stops, fill as takers
  const feeRate = hlRate + siteFor(market, restsInBook) / 1000;
  const takerTotalPct = takerPct + siteFor(market, false) / 1000, makerTotalPct = makerPct + siteFor(market, true) / 1000;
  const cdcxNow = market ? cdcxPct(market, isMakerOrder || kind === "limit") : 0; // CoinDCX's fee for the same kind of order, GST included
  const fees = (realNotional * feeRate) / 100;
  const buyingPower = freeHere * lev;
  const tpslAllowed = !stopKind && !reduceOnly;
  const tp = tpslOn && tpslAllowed ? num(tpPx) : 0, sl = tpslOn && tpslAllowed ? num(slPx) : 0;
  const markNow = market?.mark || mid;
  const stopDir = stopKind && num(stopPx) > 0 && markNow > 0 ? (num(stopPx) > markNow ? "rises" : "falls") : "";
  const tpslErr = tpslOn && tpslAllowed && entry > 0 ? tpslProblem({ isLong, ref: entry, tp, sl, liq: cross ? 0 : liq }) : "";
  const sizeErr = !notional
    ? ""
    : realNotional < MIN_ORDER_USD
      ? `Hyperliquid's minimum is a $${MIN_ORDER_USD} position: $${(minMarginUsd || MIN_ORDER_USD / lev).toFixed(2)} margin at ${lev}×.`
      : wallet && hasFunds && !reduceOnly && margin > freeHere + 1e-9
        ? split && freeOther > 0
          ? `Not enough USDC in your ${POOL_LABEL[market?.dex || ""]} balance: move some there first (Move button above).`
          : "Not enough margin: lower the size or raise leverage, or deposit more."
        : "";
  const stopErr = stopKind && !(num(stopPx) > 0) ? "Enter the stop (trigger) price." : kind === "stopLimit" && !(num(limitPx) > 0) ? "Enter the limit price used once the stop triggers." : "";
  const canSubmit = wallet && hasFunds && tradeReady && market && entry > 0 && sizeCoin > 0 && !sizeErr && !tpslErr && !stopErr && !busy;

  const openReview = () => {
    setAgree(false);
    setReview({ coin, name: market?.name || "", isLong, kind, entry, sizeCoin, notional: realNotional, margin, lev, cross, liq, fees, feeRate, tp, sl, stop: num(stopPx), limit: num(limitPx), postOnly: isMakerOrder, reduceOnly, stopDir });
  };
  // The order button: when trading isn't possible yet, it takes the visitor to the step that's missing
  const orderButton = () => {
    if (canSubmit) return openReview();
    if (!wallet || !hasFunds || !tradeReady) {
      setSheet(false);
      setTimeout(() => accountRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  };

  const submit = async () => {
    if (!review || !market || !wallet) return;
    setBusy("order");
    setMsg(null);
    try {
      const key = `${market.asset}:${review.lev}:${review.cross}`;
      if (levSet.current[market.asset] !== key) {
        await setLeverage(wallet.user, market.asset, review.lev, review.cross);
        levSet.current[market.asset] = key;
      }
      let st;
      if (isStop(review.kind)) {
        st = await placeStopOrder(wallet.user, { market, isBuy: review.isLong, size: review.sizeCoin, triggerPx: review.stop, limitPx: review.limit, isMarket: review.kind === "stopMarket", reduceOnly: review.reduceOnly, fee: siteFor(market, review.kind === "stopLimit") });
      } else {
        // "Low fee" re-reads the book at the moment of sending so it joins the best price on its own side
        const ownBest = review.isLong ? bestBid : bestAsk;
        const price = review.kind === "market" ? marketPrice(mid || review.entry, review.isLong, 2) : review.kind === "maker" ? ownBest || review.entry : review.entry;
        st = await placeOrder(wallet.user, { market, isBuy: review.isLong, size: review.sizeCoin, price, tif: review.kind === "market" ? "Ioc" : review.postOnly ? "Alo" : "Gtc", reduceOnly: review.reduceOnly, fee: siteFor(market, review.kind !== "market"), tp: review.tp, sl: review.sl });
      }
      let text = isStop(review.kind)
        ? `Stop order placed: it ${review.isLong ? "buys" : "sells"} ${review.sizeCoin} ${tk(coin)} when the price ${review.stopDir || "reaches"} ${px(review.stop)}${review.kind === "stopLimit" ? `, as a limit at ${px(review.limit)}` : " at market"}.`
        : st.filled
        ? `${review.isLong ? "Long" : "Short"} opened: ${st.filled.totalSz} ${tk(coin)} at ${px(Number(st.filled.avgPx))}.`
        : st.resting
          ? review.kind === "maker"
            ? `Low-fee order placed at ${px(review.isLong ? bestBid || review.entry : bestAsk || review.entry)}: it fills when someone trades with it, at the maker fee. Cancel it under Open orders if the price runs away.`
            : `Limit order placed at ${px(review.entry)}. It fills if the price gets there.`
          : "Order sent.";
      if (review.tp || review.sl) text += st.tpslError ? ` Take profit / stop loss weren't set: ${st.tpslError}` : ` ${[review.tp && `Take profit ${px(review.tp)}`, review.sl && `stop loss ${px(review.sl)}`].filter(Boolean).join(", ")} set.`;
      setMsg({ ok: !st.tpslError, text });
      setReview(null);
      setSizeUsd("");
      setTpPx("");
      setSlPx("");
      setStopPx("");
      setSheet(false);
      refreshAccount();
    } catch (e) {
      const m = plainHl(e?.message);
      if (/isn't enabled|expired/.test(m)) setReady((r) => ({ ...r, agent: false }));
      setMsg({ ok: false, text: m });
      setReview(null);
    } finally {
      setBusy("");
    }
  };

  const closePos = async (p) => {
    const m = markets.find((x) => x.coin === p.coin);
    if (!m || !wallet) return;
    const szi = Number(p.szi);
    if (!window.confirm(`Close your ${szi > 0 ? "long" : "short"} ${Math.abs(szi)} ${tk(p.coin)} at the market price?`)) return;
    setBusy(`close:${p.coin}`);
    setMsg(null);
    try {
      const [st] = await closePositions(wallet.user, [{ market: m, szi }], (mk) => siteFor(mk, false));
      if (st?.error) throw new Error(st.error);
      setMsg({ ok: true, text: st?.filled ? `Closed ${st.filled.totalSz} ${tk(p.coin)} at ${px(Number(st.filled.avgPx))}.` : "Close order sent." });
      refreshAccount();
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    } finally {
      setBusy("");
    }
  };

  const closeAll = async () => {
    if (!wallet || !positions.length) return;
    const items = positions.map((p) => ({ market: markets.find((x) => x.coin === p.coin), szi: Number(p.szi) })).filter((x) => x.market);
    if (!window.confirm(`Close all ${items.length} position${items.length > 1 ? "s" : ""} at the market price?`)) return;
    setBusy("closeall");
    setMsg(null);
    try {
      const sts = await closePositions(wallet.user, items, (mk) => siteFor(mk, false));
      const failed = sts.filter((s) => s?.error);
      setMsg(failed.length ? { ok: false, text: `${items.length - failed.length} closed; ${failed.length} didn't: ${plainHl(failed[0].error)}` } : { ok: true, text: `Closed ${items.length} position${items.length > 1 ? "s" : ""} at market.` });
      refreshAccount();
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    } finally {
      setBusy("");
    }
  };

  const cancel = async (o) => {
    const m = markets.find((x) => x.coin === o.coin);
    if (!m || !wallet) return;
    setBusy(`cancel:${o.oid}`);
    try {
      await cancelOrder(wallet.user, m.asset, o.oid);
      refreshAccount();
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    } finally {
      setBusy("");
    }
  };

  const cancelAll = async () => {
    const list = orders.map((o) => ({ asset: markets.find((x) => x.coin === o.coin)?.asset, oid: o.oid })).filter((x) => x.asset != null);
    if (!wallet || !list.length || !window.confirm(`Cancel all ${list.length} open order${list.length > 1 ? "s" : ""}?`)) return;
    setBusy("cancelall");
    try {
      await cancelOrders(wallet.user, list);
      setMsg({ ok: true, text: "All open orders cancelled." });
      refreshAccount();
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    } finally {
      setBusy("");
    }
  };

  // ---- take profit / stop loss on an open position ----
  const openTpsl = (p) => {
    const szi = Number(p.szi);
    const mine = orders.filter((o) => o.coin === p.coin && o.isTrigger && o.reduceOnly);
    const tpO = mine.filter(isTp), slO = mine.filter(isSl);
    setEditTpsl({
      coin: p.coin,
      isLong: szi > 0,
      size: Math.abs(szi),
      entry: Number(p.entryPx),
      margin: Number(p.marginUsed),
      liq: Number(p.liquidationPx) || 0,
      tp: tpO[0] ? String(Number(tpO[0].triggerPx)) : "",
      sl: slO[0] ? String(Number(slO[0].triggerPx)) : "",
      oldTp: tpO[0] ? String(Number(tpO[0].triggerPx)) : "",
      oldSl: slO[0] ? String(Number(slO[0].triggerPx)) : "",
      tpOrders: tpO,
      slOrders: slO,
    });
  };
  const editMarket = editTpsl ? markets.find((x) => x.coin === editTpsl.coin) : null;
  const editErr = editTpsl && editMarket ? tpslProblem({ isLong: editTpsl.isLong, ref: editMarket.mark, tp: num(editTpsl.tp), sl: num(editTpsl.sl), liq: editTpsl.liq }) : "";
  const saveTpsl = async () => {
    if (!editTpsl || !editMarket || !wallet || editErr) return;
    const e = editTpsl;
    const tpChanged = e.tp !== e.oldTp, slChanged = e.sl !== e.oldSl;
    if (!tpChanged && !slChanged) return setEditTpsl(null);
    setBusy("tpsl");
    setMsg(null);
    try {
      // replace only what changed: cancel the old trigger, then place the new one
      const drop = [...(tpChanged ? e.tpOrders : []), ...(slChanged ? e.slOrders : [])].map((o) => ({ asset: editMarket.asset, oid: o.oid }));
      if (drop.length) await cancelOrders(wallet.user, drop);
      const newTp = tpChanged ? num(e.tp) : 0, newSl = slChanged ? num(e.sl) : 0;
      if (newTp > 0 || newSl > 0) await setPositionTpsl(wallet.user, { market: editMarket, isLong: e.isLong, size: e.size, tp: newTp, sl: newSl, fee: siteFor(editMarket, false) });
      setMsg({ ok: true, text: `${tk(e.coin)}: ${[num(e.tp) > 0 ? `take profit ${px(num(e.tp))}` : "no take profit", num(e.sl) > 0 ? `stop loss ${px(num(e.sl))}` : "no stop loss"].join(", ")}.` });
      setEditTpsl(null);
      refreshAccount();
    } catch (err) {
      setMsg({ ok: false, text: plainHl(err?.message) });
    } finally {
      setBusy("");
    }
  };

  // ---- add / remove margin on an isolated position ----
  const saveMargin = async () => {
    const b = marginBox;
    const a = Math.floor(num(b?.amt) * 100) / 100;
    if (!b || !wallet || !(a > 0)) return;
    if (b.add && a > freeOf(b.coin) + 1e-9) return setMsg({ ok: false, text: `You have ${usd(freeOf(b.coin))} free to add.` });
    setBusy("margin");
    setMsg(null);
    try {
      await updateIsolatedMargin(wallet.user, b.asset, b.add ? a : -a);
      setMsg({ ok: true, text: `${b.add ? "Added" : "Removed"} ${a} USDC ${b.add ? "to" : "from"} your ${tk(b.coin)} position. Its liquidation price updates in a moment.` });
      setMarginBox(null);
      refreshAccount();
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    } finally {
      setBusy("");
    }
  };
  const freeOf = (c) => {
    const m = markets.find((x) => x.coin === c);
    return acct && m ? acct.freeFor(m.dex) : 0;
  };

  // ---- deposit / withdraw ----
  useEffect(() => {
    if (moneyBox !== "deposit" || !wallet) return;
    setArbBal(null);
    (async () => {
      try {
        await ensureChain(wallet.provider, ARB_CHAIN);
        setArbBal(await arbUsdcBalance(wallet.provider, wallet.user));
      } catch (e) {
        setMsg({ ok: false, text: plainHl(e?.message) });
      }
    })();
  }, [moneyBox, wallet]);

  const deposit = async () => {
    const a = Number(amt);
    if (!(a >= MIN_DEPOSIT)) return setMsg({ ok: false, text: `Deposit at least ${MIN_DEPOSIT} USDC: Hyperliquid loses smaller deposits.` });
    if (arbBal != null && a > arbBal) return setMsg({ ok: false, text: "That's more USDC than your wallet holds on Arbitrum." });
    setBusy("deposit");
    setMsg(null);
    try {
      await ensureChain(wallet.provider, ARB_CHAIN);
      const tx = depositTx(wallet.user, a);
      await wallet.provider.request({ method: "eth_estimateGas", params: [tx] }); // test-run: a failing transfer is never sent
      const hash = await wallet.provider.request({ method: "eth_sendTransaction", params: [tx] });
      setMsg({ ok: true, text: `Deposit sent (${String(hash).slice(0, 10)}…). Hyperliquid credits it in about a minute.` });
      setMoneyBox("");
      setAmt("");
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    } finally {
      setBusy("");
    }
  };

  const withdraw = async () => {
    const a = Number(amt);
    if (!(a > 1)) return setMsg({ ok: false, text: "Withdraw more than 1 USDC (Hyperliquid charges a 1 USDC withdrawal fee)." });
    if (a > withdrawable) return setMsg({ ok: false, text: `You can withdraw up to ${withdrawable.toFixed(2)} USDC right now.` });
    setBusy("withdraw");
    setMsg(null);
    try {
      await withdrawUsdc(wallet.provider, wallet.user, Math.floor(a * 100) / 100);
      setMsg({ ok: true, text: `Withdrawal of ${a} USDC sent to your wallet on Arbitrum (minus Hyperliquid's 1 USDC fee). It usually arrives within 5 minutes.` });
      setMoneyBox("");
      setAmt("");
      refreshAccount();
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    } finally {
      setBusy("");
    }
  };

  // Move USDC between the crypto and gold & stocks balances (standard accounts only). One wallet signature, no gas.
  const moveTo = moveFrom === "" ? XYZ_DEX : moveFrom === XYZ_DEX ? "" : market?.dex || "";
  const moveMax = !acct ? 0 : moveFrom === "spot" ? acct.spotUsdc : acct.groups[moveFrom]?.free || 0;
  const doMove = async () => {
    const a = Math.floor((Number(amt) || 0) * 100) / 100;
    if (!(a > 0)) return setMsg({ ok: false, text: "Enter how much USDC to move." });
    if (a > moveMax + 1e-9) return setMsg({ ok: false, text: `You can move up to ${moveMax.toFixed(2)} USDC from ${POOL_LABEL[moveFrom]}.` });
    setBusy("move");
    setMsg(null);
    try {
      await moveUsdc(wallet.provider, wallet.user, moveFrom, moveTo, a);
      setMsg({ ok: true, text: `Moved ${a} USDC from ${POOL_LABEL[moveFrom]} to ${POOL_LABEL[moveTo]}.` });
      setMoneyBox("");
      setAmt("");
      refreshAccount();
    } catch (e) {
      setMsg({ ok: false, text: plainHl(e?.message) });
    } finally {
      setBusy("");
    }
  };
  const openMove = (from) => {
    setMoveFrom(from);
    setMoneyBox("move");
    setAmt("");
  };

  const pickMarket = (m) => {
    setCoin(m.coin);
    if (!openTabs.includes(m.coin)) {
      // the current market's tab is kept; the new one goes right after it (max 8 open)
      const i = openTabs.indexOf(coin);
      const next = [...openTabs];
      next.splice(i < 0 ? next.length : i + 1, 0, m.coin);
      saveTabs(next.slice(-8));
    }
    setPick(false);
    setLimitPx("");
    setTpPx("");
    setSlPx("");
  };
  // close the market list on a tap outside it
  const pickRef = useRef(null);
  useEffect(() => {
    if (!pick) return;
    const off = (e) => pickRef.current && !pickRef.current.contains(e.target) && !e.target.closest?.("[data-group-tab]") && setPick(false);
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [pick]);
  const groupsShown = useMemo(() => HL_GROUPS.filter(([g]) => markets.some((m) => m.group === g)), [markets]);

  const depth = phone ? 7 : 11;
  const asks = bookView === "bids" ? [] : (book?.levels?.[1] || []).slice(0, bookView === "asks" ? depth * 2 : depth).reverse();
  const bids = bookView === "asks" ? [] : (book?.levels?.[0] || []).slice(0, bookView === "bids" ? depth * 2 : depth);
  const sumUsd = (ls) => ls.reduce((t, l) => t + Number(l.sz) * Number(l.px), 0);
  const bidUsd = sumUsd(bids), askUsd = sumUsd(asks);
  const bidShare = bidUsd + askUsd > 0 ? (bidUsd / (bidUsd + askUsd)) * 100 : null;
  const maxLvl = Math.max(1, ...[...asks, ...bids].map((l) => Number(l.sz) * Number(l.px)));
  const sideColor = isLong ? LONG : SHORT;
  const openSide = (s) => {
    setSide(s);
    setSheet(true);
  };
  const tpslOf = (c) => {
    const mine = orders.filter((o) => o.coin === c && o.isTrigger && o.reduceOnly);
    return { tp: mine.find(isTp), sl: mine.find(isSl) };
  };
  const only = (list, key = (x) => x.coin) => (hideOther ? (list || []).filter((x) => key(x) === coin) : list || []);
  const POS_KEYS = {
    lev: (p) => Number(p.leverage?.value || 0),
    margin: (p) => Number(p.marginUsed || 0),
    size: (p) => Number(p.positionValue || 0),
    pnl: (p) => Number(p.unrealizedPnl || 0),
    roe: (p) => Number(p.returnOnEquity || 0),
    name: (p) => tk(p.coin),
  };
  const posShown = (() => {
    const l = only(positions);
    const f = POS_KEYS[posSort.key];
    if (!f) return l;
    return [...l].sort((a, b) => {
      const x = f(a), y = f(b);
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * posSort.dir;
    });
  })();
  const sortBy = (key) => setPosSort((s) => ({ key, dir: s.key === key ? -s.dir : -1 }));
  const SortTh = ({ k, children, className = "" }) => (
    <th className={className}>
      <button type="button" onClick={() => sortBy(k)} className="inline-flex items-center gap-0.5 uppercase hover:text-white">
        {children}
        <span className="text-[9px]">{posSort.key === k ? (posSort.dir < 0 ? "▼" : "▲") : "⇅"}</span>
      </button>
    </th>
  );
  const ledgerShown = ledger == null ? null : ledger.map((x) => ({ ...x, row: ledgerRow(x.delta, wallet?.user || "") }));
  const plainOrders = only(orders);
  const fillsShown = fills == null ? null : only(fills);
  const ohShown = orderHist == null ? null : only(orderHist, (x) => x.order?.coin);
  const fhShown = fundHist == null ? null : only(fundHist, (x) => x.delta?.coin);

  // the size box in the unit picked, from a USD amount
  const setSizeFromUsd = (u) => {
    if (!(u > 0)) return setSizeUsd("");
    if (sizeUnit === "coin") setSizeUsd(entry > 0 && market ? String(roundSz(u / entry, market.szDecimals)) : "");
    else if (sizeUnit === "inr") setSizeUsd(rate > 0 ? String(Math.floor(u * rate)) : "");
    else if (sizeUnit === "margin") setSizeUsd(String(Math.floor((u / lev) * 100) / 100));
    else setSizeUsd(String(Math.floor(u)));
  };
  const sizePct = buyingPower > 0 && notional > 0 ? Math.min(100, Math.round((notional / (buyingPower * 0.98)) * 100)) : 0;
  const changeUnit = (u) => {
    setSizeUnit(u);
    setSizeUsd("");
  };
  const tick = (p) => (p > 0 ? 10 ** (Math.floor(Math.log10(p)) - 4) : 0);
  const stepPrice = (val, set, dirn) => {
    const base = num(val) || mid;
    if (!(base > 0)) return;
    const t = tick(base);
    set(String(Number((Math.round(base / t) * t + dirn * t).toPrecision(6))));
  };

  // One-tap trade from the chart: a market order of the typed coin amount at the best price, with the order box's
  // leverage and margin mode; it still goes through the same review screen.
  const quickTrade = (long) => {
    if (!wallet || !hasFunds || !tradeReady) return orderButton();
    if (!market) return;
    const q = roundSz(num(quickQty), market.szDecimals);
    const e = long ? bestAsk || mid : bestBid || mid;
    if (!(q > 0) || !(e > 0)) return setMsg({ ok: false, text: `Type how much ${tk(coin)} to trade first.` });
    const n = q * e;
    if (n < MIN_ORDER_USD) return setMsg({ ok: false, text: `Minimum order is $${MIN_ORDER_USD} (about ${roundSz(MIN_ORDER_USD / e, market.szDecimals) || "—"} ${tk(coin)}).` });
    if (n / lev > freeHere + 1e-9) return setMsg({ ok: false, text: "Not enough margin for that size at this leverage." });
    const fr = hlPctFor(market, false) + siteFor(market, false) / 1000;
    setAgree(false);
    setReview({ coin, name: market.name || "", isLong: long, kind: "market", entry: e, sizeCoin: q, notional: n, margin: n / lev, lev, cross, liq: estLiqPrice({ price: e, isLong: long, leverage: lev, maxLeverage: market.maxLeverage }), fees: (n * fr) / 100, feeRate: fr, tp: 0, sl: 0, stop: 0, limit: 0, postOnly: false, reduceOnly: false, stopDir: "" });
  };

  const walletButtons = wallets.length ? (
    <div className="grid gap-1.5">
      {wallets.map((w) => (
        <button key={w.name} type="button" onClick={() => connect(w)} className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 hover:border-emerald-400/60 rounded-lg px-3 py-2 text-xs font-black text-white">
          {w.icon ? <img src={w.icon} alt="" className="w-5 h-5 rounded" /> : <Wallet className="w-4 h-4" />} {w.name}
          {w.phone && <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-bold text-sky-300"><Smartphone className="w-3 h-3" /> MetaMask, Trust… on your phone</span>}
        </button>
      ))}
    </div>
  ) : (
    <p className="text-[11.5px] text-emerald-100/55">No EVM wallet found in this browser. Install MetaMask or open the site in Phantom's / Trust's in-app browser.</p>
  );

  return (
    <div className="space-y-3 pb-16 xl:pb-0">
      <div className="flex items-start gap-2 bg-amber-500/10 border border-amber-400/30 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 text-[10.5px] sm:text-[11.5px] text-amber-100/90">
        <ShieldAlert className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300 shrink-0 mt-0.5" />
        <span className="sm:hidden">High risk: leverage can wipe out your whole margin. Runs on Hyperliquid from your own wallet. Not financial advice.</span>
        <span className="hidden sm:inline">
          Futures with leverage are high risk: a small move against you can wipe out your whole margin. Trades run on Hyperliquid from your own wallet;
          CreateCrypto never holds your funds. Not available where Hyperliquid restricts access (e.g. the USA). Not financial advice.
        </span>
      </div>

      {/* open markets as tabs, like an exchange; Markets opens the full list (crypto, gold, oil, indices, stocks, forex) */}
      <div className="relative flex items-stretch bg-[#08130e] border border-emerald-900/70 rounded-xl overflow-x-auto no-scrollbar">
        <button type="button" data-group-tab="" onClick={() => setPick((v) => !v)} className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-black text-white border-r border-emerald-900/70 hover:bg-white/5">
          <Search className="w-3.5 h-3.5 text-emerald-300" /> Markets
        </button>
        {openTabs.map((c) => {
          const m = markets.find((x) => x.coin === c);
          return (
            <div key={c} className={`shrink-0 flex items-center border-r border-emerald-900/70 ${c === coin ? "bg-emerald-500/10" : ""}`}>
              <button type="button" onClick={() => m && pickMarket(m)} className={`inline-flex items-center gap-1.5 pl-3 pr-1.5 py-2 text-xs font-black ${c === coin ? "text-white" : "text-emerald-100/60 hover:text-white"}`}>
                <HlLogo coin={c} size={16} />
                {tk(c)}-USD <span className={`font-mono ${m?.chg24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{m ? px(m.mark) : ""}</span>
              </button>
              {openTabs.length > 1 && (
                <button type="button" onClick={() => closeTab(c)} title="Close tab" className="pr-2 text-emerald-200/40 hover:text-white">
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
        <button type="button" data-group-tab="" onClick={() => setPick(true)} title="Open another market" className="shrink-0 px-3 text-emerald-200/70 hover:text-white">
          <PlusCircle className="w-4 h-4" />
        </button>
      </div>
      {pick && (
        <div className="relative h-0 -mt-3 z-40" ref={pickRef}>
          <MarketPicker markets={markets} coin={coin} onPick={pickMarket} favs={favs} toggleFav={toggleFav} onClose={() => setPick(false)} rate={rate} />
        </div>
      )}

      {/* market header: price, ₹, 24h change, mark, 24h high / low, volume, open interest, funding */}
      <div className="bg-[#08130e] border border-emerald-900/70 rounded-xl px-3 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button type="button" onClick={() => toggleFav(coin)} title={favs.includes(coin) ? "Remove from favourites" : "Add to favourites"}>
            <Star className={`w-5 h-5 ${favs.includes(coin) ? "text-amber-300 fill-amber-300" : "text-emerald-200/40"}`} />
          </button>
          <HlLogo coin={coin} size={32} />
          <button type="button" data-group-tab="" onClick={() => setPick((v) => !v)} className="text-left">
            <span className="block font-black text-white text-lg leading-tight">{tk(coin)}-USD</span>
            <span className="block text-[10px] font-bold text-emerald-200/50">{market?.name ? `${market.name} · ` : ""}Perpetual · {market ? `${market.maxLeverage}×` : ""}</span>
          </button>
          {market && (
            <div className="ml-1">
              <span className={`block font-black text-xl font-mono leading-tight ${market.chg24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{px(market.mark)}</span>
              <span className="block text-[10.5px] text-emerald-100/55">
                {rate > 0 ? `${inr(market.mark, rate, market.mark * rate < 100 ? 2 : 0)} · ` : ""}
                <b className={market.chg24 >= 0 ? "text-emerald-400" : "text-red-400"}>{pct(market.chg24)}</b>
              </span>
            </div>
          )}
        </div>
        {market ? (
          <div className="flex gap-x-5 gap-y-2 flex-wrap flex-1 min-w-0">
            <Stat label="Oracle price" value={px(market.oracle)} hideOnPhone />
            <Stat label="24h high" value={day ? px(Math.max(day.high, market.mark)) : "—"} />
            <Stat label="24h low" value={day ? px(Math.min(day.low, market.mark)) : "—"} />
            <Stat label="24h volume" value={usd(market.vol24)} />
            <Stat label="Open interest" value={usd(market.oiUsd)} hideOnPhone />
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wide font-bold text-emerald-200/50 truncate">Next funding</p>
              <p className="font-black text-[13px] truncate">
                <span className={market.funding >= 0 ? "text-amber-300" : "text-sky-300"}>{(market.funding * 100).toFixed(4)}%</span>{" "}
                <span className="text-emerald-100/55 text-[11px]">
                  (<FundingCountdown />)
                </span>
              </p>
              <p className="text-[10px] text-emerald-100/45 truncate">{market.funding >= 0 ? "longs pay shorts" : "shorts pay longs"}, hourly</p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-emerald-200/50">{mErr || "Loading Hyperliquid markets…"}</p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_270px_330px] gap-3">
        {/* chart */}
        <div className="space-y-3 min-w-0 md:col-span-2 xl:col-span-1">
          <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-2">
            <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
            <div className="flex gap-1 overflow-x-auto no-scrollbar">
              {Object.keys(HL_INTERVALS).map((i) => (
                <button key={i} type="button" onClick={() => { setIntervalId(i); setPeriod(""); }} className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-black ${interval === i ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white bg-[#040a07] border border-emerald-900/70"}`}>
                  {i}
                </button>
              ))}
            </div>
            {/* one-tap trade: sell at the best bid / buy at the best ask, size in the coin */}
            <div className="flex items-stretch gap-1" title="Quick market order with the order box's leverage">
              <button type="button" onClick={() => quickTrade(false)} className="px-2.5 rounded-lg text-white text-[11px] font-black leading-tight" style={{ background: SHORT }}>
                <span className="block font-mono">{bestBid ? px(bestBid) : "—"}</span>Sell
              </button>
              <input value={quickQty} onChange={(e) => setQuickQty(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={market ? `${tk(coin)} qty` : "qty"} aria-label={`Quick order size in ${tk(coin)}`} className="w-20 text-center bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-1.5 text-xs text-white font-mono outline-none" />
              <button type="button" onClick={() => quickTrade(true)} className="px-2.5 rounded-lg text-white text-[11px] font-black leading-tight" style={{ background: LONG }}>
                <span className="block font-mono">{bestAsk ? px(bestAsk) : "—"}</span>Buy
              </button>
            </div>
            </div>
            <AnalyzerChart key={`${coin}:${interval}:${period}`} candles={candles} loading={loading} intervalSec={HL_INTERVALS[interval]} height={phone ? 300 : 500} visibleBars={period ? RANGES[period][1] : 0} storageKey={`lab:hl:${coin}`} title={`${tk(coin)}-USD${market?.name ? ` (${market.name})` : ""} · Hyperliquid`} emptyText="Loading Hyperliquid candles…" />
            {/* period buttons and the local clock, like an exchange's chart footer */}
            <div className="flex items-center justify-between gap-2 mt-1.5 px-1">
              <div className="flex gap-3">
                {Object.keys(RANGES).map((r) => (
                  <button key={r} type="button" onClick={() => { setIntervalId(RANGES[r][0]); setPeriod(r); }} title={`Last ${r} (${RANGES[r][0]} candles)`} className={`text-[12px] font-black ${period === r ? "text-white underline underline-offset-4 decoration-emerald-400" : "text-emerald-200/55 hover:text-white"}`}>
                    {r}
                  </button>
                ))}
              </div>
              <ChartClock />
            </div>
          </div>
        </div>


        {/* order book and live trades, one panel with tabs (beside the chart on wide screens) */}
        <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 min-w-0 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex gap-3">
              {[["book", "Order book"], ["trades", "Trades"]].map(([id, label]) => (
                <button key={id} type="button" onClick={() => setBookTab(id)} className={`whitespace-nowrap text-[13px] font-black pb-0.5 border-b-2 ${bookTab === id ? "text-white border-emerald-400" : "text-emerald-200/50 border-transparent hover:text-white"}`}>
                  {label}
                  {id === "trades" && <span className="ml-1 inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse align-middle" />}
                </button>
              ))}
            </div>
            {bookTab === "book" && (
              <div className="flex items-center gap-1">
                {[["both", "Bids and asks"], ["bids", "Bids only"], ["asks", "Asks only"]].map(([v, label]) => (
                  <button key={v} type="button" onClick={() => setBookView(v)} title={label} className={`w-5 h-5 rounded grid gap-[1px] p-[3px] ${bookView === v ? "bg-white/10" : "opacity-50 hover:opacity-100"}`}>
                    <span className="rounded-[1px]" style={{ background: v === "bids" ? LONG : SHORT }} />
                    <span className="rounded-[1px]" style={{ background: v === "asks" ? SHORT : LONG }} />
                  </button>
                ))}
              <select value={bookGroup ?? ""} onChange={(e) => setBookGroup(e.target.value ? Number(e.target.value) : null)} title="Group prices" className="bg-[#040a07] border border-emerald-900/70 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-emerald-100 outline-none">
                {GROUPS.map((g) => (
                  <option key={g ?? "x"} value={g ?? ""}>
                    {stepLabel(groupStep(mid, g))}
                  </option>
                ))}
              </select>
              </div>
            )}
          </div>
          {bookTab === "book" ? (
            <>
              <div className="grid grid-cols-3 text-[10px] font-bold text-emerald-200/45 mb-1">
                <span>Price</span>
                <span className="text-right">Size ({tk(coin)})</span>
                <button type="button" onClick={() => rate > 0 && setBookCcy((c) => (c === "usd" ? "inr" : "usd"))} title={rate > 0 ? "Show totals in $ or ₹" : undefined} className="text-right font-bold hover:text-white">
                  Total ({bookCcy === "inr" && rate > 0 ? "₹" : "$"}){rate > 0 ? " ⇄" : ""}
                </button>
              </div>
              {asks.map((l, i) => (
                <button type="button" key={`a${i}`} onClick={() => { setKind("limit"); setLimitPx(String(Number(l.px))); }} title="Use this price for a limit order" className="relative w-full grid grid-cols-3 text-[11px] font-mono py-[1px] text-left hover:bg-white/5">
                  <span className="absolute inset-y-0 right-0 bg-red-500/10" style={{ width: `${((Number(l.sz) * Number(l.px)) / maxLvl) * 100}%` }} />
                  <span className="relative" style={{ color: SHORT }}>{px(Number(l.px))}</span>
                  <span className="relative text-right text-white/80">{Number(l.sz)}</span>
                  <span className="relative text-right text-white/50">{bookCcy === "inr" && rate > 0 ? inrShort(Number(l.sz) * Number(l.px) * rate) : usd(Number(l.sz) * Number(l.px), 0)}</span>
                </button>
              ))}
              <div className="flex items-center justify-between text-[11px] my-1 px-0.5">
                <b className={`font-mono text-sm ${market?.chg24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{mid ? px(mid) : "…"}</b>
                <span className="text-emerald-200/50">{bestAsk && bestBid ? `spread ${(((bestAsk - bestBid) / mid) * 100).toFixed(3)}%` : "Loading book…"}</span>
              </div>
              {bids.map((l, i) => (
                <button type="button" key={`b${i}`} onClick={() => { setKind("limit"); setLimitPx(String(Number(l.px))); }} title="Use this price for a limit order" className="relative w-full grid grid-cols-3 text-[11px] font-mono py-[1px] text-left hover:bg-white/5">
                  <span className="absolute inset-y-0 right-0 bg-emerald-500/10" style={{ width: `${((Number(l.sz) * Number(l.px)) / maxLvl) * 100}%` }} />
                  <span className="relative" style={{ color: LONG }}>{px(Number(l.px))}</span>
                  <span className="relative text-right text-white/80">{Number(l.sz)}</span>
                  <span className="relative text-right text-white/50">{bookCcy === "inr" && rate > 0 ? inrShort(Number(l.sz) * Number(l.px) * rate) : usd(Number(l.sz) * Number(l.px), 0)}</span>
                </button>
              ))}
              {bidShare != null && (
                <div className="mt-2">
                  <div className="flex h-1.5 rounded-full overflow-hidden">
                    <span style={{ width: `${bidShare}%`, background: LONG }} />
                    <span className="flex-1" style={{ background: SHORT }} />
                  </div>
                  <div className="flex justify-between text-[10px] font-bold mt-0.5">
                    <span style={{ color: LONG }}>Bids {bidShare.toFixed(0)}%</span>
                    <span style={{ color: SHORT }}>{(100 - bidShare).toFixed(0)}% Asks</span>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="grid grid-cols-3 text-[10px] font-bold text-emerald-200/45 mb-1">
                <span>Price</span>
                <span className="text-right">Size ({tk(coin)})</span>
                <span className="text-right">Time</span>
              </div>
              <div className="overflow-y-auto max-h-[30rem]">
                {trades.length ? (
                  trades.slice(0, phone ? 16 : 30).map((t) => (
                    <div key={t.tid} className="grid grid-cols-3 text-[11px] font-mono py-[1px]">
                      <span style={{ color: t.side === "B" ? LONG : SHORT }}>{px(Number(t.px))}</span>
                      <span className="text-right text-white/80">{Number(t.sz)}</span>
                      <span className="text-right text-white/45">{timeAgo(t.time)}</span>
                    </div>
                  ))
                ) : (
                  <p className="text-[11px] text-emerald-200/50">Loading trades…</p>
                )}
              </div>
            </>
          )}
        </div>

        {/* account + order box */}
        <div className="space-y-3">
          {/* order form: in the column on wide screens, a bottom sheet on phones and tablets */}
          {sheet && <div className="fixed inset-0 z-[65] bg-black/60 xl:hidden" onClick={() => setSheet(false)} />}
          <div
            className={`${sheet ? "fixed inset-x-0 bottom-0 z-[70] max-h-[88vh] overflow-y-auto rounded-t-2xl border-t border-emerald-500/40 shadow-2xl pb-[max(12px,env(safe-area-inset-bottom))]" : "hidden"} xl:static xl:block xl:max-h-none xl:overflow-visible xl:rounded-2xl xl:border xl:border-emerald-900/70 xl:shadow-none xl:z-auto xl:pb-3 bg-[#08130e] p-3 space-y-2.5`}
          >
            <div className="flex items-center justify-between xl:hidden">
              <p className="font-black text-white text-sm flex items-center gap-1.5">
                <HlLogo coin={coin} size={18} />
                {tk(coin)}-USD <span className="font-mono text-emerald-200/70 text-xs">{px(market?.mark)}</span>
              </p>
              <button type="button" onClick={() => setSheet(false)} className="p-1 text-emerald-200/70" title="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            {sheet && !wallet && (
              <div className="space-y-1.5 xl:hidden">
                <p className="text-[11.5px] font-black text-white">Connect an EVM wallet to trade</p>
                {walletButtons}
              </div>
            )}
            {/* margin mode and leverage, like an exchange's two dropdowns */}
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <select value={cross ? "cross" : "isolated"} onChange={(e) => setCross(e.target.value === "cross")} disabled={market?.onlyIsolated} title="Cross: your whole account backs the position. Isolated: only this position's margin is at risk." className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-xs font-black text-white outline-none">
                {!market?.onlyIsolated && <option value="cross">Cross</option>}
                <option value="isolated">Isolated</option>
              </select>
              <div className="relative">
                <button type="button" onClick={() => setLevOpen((v) => !v)} className={`h-full min-w-[64px] bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 text-xs font-black ${lev > 10 ? "text-amber-300" : "text-white"}`}>
                  {lev}× ▾
                </button>
                {levOpen && (
                  <div className="absolute right-0 z-30 mt-1 w-64 bg-[#040a07] border border-emerald-500/40 rounded-xl p-3 shadow-2xl space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-black text-white">
                      <span>Leverage</span>
                      <span className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => setLev((l) => Math.max(1, l - 1))} className="w-6 h-6 rounded border border-emerald-900/70">−</button>
                        <input
                          value={levText !== "" ? levText : String(lev)}
                          onChange={(e) => setLevText(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
                          onBlur={() => {
                            const v = Math.round(num(levText));
                            if (v >= 1) setLev(Math.min(v, market?.maxLeverage || 20));
                            setLevText("");
                          }}
                          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                          inputMode="numeric"
                          aria-label="Leverage"
                          className="w-11 text-center bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded px-1 py-0.5 text-xs font-black text-white outline-none"
                        />
                        <button type="button" onClick={() => setLev((l) => Math.min(market?.maxLeverage || 20, l + 1))} className="w-6 h-6 rounded border border-emerald-900/70">+</button>
                      </span>
                    </div>
                    <input type="range" min={1} max={market?.maxLeverage || 20} value={lev} onChange={(e) => setLev(Number(e.target.value))} className="w-full accent-emerald-500" />
                    <div className="flex gap-1">
                      {levChips(market?.maxLeverage || 20).map((l) => (
                        <button key={l} type="button" onClick={() => setLev(l)} className={`flex-1 py-0.5 rounded text-[10.5px] font-black ${lev === l ? "bg-emerald-500/20 text-emerald-200" : "text-emerald-200/55"}`}>
                          {l}×
                        </button>
                      ))}
                    </div>
                    <p className="text-[10px] text-emerald-100/50">Max {market?.maxLeverage || "—"}× on {tk(coin)}, set by Hyperliquid for each market.</p>
                    {lev > 10 && <p className="text-[10.5px] text-amber-300">A {(100 / lev).toFixed(1)}% move against you can liquidate the position.</p>}
                    <button type="button" onClick={() => setLevOpen(false)} className="w-full py-1.5 rounded-lg bg-emerald-500 text-black text-xs font-black">Done</button>
                  </div>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[["long", "Long"], ["short", "Short"]].map(([id, label]) => (
                <button key={id} type="button" onClick={() => setSide(id)} className={`py-2 rounded-lg text-sm font-black border ${side === id ? "" : "text-emerald-100/55 border-emerald-900/70 hover:text-white"}`} style={side === id ? { color: id === "long" ? LONG : SHORT, borderColor: id === "long" ? LONG : SHORT, background: id === "long" ? "rgba(22,199,132,0.08)" : "rgba(234,57,67,0.08)" } : undefined}>
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-4 text-[12.5px] font-black">
              {[["market", "Market"], ["limit", "Limit"], ["maker", "Low fee"]].map(([id, label]) => (
                <button key={id} type="button" onClick={() => setKind(id)} title={id === "maker" ? "Post-only order at the best price on your side: maker fee, about a third of the market-order fee" : undefined} className={`${kind === id ? "text-white" : "text-emerald-200/50 hover:text-white"} ${id === "maker" ? "inline-flex items-center gap-1" : ""}`}>
                  {label}
                  {id === "maker" && <span className="text-[9px] font-black px-1 rounded bg-emerald-500/20 text-emerald-300">−{Math.round((1 - makerTotalPct / takerTotalPct) * 100)}%</span>}
                </button>
              ))}
              <select value={stopKind ? kind : ""} onChange={(e) => e.target.value && setKind(e.target.value)} className={`appearance-none bg-transparent outline-none font-black cursor-pointer ${stopKind ? "text-white" : "text-emerald-200/50"}`} aria-label="Stop order type">
                {!stopKind && <option value="">Stop ▾</option>}
                <option value="stopLimit">Stop limit ▾</option>
                <option value="stopMarket">Stop market ▾</option>
              </select>
              <button type="button" onClick={() => setCalc(true)} title="Futures calculator" className="ml-auto text-emerald-200/60 hover:text-white">
                <Calculator className="w-4 h-4" />
              </button>
            </div>
            {stopKind && (
              <div>
                <div className="flex items-stretch bg-[#040a07] border border-emerald-900/70 focus-within:border-emerald-400 rounded-lg">
                  <input value={stopPx} onChange={(e) => setStopPx(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={`Stop price (mark ${px(markNow)})`} className="flex-1 min-w-0 bg-transparent px-2.5 py-2 text-sm text-white font-mono outline-none" />
                  <button type="button" onClick={() => stepPrice(stopPx, setStopPx, -1)} className="px-2.5 text-emerald-200/70 border-l border-emerald-900/70">−</button>
                  <button type="button" onClick={() => stepPrice(stopPx, setStopPx, 1)} className="px-2.5 text-emerald-200/70 border-l border-emerald-900/70">+</button>
                </div>
                {stopDir && (
                  <span className="block text-[10.5px] text-emerald-100/55 mt-0.5">
                    Triggers when the mark price {stopDir} to {px(num(stopPx))}, then {kind === "stopMarket" ? "fills at market" : `places a limit at ${limitPx ? px(num(limitPx)) : "your limit price"}`}.
                  </span>
                )}
              </div>
            )}
            {kind === "market" ? (
              <div className="flex items-center bg-[#040a07] border border-emerald-900/50 rounded-lg px-2.5 py-2 text-sm text-emerald-100/45">Market price</div>
            ) : kind === "maker" ? (
              <div className="bg-[#040a07] border border-emerald-900/50 rounded-lg px-2.5 py-2 text-[11.5px] text-emerald-100/70">
                <span className="flex justify-between">
                  <span>{isLong ? "Best bid" : "Best ask"} (joins the book)</span>
                  <b className="font-mono text-white">{entry ? px(entry) : "…"}</b>
                </span>
                <span className="block text-[10.5px] text-emerald-100/50 mt-0.5">
                  Waits for someone to trade with it, so it may not fill at once. Fee {makerTotalPct.toFixed(3)}% instead of {takerTotalPct.toFixed(3)}% for a market order.
                </span>
              </div>
            ) : (
              <div className="flex items-stretch bg-[#040a07] border border-emerald-900/70 focus-within:border-emerald-400 rounded-lg">
                <input value={limitPx} onChange={(e) => setLimitPx(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={`Limit price${mid ? ` (${px(mid)})` : ""}`} className="flex-1 min-w-0 bg-transparent px-2.5 py-2 text-sm text-white font-mono outline-none" />
                {mid > 0 && (
                  <button type="button" onClick={() => setLimitPx(String(Number(((isLong ? bestBid : bestAsk) || mid).toPrecision(6))))} className="px-2 text-[10.5px] font-black text-emerald-300">
                    {isLong ? "Bid" : "Ask"}
                  </button>
                )}
                <button type="button" onClick={() => stepPrice(limitPx, setLimitPx, -1)} className="px-2.5 text-emerald-200/70 border-l border-emerald-900/70">−</button>
                <button type="button" onClick={() => stepPrice(limitPx, setLimitPx, 1)} className="px-2.5 text-emerald-200/70 border-l border-emerald-900/70">+</button>
              </div>
            )}
            <div>
              <div className="flex items-stretch bg-[#040a07] border border-emerald-900/70 focus-within:border-emerald-400 rounded-lg">
                <input value={sizeUsd} onChange={(e) => setSizeUsd(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Size" className="flex-1 min-w-0 bg-transparent px-2.5 py-2 text-sm text-white font-mono outline-none" />
                <select value={sizeUnit} onChange={(e) => changeUnit(e.target.value)} aria-label="Size unit" className="bg-transparent border-l border-emerald-900/70 px-2 text-xs font-black text-white outline-none">
                  {UNITS.filter(([u]) => u !== "inr" || rate > 0).map(([u, label]) => (
                    <option key={u} value={u}>
                      {u === "coin" ? tk(coin) : label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-between text-[10.5px] text-emerald-100/50 mt-0.5">
                <span>
                  ≈ {sizeCoin ? `${sizeCoin} ${tk(coin)}` : `0 ${tk(coin)}`}
                  {notional > 0 ? ` · ${usd(realNotional)}${sizeUnit === "margin" ? " position" : ""}` : ""}
                  {rate > 0 && notional > 0 && sizeUnit !== "inr" ? ` · ${inr(realNotional, rate)}` : ""}
                </span>
                <span title={`Hyperliquid's minimum is a $${MIN_ORDER_USD} position; your margin is that ÷ leverage`}>
                  min ${MIN_ORDER_USD} position = ${(minMarginUsd || MIN_ORDER_USD / lev).toFixed(2)} margin at {lev}×
                </span>
              </div>
              <div className="flex justify-end text-[10.5px] text-emerald-100/50">
                Max {isLong ? "Long" : "Short"}:{" "}
                <b className="ml-1 text-white/80">
                  {wallet && hasFunds && buyingPower > 0 ? `${usd(buyingPower * 0.98)}${rate > 0 ? ` · ${inr(buyingPower * 0.98, rate)}` : ""} at ${lev}×` : "—"}
                </b>
              </div>
            </div>
            {/* % of buying power, 0-100 with five stops */}
            <div className="relative pt-1">
              <input type="range" min={0} max={100} step={1} value={sizePct} disabled={!(wallet && hasFunds)} onChange={(e) => setSizeFromUsd(buyingPower * (Number(e.target.value) / 100) * 0.98)} className="w-full accent-emerald-500 disabled:opacity-40" aria-label="Size as % of buying power" />
              <div className="flex justify-between text-[10px] font-bold text-emerald-200/50 -mt-0.5">
                {[0, 25, 50, 75, 100].map((p) => (
                  <button key={p} type="button" disabled={!(wallet && hasFunds)} onClick={() => setSizeFromUsd(buyingPower * (p / 100) * 0.98)} className="hover:text-white disabled:hover:text-emerald-200/50">
                    {p}%
                  </button>
                ))}
              </div>
            </div>
            <div className="text-[11.5px] space-y-1">
              <div className="flex justify-between"><span className="text-emerald-200/55">Available</span><b className="font-mono text-white">{wallet && acct ? `${usd(freeHere)}${rate > 0 ? ` · ${inr(freeHere, rate)}` : ""}` : "—"}</b></div>
              <div className="flex justify-between"><span className="text-emerald-200/55">Margin</span><b className="font-mono text-white">{margin && !reduceOnly ? `${usd(margin)}${rate > 0 ? ` · ${inr(margin, rate)}` : ""}` : "—"}</b></div>
              <div className="flex justify-between">
                <span className="text-emerald-200/55 underline decoration-dotted" title={cross ? "Shown as if isolated; a cross position's real liquidation price depends on the whole account" : undefined}>Est. liq. price</span>
                <b className="font-mono" style={{ color: SHORT }}>{sizeCoin && liq && !reduceOnly ? px(liq) : "—"}</b>
              </div>
              <div className="flex justify-between"><span className="text-emerald-200/55">{kind === "market" ? "Est. entry" : "Entry"}</span><b className="font-mono text-white">{px(entry)}</b></div>
              <div className="flex justify-between"><span className="text-emerald-200/55">Fees ({feeRate.toFixed(3)}%{isMakerOrder ? " maker" : kind === "limit" ? " if it rests" : ""})</span><b className="font-mono text-white">{fees ? usd(fees, 3) : "—"}</b></div>
              {kind === "market" && realNotional > 0 && takerTotalPct > makerTotalPct && (
                <button type="button" onClick={() => setKind("maker")} className="w-full text-left text-[10.5px] text-emerald-300 hover:text-white">
                  Save {usd((realNotional * (takerTotalPct - makerTotalPct)) / 100, 3)} with a Low fee order ({makerTotalPct.toFixed(3)}%) →
                </button>
              )}
              {cdcxNow > 0 && feeRate > 0 && feeRate < cdcxNow && (
                <p className="text-[10.5px] text-emerald-300/80">
                  {(((cdcxNow - feeRate) / cdcxNow) * 100).toFixed(0)}% less than CoinDCX ({cdcxNow.toFixed(4).replace(/0+$/, "")}% with GST)
                </p>
              )}
              {(myFees?.refDisc > 0 || myFees?.stakeDisc > 0) && (
                <p className="text-[10.5px] text-emerald-300/80">
                  Hyperliquid also takes {[myFees.stakeDisc > 0 && `${myFees.stakeDisc.toFixed(0)}% off for your HYPE staking`, myFees.refDisc > 0 && `${myFees.refDisc.toFixed(0)}% off as a referred trader`].filter(Boolean).join(" and ")}.
                </p>
              )}
            </div>
            {tpslAllowed && !tpslOn && (
              <button type="button" onClick={() => setTpslOn(true)} className="w-full py-2 rounded-lg border border-emerald-900/70 text-xs font-black text-white hover:border-emerald-400/60">
                + Add TP / SL
              </button>
            )}
            {tpslOn && tpslAllowed && (
              <div className="space-y-1">
                <button type="button" onClick={() => { setTpslOn(false); setTpPx(""); setSlPx(""); }} className="text-[10.5px] font-black text-emerald-200/60 hover:text-white">− Remove TP / SL</button>
                <TpslInputs isLong={isLong} entry={entry} size={sizeCoin} margin={margin} tp={tpPx} setTp={setTpPx} sl={slPx} setSl={setSlPx} />
              </div>
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {kind === "limit" && (
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-100/75 cursor-pointer select-none" title="Only adds to the book (maker fee); cancelled if it would fill at once">
                  <input type="checkbox" checked={postOnly} onChange={(e) => setPostOnly(e.target.checked)} className="accent-emerald-500" />
                  Post only
                </label>
              )}
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-100/75 cursor-pointer select-none" title="Can only shrink or close a position you hold, never open or grow one">
                <input type="checkbox" checked={reduceOnly} onChange={(e) => setReduceOnly(e.target.checked)} className="accent-emerald-500" />
                Reduce only
              </label>
            </div>
            {(sizeErr || tpslErr || (stopKind && notional > 0 && stopErr)) && <p className="text-[11px] text-red-300">{sizeErr || tpslErr || stopErr}</p>}
            <button
              type="button"
              disabled={wallet && hasFunds && tradeReady ? !canSubmit : false}
              onClick={orderButton}
              className="w-full py-2.5 rounded-xl text-sm font-black text-white disabled:opacity-40"
              style={{ background: sideColor }}
            >
              {!wallet ? "Connect a wallet to trade" : !hasFunds ? "Deposit USDC to trade" : !tradeReady ? "Enable trading first" : `${stopKind ? "Place stop · " : ""}${isLong ? "Buy / Long" : "Sell / Short"}`}
            </button>
            {msg && sheet && (
              <div className={`flex items-start gap-1.5 text-[11.5px] rounded-lg px-2.5 py-2 ${msg.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-red-500/10 text-red-200"}`}>
                {msg.ok ? <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" /> : <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />} {msg.text}
              </div>
            )}
          </div>
          <div ref={accountRef} className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 space-y-2.5 scroll-mt-20">
            {!wallet ? (
              <>
                <p className="font-black text-white text-sm flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-emerald-300" /> Connect an EVM wallet
                </p>
                {walletButtons}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white truncate">
                    {wallet.name} · {wallet.user.slice(0, 6)}…{wallet.user.slice(-4)}
                  </span>
                  <button type="button" onClick={disconnect} title="Disconnect" className="text-emerald-200/60 hover:text-white">
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
                <div className="text-[12px] space-y-1.5">
                  <div className="flex justify-between items-baseline">
                    <span className="font-black text-white">Current value</span>
                    <span className="text-right">
                      <b className="font-mono text-white text-sm">{rate > 0 ? inr(equity, rate) : usd(equity)}</b>
                      {rate > 0 && <span className="block text-[10.5px] text-emerald-100/50 font-mono">{usd(equity)}</span>}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-emerald-200/55">Available{split ? ` (${POOL_LABEL[market?.dex || ""]})` : ""}</span>
                    <b className="font-mono text-white">{usd(freeHere)}{rate > 0 ? ` · ${inr(freeHere, rate)}` : ""}</b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-emerald-200/55">Locked margin</span>
                    <b className="font-mono text-white">{usd(marginUsed)}{rate > 0 && marginUsed > 0 ? ` · ${inr(marginUsed, rate)}` : ""}</b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-emerald-200/55">Unrealised P&L</span>
                    <b className={`font-mono ${upnl > 0 ? "text-emerald-400" : upnl < 0 ? "text-red-400" : "text-white"}`}>{positions.length ? signedUsd(upnl) : "—"}</b>
                  </div>
                </div>
                {split && (acct.groups[""].value > 0 || acct.groups[XYZ_DEX].value > 0 || acct.spotUsdc >= 0.01) && (
                  <p className="text-[10.5px] text-emerald-100/55">
                    Crypto {usd(acct.groups[""].value)} · Gold & stocks {usd(acct.groups[XYZ_DEX].value)}
                    {acct.spotUsdc >= 0.01 ? ` · Spot ${usd(acct.spotUsdc)}` : ""}
                  </p>
                )}
                {split && market && freeHere < 1 && (freeOther >= 1 || acct.spotUsdc >= 1) && (
                  <div className="bg-sky-500/10 border border-sky-400/30 rounded-xl p-2 text-[11px] text-sky-100/85 space-y-1.5">
                    <p>
                      {market.dex ? "Gold, oil, index, stock and forex markets" : "Crypto markets"} use their own USDC balance on Hyperliquid. Move some USDC there: one
                      wallet signature, no gas, no fee.
                    </p>
                    <button type="button" onClick={() => openMove(freeOther >= 1 ? otherDex : "spot")} className="w-full rounded-lg bg-sky-400 text-black py-1.5 font-black">
                      Move USDC to {POOL_LABEL[market.dex || ""]}
                    </button>
                  </div>
                )}
                <div className={`grid ${split ? "grid-cols-3" : "grid-cols-2"} gap-1.5`}>
                  <button type="button" onClick={() => { setMoneyBox(moneyBox === "deposit" ? "" : "deposit"); setAmt(""); }} className="inline-flex items-center justify-center gap-1 bg-emerald-500/15 border border-emerald-500/40 rounded-lg py-1.5 text-xs font-black text-emerald-200">
                    <ArrowDownToLine className="w-3.5 h-3.5" /> Add
                  </button>
                  <button type="button" disabled={!hasFunds} onClick={() => { setMoneyBox(moneyBox === "withdraw" ? "" : "withdraw"); setAmt(""); }} className="inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-900/70 rounded-lg py-1.5 text-xs font-black text-emerald-200 disabled:opacity-40">
                    <ArrowUpFromLine className="w-3.5 h-3.5" /> Remove
                  </button>
                  {split && (
                    <button type="button" disabled={!hasFunds} onClick={() => (moneyBox === "move" ? setMoneyBox("") : openMove(acct.groups[otherDex]?.free >= 0.01 ? otherDex : market?.dex || ""))} className="inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-900/70 rounded-lg py-1.5 text-xs font-black text-emerald-200 disabled:opacity-40">
                      Move
                    </button>
                  )}
                </div>
                {moneyBox === "move" && split && (
                  <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 space-y-1.5">
                    <div className="flex gap-1 flex-wrap">
                      {[["", "Crypto → Gold & stocks"], [XYZ_DEX, "Gold & stocks → Crypto"], ...(acct.spotUsdc >= 0.01 ? [["spot", `Spot → ${POOL_LABEL[market?.dex || ""]}`]] : [])].map(([f, label]) => (
                        <button key={f || "main"} type="button" onClick={() => { setMoveFrom(f); setAmt(""); }} className={`px-2 py-1 rounded-md text-[10.5px] font-black ${moveFrom === f ? "bg-emerald-500 text-black" : "text-emerald-200/70 border border-emerald-900/70"}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-emerald-100/60">
                      Moves USDC inside your Hyperliquid account from {POOL_LABEL[moveFrom]} to {POOL_LABEL[moveTo]}. Free, one wallet signature. Available: {moveMax.toFixed(2)} USDC.
                    </p>
                    <div className="flex gap-1.5">
                      <input value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="USDC" className="flex-1 min-w-0 bg-[#08130e] border border-emerald-900/70 rounded-lg px-2 py-1.5 text-xs text-white outline-none" />
                      <button type="button" onClick={() => setAmt(String(Math.floor(moveMax * 100) / 100))} className="px-2 text-[11px] font-black text-emerald-300">Max</button>
                      <button type="button" disabled={Boolean(busy)} onClick={doMove} className="px-3 rounded-lg bg-emerald-500 text-black text-xs font-black disabled:opacity-50">
                        {busy === "move" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Move"}
                      </button>
                    </div>
                  </div>
                )}
                {(moneyBox === "deposit" || moneyBox === "withdraw") && (
                  <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 space-y-1.5">
                    <p className="text-[11px] text-emerald-100/60">
                      {moneyBox === "deposit"
                        ? `Sends USDC from your wallet on Arbitrum to Hyperliquid (minimum ${MIN_DEPOSIT} USDC; smaller deposits are lost). It lands in your Crypto balance${split ? "; use Move to trade gold or stocks with it" : ""}. Your wallet: ${arbBal == null ? "checking…" : `${arbBal.toFixed(2)} USDC`}.`
                        : `Sends USDC from Hyperliquid to this wallet on Arbitrum. Hyperliquid charges 1 USDC. Available: ${withdrawable.toFixed(2)} USDC${split ? " (from your Crypto balance; move USDC back from Gold & stocks first if needed)" : ""}.`}
                    </p>
                    <div className="flex gap-1.5">
                      <input value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="USDC" className="flex-1 min-w-0 bg-[#08130e] border border-emerald-900/70 rounded-lg px-2 py-1.5 text-xs text-white outline-none" />
                      <button type="button" onClick={() => setAmt(String(Math.floor((moneyBox === "deposit" ? arbBal || 0 : withdrawable) * 100) / 100))} className="px-2 text-[11px] font-black text-emerald-300">Max</button>
                      <button type="button" disabled={Boolean(busy)} onClick={moneyBox === "deposit" ? deposit : withdraw} className="px-3 rounded-lg bg-emerald-500 text-black text-xs font-black disabled:opacity-50">
                        {busy === moneyBox ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : moneyBox === "deposit" ? "Deposit" : "Withdraw"}
                      </button>
                    </div>
                  </div>
                )}
                {ready.checked && hasFunds && !tradeReady && (
                  <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-2.5 space-y-1.5">
                    <p className="text-[11.5px] text-emerald-100/80">
                      One-time setup: your wallet approves a trading key kept in this browser (it can place and cancel orders, never withdraw)
                      {ready.feeOn ? " and CreateCrypto's fee (your total always stays under CoinDCX's)" : ""}. {ready.feeOn ? "Two signatures, no gas." : "One signature, no gas."}
                    </p>
                    <button type="button" disabled={busy === "enable"} onClick={enable} className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black rounded-lg py-2 text-xs font-black disabled:opacity-50">
                      {busy === "enable" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />} Enable trading
                    </button>
                  </div>
                )}
                {wallet && acct && !hasFunds && <p className="text-[11.5px] text-emerald-100/60">Deposit USDC to start trading futures.</p>}
              </>
            )}
            {msg && !sheet && (
              <div className={`flex items-start gap-1.5 text-[11.5px] rounded-lg px-2.5 py-2 ${msg.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-red-500/10 text-red-200"}`}>
                {msg.ok ? <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" /> : <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />} {msg.text}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* positions, orders, history */}
      {wallet && (
        <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex gap-4 overflow-x-auto no-scrollbar border-b border-emerald-900/70 w-full sm:w-auto">
              {[
                ["positions", `Active positions${posShown.length ? ` (${posShown.length})` : ""}`],
                ["orders", `Open orders${plainOrders.length ? ` (${plainOrders.length})` : ""}`],
                ["ledger", "Transaction history"],
                ["orderHistory", "Order history"],
                ["history", "Trades"],
                ["funding", "Funding"],
              ].map(([id, label]) => (
                <button key={id} type="button" onClick={() => setTab(id)} className={`shrink-0 pb-1.5 -mb-px text-xs font-black border-b-2 ${tab === id ? "text-white border-emerald-400" : "text-emerald-200/55 border-transparent hover:text-white"}`}>
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-100/70 cursor-pointer select-none ml-auto">
              <input type="checkbox" checked={hideOther} onChange={(e) => setHideOther(e.target.checked)} className="accent-emerald-500" />
              Hide other markets
            </label>
            {tab === "positions" && posShown.length > 0 && (
              <button type="button" disabled={Boolean(busy)} onClick={closeAll} className="px-2.5 py-1 rounded-lg text-xs font-black text-white disabled:opacity-40" style={{ background: SHORT }}>
                {busy === "closeall" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Close all"}
              </button>
            )}
            {tab === "orders" && orders.length > 1 && (
              <button type="button" disabled={Boolean(busy)} onClick={cancelAll} className="px-2.5 py-1 rounded-lg text-xs font-black text-white bg-[#040a07] border border-emerald-900/70 disabled:opacity-40">
                {busy === "cancelall" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Cancel all"}
              </button>
            )}
          </div>

          {tab === "positions" && (
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[11.5px] min-w-[900px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase text-emerald-200/50">
                    <SortTh k="name" className="py-1">Name / side</SortTh><SortTh k="lev">Leverage</SortTh><SortTh k="margin">Margin</SortTh><SortTh k="size">Size</SortTh><SortTh k="pnl">Active P&L</SortTh><SortTh k="roe">ROE</SortTh><th>Avg. entry</th><th>Mark</th><th>Liq. price</th><th>TP / SL</th><th className="text-right">Close position</th>
                  </tr>
                </thead>
                <tbody>
                  {posShown.map((p) => {
                    const szi = Number(p.szi), long = szi > 0;
                    const m = markets.find((x) => x.coin === p.coin);
                    const pnl = Number(p.unrealizedPnl), roe = Number(p.returnOnEquity) * 100;
                    const { tp: tpO, sl: slO } = tpslOf(p.coin);
                    return (
                      <tr key={p.coin} className="border-t border-emerald-950 align-middle">
                        <td className="py-2">
                          <button type="button" onClick={() => m && pickMarket(m)} className="font-black text-white text-left flex items-center gap-2">
                            <HlLogo coin={p.coin} size={22} />
                            <span>
                              {tk(p.coin)}-USD <span className="block text-[10.5px]" style={{ color: long ? LONG : SHORT }}>{long ? "Long" : "Short"}</span>
                            </span>
                          </button>
                        </td>
                        <td className="text-white/80">{p.leverage?.value}× <span className="text-emerald-200/45">{p.leverage?.type === "cross" ? "cross" : "isolated"}</span></td>
                        <td className="font-mono text-white/85">
                          {usd(Number(p.marginUsed))}
                          {p.leverage?.type === "isolated" && m && (
                            <button type="button" onClick={() => setMarginBox({ coin: p.coin, asset: m.asset, add: true, amt: "", margin: Number(p.marginUsed), liq: Number(p.liquidationPx) || 0 })} title="Add or remove margin" className="ml-1 align-middle text-emerald-300">
                              <PlusCircle className="w-3.5 h-3.5 inline" />
                            </button>
                          )}
                        </td>
                        <td className="font-mono text-white/85">{Math.abs(szi)} {tk(p.coin)}<span className="block text-[10px] text-emerald-200/45">{usd(Number(p.positionValue))}</span></td>
                        <td className="font-mono font-black" style={{ color: pnl >= 0 ? LONG : SHORT }}>{signedUsd(pnl)}</td>
                        <td className="font-mono" style={{ color: roe >= 0 ? LONG : SHORT }}>{pct(roe, 2)}</td>
                        <td className="font-mono text-white/85">{px(Number(p.entryPx))}</td>
                        <td className="font-mono text-white/85">{px(m?.mark)}</td>
                        <td className="font-mono text-red-400">{p.liquidationPx ? px(Number(p.liquidationPx)) : "—"}</td>
                        <td>
                          <button type="button" onClick={() => openTpsl(p)} className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-200/80 hover:text-white">
                            <span style={{ color: LONG }}>{tpO ? px(Number(tpO.triggerPx)) : "—"}</span>/<span style={{ color: SHORT }}>{slO ? px(Number(slO.triggerPx)) : "—"}</span>
                            <Pencil className="w-3 h-3" />
                          </button>
                        </td>
                        <td className="text-right">
                          <button type="button" disabled={Boolean(busy)} onClick={() => closePos(p)} className="px-3 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-white font-black text-[11px] disabled:opacity-40">
                            {busy === `close:${p.coin}` ? <Loader2 className="w-3 h-3 animate-spin" /> : "Market close"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {posShown.length === 0 && (
                    <tr>
                      <td colSpan={11} className="py-10 text-center">
                        <p className="font-black text-white text-sm">No active positions</p>
                        <p className="text-[11.5px] text-emerald-100/50">{hideOther ? `Your ${tk(coin)} position will be shown here.` : "Your active positions will be shown here."}</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {tab === "positions" &&
            (posShown.length ? (
              <div className="space-y-2 md:hidden">
                {posShown.map((p) => {
                  const szi = Number(p.szi), long = szi > 0;
                  const m = markets.find((x) => x.coin === p.coin);
                  const pnl = Number(p.unrealizedPnl), roe = Number(p.returnOnEquity) * 100;
                  const { tp: tpO, sl: slO } = tpslOf(p.coin);
                  return (
                    <div key={p.coin} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <button type="button" onClick={() => m && pickMarket(m)} className="font-black text-white text-sm text-left inline-flex items-center gap-1.5 flex-wrap">
                          <HlLogo coin={p.coin} size={18} />
                          {tk(p.coin)} <span style={{ color: long ? LONG : SHORT }}>{long ? "Long" : "Short"} {p.leverage?.value}×</span>
                          <span className="text-emerald-200/40 font-bold text-[11px]"> {p.leverage?.type === "cross" ? "cross" : "isolated"}</span>
                        </button>
                        <span className="font-mono font-black text-sm" style={{ color: pnl >= 0 ? LONG : SHORT }}>
                          {signedUsd(pnl)} <span className="text-[11px]">({pct(roe, 1)})</span>
                        </span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-1.5 text-[11px]">
                        <Stat label="Size" value={`${Math.abs(szi)} ${tk(p.coin)}`} sub={usd(Number(p.positionValue))} />
                        <Stat label="Entry" value={px(Number(p.entryPx))} />
                        <Stat label="Mark" value={px(m?.mark)} />
                        <Stat label="Liq. price" value={p.liquidationPx ? px(Number(p.liquidationPx)) : "—"} cls="text-red-400" />
                        <Stat label="Margin" value={usd(Number(p.marginUsed))} />
                        <Stat label="Funding paid" value={p.cumFunding?.sinceOpen != null ? signedUsd(-Number(p.cumFunding.sinceOpen)) : "—"} />
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-2">
                        <button type="button" onClick={() => openTpsl(p)} className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-200/80 hover:text-white">
                          <Pencil className="w-3 h-3" />
                          <span>
                            TP <b style={{ color: LONG }}>{tpO ? px(Number(tpO.triggerPx)) : "—"}</b> / SL <b style={{ color: SHORT }}>{slO ? px(Number(slO.triggerPx)) : "—"}</b>
                          </span>
                        </button>
                        <span className="flex gap-1.5">
                          {p.leverage?.type === "isolated" && m && (
                            <button type="button" onClick={() => setMarginBox({ coin: p.coin, asset: m.asset, add: true, amt: "", margin: Number(p.marginUsed), liq: Number(p.liquidationPx) || 0 })} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#08130e] border border-emerald-900/70 text-emerald-200 font-black text-[11px]">
                              <PlusCircle className="w-3 h-3" /> Margin
                            </button>
                          )}
                          <button type="button" disabled={Boolean(busy)} onClick={() => closePos(p)} className="px-3 py-1 rounded-lg bg-[#08130e] border border-emerald-900/70 text-white font-black text-[11px] disabled:opacity-40">
                            {busy === `close:${p.coin}` ? <Loader2 className="w-3 h-3 animate-spin" /> : "Close at market"}
                          </button>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="md:hidden text-[11.5px] text-emerald-100/50">{hideOther ? `No open ${tk(coin)} position.` : "No open positions."}</p>
            ))}

          {tab === "orders" &&
            (plainOrders.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-[11.5px] min-w-[600px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase text-emerald-200/50"><th className="py-1">Market</th><th>Side</th><th>Type</th><th>Price</th><th>Trigger</th><th>Size</th><th /></tr>
                  </thead>
                  <tbody>
                    {plainOrders.map((o) => (
                      <tr key={o.oid} className="border-t border-emerald-950">
                        <td className="py-1.5 font-black text-white"><span className="inline-flex items-center gap-1.5"><HlLogo coin={o.coin} size={16} />{tk(o.coin)}</span></td>
                        <td style={{ color: o.side === "B" ? LONG : SHORT }} className="font-black">{o.side === "B" ? "Buy" : "Sell"}{o.reduceOnly ? " · close" : ""}</td>
                        <td className="text-white/70">{o.orderType || "Limit"}</td>
                        <td className="font-mono text-white/85">{o.isTrigger && /market/i.test(o.orderType || "") ? "Market" : px(Number(o.limitPx))}</td>
                        <td className="font-mono text-white/85">{o.isTrigger ? px(Number(o.triggerPx)) : "—"}</td>
                        <td className="font-mono text-white/85">{Number(o.sz) > 0 ? o.sz : "Whole position"}</td>
                        <td className="text-right">
                          <button type="button" disabled={Boolean(busy)} onClick={() => cancel(o)} className="px-2.5 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-white font-black text-[11px] disabled:opacity-40">
                            {busy === `cancel:${o.oid}` ? <Loader2 className="w-3 h-3 animate-spin" /> : "Cancel"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[11.5px] text-emerald-100/50">No open orders.</p>
            ))}

          {tab === "history" &&
            (fillsShown == null ? (
              <p className="text-[11.5px] text-emerald-100/50">Loading your trades from Hyperliquid…</p>
            ) : fillsShown.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-[11.5px] min-w-[640px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase text-emerald-200/50"><th className="py-1">Time</th><th>Market</th><th>Trade</th><th>Price</th><th>Size</th><th>Value</th><th>Fee</th><th className="text-right">Closed P&L</th></tr>
                  </thead>
                  <tbody>
                    {fillsShown.map((f) => {
                      const cp = Number(f.closedPnl);
                      return (
                        <tr key={`${f.tid}-${f.oid}`} className="border-t border-emerald-950">
                          <td className="py-1.5 text-white/60">{new Date(f.time).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                          <td className="font-black text-white"><span className="inline-flex items-center gap-1.5"><HlLogo coin={f.coin} size={16} />{tk(f.coin)}</span></td>
                          <td className="font-black" style={{ color: /long/i.test(f.dir) === /open/i.test(f.dir) ? LONG : SHORT }}>{f.dir || (f.side === "B" ? "Buy" : "Sell")}</td>
                          <td className="font-mono text-white/85">{px(Number(f.px))}</td>
                          <td className="font-mono text-white/85">{f.sz}</td>
                          <td className="font-mono text-white/70">{usd(Number(f.px) * Number(f.sz))}</td>
                          <td className="font-mono text-white/60">{usd(Number(f.fee), 3)}</td>
                          <td className="font-mono text-right" style={{ color: cp > 0 ? LONG : cp < 0 ? SHORT : undefined }}>{cp ? signedUsd(cp) : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[11.5px] text-emerald-100/50">No trades yet.</p>
            ))}

          {tab === "orderHistory" &&
            (ohShown == null ? (
              <p className="text-[11.5px] text-emerald-100/50">Loading your orders from Hyperliquid…</p>
            ) : ohShown.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-[11.5px] min-w-[680px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase text-emerald-200/50"><th className="py-1">Time</th><th>Market</th><th>Side</th><th>Type</th><th>Price</th><th>Trigger</th><th>Size</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {ohShown.map(({ order: o, status, statusTimestamp }) => (
                      <tr key={`${o.oid}-${status}`} className="border-t border-emerald-950">
                        <td className="py-1.5 text-white/60">{new Date(statusTimestamp || o.timestamp).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                        <td className="font-black text-white"><span className="inline-flex items-center gap-1.5"><HlLogo coin={o.coin} size={16} />{tk(o.coin)}</span></td>
                        <td className="font-black" style={{ color: o.side === "B" ? LONG : SHORT }}>{o.side === "B" ? "Buy" : "Sell"}{o.reduceOnly ? " · close" : ""}</td>
                        <td className="text-white/70">{o.orderType}{o.tif === "Alo" ? " · post only" : ""}</td>
                        <td className="font-mono text-white/85">{o.isTrigger && /market/i.test(o.orderType || "") ? "Market" : px(Number(o.limitPx))}</td>
                        <td className="font-mono text-white/85">{o.isTrigger ? px(Number(o.triggerPx)) : "—"}</td>
                        <td className="font-mono text-white/85">{Number(o.origSz) > 0 ? o.origSz : "Whole position"}</td>
                        <td className={`font-bold ${status === "filled" ? "text-emerald-400" : /cancel|reject|margin/i.test(status) ? "text-red-300" : "text-white/70"}`}>{String(status).replace(/([A-Z])/g, " $1").toLowerCase()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[11.5px] text-emerald-100/50">No orders yet.</p>
            ))}

          {tab === "ledger" &&
            (ledgerShown == null ? (
              <p className="text-[11.5px] text-emerald-100/50 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading Hyperliquid's records…</p>
            ) : ledgerShown.length ? (
              <div className="overflow-x-auto">
                <p className="text-[10.5px] text-emerald-100/45 mb-1">Deposits, withdrawals and transfers of this wallet on Hyperliquid, last 180 days.</p>
                <table className="w-full text-[11.5px] min-w-[560px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase text-emerald-200/50"><th className="py-1">Time</th><th>Type</th><th className="text-right">Amount (USDC)</th><th className="text-right">Fee</th></tr>
                  </thead>
                  <tbody>
                    {ledgerShown.map(({ time, hash, row }, i) => (
                      <tr key={`${hash}:${i}`} className="border-t border-emerald-950">
                        <td className="py-1.5 text-white/70 whitespace-nowrap">{new Date(time).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                        <td className="text-white font-bold">{row.what}</td>
                        <td className="text-right font-mono font-black" style={{ color: row.amt > 0 ? LONG : row.amt < 0 ? SHORT : undefined }}>
                          {row.amt ? signedUsd(row.amt) : row.moved ? usd(row.moved) : "—"}
                          {rate > 0 && (row.amt || row.moved) ? <span className="block text-[10px] text-emerald-100/45 font-normal">{inr(Math.abs(row.amt || row.moved), rate)}</span> : null}
                        </td>
                        <td className="text-right font-mono text-white/60">{row.fee ? usd(row.fee, 2) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[11.5px] text-emerald-100/50">No deposits, withdrawals or transfers in the last 180 days.</p>
            ))}

          {tab === "funding" &&
            (fhShown == null ? (
              <p className="text-[11.5px] text-emerald-100/50">Loading funding payments from Hyperliquid…</p>
            ) : fhShown.length ? (
              <div className="overflow-x-auto">
                <p className="text-[10.5px] text-emerald-100/45 mb-1">
                  Last 7 days: {signedUsd(fhShown.reduce((t, f) => t + Number(f.delta?.usdc || 0), 0))} in total (+ = received, − = paid).
                </p>
                <table className="w-full text-[11.5px] min-w-[520px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase text-emerald-200/50"><th className="py-1">Time</th><th>Market</th><th>Position</th><th>Rate</th><th className="text-right">Payment</th></tr>
                  </thead>
                  <tbody>
                    {fhShown.slice(0, 100).map((f, i) => {
                      const d = f.delta || {}, pay = Number(d.usdc), szi = Number(d.szi);
                      return (
                        <tr key={`${f.time}-${d.coin}-${i}`} className="border-t border-emerald-950">
                          <td className="py-1.5 text-white/60">{new Date(f.time).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                          <td className="font-black text-white"><span className="inline-flex items-center gap-1.5"><HlLogo coin={d.coin} size={16} />{tk(d.coin)}</span></td>
                          <td className="font-mono" style={{ color: szi > 0 ? LONG : SHORT }}>{szi > 0 ? "Long" : "Short"} {Math.abs(szi)}</td>
                          <td className="font-mono text-white/70">{(Number(d.fundingRate) * 100).toFixed(4)}%</td>
                          <td className="font-mono text-right" style={{ color: pay >= 0 ? LONG : SHORT }}>{signedUsd(pay)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[11.5px] text-emerald-100/50">No funding payments in the last 7 days.</p>
            ))}

          {savedAgent(wallet.user) && (
            <button
              type="button"
              onClick={() => {
                forgetAgent(wallet.user);
                setReady((r) => ({ ...r, agent: false }));
              }}
              className="text-[10.5px] text-emerald-200/45 hover:text-white underline"
            >
              Remove this browser's trading key
            </button>
          )}
        </div>
      )}

      <details className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 group">
        <summary className="font-black text-white text-sm cursor-pointer list-none flex items-center justify-between">
          How futures work here <span className="text-emerald-300 text-xs group-open:hidden">Show</span>
        </summary>
        <ul className="text-[11.5px] text-emerald-100/65 space-y-1.5 list-disc pl-4 mt-2">
          <li>Connect an EVM wallet (MetaMask, Phantom, Trust…) and deposit USDC from Arbitrum.</li>
          <li>Long = you profit if the price rises; Short = you profit if it falls.</li>
          <li>Leverage multiplies both gains and losses. At the liquidation price your margin is gone.</li>
          <li>Take profit / stop loss close the whole position at market when Hyperliquid's mark price reaches them; set them when you open a trade or later on the position.</li>
          <li>Funding is paid every hour between longs and shorts (shown above, with the time to the next payment).</li>
          <li>
            Fees: Hyperliquid {+(HL_TAKER_PCT * (market?.feeMult || 1)).toFixed(4)}% (market) / {+(HL_MAKER_PCT * (market?.feeMult || 1)).toFixed(4)}% (limit) for this market{HL_FEE_ON ? ", plus CreateCrypto's fee, set so the total stays 1% under CoinDCX's (GST included); none where Hyperliquid alone already costs more" : ""}, of the position size, per trade.
          </li>
          <li>Gold, silver, oil, indices, stocks and forex are Hyperliquid's XYZ markets (run by trade.xyz): prices follow the real market through an oracle, and some trade only with isolated margin. Outside the real market's hours their price can move less or gap.</li>
          <li>₹ amounts use the live US dollar to rupee rate; trades themselves are in USDC.</li>
        </ul>
      </details>

      {/* phones and tablets: Long / Short always at hand */}
      {!sheet && (
        <div className="fut-bar xl:hidden fixed inset-x-0 z-[45] px-2 pb-1.5 pt-1.5 bg-[#050d0a] border-t border-emerald-900/70 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => openSide("long")} className="py-2.5 rounded-xl text-sm font-black text-white leading-tight" style={{ background: LONG }}>
            Long
            {bestAsk > 0 && <span className="block text-[10px] font-bold opacity-80 font-mono">{px(bestAsk)}</span>}
          </button>
          <button type="button" onClick={() => openSide("short")} className="py-2.5 rounded-xl text-sm font-black text-white leading-tight" style={{ background: SHORT }}>
            Short
            {bestBid > 0 && <span className="block text-[10px] font-bold opacity-80 font-mono">{px(bestBid)}</span>}
          </button>
        </div>
      )}

      {/* take profit / stop loss on an open position */}
      {editTpsl && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={() => !busy && setEditTpsl(null)}>
          <div className="w-full sm:max-w-sm bg-[#08130e] border border-emerald-500/40 rounded-t-2xl sm:rounded-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-black text-white">
                {tk(editTpsl.coin)} {editTpsl.isLong ? "long" : "short"}: take profit / stop loss
              </p>
              <button type="button" onClick={() => setEditTpsl(null)} className="text-emerald-200/60"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Entry" value={px(editTpsl.entry)} />
              <Stat label="Mark" value={px(editMarket?.mark)} />
              <Stat label="Liq. price" value={editTpsl.liq ? px(editTpsl.liq) : "—"} cls="text-red-400" />
            </div>
            <TpslInputs
              isLong={editTpsl.isLong}
              entry={editTpsl.entry}
              size={editTpsl.size}
              margin={editTpsl.margin}
              tp={editTpsl.tp}
              setTp={(v) => setEditTpsl((e) => ({ ...e, tp: v }))}
              sl={editTpsl.sl}
              setSl={(v) => setEditTpsl((e) => ({ ...e, sl: v }))}
            />
            {editErr && <p className="text-[11px] text-red-300">{editErr}</p>}
            <button type="button" disabled={Boolean(busy) || Boolean(editErr) || !editMarket} onClick={saveTpsl} className="w-full py-2.5 rounded-xl text-sm font-black text-black bg-emerald-500 disabled:opacity-40 inline-flex items-center justify-center gap-1.5">
              {busy === "tpsl" && <Loader2 className="w-4 h-4 animate-spin" />} Save
            </button>
            <p className="text-[10.5px] text-emerald-100/45">Clear a box and save to remove it. They follow the position if its size changes.</p>
          </div>
        </div>
      )}

      {/* add / remove margin on an isolated position */}
      {marginBox && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={() => !busy && setMarginBox(null)}>
          <div className="w-full sm:max-w-sm bg-[#08130e] border border-emerald-500/40 rounded-t-2xl sm:rounded-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-black text-white">{tk(marginBox.coin)}: adjust margin</p>
              <button type="button" onClick={() => setMarginBox(null)} className="text-emerald-200/60"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#040a07] rounded-xl">
              {[[true, "Add"], [false, "Remove"]].map(([a, label]) => (
                <button key={label} type="button" onClick={() => setMarginBox((b) => ({ ...b, add: a, amt: "" }))} className={`py-1.5 rounded-lg text-xs font-black ${marginBox.add === a ? "bg-emerald-500 text-black" : "text-emerald-100/60"}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Margin now" value={usd(marginBox.margin)} />
              <Stat label="Liq. price" value={marginBox.liq ? px(marginBox.liq) : "—"} cls="text-red-400" />
              <Stat label={marginBox.add ? "Free to add" : "Removable"} value={marginBox.add ? usd(freeOf(marginBox.coin)) : "up to Hyperliquid's limit"} />
            </div>
            <div className="flex gap-1.5">
              <input value={marginBox.amt} onChange={(e) => setMarginBox((b) => ({ ...b, amt: e.target.value.replace(/[^0-9.]/g, "") }))} inputMode="decimal" placeholder="USDC" className="flex-1 min-w-0 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-2 text-sm text-white font-mono outline-none" />
              {marginBox.add && <button type="button" onClick={() => setMarginBox((b) => ({ ...b, amt: String(Math.floor(freeOf(b.coin) * 100) / 100) }))} className="px-2 text-[11px] font-black text-emerald-300">Max</button>}
            </div>
            <p className="text-[10.5px] text-emerald-100/50">
              {marginBox.add ? "More margin moves the liquidation price further away." : "Less margin brings the liquidation price closer. Hyperliquid keeps enough for the position's leverage."} No fee, no wallet popup.
            </p>
            <button type="button" disabled={Boolean(busy) || !(num(marginBox.amt) > 0)} onClick={saveMargin} className="w-full py-2.5 rounded-xl text-sm font-black text-black bg-emerald-500 disabled:opacity-40 inline-flex items-center justify-center gap-1.5">
              {busy === "margin" && <Loader2 className="w-4 h-4 animate-spin" />} {marginBox.add ? "Add margin" : "Remove margin"}
            </button>
          </div>
        </div>
      )}

      {calc && <FuturesCalculator market={market} coin={coin} mark={markNow} rate={rate} onClose={() => setCalc(false)} />}

      {/* review */}
      {review && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4" onClick={() => !busy && setReview(null)}>
          <div className="w-full max-w-sm bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-black text-white">Review your {review.isLong ? "long" : "short"}</p>
              <button type="button" onClick={() => setReview(null)} className="text-emerald-200/60"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs space-y-1.5">
              {[
                ["Market", `${tk(review.coin)}-USD perpetual (Hyperliquid${review.name ? `, ${review.name}` : ""})`],
                ["Direction", review.isLong ? "Long (profit if price rises)" : "Short (profit if price falls)"],
                ["Order", review.kind === "market" ? "Market (fills now, max 2% from the mid price)" : review.kind === "maker" ? `Low fee: post-only at the best ${review.isLong ? "bid" : "ask"} (${px(review.entry)}), maker fee; it waits until someone trades with it` : review.kind === "limit" ? `Limit at ${px(review.entry)}${review.postOnly ? " · post only" : ""}` : review.kind === "stopMarket" ? `Stop market: when the price ${review.stopDir || "reaches"} ${px(review.stop)}` : `Stop limit: when the price ${review.stopDir || "reaches"} ${px(review.stop)}, limit ${px(review.limit)}`],
                ...(review.reduceOnly ? [["Reduce only", "Only shrinks or closes your position"]] : []),
                ["Size", `${review.sizeCoin} ${tk(review.coin)} ≈ ${usd(review.notional)}${rate > 0 ? ` (${inr(review.notional, rate)})` : ""}`],
                ["Leverage", `${review.lev}× ${review.cross ? "cross" : "isolated"}`],
                ...(review.reduceOnly ? [] : [["Margin", usd(review.margin)], [review.cross ? "Liq. price (if isolated)" : "Liquidation price", review.liq ? px(review.liq) : "—"]]),
                ...(review.tp ? [["Take profit", `${px(review.tp)} (${signedUsd(tpslOutcome({ isLong: review.isLong, entry: review.entry, size: review.sizeCoin, margin: review.margin, price: review.tp })?.pnl)})`]] : []),
                ...(review.sl ? [["Stop loss", `${px(review.sl)} (${signedUsd(tpslOutcome({ isLong: review.isLong, entry: review.entry, size: review.sizeCoin, margin: review.margin, price: review.sl })?.pnl)})`]] : []),
                ["Fees", `${usd(review.fees, 3)} (${review.feeRate.toFixed(3)}%)`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <span className="text-emerald-200/55">{k}</span>
                  <b className="text-white text-right">{v}</b>
                </div>
              ))}
            </div>
            <label className="flex items-start gap-2 text-[11px] text-amber-100/90">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 accent-emerald-500" />
              I understand leverage can lose my whole margin, and Hyperliquid is allowed where I live.
            </label>
            <button type="button" disabled={!agree || busy === "order"} onClick={submit} className="w-full py-2.5 rounded-xl text-sm font-black text-white disabled:opacity-40 inline-flex items-center justify-center gap-1.5" style={{ background: review.isLong ? LONG : SHORT }}>
              {busy === "order" && <Loader2 className="w-4 h-4 animate-spin" />} Confirm {review.isLong ? "long" : "short"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
