"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Coins, PlusCircle, BarChart2, Copy, Check, RefreshCw, CheckCircle2, Droplets, ChevronDown, ChevronUp, AlertCircle } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import CoinLaunchDetails from "./CoinLaunchDetails";
import MeteoraPoolPage from "./MeteoraPoolPage";

// My Coins: every coin this browser launched (plus coins the connected wallet mostly owns),
// with real on-chain status. A coin without a pool gets "Create Liquidity Pool" right here;
// a coin with a pool expands into its full details (wallet checklist, chart, holders, links).

const STORE = "pumproyal_created_coins";
const isMint = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(s || ""));

function readSaved() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) || "[]");
    return (Array.isArray(list) ? list : [])
      .map((c) => ({
        ...c,
        mint: c?.mint || c?.baseToken?.address || "",
        name: c?.name || c?.baseToken?.name || "",
        symbol: c?.symbol || c?.baseToken?.symbol || "",
        logoUrl: c?.logoUrl || (/^https?:/.test(c?.info?.imageUrl || "") ? c.info.imageUrl : ""),
      }))
      .filter((c) => isMint(c.mint));
  } catch {
    return [];
  }
}

const usd = (n) => {
  const v = Number(n);
  if (!(v > 0)) return null;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(2)}K`;
  if (v >= 1) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(12).replace(/0+$/, "")}`;
};

