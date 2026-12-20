"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { ArrowDownUp, Check, Copy, Loader2, ShieldCheck, Wallet, AlertTriangle } from "lucide-react";
import { SOL_MINT, getQuote, executeTrade, savedTrades, saveTrade, jupDecimals } from "./jupiterSwap";

// Buy and sell any Solana coin from its page. Jupiter routes and lands the trade; the visitor's
// wallet signs it, so the trade appears in that wallet's activity and the coins in its balance.
const SOL_KEEP = 0.01; // left in the wallet for network fees and the coin's token account
const fmt = (n, d = 6) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(2) + "B";
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(2) + "M";
  if (Math.abs(v) >= 1e3) return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return v.toLocaleString(undefined, { maximumSignificantDigits: d });
};
const toRaw = (ui, dec) => {
  const [i, f = ""] = String(ui).replace(/,/g, "").split(".");
  try {
    return BigInt((i || "0") + (f + "0".repeat(dec)).slice(0, dec));
  } catch {
    return 0n;
  }
};

export default function TradePanel({ mint, symbol }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const owner = wallet.publicKey?.toBase58() || "";
  const [side, setSide] = useState("buy");
  const [amount, setAmount] = useState("");
  const [decimals, setDecimals] = useState(null);
  const [solBal, setSolBal] = useState(null);
  const [tokBal, setTokBal] = useState(null); // { raw: bigint, ui: number }
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [step, setStep] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { ok, text, signature }
  const [trades, setTrades] = useState([]);
  const [copied, setCopied] = useState("");
  const qSeq = useRef(0);

  // The coin's decimals (Token and Token-2022 mints both parse)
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

  const loadBalances = useCallback(async () => {
    if (!wallet.publicKey) {
      setSolBal(null);
      setTokBal(null);
      return;
    }
    try {
      const [lamports, accts] = await Promise.all([
        connection.getBalance(wallet.publicKey, "confirmed"),
        connection.getParsedTokenAccountsByOwner(wallet.publicKey, { mint: new PublicKey(mint) }, "confirmed"),
      ]);
      setSolBal(lamports / LAMPORTS_PER_SOL);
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

  useEffect(() => {
    setTrades(owner ? savedTrades(owner).filter((t) => t.mint === mint).slice(0, 5) : []);
  }, [owner, mint, result]);

  // Amount in smallest units of what is being spent
  const inRaw = useMemo(() => {
    if (!amount || !(Number(amount) > 0)) return 0n;
    if (side === "buy") return toRaw(amount, 9);
    return decimals == null ? 0n : toRaw(amount, decimals);
  }, [amount, side, decimals]);

  // Live quote: 0.4 s after typing, then every 10 s
  useEffect(() => {
    setQuote(null);
    setQuoteErr("");
    setResult(null);
    if (inRaw <= 0n) return;
    const seq = ++qSeq.current;
    const run = async () => {
      setQuoting(true);
      try {
        const q = await getQuote({
          inputMint: side === "buy" ? SOL_MINT : mint,
          outputMint: side === "buy" ? mint : SOL_MINT,
          amount: inRaw.toString(),
        });
        if (seq === qSeq.current) {
          setQuote(q);
          setQuoteErr("");
        }
      } catch (e) {
        if (seq === qSeq.current) setQuoteErr(String(e?.message || "No price right now"));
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
  }, [inRaw, side, mint]);

  const outUi = quote && decimals != null ? Number(quote.outAmount) / 10 ** (side === "buy" ? decimals : 9) : null;
  const minUi = quote && decimals != null ? Number(quote.minOut) / 10 ** (side === "buy" ? decimals : 9) : null;
  const outSym = side === "buy" ? symbol : "SOL";
  const tooMuch =
    side === "buy" ? solBal != null && Number(amount) > Math.max(0, solBal - SOL_KEEP) : tokBal != null && inRaw > tokBal.raw;

  const presetsBuy = [0.05, 0.1, 0.5, 1];
  const setPct = (p) => {
    if (!tokBal || decimals == null) return;
    const raw = (tokBal.raw * BigInt(p)) / 100n;
    const s = raw.toString().padStart(decimals + 1, "0");
    const ui = decimals ? `${s.slice(0, -decimals)}.${s.slice(-decimals)}`.replace(/\.?0+$/, "") : s;
    setAmount(ui);
  };

  const trade = async () => {
    if (!wallet.publicKey) return setVisible(true);
    if (!wallet.signTransaction) return setResult({ ok: false, text: "This wallet can't sign trades here. Try Phantom, Solflare or Backpack." });
    if (inRaw <= 0n || tooMuch || busy) return;
    setBusy(true);
    setResult(null);
    try {
      setStep("Getting the best price from Jupiter…");
      // A fresh order built for this wallet, right before signing
      const q = await getQuote({
        inputMint: side === "buy" ? SOL_MINT : mint,
        outputMint: side === "buy" ? mint : SOL_MINT,
        amount: inRaw.toString(),
        taker: owner,
        connection,
      });
      const res = await executeTrade({ quote: q, wallet, connection, onStep: setStep });
      const dIn = side === "buy" ? 9 : decimals;
      const dOut = side === "buy" ? decimals : 9;
      const spent = Number(res.inAmount) / 10 ** dIn;
      const got = Number(res.outAmount) / 10 ** dOut;
      const ab = q.via === "swap" ? "about " : "";
      const text = side === "buy" ? `Bought ${ab}${fmt(got)} ${symbol} for ${fmt(spent)} SOL` : `Sold ${fmt(spent)} ${symbol} for ${ab}${fmt(got)} SOL`;
      saveTrade(owner, { mint, symbol, side, spent, got, signature: res.signature, t: Date.now() });
      setResult({ ok: true, text, signature: res.signature });
      setAmount("");
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("pr:trade", { detail: { mint, side, signature: res.signature } }));
      setTimeout(loadBalances, 1500);
      setTimeout(loadBalances, 6000);
    } catch (e) {
      let text = String(e?.message || e);
      if (/insufficient|not enough sol/i.test(text)) {
        text = side === "buy" ? "Not enough SOL in your wallet for this trade and its network fee." : `Your wallet doesn't hold that many ${symbol} (or lacks SOL for the network fee).`;
      }
      setResult({ ok: false, text });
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

  const impact = quote?.priceImpact;
  const btnLabel = !wallet.publicKey
    ? "Connect wallet to trade"
    : busy
    ? step || "Working…"
    : tooMuch
    ? side === "buy"
      ? "Not enough SOL"
      : `Not enough ${symbol}`
    : !(inRaw > 0n)
    ? "Enter an amount"
    : side === "buy"
    ? `Buy ${symbol}`
    : `Sell ${symbol}`;

  return (
    <section className="bg-[#06100b] border border-emerald-500/40 rounded-2xl p-3.5">
      <div className="flex items-center justify-between mb-2.5">
        <h3 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-200/80">
          <ArrowDownUp className="w-3.5 h-3.5 text-emerald-400" /> Trade {symbol}
        </h3>
        <span className="text-[9px] text-emerald-200/50 font-mono">Routed by Jupiter</span>
      </div>

      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/30 border border-emerald-900/60 mb-3">
        {["buy", "sell"].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setSide(s);
              setAmount("");
            }}
            className={`py-1.5 rounded-lg text-xs font-black uppercase tracking-wide transition-colors ${
              side === s ? (s === "buy" ? "bg-emerald-500 text-black" : "bg-red-500 text-white") : "text-emerald-200/60 hover:text-white"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <label className="block text-[10px] font-bold text-emerald-200/60 mb-1">
        {side === "buy" ? "You pay (SOL)" : `You sell (${symbol})`}
        {wallet.publicKey && (
          <span className="float-right font-mono text-emerald-200/50">
            Balance {side === "buy" ? (solBal == null ? "…" : `${fmt(solBal, 4)} SOL`) : tokBal == null ? "…" : `${fmt(tokBal.ui)} ${symbol}`}
          </span>
        )}
      </label>
      <input
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"))}
        placeholder="0.0"
        className="w-full bg-black/40 border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2.5 text-lg font-black text-white font-mono outline-none"
      />
      <div className="flex gap-1.5 mt-1.5">
        {side === "buy"
          ? presetsBuy.map((v) => (
              <button key={v} type="button" onClick={() => setAmount(String(v))} className="flex-1 py-1 rounded-lg bg-emerald-500/10 border border-emerald-900/70 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/20">
                {v} SOL
              </button>
            ))
          : [25, 50, 75, 100].map((p) => (
              <button key={p} type="button" disabled={!tokBal || !(tokBal.ui > 0)} onClick={() => setPct(p)} className="flex-1 py-1 rounded-lg bg-red-500/10 border border-red-900/60 text-[11px] font-bold text-red-200 hover:bg-red-500/20 disabled:opacity-40">
                {p === 100 ? "Max" : `${p}%`}
              </button>
            ))}
      </div>

      <div className="mt-3 rounded-xl bg-black/30 border border-emerald-900/60 p-2.5 text-[11px] space-y-1 min-h-[64px]">
        {!(inRaw > 0n) ? (
          <p className="text-emerald-200/50">Enter an amount to see Jupiter's best price across every Solana market.</p>
        ) : quoteErr && !quote ? (
          <p className="text-amber-300">{quoteErr}</p>
        ) : !quote ? (
          <p className="flex items-center gap-1.5 text-emerald-200/60"><Loader2 className="w-3 h-3 animate-spin" /> Finding the best price…</p>
        ) : (
          <>
            <div className="flex justify-between"><span className="text-emerald-200/60">You receive about</span><span className="font-black text-white font-mono">{outUi == null ? "…" : `${fmt(outUi)} ${outSym}`}</span></div>
            {quote.slippageBps > 0 ? (
              <div className="flex justify-between"><span className="text-emerald-200/60">At least ({(quote.slippageBps / 100).toFixed(1)}% slippage)</span><span className="font-mono text-emerald-100">{minUi == null ? "…" : `${fmt(minUi)} ${outSym}`}</span></div>
            ) : (
              <div className="flex justify-between"><span className="text-emerald-200/60">Slippage</span><span className="text-emerald-100">Set by Jupiter when you sign</span></div>
            )}
            {impact != null && (
              <div className="flex justify-between"><span className="text-emerald-200/60">{quote.via === "ultra" ? "Price impact + pool fees" : "Price impact"}</span><span className={`font-mono ${impact > 5 ? "text-red-400 font-black" : impact > 1 ? "text-amber-300" : "text-emerald-300"}`}>{impact < 0.01 ? "<0.01" : impact.toFixed(2)}%</span></div>
            )}
            {quote.route && <div className="flex justify-between gap-2"><span className="text-emerald-200/60">Route</span><span className="text-emerald-100 truncate">{quote.route}</span></div>}
            {Number(quote.siteFeeLamports) > 0 && <div className="flex justify-between"><span className="text-emerald-200/60">pump.royal fee (0.25%)</span><span className="font-mono text-emerald-100">{fmt(Number(quote.siteFeeLamports) / 1e9)} SOL</span></div>}
            {quote.feeBps > 0 && <div className="flex justify-between"><span className="text-emerald-200/60">Jupiter fee</span><span className="font-mono text-emerald-100">{(quote.feeBps / 100).toFixed(2)}%</span></div>}
            {quoting && <p className="text-[9px] text-emerald-200/40 text-right">updating…</p>}
          </>
        )}
      </div>
      {impact != null && impact > 5 && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] text-red-300"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> High price impact: this trade moves the price by {impact.toFixed(1)}%. Consider a smaller amount.</p>
      )}

      <button
        type="button"
        onClick={trade}
        disabled={busy || (wallet.publicKey && (!(inRaw > 0n) || tooMuch))}
        className={`mt-3 w-full py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${
          !wallet.publicKey ? "bg-emerald-500/20 border border-emerald-400/60 text-emerald-100" : side === "buy" ? "bg-emerald-500 hover:bg-emerald-400 text-black" : "bg-red-500 hover:bg-red-400 text-white"
        }`}
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : !wallet.publicKey ? <Wallet className="w-4 h-4" /> : null}
        {btnLabel}
      </button>

      {result && (
        <div className={`mt-2.5 rounded-xl p-2.5 text-[11px] border ${result.ok ? "bg-emerald-500/10 border-emerald-500/50 text-emerald-100" : "bg-red-500/10 border-red-500/50 text-red-200"}`}>
          <p className="font-bold flex items-center gap-1.5">{result.ok ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <AlertTriangle className="w-3.5 h-3.5" />}{result.text}</p>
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

      {trades.length > 0 && (
        <div className="mt-3">
          <p className="text-[10px] font-black uppercase tracking-wider text-emerald-200/50 mb-1">Your trades of {symbol}</p>
          <ul className="space-y-1">
            {trades.map((t) => (
              <li key={t.signature} className="flex items-center justify-between gap-2 text-[11px]">
                <span className={t.side === "buy" ? "text-emerald-300 font-bold" : "text-red-300 font-bold"}>{t.side === "buy" ? "Buy" : "Sell"}</span>
                <span className="text-emerald-100 font-mono truncate">
                  {t.side === "buy" ? `${fmt(t.spent, 4)} SOL → ${fmt(t.got)}` : `${fmt(t.spent)} → ${fmt(t.got, 4)} SOL`}
                </span>
                <button type="button" onClick={() => copy(t.signature, t.signature)} title="Copy transaction ID" className="text-emerald-200/50 hover:text-white">
                  {copied === t.signature ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-3 flex items-start gap-1.5 text-[10px] text-emerald-200/50">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-400/70" />
        Your wallet signs every trade, and each one is checked before you sign. Coins go straight to your wallet; pump.royal never holds your funds.
      </p>
    </section>
  );
}
