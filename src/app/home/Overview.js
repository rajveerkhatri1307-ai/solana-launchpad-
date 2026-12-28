"use client";

// The Home page's first screen: what CreateCrypto does in one look, the market today, four live boards of real coins
// (top gainers, hot this hour, just launched, big coins), the biggest callouts, top headlines, every section of the
// site in one grid and how a launch works. Every figure is a real one the site already reads; a missing one isn't
// drawn. Kept light: it is the first thing a visitor's phone downloads (no chart library, no Solana SDK).
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Rocket, Wand2, ArrowLeftRight, ShieldCheck, Zap, Crown, Flame, Sparkles, BarChart3, CandlestickChart, Layers, LayoutGrid,
  FlaskConical, Brain, Users, Wrench, Wallet, Newspaper, Trophy, ChevronRight, Lock, Gauge, Globe2, IndianRupee, Radar, Bell,
  ArrowDownToLine, Network, Bitcoin, MessageCircle,
} from "lucide-react";
import TokenLogo from "../TokenLogo";
import KingSpotlight from "../KingSpotlight";
import { coinChain, chainName } from "../chains";
import { isDollarCoin, isGenuine } from "../coinQuality";
import { withLiveQuote, useLiveQuotesVersion, putQuotes, keptPrice, liveQuote, genuineNow } from "../liveQuotes";
import { useEverySecondPrices, computeLiveGrowthRates } from "../useEverySecondPrices";
import { useCoinCheck } from "../priceVerifier";
import { lineOf, prefetchSparks } from "../CoinTable";
import { prefetchChart } from "../useChartHistory";
import { requestCharts } from "../chartMemory";
import { fmtPct, pctTitle } from "../pctFormat";
import { formatExactPrice } from "../chartHelpers";
import { money as moneyCur, cv as cvCur, cs as csCur, curCode, curRate, groupNum, isUsd as isUsdCur } from "../currency";
import { lifeAge } from "../lifeAge";
import { times, ageText } from "../worldSources";
import { useUsdInr } from "../fx";
import { markRows } from "../speedWatch";
import { useTheme, cyanize } from "../theme";
import { START_MCAP_USD, GRADUATION_MCAP_USD, CREATOR_SHARE_PCT, LAUNCH_FEE_SOL, ACCOUNT_COSTS_SOL, MIN_FIRST_BUY_USD } from "../curveFacts";
import { money, rupees, ago, moodName, useFeed, openTrade, openHub, openCommunity, openSection } from "./kit";

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const HOUR = 3600e3;
const born = (c) => Number(c?.createdAt) || Date.parse(c?.createdAt || c?.pairCreatedAt || "") || 0;
const pct = (c, k) => {
  const v = c?.priceChange?.[k];
  return v != null && Number.isFinite(Number(v)) ? Number(v) : null;
};
// coins nobody should be pointed at: dollar coins, wash-traded volume (50x the market cap) and collapsed coins
function sound(c) {
  if (!(num(c.priceUsd) > 0) || isDollarCoin(c)) return false;
  const mc = num(c.marketCap) || num(c.fdv);
  const ch = pct(c, "h24");
  if (!(mc > 0) || num(c.volume?.h24) > mc * 50) return false;
  return !(ch != null && ch <= -95);
}
const keyOf = (c) => String(c?.baseToken?.address || "");
// $49,391.74 / $60.92 (2 decimals from $1 up), tiny prices as the site writes them
const bigPrice = (v) => (Number(v) >= 1 ? moneyCur(v, { digits: 2 }) : formatExactPrice(v));
const ROWS = 6;

/* ---------- the four boards ---------- */
// Membership and order change every 15 s (rows don't jump on every tick); prices and changes are live.
function pickBoards(all) {
  const dex = [];
  const cex = [];
  for (const raw of all) {
    const ch = coinChain(raw);
    if (!ch) {
      if (!isDollarCoin(raw) && num(raw.priceUsd) > 0 && num(raw.marketCap) > 0) cex.push(raw);
      continue;
    }
    if (!genuineNow(raw)) continue;
    const c = withLiveQuote(raw);
    if (sound(c)) dex.push(c);
  }
  const now = Date.now();
  const top = (list, score, n = ROWS) =>
    list
      .map((c) => [c, score(c)])
      .filter(([, s]) => s != null && Number.isFinite(s))
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([c]) => keyOf(c));
  return {
    gainers: top(dex, (c) => pct(c, "h24")),
    hot: top(dex, (c) => {
      const v = pct(c, "h1");
      return v != null && v > 0 && num(c.volume?.h24) >= 5000 ? v : null;
    }),
    // the newest coins people really trade (the Markets page's New tab has every new coin)
    fresh: top(dex, (c) => {
      const t = born(c);
      return t > 0 && now - t < 24 * HOUR && num(c.volume?.h24) >= 10000 && (num(c.marketCap) || num(c.fdv)) >= 10000 ? t : null;
    }),
    big: top(cex, (c) => num(c.marketCap)),
  };
}

