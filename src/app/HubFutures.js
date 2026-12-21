"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Wallet, ShieldAlert, Zap, ArrowDownToLine, ArrowUpFromLine, X, Check, Loader2, Info, LogOut } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import { formatExactPrice } from "./chartHelpers";
import { evmWallets, evmConnect, ensureChain } from "./lifi";
import {
  HL_WS, HL_FEE_ON, HL_FEE_PCT, HL_TAKER_PCT, HL_MAKER_PCT, HL_INTERVALS, MIN_DEPOSIT, MIN_ORDER_USD, ARB_CHAIN,
  hlMarkets, hlCandles, hlBook, hlAccount, hlOpenOrders, savedAgent, forgetAgent, agentActive, enableAgent,
  builderReady, builderApproved, approveBuilder, withdrawUsdc, setLeverage, placeOrder, marketPrice, cancelOrder,
  estLiqPrice, arbUsdcBalance, depositTx, roundSz, plainHl,
} from "./hyperliquid";

// Futures (perpetuals) through Hyperliquid, from the visitor's own wallet. Every figure is Hyperliquid's own:
// prices, candles, order book, funding, open interest, positions and liquidation prices.
const LONG = "#16c784", SHORT = "#ea3943";
const usd = (n, d = 2) => (n == null || !Number.isFinite(n) ? "—" : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e4 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(d)}`);
const pct = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`);
const px = (v) => (v > 0 ? formatExactPrice(v) : "—");
const WALLET_KEY = "pr_hl_wallet_v1";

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

function Stat({ label, value, sub, cls = "text-white" }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide font-bold text-emerald-200/50 truncate">{label}</p>
      <p className={`font-black text-[13px] truncate ${cls}`}>{value}</p>
      {sub && <p className="text-[10px] text-emerald-100/45 truncate">{sub}</p>}
    </div>
  );
}

