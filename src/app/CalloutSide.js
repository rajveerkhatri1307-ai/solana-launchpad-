"use client";

// The side column of Callouts, laid out like pump.fun's: today's numbers with the live radar, "What's happening" (the
// biggest real movers among listed coins, futures markets on Lighter, coins up 500%+) and the sources whose calls
// worked best (in place of "Who to follow"). Every figure is real: the coin lists' own, Lighter's market data and the
// callout robot's judged results.
import React, { useEffect, useMemo, useState } from "react";
import { Activity, ChevronRight, Crown, Flame, Megaphone, Star, Target, TrendingUp } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { fmtPct } from "./pctFormat";
import { isDollarCoin, isGenuine } from "./coinQuality";
import { SOURCES, times } from "./worldSources";
import { SrcIcon, usd, moveText } from "./WorldFeed";
import { Radar } from "./WorldBoards";
import { ltMarkets } from "./lighter";
import { openFutures } from "./social/mentions";

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const box = "comm-side rounded-2xl border border-fuchsia-500/25 bg-[#0c0716]";

// Lighter's futures markets, read once a minute while the Perps tab is open (Lighter allows 60 reads a minute per visitor)
function usePerps(on) {
  const [list, setList] = useState(null);
  useEffect(() => {
    if (!on) return undefined;
    let dead = false;
    const get = () => {
      if (document.visibilityState !== "visible") return;
      ltMarkets()
        .then((l) => !dead && setList(l))
        .catch(() => !dead && setList((v) => v || []));
    };
    get();
    const id = setInterval(get, 60000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [on]);
  return list;
}

function Row({ logo, title, sub, right, rightSub, cls, onClick }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-white/[0.03] rounded-xl">
      {logo}
      <span className="min-w-0 flex-1">
        <span className="block font-black text-white text-[14px] truncate">{title}</span>
        <span className="block text-[12px] font-mono text-purple-100/50 truncate">{sub}</span>
      </span>
      <span className="text-right shrink-0">
        <span className="block font-black text-white text-[13.5px]">{right}</span>
        <span className={`block text-[12px] font-black ${cls}`}>{rightSub}</span>
      </span>
    </button>
  );
}

export function WhatsHappening({ coins = [], sums, onCoin, onWorld }) {
  const [tab, setTab] = useState("coins");
  const perps = usePerps(tab === "perps");
  const movers = useMemo(() => {
    const out = [];
    for (const c of coins) {
      const ch = c.priceChange?.h24;
      if (ch == null || !(num(c.priceUsd) > 0) || isDollarCoin(c) || !isGenuine(c)) continue;
      if (num(c.volume?.h24) < 10000 || num(c.marketCap || c.fdv) < 10000) continue;
      out.push(c);
    }
    return out.sort((a, b) => b.priceChange.h24 - a.priceChange.h24).slice(0, 6);
  }, [coins]);
  const perpRows = useMemo(() => (perps || []).filter((m) => m.vol >= 1e6 && m.change != null && (m.mark || m.last) > 0).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 6), [perps]);
  const club = (sums?.club || []).slice(0, 6);
  const tabs = [
    ["coins", "Coins"],
    ["perps", "Perps"],
    ["club", "500%+"],
  ];
  return (
    <section className={box}>
      <div className="px-4 pt-3.5 flex items-center justify-between">
        <h3 className="font-black text-white text-[16px]">What&apos;s happening</h3>
        <span className="text-[11px] text-purple-100/45">live</span>
      </div>
      <div className="mt-2 px-4 flex gap-5 border-b border-purple-900/50">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`pb-2 -mb-px text-[14px] font-black border-b-2 ${tab === id ? "text-white border-fuchsia-400" : "text-purple-100/50 border-transparent hover:text-white"}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="p-1.5">
        {tab === "coins" &&
          (movers.length ? (
            movers.map((c) => {
              const b = c.baseToken || {};
              return (
                <Row
                  key={b.address}
                  onClick={() => onCoin(c)}
                  logo={<TokenLogo src={c.info?.imageUrl} mint={b.address} symbol={b.symbol} sizeClass="w-11 h-11 rounded-full text-[10px] shrink-0" />}
                  title={b.symbol}
                  sub={formatExactPrice(num(c.priceUsd))}
                  right={usd(num(c.marketCap || c.fdv))}
                  rightSub={fmtPct(c.priceChange.h24)}
                  cls={c.priceChange.h24 >= 0 ? "text-emerald-400" : "text-red-400"}
                />
              );
            })
          ) : (
            <p className="px-3 py-6 text-center text-[12px] text-purple-100/45">Loading coins…</p>
          ))}
        {tab === "perps" &&
          (perps == null ? (
            <p className="px-3 py-6 text-center text-[12px] text-purple-100/45">Loading futures markets…</p>
          ) : perpRows.length ? (
            perpRows.map((m) => (
              <Row
                key={m.id}
                onClick={() => openFutures(m.sym)}
                logo={<span className="w-11 h-11 rounded-full shrink-0 flex items-center justify-center bg-fuchsia-500/15 border border-fuchsia-500/30 text-[12px] font-black text-fuchsia-100">{m.sym.slice(0, 4)}</span>}
                title={`${m.sym}-USD`}
                sub={`${formatExactPrice(m.mark || m.last)} · ${m.maxLev}×`}
                right={usd(m.vol)}
                rightSub={fmtPct(m.change)}
                cls={m.change >= 0 ? "text-emerald-400" : "text-red-400"}
              />
            ))
          ) : (
            <p className="px-3 py-6 text-center text-[12px] text-purple-100/45">Lighter didn&apos;t answer. Try again in a minute.</p>
          ))}
        {tab === "club" &&
          (club.length ? (
            club.map((c) => (
              <Row
                key={`${c.c}:${c.a}`}
                onClick={() => onWorld(c)}
                logo={<TokenLogo src={c.i} mint={c.a} symbol={c.y} sizeClass="w-11 h-11 rounded-full text-[10px] shrink-0" />}
                title={c.y}
                sub={c.p > 0 ? formatExactPrice(c.p) : c.n}
                right={c.m > 0 ? usd(c.m) : "—"}
                rightSub={times(c.x)}
                cls="text-emerald-400"
              />
            ))
          ) : (
            <p className="px-3 py-6 text-center text-[12px] text-purple-100/45">No coin is up 500% or more right now.</p>
          ))}
      </div>
      {tab === "perps" && <p className="px-4 pb-3 -mt-1 text-[10.5px] text-purple-100/40">Lighter futures with $1M+ traded today, biggest moves first. 0% fees.</p>}
    </section>
  );
}

// today's callout numbers beside the radar of the last hour
export function CalloutsToday({ sums, onWorld }) {
  const day = sums?.day;
  const top = sums?.best?.day?.[0];
  const cells = day?.calls
    ? [
        [Megaphone, "Callouts 24h", day.calls.toLocaleString("en-US"), "text-white"],
        [Target, "Up since called", day.judged >= 10 ? `${day.up}%` : "—", day.judged >= 10 && day.up >= 50 ? "text-emerald-400" : "text-white"],
        [TrendingUp, "Rose 100%+", day.x2.toLocaleString("en-US"), day.x2 > 0 ? "text-amber-300" : "text-white"],
        [Star, "Best today", top ? moveText(top.pk / top.p0) : "—", top ? "text-emerald-400" : "text-white"],
      ]
    : [];
  return (
    <section className={`${box} comm-aura`}>
      <div className="comm-inner rounded-[14px] p-3.5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 font-black text-white text-[15px]">
            <Activity className="w-4 h-4 text-fuchsia-300" /> Callouts today
          </h3>
          {top && (
            <button type="button" onClick={() => onWorld(top)} className="text-[11.5px] font-black text-emerald-300 hover:underline truncate max-w-[45%]">
              ${top.y} {moveText(top.pk / top.p0)}
            </button>
          )}
        </div>
        {cells.length > 0 && (
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {cells.map(([Icon, label, value, cls]) => (
              <div key={label} className="rounded-xl bg-[#120a20]/70 border border-fuchsia-500/20 px-2.5 py-2">
                <p className="flex items-center gap-1 text-[10px] font-bold text-purple-200/60">
                  <Icon className="w-3 h-3" /> {label}
                </p>
                <p className={`font-black text-[16px] leading-tight ${cls}`}>{value}</p>
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 flex justify-center">
          <Radar sums={sums} onOpen={onWorld} />
        </div>
      </div>
    </section>
  );
}

// the sources whose calls worked best (judged on real prices), like pump.fun's "Who to follow"
export function BestCallers({ sums, onAll, onPick }) {
  const list = useMemo(
    () =>
      [...(sums?.sources || [])]
        .filter((s) => s.judged >= 10)
        .sort((a, b) => (b.midPeak ?? -1e9) - (a.midPeak ?? -1e9))
        .slice(0, 5),
    [sums]
  );
  if (!list.length) return null;
  return (
    <section className={box}>
      <div className="px-4 pt-3.5 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 font-black text-white text-[16px]">Who calls best</h3>
        <button type="button" onClick={onAll} className="inline-flex items-center gap-0.5 text-[12px] font-bold text-purple-100/55 hover:text-white">
          View all <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="p-1.5">
        {list.map((s, i) => (
          <button key={s.s} type="button" onClick={() => onPick(s.s)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-white/[0.03] rounded-xl">
            <SrcIcon s={s.s} size="w-10 h-10" icon="w-5 h-5" />
            <span className="min-w-0 flex-1">
              <span className="block font-black text-white text-[14px] truncate">
                {SOURCES[s.s]?.name} {i === 0 && <Crown className="inline w-3.5 h-3.5 text-amber-300 -mt-0.5" />}
              </span>
              <span className="block text-[11.5px] text-purple-100/50 truncate">
                {s.up}% up now · {s.x2}% rose 100%+
              </span>
            </span>
            <span className="text-right shrink-0">
              <span className="block text-[13px] font-black text-emerald-400">{fmtPct(s.midPeak)}</span>
              <span className="block text-[10.5px] text-purple-100/45">typical high</span>
            </span>
          </button>
        ))}
      </div>
      <p className="px-4 pb-3 -mt-1 text-[10.5px] text-purple-100/40 flex items-center gap-1">
        <Flame className="w-3 h-3" /> Last 48 hours, judged an hour after each call.
      </p>
    </section>
  );
}
