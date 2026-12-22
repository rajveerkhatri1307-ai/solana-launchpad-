"use client";

import { usdInr } from "./fx";
import React, { useCallback, useEffect, useState } from "react";
import { Wallet, RefreshCw, ArrowUpRight, ArrowDownRight, Clock } from "lucide-react";
import { UpiButton } from "./BuyWithUpi";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import TokenLogo from "./TokenLogo";
import { savedTrades } from "./jupiterSwap";
import { savedXTrades } from "./lifi";
import { refLink, REF_SHARE_BPS } from "./referral";

// My wallet: every coin the connected Solana wallet holds right now (read from Solana, both token
// programs), valued like an exchange portfolio: Jupiter's live price, else the coin's own on-chain
// price if it was launched here (/api/curve), else DexScreener's most-liquid pool. Values in ₹ (live
// USD/INR from open.er-api.com) and $, 24h change from the same sources, and profit/loss for coins
// bought on this site (cost from the visitor's own saved trades). A figure no source gives shows "—".

const SOL_MINT = "So11111111111111111111111111111111111111112";

const usd = (v) => {
  if (!(v > 0)) return "—";
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(2)}K`;
  if (v >= 1) return `$${v.toFixed(2)}`;
  if (v >= 0.01) return `$${v.toFixed(3)}`;
  return "<$0.01";
};
const inr = (v) => {
  if (!(v > 0)) return "—";
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(2)} L`;
  if (v >= 100) return `₹${Math.round(v).toLocaleString("en-IN")}`;
  if (v >= 1) return `₹${v.toFixed(2)}`;
  return "<₹1";
};
// Price of one coin: 4 significant digits, tiny prices as $0.0₅3926 (zero count in subscript)
const each = (v) => {
  if (!(v > 0)) return "—";
  if (v >= 1) return `$${v.toLocaleString("en-US", { maximumFractionDigits: v >= 1000 ? 0 : 2 })}`;
  const z = Math.floor(-Math.log10(v));
  const digits = Math.round(v * 10 ** (z + 4)).toString().replace(/0+$/, "") || "0";
  return z >= 4 ? `$0.0${String(z).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[d]).join("")}${digits}` : `$${v.toPrecision(4)}`;
};
const pct = (p) => (Number.isFinite(p) ? `${p >= 0 ? "+" : ""}${p.toFixed(2)}%` : "—");
const tone = (p) => (!Number.isFinite(p) || p === 0 ? "text-emerald-200/60" : p > 0 ? "text-emerald-400" : "text-red-400");


// Coins Jupiter doesn't price yet: coins launched on this site (real on-chain curve/pool price from
// /api/curve, x live SOL/USD), then DexScreener (most-liquid pool where the coin is the base token).
async function fallbackPrices(mints) {
  const out = {};
  if (!mints.length) return out;
  try {
    const d = await (await fetch("/api/curve?all=1", { cache: "no-store" })).json();
    const solUsd = Number(d?.solUsd) || 0;
    for (const c of Array.isArray(d?.coins) ? d.coins : []) {
      if (mints.includes(c.mint) && c.priceSol > 0 && solUsd > 0 && !c.graduated) out[c.mint] = { price: c.priceSol * solUsd, change: null, onSite: true };
      else if (mints.includes(c.mint)) out[c.mint] = { ...(out[c.mint] || {}), onSite: true };
    }
    // Graduated coins launched here: their Meteora pool's live price
    await Promise.all(
      mints
        .filter((m) => out[m]?.onSite && !(out[m]?.price > 0))
        .slice(0, 10)
        .map(async (m) => {
          try {
            const c = (await (await fetch(`/api/curve?mint=${m}`, { cache: "no-store" })).json())?.coin;
            if (c?.priceSol > 0 && solUsd > 0) out[m] = { price: c.priceSol * solUsd, change: null, onSite: true };
          } catch {}
        })
    );
  } catch {}
  const rest = mints.filter((m) => !(out[m]?.price > 0)).slice(0, 60);
  for (let i = 0; i < rest.length; i += 30) {
    try {
      const pairs = await (await fetch(`https://api.dexscreener.com/tokens/v1/solana/${rest.slice(i, i + 30).join(",")}`)).json();
      const best = {};
      for (const p of Array.isArray(pairs) ? pairs : []) {
        const m = p?.baseToken?.address;
        if (!rest.includes(m) || !(Number(p.priceUsd) > 0)) continue;
        if (!best[m] || (p.liquidity?.usd || 0) > (best[m].liquidity?.usd || 0)) best[m] = p;
      }
      for (const [m, p] of Object.entries(best)) {
        const ch = Number(p.priceChange?.h24);
        out[m] = { ...(out[m] || {}), price: Number(p.priceUsd), change: Number.isFinite(ch) ? ch : null, symbol: p.baseToken?.symbol, name: p.baseToken?.name, icon: p.info?.imageUrl };
      }
    } catch {}
  }
  return out;
}

