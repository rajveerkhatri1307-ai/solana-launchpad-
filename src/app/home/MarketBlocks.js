"use client";

// Home → Markets, top of the page: the market in blocks, like an exchange's markets home (CoinDCX style) but our own:
// Top gainers, Top losers, Hot this hour, New listings, Big market cap, Small caps, Futures (Lighter, 0% fee) and
// Options (Deribit's biggest trades of the last hour). Every figure is real and live; the full table follows below.
// Blocks re-pick their coins every 10 s (rows don't jump on every tick); prices move every second.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Flame, TrendingDown, Zap, Sparkles, Crown, Gem, CandlestickChart, Layers, ChevronRight } from "lucide-react";
import TokenLogo from "../TokenLogo";
import { coinChain, chainName } from "../chains";
import { isDollarCoin } from "../coinQuality";
import { withLiveQuote, useLiveQuotesVersion, putQuotes, keptPrice, liveQuote, genuineNow } from "../liveQuotes";
import { useEverySecondPrices, computeLiveGrowthRates } from "../useEverySecondPrices";
import { useCoinCheck } from "../priceVerifier";
import { prefetchSparks } from "../CoinTable";
import { fmtPct, pctTitle } from "../pctFormat";
import { lifeAge } from "../lifeAge";
import { ageText } from "../worldSources";
import { openFutures } from "../social/mentions";
import { money, useFeed, openTrade } from "./kit";
import { Row, Board, sound, pct, born } from "./Overview";

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const HOUR = 3600e3;
const N = 5;
const keyOf = (c) => String(c?.baseToken?.address || "");

function pick(all) {
  const dex = [];
  const cex = [];
  for (const raw of all) {
    if (!coinChain(raw)) {
      if (!isDollarCoin(raw) && num(raw.priceUsd) > 0 && num(raw.marketCap) > 0) cex.push(raw);
      continue;
    }
    if (!genuineNow(raw)) continue;
    const c = withLiveQuote(raw);
    if (sound(c)) dex.push(c);
  }
  const both = dex.concat(cex.filter((c) => num(c.volume?.h24) >= 100000));
  const top = (list, score) =>
    list
      .map((c) => [c, score(c)])
      .filter(([, s]) => s != null && Number.isFinite(s))
      .sort((a, b) => b[1] - a[1])
      .slice(0, N)
      .map(([c]) => keyOf(c));
  const now = Date.now();
  const mc = (c) => num(c.marketCap) || num(c.fdv);
  return {
    gainers: top(both, (c) => pct(c, "h24")),
    losers: top(both, (c) => {
      const v = pct(c, "h24");
      return v != null && v < 0 && num(c.volume?.h24) >= 10000 ? -v : null;
    }),
    hot: top(dex, (c) => {
      const v = pct(c, "h1");
      return v != null && v > 0 && num(c.volume?.h24) >= 5000 ? v : null;
    }),
    fresh: top(dex, (c) => {
      const t = born(c);
      return t > 0 && now - t < 24 * HOUR && num(c.volume?.h24) >= 10000 && mc(c) >= 10000 ? t : null;
    }),
    big: top(cex, (c) => num(c.marketCap)),
    // small caps people really trade: $50K-$2M market cap, busiest first
    small: top(dex, (c) => (mc(c) >= 50000 && mc(c) <= 2e6 && num(c.volume?.h24) >= 20000 && pct(c, "h24") != null ? num(c.volume?.h24) : null)),
  };
}

