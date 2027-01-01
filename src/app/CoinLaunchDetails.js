"use client";
import WalletOpen from "./WalletOpen";

import CopyText from "./CopyText";
import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, HelpCircle, ExternalLink, Users, BarChart2, RefreshCw, Wallet } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import { useChartHistory } from "./useChartHistory";
import { moneyAny } from "./currency";

// Everything about a coin made on CreateCrypto, from real sources only: on-chain mint and pool
// (/api/verify-pool), holders and metadata (/api/analyzer), a live Jupiter buy quote (what
// Phantom, Trust and Solflare use to swap) and real candles. Used on My Coins and after a pool
// is created.

const SOL_MINT = "So11111111111111111111111111111111111111112";
// Meteora DBC pool authority: owns every bonding curve's token vault
const DBC_POOL_AUTHORITY = "FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM";

// in the visitor's currency (currency.js); null when there is no figure
const usd = (n) => moneyAny(n, null);
const short = (a) => (a ? `${a.slice(0, 4)}...${a.slice(-4)}` : "");

function Check({ state, label, detail }) {
  const Icon = state === true ? CheckCircle2 : state === false ? XCircle : HelpCircle;
  const cls = state === true ? "text-emerald-400" : state === false ? "text-amber-400" : "text-emerald-200/40";
  return (
    <div className="flex items-start gap-2 py-1">
      <Icon className={`w-4 h-4 shrink-0 mt-px ${cls}`} />
      <div className="min-w-0">
        <div className="text-[11px] font-bold text-white">{label}</div>
        {detail && <div className="text-[10px] text-emerald-200/60 break-words">{detail}</div>}
      </div>
    </div>
  );
}

function LinkBtn({ href, children }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] border border-emerald-800 text-emerald-300 hover:text-white text-[11px] font-bold"
    >
      {children} <ExternalLink className="w-3 h-3" />
    </a>
  );
}