export default function CreatedCoinsPage({ onOpenCreate, onChart, openPoolFor = "", onPoolForHandled }) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();

  const [coins, setCoins] = useState([]);
  const [status, setStatus] = useState({}); // mint -> /api/verify-pool result
  const [holdings, setHoldings] = useState({}); // mint -> tokens the connected wallet holds
  const [syncing, setSyncing] = useState(false);
  const [copied, setCopied] = useState("");
  const [detailsFor, setDetailsFor] = useState("");
  const [poolFor, setPoolFor] = useState("");
  const panelRef = useRef(null);

  // Coins launched in this browser; refreshed when a new one is created
  useEffect(() => {
    setCoins(readSaved());
    const onCreated = () => setCoins(readSaved());
    window.addEventListener("pumproyal:coin-created", onCreated);
    return () => window.removeEventListener("pumproyal:coin-created", onCreated);
  }, []);

  // Opened from the launch screen's "Add liquidity" button
  useEffect(() => {
    if (!isMint(openPoolFor)) return;
    setCoins(readSaved());
    setPoolFor(openPoolFor);
    setDetailsFor("");
    onPoolForHandled?.();
    setTimeout(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
  }, [openPoolFor, onPoolForHandled]);

  const checkCoin = useCallback(async (mint) => {
    const j = await fetch(`/api/verify-pool?mint=${mint}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j && !j.error) setStatus((s) => ({ ...s, [mint]: j }));
    return j;
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      let list = readSaved();
      const held = {};
      if (publicKey && connection) {
        const resp = await connection
          .getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID })
          .catch(() => null);
        (resp?.value || []).forEach((acc) => {
          const info = acc?.account?.data?.parsed?.info;
          const bal = Number(info?.tokenAmount?.uiAmount || 0);
          if (info?.mint && bal > 0) held[info.mint] = (held[info.mint] || 0) + bal;
        });
        setHoldings(held);
      }

      // Check each saved coin, plus wallet tokens it holds at least half of (coins this wallet
      // launched on another device); other tokens in the wallet aren't "my coins"
      const known = new Set(list.map((c) => c.mint));
      const candidates = Object.keys(held).filter((m) => !known.has(m)).slice(0, 10);
      const results = await Promise.all([...list.map((c) => c.mint).slice(0, 20), ...candidates].map((m) => checkCoin(m)));
      const extra = [];
      candidates.forEach((m, i) => {
        const r = results[list.slice(0, 20).length + i];
        const supply = Number(r?.totalSupply || 0);
        if (supply > 0 && held[m] / supply >= 0.5) extra.push({ mint: m, name: "", symbol: "", logoUrl: "", createdAt: Date.now() });
      });
      if (extra.length) {
        list = [...list, ...extra];
        try {
          localStorage.setItem(STORE, JSON.stringify([...JSON.parse(localStorage.getItem(STORE) || "[]"), ...extra]));
        } catch {}
      }
      setCoins(list);

      // Fill in names/logos the browser didn't save (from the coin's real on-chain metadata)
      list
        .filter((c) => !c.name || !c.logoUrl)
        .slice(0, 6)
        .forEach(async (c) => {
          const a = await fetch(`/api/analyzer?mint=${c.mint}`).then((r) => r.json()).catch(() => null);
          const md = a?.safety?.metadata;
          if (!md) return;
          let image = "";
          if (/^https?:/.test(md.uri || "")) {
            image = await fetch(md.uri).then((r) => r.json()).then((j) => j?.image || "").catch(() => "");
          }
          setCoins((prev) => {
            const next = prev.map((x) =>
              x.mint === c.mint ? { ...x, name: x.name || md.name, symbol: x.symbol || md.symbol, logoUrl: x.logoUrl || image } : x
            );
            try {
              const saved = JSON.parse(localStorage.getItem(STORE) || "[]");
              localStorage.setItem(
                STORE,
                JSON.stringify(
                  saved.map((x) => {
                    const m = x?.mint || x?.baseToken?.address;
                    const n = next.find((y) => y.mint === m);
                    return n ? { ...x, mint: m, name: n.name, symbol: n.symbol, logoUrl: n.logoUrl } : x;
                  })
                )
              );
            } catch {}
            return next;
          });
        });
    } finally {
      setSyncing(false);
    }
  }, [publicKey, connection, checkCoin]);

  useEffect(() => {
    sync();
  }, [sync]);

  const copy = (e, mint) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(mint);
    setCopied(mint);
    setTimeout(() => setCopied(""), 1600);
  };

  const openChart = (c) => {
    const st = status[c.mint];
    onChart?.({
      pairAddress: st?.pairAddress || c.mint,
      baseToken: { address: c.mint, name: c.name || "Solana Token", symbol: c.symbol || "SPL" },
      info: { imageUrl: c.logoUrl || "" },
      priceUsd: st?.livePriceUsd || null,
      marketCap: st?.liveMarketCapUsd || null,
      liquidity: st?.liveLiquidityUsd ? { usd: st.liveLiquidityUsd } : undefined,
    });
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Coins className="w-5 h-5 text-emerald-400" /> My Coins ({coins.length})
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Launch a coin, add its Meteora liquidity, and track everything wallets and traders see, all live from Solana.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={sync}
            disabled={syncing}
            title="Refresh from Solana"
            className="p-2.5 rounded-xl bg-[#040a07] hover:bg-emerald-950/60 border border-emerald-800/70 text-emerald-300 transition"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl transition shadow-lg shadow-emerald-500/20"
          >
            <PlusCircle className="w-4 h-4" /> Launch a Coin
          </button>
        </div>
      </div>

      {coins.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-10 text-center space-y-3">
          <h3 className="font-black text-sm text-white">No coins yet</h3>
          <p className="text-[11px] text-emerald-200/65">
            Launch your first Solana coin, then add Meteora liquidity here to make it tradeable in Phantom, Trust and every wallet.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-5 py-2.5 rounded-xl transition"
          >
            <PlusCircle className="w-4 h-4" /> Launch a Coin
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {coins.map((c) => {
            const st = status[c.mint];
            const hasPool = Boolean(st?.meteoraPoolAddress || (st?.pairAddress && st.pairAddress !== c.mint));
            const checking = !st;
            const held = holdings[c.mint] || 0;
            const value = held * Number(st?.livePriceUsd || 0);
            const stats = [
              ["You hold", held > 0 ? `${held.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${c.symbol ? "$" + c.symbol : ""}` : null],
              ["Value", usd(value)],
              ["Price", usd(st?.livePriceUsd)],
              ["Market cap", usd(st?.liveMarketCapUsd)],
              ["Liquidity", usd(st?.liveLiquidityUsd)],
            ].filter(([, v]) => v);
            const showDetails = detailsFor === c.mint;
            const showPool = poolFor === c.mint;

            return (
              <div key={c.mint} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 space-y-3 shadow-lg">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {c.logoUrl ? (
                      <img src={c.logoUrl} alt={c.symbol} className="w-12 h-12 rounded-xl object-cover border border-emerald-400/60 shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center font-black text-emerald-300 text-base shrink-0">
                        {(c.symbol || "SP").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-black text-sm text-white truncate">
                          {c.name || "Loading name..."} {c.symbol && <span className="text-emerald-400">(${c.symbol})</span>}
                        </h3>
                        {checking ? (
                          <span className="text-[9px] text-emerald-200/50">checking on-chain...</span>
                        ) : hasPool ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black text-[9px]">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Pool live · tradeable
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-black text-[9px]">
                            <AlertCircle className="w-2.5 h-2.5" /> No pool yet · not tradeable
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => copy(e, c.mint)}
                        className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-200/70 hover:text-emerald-300 mt-0.5"
                      >
                        <span>{c.mint.slice(0, 6)}...{c.mint.slice(-6)}</span>
                        {copied === c.mint ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!checking && !hasPool && (
                      <button
                        type="button"
                        onClick={() => {
                          setPoolFor(showPool ? "" : c.mint);
                          setDetailsFor("");
                        }}
                        className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3.5 py-2 rounded-xl transition shadow-lg shadow-emerald-500/20"
                      >
                        <Droplets className="w-4 h-4" /> {showPool ? "Close" : "Create Liquidity Pool"}
                      </button>
                    )}
                    {hasPool && (
                      <button
                        type="button"
                        onClick={() => openChart(c)}
                        className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3.5 py-2 rounded-xl transition"
                      >
                        <BarChart2 className="w-4 h-4" /> Chart
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDetailsFor(showDetails ? "" : c.mint);
                        setPoolFor("");
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#040a07] border border-emerald-800 text-emerald-300 hover:text-white font-bold text-xs"
                    >
                      Details {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {stats.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
                    {stats.map(([k, v]) => (
                      <div key={k}>
                        <span className="text-[10px] text-emerald-200/60 block">{k}</span>
                        <b className="text-xs font-mono text-white">{v}</b>
                      </div>
                    ))}
                  </div>
                )}

                {showDetails && (
                  <CoinLaunchDetails mint={c.mint} name={c.name} symbol={c.symbol} logoUrl={c.logoUrl} onOpenAnalyzer={onChart} />
                )}

                {showPool && (
                  <div ref={panelRef} className="border-t border-emerald-900/60 pt-3">
                    <MeteoraPoolPage
                      initialMint={c.mint}
                      onChart={onChart}
                      onOpenCreate={onOpenCreate}
                      onPoolCreated={(m) => checkCoin(m)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