const usd = (v) => {
  const n = Number(v);
  if (!(n > 0)) return "—";
  if (n >= 1000) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (n >= 1) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return "$" + n.toPrecision(4);
};
const usdShort = (v) => {
  const n = Number(v) || 0;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${n.toFixed(0)}`;
};

function FutRow({ m, rank }) {
  const up = m.ch >= 0;
  return (
    <button
      type="button"
      onClick={() => openFutures(m.s, up ? "long" : "short")}
      className="w-full flex items-center gap-2.5 px-2 py-2 rounded-xl hover:bg-amber-500/[0.06] text-left transition-colors"
    >
      <span className="w-4 text-[11px] font-black text-emerald-200/35 text-center shrink-0">{rank}</span>
      <TokenLogo symbol={m.s} sizeClass="w-8 h-8 rounded-full text-[10px] shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-black text-white text-[13px] leading-tight truncate">{m.s}-PERP</span>
        <span className="block text-[11px] text-emerald-200/50 leading-tight truncate">Vol {usdShort(m.vol)} · OI {usdShort(m.oi)}</span>
      </span>
      <span className="text-right shrink-0 min-w-[78px]">
        <span className="block font-mono text-[12.5px] text-white leading-tight">{usd(m.px)}</span>
        <span className={`block font-mono font-black text-[12px] leading-tight ${up ? "text-emerald-400" : "text-red-400"}`} title={pctTitle(m.ch, "24h")}>
          {fmtPct(m.ch)}
        </span>
      </span>
    </button>
  );
}

const expTxt = (ms) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
function OptRow({ t, rank }) {
  const buy = t.side === "b";
  return (
    <button
      type="button"
      onClick={() => openTrade("options")}
      className="w-full flex items-center gap-2.5 px-2 py-2 rounded-xl hover:bg-violet-500/[0.06] text-left transition-colors"
    >
      <span className="w-4 text-[11px] font-black text-emerald-200/35 text-center shrink-0">{rank}</span>
      <TokenLogo symbol={t.coin} sizeClass="w-8 h-8 rounded-full text-[10px] shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-black text-white text-[13px] leading-tight truncate">
          {t.coin} {Number(t.strike).toLocaleString("en-US")} {t.put ? "Put" : "Call"}
        </span>
        <span className="block text-[11px] text-emerald-200/50 leading-tight truncate">
          {expTxt(t.exp)} · {t.amt} {t.coin}
        </span>
      </span>
      <span className="text-right shrink-0 min-w-[78px]">
        <span className="block font-mono text-[12.5px] text-white leading-tight">{usdShort(t.prem)}</span>
        <span className={`block font-black text-[11.5px] leading-tight ${buy ? "text-emerald-400" : "text-red-400"}`}>{buy ? "Bought" : "Sold"}</span>
      </span>
    </button>
  );
}

const TONE = {
  up: "bg-emerald-500/10 border-emerald-500/30 text-emerald-300",
  down: "bg-red-500/10 border-red-500/30 text-red-300",
  hot: "bg-orange-500/10 border-orange-500/30 text-orange-300",
  new: "bg-sky-500/10 border-sky-500/30 text-sky-300",
  big: "bg-amber-400/10 border-amber-400/30 text-amber-300",
  small: "bg-teal-500/10 border-teal-500/30 text-teal-300",
  fut: "bg-yellow-500/10 border-yellow-500/30 text-yellow-300",
  opt: "bg-violet-500/10 border-violet-500/30 text-violet-300",
};

export default function MarketBlocks({ allCoins = [], onChart, onTab }) {
  const quotesV = useLiveQuotesVersion();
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
  const [picks, setPicks] = useState(() => pick(allCoins));
  const have = picks.gainers.length > 0;
  const haveRef = useRef(have);
  haveRef.current = have;
  useEffect(() => {
    if (!haveRef.current) setPicks(pick(latest.current));
  }, [allCoins]);
  useEffect(() => {
    const iv = setInterval(() => document.visibilityState === "visible" && setPicks(pick(latest.current)), 10000);
    return () => clearInterval(iv);
  }, []);

  const blockCoins = useMemo(() => {
    const out = [];
    const seen = new Set();
    for (const list of Object.values(picks))
      for (const k of list) {
        const c = byAddr.get(k);
        if (c && !seen.has(k)) {
          seen.add(k);
          out.push(c);
        }
      }
    return out;
  }, [picks, byAddr]);
  const solCoins = useMemo(() => blockCoins.filter((c) => coinChain(c) === "solana"), [blockCoins]);

  // live prices: Solana coins every second (and the price robot's check), exchange coins every 4 s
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
  const cexIds = useMemo(
    () => Array.from(new Set(blockCoins.filter((c) => !coinChain(c)).map(keyOf))).sort().join(","),
    [blockCoins]
  );
  const cexLive = useFeed(cexIds ? `/api/cex-live?ids=${cexIds}&bn=1` : "", 4000, 300)?.prices || {};
  const withTick = (c) => {
    const t = cexLive[keyOf(c)];
    const ref = num(c.priceUsd);
    if (!t || !(t.p > 0) || !(ref > 0) || Math.abs(t.p / ref - 1) > 0.1) return c;
    const mc = num(c.marketCap);
    return { ...c, priceUsd: t.p, marketCap: mc > 0 ? (mc * t.p) / ref : c.marketCap, priceChange: { ...c.priceChange, h24: t.c ?? c.priceChange?.h24 } };
  };

  // the blocks' small lines
  const [, setLinesV] = useState(0);
  useEffect(() => {
    if (!blockCoins.length) return undefined;
    let dead = false;
    prefetchSparks(blockCoins).then(() => !dead && setLinesV((n) => n + 1));
    return () => {
      dead = true;
    };
  }, [blockCoins]);

  // futures and options (server, cached; read only while someone looks)
  const radar = useFeed("/api/radar?k=lighter,opts", 20000, 1200);
  const lt = radar?.lighter?.d;
  const op = radar?.opts?.d;
  const [futView, setFutView] = useState("up");
  const futList = useMemo(() => {
    if (!lt) return [];
    if (futView === "up") return (lt.up || []).slice(0, N);
    if (futView === "down") return (lt.down || []).slice(0, N);
    return (lt.top || []).slice(0, N);
  }, [lt, futView]);

  const open = useCallback((c) => onChart?.(c), [onChart]);
  // "See all": gainers / losers open Trade → Spot on that list; the rest switch the table below to its tab
  const all = (id) => {
    if (id === "gainers" || id === "losers") {
      try {
        localStorage.setItem("pr_spot_cat_v1", id);
      } catch {}
      openTrade("spot");
      return;
    }
    onTab?.(id);
    setTimeout(() => document.getElementById("market-table")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  void quotesV;
  const sub = (c, ch) => (ch ? `MC ${money(num(c.marketCap) || num(c.fdv))} · ${chainName(ch)}` : `${c.baseToken?.name || ""} · ${money(num(c.marketCap))}`);
  const rows = (keys, figureOf, rankBy) =>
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
  const byFig = (r) => (r.figure == null ? -Infinity : r.figure);
  const d24 = (c, ch) => ({ figure: pct(c, "h24"), tag: ch ? lifeAge(c) : "", sub: sub(c, ch) });

  const blocks = [
    { id: "gainers", el: <Board tone={TONE.up} icon={Flame} title="Top gainers" note="Biggest real 24h rise" rows={rows(picks.gainers, d24, byFig)} empty="Loading" onAll={() => all("gainers")} /> },
    { id: "losers", el: <Board tone={TONE.down} icon={TrendingDown} title="Top losers" note="Biggest 24h fall · $10K+ traded" rows={rows(picks.losers, d24, (r) => -byFig(r))} empty="Loading" onAll={() => all("losers")} /> },
    { id: "hot", el: <Board tone={TONE.hot} icon={Zap} title="Hot this hour" note="Biggest rise in the last hour" rows={rows(picks.hot, (c, ch) => ({ figure: pct(c, "h1"), tag: lifeAge(c, HOUR) || "1h", sub: sub(c, ch) }), byFig)} empty="Loading" onAll={() => all("movers")} /> },
    { id: "fresh", el: <Board tone={TONE.new} icon={Sparkles} title="New listings" note="Newest coins with $10K+ traded" rows={rows(picks.fresh, (c, ch) => ({ figure: pct(c, "h24"), tag: lifeAge(c) || "", sub: `${ageText(Date.now() - born(c))} old · ${chainName(ch)}` }), (r) => born(r.c))} empty="Loading" onAll={() => all("new")} /> },
    { id: "big", el: <Board tone={TONE.big} icon={Crown} title="Big market cap" note="Biggest coins · live exchange prices" rows={rows(picks.big, (c) => ({ figure: pct(c, "h24"), tag: "", sub: sub(c, null) }), (r) => num(r.c.marketCap))} empty="Loading" onAll={() => all("mcap")} /> },
    { id: "small", el: <Board tone={TONE.small} icon={Gem} title="Small caps" note="$50K-$2M market cap · busiest" rows={rows(picks.small, d24, (r) => num(r.c.volume?.h24))} empty="Loading" onAll={() => all("trending")} /> },
    {
      id: "fut",
      el: (
        <Board
          tone={TONE.fut}
          icon={CandlestickChart}
          title="Futures"
          note={lt ? `${lt.markets} markets · 0% fee · Lighter` : "Lighter · 0% fee"}
          allLabel="Trade"
          onAll={() => openTrade("futures")}
          rows={
            lt
              ? [
                  <div key="t" className="flex gap-1 px-1.5 pb-1">
                    {[
                      ["up", "Gainers"],
                      ["down", "Losers"],
                      ["top", "Most traded"],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setFutView(id)}
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-black border ${futView === id ? "bg-yellow-400/15 border-yellow-400/40 text-yellow-200" : "border-emerald-900/60 text-emerald-200/55 hover:text-white"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>,
                  ...futList.map((m, i) => <FutRow key={m.s} m={m} rank={i + 1} />),
                ]
              : []
          }
          empty="Loading futures"
        />
      ),
    },
    {
      id: "opt",
      el: (
        <Board
          tone={TONE.opt}
          icon={Layers}
          title="Options"
          note={op?.sum ? `Last hour: calls bought ${usdShort(op.sum.callBuy)} · puts ${usdShort(op.sum.putBuy)}` : "Biggest trades of the last hour"}
          allLabel="Trade"
          onAll={() => openTrade("options")}
          rows={(op?.top || []).slice(0, N).map((t, i) => <OptRow key={`${t.coin}${t.strike}${t.exp}${t.ms}${i}`} t={t} rank={i + 1} />)}
          empty="Loading options"
        />
      ),
    },
  ];

  return (
    <section aria-label="Market blocks" className="mb-3">
      {/* phones: one swipeable row of blocks; wider: a grid */}
      <div className="flex md:grid md:grid-cols-2 xl:grid-cols-4 gap-2.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory pb-1 -mx-1 px-1 md:mx-0 md:px-0">
        {blocks.map((b) => (
          <div key={b.id} className="snap-start shrink-0 w-[86vw] sm:w-[60vw] md:w-auto flex">
            {React.cloneElement(b.el, { className: "flex w-full" })}
          </div>
        ))}
      </div>
      <div className="md:hidden mt-1 flex items-center justify-center gap-1 text-[10.5px] text-emerald-200/40">
        Swipe for more <ChevronRight className="w-3 h-3" />
      </div>
    </section>
  );
}
