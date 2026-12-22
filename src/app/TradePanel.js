"use client";

import { currentRef } from "./referral";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Check, Copy, Loader2, ShieldCheck, Wallet, AlertTriangle, X, Clock } from "lucide-react";
import { UpiButton } from "./BuyWithUpi";
import { SOL_MINT, getQuote, executeTrade, savedTrades, saveTrade, jupDecimals, sellRoute, NO_SELL_MSG, SITE_FEE_BPS } from "./jupiterSwap";
import TradeSuccess from "./TradeSuccess";
import { placeLimitOrder, cancelLimitOrder, openLimitOrders, MIN_ORDER_USD } from "./jupiterLimit";

// Buy and sell any Solana coin from its page, laid out like an exchange order box: Buy/Sell,
// Market/Limit, price, amount, a % slider, total. Jupiter routes market trades (plus the site's
// 0.25% fee) and keeps limit orders in its on-chain limit-order program. The visitor's wallet signs
// everything, so trades appear in that wallet's activity and the coins in its balance.
//
// Protection, in layers: (1) every order opens a review with the exact price per coin, the price
// on the page and the difference, and risky orders need a tick; (2) a market trade is re-priced
// for the wallet right before signing and stops if the price got worse than what was reviewed;
// (3) every transaction is simulated before the wallet is asked; (4) the wallet shows its own preview.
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
const usd = (n) => (Number.isFinite(n) && n > 0 ? (n >= 0.01 ? `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : `$${fmtP(n)}`) : "—");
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
  // The bar's Buy / Sell buttons switch the side
  useEffect(() => {
    if (!sideReq?.side) return;
    setSide(sellOnly ? "sell" : sideReq.side);
    setAmount("");
    setLAmt("");
    setLTotal("");
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideReq?.n]);
  const [kind, setKind] = useState("market");
  const [amount, setAmount] = useState(""); // market: SOL to pay (buy) or coins to sell
  const [lPrice, setLPrice] = useState(""); // limit: SOL per coin
  const [lAmt, setLAmt] = useState(""); // limit: coins
  const [lTotal, setLTotal] = useState(""); // limit: SOL
  const [expiry, setExpiry] = useState("0"); // days, 0 = never
  const [decimals, setDecimals] = useState(null);
  const [solBal, setSolBal] = useState(null);
  const [tokBal, setTokBal] = useState(null); // { raw: bigint, ui: number }
  const [px, setPx] = useState({ sol: 0, coin: 0 }); // USD prices from Jupiter
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [review, setReview] = useState(null);
  const [ack, setAck] = useState(false);
  const [step, setStep] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { ok, text, signature }
  const [success, setSuccess] = useState(null); // success screen after a trade
  const [trades, setTrades] = useState([]);
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState("orders");
  const [copied, setCopied] = useState("");
  const qSeq = useRef(0);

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
    const id = setInterval(loadBalances, 20000);
    return () => clearInterval(id);
  }, [loadBalances]);

  const loadOrders = useCallback(async () => {
    if (!owner) return setOrders([]);
    try {
      const all = await openLimitOrders(owner);
      setOrders(all.filter((o) => o.inputMint === mint || o.outputMint === mint));
    } catch {}
  }, [owner, mint]);
  useEffect(() => {
    loadOrders();
    const id = setInterval(loadOrders, 20000);
    return () => clearInterval(id);
  }, [loadOrders]);

  useEffect(() => {
    setTrades(owner ? savedTrades(owner).filter((t) => t.mint === mint).slice(0, 8) : []);
  }, [owner, mint, result]);

  // The coin's current price in SOL: the page's live price, else Jupiter's
  const curUsd = priceUsd > 0 ? priceUsd : px.coin;
  const curSol = px.sol > 0 && curUsd > 0 ? curUsd / px.sol : 0;

  // ---------- Market ----------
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
          setQuote(q);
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
    const id = setInterval(run, 10000);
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
    if (kind === "limit" && !lPrice && curSol > 0) setLPrice(dec9(curSol) || String(curSol));
  }, [kind, curSol, lPrice]);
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
  const limitUsd = lt * px.sol;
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

  // ---------- Review (layer 1) ----------
  const warnsFor = (r) => {
    const w = [];
    if (r.kind === "market") {
      if (r.impact != null && r.impact > 5) w.push(`High price impact: this trade moves the price by ${r.impact.toFixed(1)}%.`);
      if (r.vsNow != null && (side === "buy" ? r.vsNow > 3 : r.vsNow < -3))
        w.push(`You ${side === "buy" ? "pay" : "get"} ${Math.abs(r.vsNow).toFixed(1)}% ${side === "buy" ? "more" : "less"} per coin than the price shown on this page.`);
    } else if (r.vsNow != null) {
      if (side === "buy" && r.vsNow > 0) w.push(`Your buy price is ${r.vsNow.toFixed(1)}% above the current price; a market buy would be cheaper.`);
      if (side === "sell" && r.vsNow < 0) w.push(`Your sell price is ${Math.abs(r.vsNow).toFixed(1)}% below the current price; a market sell would pay more.`);
    }
    return w;
  };

  const openReview = async () => {
    setResult(null);
    if (!wallet.publicKey) return setVisible(true);
    if (!wallet.signTransaction) return setResult({ ok: false, text: "This wallet can't sign here. Try Phantom, Solflare or Backpack." });
    if (kind === "market") {
      if (!fig || inRaw <= 0n || mktTooMuch) return;
      const r = {
        kind: "market",
        side,
        sol: fig.sol,
        coins: fig.coins,
        minOut: fig.minOut,
        priceSol: fig.priceSol,
        impact: quote.priceImpact,
        route: quote.route,
        siteFee: Number(quote.siteFeeLamports) / 1e9,
        jupFeeBps: quote.feeBps,
        slippageBps: quote.slippageBps,
        vsNow: curSol > 0 && fig.priceSol > 0 ? (fig.priceSol / curSol - 1) * 100 : null,
      };
      r.warns = warnsFor(r);
      setAck(false);
      return setReview(r);
    }
    if (!(lp > 0 && la > 0 && lt > 0) || decimals == null || limTooMuch) return;
    if (px.sol > 0 && limitUsd < MIN_ORDER_USD) return setResult({ ok: false, text: `Limit orders must be worth at least $${MIN_ORDER_USD} (this one is ${usd(limitUsd)}).` });
    if (side === "buy") {
      const coinsRaw = toRaw(dec9(la) || lAmt, decimals);
      if ((await sellRoute(mint, coinsRaw.toString())) === "no") return setResult({ ok: false, text: NO_SELL_MSG });
    }
    const r = { kind: "limit", side, sol: lt, coins: la, priceSol: lp, vsNow: limitVsNow, expiry: Number(expiry), siteFee: (lt * SITE_FEE_BPS) / 10000 };
    r.warns = warnsFor(r);
    setAck(false);
    setReview(r);
  };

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
    setResult({ ok: false, text });
    setReview(null);
  };

  // ---------- Confirm (layers 2-4) ----------
  const confirm = async () => {
    if (!review || busy) return;
    if (review.warns.length && !ack) return;
    setBusy(true);
    try {
      if (review.kind === "market") {
        setStep("Re-checking the price for your wallet…");
        const q = await getQuote({ inputMint: side === "buy" ? SOL_MINT : mint, outputMint: side === "buy" ? mint : SOL_MINT, amount: inRaw.toString(), taker: owner, connection, referrer: currentRef(owner) });
        const f = figures(q);
        const worse = f && review.priceSol > 0 ? (side === "buy" ? (f.priceSol / review.priceSol - 1) * 100 : (1 - f.priceSol / review.priceSol) * 100) : 0;
        if (f && worse > MOVE_LIMIT) {
          // Price got worse since the review: show the new figures and ask again
          setQuote(q);
          const r = { ...review, sol: f.sol, coins: f.coins, minOut: f.minOut, priceSol: f.priceSol, impact: q.priceImpact, route: q.route, siteFee: Number(q.siteFeeLamports) / 1e9, vsNow: curSol > 0 ? (f.priceSol / curSol - 1) * 100 : null, moved: worse };
          r.warns = warnsFor(r);
          setAck(false);
          setReview(r);
          return;
        }
        const res = await executeTrade({ quote: q, wallet, connection, onStep: setStep });
        const spent = rawToUi(res.inAmount, side === "buy" ? 9 : decimals);
        const got = rawToUi(res.outAmount, side === "buy" ? decimals : 9);
        const ab = q.via === "swap" ? "about " : "";
        saveTrade(owner, { mint, symbol, side, kind: "market", spent, got, solUsd: px.sol || 0, signature: res.signature, t: Date.now() });
        setAmount("");
        finish(side === "buy" ? `Bought ${ab}${fmt(got)} ${symbol} for ${fmt(spent)} SOL` : `Sold ${fmt(spent)} ${symbol} for ${ab}${fmt(got)} SOL`, res.signature, {
          side,
          title: side === "buy" ? "Purchase successful!" : "Sale successful!",
          subtitle: side === "buy" ? `${ab}${fmt(got)} ${symbol} are now in your wallet.` : `${ab}${fmt(got)} SOL is now in your wallet.`,
          lines: side === "buy"
            ? [["You paid", `${fmt(spent)} SOL`], ["You received", `${ab}${fmt(got)} ${symbol}`]]
            : [["You sold", `${fmt(spent)} ${symbol}`], ["You received", `${ab}${fmt(got)} SOL`]],
          note: "Confirmed on Solana. It also shows in your wallet's activity.",
        });
      } else {
        const coinsRaw = toRaw(dec9(la) || lAmt, decimals);
        const solRaw = toRaw(dec9(lt), 9);
        const expiredAt = review.expiry > 0 ? Math.floor(Date.now() / 1000) + review.expiry * 86400 : null;
        const { signature, siteFeeLamports } = await placeLimitOrder({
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
        setLAmt("");
        setLTotal("");
        setTab("orders");
        finish(`Limit ${side} placed: ${fmt(la)} ${symbol} at ${fmtP(lp)} SOL each. Jupiter fills it when the price gets there.`, signature, {
          side,
          title: side === "buy" ? "Limit buy placed!" : "Limit sell placed!",
          subtitle: "Jupiter fills it when the price gets there.",
          lines: [["Amount", `${fmt(la)} ${symbol}`], ["Price", `${fmtP(lp)} SOL each`], ["Total", `${fmt(lt)} SOL`], ...(siteFeeLamports > 0n ? [["CreateCrypto fee", `${fmt(Number(siteFeeLamports) / 1e9)} SOL`]] : [])],
          note: "See or cancel it under Open orders.",
        });
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setStep("");
    }
  };

  const cancel = async (o) => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const signature = await cancelLimitOrder({ order: o.orderKey, wallet, connection, onStep: setStep });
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

      {/* Available */}
      <div className="flex justify-between mt-2 mb-1.5 text-[10px]">
        <span className="text-emerald-200/50">Avbl</span>
        <span className="font-mono text-emerald-100">
          {!wallet.publicKey ? "—" : isBuy ? (solBal == null ? "…" : `${fmt(solBal, 4)} SOL`) : tokBal == null ? "…" : `${fmt(tokBal.ui)} ${symbol}`}
        </span>
      </div>

      {kind === "market" ? (
        <>
          <div className={field}>
            <span className="text-[10px] text-emerald-200/50 mr-2 shrink-0">{isBuy ? "Total" : "Amount"}</span>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(clean(e.target.value))} placeholder="0.0" className={input} />
            <span className={unit}>{isBuy ? "SOL" : symbol}</span>
          </div>
          {isBuy && (
            <div className="flex gap-1.5 mt-1.5">
              {[0.05, 0.1, 0.5, 1].map((v) => (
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
              ≈ {usd(lp * px.sol)} per coin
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
            <input inputMode="decimal" value={lTotal} onChange={(e) => onLTotal(clean(e.target.value))} placeholder="0.0" className={input} />
            <span className={unit}>SOL</span>
          </div>
          <div className="flex items-center justify-between text-[10px] px-0.5">
            <span className="text-emerald-200/50">≈ {usd(limitUsd)} · min ${MIN_ORDER_USD}</span>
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
              <div className="flex justify-between"><span className="text-emerald-200/60">Price per coin</span><span className="font-mono text-white font-bold">{fmtP(fig.priceSol)} SOL <span className="text-emerald-200/50 font-normal">({usd(fig.priceSol * px.sol)})</span></span></div>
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
        <div className={`mt-2.5 rounded-xl p-2.5 text-[11px] border ${result.ok ? "bg-emerald-500/10 border-emerald-500/50 text-emerald-100" : "bg-red-500/10 border-red-500/50 text-red-200"}`}>
          <p className="font-bold flex items-start gap-1.5">{result.ok ? <Check className="w-3.5 h-3.5 mt-px shrink-0 text-emerald-400" /> : <AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" />}{result.text}</p>
          {result.signature && (
            <p className="mt-1 text-emerald-200/70">
              Confirmed on Solana and shown in your wallet's activity.{" "}
              <button type="button" onClick={() => copy(result.signature, "sig")} className="inline-flex items-center gap-1 text-emerald-300 hover:text-white font-mono">
                {copied === "sig" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {result.signature.slice(0, 8)}…
              </button>
            </p>
          )}
        </div>
      )}

      <TradeSuccess data={success} onClose={() => setSuccess(null)} />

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
        <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-400/70" />
        Every order is reviewed, re-priced and checked before your wallet signs. Coins go straight to your wallet; CreateCrypto never holds your funds.
      </p>

      {/* Review (layer 1) */}
      {review && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 p-3" onClick={() => !busy && setReview(null)}>
          <div className={`w-full max-w-sm rounded-2xl bg-[#07120d] border ${isBuy ? "border-emerald-500/60" : "border-red-500/60"} p-4 shadow-2xl`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className={`text-sm font-black ${isBuy ? "text-emerald-300" : "text-red-300"}`}>
                Confirm {review.kind === "limit" ? "limit " : ""}{side} · {symbol}
              </h3>
              <button type="button" disabled={busy} onClick={() => setReview(null)} className="text-emerald-200/60 hover:text-white" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            {review.moved != null && (
              <p className="mb-2 rounded-lg bg-amber-500/10 border border-amber-500/50 p-2 text-[11px] text-amber-200">
                The price moved {review.moved.toFixed(1)}% against you since you reviewed. These are the new figures; confirm again only if they're fine.
              </p>
            )}
            <div className="rounded-xl bg-black/40 border border-emerald-900/60 p-3 text-[12px] space-y-1.5">
              <div className="flex justify-between gap-3">
                <span className="text-emerald-200/60">{review.kind === "limit" ? `${isBuy ? "Buy" : "Sell"} at` : "Price per coin"}</span>
                <span className="text-right font-mono font-black text-white">
                  {fmtP(review.priceSol)} SOL
                  <span className="block text-[10px] font-normal text-emerald-200/60">{usd(review.priceSol * px.sol)}{review.kind === "market" ? " · fees included" : ""}</span>
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-emerald-200/60">Current price</span>
                <span className="text-right font-mono text-emerald-100">
                  {curSol > 0 ? `${fmtP(curSol)} SOL` : "—"}
                  {review.vsNow != null && (
                    <span className={`block text-[10px] ${Math.abs(review.vsNow) < 1 ? "text-emerald-200/60" : (isBuy ? review.vsNow > 0 : review.vsNow < 0) ? "text-red-300" : "text-emerald-300"}`}>
                      {review.kind === "market"
                        ? `you ${isBuy ? "pay" : "get"} ${Math.abs(review.vsNow).toFixed(2)}% ${review.vsNow > 0 ? "more" : "less"}${Math.abs(review.vsNow) >= 0.5 ? " (fees + impact)" : ""}`
                        : `your price is ${Math.abs(review.vsNow).toFixed(2)}% ${review.vsNow > 0 ? "above" : "below"} it`}
                    </span>
                  )}
                </span>
              </div>
              <div className="border-t border-emerald-900/60 my-1" />
              <div className="flex justify-between"><span className="text-emerald-200/60">{isBuy ? "You pay" : "You sell"}</span><span className="font-mono text-white">{isBuy ? `${fmt(review.sol)} SOL` : `${fmt(review.coins)} ${symbol}`}</span></div>
              <div className="flex justify-between"><span className="text-emerald-200/60">You {review.kind === "limit" ? "get" : "receive about"}</span><span className="font-mono font-bold text-white">{isBuy ? `${fmt(review.coins)} ${symbol}` : `${fmt(review.sol)} SOL`}</span></div>
              {review.kind === "market" ? (
                <>
                  <div className="flex justify-between"><span className="text-emerald-200/60">At least</span><span className="font-mono text-emerald-100">{fmt(review.minOut)} {isBuy ? symbol : "SOL"}</span></div>
                  {review.impact != null && <div className="flex justify-between"><span className="text-emerald-200/60">Price impact</span><span className={`font-mono ${review.impact > 5 ? "text-red-400 font-black" : review.impact > 1 ? "text-amber-300" : "text-emerald-300"}`}>{review.impact < 0.01 ? "<0.01" : review.impact.toFixed(2)}%</span></div>}
                  <div className="flex justify-between"><span className="text-emerald-200/60">CreateCrypto fee</span><span className="font-mono text-emerald-300">{review.siteFee > 0 ? `${fmt(review.siteFee)} SOL` : "0% (free)"}</span></div>
                  {review.jupFeeBps > 0 && <div className="flex justify-between"><span className="text-emerald-200/60">Jupiter fee</span><span className="font-mono text-emerald-100">{(review.jupFeeBps / 100).toFixed(2)}%</span></div>}
                  {review.route && <div className="flex justify-between gap-2"><span className="text-emerald-200/60">Route</span><span className="text-emerald-100 truncate">{review.route}</span></div>}
                </>
              ) : (
                <>
                  <div className="flex justify-between"><span className="text-emerald-200/60">Order value</span><span className="font-mono text-emerald-100">{usd(review.sol * px.sol)}</span></div>
                  <div className="flex justify-between"><span className="text-emerald-200/60">Expires</span><span className="text-emerald-100">{review.expiry ? `in ${review.expiry} day${review.expiry > 1 ? "s" : ""}` : "Never (cancel any time)"}</span></div>
                  <div className="flex justify-between"><span className="text-emerald-200/60">CreateCrypto fee</span><span className="font-mono text-emerald-300">{review.siteFee > 0 ? `${fmt(review.siteFee)} SOL, paid now` : "0% (free)"}</span></div>
                  <div className="flex justify-between"><span className="text-emerald-200/60">Jupiter fee</span><span className="text-emerald-100">0.1% when it fills</span></div>
                </>
              )}
            </div>
            {review.kind === "limit" && (
              <p className="mt-2 text-[10px] text-emerald-200/60">
                Your {isBuy ? "SOL" : symbol} is held in Jupiter's on-chain limit-order program until the order fills or you cancel it. It fills only at your price or better. {review.siteFee > 0 ? "CreateCrypto's fee is paid in SOL when you place the order and isn't refunded if you cancel it." : "CreateCrypto charges no fee (0%); Jupiter takes 0.1% only when it fills."}
              </p>
            )}
            {review.warns.length > 0 && (
              <div className="mt-2 rounded-lg bg-red-500/10 border border-red-500/50 p-2 text-[11px] text-red-200 space-y-1">
                {review.warns.map((w) => (
                  <p key={w} className="flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" /> {w}</p>
                ))}
                <label className="flex items-center gap-2 pt-1 font-bold text-red-100">
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="accent-red-500" /> I understand, continue anyway
                </label>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button type="button" disabled={busy} onClick={() => setReview(null)} className="py-2.5 rounded-xl border border-emerald-900/70 text-xs font-bold text-emerald-100 hover:bg-white/5 disabled:opacity-50">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || (review.warns.length > 0 && !ack)}
                onClick={confirm}
                className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50 ${isBuy ? "bg-emerald-500 hover:bg-emerald-400 text-black" : "bg-red-500 hover:bg-red-400 text-white"}`}
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                {busy ? step || "Working…" : "Confirm & sign"}
              </button>
            </div>
            <p className="mt-2 text-[10px] text-emerald-200/40 text-center">
              {review.kind === "market" ? `Re-priced for your wallet before signing; stops if it got more than ${MOVE_LIMIT}% worse.` : "Checked by simulation before your wallet signs."}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
