"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Wallet, ShieldAlert, Zap, ArrowDownToLine, ArrowUpFromLine, X, Check, Loader2, Info, LogOut, Star, Copy } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import { formatExactPrice } from "./chartHelpers";
import { evmWallets, evmConnect, ensureChain, evmBalance } from "./lifi";
import { evmDisconnect } from "./walletConnect";
import { useUsdInr, inr } from "./fx";
import {
  LT_GROUPS, LT_INTERVALS, DEPOSIT_CHAINS, MIN_DEPOSIT, MIN_WITHDRAW, MARKET_SLIPPAGE,
  ltMarkets, applyStats, ltCandles, normCandle, ltRecentTrades, normTrade, bookApply, bookLevels, ltSubscribe, ltStreamUp,
  ltAccountIndex, ltAccount, normPosition, ltPositionFunding, ltWithdrawDelay, ltDepositAddress, usdcTransferTx,
  savedKeyInfo, forgetKey, keyStillActive, enableTrading, ltActiveOrders, ltOrderHistory, orderOutcome, statusText,
  placeOrder, setPositionTpsl, closePosition, cancelOrder, cancelAll, setLeverage, updateMargin, withdraw,
  sizeProblem, roundSize, estLiq, plainLt, loadSigner,
} from "./lighter";

// Futures on Lighter from the visitor's own wallet, free: Lighter's Standard accounts pay 0% maker and 0% taker,
// and the site adds nothing. Every figure is Lighter's own (markets, candles, order book, trades, funding, positions, liquidation prices).
const LONG = "#16c784", SHORT = "#ea3943";
const usd = (n, d = 2) => (n == null || !Number.isFinite(n) ? "—" : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e4 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(d)}`);
const signedUsd = (n) => (Number.isFinite(n) ? `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}` : "—");
const pct = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`);
const px = (v) => (v > 0 ? formatExactPrice(v) : "—");
const num = (v) => Number(String(v || "").replace(/,/g, "")) || 0;
const WALLET_KEY = "pr_lt_wallet_v1";
const FAV_KEY = "pr_lt_fav_v1";
const TABS_KEY = "pr_lt_tabs_v1";
const RES_SEC = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "4h": 14400, "12h": 43200, "1d": 86400 };
const SORTS = [["vol", "Volume"], ["up", "Gainers"], ["down", "Losers"], ["oi", "Open interest"], ["funding", "Funding"]];
const KINDS = [["market", "Market"], ["limit", "Limit"], ["stopMarket", "Stop market"], ["stopLimit", "Stop limit"]];
const UNITS = [["margin", "Margin $"], ["usd", "USD"], ["coin", "COIN"], ["inr", "₹"]];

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
      ltMarkets()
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