export default function HubFutures() {
  const [markets, setMarkets] = useState([]);
  const [mErr, setMErr] = useState("");
  const [coin, setCoin] = useState("BTC");
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(false);
  const [interval, setIntervalId] = useState("15m");
  const [book, setBook] = useState(null);

  // wallet + account
  const [wallets, setWallets] = useState([]);
  const [wallet, setWallet] = useState(null); // { name, provider, user }
  const [acct, setAcct] = useState(null);
  const [orders, setOrders] = useState([]);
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
  const [review, setReview] = useState(null);
  const [agree, setAgree] = useState(false);
  const levSet = useRef({});

  // deposit / withdraw
  const [moneyBox, setMoneyBox] = useState(""); // "deposit" | "withdraw"
  const [amt, setAmt] = useState("");
  const [arbBal, setArbBal] = useState(null);

  const market = useMemo(() => markets.find((m) => m.coin === coin) || null, [markets, coin]);
  const { candles, loading } = useHlCandles(coin, interval);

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
    const [a, o] = await Promise.all([hlAccount(wallet.user).catch(() => null), hlOpenOrders(wallet.user).catch(() => null)]);
    if (a) setAcct(a);
    if (Array.isArray(o)) setOrders(o);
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
    setWallet(null);
    setAcct(null);
    setOrders([]);
    setReady({ agent: false, feeOn: false, feeOk: false, checked: false });
    try {
      localStorage.removeItem(WALLET_KEY);
    } catch {}
  };

  const equity = Number(acct?.marginSummary?.accountValue || 0);
  const withdrawable = Number(acct?.withdrawable || 0);
  const marginUsed = Number(acct?.marginSummary?.totalMarginUsed || 0);
  const positions = (acct?.assetPositions || []).map((p) => p.position).filter((p) => p && Number(p.szi) !== 0);
  const hasFunds = equity >= 1; // Hyperliquid refuses actions from accounts that never deposited; dust (<$1) counts as empty
  const tradeReady = ready.agent && (!ready.feeOn || ready.feeOk);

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
  const entry = kind === "limit" ? Number(limitPx) || 0 : isLong ? bestAsk || mid : bestBid || mid;
  const notional = Number(sizeUsd) || 0;
  const sizeCoin = market && entry > 0 ? roundSz(notional / entry, market.szDecimals) : 0;
  const realNotional = sizeCoin * entry;
  const margin = lev > 0 ? realNotional / lev : 0;
  const liq = market ? estLiqPrice({ price: entry, isLong, leverage: lev, maxLeverage: market.maxLeverage }) : null;
  const feeRate = (kind === "market" ? HL_TAKER_PCT : HL_MAKER_PCT) + (ready.feeOn && ready.feeOk ? HL_FEE_PCT : 0);
  const fees = (realNotional * feeRate) / 100;
  const buyingPower = withdrawable * lev;
  const sizeErr =
    !notional ? "" : realNotional < MIN_ORDER_USD ? `Minimum order is $${MIN_ORDER_USD}.` : wallet && hasFunds && margin > withdrawable + 1e-9 ? "Not enough margin: lower the size or raise leverage, or deposit more." : "";
  const canSubmit = wallet && hasFunds && tradeReady && market && entry > 0 && sizeCoin > 0 && !sizeErr && !busy;

  const openReview = () => {
    setAgree(false);
    setReview({ coin, isLong, kind, entry, sizeCoin, notional: realNotional, margin, lev, cross, liq, fees, feeRate });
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
      const st = await placeOrder(wallet.user, { market, isBuy: review.isLong, size: review.sizeCoin, price, tif: review.kind === "market" ? "Ioc" : "Gtc", withFee: ready.feeOn && ready.feeOk });
      const text = st.filled
        ? `${review.isLong ? "Long" : "Short"} opened: ${st.filled.totalSz} ${coin} at ${px(Number(st.filled.avgPx))}.`
        : st.resting
          ? `Limit order placed at ${px(review.entry)}. It fills if the price gets there.`
          : "Order sent.";
      setMsg({ ok: true, text });
      setReview(null);
      setSizeUsd("");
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
    if (!window.confirm(`Close your ${szi > 0 ? "long" : "short"} ${Math.abs(szi)} ${p.coin} at the market price?`)) return;
    setBusy(`close:${p.coin}`);
    setMsg(null);
    try {
      const isBuy = szi < 0;
      const st = await placeOrder(wallet.user, { market: m, isBuy, size: Math.abs(szi), price: marketPrice(m.mid || m.mark, isBuy, 3), reduceOnly: true, tif: "Ioc", withFee: ready.feeOn && ready.feeOk });
      setMsg({ ok: true, text: st.filled ? `Closed ${st.filled.totalSz} ${p.coin} at ${px(Number(st.filled.avgPx))}.` : "Close order sent." });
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

  const list = useMemo(() => {
    const s = q.trim().toUpperCase();
    return (s ? markets.filter((m) => m.coin.toUpperCase().includes(s)) : markets).slice(0, 80);
  }, [markets, q]);

  const asks = (book?.levels?.[1] || []).slice(0, 9).reverse();
  const bids = (book?.levels?.[0] || []).slice(0, 9);
  const maxLvl = Math.max(1, ...[...asks, ...bids].map((l) => Number(l.sz) * Number(l.px)));
  const sideColor = isLong ? LONG : SHORT;

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2 text-[11.5px] text-amber-100/90">
        <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
        <span>
          Futures with leverage are high risk: a small move against you can wipe out your whole margin. Trades run on Hyperliquid from your own wallet;
          pump.royal never holds your funds. Not available where Hyperliquid restricts access (e.g. the USA). Not financial advice.
        </span>
      </div>

      {/* market header */}
      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative">
          <button type="button" onClick={() => setPick((v) => !v)} className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 hover:border-emerald-400/60 rounded-xl px-3 py-2">
            <span className="font-black text-white text-lg">{coin}-USD</span>
            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">{market ? `${market.maxLeverage}×` : "PERP"}</span>
            <Search className="w-4 h-4 text-emerald-300" />
          </button>
          {pick && (
            <div className="absolute z-30 mt-1 w-[min(92vw,420px)] bg-[#040a07] border border-emerald-500/40 rounded-xl shadow-2xl p-2">
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets (BTC, SOL, HYPE…)" className="w-full bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-2 text-xs text-white outline-none mb-1.5" />
              <div className="max-h-80 overflow-y-auto">
                {list.map((m) => (
                  <button
                    key={m.coin}
                    type="button"
                    onClick={() => {
                      setCoin(m.coin);
                      setPick(false);
                      setQ("");
                      setLimitPx("");
                    }}
                    className={`w-full grid grid-cols-[1fr_auto_auto] gap-3 items-center px-2 py-1.5 rounded-lg text-left text-xs hover:bg-emerald-500/10 ${m.coin === coin ? "bg-emerald-500/10" : ""}`}
                  >
                    <span className="font-black text-white">
                      {m.coin} <span className="text-emerald-200/45 font-bold">{m.maxLeverage}×</span>
                    </span>
                    <span className="font-mono text-white/85">{px(m.mark)}</span>
                    <span className={`font-black w-16 text-right ${m.chg24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(m.chg24)}</span>
                  </button>
                ))}
                {!list.length && <p className="text-xs text-emerald-200/50 p-2">{markets.length ? "No market matches." : "Loading markets…"}</p>}
              </div>
            </div>
          )}
        </div>
        {market ? (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 flex-1">
            <Stat label="Mark price" value={px(market.mark)} cls={market.chg24 >= 0 ? "text-emerald-400" : "text-red-400"} />
            <Stat label="24h change" value={pct(market.chg24)} cls={market.chg24 >= 0 ? "text-emerald-400" : "text-red-400"} />
            <Stat label="24h volume" value={usd(market.vol24)} />
            <Stat label="Open interest" value={usd(market.oiUsd)} />
            <Stat label="Funding / hour" value={`${(market.funding * 100).toFixed(4)}%`} sub={`${(market.funding * 100 * 24 * 365).toFixed(1)}% a year · ${market.funding >= 0 ? "longs pay" : "shorts pay"}`} cls={market.funding >= 0 ? "text-amber-300" : "text-sky-300"} />
            <Stat label="Oracle price" value={px(market.oracle)} />
          </div>
        ) : (
          <p className="text-xs text-emerald-200/50">{mErr || "Loading Hyperliquid markets…"}</p>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_330px] gap-3">
        {/* chart + book */}
        <div className="space-y-3 min-w-0">
          <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-2">
            <div className="flex gap-1 mb-2">
              {Object.keys(HL_INTERVALS).map((i) => (
                <button key={i} type="button" onClick={() => setIntervalId(i)} className={`px-2.5 py-1 rounded-lg text-xs font-black ${interval === i ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white bg-[#040a07] border border-emerald-900/70"}`}>
                  {i}
                </button>
              ))}
            </div>
            <AnalyzerChart candles={candles} loading={loading} intervalSec={HL_INTERVALS[interval]} storageKey={`lab:hl:${coin}`} title={`${coin}-USD · Hyperliquid`} emptyText="Loading Hyperliquid candles…" />
          </div>

        </div>

        {/* order box + account */}
        <div className="space-y-3">
          <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 space-y-2.5">
            {!wallet ? (
              <>
                <p className="font-black text-white text-sm flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-emerald-300" /> Connect an EVM wallet
                </p>
                {wallets.length ? (
                  <div className="grid gap-1.5">
                    {wallets.map((w) => (
                      <button key={w.name} type="button" onClick={() => connect(w)} className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 hover:border-emerald-400/60 rounded-lg px-3 py-2 text-xs font-black text-white">
                        {w.icon ? <img src={w.icon} alt="" className="w-5 h-5 rounded" /> : <Wallet className="w-4 h-4" />} {w.name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11.5px] text-emerald-100/55">No EVM wallet found in this browser. Install MetaMask or open the site in Phantom's / Trust's in-app browser.</p>
                )}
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
                  <Stat label="Equity" value={usd(equity)} />
                  <Stat label="Available" value={usd(withdrawable)} />
                  <Stat label="Margin used" value={usd(marginUsed)} />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" onClick={() => { setMoneyBox(moneyBox === "deposit" ? "" : "deposit"); setAmt(""); }} className="inline-flex items-center justify-center gap-1 bg-emerald-500/15 border border-emerald-500/40 rounded-lg py-1.5 text-xs font-black text-emerald-200">
                    <ArrowDownToLine className="w-3.5 h-3.5" /> Deposit
                  </button>
                  <button type="button" disabled={!hasFunds} onClick={() => { setMoneyBox(moneyBox === "withdraw" ? "" : "withdraw"); setAmt(""); }} className="inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-900/70 rounded-lg py-1.5 text-xs font-black text-emerald-200 disabled:opacity-40">
                    <ArrowUpFromLine className="w-3.5 h-3.5" /> Withdraw
                  </button>
                </div>
                {moneyBox && (
                  <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 space-y-1.5">
                    <p className="text-[11px] text-emerald-100/60">
                      {moneyBox === "deposit"
                        ? `Sends USDC from your wallet on Arbitrum to Hyperliquid (minimum ${MIN_DEPOSIT} USDC; smaller deposits are lost). Your wallet: ${arbBal == null ? "checking…" : `${arbBal.toFixed(2)} USDC`}.`
                        : `Sends USDC from Hyperliquid to this wallet on Arbitrum. Hyperliquid charges 1 USDC. Available: ${withdrawable.toFixed(2)} USDC.`}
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
                      {ready.feeOn ? ` and pump.royal's ${HL_FEE_PCT}% fee` : ""}. {ready.feeOn ? "Two signatures, no gas." : "One signature, no gas."}
                    </p>
                    <button type="button" disabled={busy === "enable"} onClick={enable} className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black rounded-lg py-2 text-xs font-black disabled:opacity-50">
                      {busy === "enable" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />} Enable trading
                    </button>
                  </div>
                )}
                {wallet && acct && !hasFunds && <p className="text-[11.5px] text-emerald-100/60">Deposit USDC to start trading futures.</p>}
              </>
            )}

            {/* order form */}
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
              <span className="text-[10.5px] font-bold text-emerald-200/55">Position size (USD)</span>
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
              {lev > 10 && <p className="text-[10.5px] text-amber-300">High leverage: a {(100 / lev).toFixed(1)}% move against you can liquidate this position.</p>}
            </div>
            <div className="text-[11.5px] space-y-1 bg-[#040a07] border border-emerald-900/60 rounded-lg p-2">
              <div className="flex justify-between"><span className="text-emerald-200/55">{kind === "market" ? "Est. entry" : "Entry"}</span><b className="font-mono text-white">{px(entry)}</b></div>
              <div className="flex justify-between"><span className="text-emerald-200/55">Size</span><b className="font-mono text-white">{sizeCoin ? `${sizeCoin} ${coin}` : "—"}</b></div>
              <div className="flex justify-between"><span className="text-emerald-200/55">Margin</span><b className="font-mono text-white">{margin ? usd(margin) : "—"}</b></div>
              <div className="flex justify-between">
                <span className="text-emerald-200/55">{cross ? "Liq. price (if isolated)" : "Liquidation price"}</span>
                <b className="font-mono" style={{ color: SHORT }}>{sizeCoin && liq ? px(liq) : "—"}</b>
              </div>
              <div className="flex justify-between"><span className="text-emerald-200/55">Fees ({feeRate.toFixed(3)}%)</span><b className="font-mono text-white">{fees ? usd(fees, 3) : "—"}</b></div>
            </div>
            {sizeErr && <p className="text-[11px] text-red-300">{sizeErr}</p>}
            <button
              type="button"
              disabled={!canSubmit}
              onClick={openReview}
              className="w-full py-2.5 rounded-xl text-sm font-black text-white disabled:opacity-40"
              style={{ background: sideColor }}
            >
              {!wallet ? "Connect a wallet to trade" : !hasFunds ? "Deposit USDC to trade" : !tradeReady ? "Enable trading first" : `${isLong ? "Long" : "Short"} ${coin}`}
            </button>
            {msg && (
              <div className={`flex items-start gap-1.5 text-[11.5px] rounded-lg px-2.5 py-2 ${msg.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-red-500/10 text-red-200"}`}>
                {msg.ok ? <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" /> : <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />} {msg.text}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3">
          <p className="font-black text-white text-sm mb-2">Order book</p>
          <div className="grid grid-cols-3 text-[10px] font-bold text-emerald-200/45 mb-1">
            <span>Price</span>
            <span className="text-right">Size ({coin})</span>
            <span className="text-right">Total</span>
          </div>
          {asks.map((l, i) => (
            <div key={`a${i}`} className="relative grid grid-cols-3 text-[11px] font-mono py-[1px]">
              <span className="absolute inset-y-0 right-0 bg-red-500/10" style={{ width: `${((Number(l.sz) * Number(l.px)) / maxLvl) * 100}%` }} />
              <span className="relative" style={{ color: SHORT }}>{px(Number(l.px))}</span>
              <span className="relative text-right text-white/80">{Number(l.sz)}</span>
              <span className="relative text-right text-white/50">{usd(Number(l.sz) * Number(l.px), 0)}</span>
            </div>
          ))}
          <div className="text-[11px] font-black text-center text-white my-1">{mid ? `${px(mid)} · spread ${bestAsk && bestBid ? (((bestAsk - bestBid) / mid) * 100).toFixed(3) : "—"}%` : "Loading book…"}</div>
          {bids.map((l, i) => (
            <div key={`b${i}`} className="relative grid grid-cols-3 text-[11px] font-mono py-[1px]">
              <span className="absolute inset-y-0 right-0 bg-emerald-500/10" style={{ width: `${((Number(l.sz) * Number(l.px)) / maxLvl) * 100}%` }} />
              <span className="relative" style={{ color: LONG }}>{px(Number(l.px))}</span>
              <span className="relative text-right text-white/80">{Number(l.sz)}</span>
              <span className="relative text-right text-white/50">{usd(Number(l.sz) * Number(l.px), 0)}</span>
            </div>
          ))}
        </div>

        <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 space-y-2">
          <p className="font-black text-white text-sm">How futures work here</p>
          <ul className="text-[11.5px] text-emerald-100/65 space-y-1.5 list-disc pl-4">
            <li>Connect an EVM wallet (MetaMask, Phantom, Trust…) and deposit USDC from Arbitrum.</li>
            <li>Long = you profit if the price rises; Short = you profit if it falls.</li>
            <li>Leverage multiplies both gains and losses. At the liquidation price your margin is gone.</li>
            <li>Funding is paid every hour between longs and shorts (shown above).</li>
            <li>
              Fees: Hyperliquid {HL_TAKER_PCT}% (market) / {HL_MAKER_PCT}% (limit){HL_FEE_ON ? ` + pump.royal ${HL_FEE_PCT}%` : ""} of the position size, per trade.
            </li>
          </ul>
        </div>
      </div>

      {/* positions + orders */}
      {wallet && (
        <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 space-y-3 overflow-x-auto">
          <p className="font-black text-white text-sm">Your positions</p>
          {positions.length ? (
            <table className="w-full text-[11.5px] min-w-[720px]">
              <thead>
                <tr className="text-left text-[10px] uppercase text-emerald-200/50">
                  <th className="py-1">Market</th><th>Size</th><th>Entry</th><th>Mark</th><th>Liq. price</th><th>Margin</th><th>PnL</th><th />
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => {
                  const szi = Number(p.szi), long = szi > 0;
                  const m = markets.find((x) => x.coin === p.coin);
                  const pnl = Number(p.unrealizedPnl), roe = Number(p.returnOnEquity) * 100;
                  return (
                    <tr key={p.coin} className="border-t border-emerald-950">
                      <td className="py-1.5 font-black text-white">
                        {p.coin} <span style={{ color: long ? LONG : SHORT }}>{long ? "Long" : "Short"} {p.leverage?.value}×</span>
                        <span className="text-emerald-200/40 font-bold"> {p.leverage?.type === "cross" ? "cross" : "isolated"}</span>
                      </td>
                      <td className="font-mono text-white/85">{Math.abs(szi)} <span className="text-white/45">({usd(Number(p.positionValue))})</span></td>
                      <td className="font-mono text-white/85">{px(Number(p.entryPx))}</td>
                      <td className="font-mono text-white/85">{px(m?.mark)}</td>
                      <td className="font-mono" style={{ color: SHORT }}>{p.liquidationPx ? px(Number(p.liquidationPx)) : "—"}</td>
                      <td className="font-mono text-white/85">{usd(Number(p.marginUsed))}</td>
                      <td className="font-mono font-black" style={{ color: pnl >= 0 ? LONG : SHORT }}>{usd(pnl)} ({pct(roe, 1)})</td>
                      <td className="text-right">
                        <button type="button" disabled={Boolean(busy)} onClick={() => closePos(p)} className="px-2.5 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-white font-black text-[11px] disabled:opacity-40">
                          {busy === `close:${p.coin}` ? <Loader2 className="w-3 h-3 animate-spin" /> : "Close"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="text-[11.5px] text-emerald-100/50">No open positions.</p>
          )}
          {orders.length > 0 && (
            <>
              <p className="font-black text-white text-sm">Open orders</p>
              <table className="w-full text-[11.5px] min-w-[560px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase text-emerald-200/50"><th className="py-1">Market</th><th>Side</th><th>Price</th><th>Size</th><th>Type</th><th /></tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.oid} className="border-t border-emerald-950">
                      <td className="py-1.5 font-black text-white">{o.coin}</td>
                      <td style={{ color: o.side === "B" ? LONG : SHORT }} className="font-black">{o.side === "B" ? "Buy" : "Sell"}{o.reduceOnly ? " · close" : ""}</td>
                      <td className="font-mono text-white/85">{px(Number(o.limitPx))}</td>
                      <td className="font-mono text-white/85">{o.sz}</td>
                      <td className="text-white/60">{o.orderType || "Limit"}</td>
                      <td className="text-right">
                        <button type="button" disabled={Boolean(busy)} onClick={() => cancel(o)} className="px-2.5 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-white font-black text-[11px] disabled:opacity-40">
                          {busy === `cancel:${o.oid}` ? <Loader2 className="w-3 h-3 animate-spin" /> : "Cancel"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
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

      {/* review */}
      {review && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => !busy && setReview(null)}>
          <div className="w-full max-w-sm bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-black text-white">Review your {review.isLong ? "long" : "short"}</p>
              <button type="button" onClick={() => setReview(null)} className="text-emerald-200/60"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs space-y-1.5">
              {[
                ["Market", `${review.coin}-USD perpetual (Hyperliquid)`],
                ["Direction", review.isLong ? "Long (profit if price rises)" : "Short (profit if price falls)"],
                ["Order", review.kind === "market" ? "Market (fills now, max 2% from the mid price)" : `Limit at ${px(review.entry)}`],
                ["Size", `${review.sizeCoin} ${review.coin} ≈ ${usd(review.notional)}`],
                ["Leverage", `${review.lev}× ${review.cross ? "cross" : "isolated"}`],
                ["Margin", usd(review.margin)],
                [review.cross ? "Liq. price (if isolated)" : "Liquidation price", review.liq ? px(review.liq) : "—"],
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