function MiniLine({ addr, up }) {
  const pts = lineOf(addr);
  if (!pts) return <span className="hidden sm:block w-14 h-5 shrink-0" />;
  const step = Math.max(1, Math.floor(pts.length / 48));
  const use = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  const ps = use.map((p) => Number(p[1]));
  const lo = Math.min(...ps);
  const hi = Math.max(...ps);
  const t0 = Number(use[0][0]);
  const span = Math.max(1, Number(use[use.length - 1][0]) - t0);
  const d = use
    .map((p, i) => `${i ? "L" : "M"}${(((Number(p[0]) - t0) / span) * 56).toFixed(1)},${(hi > lo ? 18 - ((Number(p[1]) - lo) / (hi - lo)) * 16 : 10).toFixed(1)}`)
    .join("");
  return (
    <svg viewBox="0 0 56 20" className="hidden sm:block w-14 h-5 shrink-0" aria-hidden="true">
      <path d={d} fill="none" stroke={up ? "#34d399" : "#f87171"} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

const Row = memo(function Row({ c, rank, figure, tag, sub, onOpen }) {
  const b = c.baseToken || {};
  const up = figure == null ? null : figure >= 0;
  return (
    <button
      type="button"
      onClick={() => onOpen(c)}
      onPointerEnter={(e) => e.pointerType === "mouse" && prefetchChart(c)}
      onPointerDown={() => prefetchChart(c)}
      className="w-full flex items-center gap-2.5 px-2 py-2 rounded-xl hover:bg-emerald-500/[0.06] text-left transition-colors"
    >
      <span className="w-4 text-[11px] font-black text-emerald-200/35 text-center shrink-0">{rank}</span>
      <TokenLogo src={c.info?.imageUrl} mint={b.address} symbol={b.symbol} sizeClass="w-8 h-8 rounded-full text-[10px] shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-black text-white text-[13px] leading-tight truncate">{b.symbol || "—"}</span>
        <span className="block text-[11px] text-emerald-200/50 leading-tight truncate">{sub}</span>
      </span>
      <MiniLine addr={b.address} up={up !== false} />
      <span className="text-right shrink-0 min-w-[78px]">
        <span className="block font-mono text-[12.5px] text-white leading-tight">{num(c.priceUsd) > 0 ? bigPrice(c.priceUsd) : "—"}</span>
        <span
          title={figure != null ? pctTitle(figure, tag || "24h") : undefined}
          className={`block font-mono font-black text-[12px] leading-tight ${up == null ? "text-emerald-200/40" : up ? "text-emerald-400" : "text-red-400"}`}
        >
          {fmtPct(figure)}
          {tag && <span className="ml-1 text-[9.5px] font-bold text-emerald-200/45">{tag}</span>}
        </span>
      </span>
    </button>
  );
});

function Board({ icon: Icon, title, note, rows, empty, onAll, allLabel = "See all", className = "flex" }) {
  return (
    <section className={`rounded-2xl border border-emerald-900/60 bg-[#06100b] p-2.5 flex-col min-w-0 ${className}`}>
      <header className="flex items-center gap-2 px-1.5 pb-1.5">
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
          <Icon className="w-3.5 h-3.5 text-emerald-300" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-black text-white leading-tight">{title}</span>
          <span className="block text-[10.5px] text-emerald-200/45 leading-tight truncate">{note}</span>
        </span>
        {onAll && (
          <button type="button" onClick={onAll} className="shrink-0 inline-flex items-center gap-0.5 text-[11px] font-black text-emerald-300 hover:text-emerald-200 px-1.5 py-1">
            {allLabel} <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </header>
      <div className="flex-1">
        {rows.length ? (
          rows
        ) : (
          <div className="space-y-1.5 p-1.5" aria-label={empty}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-10 rounded-xl bg-emerald-500/[0.04] animate-pulse" />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- small pieces ---------- */
function Tile({ icon: Icon, label, value, sub, tone = "" }) {
  return (
    <div className="snap-start shrink-0 w-[46%] sm:w-auto rounded-xl border border-emerald-900/60 bg-[#06100b] px-3 py-2.5 min-w-0">
      <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide text-emerald-200/45 truncate">
        <Icon className="w-3.5 h-3.5 text-emerald-300/80 shrink-0" /> {label}
      </span>
      <span className="block mt-1 font-black text-[17px] sm:text-[19px] leading-none text-white truncate">{value}</span>
      {sub && <span className={`block mt-1 text-[11px] font-bold truncate ${tone || "text-emerald-200/55"}`}>{sub}</span>}
    </div>
  );
}

const upTone = (v) => (v == null ? "" : v >= 0 ? "text-emerald-400" : "text-red-400");

// a callout's coin as the coin page wants it (the coin list's own row when the site lists it)
function callCoin(c, byAddr) {
  const own = byAddr.get(c.a) || byAddr.get(String(c.a || "").toLowerCase());
  if (own) return withLiveQuote(own);
  return {
    chainId: c.c || undefined,
    baseToken: { address: c.a, symbol: c.y, name: c.n || c.y },
    info: { imageUrl: c.i || "" },
    priceUsd: c.p,
    marketCap: c.m,
    liquidity: { usd: c.l },
    volume: { h24: c.v },
    priceChange: {},
  };
}

// "Happening now": five live figures from Pro Hub's Radar (one shared read every 20 s, after the first screen)
// a network fee in the visitor's currency: "under ₹0.01", "₹0.143", "$0.0017"
const rupeeTiny = (usdV) => {
  if (!(usdV >= 0)) return null;
  const x = cvCur(usdV);
  return x < 0.01 && curCode() !== "USD" ? `under ${csCur()}0.01` : x < 0.0001 ? `under ${csCur()}0.0001` : `${csCur()}${groupNum(x, 0, x < 1 ? 4 : 2)}`;
};
function Happening({ open, byAddr, rate }) {
  const r = useFeed("/api/radar?k=sol,fees,btcq,lighter", 20000, 3500);
  const sol = r?.sol?.d;
  const fees = r?.fees?.d;
  const q = r?.btcq?.d;
  const lt = r?.lighter?.d;
  const coin = (x) => callCoin({ ...x, c: "solana" }, byAddr);
  const items = [];
  const buy = sol?.buys?.[0];
  if (buy) items.push({ k: "buy", icon: Flame, label: "Biggest buy · 15 min", value: money(buy.usd), sub: `${buy.y} · ${ago(buy.ms)}`, c: buy, go: () => open(coin(buy)) });
  const inflow = sol?.inflow?.[0];
  if (inflow) items.push({ k: "in", icon: ArrowDownToLine, label: "Money flowing in", value: `+${money(inflow.net)}`, sub: `${inflow.y} · ${inflow.n} trades`, c: inflow, go: () => open(coin(inflow)) });
  const cheap = fees?.rows?.[0];
  const ethFee = fees?.rows?.find((x) => x.name === "Ethereum");
  if (cheap) items.push({ k: "fee", icon: Network, label: "Cheapest network now", value: cheap.name, sub: `${rupeeTiny(cheap.send) || money(cheap.send)} to send${ethFee ? ` · Ethereum ${rupeeTiny(ethFee.send, rate) || money(ethFee.send)}` : ""}`, go: () => openHub("radar") });
  if (q?.next?.[0]) items.push({ k: "btc", icon: Bitcoin, label: "Bitcoin's next block", value: `${q.next[0].fee} sat/vB`, sub: `${q.count.toLocaleString("en-US")} payments waiting`, go: () => openHub("radar") });
  const bet = lt?.top?.[0];
  if (bet) items.push({ k: "fut", icon: CandlestickChart, label: "Biggest futures bet", value: `${bet.s} ${money(bet.oi)}`, sub: `${money(lt.oi)} open on Lighter`, go: () => openTrade("futures") });
  if (!items.length) return null;
  return (
    <section className="rounded-2xl border border-emerald-900/60 bg-[#06100b] p-2.5 sm:p-3">
      <header className="flex items-center gap-2 mb-2 px-0.5">
        <span className="relative inline-flex w-2 h-2">
          <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" />
          <span className="relative w-2 h-2 rounded-full bg-emerald-400" />
        </span>
        <span className="font-black text-white text-[14px] flex-1">Happening now</span>
        <button type="button" onClick={() => openHub("radar")} className="inline-flex items-center gap-0.5 text-[11px] font-black text-emerald-300 hover:text-emerald-200">
          Open Radar <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </header>
      <div className="flex sm:grid sm:grid-cols-3 lg:grid-cols-5 gap-2 overflow-x-auto no-scrollbar snap-x">
        {items.map((x) => (
          <button key={x.k} type="button" onClick={x.go} className="snap-start shrink-0 w-[62%] sm:w-auto text-left rounded-xl border border-emerald-900/50 bg-[#050d0a] hover:border-emerald-500/50 px-3 py-2.5 min-w-0">
            <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide text-emerald-200/45 truncate">
              <x.icon className="w-3.5 h-3.5 text-emerald-300/80 shrink-0" /> {x.label}
            </span>
            <span className="flex items-center gap-1.5 mt-1 min-w-0">
              {x.c && <TokenLogo src={x.c.i} mint={x.c.a} symbol={x.c.y} sizeClass="w-5 h-5 shrink-0" />}
              <span className="font-black text-[16px] leading-none text-white truncate">{x.value}</span>
            </span>
            <span className="block mt-1 text-[11px] font-bold text-emerald-200/55 truncate">{x.sub}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

// "Everything on CreateCrypto": the site's parts in four groups
function Group({ icon: Icon, title, children }) {
  return (
    <div className="rounded-2xl border border-emerald-900/60 bg-[#06100b] p-2.5 min-w-0">
      <p className="flex items-center gap-1.5 px-1 pb-1.5 text-[10.5px] font-black uppercase tracking-wide text-emerald-200/50">
        <Icon className="w-3.5 h-3.5 text-emerald-300/80" /> {title}
      </p>
      <div className="space-y-1">{children}</div>
    </div>
  );
}
function Item({ icon: Icon, title, text, onClick, badge }) {
  return (
    <button type="button" onClick={onClick} className="group w-full flex items-start gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-emerald-500/[0.07] transition-colors">
      <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/25 shrink-0 group-hover:border-emerald-400/60">
        <Icon className="w-4 h-4 text-emerald-300" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="font-black text-white text-[13px] leading-tight">{title}</span>
          {badge && <span className="shrink-0 text-[9px] font-black px-1.5 py-0.5 rounded-md bg-emerald-400/15 text-emerald-300">{badge}</span>}
        </span>
        <span className="block mt-0.5 text-[11.5px] leading-snug text-emerald-100/55">{text}</span>
      </span>
      <ChevronRight className="w-4 h-4 mt-2 text-emerald-200/25 group-hover:text-emerald-300 shrink-0" />
    </button>
  );
}

// One feature of the showcase: a glowing icon, the name, one line, a real figure and the way in
function Feature({ icon: Icon, title, text, proof, cta, onClick, big, hue, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`feat group relative flex flex-col justify-start text-left overflow-hidden rounded-2xl border border-emerald-900/60 bg-[#06100b] p-4 min-w-0 transition-colors hover:border-emerald-400/60 ${big ? "sm:col-span-2 md:row-span-2 md:p-6" : ""}`}
    >
      <span aria-hidden="true" className="feat-glow pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full opacity-50 group-hover:opacity-90 transition-opacity" style={{ background: `radial-gradient(closest-side, ${hue}, transparent)` }} />
      <span className="relative flex items-center gap-2.5">
        <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-white/10 shrink-0" style={{ background: `linear-gradient(135deg, ${hue}, rgba(0,0,0,0.25))` }}>
          <Icon className="w-5 h-5 text-white" />
        </span>
        <span className={`font-black text-white leading-tight ${big ? "text-[18px] md:text-[22px]" : "text-[15px]"}`}>{title}</span>
      </span>
      <span className={`relative block mt-2 leading-snug text-emerald-100/65 ${big ? "text-[13px] md:text-[14px]" : "text-[12px]"}`}>{text}</span>
      {proof && (
        <span className="relative mt-2.5 self-start inline-flex items-center gap-1.5 rounded-lg bg-black/30 border border-white/10 px-2 py-1 text-[11.5px] font-black text-white">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> {proof}
        </span>
      )}
      {children}
      <span className="relative mt-3 flex items-center gap-1 text-[12.5px] font-black text-emerald-300 group-hover:text-white">
        {cta} <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </button>
  );
}

/* ---------- three top features, one card each (like trading terminals show theirs) ---------- */
// Every figure is real: the fees are the site's own (0% from us), the chart prices are SOL's live price, and the launch
// cost is the launch fee + Solana's account deposits + the $1 first buy at today's SOL price. In rupees it reads
// "Launch a coin in India for only ₹…" (only when the visitor's currency is INR).
function TopThree({ solUsd, launchSol, onTrade, onCreate }) {
  const inr = curCode() === "INR";
  const launchUsd = launchSol && solUsd > 0 ? launchSol * solUsd : null;
  const card = "top3 group relative flex flex-col text-left overflow-hidden rounded-2xl border border-emerald-900/60 bg-[#06100b] min-w-0 transition-colors hover:border-emerald-400/60";
  const stage = "relative m-3 mb-0 h-[168px] rounded-xl border border-white/[0.06] bg-black/30 overflow-hidden";
  const row = "flex items-center gap-2.5 rounded-lg border border-white/[0.07] bg-black/25 px-2.5 py-1.5";
  return (
    <section aria-label="Our top features" className="grid grid-cols-1 md:grid-cols-3 gap-2">
      {/* 1. fees */}
      <button type="button" onClick={() => onTrade("spot")} className={card}>
        <div className={`${stage} p-3 flex flex-col justify-center gap-1.5`}>
          {[
            ["Spot trade", "Any Solana coin", "0% fee"],
            ["Futures", "Crypto, gold, US stocks on Lighter", "0% fee"],
            ["Swap across chains", "BTC, ETH… LI.FI's own 0.25% applies", "0% from us"],
          ].map(([t, n, f]) => (
            <div key={t} className={row}>
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-500/15 border border-emerald-400/40 shrink-0">
                <Zap className="w-3.5 h-3.5 text-emerald-300" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-black text-emerald-200 leading-tight">{t}</span>
                <span className="block text-[10.5px] text-emerald-100/45 truncate">{n}</span>
              </span>
              <span className="shrink-0 rounded-md bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 font-mono text-[12px] font-black text-emerald-200">{f}</span>
            </div>
          ))}
        </div>
        <div className="p-4 pt-3">
          <p className="text-[17px] font-black text-white leading-tight">0% brokerage on every trade</p>
          <p className="mt-1 text-[12.5px] leading-snug text-emerald-100/60">
            We take nothing on spot, futures or swaps. Spot and futures cost only the network&apos;s own small fee; your money stays in your own wallet.
          </p>
        </div>
      </button>

      {/* 2. trade from the chart */}
      <button type="button" onClick={() => onTrade("spot")} className={card}>
        <div className={`${stage} flex items-center justify-center`}>
          <span aria-hidden="true" className="absolute inset-0 top3-grid" />
          <div className="relative w-[230px] rounded-xl border border-emerald-800/70 bg-[#06110c] shadow-2xl shadow-black/60 p-1 text-[12px]">
            {[
              ["Buy the dip at", solUsd > 0 ? solUsd * 0.95 : null, "text-emerald-300", ArrowDownToLine],
              ["Take profit: sell at", solUsd > 0 ? solUsd * 1.1 : null, "text-red-300", Trophy],
              ["Alert when above", solUsd > 0 ? solUsd * 1.05 : null, "text-amber-200", Bell],
            ].map(([t, v, cls, I]) => (
              <span key={t} className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 first:bg-emerald-950/70">
                <I className={`w-3.5 h-3.5 shrink-0 ${cls}`} />
                <span className={`font-bold ${cls}`}>
                  {t} {v ? moneyCur(v, { digits: 2 }) : "a price"}
                </span>
              </span>
            ))}
            {solUsd > 0 && <span className="block px-2.5 pb-1 pt-0.5 text-[9.5px] text-gray-500">SOL now {moneyCur(solUsd, { digits: 2 })}</span>}
          </div>
        </div>
        <div className="p-4 pt-3">
          <p className="text-[17px] font-black text-white leading-tight">Trade from the chart</p>
          <p className="mt-1 text-[12.5px] leading-snug text-emerald-100/60">
            Right-click any price on a coin&apos;s chart (long-press on a phone) to buy the dip, take profit or set an alert there.
          </p>
        </div>
      </button>

      {/* 3. launch a coin */}
      <button type="button" onClick={onCreate} className={card}>
        <div className={`${stage} p-3 flex flex-col justify-center`}>
          {[
            [Wand2, "Name, ticker and logo", "Make the logo with AI, free"],
            [Rocket, "Launch on Solana", "Trades at once on a Meteora curve"],
            [Globe2, "Free website", "createcrypto.in/yourticker"],
          ].map(([I, t, n], i) => (
            <div key={t} className="flex items-stretch gap-2.5">
              <span className="flex flex-col items-center">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-500/15 border border-emerald-400/40 shrink-0">
                  <I className="w-3.5 h-3.5 text-emerald-300" />
                </span>
                {i < 2 && <span className="w-px flex-1 bg-emerald-800/70 my-0.5" />}
              </span>
              <span className={`min-w-0 ${i < 2 ? "pb-2" : ""}`}>
                <span className="block text-[12.5px] font-black text-emerald-200 leading-tight">{t}</span>
                <span className="block text-[10.5px] text-emerald-100/45 truncate">{n}</span>
              </span>
            </div>
          ))}
          {launchUsd && (
            <div className="mt-2 flex items-center justify-between rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1.5">
              <span className="text-[11px] text-emerald-100/70">All in, today</span>
              <span className="font-mono text-[15px] font-black text-white">{moneyCur(launchUsd, { digits: launchUsd * curRate() >= 100 ? 0 : 2 })}</span>
            </div>
          )}
        </div>
        <div className="p-4 pt-3">
          <p className="text-[17px] font-black text-white leading-tight">
            {inr && launchUsd ? `Launch a coin in India for only ${moneyCur(launchUsd, { digits: 0 })}` : "Launch your own coin in minutes"}
          </p>
          <p className="mt-1 text-[12.5px] leading-snug text-emerald-100/60">
            {launchSol ? `About ${launchSol.toFixed(3)} SOL in all: the ${LAUNCH_FEE_SOL} SOL launch fee, Solana's account deposits and your $${MIN_FIRST_BUY_USD} first buy.` : `A ${LAUNCH_FEE_SOL} SOL launch fee, Solana's account deposits and your $${MIN_FIRST_BUY_USD} first buy.`} You keep 50% of your coin&apos;s trading fees.
          </p>
        </div>
      </button>
    </section>
  );
}

/* ---------- the page ---------- */
export default function HomeOverview({ allCoins = [], onChart, onOpenCreate, onOpenLogo, onPage }) {
  const light = useTheme() === "light";
  const paint = (css) => (light ? cyanize(css) : css);
  const rate = useUsdInr();
  const quotesV = useLiveQuotesVersion();

  // one lookup of every listed coin by address
  const byAddr = useMemo(() => {
    const m = new Map();
    for (const c of allCoins) {
      const a = keyOf(c);
      if (a) m.set(a, c);
    }
    return m;
  }, [allCoins]);
  const latest = useRef(allCoins);
  latest.current = allCoins;

  // board membership: when the coin lists change (at most every 4 s; the exchange coins and the full lists arrive a few
  // seconds after the first rows) and every 10 s; within a board the rows are sorted by their live figure
  const [picks, setPicks] = useState(() => pickBoards(allCoins));
  const havePicks = picks.gainers.length > 0;
  const lastPick = useRef(0);
  const havePicksRef = useRef(havePicks);
  havePicksRef.current = havePicks;
  const pendingPick = useRef(null);
  useEffect(() => {
    const run = () => {
      lastPick.current = Date.now();
      pendingPick.current = null;
      setPicks(pickBoards(latest.current));
    };
    const wait = 4000 - (Date.now() - lastPick.current);
    if (wait <= 0 || !havePicksRef.current) run(); // the first coins are drawn at once
    else if (!pendingPick.current) pendingPick.current = setTimeout(run, wait);
  }, [allCoins]);
  useEffect(() => {
    const iv = setInterval(() => document.visibilityState === "visible" && setPicks(pickBoards(latest.current)), 10000);
    return () => {
      clearInterval(iv);
      clearTimeout(pendingPick.current);
    };
  }, []);
  useEffect(() => {
    if (havePicks) markRows(); // for the speed guard: the first real rows are on screen
  }, [havePicks]);

  const boardCoins = useMemo(() => {
    const out = [];
    const seen = new Set();
    for (const k of [...picks.gainers, ...picks.hot, ...picks.fresh, ...picks.big]) {
      const c = byAddr.get(k);
      if (c && !seen.has(k)) {
        seen.add(k);
        out.push(c);
      }
    }
    return out;
  }, [picks, byAddr]);
  const solCoins = useMemo(() => boardCoins.filter((c) => coinChain(c) === "solana"), [boardCoins]);

  // live prices: the per-second feed and the price robot's check for the Solana coins, exchange prices every 4 s
  const onSecond = useCallback((updates) => {
    const out = {};
    for (const [mint, d0] of Object.entries(updates)) {
      const { keepPrice, ...d } = keptPrice(d0, liveQuote(mint)?.priceUsd);
      const g = computeLiveGrowthRates(mint, d.priceUsd, d.h24 ?? null, d.h1 ?? null);
      out[mint] = { ...d, h24: g.h24, h1: g.h1 };
    }
    putQuotes(out);
  }, []);
  useEverySecondPrices(solCoins, onSecond);
  useCoinCheck(solCoins.map(keyOf), 15000);
  const cexIds = useMemo(() => Array.from(new Set(["bitcoin", "ethereum", "solana", ...picks.big])).sort().join(","), [picks.big]);
  const cexLive = useFeed(`/api/cex-live?ids=${cexIds}&bn=1`, 4000, 200)?.prices || {};
  const withTick = (c) => {
    const t = cexLive[keyOf(c)];
    const ref = num(c.priceUsd);
    if (!t || !(t.p > 0) || !(ref > 0) || Math.abs(t.p / ref - 1) > 0.1) return c;
    const mc = num(c.marketCap);
    return { ...c, priceUsd: t.p, marketCap: mc > 0 ? (mc * t.p) / ref : c.marketCap, priceChange: { ...c.priceChange, h24: t.c ?? c.priceChange?.h24 } };
  };

  // real 24h lines of the board coins, and their charts ready before a tap
  const [, setLinesV] = useState(0);
  useEffect(() => {
    if (!boardCoins.length) return undefined;
    let dead = false;
    const load = () => prefetchSparks(boardCoins).then(() => !dead && setLinesV((n) => n + 1));
    load();
    const again = setTimeout(load, 5000);
    requestCharts(
      boardCoins.map((c) => {
        const ch = coinChain(c);
        const addr = keyOf(c);
        return { addr, pair: c.pairAddress && c.pairAddress !== addr ? c.pairAddress : "", chain: ch, cg: ch ? "" : c.cgId || addr, born: born(c) };
      })
    );
    return () => {
      dead = true;
      clearTimeout(again);
    };
  }, [boardCoins]);

  const open = useCallback((c) => onChart?.(c), [onChart]);
  const [phoneBoard, setPhoneBoard] = useState("gainers");
  const vis = (id) => (phoneBoard === id ? "flex" : "hidden md:flex");
  // the King banner gets the coins the Markets page gives it: priced, live and genuine
  const kingCoins = useMemo(
    () => allCoins.map(withLiveQuote).filter((c) => num(c.priceUsd) > 0 && (isGenuine(c) || c.isRoyalVerified || c.isLocalPool)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allCoins, quotesV]
  );
  const rowsOf = (keys, figureOf, rankBy) =>
    keys
      .map((k) => byAddr.get(k))
      .filter(Boolean)
      .map((raw) => {
        const ch = coinChain(raw);
        const c = ch ? withLiveQuote(raw) : withTick(raw);
        return { c, ch, ...figureOf(c, ch) };
      })
      .sort((a, b) => rankBy(b) - rankBy(a))
      .map((r, i) => <Row key={keyOf(r.c)} c={r.c} rank={i + 1} figure={r.figure} tag={r.tag} sub={r.sub} onOpen={open} />);
  const chainSub = (c, ch) => `${chainName(ch)} · MC ${money(num(c.marketCap) || num(c.fdv))}`;
  void quotesV; // re-drawn with every live quote

  const byFigure = (r) => (r.figure == null ? -Infinity : r.figure);
  const gainers = rowsOf(picks.gainers, (c, ch) => ({ figure: pct(c, "h24"), tag: lifeAge(c), sub: chainSub(c, ch) }), byFigure);
  const hot = rowsOf(picks.hot, (c, ch) => ({ figure: pct(c, "h1"), tag: lifeAge(c, HOUR) || "1h", sub: chainSub(c, ch) }), byFigure);
  const fresh = rowsOf(picks.fresh, (c, ch) => ({ figure: pct(c, "h24"), tag: lifeAge(c) || "", sub: `${ageText(Date.now() - born(c))} old · ${chainName(ch)}` }), (r) => born(r.c));
  // the three biggest real 24h gains right now, for the showcase
  const topNow = picks.gainers
    .map((k) => byAddr.get(k))
    .filter(Boolean)
    .map((raw) => withLiveQuote(raw))
    .map((c) => ({ c, g: pct(c, "h24") }))
    .filter((r) => r.g != null && r.g > 0)
    .sort((a, b) => b.g - a.g)
    .slice(0, 3);
  const big = rowsOf(picks.big, (c) => ({ figure: pct(c, "h24"), tag: "", sub: `${c.baseToken?.name || ""} · ${money(num(c.marketCap))}` }), (r) => num(r.c.marketCap));

  // the market today
  const hub = useFeed("/api/hub-data?k=world,mood", 120000, 900);
  const w = hub?.world;
  const mood = hub?.mood?.days?.length ? hub.mood.days[hub.mood.days.length - 1][1] : null;
  const btc = cexLive.bitcoin;
  const eth = cexLive.ethereum;
  const sol = cexLive.solana;
  const launchSol = sol?.p > 0 ? LAUNCH_FEE_SOL + ACCOUNT_COSTS_SOL + MIN_FIRST_BUY_USD / sol.p : null;

  // callouts and headlines (after the coins)
  const sums = useFeed("/api/world-calls?sums=1", 60000, 2500);
  const club = useMemo(() => (sums?.club || []).filter((c) => c.x >= 6).sort((a, b) => b.x - a.x).slice(0, 10), [sums]);
  const news = useFeed("/api/social?k=n&sort=hot&n=6", 180000, 3500)?.posts || [];

  return (
    <div className="space-y-3">
      {/* ---------- what CreateCrypto is ---------- */}
      <section className="hero-shell relative rounded-2xl p-[1.5px] overflow-hidden">
        <div
          aria-hidden="true"
          className="hero-rim pointer-events-none absolute left-1/2 top-1/2 w-[200%] aspect-square -translate-x-1/2 -translate-y-1/2"
          style={{
            background: paint(
              "conic-gradient(from 0deg, rgba(16,185,129,0) 0deg, rgba(52,211,153,0.95) 40deg, rgba(250,204,21,0.85) 80deg, rgba(16,185,129,0) 130deg, rgba(16,185,129,0) 180deg, rgba(45,212,191,0.9) 220deg, rgba(167,139,250,0.75) 260deg, rgba(16,185,129,0) 310deg)"
            ),
          }}
        />
        <div className="relative overflow-hidden rounded-[15px] bg-[#050d0a] px-4 sm:px-6 py-4 sm:py-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute -top-28 left-[8%] w-[520px] h-[260px] rounded-full" style={{ background: paint("radial-gradient(closest-side, rgba(16,185,129,0.36), rgba(16,185,129,0.1) 55%, rgba(4,10,7,0))") }} />
            <div className="absolute -bottom-32 right-[4%] w-[560px] h-[280px] rounded-full" style={{ background: paint("radial-gradient(closest-side, rgba(45,212,191,0.28), rgba(250,204,21,0.06) 60%, rgba(4,10,7,0))") }} />
          </div>
          <div className="relative grid gap-4 lg:grid-cols-[1.25fr_1fr] items-center">
            <div className="text-center lg:text-left">
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-[#08130e]/80 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-black text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> Made for India · every coin, every chain
              </span>
              <h1 className="mt-2 font-black text-[22px] sm:text-3xl xl:text-[40px] tracking-tight text-white leading-[1.08]">
                Launch, trade and track{" "}
                <span className="bg-gradient-to-r from-emerald-300 via-yellow-200 to-teal-300 bg-clip-text text-transparent">every coin.</span>
              </h1>
              <p className="mt-2 text-[12px] sm:text-[14px] text-emerald-100/70 leading-relaxed max-w-2xl mx-auto lg:mx-0">
                Real prices checked every second, scam coins hidden, no brokerage from us on Solana coins and futures, and your money stays in
                your own wallet the whole time.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center lg:justify-start gap-2">
                <button
                  type="button"
                  onClick={onOpenCreate}
                  className="hero-cta relative overflow-hidden inline-flex items-center gap-2 bg-gradient-to-r from-emerald-400 via-emerald-300 to-teal-300 text-black font-black text-[13px] px-4 py-2.5 rounded-xl shadow-[0_0_22px_rgba(52,211,153,0.4)]"
                >
                  <span aria-hidden="true" className="hero-cta-shine pointer-events-none absolute inset-y-0 -left-1/3 w-1/3" />
                  <Rocket className="relative w-4 h-4" /> <span className="relative">Launch a coin</span>
                </button>
                <button type="button" onClick={() => openTrade("spot")} className="inline-flex items-center gap-2 border border-emerald-500/50 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-100 font-black text-[13px] px-4 py-2.5 rounded-xl">
                  <ArrowLeftRight className="w-4 h-4" /> Start trading
                </button>
                <button type="button" onClick={onOpenLogo} className="hidden sm:inline-flex items-center gap-2 border border-emerald-900/70 hover:border-emerald-500/50 text-emerald-100/85 font-black text-[13px] px-4 py-2.5 rounded-xl">
                  <Wand2 className="w-4 h-4 text-emerald-300" /> Make a logo with AI
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                [ShieldCheck, "Scam-checked", "Coins that can't be sold, honeypots and fake market caps are hidden"],
                [Zap, "0% brokerage", "We add no fee on Solana coins or futures; you pay only network fees"],
                [Lock, "Your wallet", "We never hold your money: every trade is signed by you"],
                [Rocket, launchSol ? `Launch ≈${launchSol.toFixed(3)} SOL` : "Launch a coin", `Fee ${LAUNCH_FEE_SOL} SOL + accounts + your $${MIN_FIRST_BUY_USD} first buy`],
              ].map(([Icon, t, s]) => (
                <div key={t} className="rounded-xl bg-[#08130e]/80 border border-emerald-800/60 px-2.5 py-2 sm:px-3 sm:py-2.5">
                  <span className="flex items-center gap-1.5 text-[11.5px] sm:text-[12.5px] font-black text-white">
                    <Icon className="w-4 h-4 text-emerald-300 shrink-0" /> {t}
                  </span>
                  <span className="hidden sm:block mt-1 text-[11px] leading-snug text-emerald-200/55">{s}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <TopThree solUsd={sol?.p > 0 ? sol.p : 0} launchSol={launchSol} onTrade={openTrade} onCreate={onOpenCreate} />

      {/* ---------- the market today ---------- */}
      <section aria-label="The market today" className="flex sm:grid sm:grid-cols-3 lg:grid-cols-6 gap-2 overflow-x-auto no-scrollbar snap-x -mx-3 px-3 sm:mx-0 sm:px-0">
        {w?.mcap > 0 && <Tile icon={Globe2} label="All crypto" value={money(w.mcap)} sub={w.pct != null ? `${fmtPct(w.pct)} today` : null} tone={upTone(w.pct)} />}
        {btc?.p > 0 && <Tile icon={Gauge} label="Bitcoin" value={bigPrice(btc.p)} sub={[rupees(btc.p), fmtPct(btc.c)].filter(Boolean).join(" · ")} tone={upTone(btc.c)} />}
        {eth?.p > 0 && <Tile icon={Layers} label="Ethereum" value={bigPrice(eth.p)} sub={[rupees(eth.p), fmtPct(eth.c)].filter(Boolean).join(" · ")} tone={upTone(eth.c)} />}
        {sol?.p > 0 && <Tile icon={Zap} label="Solana" value={bigPrice(sol.p)} sub={[rupees(sol.p), fmtPct(sol.c)].filter(Boolean).join(" · ")} tone={upTone(sol.c)} />}
        {mood != null && <Tile icon={Radar} label="Fear & Greed" value={`${mood} / 100`} sub={moodName(mood)} tone={mood < 45 ? "text-red-400" : mood >= 55 ? "text-emerald-400" : ""} />}
        {w?.up != null ? (
          <Tile icon={BarChart3} label="Big coins up" value={`${Math.round(w.up)}%`} sub="of the 200 biggest, 24h" />
        ) : (
          rate > 0 && !isUsdCur() && <Tile icon={IndianRupee} label="Dollar" value={moneyCur(1, { digits: 2 })} sub="for $1 today" />
        )}
      </section>

      <KingSpotlight allCoins={kingCoins} onChart={onChart} />

      <Happening open={open} byAddr={byAddr} rate={rate} />

      {/* ---------- why CreateCrypto: the main features, each with a real figure ---------- */}
      <section aria-label="What you can do here">
        <h2 className="flex items-center gap-2 px-1 mb-2 text-[13px] font-black uppercase tracking-wide text-emerald-200/60">
          <Sparkles className="w-4 h-4 text-emerald-300" /> Why people use CreateCrypto
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 md:grid-rows-2 gap-2">
          <Feature
            big
            icon={ArrowLeftRight}
            hue={paint("rgba(16,185,129,0.55)")}
            title="Trade any coin with 0% brokerage"
            text="Every Solana coin worth trading, checked for scams before it is shown, with live prices every second and a review of the exact price before you sign. Big coins on other chains trade from your own wallet too."
            proof="We add no fee on Solana coins"
            cta="Start trading"
            onClick={() => openTrade("spot")}
          >
            {topNow.length > 0 && (
              <span className="relative mt-4 block rounded-xl border border-emerald-900/60 bg-black/25 p-2">
                <span className="block px-1 pb-1 text-[10px] font-black uppercase tracking-wide text-emerald-200/45">Biggest real gains right now</span>
                {topNow.map(({ c, g }) => (
                  <span key={keyOf(c)} className="flex items-center gap-2 px-1 py-1">
                    <TokenLogo src={c.info?.imageUrl} mint={c.baseToken?.address} symbol={c.baseToken?.symbol} sizeClass="w-6 h-6 rounded-full text-[9px] shrink-0" />
                    <span className="font-black text-white text-[13px] truncate">{c.baseToken?.symbol}</span>
                    <span className="text-[11px] text-emerald-100/45 truncate">{chainName(coinChain(c) || "solana")}</span>
                    <span className="ml-auto font-black text-emerald-400 text-[13px] tabular-nums" title={pctTitle(g)}>
                      {fmtPct(g)}
                      {lifeAge(c) ? <span className="ml-1 text-[10px] font-bold text-emerald-200/45">{lifeAge(c)}</span> : null}
                    </span>
                  </span>
                ))}
              </span>
            )}
          </Feature>
          <Feature
            icon={CandlestickChart}
            hue={paint("rgba(250,204,21,0.45)")}
            title="Futures at 0% fees"
            text="Bitcoin, gold, oil and US stocks, long or short, on Lighter."
            proof="Up to 50× · no ETH needed"
            cta="Open futures"
            onClick={() => openTrade("futures")}
          />
          <Feature
            icon={Rocket}
            hue={paint("rgba(45,212,191,0.5)")}
            title="Launch your coin"
            text="Name, logo and a first buy. It trades at once on a Meteora curve."
            proof={launchSol ? `About ${launchSol.toFixed(3)} SOL in all` : `Fee ${LAUNCH_FEE_SOL} SOL`}
            cta="Launch a coin"
            onClick={onOpenCreate}
          />
          <Feature
            icon={Brain}
            hue={paint("rgba(167,139,250,0.5)")}
            title="AI Analyst"
            text="Price ranges for a week to a year, buy and sell zones, coin vs coin."
            proof="Ranges tested on 6 years of real prices"
            cta="Ask the analyst"
            onClick={() => openHub("ai")}
          />
          <Feature
            icon={Users}
            hue={paint("rgba(217,70,239,0.45)")}
            title="Callouts from the world"
            text="Coins called anywhere, followed to their real result, with Buy on every one."
            proof={sums?.day?.calls ? `${sums.day.calls.toLocaleString("en-US")} callouts in 24 h` : "Followed to the real result"}
            cta="See callouts"
            onClick={() => openCommunity("callouts")}
          />
        </div>
      </section>

      {/* ---------- four live boards (phones: one at a time) ---------- */}
      <div className="md:hidden flex gap-1 rounded-xl border border-emerald-900/60 bg-[#06100b] p-1" role="tablist" aria-label="Coin boards">
        {[
          ["gainers", "Gainers"],
          ["hot", "Hot 1h"],
          ["fresh", "New"],
          ["big", "Big"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={phoneBoard === id}
            onClick={() => setPhoneBoard(id)}
            className={`flex-1 rounded-lg py-1.5 text-[12px] font-black ${phoneBoard === id ? "bg-emerald-400 text-black" : "text-emerald-100/70"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-2.5 md:grid-cols-2 2xl:grid-cols-4">
        <Board className={vis("gainers")} icon={Flame} title="Top gainers" note="Biggest real 24h rise · new coins since launch" rows={gainers} empty="Loading top gainers" onAll={() => onPage?.("markets", "trending")} />
        <Board className={vis("hot")} icon={Zap} title="Hot this hour" note="Biggest rise in the last hour" rows={hot} empty="Loading" onAll={() => onPage?.("markets", "movers")} />
        <Board className={vis("fresh")} icon={Sparkles} title="Just launched" note="Newest coins with $10K+ traded" rows={fresh} empty="Loading new coins" onAll={() => onPage?.("markets", "new")} />
        <Board className={vis("big")} icon={Crown} title="Big coins" note="Biggest by market cap · live exchange prices" rows={big} empty="Loading big coins" onAll={() => onPage?.("markets", "mcap")} />
      </div>

      {/* ---------- callouts and headlines ---------- */}
      <div className="grid gap-2.5 lg:grid-cols-[1.1fr_1fr] lg:items-start">
        <section className="rounded-2xl border border-purple-900/50 bg-[#0a0611] p-3 min-w-0">
          <header className="flex items-center gap-2 mb-2">
            <Trophy className="w-4 h-4 text-fuchsia-300" />
            <span className="font-black text-white text-[14px] flex-1">Up 500% or more</span>
            <button type="button" onClick={() => openCommunity("callouts", "club")} className="inline-flex items-center gap-0.5 text-[11px] font-black text-fuchsia-300 hover:text-fuchsia-200">
              All callouts <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </header>
          {club.length ? (
            <div className="grid sm:grid-cols-2 gap-1.5">
              {club.map((c, i) => (
                <button
                  key={`${c.c}:${c.a}`}
                  type="button"
                  onClick={() => open(callCoin(c, byAddr))}
                  className={`${i >= 6 ? "hidden sm:flex" : "flex"} items-center gap-2.5 rounded-xl border border-purple-900/40 bg-purple-500/[0.04] hover:border-fuchsia-500/50 px-2.5 py-2 text-left min-w-0`}
                >
                  <TokenLogo src={c.i} mint={c.a} symbol={c.y} sizeClass="w-9 h-9 rounded-xl text-[10px] shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-black text-white text-[13px] truncate">{c.y}</span>
                    <span className="block text-[10.5px] text-purple-100/50 truncate">
                      {chainName(c.c || "")} · MC {money(c.m)}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block font-black text-[14px] text-emerald-400 leading-tight">{times(c.x)}</span>
                    <span className="block text-[10px] text-purple-100/45">{c.age ? `in ${ageText(c.age)}` : "in 24 h"}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="py-6 text-center text-[12px] text-purple-100/50">{sums ? "No coin is up 500% or more right now." : "Loading callouts…"}</p>
          )}
        </section>

        <section className="rounded-2xl border border-emerald-900/60 bg-[#06100b] p-3 min-w-0">
          <header className="flex items-center gap-2 mb-1.5">
            <Newspaper className="w-4 h-4 text-emerald-300" />
            <span className="font-black text-white text-[14px] flex-1">Top stories</span>
            <button type="button" onClick={() => openCommunity("news")} className="inline-flex items-center gap-0.5 text-[11px] font-black text-emerald-300 hover:text-emerald-200">
              All news <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </header>
          {news.length ? (
            <ul className="divide-y divide-emerald-900/40">
              {news.slice(0, 6).map((p) => (
                <li key={p.key}>
                  <button type="button" onClick={() => openCommunity("news")} className="w-full text-left py-2 hover:opacity-85">
                    <span className="block text-[13px] font-bold text-white leading-snug line-clamp-2">{p.tt}</span>
                    <span className="block mt-0.5 text-[10.5px] text-emerald-200/45">
                      {p.site}
                      {p.at ? ` · ${ago(p.at)}` : ""}
                      {p.cm > 0 ? ` · ${p.cm} comments` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-[12px] text-emerald-200/50">Loading headlines…</p>
          )}
        </section>
      </div>

      {/* ---------- everything on the site ---------- */}
      <section>
        <h2 className="flex items-center gap-2 px-1 mb-2 text-[13px] font-black uppercase tracking-wide text-emerald-200/60">
          <LayoutGrid className="w-4 h-4 text-emerald-300" /> Everything on CreateCrypto
        </h2>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Group icon={ArrowLeftRight} title="Trade">
            <Item icon={ArrowLeftRight} title="Spot" badge="0% fee" text="Buy and sell Solana coins with no fee from us, and big coins on other chains." onClick={() => openTrade("spot")} />
            <Item icon={CandlestickChart} title="Futures" badge="0% fee" text="Crypto, gold, oil and US stocks with leverage on Lighter. No ETH needed." onClick={() => openTrade("futures")} />
            <Item icon={Layers} title="Options" text="Bitcoin, Ethereum, Solana, gold and stock options on Derive." onClick={() => openTrade("options")} />
            <Item icon={Bell} title="Price alerts" text="Set an alert on any coin's page; we tell you when it hits." onClick={() => onPage?.("markets", "watchlist")} />
          </Group>
          <Group icon={BarChart3} title="Research">
            <Item icon={BarChart3} title="Pro Hub" text="Market health, money flow, cycles, futures data: 146 cards." onClick={() => openHub("market")} />
            <Item icon={Radar} title="Radar" badge="New" text="Big trades, money flow, order books and network fees, right now." onClick={() => openHub("radar")} />
            <Item icon={FlaskConical} title="Chart Lab" text="Any coin's real chart that draws what you type or say." onClick={() => openHub("lab")} />
            <Item icon={Brain} title="AI Analyst" text="Tested price ranges, buy and sell zones, compare coins, SIP test." onClick={() => openHub("ai")} />
          </Group>
          <Group icon={Users} title="People and help">
            <Item icon={Users} title="Callouts" text="Coins called all over the world, with live profit and loss." onClick={() => openCommunity("callouts")} />
            <Item icon={Newspaper} title="X, Instagram, Bluesky, news" text="Real crypto posts and stories of the last 48 hours, with Buy on every coin." onClick={() => openCommunity("x")} />
            <Item icon={MessageCircle} title="AI Copilot" badge="Ctrl+J" text="Ask anything in English, Hindi or Hinglish; it checks coins live." onClick={() => window.dispatchEvent(new CustomEvent("pr:copilot", { detail: {} }))} />
            <Item icon={Wrench} title="Tools" text="Wallet checks, calculators, coin safety and launch simulators." onClick={() => openSection("tools")} />
          </Group>
          <Group icon={Rocket} title="Build and keep">
            <Item icon={Rocket} title="Launch a coin" text="Your own coin on a Meteora curve in about a minute." onClick={onOpenCreate} />
            <Item icon={Wand2} title="AI logo maker" badge="Free" text="Describe it in English or Hindi and get four logos." onClick={onOpenLogo} />
            <Item icon={Wallet} title="My Coins" text="Your portfolio in your own currency, profit and loss, your launched coins." onClick={() => openSection("portfolio")} />
            <Item icon={ShieldCheck} title="Scam check" text="Every coin shown passed a sell test and a honeypot check first." onClick={() => onPage?.("markets", "trending")} />
          </Group>
        </div>
      </section>

      {/* ---------- how a launch works ---------- */}
      <section className="rounded-2xl border border-emerald-900/60 bg-gradient-to-br from-[#07130d] to-[#050c08] p-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="lg:w-[30%]">
            <h2 className="font-black text-white text-[18px] leading-tight">Your own coin in about a minute</h2>
            <p className="mt-1 text-[12px] text-emerald-100/60">No coding. A fair start for everyone: no presale, no mint authority, liquidity locked forever.</p>
          </div>
          <ol className="flex-1 grid sm:grid-cols-3 gap-2">
            {[
              ["1", "Name, logo, first buy", `Pick a name and ticker, make a logo with AI or upload one, buy at least $${MIN_FIRST_BUY_USD} of it.`],
              ["2", "It trades at once", `It starts at about $${START_MCAP_USD.toLocaleString("en-US")} market cap on a Meteora curve; every buy moves the price up.`],
              ["3", "Graduates and earns", `At about $${GRADUATION_MCAP_USD.toLocaleString("en-US")} it moves to a locked pool. You earn half the trading fee and ${CREATOR_SHARE_PCT}% of the coin.`],
            ].map(([n, t, s]) => (
              <li key={n} className="rounded-xl border border-emerald-900/50 bg-[#06100b] p-3">
                <span className="flex items-center gap-2 font-black text-white text-[13px]">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-400 text-black text-[12px]">{n}</span>
                  {t}
                </span>
                <span className="block mt-1.5 text-[11.5px] leading-snug text-emerald-100/55">{s}</span>
              </li>
            ))}
          </ol>
          <div className="flex lg:flex-col gap-2 shrink-0">
            <button type="button" onClick={onOpenCreate} className="flex-1 inline-flex items-center justify-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-black font-black text-[13px] px-4 py-2.5 rounded-xl">
              <Rocket className="w-4 h-4" /> Launch now
            </button>
            <button type="button" onClick={() => onPage?.("launchpad")} className="flex-1 inline-flex items-center justify-center gap-1 border border-emerald-500/40 text-emerald-200 font-black text-[13px] px-4 py-2.5 rounded-xl hover:bg-emerald-500/10">
              How it works <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
