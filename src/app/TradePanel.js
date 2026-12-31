"use client";

import { currentRef } from "./referral";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Bot, Check, Copy, Loader2, ShieldCheck, Wallet, AlertTriangle, X, Clock } from "lucide-react";
import { UpiButton } from "./BuyWithUpi";
import { SOL_MINT, getQuote, executeTrade, tryOut, savedTrades, saveTrade, jupDecimals, sellRoute, NO_SELL_MSG, SITE_FEE_BPS } from "./jupiterSwap";
import TradeSuccess from "./TradeSuccess";
import ProfitLock from "./ProfitLock";
import { saleResult } from "./pnlLedger";
import { refLink } from "./referral";
import { placeLimitOrder, cancelLimitOrder, openLimitOrders, MIN_ORDER_USD } from "./jupiterLimit";
import { LivePrice, RobotChecks, fmtPrice, priceCheck, useDesk, useTick } from "./TradeDesk";
import { followTrade, forgetLimit, letGo, noteLimits, tradeResult, watchLimit } from "./tradeWatch";
import { askPermission } from "./PriceAlerts";
import { cv, cs, groupNum, priceWith, curRate, decimalsOf, curCode } from "./currency";

// Buy and sell any Solana coin from its page, laid out like an exchange order box: Buy/Sell,
// Market/Limit, price, amount, a % slider, total. Jupiter routes market trades (plus the site's
// 0.25% fee) and keeps limit orders in its on-chain limit-order program. The visitor's wallet signs
// everything, so trades appear in that wallet's activity and the coins in its balance.
//
// Protection, in layers, with the trade robot (api/tradeBot.js, tradeGuard.js) beside every step:
// (1) every order opens a review whose price is live up to the last tap: Jupiter is asked again every
//     2.5 seconds and the figures move with it; the robot checks the price against its own sources, the
//     scam check and that the coin can be sold again; risky orders need a tick;
// (2) on the tap the trade is re-priced for the wallet and stops if it got worse than what was on screen;
// (3) Solana test-runs the finished transaction: it must take and give what the screen said;
// (4) the wallet shows its own preview, with the live price still running behind it;
// (5) after signing, one last look: if the price ran away while the wallet was open, nothing is sent;
// (6) the robot follows the trade on Solana and shows the exact amounts that moved.
const LIVE_MS = 2500; // how often an open review asks Jupiter's price again
const BACK_MS = 10000; // how often it asks the way back too, which gives the real price between buying and selling
const OLD_MS = 8000; // a price older than this can't be confirmed
const SIGN_MS = 80000; // Solana forgets a transaction after about this long, so a later signature isn't sent
const SOL_KEEP = 0.01; // left in the wallet for network fees and the coin's token account
const MOVE_LIMIT = 1.5; // % worse than reviewed that stops a market trade for a new review

const fmt = (n, d = 6) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(2) + "B";
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(2) + "M";
  if (Math.abs(v) >= 1e3) return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return v.toLocaleString(undefined, { maximumSignificantDigits: d });
};
// Tiny prices with the zero count as a subscript: 0.0000036 -> 0.0₅36
const SUB = "₀₁₂₃₄₅₆₇₈₉";
const fmtP = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "—";
  if (v >= 0.001) return v.toLocaleString(undefined, { maximumSignificantDigits: 5 });
  const s = v.toFixed(20).split(".")[1];
  const z = s.match(/^0*/)[0].length;
  return `0.0${String(z).split("").map((c) => SUB[c]).join("")}${s.slice(z, z + 4).replace(/0+$/, "")}`;
};
// in the visitor's currency (currency.js); trades themselves are in SOL
const usd = (n) => (Number.isFinite(n) && n > 0 ? (cv(n) >= 0.01 ? `${cs()}${groupNum(cv(n), 0, 2)}` : `${cs()}${fmtP(cv(n))}`) : "—");
const toRaw = (ui, dec) => {
  const [i, f = ""] = String(ui).replace(/,/g, "").split(".");
  try {
    return BigInt((i || "0") + (f + "0".repeat(dec)).slice(0, dec));
  } catch {
    return 0n;
  }
};
const rawToUi = (raw, dec) => Number(raw) / 10 ** dec;
const clean = (v) => v.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
const dec9 = (n) => (Number.isFinite(n) && n > 0 ? n.toFixed(9).replace(/\.?0+$/, "") : "");
// an amount in the visitor's currency as it goes in a box: whole numbers from 100 up (or for yen, won…), else 2 decimals
const localBox = (v) => (Number.isFinite(v) && v > 0 ? (v >= 100 || !decimalsOf(curCode()) ? String(Math.round(v)) : v.toFixed(2).replace(/\.?0+$/, "")) : "");
// round amounts near $1, $5, $10 and $50 in the visitor's currency: ₹100 ₹500 ₹1,000 ₹5,000, €1 €5 €10 €50, ¥200 ¥1,000…
const nice = (usdV) => {
  const want = usdV * curRate();
  for (let k = -2; k < 12; k++) for (const m of [1, 2, 5]) if (m * 10 ** k >= want * 0.9) return m * 10 ** k;
  return want;
};
const localPlain = (v) => `${cs()}${groupNum(v, 0, decimalsOf(curCode()) && v < 100 ? 2 : 0)}`;

// Coins no market can buy back (pump.fun "Mayhem mode" curves with no real SOL, tokens Jupiter
// won't trade) stay listed with their real figures, but get no buy or sell box: buying them
// would trap the visitor's money. Checked once per coin (Jupiter), before the box is shown.
const TRADE_CHECK = new Map(); // mint -> "yes" | "no" | "unknown"
async function canTrade(mint) {
  if (TRADE_CHECK.has(mint)) return TRADE_CHECK.get(mint);
  let coins = "1000000";
  try {
    const r = await fetch(`https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOL_MINT}&outputMint=${mint}&amount=10000000&slippageBps=150`, { cache: "no-store", signal: AbortSignal.timeout(12000) });
    const d = await r.json().catch(() => null);
    if (Number(d?.outAmount) > 0) coins = String(d.outAmount);
  } catch {}
  const v = await sellRoute(mint, coins);
  if (v !== "unknown") TRADE_CHECK.set(mint, v);
  return v;
}

// "yes" | "no" | "unknown": can this coin be bought and sold back through Jupiter?
export function useTradeCheck(mint) {
  const [check, setCheck] = useState(() => (mint ? TRADE_CHECK.get(mint) || "unknown" : "no"));
  useEffect(() => {
    let off = false;
    if (!mint) return setCheck("no");
    setCheck(TRADE_CHECK.get(mint) || "unknown");
    canTrade(mint).then((v) => !off && setCheck(v)).catch(() => {});
    return () => {
      off = true;
    };
  }, [mint]);
  return check;
}

export default function TradePanel(props) {
  const check = useTradeCheck(props.mint);
  if (check === "no") {
    return (
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 mt-px shrink-0 text-amber-300" />
        <div>
          <p className="font-black text-amber-200 mb-0.5">Buying and selling is off for this coin</p>
          <p className="leading-snug">
            No market can buy this coin back right now (Jupiter finds no sell route), so anyone who buys it couldn&apos;t sell.
            Its price, chart and details above are real.
          </p>
        </div>
      </div>
    );
  }
  return <TradeBox {...props} />;
}