function useLtCandles(m, res) {
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(true);
  const id = m?.id;
  useEffect(() => {
    if (id == null) return;
    let dead = false;
    setCandles([]);
    setLoading(true);
    const load = () =>
      ltCandles(id, res, 500)
        .then((c) => !dead && setCandles(c))
        .catch(() => {})
        .finally(() => !dead && setLoading(false));
    load();
    const off = ltSubscribe(`candle/${id}/${res}`, (msg) => {
      if (!Array.isArray(msg?.candles)) return;
      setCandles((prev) => {
        if (!prev.length) return prev; // live ticks only extend real history
        let out = prev;
        for (const k of msg.candles) {
          const c = normCandle(k);
          if (!(c.close > 0)) continue;
          const last = out[out.length - 1];
          if (c.time === last.time) out = [...out.slice(0, -1), c];
          else if (c.time > last.time) out = [...out, c].slice(-1000);
        }
        return out;
      });
    });
    // backup when the stream is down: re-read every 15 s
    const poll = setInterval(() => !ltStreamUp() && document.visibilityState === "visible" && load(), 15000);
    return () => {
      dead = true;
      off();
      clearInterval(poll);
    };
  }, [id, res]);
  return { candles, loading };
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

function MarketPicker({ markets, cur, onPick, favs, toggleFav, onClose, rate }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("all");
  const [sort, setSort] = useState("vol");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    let l = markets.filter((m) => (group === "all" ? true : group === "fav" ? favs.includes(m.sym) : m.group === group));
    if (s) l = l.filter((m) => m.sym.toLowerCase().includes(s) || m.name.toLowerCase().includes(s));
    const k = { vol: (m) => -m.vol, up: (m) => -(m.change ?? -1e9), down: (m) => m.change ?? 1e9, oi: (m) => -m.oi, funding: (m) => -Math.abs(m.funding ?? 0) }[sort];
    return [...l].sort((a, b) => k(a) - k(b));
  }, [markets, q, group, sort, favs]);
  return (
    <div className="fixed inset-0 z-[80] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-2xl max-h-[88vh] flex flex-col bg-[#08130e] border border-emerald-900/70 rounded-t-2xl sm:rounded-2xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="p-3 border-b border-emerald-900/60 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 bg-black/40 border border-emerald-900/70 rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-emerald-300/60" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search BTC, gold, NVDA, EURUSD…" className="flex-1 bg-transparent outline-none text-sm text-white placeholder:text-emerald-200/35" />
            </div>
            <button type="button" onClick={onClose} className="p-2 rounded-lg text-emerald-200/70 hover:text-white" aria-label="Close">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {[["all", "All"], ["fav", "★ Favourites"], ...LT_GROUPS.map((g) => [g.id, g.label])].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setGroup(id)} className={`px-2.5 py-1 rounded-lg text-[11.5px] font-black whitespace-nowrap ${group === id ? "bg-emerald-500 text-black" : "bg-emerald-500/10 text-emerald-200/80 hover:text-white"}`}>
                {label}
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
            <div key={m.id} className={`flex items-center gap-2 px-3 py-2 border-b border-emerald-900/30 hover:bg-emerald-500/5 ${m.sym === cur ? "bg-emerald-500/10" : ""}`}>
              <button type="button" onClick={() => toggleFav(m.sym)} aria-label="Favourite" className="shrink-0">
                <Star className={`w-4 h-4 ${favs.includes(m.sym) ? "fill-yellow-400 text-yellow-400" : "text-emerald-200/30"}`} />
              </button>
              <button type="button" onClick={() => onPick(m.sym)} className="flex-1 flex items-center gap-2 min-w-0 text-left">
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

export default function LighterFutures() {
  const { list: markets, err: mErr } = useLtMarkets();
  const [sym, setSym] = useState("BTC");
  const [pick, setPick] = useState(false);
  const [res, setRes] = useState("15m");
  const [bookTab, setBookTab] = useState("book");
  const [bookStep, setBookStep] = useState(0);
  const [favs, setFavs] = useState([]);
  const [openTabs, setOpenTabs] = useState(["BTC", "XAU", "ETH"]);
  const rate = useUsdInr();
  const phone = useIsPhone();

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
  const [sheet, setSheet] = useState(false);

  // bottom tabs
  const [tab, setTab] = useState("positions");
  const [orderHist, setOrderHist] = useState(null);
  const [fundHist, setFundHist] = useState(null);
  const [hideOther, setHideOther] = useState(false);
  const [editTpsl, setEditTpsl] = useState(null);
  const [marginBox, setMarginBox] = useState(null);

  // money
  const [moneyBox, setMoneyBox] = useState(""); // deposit | withdraw
  const [depChain, setDepChain] = useState(DEPOSIT_CHAINS[0]);
  const [depAddr, setDepAddr] = useState("");
  const [depBal, setDepBal] = useState(null);
  const [amt, setAmt] = useState("");
  const [wDelay, setWDelay] = useState(0);

  const m = useMemo(() => markets.find((x) => x.sym === sym) || null, [markets, sym]);
  const { candles, loading } = useLtCandles(m, res);
  const book = useLtBook(m?.id);
  const trades = useLtTrades(m?.id);
  const levels = useMemo(() => bookLevels(book, 14, bookStep), [book, bookStep]);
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
    setSym(s);
    setPick(false);
    if (!openTabs.includes(s)) saveTabs([s, ...openTabs].slice(0, 8));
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
      if (review) setReview(null);
      else if (editTpsl) setEditTpsl(null);
      else if (marginBox) setMarginBox(null);
      else if (moneyBox) setMoneyBox("");
      else if (sheet) setSheet(false);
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
        if (accts?.[0]) setWallet({ name: w.name, provider: w.provider, user: accts[0].toLowerCase() });
      } catch {}
    });
  }, []);
  const connect = async (w) => {
    setMsg(null);
    try {
      const user = (await evmConnect(w.provider)).toLowerCase();
      setWallet({ name: w.name, provider: w.provider, user });
      localStorage.setItem(WALLET_KEY, w.name);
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
    if (!wallet || ai == null || (tab !== "history" && tab !== "funding")) return;
    let dead = false;
    const run = () =>
      tab === "history"
        ? keyOk && ltOrderHistory(wallet.user, ai, 100).then((h) => !dead && setOrderHist(h)).catch(() => !dead && setOrderHist((x) => x || []))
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
  const posHere = positions.find((p) => p.marketId === m?.id);

  // ---- order box figures ----
  const isLong = side === "long";
  const refPx = kind === "limit" || kind === "stopLimit" ? num(limitPx) : kind === "stopMarket" ? num(stopPx) : isLong ? bestAsk || mark : bestBid || mark;
  const amount = num(sizeIn);
  const posValue = !(refPx > 0) ? 0 : unit === "margin" ? amount * lev : unit === "usd" ? amount : unit === "inr" ? (rate > 0 ? amount / rate : 0) : amount * refPx;
  const size = m && refPx > 0 ? roundSize(m, posValue / refPx) : 0;
  const notional = size * refPx;
  const marginNeed = lev > 0 ? notional / lev : 0;
  const liq = m && refPx > 0 && size > 0 && !reduceOnly ? estLiq(m, isLong, refPx, lev) : 0;
  const maxValue = available * lev;
  const setPctOf = (p) => {
    const v = (maxValue * p) / 100;
    if (!(v > 0)) return;
    setSizeIn(unit === "margin" ? (v / lev).toFixed(2) : unit === "usd" ? v.toFixed(2) : unit === "inr" ? (rate > 0 ? (v * rate).toFixed(0) : "") : refPx > 0 ? String(roundSize(m, v / refPx)) : "");
  };
  const tp = tpslOn && (kind === "market" || kind === "limit") && !reduceOnly ? num(tpPx) : 0;
  const sl = tpslOn && (kind === "market" || kind === "limit") && !reduceOnly ? num(slPx) : 0;
  const problem = (() => {
    if (!m) return "Loading the market…";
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

  const openReview = () => {
    if (problem || !m) return;
    setAgree(false);
    setReview({ isLong, kind, size, refPx, notional, marginNeed, lev, isolated, liq, tp, sl, trigger: num(stopPx), postOnly: kind === "limit" && postOnly, reduceOnly, sym: m.sym });
  };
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
      setSheet(false);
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
    ltDepositAddress(depChain.id, wallet.user).then((a) => !dead && setDepAddr(a)).catch((e) => !dead && say(false, plainLt(e?.message)));
    evmBalance(depChain.id, wallet.user, depChain.usdc).then((b) => !dead && setDepBal(Number(b) / 1e6)).catch(() => {});
    return () => {
      dead = true;
    };
  }, [moneyBox, depChain, wallet]);
  useEffect(() => {
    if (moneyBox === "withdraw") ltWithdrawDelay().then(setWDelay).catch(() => {});
  }, [moneyBox]);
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
      setAmt("");
      setMoneyBox("");
      say(true, `Sent ${a} USDC on ${depChain.name} (transaction ${String(hash).slice(0, 10)}…). Lighter credits it in about 15-20 minutes.`);
    });
  const sendWithdraw = () =>
    run("withdraw", async () => {
      const a = num(amt);
      if (!(a >= MIN_WITHDRAW)) throw new Error(`The smallest withdrawal is ${MIN_WITHDRAW} USDC.`);
      if (a > available + 1e-6) throw new Error(`${usd(available)} is free to withdraw.`);
      await withdraw(wallet.user, a);
      setAmt("");
      setMoneyBox("");
      say(true, `Withdrawal of ${a} USDC sent. It arrives at your wallet address on Ethereum${wDelay ? ` in about ${Math.ceil(wDelay / 60)} minutes` : ""}.`);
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

  const orderBox = (
    <div className="space-y-2.5">
      {!wallet ? (
        <div className="space-y-2">
          <p className="text-[12.5px] text-emerald-100/80 font-bold">Connect an Ethereum wallet to trade on Lighter. Your money stays in your own Lighter account.</p>
          {walletButtons}
        </div>
      ) : ai === undefined ? (
        <p className="text-[12px] text-emerald-200/60 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Looking up your Lighter account…</p>
      ) : ai === null ? (
        <div className="space-y-2 rounded-xl bg-emerald-500/5 border border-emerald-900/60 p-3">
          <p className="text-[12.5px] text-white font-black">No Lighter account for this wallet yet</p>
          <p className="text-[11.5px] text-emerald-200/65">Your first deposit (at least {MIN_DEPOSIT} USDC on Arbitrum or Base) creates it. It appears here by itself in about 15-20 minutes.</p>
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
      ) : null}

      {/* margin mode + leverage */}
      <div className="flex items-center gap-2">
        <div className="flex rounded-lg bg-black/30 p-0.5">
          {[["Cross", false], ["Isolated", true]].map(([l, v]) => (
            <button key={l} type="button" onClick={() => setIsolated(v)} className={`px-2.5 py-1 rounded-md text-[11.5px] font-black ${isolated === v ? "bg-emerald-500 text-black" : "text-emerald-200/70"}`}>
              {l}
            </button>
          ))}
        </div>
        <label className="flex-1 min-w-0 flex items-center gap-1.5 bg-black/30 rounded-lg px-2 py-1">
          <span className="text-[11px] font-bold text-emerald-200/55">Leverage</span>
          <input type="range" min={1} max={m?.maxLev || 1} value={lev} onChange={(e) => setLev(Number(e.target.value))} className="flex-1 min-w-0 w-full accent-emerald-500" aria-label="Leverage" />
          <input value={lev} onChange={(e) => setLev(Math.max(1, Math.min(m?.maxLev || 1, Math.round(num(e.target.value)) || 1)))} inputMode="numeric" className="w-9 bg-transparent text-right text-[12px] font-black text-white outline-none" aria-label="Leverage number" />
          <span className="text-[11px] font-black text-white">×</span>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" onClick={() => setSide("long")} className={`py-2 rounded-xl text-sm font-black ${isLong ? "text-white" : "bg-black/30 text-emerald-200/60"}`} style={isLong ? { background: LONG } : undefined}>Buy / Long</button>
        <button type="button" onClick={() => setSide("short")} className={`py-2 rounded-xl text-sm font-black ${!isLong ? "text-white" : "bg-black/30 text-emerald-200/60"}`} style={!isLong ? { background: SHORT } : undefined}>Sell / Short</button>
      </div>
      <div className="flex gap-1 overflow-x-auto no-scrollbar">
        {KINDS.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setKind(id)} className={`px-2.5 py-1 rounded-lg text-[11.5px] font-black whitespace-nowrap ${kind === id ? "bg-white text-black" : "bg-black/30 text-emerald-200/70 hover:text-white"}`}>
            {label}
          </button>
        ))}
      </div>
      {(kind === "stopMarket" || kind === "stopLimit") && (
        <label className="block">
          <span className="text-[11px] font-bold text-emerald-200/55">Trigger price (mark {px(mark)})</span>
          <input value={stopPx} onChange={(e) => setStopPx(e.target.value)} inputMode="decimal" placeholder="0.00" className="w-full mt-0.5 bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none focus:border-emerald-500" />
        </label>
      )}
      {(kind === "limit" || kind === "stopLimit") && (
        <label className="block">
          <span className="text-[11px] font-bold text-emerald-200/55">{kind === "stopLimit" ? "Limit price after the trigger" : "Limit price"}</span>
          <div className="flex gap-1 mt-0.5">
            <input value={limitPx} onChange={(e) => setLimitPx(e.target.value)} inputMode="decimal" placeholder={px(mid)} className="flex-1 bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none focus:border-emerald-500" />
            <button type="button" onClick={() => setLimitPx(String(isLong ? bestBid || mark : bestAsk || mark))} className="px-2 rounded-lg bg-emerald-500/10 text-[11px] font-black text-emerald-200">{isLong ? "Bid" : "Ask"}</button>
          </div>
        </label>
      )}
      <div>
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-emerald-200/55">Size</span>
          <div className="flex gap-0.5">
            {UNITS.filter(([u]) => u !== "inr" || rate > 0).map(([u, l]) => (
              <button key={u} type="button" onClick={() => { setUnit(u); setSizeIn(""); }} className={`px-1.5 py-0.5 rounded text-[10.5px] font-black ${unit === u ? "bg-emerald-500 text-black" : "text-emerald-200/60"}`}>
                {u === "coin" ? m?.sym || "COIN" : l}
              </button>
            ))}
          </div>
        </div>
        <input value={sizeIn} onChange={(e) => setSizeIn(e.target.value)} inputMode="decimal" placeholder={unit === "margin" ? "Margin in $" : unit === "coin" ? `Amount of ${m?.sym || "coin"}` : unit === "inr" ? "Value in ₹" : "Position value in $"} className="w-full mt-0.5 bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none focus:border-emerald-500" />
        <div className="flex gap-1 mt-1.5">
          {[10, 25, 50, 75, 100].map((p) => (
            <button key={p} type="button" onClick={() => setPctOf(p)} disabled={!(available > 0)} className="flex-1 py-1 rounded-md bg-black/30 text-[10.5px] font-black text-emerald-200/70 hover:text-white disabled:opacity-40">{p}%</button>
          ))}
        </div>
        <p className="text-[10.5px] text-emerald-200/45 mt-1 font-mono">
          {size > 0 ? `${size} ${m?.sym} · value ${usd(notional)} · margin ${usd(marginNeed)}` : `Min $${m?.minQuote || 10} position value`} · max {usd(maxValue)}
        </p>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {kind === "limit" && (
          <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-emerald-200/75">
            <input type="checkbox" checked={postOnly} onChange={(e) => setPostOnly(e.target.checked)} className="accent-emerald-500" /> Post only
          </label>
        )}
        <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-emerald-200/75">
          <input type="checkbox" checked={reduceOnly} onChange={(e) => setReduceOnly(e.target.checked)} className="accent-emerald-500" /> Reduce only
        </label>
        {(kind === "market" || kind === "limit") && !reduceOnly && (
          <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-emerald-200/75">
            <input type="checkbox" checked={tpslOn} onChange={(e) => setTpslOn(e.target.checked)} className="accent-emerald-500" /> TP / SL
          </label>
        )}
      </div>
      {tpslOn && (kind === "market" || kind === "limit") && !reduceOnly && (
        <div className="grid grid-cols-2 gap-1.5">
          <input value={tpPx} onChange={(e) => setTpPx(e.target.value)} inputMode="decimal" placeholder="Take profit price" className="bg-black/40 border border-emerald-900/70 rounded-lg px-2 py-1.5 text-[12.5px] font-mono text-white outline-none" />
          <input value={slPx} onChange={(e) => setSlPx(e.target.value)} inputMode="decimal" placeholder="Stop loss price" className="bg-black/40 border border-emerald-900/70 rounded-lg px-2 py-1.5 text-[12.5px] font-mono text-white outline-none" />
        </div>
      )}
      <div className="rounded-lg bg-black/25 px-2.5 py-1.5 text-[11px] text-emerald-200/65 space-y-0.5">
        <p className="flex justify-between"><span>Fee</span><span className="font-black text-emerald-300">$0.00 (0% · free on Lighter)</span></p>
        {liq > 0 && <p className="flex justify-between"><span>Est. liquidation</span><span className="font-mono text-white">{px(liq)}</span></p>}
        {kind === "market" && <p className="text-[10.5px] text-emerald-200/45">Market orders on free accounts wait about 0.3 s before they trade (Lighter's rule); limit orders are instant.</p>}
      </div>
      <button type="button" disabled={!wallet || !keyOk || Boolean(problem) || Boolean(busy)} onClick={openReview} className="w-full py-2.5 rounded-xl text-sm font-black text-white disabled:opacity-45" style={{ background: isLong ? LONG : SHORT }}>
        {isLong ? "Buy / Long" : "Sell / Short"} {m?.sym || ""}
      </button>
      {wallet && keyOk && problem && sizeIn && <p className="text-[11px] text-yellow-300/90">{problem}</p>}
      {msg && (
        <p className={`text-[12px] font-bold flex items-start gap-1.5 ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>
          {msg.ok ? <Check className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />} {msg.text}
        </p>
      )}
    </div>
  );

  const accountCard = wallet && (
    <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-emerald-200/55 truncate">{wallet.name} · {wallet.user.slice(0, 6)}…{wallet.user.slice(-4)}{ai != null ? ` · Lighter #${ai}` : ""}</span>
        <button type="button" onClick={disconnect} className="text-emerald-200/50 hover:text-white" aria-label="Disconnect"><LogOut className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Account value" value={rate > 0 ? inr(value, rate) : usd(value)} sub={rate > 0 ? usd(value) : ""} />
        <Stat label="Available" value={usd(available)} />
        <Stat label="Unrealised P&L" value={signedUsd(upnl)} cls={upnl >= 0 ? "text-emerald-400" : "text-red-400"} />
        <Stat label="Margin used" value={usd(acct?.imr || 0)} />
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" onClick={() => { setAmt(""); setMoneyBox("deposit"); }} className="py-1.5 rounded-lg bg-emerald-500/15 text-[12px] font-black text-emerald-200 flex items-center justify-center gap-1"><ArrowDownToLine className="w-3.5 h-3.5" /> Add</button>
        <button type="button" disabled={!keyOk || !hasFunds} onClick={() => { setAmt(""); setMoneyBox("withdraw"); }} className="py-1.5 rounded-lg bg-emerald-500/15 text-[12px] font-black text-emerald-200 flex items-center justify-center gap-1 disabled:opacity-40"><ArrowUpFromLine className="w-3.5 h-3.5" /> Withdraw</button>
      </div>
    </div>
  );

  const maxBook = Math.max(1, ...levels.asks.map((l) => l.sz), ...levels.bids.map((l) => l.sz));
  const stepOpts = useMemo(() => {
    if (!(mid > 0)) return [0];
    const e = Math.pow(10, Math.floor(Math.log10(mid)) - 4);
    return [0, e, e * 10, e * 100];
  }, [mid]);

  return (
    <div className="space-y-2 pb-20 xl:pb-0">
      {/* free-trading note */}
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[12px] text-emerald-100 flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
        <span>
          <b>Lighter: 0% trading fees.</b> Crypto, gold, silver, oil, stocks, indices and forex. Trades settle on Lighter (on Ethereum) from your own wallet; this site never holds your money and adds no fee.
        </span>
      </div>

      {/* open markets as tabs */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        <button type="button" onClick={() => setPick(true)} className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 text-black text-[12px] font-black"><Search className="w-3.5 h-3.5" /> Markets</button>
        {openTabs.map((s) => {
          const t = markets.find((x) => x.sym === s);
          return (
            <span key={s} className={`shrink-0 flex items-center gap-1 pl-2 pr-1 py-1 rounded-lg text-[12px] font-black ${s === sym ? "bg-white/10 text-white" : "bg-black/30 text-emerald-200/70"}`}>
              <button type="button" onClick={() => setSym(s)} className="flex items-center gap-1">
                {s}
                {t && <span className={`font-mono text-[10.5px] ${(t.change ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(t.change, 1)}</span>}
              </button>
              <button type="button" onClick={() => closeTab(s)} aria-label={`Close ${s}`} className="text-emerald-200/40 hover:text-white"><X className="w-3 h-3" /></button>
            </span>
          );
        })}
      </div>
      {mErr && <p className="text-[12px] text-yellow-300">{mErr}</p>}

      {/* market header */}
      <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" onClick={() => setPick(true)} className="flex items-center gap-2">
          {m && <LtLogo sym={m.sym} group={m.group} size={28} />}
          <span className="text-left">
            <span className="block text-base font-black text-white">{m ? `${m.sym}-USD` : sym} <span className="text-[10.5px] text-emerald-300 bg-emerald-500/10 rounded px-1">{m?.maxLev || "—"}×</span></span>
            <span className="block text-[10.5px] text-emerald-200/50">{m?.name || "Perpetual"} · Lighter</span>
          </span>
        </button>
        {m && (
          <button type="button" onClick={() => toggleFav(m.sym)} aria-label="Favourite">
            <Star className={`w-4 h-4 ${favs.includes(m.sym) ? "fill-yellow-400 text-yellow-400" : "text-emerald-200/30"}`} />
          </button>
        )}
        <div>
          <p className={`text-xl font-black font-mono ${(m?.change ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{px(mark)}</p>
          {rate > 0 && mark > 0 && <p className="text-[10.5px] font-mono text-emerald-200/45">{inr(mark, rate, 2)}</p>}
        </div>
        <Stat label="24h change" value={pct(m?.change)} cls={(m?.change ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"} />
        <Stat label="Index" value={px(m?.index)} />
        <Stat label="24h high / low" value={m?.high ? `${px(m.high)} / ${px(m.low)}` : "—"} />
        <Stat label="24h volume" value={usd(m?.vol, 0)} />
        <Stat label="Open interest" value={usd(m?.oi, 0)} />
        <Stat label="Funding / 1h" value={m?.funding != null ? `${m.funding >= 0 ? "+" : ""}${m.funding.toFixed(4)}%` : "—"} sub={<>next in <FundingCountdown /></>} cls={(m?.funding ?? 0) >= 0 ? "text-emerald-300" : "text-red-300"} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px_340px] gap-2">
        {/* chart */}
        <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2 min-w-0">
          <div className="flex gap-1 mb-1.5 overflow-x-auto no-scrollbar">
            {LT_INTERVALS.map((r) => (
              <button key={r} type="button" onClick={() => setRes(r)} className={`px-2 py-0.5 rounded-md text-[11.5px] font-black ${res === r ? "bg-emerald-500 text-black" : "text-emerald-200/60 hover:text-white"}`}>{r}</button>
            ))}
          </div>
          {m ? (
            <AnalyzerChart key={`lt:${m.id}:${res}`} candles={candles} loading={loading} intervalSec={RES_SEC[res]} height={phone ? 300 : 500} storageKey={`lab:lt:${m.sym}`} title={`${m.sym}-USD${m.name ? ` (${m.name})` : ""} · Lighter`} emptyText="Loading Lighter candles…" />
          ) : (
            <p className="text-sm text-emerald-200/50 p-6">Loading Lighter markets…</p>
          )}
        </div>

        {/* order book / trades */}
        <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2 min-w-0">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex gap-1">
              {[["book", "Order book"], ["trades", "Trades"]].map(([id, l]) => (
                <button key={id} type="button" onClick={() => setBookTab(id)} className={`px-2 py-0.5 rounded-md text-[11.5px] font-black ${bookTab === id ? "bg-white/10 text-white" : "text-emerald-200/55"}`}>{l}</button>
              ))}
            </div>
            {bookTab === "book" && (
              <select value={bookStep} onChange={(e) => setBookStep(Number(e.target.value))} className="bg-black/40 text-[11px] text-emerald-100 rounded px-1 py-0.5 outline-none" aria-label="Price grouping">
                {stepOpts.map((s) => <option key={s} value={s}>{s ? `Group ${px(s)}` : "No grouping"}</option>)}
              </select>
            )}
          </div>
          {bookTab === "book" ? (
            <div className="text-[11.5px] font-mono">
              <div className="grid grid-cols-3 text-[10px] text-emerald-200/40 px-1 pb-0.5"><span>Price</span><span className="text-right">Size</span><span className="text-right">Total $</span></div>
              {[...levels.asks].reverse().map((l) => (
                <button key={"a" + l.px} type="button" onClick={() => { setKind("limit"); setLimitPx(String(l.px)); }} className="relative w-full grid grid-cols-3 px-1 py-[1px] hover:bg-white/5">
                  <span className="absolute inset-y-0 right-0 bg-red-500/10" style={{ width: `${(l.sz / maxBook) * 100}%` }} />
                  <span className="relative text-left text-red-400">{px(l.px)}</span>
                  <span className="relative text-right text-emerald-100/80">{l.sz}</span>
                  <span className="relative text-right text-emerald-200/50">{usd(l.sz * l.px, 0)}</span>
                </button>
              ))}
              <div className="px-1 py-1 my-0.5 border-y border-emerald-900/50 flex justify-between text-[12px]">
                <span className="font-black text-white">{px(mid)}</span>
                <span className="text-emerald-200/45">spread {bestAsk > 0 && bestBid > 0 ? px(bestAsk - bestBid) : "—"}</span>
              </div>
              {levels.bids.map((l) => (
                <button key={"b" + l.px} type="button" onClick={() => { setKind("limit"); setLimitPx(String(l.px)); }} className="relative w-full grid grid-cols-3 px-1 py-[1px] hover:bg-white/5">
                  <span className="absolute inset-y-0 right-0 bg-emerald-500/10" style={{ width: `${(l.sz / maxBook) * 100}%` }} />
                  <span className="relative text-left text-emerald-400">{px(l.px)}</span>
                  <span className="relative text-right text-emerald-100/80">{l.sz}</span>
                  <span className="relative text-right text-emerald-200/50">{usd(l.sz * l.px, 0)}</span>
                </button>
              ))}
              {!book && <p className="p-3 text-center text-emerald-200/45 font-sans">Connecting to Lighter's order book…</p>}
            </div>
          ) : (
            <div className="text-[11.5px] font-mono max-h-[520px] overflow-y-auto">
              <div className="grid grid-cols-3 text-[10px] text-emerald-200/40 px-1 pb-0.5"><span>Price</span><span className="text-right">Size</span><span className="text-right">Time</span></div>
              {trades.map((t) => (
                <div key={t.id} className="grid grid-cols-3 px-1 py-[1px]">
                  <span className={t.buy ? "text-emerald-400" : "text-red-400"}>{px(t.px)}{t.liq ? " ⚡" : ""}</span>
                  <span className="text-right text-emerald-100/80">{t.sz}</span>
                  <span className="text-right text-emerald-200/45">{new Date(t.time).toLocaleTimeString([], { hour12: false })}</span>
                </div>
              ))}
              {!trades.length && <p className="p-3 text-center text-emerald-200/45 font-sans">Loading trades…</p>}
            </div>
          )}
        </div>

        {/* account + order box (bottom sheet on phones/tablets) */}
        <div className="space-y-2 min-w-0">
          <div className="hidden xl:block">{accountCard}</div>
          {sheet && <div className="fixed inset-0 z-[65] bg-black/60 xl:hidden" onClick={() => setSheet(false)} />}
          <div className={`${sheet ? "fixed inset-x-0 bottom-0 z-[70] max-h-[88vh] overflow-y-auto rounded-t-2xl border-t border-emerald-500/40 shadow-2xl pb-[max(12px,env(safe-area-inset-bottom))]" : "hidden"} xl:static xl:block xl:max-h-none xl:overflow-visible xl:rounded-2xl xl:border xl:border-emerald-900/70 xl:shadow-none xl:z-auto bg-[#08130e] p-3`}>
            {sheet && (
              <div className="flex justify-between items-center mb-2 xl:hidden">
                <span className="text-sm font-black text-white">{m?.sym}-USD · Lighter</span>
                <button type="button" onClick={() => setSheet(false)} aria-label="Close"><X className="w-5 h-5 text-emerald-200/70" /></button>
              </div>
            )}
            {orderBox}
          </div>
        </div>
      </div>

      <div className="xl:hidden">{accountCard}</div>
      {!wallet && msg && !sheet && <p className={`text-[12px] font-bold ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</p>}

      {/* positions / orders / history */}
      <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex gap-1 overflow-x-auto no-scrollbar">
            {[["positions", `Positions (${positions.length})`], ["orders", `Open orders (${orders.length})`], ["history", "Order history"], ["trades", "Trade history"], ["funding", "Funding"]].map(([id, l]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`px-2.5 py-1 rounded-lg text-[11.5px] font-black whitespace-nowrap ${tab === id ? "bg-white/10 text-white" : "text-emerald-200/55 hover:text-white"}`}>{l}</button>
            ))}
          </div>
          <label className="flex items-center gap-1 text-[11px] font-bold text-emerald-200/60 whitespace-nowrap">
            <input type="checkbox" checked={hideOther} onChange={(e) => setHideOther(e.target.checked)} className="accent-emerald-500" /> Hide other markets
          </label>
        </div>
        {!wallet ? (
          <p className="p-4 text-center text-[12.5px] text-emerald-200/50">Connect a wallet to see your positions and orders.</p>
        ) : tab === "positions" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] font-mono min-w-[760px]">
              <thead>
                <tr className="text-[10px] uppercase text-emerald-200/40 text-left">
                  {["Market", "Size", "Value", "Entry", "Mark", "Liq. price", "P&L (ROE)", "Margin", ""].map((h) => <th key={h} className="px-1.5 py-1 font-bold">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {tabsRows(positions).map((p) => {
                  const pm = marketsById[p.marketId];
                  const mk = pm?.mark || 0;
                  const margin = p.isolated ? p.margin : p.lev > 0 ? Math.abs(p.size) * p.entry / p.lev : 0;
                  const roe = margin > 0 ? (p.upnl / margin) * 100 : null;
                  return (
                    <tr key={p.marketId} className="border-t border-emerald-900/40">
                      <td className="px-1.5 py-1.5">
                        <button type="button" onClick={() => openMarket(pm?.sym || p.sym)} className="flex items-center gap-1.5 font-sans font-black text-white">
                          <span className="w-1 h-6 rounded" style={{ background: p.isLong ? LONG : SHORT }} />
                          {pm?.sym || p.sym} <span className="text-[10px] text-emerald-200/50">{p.lev}× {p.isolated ? "isolated" : "cross"}</span>
                        </button>
                      </td>
                      <td className={p.isLong ? "text-emerald-400 px-1.5" : "text-red-400 px-1.5"}>{p.size}</td>
                      <td className="px-1.5">{usd(Math.abs(p.size) * mk || p.value)}</td>
                      <td className="px-1.5">{px(p.entry)}</td>
                      <td className="px-1.5">{px(mk)}</td>
                      <td className="px-1.5 text-yellow-300/90">{px(p.liq)}</td>
                      <td className={`px-1.5 ${p.upnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>{signedUsd(p.upnl)} {roe != null && `(${pct(roe, 1)})`}</td>
                      <td className="px-1.5">
                        {usd(margin)}
                        {p.isolated && keyOk && <button type="button" onClick={() => setMarginBox({ p, add: true, amt: "" })} className="ml-1 text-emerald-300 font-sans font-black text-[10.5px]">±</button>}
                      </td>
                      <td className="px-1.5 whitespace-nowrap text-right font-sans">
                        {keyOk && (
                          <>
                            <button type="button" onClick={() => setEditTpsl({ p, tp: "", sl: "" })} className="px-2 py-0.5 rounded bg-white/5 text-[11px] font-black text-emerald-100 mr-1">TP/SL</button>
                            <button type="button" disabled={Boolean(busy)} onClick={() => doClose(p)} className="px-2 py-0.5 rounded bg-red-500/15 text-[11px] font-black text-red-300 disabled:opacity-40">
                              {busy === "close:" + p.marketId ? <Loader2 className="w-3 h-3 animate-spin inline" /> : "Close"}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!positions.length && <p className="p-4 text-center text-[12.5px] text-emerald-200/50">No open positions.</p>}
          </div>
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

      {/* phones/tablets: fixed Long/Short bar */}
      {!sheet && (
        <div className="fut-bar xl:hidden fixed inset-x-0 z-[45] px-2 pb-1.5 pt-1.5 bg-[#050d0a] border-t border-emerald-900/70 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => { setSide("long"); setSheet(true); }} className="py-2.5 rounded-xl text-sm font-black text-white leading-tight" style={{ background: LONG }}>
            Long{bestAsk > 0 && <span className="block text-[10px] font-bold opacity-80 font-mono">{px(bestAsk)}</span>}
          </button>
          <button type="button" onClick={() => { setSide("short"); setSheet(true); }} className="py-2.5 rounded-xl text-sm font-black text-white leading-tight" style={{ background: SHORT }}>
            Short{bestBid > 0 && <span className="block text-[10px] font-bold opacity-80 font-mono">{px(bestBid)}</span>}
          </button>
        </div>
      )}

      {pick && <MarketPicker markets={markets} cur={sym} onPick={openMarket} favs={favs} toggleFav={toggleFav} onClose={() => setPick(false)} rate={rate} />}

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
                ["Position value", usd(review.notional)],
                ["Margin", `${usd(review.marginNeed)} at ${review.lev}× ${review.isolated ? "isolated" : "cross"}`],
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
                  <p className="text-[10.5px] text-emerald-200/50">Only USDC on {depChain.name}. It reaches your Lighter account in about 15-20 minutes (Circle's bridge). Min {MIN_DEPOSIT} USDC. You can also send to it from an exchange (withdraw USDC on the {depChain.name} network).</p>
                </div>
                <label className="block">
                  <span className="text-[11px] font-bold text-emerald-200/55">Send from this wallet {depBal != null && `(you have ${depBal.toFixed(2)} USDC on ${depChain.name})`}</span>
                  <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder={`USDC, min ${MIN_DEPOSIT}`} className="w-full mt-0.5 bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none" />
                </label>
                <button type="button" onClick={sendDeposit} disabled={!depAddr || !(num(amt) >= MIN_DEPOSIT) || Boolean(busy)} className="w-full py-2.5 rounded-xl bg-emerald-500 text-black text-sm font-black disabled:opacity-45 flex items-center justify-center gap-2">
                  {busy === "deposit" && <Loader2 className="w-4 h-4 animate-spin" />} Send {num(amt) > 0 ? `${num(amt)} USDC` : ""}
                </button>
              </>
            ) : (
              <>
                <p className="text-[12px] text-emerald-200/70">{usd(available)} is free to withdraw. It goes to your own wallet address ({wallet.user.slice(0, 6)}…{wallet.user.slice(-4)}) as USDC on Ethereum{wDelay ? `, in about ${Math.ceil(wDelay / 60)} minutes` : ""}. Min {MIN_WITHDRAW} USDC.</p>
                <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder="USDC" className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none" />
                <button type="button" onClick={() => setAmt(String(Math.floor(available * 100) / 100))} className="text-[11px] font-black text-emerald-300">Max</button>
                <button type="button" onClick={sendWithdraw} disabled={!(num(amt) >= MIN_WITHDRAW) || Boolean(busy)} className="w-full py-2.5 rounded-xl bg-emerald-500 text-black text-sm font-black disabled:opacity-45 flex items-center justify-center gap-2">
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
