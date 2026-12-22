"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Wallet, ShieldAlert, Zap, ArrowDownToLine, ArrowUpFromLine, X, Check, Loader2, Info, LogOut, Star, Pencil, Smartphone } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import { formatExactPrice } from "./chartHelpers";
import { evmWallets, evmConnect, ensureChain } from "./lifi";
import { evmDisconnect } from "./walletConnect";
import { useUsdInr, inr } from "./fx";
import {
  HL_WS, HL_FEE_ON, HL_FEE_PCT, HL_TAKER_PCT, HL_MAKER_PCT, HL_INTERVALS, MIN_DEPOSIT, MIN_ORDER_USD, ARB_CHAIN,
  hlMarkets, hlCandles, hlBook, hlWalletView, hlFills, hlRecentTrades, moveUsdc, HL_GROUPS, XYZ_DEX, savedAgent, forgetAgent, agentActive, enableAgent,
  builderReady, builderApproved, approveBuilder, withdrawUsdc, setLeverage, placeOrder, setPositionTpsl, closePositions, marketPrice, cancelOrder, cancelOrders,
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
const GROUP_FIRST = { crypto: "BTC", metals: "xyz:GOLD", energy: "xyz:CL", indices: "xyz:SP500" }; // otherwise the busiest
const POOL_LABEL = { "": "Crypto", [XYZ_DEX]: "Gold & stocks", spot: "Spot" };
const SORTS = [
  ["vol", "Volume"],
  ["up", "Gainers"],
  ["down", "Losers"],
  ["oi", "Open interest"],
  ["fund", "Funding"],
];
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
              <span className="font-black text-white">
                {m.ticker} <span className="text-emerald-200/45 font-bold">{m.maxLeverage}×</span>
              </span>
              {m.name ? <span className="block text-[10px] font-bold text-emerald-200/45 truncate">{m.name}</span> : null}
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

export default function HubFutures() {
  const [markets, setMarkets] = useState([]);
  const [mErr, setMErr] = useState("");
  const [coin, setCoin] = useState("BTC");
  const [pick, setPick] = useState(false);
  const [interval, setIntervalId] = useState("15m");
  const [book, setBook] = useState(null);
  const [favs, setFavs] = useState([]);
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
  const [editTpsl, setEditTpsl] = useState(null); // { coin, isLong, size, entry, margin, liq, tp, sl, tpOrders, slOrders }

  // deposit / withdraw
  const [moneyBox, setMoneyBox] = useState(""); // "deposit" | "withdraw" | "move"
  const [amt, setAmt] = useState("");
  const [arbBal, setArbBal] = useState(null);

  const market = useMemo(() => markets.find((m) => m.coin === coin) || null, [markets, coin]);
  const { candles, loading } = useHlCandles(coin, interval);
  const trades = useHlTrades(coin);

  useEffect(() => {
    try {
      const f = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
      if (Array.isArray(f)) setFavs(f.slice(0, 60));
    } catch {}
  }, []);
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

  // order book every 2 s
  useEffect(() => {
    let dead = false;
    setBook(null);
    const run = () => hlBook(coin).then((b) => !dead && setBook(b)).catch(() => {});
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), 2000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [coin]);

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
  const withFee = ready.feeOn && ready.feeOk;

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
  const entry = kind === "limit" ? num(limitPx) : isLong ? bestAsk || mid : bestBid || mid;
  const notional = num(sizeUsd);
  const sizeCoin = market && entry > 0 ? roundSz(notional / entry, market.szDecimals) : 0;
  const realNotional = sizeCoin * entry;
  const margin = lev > 0 ? realNotional / lev : 0;
  const liq = market ? estLiqPrice({ price: entry, isLong, leverage: lev, maxLeverage: market.maxLeverage }) : null;
  const hlRate = (kind === "market" ? HL_TAKER_PCT : HL_MAKER_PCT) * (market?.feeMult || 1);
  const feeRate = hlRate + (withFee ? HL_FEE_PCT : 0);
  const fees = (realNotional * feeRate) / 100;
  const buyingPower = freeHere * lev;
  const tp = tpslOn ? num(tpPx) : 0, sl = tpslOn ? num(slPx) : 0;
  const tpslErr = tpslOn && entry > 0 ? tpslProblem({ isLong, ref: entry, tp, sl, liq: cross ? 0 : liq }) : "";
  const sizeErr = !notional
    ? ""
    : realNotional < MIN_ORDER_USD
      ? `Minimum order is $${MIN_ORDER_USD}.`
      : wallet && hasFunds && margin > freeHere + 1e-9
        ? split && freeOther > 0
          ? `Not enough USDC in your ${POOL_LABEL[market?.dex || ""]} balance: move some there first (Move button above).`
          : "Not enough margin: lower the size or raise leverage, or deposit more."
        : "";
  const canSubmit = wallet && hasFunds && tradeReady && market && entry > 0 && sizeCoin > 0 && !sizeErr && !tpslErr && !busy;

  const openReview = () => {
    setAgree(false);
    setReview({ coin, name: market?.name || "", isLong, kind, entry, sizeCoin, notional: realNotional, margin, lev, cross, liq, fees, feeRate, tp, sl });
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
      const price = review.kind === "market" ? marketPrice(mid || review.entry, review.isLong, 2) : review.entry;
      const st = await placeOrder(wallet.user, { market, isBuy: review.isLong, size: review.sizeCoin, price, tif: review.kind === "market" ? "Ioc" : "Gtc", withFee, tp: review.tp, sl: review.sl });
      let text = st.filled
        ? `${review.isLong ? "Long" : "Short"} opened: ${st.filled.totalSz} ${tk(coin)} at ${px(Number(st.filled.avgPx))}.`
        : st.resting
          ? `Limit order placed at ${px(review.entry)}. It fills if the price gets there.`
          : "Order sent.";
      if (review.tp || review.sl) text += st.tpslError ? ` Take profit / stop loss weren't set: ${st.tpslError}` : ` ${[review.tp && `Take profit ${px(review.tp)}`, review.sl && `stop loss ${px(review.sl)}`].filter(Boolean).join(", ")} set.`;
      setMsg({ ok: !st.tpslError, text });
      setReview(null);
      setSizeUsd("");
      setTpPx("");
      setSlPx("");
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
      const [st] = await closePositions(wallet.user, [{ market: m, szi }], withFee);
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
      const sts = await closePositions(wallet.user, items, withFee);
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
      if (newTp > 0 || newSl > 0) await setPositionTpsl(wallet.user, { market: editMarket, isLong: e.isLong, size: e.size, tp: newTp, sl: newSl, withFee });
      setMsg({ ok: true, text: `${tk(e.coin)}: ${[num(e.tp) > 0 ? `take profit ${px(num(e.tp))}` : "no take profit", num(e.sl) > 0 ? `stop loss ${px(num(e.sl))}` : "no stop loss"].join(", ")}.` });
      setEditTpsl(null);
      refreshAccount();
    } catch (err) {
      setMsg({ ok: false, text: plainHl(err?.message) });
    } finally {
      setBusy("");
    }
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

  const depth = phone ? 7 : 9;
  const asks = (book?.levels?.[1] || []).slice(0, depth).reverse();
  const bids = (book?.levels?.[0] || []).slice(0, depth);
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
  const plainOrders = orders;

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

      {/* market groups, like an exchange's top tabs */}
      {groupsShown.length > 1 && (
        <div className="flex gap-1 overflow-x-auto no-scrollbar">
          {favs.length > 0 && (
            <div className="flex gap-1 pr-1 mr-0.5 border-r border-emerald-900/70">
              {favs.slice(0, 6).map((c) => {
                const m = markets.find((x) => x.coin === c);
                return m ? (
                  <button key={c} type="button" onClick={() => pickMarket(m)} className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-black ${coin === c ? "bg-amber-400 text-black" : "bg-[#08130e] text-amber-100/85 border border-emerald-900/70"}`}>
                    {m.ticker} <span className={coin === c ? "" : m.chg24 >= 0 ? "text-emerald-400" : "text-red-400"}>{pct(m.chg24, 1)}</span>
                  </button>
                ) : null;
              })}
            </div>
          )}
          {groupsShown.map(([g, label]) => (
            <button
              key={g}
              type="button"
              data-group-tab=""
              onClick={() => {
                const best = markets.find((m) => m.coin === GROUP_FIRST[g]) || markets.find((m) => m.group === g);
                if (best && market?.group !== g) pickMarket(best);
                setPick(true);
              }}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black ${market?.group === g ? "bg-emerald-500 text-black" : "bg-[#08130e] text-emerald-200/75 border border-emerald-900/70 hover:text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* market header */}
      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-2.5 sm:p-3 flex flex-col lg:flex-row lg:items-center gap-2 sm:gap-3">
        <div className="relative flex items-center gap-2" ref={pickRef}>
          <button type="button" onClick={() => setPick((v) => !v)} className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 hover:border-emerald-400/60 rounded-xl px-3 py-2">
            <span className="font-black text-white text-lg">{tk(coin)}-USD</span>
            {market?.name ? <span className="text-xs font-bold text-emerald-200/60 hidden sm:inline">{market.name}</span> : null}
            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">{market ? `${market.maxLeverage}×` : "PERP"}</span>
            <Search className="w-4 h-4 text-emerald-300" />
          </button>
          <button type="button" onClick={() => toggleFav(coin)} title={favs.includes(coin) ? "Remove from favourites" : "Add to favourites"} className="p-1.5">
            <Star className={`w-4 h-4 ${favs.includes(coin) ? "text-amber-300 fill-amber-300" : "text-emerald-200/40"}`} />
          </button>
          {pick && <MarketPicker markets={markets} coin={coin} onPick={pickMarket} favs={favs} toggleFav={toggleFav} onClose={() => setPick(false)} rate={rate} />}
        </div>
        {market ? (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 flex-1">
            <Stat label="Mark price" value={px(market.mark)} sub={rate > 0 ? inr(market.mark, rate, market.mark * rate < 100 ? 2 : 0) : undefined} cls={market.chg24 >= 0 ? "text-emerald-400" : "text-red-400"} />
            <Stat label="24h change" value={pct(market.chg24)} cls={market.chg24 >= 0 ? "text-emerald-400" : "text-red-400"} />
            <Stat label="24h volume" value={usd(market.vol24)} hideOnPhone />
            <Stat label="Open interest" value={usd(market.oiUsd)} hideOnPhone />
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wide font-bold text-emerald-200/50 truncate">Funding / hour</p>
              <p className={`font-black text-[13px] truncate ${market.funding >= 0 ? "text-amber-300" : "text-sky-300"}`}>{(market.funding * 100).toFixed(4)}%</p>
              <p className="text-[10px] text-emerald-100/45 truncate">
                in <FundingCountdown /> · {market.funding >= 0 ? "longs pay" : "shorts pay"}
              </p>
            </div>
            <Stat label="Oracle price" value={px(market.oracle)} sub={`${(market.funding * 100 * 24 * 365).toFixed(1)}% a year funding`} hideOnPhone />
          </div>
        ) : (
          <p className="text-xs text-emerald-200/50">{mErr || "Loading Hyperliquid markets…"}</p>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_330px] gap-3">
        {/* chart */}
        <div className="space-y-3 min-w-0">
          <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-2">
            <div className="flex gap-1 mb-2 overflow-x-auto no-scrollbar">
              {Object.keys(HL_INTERVALS).map((i) => (
                <button key={i} type="button" onClick={() => setIntervalId(i)} className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-black ${interval === i ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white bg-[#040a07] border border-emerald-900/70"}`}>
                  {i}
                </button>
              ))}
            </div>
            <AnalyzerChart candles={candles} loading={loading} intervalSec={HL_INTERVALS[interval]} height={phone ? 300 : 420} storageKey={`lab:hl:${coin}`} title={`${tk(coin)}-USD${market?.name ? ` (${market.name})` : ""} · Hyperliquid`} emptyText="Loading Hyperliquid candles…" />
          </div>
        </div>

        {/* account + order box */}
        <div className="space-y-3">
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
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Equity" value={usd(equity)} sub={rate > 0 && equity > 0 ? inr(equity, rate) : undefined} />
                  <Stat label="Available" value={usd(freeHere)} sub={split ? `${POOL_LABEL[market?.dex || ""]} balance` : undefined} />
                  <Stat label="Unrealised P&L" value={positions.length ? signedUsd(upnl) : "—"} cls={upnl > 0 ? "text-emerald-400" : upnl < 0 ? "text-red-400" : "text-white"} sub={`Margin used ${usd(marginUsed)}`} />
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
                    <ArrowDownToLine className="w-3.5 h-3.5" /> Deposit
                  </button>
                  <button type="button" disabled={!hasFunds} onClick={() => { setMoneyBox(moneyBox === "withdraw" ? "" : "withdraw"); setAmt(""); }} className="inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-900/70 rounded-lg py-1.5 text-xs font-black text-emerald-200 disabled:opacity-40">
                    <ArrowUpFromLine className="w-3.5 h-3.5" /> Withdraw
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
                      {ready.feeOn ? ` and CreateCrypto's ${HL_FEE_PCT}% fee` : ""}. {ready.feeOn ? "Two signatures, no gas." : "One signature, no gas."}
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

          {/* order form: in the column on wide screens, a bottom sheet on phones and tablets */}
          {sheet && <div className="fixed inset-0 z-[65] bg-black/60 xl:hidden" onClick={() => setSheet(false)} />}
          <div
            className={`${sheet ? "fixed inset-x-0 bottom-0 z-[70] max-h-[88vh] overflow-y-auto rounded-t-2xl border-t border-emerald-500/40 shadow-2xl pb-[max(12px,env(safe-area-inset-bottom))]" : "hidden"} xl:static xl:block xl:max-h-none xl:overflow-visible xl:rounded-2xl xl:border xl:border-emerald-900/70 xl:shadow-none xl:z-auto xl:pb-3 bg-[#08130e] p-3 space-y-2.5`}
          >
            <div className="flex items-center justify-between xl:hidden">
              <p className="font-black text-white text-sm">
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
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#040a07] rounded-xl">
              {[["long", "Long"], ["short", "Short"]].map(([id, label]) => (
                <button key={id} type="button" onClick={() => setSide(id)} className="py-2 rounded-lg text-sm font-black" style={side === id ? { background: id === "long" ? LONG : SHORT, color: "#fff" } : { color: "rgba(255,255,255,0.55)" }}>
                  {label}
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              {[["market", "Market"], ["limit", "Limit"]].map(([id, label]) => (
                <button key={id} type="button" onClick={() => setKind(id)} className={`flex-1 py-1 rounded-lg text-xs font-black ${kind === id ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/50" : "text-emerald-200/60 border border-emerald-900/70"}`}>
                  {label}
                </button>
              ))}
              {!market?.onlyIsolated && (
                <button type="button" onClick={() => setCross((c) => !c)} title="Cross uses your whole account as margin; isolated risks only this position's margin" className="px-2 py-1 rounded-lg text-xs font-black text-emerald-200/80 border border-emerald-900/70">
                  {cross ? "Cross" : "Isolated"}
                </button>
              )}
            </div>
            {kind === "limit" && (
              <label className="block">
                <span className="text-[10.5px] font-bold text-emerald-200/55">Limit price (USD)</span>
                <input value={limitPx} onChange={(e) => setLimitPx(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={mid ? String(Number(mid.toPrecision(5))) : ""} className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-2 text-sm text-white font-mono outline-none" />
              </label>
            )}
            <label className="block">
              <span className="flex justify-between text-[10.5px] font-bold text-emerald-200/55">
                <span>Position size (USD)</span>
                {rate > 0 && notional > 0 && <span className="text-emerald-200/45">{inr(notional, rate)}</span>}
              </span>
              <input value={sizeUsd} onChange={(e) => setSizeUsd(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder={`min ${MIN_ORDER_USD}`} className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-2 text-sm text-white font-mono outline-none" />
            </label>
            {wallet && hasFunds && (
              <div className="flex gap-1">
                {[25, 50, 75, 100].map((p) => (
                  <button key={p} type="button" onClick={() => setSizeUsd(String(Math.floor(buyingPower * (p / 100) * 0.98)))} className="flex-1 py-1 rounded-md text-[11px] font-black text-emerald-200/70 border border-emerald-900/70 hover:text-white">
                    {p}%
                  </button>
                ))}
              </div>
            )}
            <div>
              <div className="flex justify-between text-[10.5px] font-bold text-emerald-200/55">
                <span>Leverage</span>
                <span className={lev > 10 ? "text-amber-300" : "text-white"}>{lev}×</span>
              </div>
              <input type="range" min={1} max={market?.maxLeverage || 20} value={lev} onChange={(e) => setLev(Number(e.target.value))} className="w-full accent-emerald-500" />
              <div className="flex gap-1">
                {[1, 2, 3, 5, 10, 20].filter((l) => l <= (market?.maxLeverage || 20)).map((l) => (
                  <button key={l} type="button" onClick={() => setLev(l)} className={`flex-1 py-0.5 rounded text-[10.5px] font-black ${lev === l ? "bg-emerald-500/20 text-emerald-200" : "text-emerald-200/55"}`}>
                    {l}×
                  </button>
                ))}
              </div>
              {lev > 10 && <p className="text-[10.5px] text-amber-300">High leverage: a {(100 / lev).toFixed(1)}% move against you can liquidate this position.</p>}
            </div>
            <label className="flex items-center gap-2 text-[11.5px] font-black text-white cursor-pointer select-none">
              <input type="checkbox" checked={tpslOn} onChange={(e) => setTpslOn(e.target.checked)} className="accent-emerald-500" />
              Take profit / Stop loss
            </label>
            {tpslOn && <TpslInputs isLong={isLong} entry={entry} size={sizeCoin} margin={margin} tp={tpPx} setTp={setTpPx} sl={slPx} setSl={setSlPx} />}
            <div className="text-[11.5px] space-y-1 bg-[#040a07] border border-emerald-900/60 rounded-lg p-2">
              <div className="flex justify-between"><span className="text-emerald-200/55">{kind === "market" ? "Est. entry" : "Entry"}</span><b className="font-mono text-white">{px(entry)}</b></div>
              <div className="flex justify-between"><span className="text-emerald-200/55">Size</span><b className="font-mono text-white">{sizeCoin ? `${sizeCoin} ${tk(coin)}` : "—"}</b></div>
              <div className="flex justify-between"><span className="text-emerald-200/55">Margin</span><b className="font-mono text-white">{margin ? `${usd(margin)}${rate > 0 ? ` · ${inr(margin, rate)}` : ""}` : "—"}</b></div>
              <div className="flex justify-between">
                <span className="text-emerald-200/55">{cross ? "Liq. price (if isolated)" : "Liquidation price"}</span>
                <b className="font-mono" style={{ color: SHORT }}>{sizeCoin && liq ? px(liq) : "—"}</b>
              </div>
              <div className="flex justify-between"><span className="text-emerald-200/55">Fees ({feeRate.toFixed(3)}%)</span><b className="font-mono text-white">{fees ? usd(fees, 3) : "—"}</b></div>
            </div>
            {(sizeErr || tpslErr) && <p className="text-[11px] text-red-300">{sizeErr || tpslErr}</p>}
            <button
              type="button"
              disabled={wallet && hasFunds && tradeReady ? !canSubmit : false}
              onClick={orderButton}
              className="w-full py-2.5 rounded-xl text-sm font-black text-white disabled:opacity-40"
              style={{ background: sideColor }}
            >
              {!wallet ? "Connect a wallet to trade" : !hasFunds ? "Deposit USDC to trade" : !tradeReady ? "Enable trading first" : `${isLong ? "Long" : "Short"} ${tk(coin)}`}
            </button>
            {msg && sheet && (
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
            <div className="flex gap-1 overflow-x-auto no-scrollbar">
              {[
                ["positions", `Positions${positions.length ? ` (${positions.length})` : ""}`],
                ["orders", `Open orders${orders.length ? ` (${orders.length})` : ""}`],
                ["history", "Trade history"],
              ].map(([id, label]) => (
                <button key={id} type="button" onClick={() => setTab(id)} className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-black ${tab === id ? "bg-emerald-500 text-black" : "text-emerald-200/70 border border-emerald-900/70"}`}>
                  {label}
                </button>
              ))}
            </div>
            {tab === "positions" && positions.length > 0 && (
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

          {tab === "positions" &&
            (positions.length ? (
              <div className="space-y-2">
                {positions.map((p) => {
                  const szi = Number(p.szi), long = szi > 0;
                  const m = markets.find((x) => x.coin === p.coin);
                  const pnl = Number(p.unrealizedPnl), roe = Number(p.returnOnEquity) * 100;
                  const { tp: tpO, sl: slO } = tpslOf(p.coin);
                  return (
                    <div key={p.coin} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <button type="button" onClick={() => m && pickMarket(m)} className="font-black text-white text-sm text-left">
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
                        <button type="button" disabled={Boolean(busy)} onClick={() => closePos(p)} className="px-3 py-1 rounded-lg bg-[#08130e] border border-emerald-900/70 text-white font-black text-[11px] disabled:opacity-40">
                          {busy === `close:${p.coin}` ? <Loader2 className="w-3 h-3 animate-spin" /> : "Close at market"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11.5px] text-emerald-100/50">No open positions.</p>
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
                        <td className="py-1.5 font-black text-white">{tk(o.coin)}</td>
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
            (fills == null ? (
              <p className="text-[11.5px] text-emerald-100/50">Loading your trades from Hyperliquid…</p>
            ) : fills.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-[11.5px] min-w-[640px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase text-emerald-200/50"><th className="py-1">Time</th><th>Market</th><th>Trade</th><th>Price</th><th>Size</th><th>Value</th><th>Fee</th><th className="text-right">Closed P&L</th></tr>
                  </thead>
                  <tbody>
                    {fills.map((f) => {
                      const cp = Number(f.closedPnl);
                      return (
                        <tr key={`${f.tid}-${f.oid}`} className="border-t border-emerald-950">
                          <td className="py-1.5 text-white/60">{new Date(f.time).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                          <td className="font-black text-white">{tk(f.coin)}</td>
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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3">
          <p className="font-black text-white text-sm mb-2">Order book</p>
          <div className="grid grid-cols-3 text-[10px] font-bold text-emerald-200/45 mb-1">
            <span>Price</span>
            <span className="text-right">Size ({tk(coin)})</span>
            <span className="text-right">Total</span>
          </div>
          {asks.map((l, i) => (
            <button type="button" key={`a${i}`} onClick={() => { setKind("limit"); setLimitPx(String(Number(l.px))); }} title="Use this price for a limit order" className="relative w-full grid grid-cols-3 text-[11px] font-mono py-[1px] text-left hover:bg-white/5">
              <span className="absolute inset-y-0 right-0 bg-red-500/10" style={{ width: `${((Number(l.sz) * Number(l.px)) / maxLvl) * 100}%` }} />
              <span className="relative" style={{ color: SHORT }}>{px(Number(l.px))}</span>
              <span className="relative text-right text-white/80">{Number(l.sz)}</span>
              <span className="relative text-right text-white/50">{usd(Number(l.sz) * Number(l.px), 0)}</span>
            </button>
          ))}
          <div className="text-[11px] font-black text-center text-white my-1">{mid ? `${px(mid)} · spread ${bestAsk && bestBid ? (((bestAsk - bestBid) / mid) * 100).toFixed(3) : "—"}%` : "Loading book…"}</div>
          {bids.map((l, i) => (
            <button type="button" key={`b${i}`} onClick={() => { setKind("limit"); setLimitPx(String(Number(l.px))); }} title="Use this price for a limit order" className="relative w-full grid grid-cols-3 text-[11px] font-mono py-[1px] text-left hover:bg-white/5">
              <span className="absolute inset-y-0 right-0 bg-emerald-500/10" style={{ width: `${((Number(l.sz) * Number(l.px)) / maxLvl) * 100}%` }} />
              <span className="relative" style={{ color: LONG }}>{px(Number(l.px))}</span>
              <span className="relative text-right text-white/80">{Number(l.sz)}</span>
              <span className="relative text-right text-white/50">{usd(Number(l.sz) * Number(l.px), 0)}</span>
            </button>
          ))}
        </div>

        <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3">
          <p className="font-black text-white text-sm mb-2 flex items-center gap-2">
            Recent trades <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          </p>
          <div className="grid grid-cols-3 text-[10px] font-bold text-emerald-200/45 mb-1">
            <span>Price</span>
            <span className="text-right">Size ({tk(coin)})</span>
            <span className="text-right">Time</span>
          </div>
          <div className="max-h-[21rem] overflow-y-auto">
            {trades.length ? (
              trades.slice(0, phone ? 15 : 22).map((t) => (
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
        </div>
      </div>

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
            Fees: Hyperliquid {+(HL_TAKER_PCT * (market?.feeMult || 1)).toFixed(4)}% (market) / {+(HL_MAKER_PCT * (market?.feeMult || 1)).toFixed(4)}% (limit) for this market{HL_FEE_ON ? ` + CreateCrypto ${HL_FEE_PCT}%` : ""} of the position size, per trade.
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
                ["Order", review.kind === "market" ? "Market (fills now, max 2% from the mid price)" : `Limit at ${px(review.entry)}`],
                ["Size", `${review.sizeCoin} ${tk(review.coin)} ≈ ${usd(review.notional)}${rate > 0 ? ` (${inr(review.notional, rate)})` : ""}`],
                ["Leverage", `${review.lev}× ${review.cross ? "cross" : "isolated"}`],
                ["Margin", usd(review.margin)],
                [review.cross ? "Liq. price (if isolated)" : "Liquidation price", review.liq ? px(review.liq) : "—"],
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