function TradeBox({ mint, symbol, priceUsd = 0, solanaVersion = false, wrapped = false, sideReq = null, sellOnly = false }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const owner = wallet.publicKey?.toBase58() || "";
  const [side, setSide] = useState(sellOnly ? "sell" : "buy");
  useEffect(() => {
    if (sellOnly) setSide("sell"); // a coin that failed the safety check can only be sold
  }, [sellOnly]);
  // A price picked on the chart (right-click / long-press): a limit order at it, in dollars until SOL's price is known
  const [limitWant, setLimitWant] = useState(0);
  // The bar's Buy / Sell buttons switch the side
  useEffect(() => {
    if (!sideReq?.side) return;
    if (sideReq.limitUsd > 0) {
      setKind("limit");
      setLPrice("");
      setLimitWant(sideReq.limitUsd);
    }
    setSide(sellOnly ? "sell" : sideReq.side);
    if (sideReq.side === "sell" && sideReq.pct > 0) {
      setKind("market");
      wantPct.current = sideReq.pct;
    }
    setAmount("");
    setLAmt("");
    setLTotal("");
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideReq?.n]);
  const wantPct = useRef(0); // a trailing stop's share, filled in once the balance has loaded
  const [autoRev, setAutoRev] = useState(0); // a take-profit preset opens the review screen by itself
  const [kind, setKind] = useState("market");
  const [amount, setAmount] = useState(""); // market: SOL to pay (buy) or coins to sell
  const [lPrice, setLPrice] = useState(""); // limit: SOL per coin
  const [lAmt, setLAmt] = useState(""); // limit: coins
  const [lTotal, setLTotal] = useState(""); // limit: SOL
  // Amounts to pay are typed in the visitor's own currency (₹, $, €…), the SOL they come to is written under the box.
  // `amount` / `lTotal` stay the SOL that is really sent; `lcl` / `lclT` are what the visitor typed. "Type SOL" switches back.
  const [inSol, setInSol] = useState(false);
  const [lcl, setLcl] = useState("");
  const [lclT, setLclT] = useState("");
  const fromLocal = useRef(false);
  const fromLocalT = useRef(false);
  const [expiry, setExpiry] = useState("0"); // days, 0 = never
  const [decimals, setDecimals] = useState(null);
  const [solBal, setSolBal] = useState(null);
  const [tokBal, setTokBal] = useState(null); // { raw: bigint, ui: number }
  const [px, setPx] = useState({ sol: 0, coin: 0 }); // USD prices from Jupiter
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [review, setReview] = useState(null);
  const [ack, setAck] = useState([]); // kinds of warning the visitor ticked
  const [step, setStep] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { ok, text, signature }
  const [success, setSuccess] = useState(null); // success screen after a trade
  const [trades, setTrades] = useState([]);
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState("orders");
  const [copied, setCopied] = useState("");
  const qSeq = useRef(0);
  const [liveQ, setLiveQ] = useState(null); // the open review's newest price: { q, f, at }
  const liveRef = useRef(null);
  const [test, setTest] = useState(null); // the robot's test run: [state, text]
  const [conf, setConf] = useState(null); // { usd }: the live price at the moment of the tap
  const base = useRef({ n: 0, usd: 0 });
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const open = Boolean(review);
  const desk = useDesk(mint, open, 2000);
  const calm = useDesk(mint, !open, 45000); // the box's own small line
  useTick(open);

  // The coin's decimals (Token and Token-2022 mints both parse), else Jupiter's token list
  useEffect(() => {
    let off = false;
    setDecimals(null);
    connection
      .getParsedAccountInfo(new PublicKey(mint))
      .then((r) => r?.value?.data?.parsed?.info?.decimals)
      .catch(() => null)
      .then((d) => (Number.isInteger(d) ? d : jupDecimals(mint).catch(() => null)))
      .then((d) => {
        if (!off && Number.isInteger(d)) setDecimals(d);
      });
    return () => {
      off = true;
    };
  }, [mint, connection]);

  // SOL and coin prices in USD from Jupiter (for $ figures and the limit price), every 15 s
  useEffect(() => {
    let off = false;
    const load = async () => {
      let sol = 0;
      let coin = 0;
      try {
        const d = await (await fetch(`https://lite-api.jup.ag/price/v3?ids=${SOL_MINT},${mint}`, { cache: "no-store" })).json();
        sol = Number(d?.[SOL_MINT]?.usdPrice) || 0;
        coin = Number(d?.[mint]?.usdPrice) || 0;
      } catch {}
      // Backup for SOL/USD: the site's own (Binance -> CoinGecko -> DexScreener)
      if (!(sol > 0)) sol = Number((await fetch("/api/curve", { cache: "no-store" }).then((r) => r.json()).catch(() => null))?.solUsd) || 0;
      if (!off) setPx((o) => ({ sol: sol > 0 ? sol : o.sol, coin: coin > 0 ? coin : o.coin }));
    };
    load();
    const id = setInterval(load, 15000);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [mint]);

  const loadBalances = useCallback(async () => {
    if (!wallet.publicKey) {
      setSolBal(null);
      setTokBal(null);
      return;
    }
    // SOL and the coin separately, so one refused call doesn't hide the other
    connection
      .getBalance(wallet.publicKey, "confirmed")
      .then((l) => setSolBal(l / LAMPORTS_PER_SOL))
      .catch(() => {});
    try {
      const accts = await connection.getParsedTokenAccountsByOwner(wallet.publicKey, { mint: new PublicKey(mint) }, "confirmed");
      let raw = 0n;
      let ui = 0;
      for (const a of accts?.value || []) {
        const t = a.account.data.parsed?.info?.tokenAmount;
        if (t) {
          raw += BigInt(t.amount);
          ui += Number(t.uiAmountString ?? t.uiAmount ?? 0);
        }
      }
      setTokBal({ raw, ui });
    } catch {}
  }, [wallet.publicKey, connection, mint]);

  useEffect(() => {
    loadBalances();
    // only while the tab is in view (each read uses the site's Solana allowance); coming back reads at once
    const id = setInterval(() => document.visibilityState === "visible" && loadBalances(), 20000);
    const back = () => document.visibilityState === "visible" && loadBalances();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", back);
    };
  }, [loadBalances]);

  const loadOrders = useCallback(async () => {
    if (!owner) return setOrders([]);
    try {
      const all = await openLimitOrders(owner);
      const mine = all.filter((o) => o.inputMint === mint || o.outputMint === mint);
      setOrders(mine);
      noteLimits(mine.map((o) => ({ order: o.orderKey, owner, mint, symbol, side: o.inputMint === SOL_MINT ? "buy" : "sell" })));
    } catch {}
  }, [owner, mint, symbol]);
  useEffect(() => {
    loadOrders();
    const id = setInterval(loadOrders, 20000);
    return () => clearInterval(id);
  }, [loadOrders]);

  useEffect(() => {
    setTrades(owner ? savedTrades(owner).filter((t) => t.mint === mint).slice(0, 8) : []);
  }, [owner, mint, result]);
  // The trade robot read a trade back from Solana: its exact amounts replace the estimates
  useEffect(() => {
    const on = (e) => {
      const { sig, state, why, receipt: r } = e.detail;
      if (owner) setTrades(savedTrades(owner).filter((t) => t.mint === mint).slice(0, 8));
      setResult((o) => {
        if (o?.signature !== sig) return o;
        if (state !== "landed") return { ok: false, text: why || "This trade didn't happen. Nothing was spent.", signature: sig };
        if (r?.mint !== mint || !(r.coins > 0)) return { ...o, ok: true, wait: false, text: o.wait ? "Your trade went through." : o.text };
        return { ok: true, signature: sig, text: r.kind === "buy" ? `Bought ${fmt(r.coins)} ${symbol} for ${fmt(r.sol)} SOL` : `Sold ${fmt(r.coins)} ${symbol} for ${fmt(r.sol)} SOL` };
      });
      if (state === "landed") loadBalances();
    };
    window.addEventListener("pr:receipt", on);
    return () => window.removeEventListener("pr:receipt", on);
  }, [owner, mint, symbol, loadBalances]);

  // The coin's current price in SOL: the page's live price, else the robot's or Jupiter's
  const solUsd = desk?.solUsd > 0 && Date.now() - desk.got < 20000 ? desk.solUsd : px.sol;
  // In an open review: the price the coin really trades at this second, the middle between Jupiter's prices for buying
  // and for selling it (liveQ.mid, SOL per coin). The page's own price can be a few seconds behind on a fast coin.
  const midSol = open && liveQ?.mid > 0 && Date.now() - liveQ.at < 15000 ? liveQ.mid : 0;
  const curUsd = midSol > 0 && solUsd > 0 ? midSol * solUsd : priceUsd > 0 ? priceUsd : desk?.price > 0 ? desk.price : px.coin;
  const curSol = midSol > 0 ? midSol : solUsd > 0 && curUsd > 0 ? curUsd / solUsd : 0;
  // one SOL in the visitor's currency; until it is known the boxes take SOL
  const solLocal = solUsd > 0 ? solUsd * curRate() : 0;
  const localMode = !inSol && solLocal > 0;
  const solLocalKnown = solLocal > 0;
  // a SOL amount set any other way (presets, % slider, a finished trade) is shown in the visitor's currency too
  useEffect(() => {
    if (fromLocal.current) return void (fromLocal.current = false);
    setLcl(Number(amount) > 0 && solLocal > 0 ? localBox(Number(amount) * solLocal) : "");
  }, [amount, solLocalKnown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (fromLocalT.current) return void (fromLocalT.current = false);
    setLclT(Number(lTotal) > 0 && solLocal > 0 ? localBox(Number(lTotal) * solLocal) : "");
  }, [lTotal, solLocalKnown]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Market ----------
  const reviewing = useRef(false);
  reviewing.current = open;
  // ₹1,000 stays ₹1,000 when SOL's price moves: the SOL it comes to follows (never while a review is open)
  useEffect(() => {
    if (!localMode || open || side !== "buy" || kind !== "market") return;
    const n = Number(lcl);
    if (!(n > 0)) return;
    const sol = n / solLocal;
    if (Math.abs(sol / (Number(amount) || 1e-18) - 1) > 0.003) {
      fromLocal.current = true;
      setAmount(dec9(sol));
    }
  }, [solLocal]); // eslint-disable-line react-hooks/exhaustive-deps
  const onLocal = (v) => {
    setLcl(v);
    const n = Number(v);
    fromLocal.current = true;
    setAmount(n > 0 && solLocal > 0 ? dec9(n / solLocal) : "");
  };
  const inRaw = useMemo(() => {
    if (!amount || !(Number(amount) > 0)) return 0n;
    if (side === "buy") return toRaw(amount, 9);
    return decimals == null ? 0n : toRaw(amount, decimals);
  }, [amount, side, decimals]);

  useEffect(() => {
    setQuote(null);
    setQuoteErr("");
    if (kind !== "market" || inRaw <= 0n) return;
    const seq = ++qSeq.current;
    const run = async () => {
      setQuoting(true);
      try {
        const q = await getQuote({ inputMint: side === "buy" ? SOL_MINT : mint, outputMint: side === "buy" ? mint : SOL_MINT, amount: inRaw.toString() });
        if (seq === qSeq.current) {
          setQuote({ ...q, at: Date.now() });
          setQuoteErr("");
        }
      } catch (e) {
        if (seq === qSeq.current) {
          const m = String(e?.message || "No price right now");
          setQuoteErr(/no route|not tradable|failed to get quotes/i.test(m) ? (side === "sell" ? "No market can buy this coin right now (Jupiter has no route). Selling isn't possible at the moment." : "Jupiter has no route to buy this coin right now.") : m);
        }
      } finally {
        if (seq === qSeq.current) setQuoting(false);
      }
    };
    const t = setTimeout(run, 400);
    const id = setInterval(() => !reviewing.current && run(), 10000); // an open review asks by itself, more often
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, [inRaw, side, mint, kind]);

  // What a quote means in plain figures: coins, SOL and the effective price per coin (fees included)
  const figures = useCallback(
    (q) => {
      if (!q || decimals == null) return null;
      const coins = side === "buy" ? rawToUi(q.outAmount, decimals) : rawToUi(q.inAmount, decimals);
      const sol = side === "buy" ? rawToUi(q.inAmount, 9) : rawToUi(q.outAmount, 9);
      const minOut = rawToUi(q.minOut, side === "buy" ? decimals : 9);
      return { coins, sol, minOut, priceSol: coins > 0 ? sol / coins : 0 };
    },
    [side, decimals]
  );
  const fig = figures(quote);

  const mktTooMuch = side === "buy" ? solBal != null && Number(amount) > Math.max(0, solBal - SOL_KEEP) : tokBal != null && inRaw > tokBal.raw;

  // ---------- Limit ----------
  useEffect(() => {
    if (kind === "limit" && !lPrice && curSol > 0 && !(limitWant > 0)) setLPrice(dec9(curSol) || String(curSol));
  }, [kind, curSol, lPrice, limitWant]);
  useEffect(() => {
    if (!(limitWant > 0) || !(solUsd > 0)) return;
    setLPrice(dec9(limitWant / solUsd));
    setLimitWant(0);
  }, [limitWant, solUsd]);
  const lp = Number(lPrice) || 0;
  const la = Number(lAmt) || 0;
  const lt = Number(lTotal) || 0;
  const onLPrice = (v) => {
    setLPrice(v);
    const p = Number(v) || 0;
    if (p > 0 && la > 0) setLTotal(dec9(p * la));
  };
  const onLAmt = (v) => {
    setLAmt(v);
    const a = Number(v) || 0;
    setLTotal(lp > 0 && a > 0 ? dec9(lp * a) : "");
  };
  const onLTotal = (v) => {
    setLTotal(v);
    const t = Number(v) || 0;
    setLAmt(lp > 0 && t > 0 ? String(Number((t / lp).toPrecision(10))) : "");
  };
  const onLocalT = (v) => {
    setLclT(v);
    const n = Number(v);
    fromLocalT.current = true;
    onLTotal(n > 0 && solLocal > 0 ? dec9(n / solLocal) : "");
  };
  const limitUsd = lt * solUsd;
  const limitVsNow = curSol > 0 && lp > 0 ? (lp / curSol - 1) * 100 : null;
  const limTooMuch = side === "buy" ? solBal != null && lt * (1 + SITE_FEE_BPS / 10000) > Math.max(0, solBal - SOL_KEEP) : tokBal != null && la > tokBal.ui + 1e-12;

  // % slider: share of what the wallet can spend (SOL for buys, coins for sells)
  const setPct = (p) => {
    if (side === "buy") {
      if (solBal == null) return;
      const sol = Math.max(0, solBal - SOL_KEEP) * (p / 100);
      if (kind === "market") setAmount(sol > 0 ? dec9(Math.floor(sol * 1e6) / 1e6) : "");
      else onLTotal(sol > 0 ? dec9(Math.floor(sol * 1e6) / 1e6) : "");
      return;
    }
    if (!tokBal || decimals == null) return;
    const raw = (tokBal.raw * BigInt(p)) / 100n;
    const s = raw.toString().padStart(decimals + 1, "0");
    const ui = decimals ? `${s.slice(0, -decimals)}.${s.slice(-decimals)}`.replace(/\.?0+$/, "") : s;
    if (kind === "market") setAmount(raw > 0n ? ui : "");
    else onLAmt(raw > 0n ? ui : "");
  };
  useEffect(() => {
    if (!(wantPct.current > 0) || side !== "sell" || kind !== "market" || !tokBal || decimals == null) return;
    setPct(wantPct.current);
    wantPct.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, kind, tokBal, decimals]);
  // coins for a share of the balance, written the way the amount box takes them
  const coinsOf = (p) => {
    if (!tokBal || decimals == null) return "";
    const raw = (tokBal.raw * BigInt(Math.round(p))) / 100n;
    if (raw <= 0n) return "";
    const s = raw.toString().padStart(decimals + 1, "0");
    return decimals ? `${s.slice(0, -decimals)}.${s.slice(-decimals)}`.replace(/\.?0+$/, "") : s;
  };
  // a "Lock in profits" preset: a limit sell at its target (then the review opens), or a market sale of the share
  const applyPreset = ({ kind: k, pct, priceSol }) => {
    const ui = coinsOf(pct);
    if (!ui) return;
    setResult(null);
    setSide("sell");
    setKind(k);
    if (k === "limit") {
      setLimitWant(0);
      setLPrice(dec9(priceSol));
      setLAmt(ui);
      setLTotal(dec9(priceSol * Number(ui)));
      setAutoRev(Date.now());
    } else setAmount(ui);
    document.getElementById("pr-trade-box")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const pctNow = (() => {
    if (side === "buy") {
      const max = solBal == null ? 0 : Math.max(0, solBal - SOL_KEEP);
      const v = kind === "market" ? Number(amount) || 0 : lt;
      return max > 0 ? Math.min(100, (v / max) * 100) : 0;
    }
    const max = tokBal?.ui || 0;
    const v = kind === "market" ? Number(amount) || 0 : la;
    return max > 0 ? Math.min(100, (v / max) * 100) : 0;
  })();

  // ---------- Review (layer 1), live up to the last tap ----------
  // The figures of a market trade out of one of Jupiter's answers
  const marketRow = (q, f) => ({ sol: f.sol, coins: f.coins, minOut: f.minOut, priceSol: f.priceSol, impact: q.priceImpact, route: q.route, siteFee: Number(q.siteFeeLamports) / 1e9, jupFeeBps: q.feeBps, slippageBps: q.slippageBps, noSell: Boolean(q.noSellRoute), sellBack: q.sellBack });
  const rv = review ? { ...review, ...(review.kind === "market" && liveQ ? marketRow(liveQ.q, liveQ.f) : {}) } : null;
  if (rv) rv.vsNow = curSol > 0 && rv.priceSol > 0 ? (rv.priceSol / curSol - 1) * 100 : null;
  const warns = [];
  if (rv?.kind === "market") {
    if (rv.impact != null && rv.impact > 5) warns.push(["impact", `High price impact: this trade moves the price by ${rv.impact.toFixed(1)}%.`]);
    if (rv.vsNow != null && (side === "buy" ? rv.vsNow > 3 : rv.vsNow < -3))
      warns.push(["gap", `You ${side === "buy" ? "pay" : "get"} ${Math.abs(rv.vsNow).toFixed(1)}% ${side === "buy" ? "more" : "less"} per coin than the live price.`]);
    if (desk?.status === "conflict") warns.push(["conflict", "The price sources don't agree right now, so the live price above may be wrong."]);
  } else if (rv && rv.vsNow != null) {
    if (side === "buy" && rv.vsNow > 0) warns.push(["above", `Your buy price is ${rv.vsNow.toFixed(1)}% above the live price; a market buy would be cheaper.`]);
    if (side === "sell" && rv.vsNow < 0) warns.push(["below", `Your sell price is ${Math.abs(rv.vsNow).toFixed(1)}% below the live price; a market sell would pay more.`]);
  }
  // "since you opened this" counts from the first real trade price of this review
  if (base.current.n !== review?.n) base.current = { n: review?.n, usd: 0 };
  if (rv && !base.current.usd && midSol > 0) base.current.usd = curUsd;
  const acked = warns.every(([id]) => ack.includes(id)); // a new kind of warning needs a new tick
  const market = rv?.kind === "market";
  const age = market && liveQ ? Date.now() - liveQ.at : 0;
  // Jupiter not answering for long: the tap is allowed again, since the trade is priced anew after it anyway
  const stale = market && (!liveQ || (age > OLD_MS && age < 25000));
  // a coin that fails the scam check, or can't be sold again, isn't bought here (wrapped majors keep their issuer's keys)
  const unsafeWhy = side === "buy" && !solanaVersion && desk?.safe?.ok === false ? desk.safe.why || "it failed the scam check" : "";
  const blocked = Boolean(unsafeWhy) || (side === "buy" && market && rv.noSell);

  // While a review is open: Jupiter's price for exactly this trade, again and again (also while the wallet is open)
  const reviewKey = review ? `${review.n}:${review.kind}` : "";
  const askRaw = kind === "market" ? inRaw : side === "buy" ? toRaw(dec9(lt), 9) : toRaw(dec9(la) || lAmt, decimals ?? 0);
  // selling the whole balance also closes the coin's account in the same trade: its deposit (~0.00075 SOL) comes back
  const sellAll = side === "sell" && kind === "market" && askRaw > 0n && tokBal?.raw > 0n && askRaw === tokBal.raw;
  const ask = { inputMint: side === "buy" ? SOL_MINT : mint, outputMint: side === "buy" ? mint : SOL_MINT, amount: askRaw.toString(), ...(sellAll ? { sellAll: true } : {}) };
  const askRef = useRef(null);
  askRef.current = { ask, figures };
  useEffect(() => {
    if (!reviewKey) {
      liveRef.current = null;
      setLiveQ(null);
      return undefined;
    }
    let off = false;
    let t = null;
    let half = 0; // the real price as a share of this trade's price: moves only with fees and pool size, so it is measured every 10 s
    let halfAt = 0;
    const buy = askRef.current.ask.inputMint === SOL_MINT;
    const run = async () => {
      const t0 = Date.now();
      try {
        const q = await getQuote(askRef.current.ask);
        const f = askRef.current.figures(q);
        const put = () => {
          if (off || !f) return;
          liveRef.current = { q, f, at: t0, mid: half > 0 ? f.priceSol * half : 0 };
          setLiveQ(liveRef.current);
        };
        put();
        if (!off && f && q.via === "swap" && Date.now() - halfAt > BACK_MS) {
          const b = await getQuote({ inputMint: askRef.current.ask.outputMint, outputMint: askRef.current.ask.inputMint, amount: q.outAmount }).catch(() => null);
          const g = b?.via === "swap" ? Number(b.outAmount) / Number(q.inAmount) : 0; // what comes back of what went in
          if (g > 0.05 && g < 1.05) {
            half = buy ? Math.sqrt(g) : 1 / Math.sqrt(g);
            halfAt = Date.now();
            put();
          }
        }
      } catch {}
      if (!off) t = setTimeout(run, Math.max(700, LIVE_MS - (Date.now() - t0)));
    };
    run();
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [reviewKey]);

  // The robot tries the whole trade once on Solana as soon as the review opens (nothing is signed), so a problem
  // shows before the tap; the final transaction gets its own test run after it
  useEffect(() => {
    if (!reviewKey.endsWith("market") || !owner) return undefined;
    let off = false;
    setTest(["run", "Test run on Solana…"]);
    (async () => {
      try {
        const once = async () => {
          const q = await getQuote({ ...askRef.current.ask, taker: owner, connection });
          return tryOut({ tx: q.transaction, owner, connection, expect: { side, mint, inRaw: askRef.current.ask.amount, minOut: q.minOut } });
        };
        const run = await once().catch((e) => (e?.moved && !off ? once() : Promise.reject(e))); // moved meanwhile: tried at the new price
        if (off) return;
        const gets = run?.coin == null || run.sol == null || decimals == null ? "" : side === "buy" ? `: ${fmt(rawToUi(run.coin, decimals))} ${symbol} would arrive` : "";
        setTest(run ? ["ok", `Test run on Solana passed${gets}`] : ["wait", "Solana's test run isn't available right now; your wallet shows its own preview"]);
      } catch (e) {
        if (!off) setTest(["warn", e?.moved ? "Test run: the price is moving fast. The trade is priced again and tried again when you confirm." : `Test run: ${String(e?.message || e)}`]);
      }
    })();
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewKey, owner]);

  const checks = !rv
    ? []
    : [
        priceCheck(desk, curUsd, midSol > 0),
        side === "buy" && !solanaVersion ? (!desk ? ["run", "Scam check…"] : desk.safe?.ok ? ["ok", "Passed the scam check"] : unsafeWhy ? ["bad", `Buying is off: ${unsafeWhy}`] : ["wait", "The scam check hasn't answered yet"]) : null,
        side === "buy" && market ? (rv.noSell ? ["bad", NO_SELL_MSG] : rv.sellBack === "yes" ? ["ok", "It can be sold again: Jupiter has a way back to SOL"] : ["wait", "Checking that it can be sold again…"]) : null,
        market ? test : ["wait", "Test run on Solana right before your wallet opens"],
        desk?.trouble ? ["warn", desk.trouble] : null,
      ];

  const openReview = async () => {
    setResult(null);
    if (!wallet.publicKey) return setVisible(true);
    if (!wallet.signTransaction) return setResult({ ok: false, text: "This wallet can't sign here. Try Phantom, Solflare or Backpack." });
    if (kind === "market") {
      if (!fig || inRaw <= 0n || mktTooMuch) return;
      liveRef.current = { q: quote, f: fig, at: quote.at || 0 };
      setLiveQ(liveRef.current);
      setTest(null);
      setConf(null);
      setAck([]);
      return setReview({ kind: "market", side, ...marketRow(quote, fig), n: Date.now() });
    }
    if (!(lp > 0 && la > 0 && lt > 0) || decimals == null || limTooMuch) return;
    if (solUsd > 0 && limitUsd < MIN_ORDER_USD) return setResult({ ok: false, text: `Limit orders must be worth at least ${usd(MIN_ORDER_USD)} (this one is ${usd(limitUsd)}).` });
    if (side === "buy") {
      const coinsRaw = toRaw(dec9(la) || lAmt, decimals);
      if ((await sellRoute(mint, coinsRaw.toString())) === "no") return setResult({ ok: false, text: NO_SELL_MSG });
    }
    setConf(null);
    setAck([]);
    setReview({ kind: "limit", side, sol: lt, coins: la, priceSol: lp, expiry: Number(expiry), siteFee: (lt * SITE_FEE_BPS) / 10000, n: Date.now() });
  };

  useEffect(() => {
    if (!autoRev) return;
    if (kind === "limit" && side === "sell" && lp > 0 && la > 0 && lt > 0 && !review) {
      setAutoRev(0);
      openReview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRev, kind, side, lp, la, lt]);

  const finish = (text, signature, screen) => {
    setResult({ ok: true, text, signature });
    if (screen) setSuccess({ ...screen, signature });
    setReview(null);
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("pr:trade", { detail: { mint, side, signature } }));
    setTimeout(loadBalances, 1500);
    setTimeout(loadBalances, 6000);
    setTimeout(loadOrders, 2500);
    setTimeout(loadOrders, 8000);
  };
  const fail = (e) => {
    let text = String(e?.message || e);
    if (/insufficient|not enough sol/i.test(text)) {
      text = side === "buy" ? "Not enough SOL in your wallet for this order and its network fee." : `Your wallet doesn't hold that many ${symbol} (or lacks SOL for the network fee).`;
    }
    // sent, but Solana hasn't confirmed it in time: the robot keeps watching and this line changes by itself
    setResult({ ok: false, wait: Boolean(e?.pending), text, signature: e?.pending });
    setReview(null);
  };

  // ---------- Confirm (layers 2-4) ----------
  const confirm = async () => {
    if (!rv || busy || stale || blocked || !acked) return;
    const seen = rv; // exactly what was on the screen at the tap
    let sent = "";
    setBusy(true);
    setConf({ usd: curUsd });
    // the price got worse: back to the review with the new figures, nothing signed or sent
    const again = (q, moved) => {
      const f = q ? figures(q) : null;
      if (f) {
        liveRef.current = { q, f, at: Date.now(), mid: liveRef.current?.mid || 0 };
        setLiveQ(liveRef.current);
      }
      setConf(null);
      setAck([]);
      setReview({ ...seen, ...(f ? marketRow(q, f) : {}), moved, n: Date.now() });
    };
    try {
      if (seen.kind === "market") {
        setStep("Last price check…");
        let q;
        let res;
        // twice at most: a fast coin can leave the price between Jupiter's answer and Solana's test run
        for (let go = 0; !res; go++) {
          q = await getQuote({ ...ask, taker: owner, connection, referrer: currentRef(owner) });
          const mine = q;
          const built = Date.now();
          const f = figures(q);
          const worse = f && seen.priceSol > 0 ? (side === "buy" ? (f.priceSol / seen.priceSol - 1) * 100 : (1 - f.priceSol / seen.priceSol) * 100) : 0;
          if (f && worse > MOVE_LIMIT && !go) {
            setStep("The price jumped, asking again…"); // one odd answer is no reason to stop
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          if (f && worse > MOVE_LIMIT) return again(q, `The price moved ${worse.toFixed(1)}% against you at the last moment, so your wallet wasn't asked.`);
          const know = { owner, mint, symbol, side, spent: side === "buy" ? f.sol : f.coins, got: side === "buy" ? f.coins : f.sol, solUsd };
          try {
            res = await executeTrade({
              quote: q,
              wallet,
              connection,
              onStep: setStep,
              expect: { side, mint, inRaw: ask.amount, minOut: q.minOut },
              onRun: (run) => run && setTest(["ok", "Test run of the final transaction passed"]),
              // signed: one last look before it is sent
              beforeSend: async () => {
                setStep("Last look at the price…");
                const stop = (text) => Object.assign(new Error(text), { back: true });
                if (Date.now() - built > SIGN_MS) throw stop("Your wallet was open for more than a minute, so that price ran out. Nothing was sent or spent.");
                let v = liveRef.current;
                if (!v || Date.now() - v.at > 3500) v = await Promise.race([getQuote(ask).then((x) => ({ q: x })), new Promise((r) => setTimeout(() => r(null), 2000))]).catch(() => null);
                if (v?.q && BigInt(v.q.outAmount) < BigInt(mine.minOut)) throw stop("The price ran away while your wallet was open, so the trade robot didn't send it. Nothing was spent.");
              },
              onSent: (sig) => {
                sent = sig;
                followTrade({ sig, ...know });
              },
              known: tradeResult,
            });
          } catch (e) {
            if (!e?.moved || go) throw e; // .moved comes from the test run, before the wallet was asked
            setStep("The price moved, asking again…");
          }
        }
        const spent = rawToUi(res.inAmount, side === "buy" ? 9 : decimals);
        const got = rawToUi(res.outAmount, side === "buy" ? decimals : 9);
        const ab = q.via === "swap" ? "about " : "";
        // what this sale made against the average buy price of the coins held before it (trades made here)
        const sold = side === "sell" ? saleResult(savedTrades(owner), mint, spent, got, solUsd) : null;
        saveTrade(owner, { mint, symbol, side, kind: "market", spent, got, solUsd: solUsd || 0, signature: res.signature, t: Date.now() });
        setAmount("");
        finish(side === "buy" ? `Bought ${ab}${fmt(got)} ${symbol} for ${fmt(spent)} SOL` : `Sold ${fmt(spent)} ${symbol} for ${ab}${fmt(got)} SOL`, res.signature, {
          side,
          title: side === "buy" ? "Purchase successful!" : "Sale successful!",
          subtitle: side === "buy" ? `Your ${symbol} is now in your wallet.` : "The SOL is now in your wallet.",
          lines: side === "buy"
            ? [["You paid", `${fmt(spent)} SOL`], ["You received", `${ab}${fmt(got)} ${symbol}`]]
            : [["You sold", `${fmt(spent)} ${symbol}`], ["You received", `${ab}${fmt(got)} SOL`]],
          exactFor: symbol, // the trade robot's reading from Solana replaces these figures in a moment
          note: "It also shows in your wallet's activity.",
          // a sale at a profit gets its profit card (real figures: this sale against the average buy price)
          flex:
            sold && sold.profitUsd > 0
              ? { kind: "trade", symbol, name: symbol, mint, pct: sold.pct, profitUsd: sold.profitUsd, fromUsd: sold.buyUsd, toUsd: sold.sellUsd, fromLabel: "Bought at", toLabel: "Sold at", label: "Closed trade", link: refLink(owner, { coin: mint }), ref: Boolean(owner), at: Date.now() }
              : null,
        });
      } else {
        const coinsRaw = toRaw(dec9(la) || lAmt, decimals);
        const solRaw = toRaw(dec9(lt), 9);
        const expiredAt = seen.expiry > 0 ? Math.floor(Date.now() / 1000) + seen.expiry * 86400 : null;
        const { order, signature, siteFeeLamports } = await placeLimitOrder({
          inputMint: side === "buy" ? SOL_MINT : mint,
          outputMint: side === "buy" ? mint : SOL_MINT,
          makingAmount: side === "buy" ? solRaw : coinsRaw,
          takingAmount: side === "buy" ? coinsRaw : solRaw,
          expiredAt,
          wallet,
          connection,
          onStep: setStep,
        });
        saveTrade(owner, { mint, symbol, side, kind: "limit", spent: side === "buy" ? lt : la, got: side === "buy" ? la : lt, signature, t: Date.now() });
        watchLimit({ order, owner, mint, symbol, side, sig: signature }); // the site says so when it fills
        askPermission();
        setLAmt("");
        setLTotal("");
        setTab("orders");
        finish(`Limit ${side} placed: ${fmt(la)} ${symbol} at ${fmtP(lp)} SOL each. Jupiter fills it when the price gets there.`, signature, {
          side,
          title: side === "buy" ? "Limit buy placed!" : "Limit sell placed!",
          subtitle: "Jupiter fills it when the price gets there.",
          lines: [["Amount", `${fmt(la)} ${symbol}`], ["Price", `${fmtP(lp)} SOL each`], ["Total", `${fmt(lt)} SOL`], ...(siteFeeLamports > 0n ? [["CreateCrypto fee", `${fmt(Number(siteFeeLamports) / 1e9)} SOL`]] : [])],
          note: "See or cancel it under Open orders. The trade robot tells you when it fills.",
        });
      }
    } catch (e) {
      if (e?.back) again(liveRef.current?.q, e.message);
      else fail(e);
      if (e?.pending) letGo(sent); // this box can't say what became of it: the robot's card does
    } finally {
      setBusy(false);
      setStep("");
      if (sent && !here.current) letGo(sent); // the page was left meanwhile
    }
  };

  const cancel = async (o) => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const signature = await cancelLimitOrder({ order: o.orderKey, wallet, connection, onStep: setStep });
      forgetLimit(o.orderKey);
      setResult({ ok: true, text: "Order cancelled. The unfilled amount is back in your wallet.", signature });
      setTimeout(loadOrders, 2500);
      setTimeout(loadBalances, 2500);
    } catch (e) {
      setResult({ ok: false, text: String(e?.message || e) });
    } finally {
      setBusy(false);
      setStep("");
    }
  };

  const copy = (v, k) => {
    navigator.clipboard?.writeText(v).then(() => {
      setCopied(k);
      setTimeout(() => setCopied(""), 1500);
    });
  };

  // An open order in plain figures (Jupiter gives raw amounts and whole-coin amounts)
  const orderFig = (o) => {
    const buy = o.inputMint === SOL_MINT;
    const num = (raw, ui, d) => (raw != null && d != null ? rawToUi(raw, d) : Number(ui) || 0);
    const making = num(o.rawMakingAmount, o.makingAmount, buy ? 9 : decimals);
    const taking = num(o.rawTakingAmount, o.takingAmount, buy ? decimals : 9);
    const left = num(o.rawRemainingMakingAmount, o.remainingMakingAmount, buy ? 9 : decimals);
    const coins = buy ? taking : making;
    const sol = buy ? making : taking;
    return { buy, coins, sol, price: coins > 0 ? sol / coins : 0, filled: making > 0 ? Math.max(0, Math.min(100, (1 - left / making) * 100)) : 0 };
  };

  const isBuy = side === "buy";
  const noSell = side === "buy" && !!quote?.noSellRoute;
  const ready = kind === "market" ? !!fig && inRaw > 0n && !mktTooMuch && !noSell : lp > 0 && la > 0 && lt > 0 && !limTooMuch && decimals != null;
  const btnLabel = !wallet.publicKey
    ? "Connect wallet to trade"
    : busy
    ? step || "Working…"
    : (kind === "market" ? mktTooMuch : limTooMuch)
    ? isBuy
      ? "Not enough SOL"
      : `Not enough ${symbol}`
    : noSell && kind === "market"
    ? "Can't be sold: buying blocked"
    : kind === "market"
    ? `${isBuy ? "Buy" : "Sell"} ${symbol}`
    : `Place limit ${side}`;

  const field = "flex items-center bg-black/40 border border-emerald-900/70 focus-within:border-emerald-400 rounded-lg px-2.5";
  const input = "flex-1 min-w-0 bg-transparent py-2 text-sm font-bold text-white font-mono outline-none";
  const unit = "text-[10px] font-bold text-emerald-200/50 ml-2 shrink-0";

  return (
    <section className="bg-[#06100b] border border-emerald-500/40 rounded-2xl p-3">
      {/* Side (set by the green Buy / red Sell bar at the bottom of the coin page) */}
      <div className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${side === "buy" ? "bg-emerald-500/15 border-emerald-500/50" : "bg-red-500/15 border-red-500/50"}`}>
        <span className={`text-xs font-black uppercase tracking-wide ${side === "buy" ? "text-emerald-300" : "text-red-300"}`}>
          {side === "buy" ? "Buy" : "Sell"} {symbol}
        </span>
        <span className="text-[10px] text-emerald-200/50">Switch with the Buy / Sell bar below</span>
      </div>

      {/* Market / Limit */}
      <div className="flex items-center gap-4 mt-2.5 border-b border-emerald-900/60">
        {[
          ["market", "Market"],
          ["limit", "Limit"],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setKind(k);
              setResult(null);
            }}
            className={`pb-1.5 -mb-px text-xs font-bold border-b-2 transition-colors ${kind === k ? "text-white border-emerald-400" : "text-emerald-200/50 border-transparent hover:text-emerald-100"}`}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto pb-1.5 text-[9px] text-emerald-200/40 font-mono">via Jupiter</span>
      </div>
      {solanaVersion && (
        <p className="mt-2 text-[10px] text-amber-200/80">
          {wrapped ? <>Trades the Solana version of {symbol} ({mint.slice(0, 4)}…{mint.slice(-4)}), a wrapped token backed 1:1 by real {symbol}, priced the same. It lands in your Solana wallet.</> : <>Trades {symbol}'s official Solana token ({mint.slice(0, 4)}…{mint.slice(-4)}), which lands in your Solana wallet.</>}
        </p>
      )}

      {/* The price right now, before anything is typed */}
      <div className="flex justify-between items-baseline mt-2 text-[10px]">
        <span className="flex items-center gap-1.5 text-emerald-200/60">
          <span className="relative flex w-1.5 h-1.5"><span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" /><span className="relative w-1.5 h-1.5 rounded-full bg-emerald-400" /></span>
          Live price
        </span>
        <span className="font-mono text-white font-bold text-[12px]">
          {curUsd > 0 ? priceWith(fmtPrice, curUsd) : "…"}
          {curSol > 0 && <span className="text-emerald-200/50 font-normal text-[10px]"> · {fmtPrice(curSol)} SOL</span>}
        </span>
      </div>

      {/* Available */}
      <div className="flex justify-between mt-1 mb-1.5 text-[10px]">
        <span className="text-emerald-200/50">Avbl</span>
        <span className="font-mono text-emerald-100">
          {!wallet.publicKey ? "—" : isBuy ? (solBal == null ? "…" : `${fmt(solBal, 4)} SOL${solLocal > 0 ? ` · ${localPlain(solBal * solLocal)}` : ""}`) : tokBal == null ? "…" : `${fmt(tokBal.ui)} ${symbol}`}
        </span>
      </div>

      {kind === "market" ? (
        <>
          <div className={field}>
            <span className="text-[10px] text-emerald-200/50 mr-2 shrink-0">{isBuy ? "Total" : "Amount"}</span>
            {isBuy && localMode ? (
              <>
                <span className="text-sm font-black text-emerald-300 mr-1 shrink-0">{cs().trim()}</span>
                <input inputMode="decimal" value={lcl} onChange={(e) => onLocal(clean(e.target.value))} placeholder="0" aria-label={`Amount to pay in ${curCode()}`} className={input} />
              </>
            ) : (
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(clean(e.target.value))} placeholder="0.0" aria-label={isBuy ? "Amount to pay in SOL" : `Amount of ${symbol} to sell`} className={input} />
            )}
            {isBuy && solLocal > 0 ? (
              <button type="button" onClick={() => setInSol((v) => !v)} title={localMode ? "Type the amount in SOL" : `Type the amount in ${curCode()}`} className="ml-2 shrink-0 px-1.5 py-0.5 rounded-md border border-emerald-900/70 text-[10px] font-black text-emerald-200 hover:text-white hover:border-emerald-500">
                {localMode ? curCode() : "SOL"} ⇄
              </button>
            ) : (
              <span className={unit}>{isBuy ? "SOL" : symbol}</span>
            )}
          </div>
          {/* what the amount comes to: the SOL really paid under a typed rupee/dollar amount, and the other way round */}
          <p className="mt-1 px-0.5 text-[10.5px] font-mono text-emerald-200/60 min-h-[15px]">
            {isBuy
              ? Number(amount) > 0
                ? localMode
                  ? <>= <b className="text-emerald-100">{fmt(Number(amount), 6)} SOL</b> paid from your wallet</>
                  : solLocal > 0 ? <>≈ <b className="text-emerald-100">{localPlain(Number(amount) * solLocal)}</b></> : null
                : null
              : Number(amount) > 0 && (fig?.sol > 0 || curSol > 0) && solLocal > 0
              ? <>≈ <b className="text-emerald-100">{localPlain((fig?.sol > 0 ? fig.sol : Number(amount) * curSol) * solLocal)}</b>{fig?.sol > 0 ? ` · ${fmt(fig.sol, 6)} SOL` : ""}</>
              : null}
          </p>
          {isBuy && (
            <div className="flex gap-1.5 mt-1">
              {localMode
                ? [1, 5, 10, 50].map((u) => {
                    const v = nice(u);
                    return (
                      <button key={u} type="button" onClick={() => onLocal(String(v))} className="flex-1 py-1 rounded-md bg-emerald-500/10 border border-emerald-900/70 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/20">
                        {localPlain(v)}
                      </button>
                    );
                  })
                : [0.05, 0.1, 0.5, 1].map((v) => (
                    <button key={v} type="button" onClick={() => setAmount(String(v))} className="flex-1 py-1 rounded-md bg-emerald-500/10 border border-emerald-900/70 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/20">
                      {v} SOL
                    </button>
                  ))}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-1.5">
          <div className={field}>
            <span className="text-[10px] text-emerald-200/50 mr-2 shrink-0">Price</span>
            <input inputMode="decimal" value={lPrice} onChange={(e) => onLPrice(clean(e.target.value))} placeholder="0.0" className={input} />
            <span className={unit}>SOL</span>
          </div>
          <div className="flex items-center justify-between text-[10px] px-0.5">
            <span className="text-emerald-200/50">
              ≈ {usd(lp * solUsd)} per coin
              {limitVsNow != null && Math.abs(limitVsNow) >= 0.05 && (
                <span className={limitVsNow > 0 ? "text-emerald-300" : "text-red-300"}> · {limitVsNow > 0 ? "+" : ""}{limitVsNow.toFixed(1)}% vs now</span>
              )}
            </span>
            <span className="flex gap-1">
              {(isBuy ? [-10, -5] : [5, 10]).map((d) => (
                <button key={d} type="button" disabled={!(curSol > 0)} onClick={() => onLPrice(dec9(curSol * (1 + d / 100)))} className="px-1.5 rounded bg-black/40 border border-emerald-900/70 text-emerald-200 hover:text-white disabled:opacity-40">
                  {d > 0 ? "+" : ""}{d}%
                </button>
              ))}
              <button type="button" disabled={!(curSol > 0)} onClick={() => onLPrice(dec9(curSol))} className="px-1.5 rounded bg-black/40 border border-emerald-900/70 text-emerald-200 hover:text-white disabled:opacity-40">
                Now
              </button>
            </span>
          </div>
          <div className={field}>
            <span className="text-[10px] text-emerald-200/50 mr-2 shrink-0">Amount</span>
            <input inputMode="decimal" value={lAmt} onChange={(e) => onLAmt(clean(e.target.value))} placeholder="0" className={input} />
            <span className={unit}>{symbol}</span>
          </div>
        </div>
      )}

      {/* % slider */}
      <div className="mt-2.5 px-1">
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          value={Math.round(pctNow)}
          onChange={(e) => setPct(Number(e.target.value))}
          disabled={!wallet.publicKey}
          aria-label="Share of balance"
          className={`w-full h-1 ${isBuy ? "accent-emerald-400" : "accent-red-400"} disabled:opacity-40`}
        />
        <div className="flex justify-between">
          {[0, 25, 50, 75, 100].map((p) => (
            <button key={p} type="button" disabled={!wallet.publicKey} onClick={() => setPct(p)} className="text-[9px] font-bold text-emerald-200/50 hover:text-white disabled:opacity-40">
              {p}%
            </button>
          ))}
        </div>
      </div>

      {kind === "limit" && (
        <div className="space-y-1.5 mt-1.5">
          <div className={field}>
            <span className="text-[10px] text-emerald-200/50 mr-2 shrink-0">Total</span>
            {localMode ? (
              <>
                <span className="text-sm font-black text-emerald-300 mr-1 shrink-0">{cs().trim()}</span>
                <input inputMode="decimal" value={lclT} onChange={(e) => onLocalT(clean(e.target.value))} placeholder="0" aria-label={`Order total in ${curCode()}`} className={input} />
              </>
            ) : (
              <input inputMode="decimal" value={lTotal} onChange={(e) => onLTotal(clean(e.target.value))} placeholder="0.0" aria-label="Order total in SOL" className={input} />
            )}
            {solLocal > 0 ? (
              <button type="button" onClick={() => setInSol((v) => !v)} title={localMode ? "Type the total in SOL" : `Type the total in ${curCode()}`} className="ml-2 shrink-0 px-1.5 py-0.5 rounded-md border border-emerald-900/70 text-[10px] font-black text-emerald-200 hover:text-white hover:border-emerald-500">
                {localMode ? curCode() : "SOL"} ⇄
              </button>
            ) : (
              <span className={unit}>SOL</span>
            )}
          </div>
          <div className="flex items-center justify-between text-[10px] px-0.5">
            <span className="text-emerald-200/50 font-mono">
              {localMode ? (lt > 0 ? <>= <b className="text-emerald-100">{fmt(lt, 6)} SOL</b></> : "") : <>≈ {usd(limitUsd)}</>} · min {usd(MIN_ORDER_USD)}
            </span>
            <label className="flex items-center gap-1 text-emerald-200/60">
              <Clock className="w-3 h-3" />
              <select value={expiry} onChange={(e) => setExpiry(e.target.value)} className="bg-black/40 border border-emerald-900/70 rounded px-1 py-0.5 text-emerald-100 outline-none">
                <option value="0">No expiry</option>
                <option value="1">1 day</option>
                <option value="7">7 days</option>
                <option value="30">30 days</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {/* Market estimate */}
      {kind === "market" && (
        <div className="mt-2.5 rounded-lg bg-black/30 border border-emerald-900/60 p-2 text-[11px] space-y-0.5 min-h-[52px]">
          {!(inRaw > 0n) ? (
            <p className="text-emerald-200/50">Enter an amount to see Jupiter's best price across every Solana market.</p>
          ) : quoteErr && !quote ? (
            <p className="text-amber-300">{quoteErr}</p>
          ) : !fig ? (
            <p className="flex items-center gap-1.5 text-emerald-200/60"><Loader2 className="w-3 h-3 animate-spin" /> Finding the best price…</p>
          ) : (
            <>
              <div className="flex justify-between"><span className="text-emerald-200/60">Price per coin</span><span className="font-mono text-white font-bold">{fmtP(fig.priceSol)} SOL <span className="text-emerald-200/50 font-normal">({usd(fig.priceSol * solUsd)})</span></span></div>
              <div className="flex justify-between"><span className="text-emerald-200/60">You {isBuy ? "receive" : "get"} about</span><span className="font-mono text-white font-bold">{isBuy ? `${fmt(fig.coins)} ${symbol}` : `${fmt(fig.sol)} SOL`}</span></div>
              {quote.priceImpact != null && (
                <div className="flex justify-between"><span className="text-emerald-200/60">Price impact</span><span className={`font-mono ${quote.priceImpact > 5 ? "text-red-400 font-black" : quote.priceImpact > 1 ? "text-amber-300" : "text-emerald-300"}`}>{quote.priceImpact < 0.01 ? "<0.01" : quote.priceImpact.toFixed(2)}%</span></div>
              )}
              {quoting && <p className="text-[9px] text-emerald-200/40 text-right">updating…</p>}
            </>
          )}
        </div>
      )}
      {noSell && kind === "market" && (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-red-500/10 border border-red-500/50 p-2 text-[11px] text-red-200">
          <AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" /> {NO_SELL_MSG}
        </p>
      )}

      <button
        type="button"
        onClick={openReview}
        disabled={busy || (wallet.publicKey && !ready)}
        className={`mt-2.5 w-full py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${
          !wallet.publicKey ? "bg-emerald-500/20 border border-emerald-400/60 text-emerald-100" : isBuy ? "bg-emerald-500 hover:bg-emerald-400 text-black" : "bg-red-500 hover:bg-red-400 text-white"
        }`}
      >
        {busy && !review ? <Loader2 className="w-4 h-4 animate-spin" /> : !wallet.publicKey ? <Wallet className="w-4 h-4" /> : null}
        {btnLabel}
      </button>
      {wallet.publicKey && isBuy && (kind === "market" ? mktTooMuch : limTooMuch) && (
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-emerald-200/70">
          <span>Top up your wallet with rupees:</span>
          <UpiButton compact />
        </div>
      )}

      {result && (
        <div className={`mt-2.5 rounded-xl p-2.5 text-[11px] border ${result.ok ? "bg-emerald-500/10 border-emerald-500/50 text-emerald-100" : result.wait ? "bg-amber-500/10 border-amber-500/50 text-amber-100" : "bg-red-500/10 border-red-500/50 text-red-200"}`}>
          <p className="font-bold flex items-start gap-1.5">{result.wait ? <Loader2 className="w-3.5 h-3.5 mt-px shrink-0 animate-spin" /> : result.ok ? <Check className="w-3.5 h-3.5 mt-px shrink-0 text-emerald-400" /> : <AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" />}{result.text}</p>
          {result.signature && (
            <p className="mt-1 text-emerald-200/70">
              {result.ok ? "Confirmed on Solana and shown in your wallet's activity. " : "Transaction "}
              <button type="button" onClick={() => copy(result.signature, "sig")} className="inline-flex items-center gap-1 text-emerald-300 hover:text-white font-mono">
                {copied === "sig" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {result.signature.slice(0, 8)}…
              </button>
            </p>
          )}
        </div>
      )}

      <TradeSuccess data={success} onClose={() => setSuccess(null)} />

      {wallet.publicKey && (
        <ProfitLock owner={owner} mint={mint} symbol={symbol} tokUi={tokBal?.ui || 0} curUsd={curUsd} solUsd={solUsd} onPreset={applyPreset} trades={trades} />
      )}

      {/* Open orders / My trades */}
      {wallet.publicKey && (
        <div className="mt-3">
          <div className="flex gap-4 border-b border-emerald-900/60 mb-1.5">
            {[
              ["orders", `Open orders (${orders.length})`],
              ["trades", "My trades"],
            ].map(([k, label]) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={`pb-1 -mb-px text-[11px] font-bold border-b-2 ${tab === k ? "text-white border-emerald-400" : "text-emerald-200/50 border-transparent"}`}>
                {label}
              </button>
            ))}
          </div>
          {tab === "orders" ? (
            orders.length === 0 ? (
              <p className="text-[10px] text-emerald-200/40 py-1">No open limit orders for {symbol}.</p>
            ) : (
              <ul className="space-y-1">
                {orders.map((o) => {
                  const f = orderFig(o);
                  return (
                    <li key={o.orderKey} className="flex items-center gap-2 text-[10px] bg-black/30 border border-emerald-900/50 rounded-lg px-2 py-1.5">
                      <span className={`font-black ${f.buy ? "text-emerald-300" : "text-red-300"}`}>{f.buy ? "BUY" : "SELL"}</span>
                      <span className="flex-1 min-w-0 font-mono text-emerald-100 truncate">
                        {fmt(f.coins)} @ {fmtP(f.price)} SOL
                        {f.filled > 0 && <span className="text-emerald-200/50"> · {f.filled.toFixed(0)}% filled</span>}
                      </span>
                      <button type="button" disabled={busy} onClick={() => cancel(o)} className="px-1.5 py-0.5 rounded bg-red-500/10 border border-red-900/60 text-red-200 hover:bg-red-500/20 disabled:opacity-40">
                        Cancel
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : trades.length === 0 ? (
            <p className="text-[10px] text-emerald-200/40 py-1">No trades of {symbol} from this device yet.</p>
          ) : (
            <ul className="space-y-1">
              {trades.map((t) => (
                <li key={t.signature} className="flex items-center justify-between gap-2 text-[10px]">
                  <span className={t.side === "buy" ? "text-emerald-300 font-bold" : "text-red-300 font-bold"}>
                    {t.kind === "limit" ? "Limit " : ""}{t.side === "buy" ? "Buy" : "Sell"}
                  </span>
                  <span className="text-emerald-100 font-mono truncate">{t.side === "buy" ? `${fmt(t.spent, 4)} SOL → ${fmt(t.got)}` : `${fmt(t.spent)} → ${fmt(t.got, 4)} SOL`}</span>
                  <button type="button" onClick={() => copy(t.signature, t.signature)} title="Copy transaction ID" className="text-emerald-200/50 hover:text-white">
                    {copied === t.signature ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <p className="mt-3 flex items-start gap-1.5 text-[10px] text-emerald-200/50">
        <Bot className={`w-3.5 h-3.5 shrink-0 ${calm?.trouble ? "text-amber-300" : "text-emerald-400"}`} />
        <span>
          {calm?.trouble ? <span className="text-amber-200">Trade robot: {calm.trouble}</span> : <><b className="text-emerald-300">Trade robot on duty.</b> It checks the price up to your last tap, test-runs every order on Solana and reads back what really moved.</>} Coins go straight to your wallet; CreateCrypto never holds your funds.
        </span>
      </p>

      {/* Review: live up to the last tap */}
      {rv && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 p-3" onClick={() => !busy && setReview(null)}>
          <div data-review={rv.kind} className={`w-full max-w-sm max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl bg-[#07120d] border ${isBuy ? "border-emerald-500/60" : "border-red-500/60"} p-4 shadow-2xl`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className={`text-sm font-black ${isBuy ? "text-emerald-300" : "text-red-300"}`}>
                Confirm {rv.kind === "limit" ? "limit " : ""}{side} · {symbol}
              </h3>
              <button type="button" disabled={busy} onClick={() => setReview(null)} className="text-emerald-200/60 hover:text-white disabled:opacity-40" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <LivePrice usd={curUsd} sol={curSol} side={side} since={conf?.usd || base.current.usd} sinceText={conf ? "since you confirmed" : "since you opened this"} label={conf ? "Live price while you sign" : "Live price"} />
            {rv.moved && (
              <p className="mb-2 rounded-lg bg-amber-500/10 border border-amber-500/50 p-2 text-[11px] text-amber-200">
                {rv.moved} These are the live figures now; confirm again only if they&apos;re fine.
              </p>
            )}
            <div className="rounded-xl bg-[#040a07] border border-emerald-900/60 p-3 text-[12px] space-y-1.5">
              <div className="flex justify-between gap-3">
                <span className="text-emerald-200/60 whitespace-nowrap">
                  {market ? `You ${isBuy ? "pay" : "get"} per coin` : `${isBuy ? "Buy" : "Sell"} at`}
                  {market && <span className="block text-[10px]">all fees included</span>}
                </span>
                <span className="text-right font-mono font-black text-white">
                  {fmtPrice(rv.priceSol)} SOL
                  <span className="block text-[10px] font-normal text-emerald-200/60">
                    {solUsd > 0 ? priceWith(fmtPrice, rv.priceSol * solUsd) : "—"}
                    {rv.vsNow != null && (
                      <span className={Math.abs(rv.vsNow) < 1 ? "" : (isBuy ? rv.vsNow > 0 : rv.vsNow < 0) ? "text-red-300" : "text-emerald-300"}>
                        {market ? ` · ${Math.abs(rv.vsNow).toFixed(2)}% ${rv.vsNow > 0 ? "over" : "under"} live` : ` · ${Math.abs(rv.vsNow).toFixed(2)}% ${rv.vsNow > 0 ? "above" : "below"} the live price`}
                      </span>
                    )}
                  </span>
                </span>
              </div>
              <div className="border-t border-emerald-900/60 my-1" />
              <div className="flex justify-between"><span className="text-emerald-200/60">{isBuy ? "You pay" : "You sell"}</span><span className="font-mono text-white">{isBuy ? `${fmt(rv.sol)} SOL` : `${fmt(rv.coins)} ${symbol}`}</span></div>
              <div className="flex justify-between"><span className="text-emerald-200/60">You {market ? "receive about" : "get"}</span><span className="font-mono font-bold text-white">{isBuy ? `${fmt(rv.coins)} ${symbol}` : `${fmt(rv.sol)} SOL`}</span></div>
              {market ? (
                <>
                  <div className="flex justify-between"><span className="text-emerald-200/60">At least</span><span className="font-mono text-emerald-100">{fmt(rv.minOut)} {isBuy ? symbol : "SOL"}</span></div>
                  {rv.impact != null && <div className="flex justify-between"><span className="text-emerald-200/60">Price impact</span><span className={`font-mono ${rv.impact > 5 ? "text-red-400 font-black" : rv.impact > 1 ? "text-amber-300" : "text-emerald-300"}`}>{rv.impact < 0.01 ? "<0.01" : rv.impact.toFixed(2)}%</span></div>}
                  <div className="flex justify-between"><span className="text-emerald-200/60">CreateCrypto fee</span><span className="font-mono text-emerald-300">{rv.siteFee > 0 ? `${fmt(rv.siteFee)} SOL` : "0% (free)"}</span></div>
                  {rv.jupFeeBps > 0 && <div className="flex justify-between"><span className="text-emerald-200/60">Jupiter fee</span><span className="font-mono text-emerald-100">{(rv.jupFeeBps / 100).toFixed(2)}%</span></div>}
                  {rv.route && <div className="flex justify-between gap-2"><span className="text-emerald-200/60">Route</span><span className="text-emerald-100 truncate">{rv.route}</span></div>}
                </>
              ) : (
                <>
                  <div className="flex justify-between"><span className="text-emerald-200/60">Order value</span><span className="font-mono text-emerald-100">{usd(rv.sol * solUsd)}</span></div>
                  <div className="flex justify-between"><span className="text-emerald-200/60">Expires</span><span className="text-emerald-100">{rv.expiry ? `in ${rv.expiry} day${rv.expiry > 1 ? "s" : ""}` : "Never (cancel any time)"}</span></div>
                  <div className="flex justify-between"><span className="text-emerald-200/60">CreateCrypto fee</span><span className="font-mono text-emerald-300">{rv.siteFee > 0 ? `${fmt(rv.siteFee)} SOL, paid now` : "0% (free)"}</span></div>
                  <div className="flex justify-between"><span className="text-emerald-200/60">Jupiter fee</span><span className="text-emerald-100">0.1% when it fills</span></div>
                </>
              )}
            </div>
            <RobotChecks list={checks} />
            {rv.kind === "limit" && (
              <p className="mt-2 text-[10px] text-emerald-200/60">
                Your {isBuy ? "SOL" : symbol} is held in Jupiter&apos;s on-chain limit-order program until the order fills or you cancel it. It fills only at your price or better. {rv.siteFee > 0 ? "CreateCrypto's fee is paid in SOL when you place the order and isn't refunded if you cancel it." : "CreateCrypto charges no fee (0%); Jupiter takes 0.1% only when it fills."}
              </p>
            )}
            {warns.length > 0 && !busy && (
              <div className="mt-2 rounded-lg bg-red-500/10 border border-red-500/50 p-2 text-[11px] text-red-200 space-y-1">
                {warns.map(([id, text]) => (
                  <p key={id} className="flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" /> {text}</p>
                ))}
                <label className="flex items-center gap-2 pt-1 font-bold text-red-100">
                  <input type="checkbox" checked={acked} onChange={(e) => setAck(e.target.checked ? warns.map(([id]) => id) : [])} className="accent-red-500" /> I understand, continue anyway
                </label>
              </div>
            )}
            <div className="grid grid-cols-[auto_1fr] gap-2 mt-3">
              <button type="button" disabled={busy} onClick={() => setReview(null)} className="px-4 py-2.5 rounded-xl border border-emerald-900/70 text-xs font-bold text-emerald-100 hover:bg-white/5 disabled:opacity-50">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || stale || blocked || !acked}
                onClick={confirm}
                className={`py-2.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50 ${isBuy ? "bg-emerald-500 hover:bg-emerald-400 text-black" : "bg-red-500 hover:bg-red-400 text-white"}`}
              >
                {busy || stale ? <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5 shrink-0" />}
                <span className="tabular-nums">{busy ? step || "Working…" : stale ? "Getting the live price…" : market ? `${isBuy ? "Buy" : "Sell"} at ${solUsd > 0 ? priceWith(fmtPrice, rv.priceSol * solUsd) : `${fmtPrice(rv.priceSol)} SOL`}` : `Place limit ${side}`}</span>
              </button>
            </div>
            <p className="mt-2 text-[10px] text-emerald-200/50 text-center">
              {market ? `Jupiter's price, ${age < 1500 ? "just now" : `${Math.round(age / 1000)} s ago`}. More than ${MOVE_LIMIT}% worse = nothing is signed.` : "Test-run on Solana before your wallet signs."}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