export default function CoinLaunchDetails({ mint, name, symbol, logoUrl, onOpenAnalyzer, curvePool = "", dammPool = "", graduated = false, hideLinks = false }) {
  const [pool, setPool] = useState(null); // /api/verify-pool
  const [intel, setIntel] = useState(null); // /api/analyzer
  const [jup, setJup] = useState(null); // null | "checking" | { ok, dexes } | { ok:false, reason }
  const [meta, setMeta] = useState(null); // { name, symbol, image } read from the on-chain metadata URI
  const [refreshing, setRefreshing] = useState(false);

  // Chart (real candles only)
  const [candles, setCandles] = useState([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [resolvedPool, setResolvedPool] = useState("");
  const [effectiveTf, setEffectiveTf] = useState("5m");

  const load = useCallback(async () => {
    if (!mint) return;
    setRefreshing(true);
    const [p, a] = await Promise.all([
      fetch(`/api/verify-pool?mint=${mint}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null),
      fetch(`/api/analyzer?mint=${mint}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null),
    ]);
    if (p && !p.error) setPool(p);
    if (a && !a.error) setIntel(a);
    if (curvePool || dammPool || p?.meteoraPoolAddress || p?.pairAddress) {
      setJup((cur) => (cur?.ok ? cur : "checking"));
      try {
        const r = await fetch(
          `https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOL_MINT}&outputMint=${mint}&amount=1000000&slippageBps=1000`,
          { cache: "no-store" }
        );
        const j = await r.json().catch(() => ({}));
        setJup(
          r.ok && j.routePlan?.length
            ? { ok: true, dexes: [...new Set(j.routePlan.map((x) => x?.swapInfo?.label).filter(Boolean))] }
            : { ok: false, reason: j?.errorCode || j?.error || `HTTP ${r.status}` }
        );
      } catch {
        setJup({ ok: false, reason: "Jupiter didn't answer" });
      }
    } else {
      setJup(null);
    }
    setRefreshing(false);
  }, [mint, curvePool, dammPool]);

  useEffect(() => {
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [load]);

  // The launch robot's checks of this coin (api/launchBot.js): ticker, details file, logo speed, Jupiter, RugCheck, scam check, website
  const [robot, setRobot] = useState(null);
  useEffect(() => {
    if (!mint) return undefined;
    let on = true;
    let first = true;
    const ask = () =>
      fetch(`/api/launch-bot?mint=${mint}${first ? "&now=1" : ""}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => on && d?.coin && setRobot(d.coin))
        .catch(() => {})
        .finally(() => (first = false));
    ask();
    const id = setInterval(ask, 60_000);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, [mint]);

  // What wallets will show: read the metadata JSON the coin points to on-chain
  const uri = intel?.safety?.metadata?.uri || "";
  useEffect(() => {
    if (!/^https?:\/\//.test(uri)) return;
    let cancelled = false;
    fetch(uri)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => !cancelled && setMeta(j ? { name: j.name, symbol: j.symbol, image: j.image, ok: true } : { ok: false }))
      .catch(() => !cancelled && setMeta({ ok: false }));
    return () => {
      cancelled = true;
    };
  }, [uri]);

  // The coin's real pool: its graduated Meteora DAMM v2 pool, else its bonding curve, else what DexScreener knows
  const poolAddr = dammPool || pool?.meteoraPoolAddress || "";
  const tradePool = dammPool || pool?.pairAddress || curvePool || poolAddr;
  const chartCoin = tradePool ? { pairAddress: tradePool, baseToken: { address: mint, symbol } } : null;
  useChartHistory({
    coin: chartCoin,
    addr: chartCoin ? mint : "",
    sym: symbol,
    tf: "5m",
    activePool: resolvedPool || tradePool,
    isSolana: true,
    useBinanceSource: false,
    setResolvedPool,
    setCandles,
    setLoadingChart,
    setEffectiveTf,
  });

  const safety = intel?.safety || null;
  const onChainName = safety?.metadata?.name || "";
  const holders = (safety?.holders || []).slice(0, 10);
  const supply = Number(pool?.totalSupply || safety?.supply || 0);
  const image = meta?.image || logoUrl || "";

  const stats = [
    ["Price", usd(pool?.livePriceUsd)],
    ["Market cap", usd(pool?.liveMarketCapUsd)],
    ["Liquidity", usd(pool?.liveLiquidityUsd)],
    ["Total supply", supply > 0 ? supply.toLocaleString("en-US") : null],
    ["Holders (top 20 shown)", safety?.holders?.length ? String(safety.holders.length) : null],
    ["Top-10 hold", safety?.top10Pct != null ? `${Number(safety.top10Pct).toFixed(1)}%` : null],
  ].filter(([, v]) => v);

  const openAnalyzer = () =>
    onOpenAnalyzer?.({
      pairAddress: pool?.pairAddress || poolAddr || mint,
      baseToken: { address: mint, name: onChainName || name, symbol: safety?.metadata?.symbol || symbol },
      info: { imageUrl: image },
      priceUsd: pool?.livePriceUsd || null,
      marketCap: pool?.liveMarketCapUsd || null,
      liquidity: pool?.liveLiquidityUsd ? { usd: pool.liveLiquidityUsd } : undefined,
    });

  return (
    <div className="space-y-3 text-xs">
      {!hideLinks && stats.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {stats.map(([k, v]) => (
            <div key={k} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5">
              <span className="text-[10px] text-emerald-200/60 block">{k}</span>
              <b className="text-xs font-mono text-white">{v}</b>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Wallet-ready checklist */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3">
          <div className="flex items-center justify-between mb-1">
            <span className="font-black text-xs text-white flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-emerald-400" /> What wallets see
            </span>
            <button type="button" onClick={load} title="Check again" className="text-emerald-300">
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </button>
          </div>
          <Check
            state={safety ? Boolean(onChainName) : null}
            label="Name & ticker on-chain"
            detail={onChainName ? `${onChainName} ($${safety?.metadata?.symbol || ""})` : safety ? "No Metaplex metadata found" : "Checking..."}
          />
          <Check
            state={meta ? Boolean(meta.ok && meta.image) : null}
            label="Logo & description file"
            detail={meta ? (meta.ok ? (meta.image ? "Loads from IPFS" : "No logo in the file") : "File didn't load") : uri ? "Checking..." : null}
          />
          <Check state={pool ? pool.mintAuthorityRevoked : null} label="Mint authority revoked" detail={pool && !pool.mintAuthorityRevoked ? "More tokens can still be minted" : null} />
          <Check state={pool ? pool.freezeAuthorityRevoked : null} label="Freeze authority revoked" />
          <Check
            state={graduated || curvePool ? true : pool ? Boolean(poolAddr || pool.pairAddress) : null}
            label={graduated ? "Graduated Meteora pool live" : curvePool ? "Trading live on its Meteora bonding curve" : "Pool live"}
            detail={dammPool ? `Meteora DAMM v2 pool ${short(dammPool)}` : curvePool ? `Curve pool ${short(curvePool)}; graduates into a locked Meteora pool` : pool?.pairAddress ? `Pool ${short(pool.pairAddress)}` : null}
          />
          <Check
            state={jup === null ? (pool && !tradePool ? false : null) : jup === "checking" ? null : jup.ok}
            label="Tradeable in Phantom, Trust & Solflare"
            detail={
              jup === "checking"
                ? "Asking Jupiter for a real quote..."
                : jup?.ok
                ? `Jupiter routes buys via ${jup.dexes.join(", ") || "its pool"}`
                : jup
                ? `Jupiter: ${jup.reason}. New pools usually appear within minutes.`
                : null
            }
          />
          <Check state={pool ? pool.indexedOnDex : null} label="Listed on DexScreener" detail={pool && !pool.indexedOnDex ? "Appears after the first trades" : null} />
          {robot?.checks && (
            <>
              <p className="mt-2 mb-0.5 text-[10px] font-bold tracking-wider text-emerald-200/50">
                LAUNCH ROBOT · checked {Math.max(1, Math.round((Date.now() - robot.at) / 60000))} min ago
              </p>
              {[
                ["ticker", "Ticker readable in every wallet"],
                ["details", "Details file loads fast"],
                ["logo", "Logo loads fast and small"],
                ["jupiter", "Listed on Jupiter (wallets and apps read it)"],
                ["scanners", "Scam scanners (RugCheck)"],
                ["safety", "Passes CreateCrypto's scam check"],
                ["website", "Free website ready"],
              ]
                .filter(([k]) => robot.checks[k])
                .map(([k, label]) => (
                  <Check key={k} state={robot.checks[k].skip ? null : robot.checks[k].ok} label={label} detail={robot.checks[k].detail} />
                ))}
            </>
          )}
          <div className="mt-2">
            <p className="text-[10px] text-emerald-200/55 mb-1">Open the coin inside a wallet app (it connects by itself there):</p>
            <WalletOpen mint={mint} compact />
          </div>
        </div>

        {/* Real chart */}
        <div className="lg:col-span-2 bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-black text-xs text-white flex items-center gap-1.5">
              <BarChart2 className="w-4 h-4 text-emerald-400" /> {symbol || "Coin"} / SOL · {effectiveTf}
            </span>
            {onOpenAnalyzer && (
              <button type="button" onClick={openAnalyzer} className="px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-black text-[11px]">
                Full chart & analyzer →
              </button>
            )}
          </div>
          {chartCoin ? (
            candles.length ? (
              <AnalyzerChart candles={candles} loading={loadingChart} intervalSec={effectiveTf === "1m" ? 60 : 300} />
            ) : (
              <div className="h-[160px] flex items-center justify-center text-[11px] text-emerald-200/60 text-center px-4">
                {loadingChart ? "Loading real candles..." : "No trades yet. The chart starts with the first real buy or sell."}
              </div>
            )
          ) : (
            <div className="h-[160px] flex items-center justify-center text-[11px] text-emerald-200/60 text-center px-4">
              The chart appears with the coin's first real trades.
            </div>
          )}
        </div>
      </div>

      {/* Holders */}
      {holders.length > 0 && (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3">
          <span className="font-black text-xs text-white flex items-center gap-1.5 mb-1.5">
            <Users className="w-4 h-4 text-emerald-400" /> Top holders (live on-chain)
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y divide-emerald-950/80 sm:divide-y-0">
            {holders.map((h, i) => {
              const tag = h.owner && (h.owner === poolAddr || h.owner === pool?.pairAddress) ? "Liquidity pool" : h.owner && (h.owner === curvePool || h.owner === DBC_POOL_AUTHORITY) ? "Bonding curve" : "";
              return (
                <div key={h.account || i} className="py-1.5 flex items-center justify-between gap-2 text-[11px] border-b border-emerald-950/60">
                  <CopyText value={h.owner} title="Copy wallet address" className="min-w-0 font-mono text-emerald-200/80 hover:text-white truncate">
                    #{i + 1} {short(h.owner)} {tag && <span className="ml-1 font-sans text-[9px] text-emerald-400">{tag}</span>}
                  </CopyText>
                  <b className="text-white shrink-0">{Number(h.pct).toFixed(2)}%</b>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!hideLinks && <div className="flex flex-wrap gap-1.5">
        {dammPool && <LinkBtn href={`https://app.meteora.ag/dammv2/${dammPool}`}>View on Meteora</LinkBtn>}
      </div>}
    </div>
  );
}
