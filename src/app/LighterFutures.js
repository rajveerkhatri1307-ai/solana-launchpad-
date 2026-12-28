"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Wallet, ShieldAlert, Zap, ArrowDownToLine, ArrowUpFromLine, X, Check, Loader2, LogOut, Star, Copy, ChevronDown, Calculator, Minus, Plus, ArrowUp, ArrowDown, LayoutGrid, Clock, Info, ShieldCheck } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import { formatUsdPrice } from "./chartHelpers";
import { evmWallets, evmConnect, ensureChain, evmBalance } from "./lifi";
import { evmDisconnect } from "./walletConnect";
import FuturesMoney, { noteDeposit, noteWithdraw } from "./FuturesMoney";
import { SideSwitch, MarkSlider, levMarks, LEV_GRADIENT, riskOf } from "./futuresControls";
import { ethUsdc, ethBalance } from "./cctp";
import { UPI_ON, openUpi } from "./onmeta";
import { isUsd, curRate, money as moneyCur, cs as curSym, shortNum, decimalsOf, curCode } from "./currency";
// the second figure beside a USDC amount: the visitor's own currency (currency.js); prices keep their significant digits
const inr = (usdV, _rate, d = 0) => (d >= 2 ? moneyCur(usdV, { price: true }) : moneyCur(usdV));
import {
  LT_GROUPS, LT_INTERVALS, DEPOSIT_CHAINS, MIN_DEPOSIT, MIN_WITHDRAW, MARKET_SLIPPAGE,
  ltMarkets, applyStats, ltCandles, normCandle, ltRecentTrades, normTrade, bookApply, bookLevels, ltSubscribe, ltStreamUp,
  ltAccountIndex, ltAccount, normPosition, ltPositionFunding, ltWithdrawDelay, ltDepositAddress, usdcTransferTx,
  savedKeyInfo, forgetKey, keyStillActive, enableTrading, disableTrading, ltActiveOrders, ltOrderHistory, ltTransfers, orderOutcome, statusText,
  placeOrder, setPositionTpsl, closePosition, cancelOrder, cancelAll, setLeverage, updateMargin, withdraw, fastWithdraw, fastWithdrawInfo, MIN_FAST_WITHDRAW,
  sizeProblem, roundSize, roundPx, estLiq, plainLt, loadSigner,
} from "./lighter";

// Futures on Lighter from the visitor's own wallet, free: Lighter's Standard accounts pay 0% maker and 0% taker,
// and the site adds nothing. Every figure is Lighter's own (markets, candles, order book, trades, funding, positions, liquidation prices).
// "Buy USDC with UPI" in the deposit window: only once Onmeta confirms USDC on Base for our key
const FUT_UPI = process.env.NEXT_PUBLIC_ONMETA_FUTURES === "1";
const LONG = "#16c784", SHORT = "#ea3943";
const usd = (n, d = 2) => (n == null || !Number.isFinite(n) ? "—" : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e4 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(d)}`);
const signedUsd = (n) => (Number.isFinite(n) ? `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}` : "—");
const pct = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`);
const px = (v) => (v > 0 ? formatUsdPrice(v) : "—");
// order book / trade sizes at the market's own size decimals (grouped levels add floats: 103.66817999999995 → 103.66818)
const szTxt = (v, m) => (Number.isFinite(Number(v)) ? Number(v).toLocaleString("en-US", { maximumFractionDigits: Math.min(m?.szDec ?? 4, 6) }) : "—");
const num = (v) => Number(String(v || "").replace(/,/g, "")) || 0;
const WALLET_KEY = "pr_lt_wallet_v1";
// public address only, so My Coins can show this Futures account (newest first, at most 3)
function rememberAddr(user) {
  try {
    const seen = JSON.parse(localStorage.getItem("pr_lt_addr_v1") || "[]").filter((a) => a !== user);
    localStorage.setItem("pr_lt_addr_v1", JSON.stringify([user, ...seen].slice(0, 3)));
  } catch {}
}
const FAV_KEY = "pr_lt_fav_v1";
const TABS_KEY = "pr_lt_tabs_v1";
const RES_SEC = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "4h": 14400, "12h": 43200, "1d": 86400 };
const SORTS = [["vol", "Volume"], ["up", "Gainers"], ["down", "Losers"], ["oi", "Open interest"], ["funding", "Funding"]];
const KINDS = [["limit", "Limit"], ["market", "Market"], ["stopMarket", "Stop market"], ["stopLimit", "Stop limit"]];
// Size is typed in the visitor's own currency (Lighter itself counts in USDC, written under the box), or in coins
const UNITS = [["margin", "Margin"], ["value", "Value"], ["coin", "COIN"]];
const usdc = (n) => `${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC`;

// Market icons: Hyperliquid's own icon set (crypto by ticker, stocks/metals under xyz:), else a letter
const HL_ICON = "https://app.hyperliquid.xyz/coins/";
const ICON_ALIAS = { XAU: "xyz:GOLD", XAG: "xyz:SILVER", XPT: "xyz:PLATINUM", XPD: "xyz:PALLADIUM", PAXG: "PAXG" };
const LOGO_DEAD = new Set();
function logoUrls(sym, group) {
  const names = [];
  if (ICON_ALIAS[sym]) names.push(ICON_ALIAS[sym]);
  if (group === "crypto") names.push(/^1000/.test(sym) ? "k" + sym.slice(4) : sym, sym.replace(/^1000/, ""));
  if (group === "stocks" || group === "commodities") names.push(`xyz:${sym}`);
  const out = [];
  for (const n of [...new Set(names)]) {
    const u = `${HL_ICON}${encodeURIComponent(n).replace(/%3A/g, ":")}.svg`;
    out.push(u, `/api/logo-proxy?url=${encodeURIComponent(u)}`);
  }
  return out.filter((u) => !LOGO_DEAD.has(u));
}
function LtLogo({ sym, group, size = 20 }) {
  const urls = useMemo(() => logoUrls(sym, group), [sym, group]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [sym]);
  const u = urls[i];
  if (!u)
    return (
      <span className="inline-flex items-center justify-center rounded-full bg-emerald-500/15 text-emerald-200 font-black shrink-0" style={{ width: size, height: size, fontSize: size * 0.45 }}>
        {String(sym || "?").replace(/^1000/, "").slice(0, 1)}
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={u} alt="" width={size} height={size} className="rounded-full shrink-0 bg-black/30" style={{ width: size, height: size }} onError={() => { LOGO_DEAD.add(u); setI((x) => x + 1); }} />
  );
}

function useIsWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}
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

// Every market (REST once a minute) with live figures from the stream (market_stats/all)
function useLtMarkets() {
  const [list, setList] = useState([]);
  const [err, setErr] = useState("");
  const stats = useRef({});
  useEffect(() => {
    let dead = false;
    const merge = (arr) => arr.map((m) => (stats.current[m.id] ? applyStats(m, stats.current[m.id]) : m));
    const load = () =>
      ltMarkets({ all: true })
        .then((m) => {
          if (dead) return;
          setList(merge(m));
          setErr("");
        })
        .catch(() => !dead && setErr("Lighter isn't answering right now. Retrying…"));
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 60000);
    let pending = false;
    const off = ltSubscribe("market_stats/all", (msg) => {
      const s = msg?.market_stats;
      if (!s || typeof s !== "object") return;
      for (const [k, v] of Object.entries(s)) stats.current[k] = { ...(stats.current[k] || {}), ...v };
      if (pending) return;
      pending = true;
      setTimeout(() => {
        pending = false;
        if (!dead) setList((prev) => merge(prev));
      }, 1000); // at most one re-render a second
    });
    return () => {
      dead = true;
      clearInterval(id);
      off();
    };
  }, []);
  return { list, err };
}

const MAX_BARS = 25000; // older pages kept while the visitor scrolls back

function useLtCandles(m, res) {
  const [candles, setCandles] = useState([]);
  const lastRef = useRef(null);
  lastRef.current = candles[candles.length - 1] || null;
  const firstRef = useRef(null);
  firstRef.current = candles[0] || null;
  const older = useRef({ key: "", busy: false, done: false });
  const [loading, setLoading] = useState(true);
  const id = m?.id;
  useEffect(() => {
    if (id == null) return;
    let dead = false;
    setCandles([]);
    setLoading(true);
    older.current = { key: `${id}:${res}`, busy: false, done: false };
    // the newest 500 candles; older pages the visitor already scrolled back to are kept in front
    const load = () =>
      ltCandles(id, res, 500)
        .then((c) => !dead && c.length && setCandles((prev) => (prev.length && prev[0].time < c[0].time ? [...prev.filter((p) => p.time < c[0].time), ...c] : c)))
        .catch(() => {})
        .finally(() => !dead && setLoading(false));
    load();
    const off = ltSubscribe(`candle/${id}/${res}`, (msg) => {
      if (msg?.type === "reopened") return load(); // refill the candles missed while the stream was down
      if (!Array.isArray(msg?.candles)) return;
      setCandles((prev) => {
        if (!prev.length) return prev; // live ticks only extend real history
        let out = prev;
        for (const k of msg.candles) {
          const c = normCandle(k);
          if (!(c.close > 0)) continue;
          const last = out[out.length - 1];
          if (c.time === last.time) out = [...out.slice(0, -1), c];
          else if (c.time > last.time) out = [...out, c].slice(-MAX_BARS);
        }
        return out;
      });
    });
    // backup: re-read every 15 s while the stream is down, or whenever the newest candle is more than two
    // candles old (a frozen chart), and when the visitor comes back to the tab after a while
    const step = RES_SEC[res] || 60;
    const stale = () => {
      const c = lastRef.current;
      return !c || Date.now() / 1000 - c.time > step * 2 + 30;
    };
    const poll = setInterval(() => document.visibilityState === "visible" && (!ltStreamUp() || stale()) && load(), 15000);
    let hiddenAt = 0;
    const vis = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 20000) load();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      dead = true;
      off();
      clearInterval(poll);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [id, res]);
  // infinite scroll back: the page of real candles before the oldest one shown (Lighter keeps the full history)
  const loadOlder = useCallback(() => {
    const st = older.current;
    const first = firstRef.current;
    const key = `${id}:${res}`;
    if (id == null || !first || st.busy || st.done || st.key !== key || candles.length >= MAX_BARS) return;
    st.busy = true;
    ltCandles(id, res, 500, first.time * 1000 - 1)
      .then((c) => {
        if (older.current !== st) return; // market or candle size changed meanwhile
        const add = c.filter((x) => x.time < first.time);
        if (!add.length) st.done = true;
        else setCandles((prev) => (prev.length && prev[0].time === first.time ? [...add, ...prev] : prev));
      })
      .catch(() => {})
      .finally(() => setTimeout(() => (st.busy = false), 400));
  }, [id, res, candles.length]);
  return { candles, loading, loadOlder };
}

function useLtBook(id) {
  const [book, setBook] = useState(null);
  useEffect(() => {
    if (id == null) return;
    setBook(null);
    return ltSubscribe(`order_book/${id}`, (msg) => {
      if (msg.type === "closed") return setBook(null);
      if (!msg.order_book) return;
      setBook((prev) => bookApply(prev, msg.order_book, msg.type === "subscribed/order_book" || !prev));
    });
  }, [id]);
  return book;
}

function useLtTrades(id) {
  const [trades, setTrades] = useState([]);
  useEffect(() => {
    if (id == null) return;
    let dead = false;
    setTrades([]);
    ltRecentTrades(id, 40).then((t) => !dead && setTrades(t)).catch(() => {});
    const off = ltSubscribe(`trade/${id}`, (msg) => {
      const add = [...(msg.trades || []), ...(msg.liquidation_trades || [])].map(normTrade).filter((t) => t.px > 0);
      if (!add.length) return;
      setTrades((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        return [...add.filter((t) => !seen.has(t.id)), ...prev].sort((a, b) => b.time - a.time).slice(0, 60);
      });
    });
    return () => {
      dead = true;
      off();
    };
  }, [id]);
  return trades;
}

function FundingCountdown() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = 3600000 - (now % 3600000);
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  return <span className="font-mono">{String(mm).padStart(2, "0")}:{String(ss).padStart(2, "0")}</span>;
}

function Stat({ label, value, sub, cls = "text-white" }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide font-bold text-emerald-200/45 whitespace-nowrap">{label}</p>
      <p className={`text-[12.5px] font-black font-mono whitespace-nowrap ${cls}`}>{value}</p>
      {sub && <p className="text-[10px] text-emerald-200/45 font-mono whitespace-nowrap">{sub}</p>}
    </div>
  );
}

// Chart periods: that many real candles fill the chart's width
const RANGES = { "1d": ["15m", 96], "7d": ["1h", 168], "1m": ["4h", 180], "3m": ["1d", 90], "1y": ["1d", 365] };
// Periods are shown as "Last 24h / 7 days…" so they can't be mistaken for the candle sizes (1d candles vs the
// last day, 1m candles vs the last month): same keys, clearer words. The candle size in use stays highlighted.
const RANGE_LABEL = { "1d": "24h", "7d": "7 days", "1m": "30 days", "3m": "90 days", "1y": "1 year" };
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
  return <span className="font-mono text-[11px] text-emerald-100/55">{t.toLocaleTimeString([], { hour12: false })} {tz}</span>;
}
// Book totals in the visitor's currency, short: ₹2.4K, ₹3.10 L, ₹1.20 Cr; €2.4K, €1.20M. `v` already in that currency.
const inrShort = (v) => (Math.abs(v) > 0 ? `${curSym()}${shortNum(v)}` : `${curSym()}0`);