// Cost of coins bought on this site, from the visitor's saved market trades that recorded the
// SOL/USD price at the time (average cost; sells don't change it). Older trades without it are skipped.
function costBasis(trades) {
  const by = {};
  for (const t of trades) {
    if (t.kind !== "market" || t.side !== "buy" || !(t.solUsd > 0) || !(t.got > 0) || !(t.spent > 0)) continue;
    const b = (by[t.mint] ||= { qty: 0, usd: 0 });
    b.qty += Number(t.got);
    b.usd += Number(t.spent) * Number(t.solUsd);
  }
  return by;
}

const amt = (n) => {
  const v = Number(n);
  if (!(v > 0)) return "0";
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(2)}K`;
  if (v >= 1) return v.toFixed(2);
  return v.toPrecision(3);
};

// Names, logos and live prices from Jupiter, 50 coins per request, 4 requests at a time
// (at most 400 coins: wallets holding thousands of airdropped tokens stay fast).
async function tokenInfo(mints) {
  const out = {};
  const parts = [];
  for (let i = 0; i < Math.min(mints.length, 400); i += 50) parts.push(mints.slice(i, i + 50));
  for (let i = 0; i < parts.length; i += 4) {
    await Promise.all(
      parts.slice(i, i + 4).map(async (part) => {
        try {
          const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${part.join(",")}`);
          const list = r.ok ? await r.json() : [];
          for (const t of Array.isArray(list) ? list : []) if (t?.id) out[t.id] = t;
        } catch {}
      })
    );
  }
  return out;
}

export default function WalletHoldings({ onChart }) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const [rows, setRows] = useState(null);
  const [sol, setSol] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [showSmall, setShowSmall] = useState(false);
  const [trades, setTrades] = useState([]);
  const [xtrades, setXtrades] = useState([]);
  const [fx, setFx] = useState(FX.rate);
  const [refCopied, setRefCopied] = useState(false);

  const load = useCallback(async () => {
    if (!publicKey || !connection) return;
    setLoading(true);
    setErr("");
    try {
      // The site's server reads the wallet through its own RPC (Helius); the browser's
      // connection is the backup.
      let solAmt = 0;
      const byMint = {};
      let viaServer = false;
      try {
        const r = await fetch(`/api/wallet-tokens?owner=${publicKey.toBase58()}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (d && Array.isArray(d.tokens)) {
          solAmt = Number(d.sol) || 0;
          for (const t of d.tokens) byMint[t.mint] = Number(t.amount) || 0;
          viaServer = true;
        }
      } catch {}
      if (!viaServer) {
        const [lamports, a, b] = await Promise.all([
          connection.getBalance(publicKey),
          connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID }),
          connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_2022_PROGRAM_ID }).catch(() => ({ value: [] })),
        ]);
        solAmt = lamports / 1e9;
        for (const acc of [...(a?.value || []), ...(b?.value || [])]) {
          const info = acc?.account?.data?.parsed?.info;
          const ui = Number(info?.tokenAmount?.uiAmountString ?? info?.tokenAmount?.uiAmount ?? 0);
          if (!info?.mint || !(ui > 0)) continue;
          byMint[info.mint] = (byMint[info.mint] || 0) + ui;
        }
      }
      const mints = Object.keys(byMint);
      const [info, rate] = await Promise.all([tokenInfo([SOL_MINT, ...mints]), usdInr()]);
      if (rate > 0) setFx(rate);
      const ch = (t) => {
        const v = Number(t?.stats24h?.priceChange);
        return Number.isFinite(v) ? v : null;
      };
      const extra = await fallbackPrices(mints.filter((m) => !(Number(info[m]?.usdPrice) > 0)));
      setSol({ amount: solAmt, price: Number(info[SOL_MINT]?.usdPrice) || 0, value: solAmt * (Number(info[SOL_MINT]?.usdPrice) || 0), change: ch(info[SOL_MINT]) });
      setRows(
        mints
          .map((m) => {
            const t = info[m] || {};
            const x = extra[m] || {};
            const jp = Number(t.usdPrice) || 0;
            const price = jp > 0 ? jp : Number(x.price) || 0;
            return {
              mint: m,
              amount: byMint[m],
              symbol: t.symbol || x.symbol || m.slice(0, 4),
              name: t.name || x.name || "",
              icon: t.icon || x.icon || "",
              price,
              value: byMint[m] * price,
              change: jp > 0 ? ch(t) : x.change ?? null,
              onSite: !!x.onSite,
            };
          })
          .sort((x, y) => y.value - x.value || y.amount - x.amount)
      );
    } catch {
      setErr("Couldn't read your wallet right now. Try Refresh in a moment.");
    } finally {
      setLoading(false);
    }
    setTrades(savedTrades(publicKey.toBase58()));
    setXtrades(savedXTrades());
  }, [publicKey, connection]);

  useEffect(() => {
    setRows(null);
    setSol(null);
    if (!publicKey) return;
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 30000);
    // After a UPI purchase, read the wallet again a few times while the SOL arrives
    const later = () => [20_000, 60_000, 180_000].forEach((ms) => setTimeout(load, ms));
    window.addEventListener("pr:wallet-refresh", later);
    return () => {
      clearInterval(id);
      window.removeEventListener("pr:wallet-refresh", later);
    };
  }, [publicKey, load]);

  const open = (r) => onChart?.({ baseToken: { address: r.mint, symbol: r.symbol, name: r.name || r.symbol }, pairAddress: "", priceUsd: r.price || 0 });

  if (!publicKey) {
    return (
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-black text-sm text-white flex items-center gap-2"><Wallet className="w-4 h-4 text-emerald-400" /> My wallet</h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">Connect your wallet to see every coin you hold and the trades you made here.</p>
        </div>
        <button type="button" onClick={() => setVisible(true)} className="shrink-0 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl">
          Connect wallet
        </button>
      </div>
    );
  }

  const list = rows || [];
  const big = list.filter((r) => r.value >= 0.01);
  const small = list.filter((r) => r.value < 0.01);
  const shown = showSmall ? list : big;
  const total = (sol?.value || 0) + list.reduce((s, r) => s + (r.value || 0), 0);
  // 24h change of the whole wallet, from the coins whose source gives a 24h figure
  let now24 = 0;
  let then24 = 0;
  for (const r of [...(sol ? [sol] : []), ...list]) {
    if (!(r.value > 0) || !Number.isFinite(r.change) || r.change <= -100) continue;
    now24 += r.value;
    then24 += r.value / (1 + r.change / 100);
  }
  const ch24 = then24 > 0 ? now24 - then24 : null;
  const ch24p = then24 > 0 ? (ch24 / then24) * 100 : null;
  // Profit / loss on coins bought here (average cost x coins still held, capped at the amount bought)
  const basis = costBasis(trades);
  let inv = 0;
  let cur = 0;
  for (const r of list) {
    const b = basis[r.mint];
    if (!b || !(r.price > 0)) continue;
    const q = Math.min(r.amount, b.qty);
    r.avgCost = b.usd / b.qty;
    r.pnlPct = (r.price / r.avgCost - 1) * 100;
    inv += q * r.avgCost;
    cur += q * r.price;
  }
  const money = (v) => (fx > 0 ? inr(v * fx) : usd(v));
  const signed = (v) => (v >= 0 ? "+" : "−") + money(Math.abs(v)).replace("<", "");

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-black text-sm text-white flex items-center gap-2"><Wallet className="w-4 h-4 text-emerald-400" /> My wallet</h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Coins in {publicKey.toBase58().slice(0, 4)}…{publicKey.toBase58().slice(-4)}, read live from Solana. Coins you buy here land in this wallet.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <UpiButton compact label="Add ₹ with UPI" />
          <button type="button" onClick={load} disabled={loading} title="Refresh" className="p-2 rounded-xl bg-[#040a07] border border-emerald-800/70 text-emerald-300 shrink-0">
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-gradient-to-br from-emerald-500/15 to-black/40 border border-emerald-800/60 p-3.5">
        <p className="text-[10px] font-bold text-emerald-200/70">Portfolio value</p>
        <p className="font-black text-white text-2xl leading-tight">{rows ? money(total) : "…"}</p>
        {rows && fx > 0 && <p className="text-[11px] text-emerald-200/60">{usd(total)} · $1 = ₹{fx.toFixed(2)}</p>}
        {rows && (ch24 != null || inv > 0) && (
          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
            {ch24 != null && (
              <div className="bg-black/30 rounded-lg px-2.5 py-1.5">
                <p className="text-emerald-200/60">24h change</p>
                <p className={`font-black ${tone(ch24p)}`}>{signed(ch24)} ({pct(ch24p)})</p>
              </div>
            )}
            {inv > 0 && (
              <div className="bg-black/30 rounded-lg px-2.5 py-1.5">
                <p className="text-emerald-200/60">Bought here: invested {money(inv)}</p>
                <p className={`font-black ${tone(cur - inv)}`}>P&amp;L {signed(cur - inv)} ({pct((cur / inv - 1) * 100)})</p>
              </div>
            )}
          </div>
        )}
      </div>

      {err && <p className="text-[11px] text-amber-200">{err}</p>}

      <div className="divide-y divide-emerald-900/50">
        {sol && (
          <div className="flex items-center gap-2.5 py-2">
            <TokenLogo mint={SOL_MINT} symbol="SOL" sizeClass="w-8 h-8 rounded-full text-xs" />
            <div className="min-w-0 flex-1">
              <p className="font-black text-white text-xs">SOL</p>
              <p className="text-[10px] text-emerald-200/60">Solana</p>
            </div>
            <div className="text-right">
              <p className="font-black text-white text-xs">{money(sol.value)}</p>
              <p className="text-[10px] text-emerald-200/60">
                {amt(sol.amount)} SOL{fx > 0 ? ` · ${usd(sol.value)}` : ""} · <span className={tone(sol.change)}>{pct(sol.change)}</span>
              </p>
            </div>
          </div>
        )}
        {shown.map((r) => (
          <button key={r.mint} type="button" onClick={() => open(r)} className="w-full flex items-center gap-2.5 py-2 text-left hover:bg-emerald-950/30 rounded-lg">
            <TokenLogo src={r.icon} mint={r.mint} symbol={r.symbol} sizeClass="w-8 h-8 rounded-full text-xs" />
            <div className="min-w-0 flex-1">
              <p className="font-black text-white text-xs truncate">
                {r.symbol}
                {r.onSite && <span className="ml-1.5 text-[9px] font-black text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-1 py-px align-middle">Launched here</span>}
              </p>
              <p className="text-[10px] text-emerald-200/60 truncate">
                {amt(r.amount)} {r.symbol}
                {r.price > 0 ? ` · ${each(r.price)} each` : ""}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-black text-white text-xs">{r.price > 0 ? money(r.value) : "No price yet"}</p>
              {r.price > 0 && (
                <p className="text-[10px]">
                  <span className={tone(r.change)}>{pct(r.change)}</span>
                  {Number.isFinite(r.pnlPct) && <span className={`ml-1.5 ${tone(r.pnlPct)}`}>P&amp;L {pct(r.pnlPct)}</span>}
                </p>
              )}
            </div>
          </button>
        ))}
        {rows && list.length === 0 && <p className="py-3 text-[11px] text-emerald-200/60">No coins in this wallet yet. Coins you buy on any coin page appear here.</p>}
        {!rows && !err && <p className="py-3 text-[11px] text-emerald-200/60">Reading your wallet…</p>}
      </div>
      {small.length > 0 && (
        <button type="button" onClick={() => setShowSmall((v) => !v)} className="text-[11px] font-bold text-emerald-300">
          {showSmall ? "Hide small balances" : `Show ${small.length} small balance${small.length > 1 ? "s" : ""} (under $0.01)`}
        </button>
      )}

      {/* Refer & earn: links carry this wallet; referred trades pay it part of the site fee */}
      {(() => {
        const link = refLink(publicKey.toBase58());
        const msg = encodeURIComponent(`Launch and trade Solana coins on CreateCrypto: ${link}`);
        return (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3">
            {REF_SHARE_BPS > 0 ? (
              <>
                <p className="font-black text-amber-200 text-xs">Refer & earn {(REF_SHARE_BPS / 100).toFixed(2)}% of their trades</p>
                <p className="text-[10px] text-amber-100/70 mt-0.5">
                  Share your link. For 30 days after someone opens it, {(REF_SHARE_BPS / 100).toFixed(2)}% of every trade they make in CreateCrypto's Buy/Sell box is sent
                  straight to this wallet, inside their trade. Nothing to claim.
                </p>
              </>
            ) : (
              <>
                <p className="font-black text-amber-200 text-xs">Invite friends</p>
                <p className="text-[10px] text-amber-100/70 mt-0.5">Share CreateCrypto with your link: 0% brokerage on spot and futures, coin launches from your own wallet.</p>
              </>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(link);
                  setRefCopied(true);
                  setTimeout(() => setRefCopied(false), 1500);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-400 text-black font-black text-[11px]"
              >
                {refCopied ? "Copied" : "Copy my link"}
              </button>
              <a href={`https://wa.me/?text=${msg}`} target="_blank" rel="noreferrer" className="px-2.5 py-1.5 rounded-lg bg-[#25D366] text-black font-black text-[11px]">WhatsApp</a>
              <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Launch and trade Solana coins on CreateCrypto")}`} target="_blank" rel="noreferrer" className="px-2.5 py-1.5 rounded-lg bg-[#229ED9] text-white font-black text-[11px]">Telegram</a>
              <span className="text-[10px] text-amber-100/50 font-mono truncate max-w-full">{link}</span>
            </div>
          </div>
        );
      })()}

      {(trades.length > 0 || xtrades.length > 0) && (
        <div className="pt-1">
          <p className="text-[10px] font-black text-emerald-200/60 mb-1">My trades on CreateCrypto</p>
          <div className="space-y-1 max-h-56 overflow-y-auto">
            {trades.slice(0, 20).map((t) => (
              <div key={t.signature || t.t} className="flex items-center justify-between gap-2 text-[11px] bg-black/30 rounded-md px-2 py-1.5">
                <span className="flex items-center gap-1.5 min-w-0">
                  {t.side === "buy" ? <ArrowDownRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <ArrowUpRight className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                  <span className="text-white truncate">
                    {t.kind === "limit" ? "Limit " : ""}
                    {t.side === "buy" ? `Bought ${amt(t.got)} ${t.symbol} for ${amt(t.spent)} SOL` : `Sold ${amt(t.spent)} ${t.symbol} for ${amt(t.got)} SOL`}
                  </span>
                </span>
                <span className="text-emerald-200/50 shrink-0">{t.t ? new Date(t.t).toLocaleDateString() : ""}</span>
              </div>
            ))}
            {xtrades.slice(0, 20).map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 text-[11px] bg-black/30 rounded-md px-2 py-1.5">
                <span className="text-white truncate">{t.text}</span>
                <span className={`shrink-0 font-black ${t.status === "DONE" ? "text-emerald-300" : t.status === "FAILED" ? "text-red-300" : "text-amber-200"}`}>
                  {t.status === "DONE" ? "Arrived" : t.status === "FAILED" ? "Refund/failed" : <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> On its way</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