// Take profit / stop loss inputs with %-from-entry chips and the P&L at each price
function TpslInputs({ isLong, entry, size, margin, tp, setTp, sl, setSl, compact = false }) {
  const chip = (target, move) => {
    if (!(entry > 0)) return;
    const up = target === "tp" ? isLong : !isLong;
    const p = entry * (1 + ((up ? 1 : -1) * move) / 100);
    (target === "tp" ? setTp : setSl)(String(Number(p.toPrecision(6))));
  };
  const row = (label, target, value, set, color) => {
    const price = num(value);
    const pnl = price > 0 && entry > 0 && size > 0 ? (price - entry) * size * (isLong ? 1 : -1) : null;
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10.5px] font-bold">
          <span style={{ color }}>{label}</span>
          {pnl != null && (
            <span className="font-mono" style={{ color: pnl >= 0 ? LONG : SHORT }}>
              {signedUsd(pnl)}
              {margin > 0 ? ` (${pct((pnl / margin) * 100, 1)} ROE)` : ""}
            </span>
          )}
        </div>
        <div className="flex gap-1">
          <input value={value} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={`${label} price`} className="flex-1 min-w-0 bg-black/40 border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2 py-1.5 text-xs text-white font-mono outline-none" />
          {!compact && [2, 5, 10].map((mv) => (
            <button key={mv} type="button" onClick={() => chip(target, mv)} title={`${mv}% ${(target === "tp") === isLong ? "above" : "below"} the entry`} className="px-1.5 rounded-md text-[10px] font-black text-emerald-200/70 border border-emerald-900/70 hover:text-white">
              {(target === "tp") === isLong ? "+" : "−"}
              {mv}%
            </button>
          ))}
          {value && !compact && (
            <button type="button" onClick={() => set("")} title="Clear" className="px-1 text-emerald-200/50 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="space-y-2 bg-black/25 border border-emerald-900/60 rounded-lg p-2">
      {row("Take profit", "tp", tp, setTp, LONG)}
      {row("Stop loss", "sl", sl, setSl, SHORT)}
      <p className="text-[10px] text-emerald-100/45">Each closes the whole position at market when Lighter's mark price reaches it.</p>
    </div>
  );
}

// Profit / loss, target price and liquidation estimates (Lighter's fee is 0%)
function FuturesCalculator({ m, mark, rate, onClose }) {
  const [mode, setMode] = useState("pnl");
  const [long, setLong] = useState(true);
  const [lev, setLev] = useState("10");
  const [entry, setEntry] = useState(mark ? String(Number(mark.toPrecision(6))) : "");
  const [exit, setExit] = useState("");
  const [size, setSize] = useState("1000");
  const [roe, setRoe] = useState("50");
  const L = Math.min(Math.max(1, num(lev)), m?.maxLev || 50), E = num(entry), XP = num(exit), N = num(size);
  const dir = long ? 1 : -1;
  const qty = E > 0 ? N / E : 0;
  const margin = N / L;
  const pnl = XP > 0 && qty ? (XP - E) * qty * dir : null;
  const target = E > 0 ? E * (1 + (dir * num(roe)) / 100 / L) : null;
  const liq = E > 0 && m ? estLiq(m, long, E, L) : null;
  const field = (label, v, set, ph) => (
    <label className="block">
      <span className="text-[10.5px] font-bold text-emerald-200/55">{label}</span>
      <input value={v} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={ph} className="w-full bg-black/40 border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-sm text-white font-mono outline-none" />
    </label>
  );
  const row = (k, v, color) => (
    <div className="flex justify-between gap-3">
      <span className="text-emerald-200/55">{k}</span>
      <b className="font-mono text-right" style={color ? { color } : undefined}>{v}</b>
    </div>
  );
  return (
    <div className="fixed inset-0 z-[85] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-sm bg-[#08130e] border border-emerald-500/40 rounded-t-2xl sm:rounded-2xl p-4 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="font-black text-white flex items-center gap-1.5"><Calculator className="w-4 h-4 text-emerald-300" /> Calculator · {m?.sym}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="text-emerald-200/60"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex border-b border-emerald-900/70">
          {[["pnl", "Profit / loss"], ["target", "Target price"], ["liq", "Liquidation"]].map(([id, label]) => (
            <button key={id} type="button" onClick={() => setMode(id)} className={`flex-1 pb-1.5 text-[11.5px] font-black border-b-2 -mb-px ${mode === id ? "text-white border-emerald-400" : "text-emerald-200/50 border-transparent"}`}>{label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 bg-black/30 rounded-xl">
          {[[true, "Long"], [false, "Short"]].map(([v, label]) => (
            <button key={label} type="button" onClick={() => setLong(v)} className={`py-1.5 rounded-lg text-xs font-black ${long === v ? "text-white" : "text-emerald-100/55"}`} style={long === v ? { background: v ? LONG : SHORT } : undefined}>{label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {field(`Leverage (max ${m?.maxLev || "—"}×)`, lev, setLev, "10")}
          {field("Entry price (USD)", entry, setEntry, "")}
          {mode !== "liq" && field("Position size (USD)", size, setSize, "1000")}
          {mode === "pnl" && field("Exit price (USD)", exit, setExit, "")}
          {mode === "target" && field("Target return on margin (%)", roe, setRoe, "50")}
        </div>
        <div className="text-[12px] space-y-1 bg-black/30 border border-emerald-900/60 rounded-lg p-2.5">
          {mode === "pnl" && (
            <>
              {row("Margin", `${usd(margin)}${rate > 0 ? ` · ${inr(margin, rate)}` : ""}`)}
              {row("Profit / loss", pnl == null ? "—" : `${signedUsd(pnl)}${rate > 0 ? ` · ${inr(pnl, rate)}` : ""}`, pnl == null ? undefined : pnl >= 0 ? LONG : SHORT)}
              {row("Return on margin", pnl == null ? "—" : pct((pnl / margin) * 100), pnl == null ? undefined : pnl >= 0 ? LONG : SHORT)}
              {row("Trading fees", "$0.00 (0% on Lighter)")}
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
        <p className="text-[10.5px] text-emerald-100/45">Estimates from the numbers above and Lighter's margin rules for this market; funding payments aren't included. A cross position's real liquidation price depends on the whole account.</p>
      </div>
    </div>
  );
}

// Every category lists all its markets (each one 0% maker / 0% taker), best first by the chosen sort
const groupCounts = (markets) => {
  const n = { all: markets.length };
  for (const m of markets) n[m.group] = (n[m.group] || 0) + 1;
  return n;
};
const Count = ({ n }) => (n > 0 ? <span className="ml-1 opacity-60 font-mono">{n}</span> : null);
function MarketPicker({ markets, cur, onPick, favs, toggleFav, onClose, rate }) {
  const [q, setQ] = useState("");
  // no "All" chip (the owner's choice): the picker opens on the open market's group; a search looks through every market
  const [group, setGroup] = useState(() => markets.find((m) => m.sym === cur)?.group || "crypto");
  const [sort, setSort] = useState("vol");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    let l = markets.filter((m) => (s ? true : group === "fav" ? favs.includes(m.sym) : m.group === group));
    if (s) l = l.filter((m) => m.sym.toLowerCase().includes(s) || m.name.toLowerCase().includes(s));
    const k = { vol: (m) => -m.vol, up: (m) => -(m.change ?? -1e9), down: (m) => m.change ?? 1e9, oi: (m) => -m.oi, funding: (m) => -Math.abs(m.funding ?? 0) }[sort];
    return [...l].sort((a, b) => k(a) - k(b));
  }, [markets, q, group, sort, favs]);
  const counts = useMemo(() => ({ ...groupCounts(markets), fav: favs.filter((f) => markets.some((m) => m.sym === f)).length }), [markets, favs]);
  return (
    <div className="fixed inset-0 z-[80] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-2xl max-h-[88vh] flex flex-col bg-[#08130e] border border-emerald-900/70 rounded-t-2xl sm:rounded-2xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="p-3 border-b border-emerald-900/60 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 bg-black/40 border border-emerald-900/70 rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-emerald-300/60" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search BTC, gold, NVDA, oil…" className="flex-1 bg-transparent outline-none text-sm text-white placeholder:text-emerald-200/35" />
            </div>
            <button type="button" onClick={onClose} className="p-2 rounded-lg text-emerald-200/70 hover:text-white" aria-label="Close">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {[...LT_GROUPS.map((g) => [g.id, g.label]), ["fav", "★ Favourites"]].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setGroup(id)} className={`px-2.5 py-1 rounded-lg text-[11.5px] font-black whitespace-nowrap ${group === id ? "bg-emerald-500 text-black" : "bg-emerald-500/10 text-emerald-200/80 hover:text-white"}`}>
                {label}
                <Count n={counts[id]} />
              </button>
            ))}
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {SORTS.map(([id, label]) => (
              <button key={id} type="button" onClick={() => setSort(id)} className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${sort === id ? "text-white underline underline-offset-4 decoration-emerald-400" : "text-emerald-200/55 hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-y-auto flex-1">
          {list.map((m) => (
            <div key={m.id} onClick={() => onPick(m.sym)} className={`flex items-center gap-2 px-3 py-2 border-b border-emerald-900/30 hover:bg-emerald-500/5 cursor-pointer ${m.sym === cur ? "bg-emerald-500/10" : ""}`}>
              <button type="button" onClick={(e) => { e.stopPropagation(); toggleFav(m.sym); }} aria-label="Favourite" className="shrink-0">
                <Star className={`w-4 h-4 ${favs.includes(m.sym) ? "fill-yellow-400 text-yellow-400" : "text-emerald-200/30"}`} />
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); onPick(m.sym); }} className="flex-1 flex items-center gap-2 min-w-0 text-left">
                <LtLogo sym={m.sym} group={m.group} size={22} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black text-white truncate">
                    {m.sym} <span className="text-[10px] font-bold text-emerald-300/70 bg-emerald-500/10 rounded px-1">{m.maxLev}×</span>
                  </span>
                  <span className="block text-[10.5px] text-emerald-200/45 truncate">{m.name || LT_GROUPS.find((g) => g.id === m.group)?.label}</span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-[12.5px] font-mono font-black text-white">{px(m.mark || m.last)}</span>
                  {rate > 0 && <span className="block text-[10px] font-mono text-emerald-200/40">{inr(m.mark || m.last, rate, 2)}</span>}
                </span>
                <span className={`w-16 text-right text-[12px] font-mono font-black shrink-0 ${(m.change ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(m.change)}</span>
                <span className="hidden sm:block w-20 text-right text-[11px] font-mono text-emerald-200/55 shrink-0">{usd(m.vol, 0)}</span>
              </button>
            </div>
          ))}
          {!list.length && <p className="p-6 text-center text-sm text-emerald-200/50">No market matches.</p>}
        </div>
      </div>
    </div>
  );
}

// The first screen of Futures, laid out like Spot: four highlight cards, categories, sorts and search over every
// Lighter market (live from the shared market_stats stream), with Long / Short on each row. A market opens the
// trading screen; "All markets" there comes back here.
const BOARD_SORTS = [["vol", "Most traded"], ["up", "Gainers"], ["down", "Losers"], ["oi", "Open interest"], ["funding", "Funding"]];
const fundTxt = (f) => (f == null || !Number.isFinite(f) ? "—" : `${f >= 0 ? "+" : ""}${f.toFixed(4)}%`);
function FuturesBoard({ markets, favs, toggleFav, rate, onOpen, err, positions, marketsById, value, upnl, connected }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("crypto"); // no "All" chip (the owner's choice); Favourites comes last
  const [sort, setSort] = useState("vol");
  const [how, setHow] = useState(false);
  const priced = useMemo(() => markets.filter((m) => (m.mark || m.last) > 0), [markets]);
  const maxLev = priced.reduce((t, m) => Math.max(t, m.maxLev || 0), 0);
  // highlight cards: markets with real trading ($100K+ in 24h), so a quiet market's big move doesn't lead
  const cards = useMemo(() => {
    let up = null, down = null, vol = null, fund = null;
    for (const m of priced) {
      if (!(m.vol >= 1e5)) continue;
      if (m.change != null && (!up || m.change > up.change)) up = m;
      if (m.change != null && (!down || m.change < down.change)) down = m;
      if (!vol || m.vol > vol.vol) vol = m;
      if (m.funding != null && (!fund || Math.abs(m.funding) > Math.abs(fund.funding))) fund = m;
    }
    return [
      up && { id: "up", label: "Top gainer 24h", Icon: ArrowUp, m: up, stat: pct(up.change), cls: up.change >= 0 ? "text-emerald-400" : "text-red-400" },
      down && { id: "down", label: "Top loser 24h", Icon: ArrowDown, m: down, stat: pct(down.change), cls: down.change >= 0 ? "text-emerald-400" : "text-red-400" },
      vol && { id: "vol", label: "Most traded 24h", Icon: Zap, m: vol, stat: usd(vol.vol, 0), cls: "text-white" },
      fund && { id: "fund", label: "Biggest funding / 1h", Icon: Clock, m: fund, stat: fundTxt(fund.funding), cls: fund.funding >= 0 ? "text-emerald-300" : "text-red-300" },
    ].filter(Boolean);
  }, [priced]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = priced.filter((m) => (t ? true : group === "fav" ? favs.includes(m.sym) : m.group === group));
    if (t) l = l.filter((m) => m.sym.toLowerCase().includes(t) || (m.name || "").toLowerCase().includes(t));
    const k = { vol: (m) => -m.vol, up: (m) => -(m.change ?? -1e9), down: (m) => m.change ?? 1e9, oi: (m) => -m.oi, funding: (m) => -Math.abs(m.funding ?? 0) }[sort];
    return [...l].sort((a, b) => k(a) - k(b));
  }, [priced, q, group, sort, favs]);
  const counts = useMemo(() => ({ ...groupCounts(priced), fav: favs.filter((f) => priced.some((m) => m.sym === f)).length }), [priced, favs]);
  const Btns = ({ m, small }) => (
    <span className="flex gap-1 justify-end shrink-0">
      <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(m.sym, "long"); }} className={`${small ? "px-2.5 py-1 text-[11.5px]" : "px-3 py-1.5 text-[12px]"} rounded-lg font-black text-white`} style={{ background: LONG }}>
        Long
      </button>
      <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(m.sym, "short"); }} className={`${small ? "px-2.5 py-1 text-[11.5px]" : "px-3 py-1.5 text-[12px]"} rounded-lg font-black text-white`} style={{ background: SHORT }}>
        Short
      </button>
    </span>
  );
  return (
    <div className="space-y-3">
      {cards.length > 0 && (
        <div className="flex md:grid md:grid-cols-4 gap-2 overflow-x-auto no-scrollbar snap-x -mx-1 px-1">
          {cards.map(({ id, label, Icon, m, stat, cls }) => (
            <button
              key={id}
              type="button"
              onClick={() => onOpen(m.sym)}
              className="snap-start shrink-0 w-[240px] md:w-auto text-left bg-[#08130e] hover:bg-[#0b1a13] border border-emerald-900/70 hover:border-emerald-500/50 rounded-2xl p-3 transition-colors"
            >
              <span className="flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wide text-emerald-200/50">
                <Icon className="w-3.5 h-3.5 text-emerald-300" /> {label}
              </span>
              <span className="mt-2 flex items-center gap-2.5">
                <LtLogo sym={m.sym} group={m.group} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-black text-white truncate">{m.sym}-USD</span>
                  <span className="block text-[11.5px] font-mono text-emerald-100/60 truncate">{px(m.mark || m.last)}</span>
                </span>
                <span className={`shrink-0 text-[14px] font-black font-mono ${cls}`}>{stat}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {connected && (
        <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="text-[11px] font-black uppercase tracking-wide text-emerald-200/50">Your futures</span>
          <Stat label="Current value" value={rate > 0 ? inr(value, rate) : usd(value)} sub={rate > 0 ? usd(value) : ""} />
          <Stat label="Unrealised P&L" value={signedUsd(upnl)} cls={upnl >= 0 ? "text-emerald-400" : "text-red-400"} />
          <div className="flex flex-wrap gap-1.5">
            {positions.length ? (
              positions.map((p) => {
                const mk = marketsById[p.marketId];
                if (!mk) return null;
                return (
                  <button key={p.marketId} type="button" onClick={() => onOpen(mk.sym)} className="flex items-center gap-1.5 rounded-lg border border-emerald-900/70 bg-black/30 px-2 py-1 text-[11.5px] font-black text-white hover:border-emerald-500/50">
                    <span className="w-1 h-4 rounded" style={{ background: p.size > 0 ? LONG : SHORT }} />
                    {mk.sym} {p.size > 0 ? "Long" : "Short"}
                    <span className={`font-mono ${p.upnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>{signedUsd(p.upnl)}</span>
                  </button>
                );
              })
            ) : (
              <span className="text-[11.5px] text-emerald-200/50">No open positions</span>
            )}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] font-bold text-emerald-100/70">
        <span className="inline-flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-emerald-300" /> 0% trading fees on Lighter, none from us</span>
        <span className="inline-flex items-center gap-1.5"><Wallet className="w-3.5 h-3.5 text-emerald-300" /> Your wallet, your money</span>
        {maxLev > 0 && <span className="inline-flex items-center gap-1.5"><Zap className="w-3.5 h-3.5 text-yellow-300" /> Up to {maxLev}× leverage</span>}
        <span className="inline-flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-emerald-300" /> Funding paid every hour</span>
        <button type="button" onClick={() => setHow(!how)} className="ml-auto inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200">
          <Info className="w-3.5 h-3.5" /> How it works <ChevronDown className={`w-3.5 h-3.5 transition-transform ${how ? "rotate-180" : ""}`} />
        </button>
        {how && (
          <ol className="w-full grid sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 pb-1 text-[12px] font-normal text-emerald-100/70">
            {[
              ["Connect a wallet", "MetaMask, Rabby, Trust Wallet or any Ethereum wallet. On a phone, WalletConnect opens your wallet app."],
              ["Add USDC", `Send at least ${MIN_DEPOSIT} USDC on Base or Arbitrum from your exchange to your own Lighter deposit address. No ETH needed.`],
              ["Enable trading", "One free signature makes a trading key that stays in this browser. It can only send money back to you."],
              ["Long or Short", "Long if you think the price will rise, Short if it will fall. Set your leverage and a stop-loss, then review and confirm."],
            ].map(([t, d], i) => (
              <li key={t} className="rounded-xl border border-emerald-900/50 bg-black/20 p-2.5">
                <span className="flex items-center gap-1.5 font-black text-white">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-400 text-black text-[11px]">{i + 1}</span>
                  {t}
                </span>
                <span className="block mt-1 leading-snug">{d}</span>
              </li>
            ))}
          </ol>
        )}
        {how && (
          <p className="w-full pb-1 text-[11px] font-normal text-emerald-100/50 leading-snug">
            Lighter&apos;s own terms: not for people in the US, Canada, the UK, China, North Korea, Russia, Ukraine, Cuba, Iran, Venezuela, Sudan,
            Belarus, Myanmar or Syria, or anyone under sanctions. Futures with leverage can lose your whole margin.
          </p>
        )}
      </div>

      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 flex flex-col md:flex-row md:items-center gap-2">
        <div className="flex gap-1 overflow-x-auto no-scrollbar">
          {[...LT_GROUPS.map((g) => [g.id, g.label]), ["fav", "★ Favourites"]].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setGroup(id)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-[12px] font-black whitespace-nowrap ${group === id ? "bg-emerald-500 text-black" : "bg-emerald-500/10 text-emerald-200/80 hover:text-white"}`}
            >
              {label}
              <Count n={counts[id]} />
            </button>
          ))}
        </div>
        <div className="md:ml-auto flex items-center gap-2 bg-black/40 border border-emerald-900/70 rounded-xl px-3 py-2 md:w-[260px]">
          <Search className="w-4 h-4 text-emerald-300/60" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search BTC, gold, NVDA, oil…" aria-label="Search markets" className="flex-1 min-w-0 bg-transparent outline-none text-sm text-white placeholder:text-emerald-200/35" />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Clear" className="text-emerald-200/50 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar px-1">
        {BOARD_SORTS.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSort(id)} className={`shrink-0 px-2 py-0.5 rounded-md text-[12px] font-bold whitespace-nowrap ${sort === id ? "text-white underline underline-offset-4 decoration-emerald-400" : "text-emerald-200/55 hover:text-white"}`}>
            {label}
          </button>
        ))}
      </div>

      {err && <p className="text-[12px] text-yellow-300">{err}</p>}
      {!priced.length && !err && (
        <div className="space-y-1.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-12 rounded-xl bg-emerald-500/[0.04] animate-pulse" />
          ))}
        </div>
      )}

      {/* wide screens: a table like the Spot list */}
      {priced.length > 0 && (
        <div className="hidden md:block rounded-2xl border border-emerald-900/70 bg-[#06100b] overflow-x-auto">
          <table className="w-full min-w-[860px] text-[12.5px]">
            <thead>
              <tr className="text-left text-[10.5px] uppercase tracking-wide text-emerald-200/45 border-b border-emerald-900/60">
                <th className="py-2.5 pl-3 w-8" />
                <th className="py-2.5 font-black">Market</th>
                <th className="py-2.5 font-black text-right">Price</th>
                <th className="py-2.5 font-black text-right">Change 24h</th>
                <th className="py-2.5 font-black text-right">Volume 24h</th>
                <th className="py-2.5 font-black text-right">Open interest</th>
                <th className="py-2.5 font-black text-right">Funding / 1h</th>
                <th className="py-2.5 font-black text-right">Leverage</th>
                <th className="py-2.5 pr-3 font-black text-right">Trade</th>
              </tr>
            </thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id} onClick={() => onOpen(m.sym)} className="border-b border-emerald-900/30 last:border-0 hover:bg-emerald-500/[0.07] cursor-pointer">
                  <td className="py-2 pl-3">
                    <button type="button" onClick={(e) => { e.stopPropagation(); toggleFav(m.sym); }} aria-label="Favourite">
                      <Star className={`w-4 h-4 ${favs.includes(m.sym) ? "fill-yellow-400 text-yellow-400" : "text-emerald-200/30"}`} />
                    </button>
                  </td>
                  <td className="py-2">
                    <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(m.sym); }} className="flex items-center gap-2.5 text-left min-w-0">
                      <LtLogo sym={m.sym} group={m.group} size={28} />
                      <span className="min-w-0">
                        <span className="block font-black text-white">{m.sym}-USD</span>
                        <span className="block text-[11px] text-emerald-200/45 truncate max-w-[220px]">{m.name || LT_GROUPS.find((g) => g.id === m.group)?.label}</span>
                      </span>
                    </button>
                  </td>
                  <td className="py-2 text-right">
                    <span className="block font-mono font-black text-white">{px(m.mark || m.last)}</span>
                    {rate > 0 && <span className="block font-mono text-[10.5px] text-emerald-200/40">{inr(m.mark || m.last, rate, 2)}</span>}
                  </td>
                  <td className={`py-2 text-right font-mono font-black ${(m.change ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(m.change)}</td>
                  <td className="py-2 text-right font-mono text-emerald-100/75">{usd(m.vol, 0)}</td>
                  <td className="py-2 text-right font-mono text-emerald-100/75">{usd(m.oi, 0)}</td>
                  <td className={`py-2 text-right font-mono ${(m.funding ?? 0) >= 0 ? "text-emerald-300" : "text-red-300"}`}>{fundTxt(m.funding)}</td>
                  <td className="py-2 text-right">
                    <span className="text-[11px] font-black text-emerald-300 bg-emerald-500/10 rounded px-1.5 py-0.5">{m.maxLev}×</span>
                  </td>
                  <td className="py-2 pr-3">
                    <Btns m={m} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* phones: one card per market */}
      {priced.length > 0 && (
        <div className="md:hidden rounded-2xl border border-emerald-900/70 bg-[#06100b] divide-y divide-emerald-900/40">
          {list.map((m) => (
            <div key={m.id} onClick={() => onOpen(m.sym)} className="flex items-center gap-2 px-2.5 py-2 cursor-pointer active:bg-emerald-500/[0.07]">
              <button type="button" onClick={(e) => { e.stopPropagation(); toggleFav(m.sym); }} aria-label="Favourite" className="shrink-0">
                <Star className={`w-3.5 h-3.5 ${favs.includes(m.sym) ? "fill-yellow-400 text-yellow-400" : "text-emerald-200/30"}`} />
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(m.sym); }} className="flex-1 flex items-center gap-2 min-w-0 text-left">
                <LtLogo sym={m.sym} group={m.group} size={26} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-black text-white truncate">
                    {m.sym} <span className="text-[9.5px] font-black text-emerald-300 bg-emerald-500/10 rounded px-1">{m.maxLev}×</span>
                  </span>
                  <span className="block text-[10.5px] font-mono text-emerald-200/45 truncate">Vol {usd(m.vol, 0)}</span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-[12.5px] font-mono font-black text-white">{px(m.mark || m.last)}</span>
                  <span className={`block text-[11px] font-mono font-black ${(m.change ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(m.change)}</span>
                </span>
              </button>
              <Btns m={m} small />
            </div>
          ))}
        </div>
      )}
      {priced.length > 0 && !list.length && <p className="p-6 text-center text-sm text-emerald-200/50">No market matches.</p>}
    </div>
  );
}

export default function LighterFutures() {
  // markets: every zero-fee Lighter market (positions held in one the site doesn't offer still show and can be closed);
  // offered: the ones the lists, picker and links show (ltScope.js: crypto, gold & commodities, US stocks & indices)
  const { list: markets, err: mErr } = useLtMarkets();
  const offered = useMemo(() => markets.filter((x) => x.offered), [markets]);
  const [sym, setSym] = useState("BTC");
  const [pick, setPick] = useState(false);
  // "board" = the market list (first screen, like Spot), "trade" = one market's trading screen
  const [view, setView] = useState("board");
  const [res, setRes] = useState("15m");
  const [bookTab, setBookTab] = useState("book");
  const [bookStep, setBookStep] = useState(0);
  const [favs, setFavs] = useState([]);
  const [openTabs, setOpenTabs] = useState(["BTC", "XAU", "ETH"]);
  // the visitor's currency per dollar (currency.js); 0 when they use dollars (then no second figure, no "my money" size unit)
  const rate = isUsd() ? 0 : curRate();
  const phone = useIsPhone();
  const wide = useIsWide(); // 1280px+: chart | book | order box; narrower: order form beside a compact book (exchange-app layout)
  const [chartOpen, setChartOpen] = useState(null); // phones start with the chart folded
  const showChart = chartOpen ?? !phone;
  const [limitClose, setLimitClose] = useState(null); // { p, price }

  // wallet + account
  const [wallets, setWallets] = useState([]);
  const [wallet, setWallet] = useState(null); // { name, provider, user }
  const [ai, setAi] = useState(undefined); // Lighter account index; null = no account yet
  const [acct, setAcct] = useState(null);
  const [livePos, setLivePos] = useState(null); // positions from the stream
  const [myTrades, setMyTrades] = useState([]);
  const [keyOk, setKeyOk] = useState(false);
  const [orders, setOrders] = useState([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);

  // order box
  const [side, setSide] = useState("long");
  const [kind, setKind] = useState("market");
  const [sizeIn, setSizeIn] = useState("");
  const [unit, setUnit] = useState("margin");
  const [limitPx, setLimitPx] = useState("");
  const [stopPx, setStopPx] = useState("");
  const [postOnly, setPostOnly] = useState(false);
  const [reduceOnly, setReduceOnly] = useState(false);
  const [lev, setLev] = useState(3);
  const [isolated, setIsolated] = useState(false);
  const [tpslOn, setTpslOn] = useState(false);
  const [tpPx, setTpPx] = useState("");
  const [slPx, setSlPx] = useState("");
  const [review, setReview] = useState(null);
  const [agree, setAgree] = useState(false);

  // bottom tabs
  const [tab, setTab] = useState("positions");
  const [orderHist, setOrderHist] = useState(null);
  const [fundHist, setFundHist] = useState(null);
  const [hideOther, setHideOther] = useState(false);
  const [editTpsl, setEditTpsl] = useState(null);
  const [marginBox, setMarginBox] = useState(null);
  const [transfers, setTransfers] = useState(null);
  const [posSort, setPosSort] = useState({ k: "value", d: -1 });
  // screen extras
  const [range, setRange] = useState(null); // a chart period (1d, 7d, …) or null
  const [bookView, setBookView] = useState("both");
  const [bookInr, setBookInr] = useState(false);
  const [quickAmt, setQuickAmt] = useState("");
  const [levOpen, setLevOpen] = useState(false);
  const [calc, setCalc] = useState(false);

  // money
  const [moneyBox, setMoneyBox] = useState(""); // deposit | withdraw
  const [depChain, setDepChain] = useState(DEPOSIT_CHAINS[0]);
  const [depAddr, setDepAddr] = useState("");
  const [depBal, setDepBal] = useState(null);
  const [depEth, setDepEth] = useState(null); // ETH on the deposit network (for its network fee)
  const [amt, setAmt] = useState("");
  const [wDelay, setWDelay] = useState(0);
  const [fastInfo, setFastInfo] = useState(null); // Lighter's fast-withdraw pool and fee, null = not available
  const [wFast, setWFast] = useState(true);
  const [wDest, setWDest] = useState("exchange"); // "exchange" (fast withdrawal straight to the user's exchange: no ETH) or "wallet"
  const [exAddr, setExAddr] = useState("");
  const [exOk, setExOk] = useState(false);
  const [depOwn, setDepOwn] = useState(false); // show "send from this wallet" (needs a little ETH) under the exchange route

  const m = useMemo(() => markets.find((x) => x.sym === sym) || null, [markets, sym]);
  // the chart, book and trades of the open market are followed only on the trading screen (Lighter's REST limit is 60 a minute)
  const onScreen = view === "trade" ? m : null;
  const { candles, loading, loadOlder } = useLtCandles(onScreen, res);
  const book = useLtBook(onScreen?.id);
  const trades = useLtTrades(onScreen?.id);
  const levels = useMemo(() => bookLevels(book, bookView === "both" ? 13 : 26, bookStep), [book, bookStep, bookView]);
  const bestAsk = levels.asks[0]?.px || m?.ask || 0;
  const bestBid = levels.bids[0]?.px || m?.bid || 0;
  const mark = m?.mark || m?.last || 0;
  const mid = bestAsk > 0 && bestBid > 0 ? (bestAsk + bestBid) / 2 : mark;

  useEffect(() => {
    try {
      const f = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
      if (Array.isArray(f)) setFavs(f.slice(0, 60));
      const t = JSON.parse(localStorage.getItem(TABS_KEY) || "null");
      if (Array.isArray(t) && t.length) {
        setOpenTabs(t.slice(0, 8));
        setSym(t[0]);
      }
    } catch {}
  }, []);
  const saveTabs = (next) => {
    setOpenTabs(next);
    try {
      localStorage.setItem(TABS_KEY, JSON.stringify(next));
    } catch {}
  };
  const openMarket = (s) => {
    const mk = markets.find((x) => x.sym === s);
    // a market the site doesn't offer opens only to close a position already held in it
    if (mk && !mk.offered && !positions.some((p) => p.marketId === mk.id)) return say(false, `${s} futures aren't offered on CreateCrypto (only crypto, gold & commodities and US stocks).`);
    setSym(s);
    setPick(false);
    if (!openTabs.includes(s)) saveTabs([s, ...openTabs].slice(0, 8));
  };
  // opened from a coin's page ("Open ETH futures"): start on that market
  useEffect(() => {
    const want = () => {
      const w = window.__prOpenTrade;
      if (!w?.market || Date.now() - w.at > 60000 || !offered.some((x) => x.sym === w.market)) return;
      window.__prOpenTrade = null;
      openMarket(w.market);
      if (w.side === "long" || w.side === "short") setSide(w.side);
      setView("trade");
    };
    want();
    window.addEventListener("pr:trade", want);
    return () => window.removeEventListener("pr:trade", want);
  }, [markets.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // from the market list: open the market's trading screen, already on Long or Short
  const openFromBoard = (s, sd) => {
    openMarket(s);
    if (sd === "long" || sd === "short") setSide(sd);
    setView("trade");
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const closeTab = (s) => {
    const next = openTabs.filter((x) => x !== s);
    if (!next.length) next.push("BTC");
    saveTabs(next);
    if (s === sym) setSym(next[0]);
  };
  const toggleFav = (s) =>
    setFavs((prev) => {
      const next = prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s];
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

  // a new market: default leverage within its limit, fresh inputs
  useEffect(() => {
    if (!m) return;
    const s = acct?.settings?.[m.id];
    setLev(s?.lev ? Math.min(s.lev, m.maxLev) : Math.min(3, m.maxLev));
    if (s) setIsolated(s.isolated);
    setLimitPx("");
    setStopPx("");
    setTpPx("");
    setSlPx("");
    setBookStep(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m?.id]);

  useEffect(() => {
    document.body.classList.add("trade-bar-on");
    return () => document.body.classList.remove("trade-bar-on");
  }, []);
  useEffect(() => {
    const key = (e) => {
      if (e.key !== "Escape" || busy) return;
      if (calc) setCalc(false);
      else if (levOpen) setLevOpen(false);
      else if (review) setReview(null);
      else if (editTpsl) setEditTpsl(null);
      else if (marginBox) setMarginBox(null);
      else if (moneyBox) setMoneyBox("");
      else if (limitClose) setLimitClose(null);
      else if (pick) setPick(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // wallets (EIP-6963), reconnect the last one quietly
  useEffect(() => {
    evmWallets().then(async (list) => {
      setWallets(list);
      try {
        const last = localStorage.getItem(WALLET_KEY);
        const w = list.find((x) => x.name === last);
        if (!w) return;
        const accts = await w.provider.request({ method: "eth_accounts" });
        if (accts?.[0]) {
          setWallet({ name: w.name, provider: w.provider, user: accts[0].toLowerCase() });
          rememberAddr(accts[0].toLowerCase());
        }
      } catch {}
    });
  }, []);
  const connect = async (w) => {
    setMsg(null);
    try {
      const user = (await evmConnect(w.provider)).toLowerCase();
      setWallet({ name: w.name, provider: w.provider, user });
      localStorage.setItem(WALLET_KEY, w.name);
      rememberAddr(user);
    } catch (e) {
      setMsg({ ok: false, text: plainLt(e?.message) });
    }
  };
  const disconnect = () => {
    if (wallet) evmDisconnect(wallet.provider);
    setWallet(null);
    setAi(undefined);
    setAcct(null);
    setLivePos(null);
    setMyTrades([]);
    setOrders([]);
    setKeyOk(false);
    setOrderHist(null);
    setFundHist(null);
    try {
      localStorage.removeItem(WALLET_KEY);
    } catch {}
  };

  // the wallet's Lighter account (none until its first deposit arrives: re-checked every 30 s)
  useEffect(() => {
    if (!wallet) return;
    let dead = false, t = null;
    const look = () =>
      ltAccountIndex(wallet.user)
        .then((i) => {
          if (dead) return;
          setAi(i);
          if (i == null) t = setTimeout(look, 30000);
        })
        .catch(() => !dead && (t = setTimeout(look, 15000)));
    look();
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [wallet]);
  const refreshAcct = useCallback(() => {
    if (ai == null) return Promise.resolve();
    return ltAccount(ai).then(setAcct).catch(() => {});
  }, [ai]);
  useEffect(() => {
    if (ai == null) return;
    refreshAcct();
    const id = setInterval(() => document.visibilityState === "visible" && refreshAcct(), 15000);
    const off = ltSubscribe(`account_all/${ai}`, (msg) => {
      if (msg.positions && typeof msg.positions === "object") {
        setLivePos((prev) => {
          const next = { ...(prev || {}) };
          for (const [k, p] of Object.entries(msg.positions)) next[k] = normPosition(p);
          return next;
        });
      }
      if (msg.trades && typeof msg.trades === "object") {
        const add = Object.values(msg.trades).flat().map((t) => ({ ...normTrade(t), sym: t.market_symbol, mine: t }));
        if (add.length)
          setMyTrades((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            return [...add.filter((x) => !seen.has(x.id)), ...prev].sort((a, b) => b.time - a.time).slice(0, 200);
          });
      }
    });
    return () => {
      clearInterval(id);
      off();
    };
  }, [ai, refreshAcct]);
  // the saved trading key (made in this browser); checked once with Lighter
  useEffect(() => {
    if (!wallet || ai == null) return setKeyOk(false);
    const s = savedKeyInfo(wallet.user);
    if (!s || s.ai !== ai) return setKeyOk(false);
    let dead = false;
    keyStillActive(wallet.user).then((ok) => {
      if (dead) return;
      if (!ok) forgetKey(wallet.user);
      setKeyOk(ok);
    });
    return () => {
      dead = true;
    };
  }, [wallet, ai]);
  // open orders every 10 s once trading is enabled
  const refreshOrders = useCallback(() => {
    if (!wallet || ai == null || !keyOk) return Promise.resolve();
    return ltActiveOrders(wallet.user, ai).then(setOrders).catch(() => {});
  }, [wallet, ai, keyOk]);
  useEffect(() => {
    if (!keyOk) return;
    refreshOrders();
    const id = setInterval(() => document.visibilityState === "visible" && refreshOrders(), 10000);
    return () => clearInterval(id);
  }, [keyOk, refreshOrders]);
  // order history / funding while their tab is open
  useEffect(() => {
    if (!wallet || ai == null || (tab !== "history" && tab !== "funding" && tab !== "transfers")) return;
    let dead = false;
    const run = () =>
      tab === "history"
        ? keyOk && ltOrderHistory(wallet.user, ai, 100).then((h) => !dead && setOrderHist(h)).catch(() => !dead && setOrderHist((x) => x || []))
        : tab === "transfers"
        ? keyOk && ltTransfers(wallet.user, ai).then((t) => !dead && setTransfers(t)).catch(() => !dead && setTransfers((x) => x || []))
        : ltPositionFunding(ai, 100).then((f) => !dead && setFundHist(f)).catch(() => !dead && setFundHist((x) => x || []));
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), 30000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [wallet, ai, tab, keyOk]);

  const marketsById = useMemo(() => Object.fromEntries(markets.map((x) => [x.id, x])), [markets]);
  const positions = useMemo(() => {
    const base = acct?.positions || [];
    const byId = Object.fromEntries(base.map((p) => [p.marketId, p]));
    if (livePos) for (const [k, p] of Object.entries(livePos)) byId[k] = p;
    return Object.values(byId).filter((p) => p.size !== 0);
  }, [acct, livePos]);
  const upnl = positions.reduce((t, p) => t + p.upnl, 0);
  const available = acct?.available || 0;
  const value = acct?.value || acct?.collateral || 0;
  const hasFunds = value >= 1;
  // cross margin ratio = maintenance margin of the cross positions ÷ account value (Lighter liquidates at 100%)
  const crossMM = positions.filter((p) => !p.isolated).reduce((t, p) => t + Math.abs(p.size) * (marketsById[p.marketId]?.mark || p.entry) * (marketsById[p.marketId]?.mmf || 0), 0);
  const marginRatio = value > 0 && positions.length ? (crossMM / value) * 100 : null;
  // the take-profit / stop-loss trigger prices already set on each market (reduce-only trigger orders)
  const tpslByMarket = useMemo(() => {
    const out = {};
    for (const o of orders) {
      if (!o.reduce_only) continue;
      const t = String(o.type || "");
      const k = /take-profit/.test(t) ? "tp" : /stop-loss/.test(t) ? "sl" : null;
      if (!k) continue;
      const id = Number(o.market_index);
      (out[id] = out[id] || {})[k] = Number(o.trigger_price);
    }
    return out;
  }, [orders]);
  const posHere = positions.find((p) => p.marketId === m?.id);

  // ---- order box figures ----
  const isLong = side === "long";
  const refPx = kind === "limit" || kind === "stopLimit" ? num(limitPx) : kind === "stopMarket" ? num(stopPx) : isLong ? bestAsk || mark : bestBid || mark;
  const amount = num(sizeIn);
  const fxNow = curRate() || 1; // visitor's currency per dollar (1 until a rate is known; USDC counts as dollars)
  const posValue = !(refPx > 0) ? 0 : unit === "margin" ? (amount / fxNow) * lev : unit === "value" ? amount / fxNow : amount * refPx;
  const size = m && refPx > 0 ? roundSize(m, posValue / refPx) : 0;
  const notional = size * refPx;
  const marginNeed = lev > 0 ? notional / lev : 0;
  const liq = m && refPx > 0 && size > 0 && !reduceOnly ? estLiq(m, isLong, refPx, lev) : 0;
  const maxValue = available * lev;
  // buying power each way (an opposite position is closed first, which frees its value)
  const posValueHere = posHere ? Math.abs(posHere.size) * (mark || posHere.entry) : 0;
  const maxLong = maxValue + (posHere && !posHere.isLong ? posValueHere : 0);
  const maxShort = maxValue + (posHere && posHere.isLong ? posValueHere : 0);
  const sizePct = maxValue > 0 ? Math.min(100, Math.round((notional / maxValue) * 100)) : 0;
  const setPctOf = (p) => {
    const v = (maxValue * p) / 100;
    if (!(v > 0)) return;
    // rounded down, so 100% never asks for more than is free
    const inBox = (x) => (x >= 1000 || !decimalsOf(curCode()) ? String(Math.floor(x)) : (Math.floor(x * 100) / 100).toFixed(2));
    setSizeIn(unit === "margin" ? inBox((v / lev) * fxNow) : unit === "value" ? inBox(v * fxNow) : refPx > 0 ? String(roundSize(m, v / refPx)) : "");
  };
  const tp = tpslOn && (kind === "market" || kind === "limit") && !reduceOnly ? num(tpPx) : 0;
  const sl = tpslOn && (kind === "market" || kind === "limit") && !reduceOnly ? num(slPx) : 0;
  const problem = (() => {
    if (!m) return "Loading the market…";
    if (!m.offered && !reduceOnly) return "This market isn't offered on CreateCrypto. Tick Reduce only to close your position.";
    if (kind !== "market" && !(refPx > 0)) return kind === "stopMarket" ? "Enter the trigger price." : "Enter a price.";
    if (kind === "stopLimit" && !(num(stopPx) > 0)) return "Enter the trigger price.";
    const sp = sizeProblem(m, size, refPx);
    if (sp) return sp;
    if (!reduceOnly && marginNeed > available + 1e-6) return `Needs ${usd(marginNeed)} margin; ${usd(available)} is free.`;
    if (tp && (isLong ? tp <= refPx : tp >= refPx)) return `Take profit must be ${isLong ? "above" : "below"} the entry price.`;
    if (sl && (isLong ? sl >= refPx : sl <= refPx)) return `Stop loss must be ${isLong ? "below" : "above"} the entry price.`;
    if (sl && liq > 0 && (isLong ? sl <= liq : sl >= liq)) return "The stop loss is past the estimated liquidation price.";
    return "";
  })();

  const say = (ok, text) => setMsg({ ok, text });
  const run = async (label, f) => {
    if (busy) return;
    setBusy(label);
    setMsg(null);
    try {
      await f();
    } catch (e) {
      say(false, plainLt(e?.message));
    } finally {
      setBusy("");
    }
  };
  const enable = () =>
    run("enable", async () => {
      await enableTrading(wallet.provider, wallet.user, ai);
      setKeyOk(true);
      say(true, "Trading is on. This browser now holds a trading key for your Lighter account (it can't send your money anywhere else).");
    });
  const disable = () => {
    if (!window.confirm("Switch off trading on this device? Your wallet signs once (free) and the trading key stops working everywhere. Your money and positions stay on Lighter; tap Enable trading any time to start again.")) return;
    run("disable", async () => {
      await disableTrading(wallet.provider, wallet.user, ai);
      setKeyOk(false);
      say(true, "Trading key switched off. Nobody can trade with it any more. Your money and positions are untouched.");
    });
  };

  const openReview = () => {
    if (problem || !m) return;
    setAgree(false);
    setReview({ isLong, kind, size, refPx, notional, marginNeed, lev, isolated, liq, tp, sl, trigger: num(stopPx), postOnly: kind === "limit" && postOnly, reduceOnly, sym: m.sym });
  };
  // one-tap market order from the bar above the chart (margin in $ at the order box's leverage), through the same review
  const quick = (long) => {
    if (!m || !keyOk) return;
    if (!m.offered) return say(false, "This market isn't offered on CreateCrypto. You can only close a position in it (Positions → Close).");
    const ref = long ? bestAsk || mark : bestBid || mark;
    // the margin box is in the visitor's currency; Lighter counts in USDC
    const s = ref > 0 ? roundSize(m, ((num(quickAmt) / (curRate() || 1)) * lev) / ref) : 0;
    const n = s * ref, mg = n / lev;
    const prob = sizeProblem(m, s, ref) || (mg > available + 1e-6 ? `Needs ${usd(mg)} margin; ${usd(available)} is free.` : "");
    if (prob) return say(false, prob);
    setAgree(false);
    setReview({ isLong: long, kind: "market", size: s, refPx: ref, notional: n, marginNeed: mg, lev, isolated, liq: estLiq(m, long, ref, lev), tp: 0, sl: 0, trigger: 0, postOnly: false, reduceOnly: false, sym: m.sym });
  };
  const closeAll = () =>
    run("closeAll", async () => {
      const list = positions.slice();
      for (const p of list) {
        const pm = marketsById[p.marketId];
        if (pm) await closePosition(wallet.user, pm, p, pm.id === m?.id ? (p.isLong ? bestBid || mark : bestAsk || mark) : pm.mark);
      }
      say(true, `Closing ${list.length} position${list.length === 1 ? "" : "s"} at market…`);
      setTimeout(refreshAcct, 2500);
    });
  const submit = () =>
    run("order", async () => {
      const r = review;
      const cur = acct?.settings?.[m.id];
      if (!r.reduceOnly && (!cur || cur.lev !== r.lev || cur.isolated !== r.isolated)) {
        await setLeverage(wallet.user, m, r.lev, r.isolated);
        setAcct((a) => (a ? { ...a, settings: { ...a.settings, [m.id]: { lev: r.lev, isolated: r.isolated } } } : a));
      }
      const price = r.kind === "market" ? (r.isLong ? bestAsk || mark : bestBid || mark) : r.kind === "stopMarket" ? 0 : r.refPx;
      const sent = await placeOrder(wallet.user, m, { isLong: r.isLong, size: r.size, kind: r.kind, price, trigger: r.kind.startsWith("stop") ? (r.kind === "stopMarket" ? r.refPx : r.trigger) : 0, postOnly: r.postOnly, reduceOnly: r.reduceOnly, tp: r.tp, sl: r.sl, ref: mark });
      setReview(null);
      setSizeIn("");
      say(true, "Sent to Lighter. Checking the result…");
      if (r.kind === "market") {
        await new Promise((ok) => setTimeout(ok, 2500));
        const o = await orderOutcome(wallet.user, ai, sent.coi).catch(() => null);
        if (o) say(o.status === "filled", o.status === "filled" ? `Filled: ${r.isLong ? "long" : "short"} ${o.filled_base_amount} ${r.sym}${Number(o.filled_quote_amount) > 0 ? ` for ${usd(Number(o.filled_quote_amount))}` : ""}.` : statusText(o.status));
        else say(true, "Order sent. It shows under Positions in a few seconds.");
      } else say(true, "Order placed. It shows under Open orders.");
      refreshAcct();
      refreshOrders();
    });

  const doClose = (p) => {
    const pm = marketsById[p.marketId];
    if (!pm) return;
    run("close:" + p.marketId, async () => {
      const ref = pm.id === m?.id ? (p.isLong ? bestBid || mark : bestAsk || mark) : pm.mark;
      await closePosition(wallet.user, pm, p, ref);
      say(true, `Closing ${pm.sym} at market…`);
      setTimeout(() => refreshAcct(), 2500);
    });
  };
  const doCancel = (o) => run("cancel:" + (o.order_id || o.order_index), async () => {
    await cancelOrder(wallet.user, o);
    say(true, "Cancel sent.");
    setTimeout(refreshOrders, 1500);
  });
  const doCancelAll = () => run("cancelAll", async () => {
    await cancelAll(wallet.user);
    say(true, "Cancelling every open order…");
    setTimeout(refreshOrders, 1500);
  });
  const saveTpsl = () => {
    const e = editTpsl;
    const pm = marketsById[e.p.marketId];
    run("tpsl", async () => {
      for (const o of orders.filter((o) => Number(o.market_index) === pm.id && o.reduce_only && /take-profit|stop-loss/.test(o.type))) await cancelOrder(wallet.user, o);
      await setPositionTpsl(wallet.user, pm, e.p, { tp: num(e.tp), sl: num(e.sl) });
      setEditTpsl(null);
      say(true, "Take profit / stop loss set.");
      setTimeout(refreshOrders, 1500);
    });
  };
  const saveMargin = () => {
    const b = marginBox;
    const pm = marketsById[b.p.marketId];
    run("margin", async () => {
      await updateMargin(wallet.user, pm, num(b.amt), b.add);
      setMarginBox(null);
      say(true, b.add ? "Margin added." : "Margin removed.");
      setTimeout(refreshAcct, 2000);
    });
  };

  // ---- deposit / withdraw ----
  useEffect(() => {
    if (moneyBox !== "deposit" || !wallet) return;
    let dead = false;
    setDepAddr("");
    setDepBal(null);
    setDepEth(null);
    ethBalance(depChain.id, wallet.user).then((b) => !dead && setDepEth(b)).catch(() => {});
    ltDepositAddress(depChain.id, wallet.user).then((a) => !dead && setDepAddr(a)).catch((e) => !dead && say(false, plainLt(e?.message)));
    evmBalance(depChain.id, wallet.user, depChain.usdc).then((b) => !dead && setDepBal(Number(b) / 1e6)).catch(() => {});
    return () => {
      dead = true;
    };
  }, [moneyBox, depChain, wallet]);
  useEffect(() => {
    if (moneyBox !== "withdraw") return;
    ltWithdrawDelay().then(setWDelay).catch(() => {});
    setFastInfo(null);
    if (wallet?.user) fastWithdrawInfo(wallet.user).then(setFastInfo).catch(() => setFastInfo(null));
    try {
      setExAddr(wallet?.user ? localStorage.getItem(`pr_lt_exaddr_v1:${wallet.user}`) || "" : "");
    } catch {}
    setExOk(false);
  }, [moneyBox, wallet?.user]);
  const sendDeposit = () =>
    run("deposit", async () => {
      const a = num(amt);
      if (!(a >= MIN_DEPOSIT)) throw new Error(`The smallest deposit is ${MIN_DEPOSIT} USDC.`);
      if (depBal != null && a > depBal + 1e-6) throw new Error(`Your wallet has ${depBal.toFixed(2)} USDC on ${depChain.name}.`);
      if (!depAddr) throw new Error("Waiting for your deposit address.");
      await ensureChain(wallet.provider, depChain.id);
      const tx = usdcTransferTx(wallet.user, depChain.usdc, depAddr, a);
      await wallet.provider.request({ method: "eth_estimateGas", params: [tx] }); // test-run: a failing transfer is never sent
      const hash = await wallet.provider.request({ method: "eth_sendTransaction", params: [tx] });
      noteDeposit(wallet.user, a, acct?.collateral ?? 0); // the robot follows it until Lighter credits it
      setAmt("");
      setMoneyBox("");
      say(true, `Sent ${a} USDC on ${depChain.name} (transaction ${String(hash).slice(0, 10)}…). Lighter credits it in about 15-20 minutes; progress shows on your account card.`);
    });
  const sendWithdraw = () =>
    run("withdraw", async () => {
      const a = num(amt);
      if (!(a >= MIN_WITHDRAW)) throw new Error(`The smallest withdrawal is ${MIN_WITHDRAW} USDC.`);
      if (a > available + 1e-6) throw new Error(`${usd(available)} is free to withdraw.`);
      const toEx = wDest === "exchange";
      const dest = exAddr.trim();
      if (toEx) {
        if (!fastInfo) throw new Error("Lighter's fast withdrawal isn't available right now, so it can't go straight to an exchange. Try again later or withdraw to your wallet.");
        if (!/^0x[0-9a-fA-F]{40}$/.test(dest)) throw new Error("Paste your exchange's USDC deposit address for the Ethereum (ERC20) network: it starts with 0x and has 42 characters.");
        if (dest.toLowerCase() === wallet.user.toLowerCase()) throw new Error("That's your own wallet. Choose \"My wallet\" instead, or paste your exchange's deposit address.");
        if (!exOk) throw new Error("Tick the box to confirm it's your exchange's USDC address on Ethereum (ERC20).");
        if (a < MIN_FAST_WITHDRAW) throw new Error(`Sending straight to an exchange needs at least ${MIN_FAST_WITHDRAW} USDC.`);
      }
      const fast = toEx || Boolean(wFast && fastInfo && a >= MIN_FAST_WITHDRAW);
      if (fast && a + fastInfo.feeUsdc > available + 1e-6) throw new Error(`${usd(available)} is free; the fast withdrawal adds a ${fastInfo.feeUsdc} USDC fee.`);
      const ethBefore = await ethUsdc(wallet.user).catch(() => null);
      if (fast) await fastWithdraw(wallet.provider, wallet.user, a, fastInfo, toEx ? dest : wallet.user);
      else await withdraw(wallet.user, a);
      if (toEx) {
        try {
          localStorage.setItem(`pr_lt_exaddr_v1:${wallet.user}`, dest);
        } catch {}
      }
      noteWithdraw(wallet.user, a, ethBefore, fast, toEx ? dest : ""); // the robot watches for it on Ethereum, then offers "Move to Base"
      setAmt("");
      setMoneyBox("");
      if (toEx) say(true, `${a} USDC sent to your exchange (${dest.slice(0, 6)}…${dest.slice(-4)}, USDC on Ethereum). Fast withdrawals usually arrive within minutes.`);
      else say(true, `Withdrawal of ${a} USDC sent. It arrives at your wallet address on Ethereum${fast ? ", usually within a few minutes (fast withdrawal)" : wDelay ? ` in about ${Math.ceil(wDelay / 60)} minutes` : ""}; progress shows on your account card.`);
      setTimeout(refreshAcct, 2500);
    });

  // warm up the signer once the wallet can trade, so the first order isn't slow
  useEffect(() => {
    if (keyOk || ai != null) loadSigner().catch(() => {});
  }, [keyOk, ai]);

  const tabsRows = (rows) => (hideOther && m ? rows.filter((r) => r.marketId === m.id || Number(r.market_index) === m.id || r.sym === m.sym) : rows);
  const walletButtons = (
    <div className="space-y-1.5">
      {wallets.length ? (
        wallets.map((w) => (
          <button key={w.name} type="button" onClick={() => connect(w)} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-sm font-black text-white">
            {w.icon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={w.icon} alt="" className="w-5 h-5 rounded" />
            ) : (
              <Wallet className="w-5 h-5 text-emerald-300" />
            )}
            {w.name}
          </button>
        ))
      ) : (
        <p className="text-[12px] text-emerald-200/60">No Ethereum wallet found. Install MetaMask, Rabby, Trust or Phantom (Ethereum), or open this page in your wallet's browser.</p>
      )}
    </div>
  );

  // a price box with − / + one tick (Lighter's price step for this market)
  const tick = m ? Math.pow(10, -m.pxDec) : 0;
  const priceField = (value, set, ph) => {
    const bump = (dir) => {
      const base = num(value) || mid || mark;
      if (!(base > 0) || !m) return;
      set(String(roundPx(m, base + dir * tick)));
    };
    return (
      <div className="flex-1 min-w-0 flex items-stretch bg-black/40 border border-emerald-900/70 focus-within:border-emerald-500 rounded-lg mt-0.5">
        <button type="button" onClick={() => bump(-1)} aria-label="Lower price" className="px-2 text-emerald-200/70 hover:text-white"><Minus className="w-3.5 h-3.5" /></button>
        <input value={value} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={ph} className="flex-1 min-w-0 bg-transparent px-1 py-2 text-sm text-center font-mono text-white outline-none" />
        <button type="button" onClick={() => bump(1)} aria-label="Higher price" className="px-2 text-emerald-200/70 hover:text-white"><Plus className="w-3.5 h-3.5" /></button>
      </div>
    );
  };
  // what the wallet needs before it can trade (null once trading is enabled)
  const accountNotice = !wallet ? (
    <div className="space-y-2">
      <p className="text-[12.5px] text-emerald-100/80 font-bold">Connect an Ethereum wallet to trade on Lighter. Your money stays in your own Lighter account.</p>
      {walletButtons}
    </div>
  ) : ai === undefined ? (
    <p className="text-[12px] text-emerald-200/60 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Looking up your Lighter account…</p>
  ) : ai === null ? (
    <div className="space-y-2 rounded-xl bg-emerald-500/5 border border-emerald-900/60 p-3">
      <p className="text-[12.5px] text-white font-black">No Lighter account for this wallet yet</p>
      <p className="text-[11.5px] text-emerald-200/65">Your first deposit (at least {MIN_DEPOSIT} USDC on Base or Arbitrum) creates it. Easiest: withdraw USDC from your exchange straight to your deposit address, so no ETH is needed. It appears here by itself in about 15-20 minutes.</p>
      <button type="button" onClick={() => { setAmt(""); setMoneyBox("deposit"); }} className="w-full py-2 rounded-xl bg-emerald-500 text-black text-sm font-black">Deposit USDC</button>
    </div>
  ) : !keyOk ? (
    <div className="space-y-2 rounded-xl bg-emerald-500/5 border border-emerald-900/60 p-3">
      <p className="text-[12.5px] text-white font-black">Enable trading (one signature)</p>
      <p className="text-[11.5px] text-emerald-200/65">Your wallet signs once to give this browser a trading key for your Lighter account. The key can place and cancel orders and withdraw only to your own wallet; it can't send money anywhere else. It stays encrypted on this device.</p>
      <button type="button" disabled={Boolean(busy)} onClick={enable} className="w-full py-2 rounded-xl bg-emerald-500 text-black text-sm font-black disabled:opacity-50 flex items-center justify-center gap-2">
        {busy === "enable" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />} Enable trading
      </button>
    </div>
  ) : null;

  // The order form, laid out like an exchange's: compact = the half-width form of the phone/tablet layout
  const orderForm = (compact) => {
    const lbl = compact ? "text-[10px]" : "text-[11px]";
    const inputCls = `w-full bg-black/40 border border-emerald-900/70 rounded-lg ${compact ? "px-2 py-1.5 text-[12.5px]" : "px-3 py-2 text-sm"} font-mono text-white outline-none focus:border-emerald-500`;
    const maxHere = isLong ? maxLong : maxShort;
    const symNow = curSym().trim();
    const unitList = UNITS.map(([u, l]) => [u, u === "coin" ? l : `${l} ${symNow}`]);
    const holder = unit === "margin" ? `Margin in ${symNow}` : unit === "value" ? `Position value in ${symNow}` : `Amount of ${m?.sym || "coin"}`;
    return (
      <div className={compact ? "space-y-2" : "space-y-2.5"}>
        {/* margin mode + leverage */}
        <div className="relative flex items-center gap-1.5">
          <div className="flex-1 min-w-0 grid grid-cols-2 p-0.5 rounded-lg bg-black/40 border border-emerald-900/70" role="group" aria-label="Margin mode">
            {[["cross", "Cross"], ["iso", "Isolated"]].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setIsolated(id === "iso")} aria-pressed={(id === "iso") === isolated} className={`rounded-md ${compact ? "py-0.5 text-[11px]" : "py-1 text-[11.5px]"} font-black ${(id === "iso") === isolated ? "bg-white/10 text-white" : "text-emerald-200/50 hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setLevOpen((o) => !o)} aria-label="Leverage" title={riskOf(lev).label} className={`flex-1 flex items-center justify-center gap-1.5 bg-black/40 border rounded-lg px-2 ${compact ? "py-1 text-[11.5px]" : "py-1.5 text-[12.5px]"} font-black`} style={{ borderColor: `${riskOf(lev).color}66`, color: riskOf(lev).color }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: riskOf(lev).color }} /> {lev}× <ChevronDown className="w-3.5 h-3.5 opacity-80" />
          </button>
          {!compact && (
            <>
              <span className="text-[10.5px] font-black text-emerald-300 bg-emerald-500/10 rounded-md px-1.5 py-1 whitespace-nowrap">0% fee</span>
              <button type="button" onClick={() => setCalc(true)} title="Futures calculator" aria-label="Futures calculator" className="p-1.5 rounded-lg bg-black/40 border border-emerald-900/70 text-emerald-200 hover:text-white">
                <Calculator className="w-4 h-4" />
              </button>
            </>
          )}
          {levOpen && (
            <div className={`${compact ? "fixed inset-x-3 top-1/4 z-[80]" : "absolute left-0 right-0 top-full mt-1 z-30"} rounded-2xl border border-white/10 bg-[#0a1410] shadow-2xl p-3.5 space-y-3`}>
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-black text-white">Adjust leverage</span>
                <span className="text-[10.5px] text-emerald-200/55">max {m?.maxLev || "—"}× on {m?.sym}</span>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setLev((l) => Math.max(1, l - 1))} aria-label="Less leverage" className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/10 text-white grid place-items-center"><Minus className="w-4 h-4" /></button>
                <div className="flex-1 text-center">
                  <input value={lev} onChange={(e) => setLev(Math.max(1, Math.min(m?.maxLev || 1, Math.round(num(e.target.value)) || 1)))} inputMode="numeric" aria-label="Leverage number" className="w-full bg-transparent text-center text-[28px] leading-none font-black outline-none" style={{ color: riskOf(lev).color }} />
                  <span className="text-[10.5px] font-black uppercase tracking-wide" style={{ color: riskOf(lev).color }}>{riskOf(lev).label}</span>
                </div>
                <button type="button" onClick={() => setLev((l) => Math.min(m?.maxLev || 1, l + 1))} aria-label="More leverage" className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/10 text-white grid place-items-center"><Plus className="w-4 h-4" /></button>
              </div>
              <MarkSlider value={lev} min={1} max={m?.maxLev || 1} onChange={(v) => setLev(Math.max(1, Math.round(v)))} marks={levMarks(m?.maxLev || 1)} gradient={LEV_GRADIENT} color={riskOf(lev).color} format={(v) => `${v}×`} markLabel={(v) => `${v}×`} ariaLabel="Leverage slider" />
              <div className="rounded-xl bg-black/30 px-3 py-2 text-[11px] leading-snug text-emerald-100/70">
                Buying power <b className="text-white">{usd(available * lev)}</b> with {usd(available)} available.
                {lev > 1 && <> A <b style={{ color: riskOf(lev).color }}>{(100 / lev).toFixed(1)}%</b> move against you can wipe out the margin.</>}
              </div>
              <button type="button" onClick={() => setLevOpen(false)} className="w-full py-2 rounded-xl bg-white text-black text-[13px] font-black">Confirm {lev}×</button>
            </div>
          )}
        </div>

        {/* Buy / Sell */}
        <SideSwitch isLong={isLong} onLong={() => setSide("long")} onShort={() => setSide("short")} compact={compact} longLabel={compact ? "Buy" : "Buy / Long"} shortLabel={compact ? "Sell" : "Sell / Short"} />

        {/* order type */}
        {compact ? (
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Order type" className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-2 py-1.5 text-[12px] font-black text-white outline-none">
            {KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        ) : (
          <div className="flex gap-3 border-b border-emerald-900/60">
            {KINDS.map(([id, label]) => (
              <button key={id} type="button" onClick={() => setKind(id)} className={`pb-1.5 -mb-px border-b-2 text-[12px] font-black whitespace-nowrap ${kind === id ? "text-white border-emerald-400" : "text-emerald-200/55 border-transparent hover:text-white"}`}>{label}</button>
            ))}
          </div>
        )}

        {/* available */}
        <div className={`flex items-center justify-between ${lbl} font-bold`}>
          <span className="text-emerald-200/50">Avbl</span>
          <span className="flex items-center gap-1 font-mono text-white">
            {usd(available)}
            {wallet && ai != null && (
              <button type="button" onClick={() => { setAmt(""); setMoneyBox("deposit"); }} title="Add funds" aria-label="Add funds" className="text-emerald-300"><Plus className="w-3 h-3" /></button>
            )}
          </span>
        </div>

        {/* prices */}
        {(kind === "stopMarket" || kind === "stopLimit") && (
          <label className="block">
            <span className={`${lbl} font-bold text-emerald-200/55`}>Trigger price{compact ? "" : ` (mark ${px(mark)})`}</span>
            {priceField(stopPx, setStopPx, "Trigger price")}
          </label>
        )}
        {(kind === "limit" || kind === "stopLimit") ? (
          <label className="block">
            <span className={`${lbl} font-bold text-emerald-200/55`}>{kind === "stopLimit" ? "Limit price" : "Price"} (USD)</span>
            <div className="flex gap-1">
              {priceField(limitPx, setLimitPx, "Limit price")}
              {!compact && <button type="button" onClick={() => setLimitPx(String(isLong ? bestBid || mark : bestAsk || mark))} className="px-2 mt-0.5 rounded-lg bg-emerald-500/10 text-[11px] font-black text-emerald-200">{isLong ? "Bid" : "Ask"}</button>}
            </div>
          </label>
        ) : kind === "market" ? (
          <div className={`${inputCls} text-center !font-sans font-bold text-emerald-200/50`}>Market price</div>
        ) : null}

        {/* size */}
        <div>
          {compact ? (
            <div className="flex items-stretch bg-black/40 border border-emerald-900/70 focus-within:border-emerald-500 rounded-lg">
              {unit !== "coin" && <span className="self-center pl-2 text-[12.5px] font-black text-emerald-300">{symNow}</span>}
              <input value={sizeIn} onChange={(e) => setSizeIn(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={unit === "coin" ? "Quantity" : unit === "margin" ? "Margin" : "Value"} aria-label={holder} className="flex-1 min-w-0 bg-transparent px-2 py-1.5 text-[12.5px] font-mono text-white outline-none" />
              <select value={unit} onChange={(e) => { setUnit(e.target.value); setSizeIn(""); }} aria-label="Size unit" className="bg-transparent text-[10.5px] font-black text-emerald-200 outline-none pr-1">
                {unitList.map(([u, l]) => <option key={u} value={u}>{u === "coin" ? m?.sym || "COIN" : l}</option>)}
              </select>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-200/55">Size</span>
                <div className="flex gap-0.5">
                  {unitList.map(([u, l]) => (
                    <button key={u} type="button" onClick={() => { setUnit(u); setSizeIn(""); }} className={`px-1.5 py-0.5 rounded text-[10.5px] font-black ${unit === u ? "bg-emerald-500 text-black" : "text-emerald-200/60"}`}>{u === "coin" ? m?.sym || "COIN" : l}</button>
                  ))}
                </div>
              </div>
              <div className="relative mt-0.5">
                {unit !== "coin" && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-black text-emerald-300 pointer-events-none">{symNow}</span>}
                <input value={sizeIn} onChange={(e) => setSizeIn(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={holder} aria-label={holder} className={`${inputCls} ${unit !== "coin" ? (symNow.length > 1 ? "!pl-12" : "!pl-7") : ""}`} />
              </div>
            </>
          )}
          {/* what it comes to on Lighter, which counts in USDC */}
          <p className={`mt-1 px-0.5 ${compact ? "text-[10px]" : "text-[10.5px]"} font-mono text-emerald-200/60 min-h-[14px] truncate`}>
            {size > 0 && notional > 0
              ? unit === "coin"
                ? <>≈ <b className="text-emerald-100">{moneyCur(notional)}</b>{!isUsd() && <> = {usdc(notional)}</>} position · {usdc(marginNeed)} margin</>
                : <>= <b className="text-emerald-100">{usdc(marginNeed)}</b> margin{!compact && <> · {usdc(notional)} position</>}</>
              : null}
          </p>
          <div className="mt-1.5">
            <MarkSlider value={sizePct} min={0} max={100} onChange={(v) => (v > 0 ? setPctOf(v) : setSizeIn(""))} marks={[0, 25, 50, 75, 100]} color={isLong ? LONG : SHORT} format={(v) => `${v}%`} markLabel={(v) => `${v}%`} disabled={!(available > 0)} ariaLabel="Size as % of buying power" />
          </div>
        </div>

        {/* options */}
        <div className={`flex flex-wrap gap-x-3 gap-y-1 ${compact ? "text-[11px]" : "text-[11.5px]"} font-bold text-emerald-200/75`}>
          {compact && (kind === "market" || kind === "limit") && !reduceOnly && (
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={tpslOn} onChange={(e) => setTpslOn(e.target.checked)} className="accent-emerald-500" /> TP / SL</label>
          )}
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={reduceOnly} onChange={(e) => setReduceOnly(e.target.checked)} className="accent-emerald-500" /> Reduce only</label>
          {kind === "limit" && (
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={postOnly} onChange={(e) => setPostOnly(e.target.checked)} className="accent-emerald-500" /> Post only</label>
          )}
        </div>
        {!compact && (kind === "market" || kind === "limit") && !reduceOnly && (
          <button type="button" onClick={() => setTpslOn((v) => !v)} className={`w-full py-2 rounded-lg border text-[12.5px] font-black flex items-center justify-center gap-1.5 ${tpslOn ? "border-emerald-500/60 text-emerald-200 bg-emerald-500/10" : "border-emerald-900/80 text-emerald-100/80 hover:border-emerald-600 hover:text-white"}`}>
            {tpslOn ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />} {tpslOn ? "Remove TP / SL" : "Add TP / SL"}
          </button>
        )}
        {tpslOn && (kind === "market" || kind === "limit") && !reduceOnly && (
          <TpslInputs compact={compact} isLong={isLong} entry={refPx} size={size} margin={marginNeed} tp={tpPx} setTp={setTpPx} sl={slPx} setSl={setSlPx} />
        )}

        {/* cost / max / liquidation / fee */}
        <div className={`${lbl} font-mono space-y-0.5`}>
          <p className="flex justify-between"><span className="text-emerald-200/50 font-sans font-bold">{compact ? "Cost" : "Margin"}</span><span className="text-white">{marginNeed > 0 ? (isUsd() ? usd(marginNeed) : <>{moneyCur(marginNeed)} <span className="text-emerald-200/50">· {usdc(marginNeed)}</span></>) : "—"}</span></p>
          {compact ? (
            <p className="flex justify-between"><span className="text-emerald-200/50 font-sans font-bold">Max</span><span className="text-white">{usd(maxHere)}</span></p>
          ) : (
            <p className="flex justify-between"><span className="text-emerald-200/50">Max Long <b style={{ color: LONG }}>{usd(maxLong)}</b></span><span className="text-emerald-200/50">Max Short <b style={{ color: SHORT }}>{usd(maxShort)}</b></span></p>
          )}
          {size > 0 && <p className="flex justify-between"><span className="text-emerald-200/50 font-sans font-bold">Size</span><span className="text-white">{size} {m?.sym}</span></p>}
          {(liq > 0 || !compact) && <p className="flex justify-between"><span className="text-emerald-200/50 font-sans font-bold">Est. liq. price</span><span className="text-yellow-300/90">{liq > 0 ? px(liq) : "—"}</span></p>}
          <p className="flex justify-between"><span className="text-emerald-200/50 font-sans font-bold">Fee</span><span className="text-emerald-300 font-black">{compact ? "0%" : "$0.00 (0% · free on Lighter)"}</span></p>
        </div>
        {!compact && kind === "market" && <p className="text-[10.5px] text-emerald-200/45">Market orders on free accounts wait about 0.3 s before they trade (Lighter's rule); limit orders are instant.</p>}

        <button type="button" disabled={!wallet || !keyOk || Boolean(problem) || Boolean(busy)} onClick={openReview} className={`w-full ${compact ? "py-2" : "py-2.5"} rounded-xl font-black text-white disabled:opacity-45 transition-[filter] hover:brightness-110 active:brightness-95`} style={{ background: isLong ? "linear-gradient(180deg, #22d993, #16c784)" : "linear-gradient(180deg, #ff5a66, #ea3943)", boxShadow: "inset 0 1px 0 rgba(255,255,255,.22)" }}>
          <span className={`block ${compact ? "text-[13px]" : "text-[15px]"}`}>{isLong ? "Buy / Long" : "Sell / Short"}{compact ? "" : ` ${m?.sym || ""}`}</span>
          {!compact && marginNeed > 0 && <span className="block text-[10.5px] font-bold opacity-85">{usd(marginNeed)} margin · {lev}× · {isolated ? "Isolated" : "Cross"}</span>}
        </button>
        {wallet && keyOk && problem && sizeIn && <p className="text-[11px] text-yellow-300/90">{problem}</p>}
        {msg && (
          <p className={`text-[12px] font-bold flex items-start gap-1.5 ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>
            {msg.ok ? <Check className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />} {msg.text}
          </p>
        )}
      </div>
    );
  };

  const accountCard = wallet && (
    <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-emerald-200/55 truncate">{wallet.name} · {wallet.user.slice(0, 6)}…{wallet.user.slice(-4)}{ai != null ? ` · Lighter #${ai}` : ""}</span>
        <button type="button" onClick={disconnect} className="text-emerald-200/50 hover:text-white" aria-label="Disconnect"><LogOut className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Current value" value={rate > 0 ? inr(value, rate) : usd(value)} sub={rate > 0 ? usd(value) : ""} />
        <Stat label="Available" value={usd(available)} sub={rate > 0 ? inr(available, rate) : ""} />
        <Stat label="Locked margin" value={usd(acct?.imr || 0)} />
        <Stat label="Unrealised P&L" value={signedUsd(upnl)} sub={rate > 0 && upnl ? inr(upnl, rate) : ""} cls={upnl >= 0 ? "text-emerald-400" : "text-red-400"} />
        <Stat label="Margin ratio" value={marginRatio == null ? "—" : `${marginRatio.toFixed(2)}%`} sub="liquidation at 100%" cls={marginRatio == null ? "text-white" : marginRatio < 50 ? "text-emerald-400" : marginRatio < 80 ? "text-yellow-300" : "text-red-400"} />
        <Stat label="Positions value" value={usd(positions.reduce((t, p) => t + Math.abs(p.size) * (marketsById[p.marketId]?.mark || p.entry), 0))} />
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" onClick={() => { setAmt(""); setMoneyBox("deposit"); }} className="py-1.5 rounded-lg bg-emerald-500/15 text-[12px] font-black text-emerald-200 flex items-center justify-center gap-1"><ArrowDownToLine className="w-3.5 h-3.5" /> Add funds</button>
        <button type="button" disabled={!keyOk || !hasFunds} onClick={() => { setAmt(""); setMoneyBox("withdraw"); }} className="py-1.5 rounded-lg bg-emerald-500/15 text-[12px] font-black text-emerald-200 flex items-center justify-center gap-1 disabled:opacity-40"><ArrowUpFromLine className="w-3.5 h-3.5" /> Withdraw</button>
      </div>
      <FuturesMoney wallet={wallet} collateral={acct?.collateral} />
      {keyOk && (
        <button type="button" onClick={disable} disabled={busy === "disable"} className="w-full text-[10.5px] font-bold text-emerald-200/45 hover:text-rose-300 disabled:opacity-50">
          {busy === "disable" ? "Switching off…" : "Switch off trading key (lost phone, shared computer)"}
        </button>
      )}
    </div>
  );

  // cumulative depth from the best price outward (bars and the Total column)
  const depth = (rows) => {
    let sz = 0, usdT = 0;
    return rows.map((l) => {
      sz += l.sz;
      usdT += l.sz * l.px;
      return { ...l, cum: sz, cumUsd: usdT };
    });
  };
  const askRows = bookView === "bids" ? [] : depth(levels.asks);
  const bidRows = bookView === "asks" ? [] : depth(levels.bids);
  const maxCum = Math.max(1e-12, askRows.at(-1)?.cum || 0, bidRows.at(-1)?.cum || 0);
  const bidSide = levels.bids.reduce((t, l) => t + l.sz, 0), askSide = levels.asks.reduce((t, l) => t + l.sz, 0);
  const bidShare = bidSide + askSide > 0 ? Math.round((bidSide / (bidSide + askSide)) * 100) : 50;
  const lastUp = trades[0] ? trades[0].buy : null;
  const totalCell = (v) => (bookInr && rate > 0 ? inrShort(v * rate) : usd(v, 0));
  const stepOpts = useMemo(() => {
    if (!(mid > 0)) return [0];
    const e = Math.pow(10, Math.floor(Math.log10(mid)) - 4);
    return [0, e, e * 10, e * 100];
  }, [mid]);

  // positions / orders / history (wide screens: under the chart and book, beside the order column)
  const positionsPanel = (
      <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex gap-1 overflow-x-auto no-scrollbar">
            {[["positions", `Positions (${positions.length})`], ["orders", `Open orders (${orders.length})`], ["history", "Order history"], ["trades", "Trade history"], ["funding", "Funding"], ["transfers", "Deposits & withdrawals"]].map(([id, l]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`px-2.5 py-1 rounded-lg text-[11.5px] font-black whitespace-nowrap ${tab === id ? "bg-white/10 text-white" : "text-emerald-200/55 hover:text-white"}`}>{l}</button>
            ))}
          </div>
          <div className="flex items-center gap-2 shrink-0">
          {tab === "positions" && keyOk && positions.length > 0 && (
            <button type="button" disabled={Boolean(busy)} onClick={closeAll} className="px-2 py-0.5 rounded bg-red-500/15 text-[11px] font-black text-red-300 disabled:opacity-40 whitespace-nowrap">
              {busy === "closeAll" ? <Loader2 className="w-3 h-3 animate-spin inline" /> : "Close all"}
            </button>
          )}
          <label className="flex items-center gap-1 text-[11px] font-bold text-emerald-200/60 whitespace-nowrap">
            <input type="checkbox" checked={hideOther} onChange={(e) => setHideOther(e.target.checked)} className="accent-emerald-500" /> <span className="hidden sm:inline">Hide other markets</span><span className="sm:hidden">This market</span>
          </label>
          </div>
        </div>
        {!wallet ? (
          <p className="p-4 text-center text-[12.5px] text-emerald-200/50">Connect a wallet to see your positions and orders.</p>
        ) : tab === "positions" ? (
          (() => {
            const rows = tabsRows(positions).map((p) => {
              const pm = marketsById[p.marketId];
              const mk = pm?.mark || 0;
              const margin = p.isolated ? p.margin : p.lev > 0 ? (Math.abs(p.size) * p.entry) / p.lev : 0;
              return { p, pm, mk, margin, value: Math.abs(p.size) * mk || p.value, roe: margin > 0 ? (p.upnl / margin) * 100 : null, sym: pm?.sym || p.sym, tpsl: tpslByMarket[p.marketId] || {} };
            });
            const key = { market: (r) => r.sym, value: (r) => r.value, pnl: (r) => r.p.upnl, entry: (r) => r.p.entry, liq: (r) => r.p.liq || 0, margin: (r) => r.margin }[posSort.k];
            rows.sort((x, y) => {
              const a = key(x), b = key(y);
              return (typeof a === "string" ? a.localeCompare(b) : a - b) * posSort.d;
            });
            const head = (label, k) =>
              k ? (
                <button type="button" onClick={() => setPosSort((cur) => ({ k, d: cur.k === k ? -cur.d : -1 }))} className={`uppercase font-bold ${posSort.k === k ? "text-white" : ""}`}>
                  {label}
                  {posSort.k === k ? (posSort.d < 0 ? " ↓" : " ↑") : ""}
                </button>
              ) : (
                label
              );
            const tpslText = (r) => (r.tpsl.tp || r.tpsl.sl ? `${r.tpsl.tp ? px(r.tpsl.tp) : "—"} / ${r.tpsl.sl ? px(r.tpsl.sl) : "—"}` : "— / —");
            const editTp = (r) => setEditTpsl({ p: r.p, tp: r.tpsl.tp ? String(r.tpsl.tp) : "", sl: r.tpsl.sl ? String(r.tpsl.sl) : "" });
            const closeBtns = (r, big) =>
              keyOk && (
                <div className={`flex ${big ? "gap-1.5" : "gap-1 justify-end"}`}>
                  <button type="button" disabled={Boolean(busy)} onClick={() => setLimitClose({ p: r.p, price: String(r.mk || r.p.entry) })} className={`${big ? "flex-1 py-1.5 text-[12px]" : "px-2 py-0.5 text-[11px]"} rounded-lg bg-white/5 font-black text-emerald-100 disabled:opacity-40`}>Limit</button>
                  <button type="button" disabled={Boolean(busy)} onClick={() => doClose(r.p)} className={`${big ? "flex-1 py-1.5 text-[12px]" : "px-2 py-0.5 text-[11px]"} rounded-lg bg-red-500/15 font-black text-red-300 disabled:opacity-40`}>
                    {busy === "close:" + r.p.marketId ? <Loader2 className="w-3 h-3 animate-spin inline" /> : big ? "Market close" : "Market"}
                  </button>
                </div>
              );
            if (!rows.length)
              return (
                <div className="p-6 text-center">
                  <p className="text-[13px] font-black text-white">No open positions</p>
                  <p className="text-[11.5px] text-emerald-200/50 mt-1">{keyOk ? "Pick Buy / Long or Sell / Short to open one. Trading on Lighter is free." : "Enable trading to open a position."}</p>
                </div>
              );
            return (
              <>
                {/* phones: one card per position */}
                <div className="md:hidden space-y-2">
                  {rows.map((r) => (
                    <div key={r.p.marketId} className="rounded-xl border border-emerald-900/60 bg-black/20 p-2.5 space-y-2">
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => openMarket(r.sym)} className="flex items-center gap-1.5 font-black text-white text-[13px]">
                          <LtLogo sym={r.sym} group={r.pm?.group} size={18} /> {r.sym}-USD
                        </button>
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded text-white" style={{ background: r.p.isLong ? LONG : SHORT }}>{r.p.isLong ? "Long" : "Short"}</span>
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-white/5 text-emerald-100">{r.p.lev}× {r.p.isolated ? "Isolated" : "Cross"}</span>
                      </div>
                      <div className="flex items-end justify-between">
                        <div>
                          <p className="text-[9.5px] font-bold text-emerald-200/45">Unrealised P&L (USD)</p>
                          <p className={`text-[17px] font-black font-mono ${r.p.upnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>{signedUsd(r.p.upnl)}</p>
                          {rate > 0 && <p className="text-[10px] font-mono text-emerald-200/45">{inr(r.p.upnl, rate)}</p>}
                        </div>
                        <div className="text-right">
                          <p className="text-[9.5px] font-bold text-emerald-200/45">ROE</p>
                          <p className={`text-[17px] font-black font-mono ${(r.roe ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{r.roe != null ? pct(r.roe) : "—"}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-x-2 gap-y-1.5 text-[11px] font-mono">
                        {[[`Size (${r.sym})`, `${Math.abs(r.p.size)}`], ["Margin (USD)", usd(r.margin)], ["Value (USD)", usd(r.value)], ["Entry price", px(r.p.entry)], ["Mark price", px(r.mk)], ["Liq. price", px(r.p.liq)]].map(([k, v]) => (
                          <div key={k}><p className="text-[9.5px] font-sans font-bold text-emerald-200/45">{k}</p><p className={k === "Liq. price" ? "text-yellow-300/90" : "text-white"}>{v}</p></div>
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-emerald-200/50">TP / SL <span className="font-mono text-white">{tpslText(r)}</span></span>
                        {r.p.isolated && keyOk && <button type="button" onClick={() => setMarginBox({ p: r.p, add: true, amt: "" })} className="font-black text-emerald-300">Margin ±</button>}
                      </div>
                      {keyOk && (
                        <div className="flex gap-1.5">
                          <button type="button" onClick={() => editTp(r)} className="flex-1 py-1.5 rounded-lg bg-white/5 text-[12px] font-black text-emerald-100">TP / SL</button>
                          <div className="flex-[2]">{closeBtns(r, true)}</div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {/* wider screens: sortable table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-[12px] font-mono min-w-[900px]">
                    <thead>
                      <tr className="text-[10px] uppercase text-emerald-200/40 text-left">
                        {[["Instrument", "market"], ["Size"], ["Entry price", "entry"], ["Mark price"], ["Liq. price", "liq"], ["Margin", "margin"], ["Unrealised P&L (ROE)", "pnl"], ["TP / SL"], ["Close position"]].map(([h, k]) => (
                          <th key={h} className={`px-1.5 py-1 font-bold ${h === "Close position" ? "text-right" : ""}`}>{head(h, k)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.p.marketId} className="border-t border-emerald-900/40 align-middle">
                          <td className="px-1.5 py-2">
                            <button type="button" onClick={() => openMarket(r.sym)} className="flex items-center gap-1.5 font-sans font-black text-white text-left">
                              <span className="w-1 h-8 rounded" style={{ background: r.p.isLong ? LONG : SHORT }} />
                              <span>
                                {r.sym}-USD
                                <span className="block text-[10px] font-bold" style={{ color: r.p.isLong ? LONG : SHORT }}>{r.p.isLong ? "Long" : "Short"} · <span className="text-emerald-200/55">{r.p.lev}× {r.p.isolated ? "Isolated" : "Cross"}</span></span>
                              </span>
                            </button>
                          </td>
                          <td className="px-1.5">
                            <span className={r.p.isLong ? "text-emerald-400" : "text-red-400"}>{Math.abs(r.p.size)} {r.sym}</span>
                            <span className="block text-[10.5px] text-emerald-200/50">{usd(r.value)}</span>
                          </td>
                          <td className="px-1.5">{px(r.p.entry)}</td>
                          <td className="px-1.5">{px(r.mk)}</td>
                          <td className="px-1.5 text-yellow-300/90">{px(r.p.liq)}</td>
                          <td className="px-1.5">
                            {usd(r.margin)}
                            {r.p.isolated && keyOk && <button type="button" onClick={() => setMarginBox({ p: r.p, add: true, amt: "" })} className="ml-1 text-emerald-300 font-sans font-black text-[10.5px]">±</button>}
                          </td>
                          <td className={`px-1.5 ${r.p.upnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                            {signedUsd(r.p.upnl)}
                            <span className="block text-[10.5px]">{r.roe != null ? pct(r.roe) : "—"}</span>
                          </td>
                          <td className="px-1.5">
                            <span className="text-[11px]">{tpslText(r)}</span>
                            {keyOk && <button type="button" onClick={() => editTp(r)} className="ml-1 text-emerald-300 font-sans font-black text-[10.5px]">Edit</button>}
                          </td>
                          <td className="px-1.5 whitespace-nowrap text-right font-sans">{closeBtns(r, false)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()
        ) : tab === "orders" ? (
          <div className="overflow-x-auto">
            {orders.length > 0 && keyOk && (
              <div className="flex justify-end mb-1"><button type="button" onClick={doCancelAll} disabled={Boolean(busy)} className="px-2 py-0.5 rounded bg-red-500/15 text-[11px] font-black text-red-300">Cancel all</button></div>
            )}
            <table className="w-full text-[12px] font-mono min-w-[680px]">
              <thead>
                <tr className="text-[10px] uppercase text-emerald-200/40 text-left">{["Market", "Type", "Side", "Price", "Trigger", "Size", "Filled", ""].map((h) => <th key={h} className="px-1.5 py-1 font-bold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {tabsRows(orders).map((o) => (
                  <tr key={o.order_id || o.order_index} className="border-t border-emerald-900/40">
                    <td className="px-1.5 py-1.5 font-sans font-black text-white">{o.market_symbol || marketsById[o.market_index]?.sym}</td>
                    <td className="px-1.5 font-sans">{o.type}{o.reduce_only ? " · reduce" : ""}</td>
                    <td className={`px-1.5 font-sans font-black ${o.is_ask ? "text-red-400" : "text-emerald-400"}`}>{o.is_ask ? "Sell" : "Buy"}</td>
                    <td className="px-1.5">{px(Number(o.price))}</td>
                    <td className="px-1.5">{Number(o.trigger_price) > 0 ? px(Number(o.trigger_price)) : "—"}</td>
                    <td className="px-1.5">{o.remaining_base_amount}</td>
                    <td className="px-1.5">{o.filled_base_amount}</td>
                    <td className="px-1.5 text-right"><button type="button" disabled={Boolean(busy)} onClick={() => doCancel(o)} className="px-2 py-0.5 rounded bg-white/5 text-[11px] font-black text-emerald-100 font-sans">Cancel</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!orders.length && <p className="p-4 text-center text-[12.5px] text-emerald-200/50">{keyOk ? "No open orders." : "Enable trading to see your open orders."}</p>}
          </div>
        ) : tab === "history" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] font-mono min-w-[680px]">
              <thead>
                <tr className="text-[10px] uppercase text-emerald-200/40 text-left">{["Time", "Market", "Type", "Side", "Price", "Filled", "Result"].map((h) => <th key={h} className="px-1.5 py-1 font-bold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {tabsRows(orderHist || []).map((o) => (
                  <tr key={o.order_id || o.order_index} className="border-t border-emerald-900/40">
                    <td className="px-1.5 py-1.5 text-emerald-200/60">{o.timestamp ? new Date(Number(o.timestamp) * 1000).toLocaleString([], { hour12: false }) : "—"}</td>
                    <td className="px-1.5 font-sans font-black text-white">{o.market_symbol || marketsById[o.market_index]?.sym}</td>
                    <td className="px-1.5 font-sans">{o.type}</td>
                    <td className={`px-1.5 font-sans font-black ${o.is_ask ? "text-red-400" : "text-emerald-400"}`}>{o.is_ask ? "Sell" : "Buy"}</td>
                    <td className="px-1.5">{Number(o.filled_base_amount) > 0 && Number(o.filled_quote_amount) > 0 ? px(Number(o.filled_quote_amount) / Number(o.filled_base_amount)) : px(Number(o.price))}</td>
                    <td className="px-1.5">{o.filled_base_amount} / {o.initial_base_amount}</td>
                    <td className="px-1.5 font-sans text-[11px] text-emerald-200/70">{o.status === "filled" ? "Filled" : statusText(o.status) || o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!(orderHist || []).length && <p className="p-4 text-center text-[12.5px] text-emerald-200/50">{!keyOk ? "Enable trading to see your order history." : orderHist ? "No orders yet." : "Loading…"}</p>}
          </div>
        ) : tab === "transfers" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] font-mono min-w-[480px]">
              <thead><tr className="text-[10px] uppercase text-emerald-200/40 text-left">{["Time", "Type", "Amount", "Status"].map((h) => <th key={h} className="px-1.5 py-1 font-bold">{h}</th>)}</tr></thead>
              <tbody>
                {(transfers || []).map((t) => (
                  <tr key={t.id} className="border-t border-emerald-900/40">
                    <td className="px-1.5 py-1.5 text-emerald-200/60">{t.time ? new Date(t.time).toLocaleString([], { hour12: false }) : "—"}</td>
                    <td className="px-1.5 font-sans font-black text-white">{t.kind === "deposit" ? "Deposit" : t.type === "fast" ? "Withdrawal (fast)" : "Withdrawal"}</td>
                    <td className={`px-1.5 ${t.kind === "deposit" ? "text-emerald-400" : "text-red-400"}`}>{t.kind === "deposit" ? "+" : "−"}{Number.isFinite(t.amount) ? t.amount.toFixed(2) : "—"} USDC</td>
                    <td className="px-1.5 font-sans text-[11px] text-emerald-200/70">{{ completed: "Done", pending: "On the way", claimable: "Ready, being paid out", failed: "Failed", refunded: "Refunded" }[t.status] || t.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!(transfers || []).length && <p className="p-4 text-center text-[12.5px] text-emerald-200/50">{!keyOk ? "Enable trading to see deposits and withdrawals." : transfers ? "No deposits or withdrawals yet." : "Loading…"}</p>}
          </div>
        ) : tab === "trades" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] font-mono min-w-[560px]">
              <thead><tr className="text-[10px] uppercase text-emerald-200/40 text-left">{["Time", "Market", "Side", "Price", "Size", "Value"].map((h) => <th key={h} className="px-1.5 py-1 font-bold">{h}</th>)}</tr></thead>
              <tbody>
                {tabsRows(myTrades).map((t) => {
                  const mine = t.mine;
                  const iAmAsk = Number(mine.ask_account_id) === ai;
                  return (
                    <tr key={t.id} className="border-t border-emerald-900/40">
                      <td className="px-1.5 py-1.5 text-emerald-200/60">{new Date(t.time).toLocaleString([], { hour12: false })}</td>
                      <td className="px-1.5 font-sans font-black text-white">{t.sym}</td>
                      <td className={`px-1.5 font-sans font-black ${iAmAsk ? "text-red-400" : "text-emerald-400"}`}>{iAmAsk ? "Sell" : "Buy"}</td>
                      <td className="px-1.5">{px(t.px)}</td>
                      <td className="px-1.5">{t.sz}</td>
                      <td className="px-1.5">{usd(t.usd)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!myTrades.length && <p className="p-4 text-center text-[12.5px] text-emerald-200/50">No trades yet.</p>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] font-mono min-w-[520px]">
              <thead><tr className="text-[10px] uppercase text-emerald-200/40 text-left">{["Time", "Market", "Side", "Rate", "Paid / received"].map((h) => <th key={h} className="px-1.5 py-1 font-bold">{h}</th>)}</tr></thead>
              <tbody>
                {(fundHist || []).map((f, i) => {
                  const change = Number(f.change);
                  return (
                    <tr key={i} className="border-t border-emerald-900/40">
                      <td className="px-1.5 py-1.5 text-emerald-200/60">{f.timestamp ? new Date(Number(f.timestamp) * 1000).toLocaleString([], { hour12: false }) : "—"}</td>
                      <td className="px-1.5 font-sans font-black text-white">{marketsById[f.market_id]?.sym || f.market_id}</td>
                      <td className="px-1.5 font-sans">{f.position_side || f.side || ""}</td>
                      <td className="px-1.5">{f.rate != null ? `${(Number(f.rate) * 100).toFixed(4)}%` : "—"}</td>
                      <td className={`px-1.5 ${change >= 0 ? "text-emerald-400" : "text-red-400"}`}>{Number.isFinite(change) ? signedUsd(change) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!(fundHist || []).length && <p className="p-4 text-center text-[12.5px] text-emerald-200/50">{fundHist ? "No funding payments yet." : "Loading…"}</p>}
          </div>
        )}
      </div>
  );

  if (view === "board")
    return (
      <FuturesBoard
        markets={offered}
        favs={favs}
        toggleFav={toggleFav}
        rate={rate}
        onOpen={openFromBoard}
        err={mErr}
        positions={positions}
        marketsById={marketsById}
        value={value}
        upnl={upnl}
        connected={Boolean(wallet && acct)}
      />
    );

  return (
    <div className="space-y-2 pb-2">
      {/* open markets as tabs */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        <button type="button" onClick={() => setView("board")} className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 text-black text-[12px] font-black"><LayoutGrid className="w-3.5 h-3.5" /> All markets</button>
        <button type="button" onClick={() => setPick(true)} aria-label="Search markets" title="Search markets" className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-emerald-200/70 hover:text-white hover:bg-white/10"><Search className="w-4 h-4" /></button>
        {openTabs.map((s) => {
          const t = markets.find((x) => x.sym === s);
          return (
            <span key={s} className={`shrink-0 flex items-center rounded-lg text-[12px] font-black ${s === sym ? "bg-white/10 text-white" : "bg-black/30 text-emerald-200/70 hover:text-white"}`}>
              <button type="button" onClick={() => setSym(s)} className="flex items-center gap-1 pl-2 pr-1 py-1">
                {s}
                {t && <span className={`font-mono text-[10.5px] ${(t.change ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(t.change, 1)}</span>}
              </button>
              <button type="button" onClick={() => closeTab(s)} aria-label={`Close ${s}`} className="pl-0.5 pr-1.5 py-1.5 text-emerald-200/40 hover:text-white"><X className="w-3 h-3" /></button>
            </span>
          );
        })}
        <button type="button" onClick={() => setPick(true)} aria-label="Open another market" title="Open another market" className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-emerald-200/70 hover:text-white hover:bg-white/10"><Plus className="w-4 h-4" /></button>
      </div>
      {mErr && <p className="text-[12px] text-yellow-300">{mErr}</p>}
      {m && !m.offered && (
        <div className="flex items-start gap-2 bg-yellow-500/10 border border-yellow-500/40 rounded-xl px-3 py-2 text-[12px] text-yellow-100">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-yellow-300" />
          <span>
            <b>{m.sym}</b> isn&apos;t offered on CreateCrypto (we list crypto, gold &amp; commodities and US stocks only). You can still close or reduce the position you hold
            here: Positions → Close, or an order with Reduce only.
          </span>
        </div>
      )}

      {/* market header */}
      <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" onClick={() => setPick(true)} className="flex items-center gap-2">
          {m && <LtLogo sym={m.sym} group={m.group} size={28} />}
          <span className="text-left">
            <span className="block text-base font-black text-white">{m ? `${m.sym}-USD` : sym} <span className="text-[10.5px] text-emerald-300 bg-emerald-500/10 rounded px-1">{m?.maxLev || "—"}×</span></span>
            <span className="block text-[10.5px] text-emerald-200/50">{m?.name || "Perpetual"} · Lighter · <b className="text-emerald-300">0% fees</b></span>
          </span>
        </button>
        {m && (
          <button type="button" onClick={() => toggleFav(m.sym)} aria-label="Favourite">
            <Star className={`w-4 h-4 ${favs.includes(m.sym) ? "fill-yellow-400 text-yellow-400" : "text-emerald-200/30"}`} />
          </button>
        )}
        {!wide && (
          <div className="ml-auto flex items-center gap-1 order-first md:order-none w-full md:w-auto justify-end -mb-1 md:mb-0">
            <button type="button" onClick={() => setChartOpen(!showChart)} aria-label={showChart ? "Hide chart" : "Show chart"} className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-black border border-emerald-900/70 ${showChart ? "bg-white/10 text-white" : "bg-black/30 text-emerald-200/70"}`}>
              Chart <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showChart ? "rotate-180" : ""}`} />
            </button>
            <button type="button" onClick={() => setCalc(true)} title="Futures calculator" aria-label="Futures calculator" className="p-1.5 rounded-lg bg-black/30 border border-emerald-900/70 text-emerald-200"><Calculator className="w-4 h-4" /></button>
          </div>
        )}
        <div>
          <p className={`text-xl font-black font-mono ${(m?.change ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{px(mark)}</p>
          {rate > 0 && mark > 0 && <p className="text-[10.5px] font-mono text-emerald-200/45">{inr(mark, rate, 2)}</p>}
        </div>
        <div className="w-full md:w-auto grid grid-cols-3 gap-x-3 gap-y-2 md:flex md:items-center md:gap-x-5 md:overflow-x-auto no-scrollbar md:[&>*]:shrink-0">
          <Stat label="24h change" value={pct(m?.change)} cls={(m?.change ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"} />
          <Stat label="Mark price" value={px(mark)} />
          <Stat label="Index" value={px(m?.index)} />
          <Stat label="24h high" value={px(m?.high)} />
          <Stat label="24h low" value={px(m?.low)} />
          <Stat label="24h volume" value={usd(m?.vol, 0)} />
          <Stat label="Open interest" value={usd(m?.oi, 0)} />
          {rate > 0 && <Stat label="Rate" value={`$1 ⇌ ${moneyCur(1, { digits: 2 })}`} />}
          <Stat label="Funding / 1h" value={m?.funding != null ? `${m.funding >= 0 ? "+" : ""}${m.funding.toFixed(4)}%` : "—"} sub={<>next in <FundingCountdown /></>} cls={(m?.funding ?? 0) >= 0 ? "text-emerald-300" : "text-red-300"} />
        </div>
      </div>

      {wide ? (
        <div className="grid grid-cols-[minmax(0,1fr)_300px_340px] gap-2">
        <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2 min-w-0">
          {/* candle sizes, then the one-tap market order (Sell price · margin · Buy price) on the same line, like an exchange chart */}
          <div className="flex items-center gap-2 mb-1.5">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0">
              {LT_INTERVALS.filter((r) => r !== "1d").map((r) => (
                <button key={r} type="button" onClick={() => { setRes(r); setRange(null); }} title={`${r} candles`} className={`px-2 py-0.5 rounded-md text-[11.5px] font-black border ${res === r && !range ? "bg-emerald-500 text-black border-emerald-500" : res === r ? "border-emerald-500/70 text-emerald-200" : "border-transparent text-emerald-200/60 hover:text-white"}`}>{r}</button>
              ))}
              <span className="shrink-0 w-px h-4 bg-emerald-900/80 mx-1" />
              {Object.keys(RANGES).map((k) => (
                <button key={k} type="button" title={`Last ${RANGE_LABEL[k]} in ${RANGES[k][0]} candles`} onClick={() => { setRange(k); setRes(RANGES[k][0]); }} className={`px-2 py-0.5 rounded-md text-[11.5px] font-black whitespace-nowrap border ${range === k ? "bg-white text-black border-white" : "border-transparent text-emerald-200/60 hover:text-white"}`}>{RANGE_LABEL[k]}</button>
              ))}
            </div>
            <div className="hidden md:flex items-stretch gap-1 shrink-0">
              <button type="button" onClick={() => quick(false)} disabled={!keyOk || !(num(quickAmt) > 0) || Boolean(busy)} title="Sell / Short at market" className="w-[84px] rounded-md py-0.5 text-white font-black text-[10.5px] leading-tight disabled:opacity-60" style={{ background: SHORT }}>
                <span className="block font-mono text-[11.5px]">{px(bestBid)}</span>Sell
              </button>
              <input value={quickAmt} onChange={(e) => setQuickAmt(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={keyOk ? `Margin ${curSym().trim()}` : "Enable first"} title={`Margin in ${curSym().trim()} · ${lev}× ${isolated ? "isolated" : "cross"}`} aria-label="Quick trade margin" className="w-[78px] bg-black/40 border border-emerald-900/70 focus:border-emerald-500 rounded-md text-[12px] font-mono font-black text-white text-center outline-none placeholder:text-[10px] placeholder:font-sans placeholder:font-bold" />
              <button type="button" onClick={() => quick(true)} disabled={!keyOk || !(num(quickAmt) > 0) || Boolean(busy)} title="Buy / Long at market" className="w-[84px] rounded-md py-0.5 text-white font-black text-[10.5px] leading-tight disabled:opacity-60" style={{ background: LONG }}>
                <span className="block font-mono text-[11.5px]">{px(bestAsk)}</span>Buy
              </button>
            </div>
          </div>
          {m ? (
            <AnalyzerChart usdOnly strayScale key={`lt:${m.id}:${res}:${range || ""}`} candles={candles} loading={loading} intervalSec={RES_SEC[res]} visibleBars={range ? RANGES[range][1] : 0} onNeedOlder={loadOlder} height={phone ? 320 : 540} storageKey={`lab:lt:${m.sym}`} title={`${m.sym}-USD${m.name ? ` (${m.name})` : ""} · Lighter`} emptyText="Loading Lighter candles…" />
          ) : (
            <p className="text-sm text-emerald-200/50 p-6">Loading Lighter markets…</p>
          )}
          {/* local clock under the chart (the periods sit in the top row) */}
          <div className="flex justify-end mt-1 px-1 text-[10.5px] text-emerald-200/45"><span className="flex items-center gap-2"><span className="hidden lg:inline">Lighter data</span><ChartClock /></span></div>
        </div>

        <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-y-1 mb-1.5">
            <div className="flex gap-1 w-full border-b border-emerald-900/50 pb-1">
              {[["book", "Order book"], ["trades", "Market trades"]].map(([id, l]) => (
                <button key={id} type="button" onClick={() => setBookTab(id)} className={`px-2 py-0.5 rounded-md text-[11.5px] font-black whitespace-nowrap ${bookTab === id ? "bg-white/10 text-white" : "text-emerald-200/55"}`}>{l}</button>
              ))}
            </div>
            {bookTab === "book" && (
              <div className="flex items-center gap-1">
              {[["both", "Bids and asks"], ["bids", "Bids only"], ["asks", "Asks only"]].map(([v, t]) => (
                <button key={v} type="button" title={t} aria-label={t} onClick={() => setBookView(v)} className={`w-6 h-6 rounded-md flex flex-col justify-center gap-[2px] px-1 ${bookView === v ? "bg-white/10" : "opacity-60 hover:opacity-100"}`}>
                  {v !== "bids" && <span className="h-[3px] rounded-sm" style={{ background: SHORT }} />}
                  {v !== "bids" && v !== "both" && <span className="h-[3px] rounded-sm" style={{ background: SHORT }} />}
                  {v !== "asks" && <span className="h-[3px] rounded-sm" style={{ background: LONG }} />}
                  {v !== "asks" && v !== "both" && <span className="h-[3px] rounded-sm" style={{ background: LONG }} />}
                </button>
              ))}
              <select value={bookStep} onChange={(e) => setBookStep(Number(e.target.value))} className="bg-black/40 text-[11px] text-emerald-100 rounded px-1 py-0.5 outline-none" aria-label="Price grouping">
                {stepOpts.map((s) => <option key={s} value={s}>{s ? `Group $${Number(s).toLocaleString("en-US", { maximumFractionDigits: 6 })}` : "No grouping"}</option>)}
              </select>
              </div>
            )}
          </div>
          {bookTab === "book" ? (
            <div className="text-[11.5px] font-mono">
              <div className="grid grid-cols-3 text-[10px] text-emerald-200/40 px-1 pb-0.5">
                <span>Price</span>
                <span className="text-right">Size ({m?.sym || ""})</span>
                <button type="button" onClick={() => rate > 0 && setBookInr((v) => !v)} title={rate > 0 ? `Show totals in $ or ${curSym().trim()}` : ""} className="text-right underline decoration-dotted underline-offset-2">Total ({bookInr && rate > 0 ? curSym().trim() : "$"})</button>
              </div>
              {[...askRows].reverse().map((l) => (
                <button key={"a" + l.px} type="button" onClick={() => { setKind("limit"); setLimitPx(String(l.px)); }} className="relative w-full grid grid-cols-3 px-1 py-[1px] hover:bg-white/5">
                  <span className="absolute inset-y-0 right-0 bg-red-500/10" style={{ width: `${(l.cum / maxCum) * 100}%` }} />
                  <span className="relative text-left text-red-400">{px(l.px)}</span>
                  <span className="relative text-right text-emerald-100/80">{szTxt(l.sz, m)}</span>
                  <span className="relative text-right text-emerald-200/50">{totalCell(l.cumUsd)}</span>
                </button>
              ))}
              <div className="px-1 py-1 my-0.5 border-y border-emerald-900/50 flex items-center justify-between text-[12px]">
                <span className={`font-black flex items-center gap-0.5 ${lastUp == null ? "text-white" : lastUp ? "text-emerald-400" : "text-red-400"}`}>
                  {lastUp != null && (lastUp ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />)}
                  {px(trades[0]?.px || mid)}
                </span>
                <span className="text-emerald-200/45 text-[10.5px]">spread {bestAsk > 0 && bestBid > 0 ? `${px(bestAsk - bestBid)} (${(((bestAsk - bestBid) / mid) * 100).toFixed(3)}%)` : "—"}</span>
              </div>
              {bidRows.map((l) => (
                <button key={"b" + l.px} type="button" onClick={() => { setKind("limit"); setLimitPx(String(l.px)); }} className="relative w-full grid grid-cols-3 px-1 py-[1px] hover:bg-white/5">
                  <span className="absolute inset-y-0 right-0 bg-emerald-500/10" style={{ width: `${(l.cum / maxCum) * 100}%` }} />
                  <span className="relative text-left text-emerald-400">{px(l.px)}</span>
                  <span className="relative text-right text-emerald-100/80">{szTxt(l.sz, m)}</span>
                  <span className="relative text-right text-emerald-200/50">{totalCell(l.cumUsd)}</span>
                </button>
              ))}
              {!book && <p className="p-3 text-center text-emerald-200/45 font-sans">Connecting to Lighter's order book…</p>}
              {book && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[10.5px] font-black">
                  <span style={{ color: LONG }}>B {bidShare}%</span>
                  <div className="flex-1 h-1.5 rounded-full overflow-hidden flex bg-black/40">
                    <span style={{ width: `${bidShare}%`, background: LONG }} />
                    <span style={{ width: `${100 - bidShare}%`, background: SHORT }} />
                  </div>
                  <span style={{ color: SHORT }}>{100 - bidShare}% S</span>
                </div>
              )}
            </div>
          ) : (
            <div className="text-[11.5px] font-mono max-h-[520px] overflow-y-auto">
              <div className="grid grid-cols-3 text-[10px] text-emerald-200/40 px-1 pb-0.5"><span>Price</span><span className="text-right">Size</span><span className="text-right">Time</span></div>
              {trades.map((t) => (
                <div key={t.id} className="grid grid-cols-3 px-1 py-[1px]">
                  <span className={t.buy ? "text-emerald-400" : "text-red-400"}>{px(t.px)}{t.liq ? " ⚡" : ""}</span>
                  <span className="text-right text-emerald-100/80">{szTxt(t.sz, m)}</span>
                  <span className="text-right text-emerald-200/45">{new Date(t.time).toLocaleTimeString([], { hour12: false })}</span>
                </div>
              ))}
              {!trades.length && <p className="p-3 text-center text-emerald-200/45 font-sans">Loading trades…</p>}
            </div>
          )}
        </div>

          <div className="row-span-2 space-y-2 min-w-0">
            <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-3 space-y-2.5">
              {accountNotice}
              {orderForm(false)}
            </div>
            {accountCard}
          </div>
          <div className="col-span-2 min-w-0">{positionsPanel}</div>
        </div>
      ) : (
        <>
          {showChart && (
          <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2 min-w-0">
            {/* candle sizes, then the one-tap market order (Sell price · margin · Buy price) on the same line, like an exchange chart */}
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0">
                {LT_INTERVALS.filter((r) => r !== "1d").map((r) => (
                  <button key={r} type="button" onClick={() => { setRes(r); setRange(null); }} title={`${r} candles`} className={`px-2 py-0.5 rounded-md text-[11.5px] font-black border ${res === r && !range ? "bg-emerald-500 text-black border-emerald-500" : res === r ? "border-emerald-500/70 text-emerald-200" : "border-transparent text-emerald-200/60 hover:text-white"}`}>{r}</button>
                ))}
                <span className="shrink-0 w-px h-4 bg-emerald-900/80 mx-1" />
                {Object.keys(RANGES).map((k) => (
                  <button key={k} type="button" title={`Last ${RANGE_LABEL[k]} in ${RANGES[k][0]} candles`} onClick={() => { setRange(k); setRes(RANGES[k][0]); }} className={`px-2 py-0.5 rounded-md text-[11.5px] font-black whitespace-nowrap border ${range === k ? "bg-white text-black border-white" : "border-transparent text-emerald-200/60 hover:text-white"}`}>{RANGE_LABEL[k]}</button>
                ))}
              </div>
              <div className="hidden md:flex items-stretch gap-1 shrink-0">
                <button type="button" onClick={() => quick(false)} disabled={!keyOk || !(num(quickAmt) > 0) || Boolean(busy)} title="Sell / Short at market" className="w-[84px] rounded-md py-0.5 text-white font-black text-[10.5px] leading-tight disabled:opacity-60" style={{ background: SHORT }}>
                  <span className="block font-mono text-[11.5px]">{px(bestBid)}</span>Sell
                </button>
                <input value={quickAmt} onChange={(e) => setQuickAmt(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={keyOk ? `Margin ${curSym().trim()}` : "Enable first"} title={`Margin in ${curSym().trim()} · ${lev}× ${isolated ? "isolated" : "cross"}`} aria-label="Quick trade margin" className="w-[78px] bg-black/40 border border-emerald-900/70 focus:border-emerald-500 rounded-md text-[12px] font-mono font-black text-white text-center outline-none placeholder:text-[10px] placeholder:font-sans placeholder:font-bold" />
                <button type="button" onClick={() => quick(true)} disabled={!keyOk || !(num(quickAmt) > 0) || Boolean(busy)} title="Buy / Long at market" className="w-[84px] rounded-md py-0.5 text-white font-black text-[10.5px] leading-tight disabled:opacity-60" style={{ background: LONG }}>
                  <span className="block font-mono text-[11.5px]">{px(bestAsk)}</span>Buy
                </button>
              </div>
            </div>
            {m ? (
              <AnalyzerChart usdOnly strayScale key={`lt:${m.id}:${res}:${range || ""}`} candles={candles} loading={loading} intervalSec={RES_SEC[res]} visibleBars={range ? RANGES[range][1] : 0} onNeedOlder={loadOlder} height={phone ? 320 : 540} storageKey={`lab:lt:${m.sym}`} title={`${m.sym}-USD${m.name ? ` (${m.name})` : ""} · Lighter`} emptyText="Loading Lighter candles…" />
            ) : (
              <p className="text-sm text-emerald-200/50 p-6">Loading Lighter markets…</p>
            )}
            {/* local clock under the chart (the periods sit in the top row) */}
            <div className="flex justify-end mt-1 px-1 text-[10.5px] text-emerald-200/45"><span className="flex items-center gap-2"><span className="hidden lg:inline">Lighter data</span><ChartClock /></span></div>
          </div>

          )}
          {/* phones/tablets: no wallet yet = one compact row (wallet buttons side by side) so the order form stays on screen */}
          {!wallet ? (
            <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] px-3 py-2 flex items-center gap-2 flex-wrap">
              <p className="flex-1 min-w-[150px] text-[12px] font-bold text-emerald-100/80 flex items-center gap-1.5"><Wallet className="w-4 h-4 text-emerald-300 shrink-0" /> Connect an Ethereum wallet to trade</p>
              {wallets.length ? (
                wallets.slice(0, 3).map((w) => (
                  <button key={w.name} type="button" onClick={() => connect(w)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500 text-black text-[12px] font-black">
                    {w.icon ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={w.icon} alt="" className="w-4 h-4 rounded" />
                    ) : (
                      <Wallet className="w-4 h-4" />
                    )}
                    {w.name}
                  </button>
                ))
              ) : (
                <p className="w-full text-[11px] text-emerald-200/55">No Ethereum wallet found: install MetaMask, Rabby, Trust or Phantom, or open this page in your wallet&apos;s browser.</p>
              )}
            </div>
          ) : (
            accountNotice && <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-3">{accountNotice}</div>
          )}
          {/* exchange-app layout: order form | order book */}
          <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:grid-cols-2 gap-2 items-start">
            <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2.5 min-w-0">{orderForm(true)}</div>
            <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2 min-w-0 text-[10.5px] font-mono">
              <div className="flex items-center justify-between font-sans">
                <div className="flex gap-0.5">
                  {[["book", "Book"], ["trades", "Trades"]].map(([id, l]) => (
                    <button key={id} type="button" onClick={() => setBookTab(id)} className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-black ${bookTab === id ? "bg-white/10 text-white" : "text-emerald-200/55"}`}>{l}</button>
                  ))}
                </div>
                <span className="text-right leading-tight">
                  <span className={`block text-[10px] font-black font-mono ${(m?.funding ?? 0) >= 0 ? "text-emerald-300" : "text-red-300"}`}>{m?.funding != null ? `${m.funding >= 0 ? "+" : ""}${m.funding.toFixed(4)}%` : "—"}</span>
                  <span className="block text-[9px] text-emerald-200/45 font-mono"><FundingCountdown /></span>
                </span>
              </div>
              {bookTab === "book" ? (
                <>
                  <div className="grid grid-cols-2 text-[9.5px] text-emerald-200/40 font-sans pt-1 pb-0.5">
                    <span>Price</span>
                    <span className="text-right">Size ({m?.sym || ""})</span>
                  </div>
                  {(() => {
                    const n = bookView === "both" ? 7 : 15;
                    const asksC = askRows.slice(0, n), bidsC = bidRows.slice(0, n);
                    const maxC = Math.max(1e-12, asksC.at(-1)?.cum || 0, bidsC.at(-1)?.cum || 0);
                    const line = (l, ask) => (
                      <button key={(ask ? "a" : "b") + l.px} type="button" onClick={() => { setKind("limit"); setLimitPx(String(l.px)); }} className="relative w-full grid grid-cols-2 py-[1.5px] hover:bg-white/5">
                        <span className={`absolute inset-y-0 right-0 ${ask ? "bg-red-500/10" : "bg-emerald-500/10"}`} style={{ width: `${(l.cum / maxC) * 100}%` }} />
                        <span className={`relative text-left ${ask ? "text-red-400" : "text-emerald-400"}`}>{px(l.px)}</span>
                        <span className="relative text-right text-emerald-100/80">{szTxt(l.sz, m)}</span>
                      </button>
                    );
                    return (
                      <>
                        {[...asksC].reverse().map((l) => line(l, true))}
                        <div className="py-1 my-0.5 border-y border-emerald-900/50 text-center">
                          <span className={`block text-[13px] font-black ${lastUp == null ? "text-white" : lastUp ? "text-emerald-400" : "text-red-400"}`}>{px(trades[0]?.px || mid)}</span>
                          <span className="block text-[9.5px] text-emerald-200/45">Mark {px(mark)}</span>
                        </div>
                        {bidsC.map((l) => line(l, false))}
                      </>
                    );
                  })()}
                  {!book && <p className="p-3 text-center text-emerald-200/45 font-sans">Connecting…</p>}
                  <div className="flex items-center justify-between gap-1 mt-1.5 font-sans">
                    <div className="flex gap-0.5">
                      {[["both", "Bids and asks"], ["bids", "Bids only"], ["asks", "Asks only"]].map(([v, t]) => (
                        <button key={v} type="button" title={t} aria-label={t} onClick={() => setBookView(v)} className={`w-5 h-5 rounded flex flex-col justify-center gap-[2px] px-0.5 ${bookView === v ? "bg-white/10" : "opacity-60"}`}>
                          {v !== "bids" && <span className="h-[2px] rounded-sm" style={{ background: SHORT }} />}
                          {v !== "bids" && v !== "both" && <span className="h-[2px] rounded-sm" style={{ background: SHORT }} />}
                          {v !== "asks" && <span className="h-[2px] rounded-sm" style={{ background: LONG }} />}
                          {v !== "asks" && v !== "both" && <span className="h-[2px] rounded-sm" style={{ background: LONG }} />}
                        </button>
                      ))}
                    </div>
                    <select value={bookStep} onChange={(e) => setBookStep(Number(e.target.value))} className="min-w-0 max-w-[60%] bg-black/40 text-[10px] text-emerald-100 rounded px-0.5 py-0.5 outline-none" aria-label="Price grouping">
                      {stepOpts.map((st) => <option key={st} value={st}>{st ? px(st) : "No group"}</option>)}
                    </select>
                  </div>
                </>
              ) : (
                <div className="pt-1">
                  <div className="grid grid-cols-2 text-[9.5px] text-emerald-200/40 font-sans pb-0.5"><span>Price</span><span className="text-right">Size</span></div>
                  {trades.slice(0, 17).map((t) => (
                    <div key={t.id} className="grid grid-cols-2 py-[1.5px]">
                      <span className={t.buy ? "text-emerald-400" : "text-red-400"}>{px(t.px)}{t.liq ? " ⚡" : ""}</span>
                      <span className="text-right text-emerald-100/80">{szTxt(t.sz, m)}</span>
                    </div>
                  ))}
                  {!trades.length && <p className="p-3 text-center text-emerald-200/45 font-sans">Loading…</p>}
                </div>
              )}
            </div>
          </div>
          {accountCard}
          {positionsPanel}
        </>
      )}

      {/* close a position with a reduce-only limit order */}
      {limitClose && (() => {
        const p = limitClose.p, pm = marketsById[p.marketId];
        const price = num(limitClose.price);
        const pnl = price > 0 ? (price - p.entry) * Math.abs(p.size) * (p.isLong ? 1 : -1) : null;
        return (
          <div className="fixed inset-0 z-[85] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={() => !busy && setLimitClose(null)}>
            <div className="w-full sm:max-w-sm bg-[#08130e] border border-emerald-900/70 rounded-t-2xl sm:rounded-2xl p-4 space-y-2.5" onClick={(e) => e.stopPropagation()}>
              <p className="text-base font-black text-white">Limit close · {pm?.sym} {p.isLong ? "long" : "short"} {Math.abs(p.size)}</p>
              <p className="text-[11.5px] text-emerald-200/60 font-mono">Entry {px(p.entry)} · mark {px(pm?.mark)}</p>
              <input value={limitClose.price} onChange={(e) => setLimitClose({ ...limitClose, price: e.target.value.replace(/[^0-9.]/g, "") })} inputMode="decimal" placeholder="Close price" aria-label="Close price" className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none" />
              {pnl != null && <p className="text-[12px] font-mono">P&L at this price: <b style={{ color: pnl >= 0 ? LONG : SHORT }}>{signedUsd(pnl)}</b></p>}
              <p className="text-[11px] text-emerald-200/50">A reduce-only limit order for the whole position. It waits in the book until the price is reached (within 5% of the market price, Lighter's rule).</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setLimitClose(null)} className="py-2 rounded-xl bg-white/5 text-sm font-black text-emerald-100">Cancel</button>
                <button type="button" disabled={!(price > 0) || Boolean(busy)} onClick={() => run("limitClose", async () => {
                  await placeOrder(wallet.user, pm, { isLong: !p.isLong, size: Math.abs(p.size), kind: "limit", price, reduceOnly: true, postOnly: false, ref: pm.mark });
                  setLimitClose(null);
                  say(true, `Limit close placed at ${px(price)}. It shows under Open orders.`);
                  setTimeout(refreshOrders, 1500);
                })} className="py-2 rounded-xl bg-emerald-500 text-black text-sm font-black disabled:opacity-45">{busy === "limitClose" ? "Placing…" : "Place order"}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {calc && <FuturesCalculator m={m} mark={mark} rate={rate} onClose={() => setCalc(false)} />}
      {pick && <MarketPicker markets={offered} cur={sym} onPick={openMarket} favs={favs} toggleFav={toggleFav} onClose={() => setPick(false)} rate={rate} />}

      {/* review */}
      {review && (
        <div className="fixed inset-0 z-[85] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={() => !busy && setReview(null)}>
          <div className="w-full sm:max-w-md bg-[#08130e] border border-emerald-900/70 rounded-t-2xl sm:rounded-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-black text-white">Review: {review.isLong ? "Long" : "Short"} {review.sym}</p>
            <div className="text-[12.5px] space-y-1 font-mono">
              {[
                ["Order", KINDS.find((k) => k[0] === review.kind)?.[1] + (review.postOnly ? " · post only" : "") + (review.reduceOnly ? " · reduce only" : "")],
                ["Size", `${review.size} ${review.sym}`],
                [review.kind === "market" ? "Price now" : review.kind === "stopMarket" ? "Trigger" : "Price", px(review.refPx)],
                ...(review.kind === "stopLimit" ? [["Trigger", px(review.trigger)]] : []),
                ["Position value", isUsd() ? usd(review.notional) : `${moneyCur(review.notional)} · ${usdc(review.notional)}`],
                ["Margin", `${isUsd() ? usd(review.marginNeed) : `${moneyCur(review.marginNeed)} · ${usdc(review.marginNeed)}`} at ${review.lev}× ${review.isolated ? "isolated" : "cross"}`],
                ...(review.liq > 0 ? [["Est. liquidation", px(review.liq)]] : []),
                ...(review.tp ? [["Take profit", px(review.tp)]] : []),
                ...(review.sl ? [["Stop loss", px(review.sl)]] : []),
                ["Fee", "$0.00 (Lighter, free account)"],
              ].map(([k, v]) => (
                <p key={k} className="flex justify-between gap-3"><span className="text-emerald-200/55 font-sans">{k}</span><span className="text-white text-right">{v}</span></p>
              ))}
            </div>
            {review.kind === "market" && <p className="text-[11px] text-emerald-200/55">Fills at the best prices in the book, at most {MARKET_SLIPPAGE * 100}% from the current price; any rest is cancelled.</p>}
            <label className="flex items-start gap-2 text-[12px] text-yellow-200/90">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 accent-emerald-500" />
              I understand leverage can lose my whole margin, and a position is closed at the liquidation price.
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setReview(null)} disabled={Boolean(busy)} className="py-2 rounded-xl bg-white/5 text-sm font-black text-emerald-100">Back</button>
              <button type="button" onClick={submit} disabled={!agree || Boolean(busy)} className="py-2 rounded-xl text-sm font-black text-white disabled:opacity-45 flex items-center justify-center gap-2" style={{ background: review.isLong ? LONG : SHORT }}>
                {busy === "order" && <Loader2 className="w-4 h-4 animate-spin" />} Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TP / SL on a position */}
      {editTpsl && (() => {
        const p = editTpsl.p;
        const pm = marketsById[p.marketId];
        const tpv = num(editTpsl.tp), slv = num(editTpsl.sl), mk = pm?.mark || 0;
        const bad = (tpv && (p.isLong ? tpv <= mk : tpv >= mk)) ? `Take profit must be ${p.isLong ? "above" : "below"} the mark price.` : (slv && (p.isLong ? slv >= mk : slv <= mk)) ? `Stop loss must be ${p.isLong ? "below" : "above"} the mark price.` : (slv && p.liq > 0 && (p.isLong ? slv <= p.liq : slv >= p.liq)) ? "The stop loss is past the liquidation price." : !tpv && !slv ? "Enter a take profit and/or a stop loss." : "";
        return (
          <div className="fixed inset-0 z-[85] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={() => !busy && setEditTpsl(null)}>
            <div className="w-full sm:max-w-sm bg-[#08130e] border border-emerald-900/70 rounded-t-2xl sm:rounded-2xl p-4 space-y-2.5" onClick={(e) => e.stopPropagation()}>
              <p className="text-base font-black text-white">TP / SL · {pm?.sym} {p.isLong ? "long" : "short"} {Math.abs(p.size)}</p>
              <p className="text-[11.5px] text-emerald-200/60 font-mono">Entry {px(p.entry)} · mark {px(mk)} · liq {px(p.liq)}</p>
              <input value={editTpsl.tp} onChange={(e) => setEditTpsl({ ...editTpsl, tp: e.target.value })} inputMode="decimal" placeholder="Take profit price" className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none" />
              <input value={editTpsl.sl} onChange={(e) => setEditTpsl({ ...editTpsl, sl: e.target.value })} inputMode="decimal" placeholder="Stop loss price" className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none" />
              <p className="text-[11px] text-emerald-200/50">Replaces this position's existing TP/SL orders. Each closes the whole position at market when the mark price reaches it.</p>
              {bad && (editTpsl.tp || editTpsl.sl) && <p className="text-[11px] text-yellow-300">{bad}</p>}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setEditTpsl(null)} className="py-2 rounded-xl bg-white/5 text-sm font-black text-emerald-100">Cancel</button>
                <button type="button" onClick={saveTpsl} disabled={Boolean(bad) || Boolean(busy)} className="py-2 rounded-xl bg-emerald-500 text-black text-sm font-black disabled:opacity-45">{busy === "tpsl" ? "Saving…" : "Save"}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* isolated margin add/remove */}
      {marginBox && (
        <div className="fixed inset-0 z-[85] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={() => !busy && setMarginBox(null)}>
          <div className="w-full sm:max-w-sm bg-[#08130e] border border-emerald-900/70 rounded-t-2xl sm:rounded-2xl p-4 space-y-2.5" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-black text-white">Margin · {marketsById[marginBox.p.marketId]?.sym}</p>
            <div className="flex rounded-lg bg-black/30 p-0.5">
              {[["Add", true], ["Remove", false]].map(([l, v]) => (
                <button key={l} type="button" onClick={() => setMarginBox({ ...marginBox, add: v })} className={`flex-1 py-1 rounded-md text-[12px] font-black ${marginBox.add === v ? "bg-emerald-500 text-black" : "text-emerald-200/70"}`}>{l}</button>
              ))}
            </div>
            <input value={marginBox.amt} onChange={(e) => setMarginBox({ ...marginBox, amt: e.target.value })} inputMode="decimal" placeholder="USDC" className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none" />
            <p className="text-[11px] text-emerald-200/50">{marginBox.add ? `${usd(available)} free to add.` : `Now ${usd(marginBox.p.margin)} in this position.`}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setMarginBox(null)} className="py-2 rounded-xl bg-white/5 text-sm font-black text-emerald-100">Cancel</button>
              <button type="button" onClick={saveMargin} disabled={!(num(marginBox.amt) > 0) || Boolean(busy)} className="py-2 rounded-xl bg-emerald-500 text-black text-sm font-black disabled:opacity-45">{busy === "margin" ? "Saving…" : "Confirm"}</button>
            </div>
          </div>
        </div>
      )}

      {/* deposit / withdraw */}
      {moneyBox && wallet && (
        <div className="fixed inset-0 z-[85] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={() => !busy && setMoneyBox("")}>
          <div className="w-full sm:max-w-md bg-[#08130e] border border-emerald-900/70 rounded-t-2xl sm:rounded-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center">
              <p className="text-base font-black text-white">{moneyBox === "deposit" ? "Add USDC to Lighter" : "Withdraw USDC"}</p>
              <button type="button" onClick={() => setMoneyBox("")} aria-label="Close"><X className="w-5 h-5 text-emerald-200/70" /></button>
            </div>
            {moneyBox === "deposit" ? (
              <>
                {UPI_ON && FUT_UPI && (
                  <div className="rounded-xl border border-orange-400/40 bg-orange-500/[0.08] p-3 space-y-1.5">
                    <p className="text-[12.5px] font-black text-white">Pay by UPI · no exchange, no ETH</p>
                    <p className="text-[11px] text-orange-100/75">Onmeta sends USDC on {depChain.name} straight into your Futures account. It shows on your account card in about 15-20 min. Min {MIN_DEPOSIT} USDC arriving{rate > 0 ? <> (buy at least ₹{Math.ceil((MIN_DEPOSIT * rate * 1.15) / 10) * 10} so it stays above {MIN_DEPOSIT} USDC after Onmeta's fees)</> : null}; less than that may not be credited.</p>
                    <button type="button" disabled={!depAddr} onClick={() => { openUpi({ evm: { address: depAddr, chainId: String(depChain.id), token: "USDC", tokenAddress: depChain.usdc, label: depChain.name } }); }} className="w-full py-2 rounded-xl bg-orange-500 text-black text-[12.5px] font-black disabled:opacity-45">
                      {depAddr ? `Add money with UPI (USDC on ${depChain.name})` : "Getting your deposit address…"}
                    </button>
                  </div>
                )}
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/[0.07] p-3 space-y-1">
                  <p className="text-[12.5px] font-black text-white">{UPI_ON && FUT_UPI ? "Or send from your exchange" : "Easiest: send from your exchange"} · no ETH needed</p>
                  <p className="text-[11px] text-emerald-200/70">1. In CoinDCX, Binance or any exchange, withdraw <b>USDC</b> on the <b>{depChain.name}</b> network. 2. Paste the address below. 3. It shows on your account card in about 15-20 min. Min {MIN_DEPOSIT} USDC. The exchange's own small withdrawal fee is the only cost (CreateCrypto ₹0, Lighter ₹0).</p>
                </div>
                <div className="flex rounded-lg bg-black/30 p-0.5">
                  {DEPOSIT_CHAINS.map((c) => (
                    <button key={c.id} type="button" onClick={() => setDepChain(c)} className={`flex-1 py-1 rounded-md text-[12px] font-black ${depChain.id === c.id ? "bg-emerald-500 text-black" : "text-emerald-200/70"}`}>USDC on {c.name}</button>
                  ))}
                </div>
                <div className="rounded-xl bg-black/30 p-3 space-y-1">
                  <p className="text-[11px] font-bold text-emerald-200/55">Your Lighter deposit address on {depChain.name}</p>
                  {depAddr ? (
                    <button type="button" onClick={() => navigator.clipboard?.writeText(depAddr).then(() => say(true, "Address copied."))} className="w-full flex items-center gap-2 text-left font-mono text-[12px] text-white break-all">
                      {depAddr} <Copy className="w-4 h-4 shrink-0 text-emerald-300" />
                    </button>
                  ) : (
                    <p className="text-[12px] text-emerald-200/50 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Getting it from Lighter…</p>
                  )}
                  <p className="text-[10.5px] text-emerald-200/50">Only USDC on {depChain.name}. Any other coin or network sent here is lost. If your exchange doesn't offer {depChain.name}, pick the other network above.</p>
                </div>
                <div className="flex gap-2">
                  <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder="Amount you sent (USDC)" className="flex-1 min-w-0 bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none" />
                  <button type="button" disabled={!(num(amt) >= MIN_DEPOSIT)} onClick={() => { noteDeposit(wallet.user, num(amt), acct?.collateral ?? 0); setAmt(""); setMoneyBox(""); say(true, "We'll show it on your account card until Lighter credits it (about 15-20 min)."); }} className="px-3 rounded-lg bg-emerald-500 text-black text-[12px] font-black disabled:opacity-45">I've sent it</button>
                </div>
                <button type="button" onClick={() => setDepOwn((v) => !v)} className="text-[11.5px] font-black text-emerald-300">{depOwn ? "Hide" : "Or send from this wallet instead"} (needs a little ETH on {depChain.name}, about ₹0.05)</button>
                {depOwn && (<>
                <label className="block">
                  <span className="flex justify-between gap-2 text-[11px] font-bold text-emerald-200/55">
                    <span>Send from this wallet {depBal != null && `(you have ${depBal.toFixed(2)} USDC on ${depChain.name})`}</span>
                    {depBal > 0 && <button type="button" onClick={() => setAmt(String(Math.floor(depBal * 100) / 100))} className="text-emerald-300 font-black">Max</button>}
                  </span>
                  <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder={`USDC, min ${MIN_DEPOSIT}`} className="w-full mt-0.5 bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none" />
                </label>
                {depEth === 0 && depBal > 0 && (
                  <p className="text-[11px] text-yellow-300/90">Your wallet has no ETH on {depChain.name} for the network fee (a few paise). Add a little ETH on {depChain.name}, or use MetaMask, which may let you pay the fee in USDC.</p>
                )}
                <button type="button" onClick={sendDeposit} disabled={!depAddr || !(num(amt) >= MIN_DEPOSIT) || Boolean(busy)} className="w-full py-2.5 rounded-xl bg-emerald-500 text-black text-sm font-black disabled:opacity-45 flex items-center justify-center gap-2">
                  {busy === "deposit" && <Loader2 className="w-4 h-4 animate-spin" />} Send {num(amt) > 0 ? `${num(amt)} USDC` : ""}
                </button>
                </>)}
              </>
            ) : (
              <>
                <p className="text-[12px] text-emerald-200/70">{usd(available)} is free to withdraw.</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { k: "exchange", t: "To my exchange", d: "No ETH needed · arrives in minutes" },
                    { k: "wallet", t: "To my wallet", d: "USDC on Ethereum · moving it later needs a little ETH" },
                  ].map((o) => (
                    <button key={o.k} type="button" onClick={() => setWDest(o.k)} className={`text-left rounded-lg border px-2.5 py-2 ${wDest === o.k ? "border-emerald-400 bg-emerald-500/10" : "border-emerald-900/70"}`}>
                      <span className="block text-[12px] font-black text-white">{o.t}</span>
                      <span className="block text-[10.5px] text-emerald-200/60">{o.d}</span>
                    </button>
                  ))}
                </div>
                {wDest === "exchange" ? (
                  <div className="space-y-1.5">
                    {!fastInfo && <p className="text-[11px] text-yellow-300/90">Lighter's fast withdrawal isn't available right now, and only it can pay an exchange directly. Try again in a little while, or send to your wallet.</p>}
                    <p className="text-[11px] text-emerald-200/70">In your exchange, open <b>Deposit → USDC</b>, choose the <b>Ethereum (ERC20)</b> network and copy the address. Paste it here. Use an exchange whose USDC address is the same on <b>Ethereum and Arbitrum</b> (Binance, Bybit, OKX and most big exchanges): Lighter pays fast withdrawals from its own pool, so the exchange credits it whichever of the two it arrives on. Send a small amount (4-5 USDC) the first time.</p>
                    <input value={exAddr} onChange={(e) => { setExAddr(e.target.value.trim()); setExOk(false); }} placeholder="0x… your exchange's USDC (ERC20) deposit address" spellCheck={false} className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-[12px] font-mono text-white outline-none" />
                    <label className="flex items-start gap-2 text-[11px] text-emerald-200/75">
                      <input type="checkbox" checked={exOk} onChange={(e) => setExOk(e.target.checked)} className="mt-0.5" />
                      <span>This is my exchange's <b>USDC</b> deposit address on <b>Ethereum (ERC20)</b> and my exchange accepts USDC on Ethereum and Arbitrum. A wrong address or network can't be undone. I'll try a small amount first.</span>
                    </label>
                    <p className="text-[10.5px] text-emerald-200/50">Your wallet shows the address in the free signature: check it matches. Min {MIN_FAST_WITHDRAW} USDC{fastInfo ? ` · Lighter's fee ${fastInfo.feeUsdc > 0 ? `${fastInfo.feeUsdc} USDC` : "0"}` : ""} · CreateCrypto ₹0 · no ETH.</p>
                  </div>
                ) : (<>
                <p className="text-[11px] text-emerald-200/60">It goes to your own wallet address ({wallet.user.slice(0, 6)}…{wallet.user.slice(-4)}) as USDC on Ethereum. To move it from there (to an exchange or to Base) your wallet needs a little ETH on Ethereum.</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { k: true, t: "Fast", d: fastInfo ? `A few minutes · ${fastInfo.feeUsdc > 0 ? `${fastInfo.feeUsdc} USDC fee` : "no fee"} · min ${MIN_FAST_WITHDRAW}` : "Not available right now", off: !fastInfo },
                    { k: false, t: "Standard", d: `About ${wDelay ? Math.ceil(wDelay / 60) : 27} min · no fee · min ${MIN_WITHDRAW}`, off: false },
                  ].map((o) => {
                    const on = o.k === (wFast && Boolean(fastInfo));
                    return (
                      <button key={o.t} type="button" disabled={o.off} onClick={() => setWFast(o.k)} className={`text-left rounded-lg border px-2.5 py-2 disabled:opacity-40 ${on ? "border-emerald-400 bg-emerald-500/10" : "border-emerald-900/70"}`}>
                        <span className="block text-[12px] font-black text-white">{o.t}</span>
                        <span className="block text-[10.5px] text-emerald-200/60">{o.d}</span>
                      </button>
                    );
                  })}
                </div>
                {wFast && fastInfo && <p className="text-[10.5px] text-emerald-200/50">Fast withdrawal asks your wallet for one free signature (no network fee).</p>}
                </>)}
                <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder="USDC" className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none" />
                <button type="button" onClick={() => setAmt(String(Math.floor(available * 100) / 100))} className="text-[11px] font-black text-emerald-300">Max</button>
                <button type="button" onClick={sendWithdraw} disabled={!(num(amt) >= (wDest === "exchange" || (wFast && fastInfo) ? MIN_FAST_WITHDRAW : MIN_WITHDRAW)) || (wDest === "exchange" && (!fastInfo || !exOk || !/^0x[0-9a-fA-F]{40}$/.test(exAddr))) || Boolean(busy)} className="w-full py-2.5 rounded-xl bg-emerald-500 text-black text-sm font-black disabled:opacity-45 flex items-center justify-center gap-2">
                  {busy === "withdraw" && <Loader2 className="w-4 h-4 animate-spin" />} Withdraw
                </button>
              </>
            )}
            {msg && <p className={`text-[12px] font-bold ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
