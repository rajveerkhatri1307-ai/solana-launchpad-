"use client";
// Community's frame: on wide screens a side rail (the categories with how much each holds today, the best call of the day
// and the coins the most sources are calling), on phones and tablets one slim row of category chips that stays under the
// menu. Every figure is the robots' own count (api/social sums, api/world-calls sums); a category with no figure shows none.
import React from "react";
import TokenLogo from "./TokenLogo";
import { livePrice, moveText } from "./WorldFeed";
import { useLiveQuotesVersion } from "./liveQuotes";

const short = (n) => (!(n > 0) ? "" : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));
const tone = (x) => (x >= 1 ? "text-emerald-300" : "text-rose-300");

function CatIcon({ Icon, tint, big }) {
  const box = big ? "w-9 h-9 rounded-xl" : "w-7 h-7 rounded-lg";
  const ico = tint && tint !== "bare" ? (big ? "w-[18px] h-[18px]" : "w-4 h-4") : big ? "w-9 h-9" : "w-7 h-7";
  return (
    <span className={`shrink-0 grid place-items-center ${box} soc-ico ${tint ? "" : "insta-mark"}`} style={tint && tint !== "bare" ? { background: tint } : undefined}>
      <Icon className={ico} />
    </span>
  );
}

/** The slim, sticky category row for phones and tablets. */
export function CatChips({ cats, cat, onPick, onHover, counts, live }) {
  return (
    <div role="tablist" aria-label="Community categories" className="comm-tabs comm-chips xl:hidden sticky top-[56px] md:top-[68px] z-20 -mx-1 px-1 py-1.5 flex gap-1.5 overflow-x-auto no-scrollbar rounded-2xl border border-fuchsia-500/30 bg-[#07040d]">
      {cats.map(([id, label, , Icon, tint]) => {
        const on = cat === id;
        const n = counts[id];
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={on}
            onMouseEnter={() => onHover(id)}
            onTouchStart={() => onHover(id)}
            onClick={() => onPick(id)}
            className={`soc-cat shrink-0 flex items-center gap-2 rounded-xl pl-1.5 pr-3 py-1.5 ${on ? "soc-cat-on" : "hover:bg-fuchsia-500/10"}`}
          >
            <CatIcon Icon={Icon} tint={tint} />
            <span className={`font-black text-[13px] ${on ? "text-white" : "text-purple-100/75"}`}>{label}</span>
            {id === "yt" && live > 0 ? (
              <span className="rounded-md bg-red-600 px-1.5 py-px text-[9.5px] font-black text-white">LIVE</span>
            ) : (
              n > 0 && <span className="text-[10.5px] font-bold text-purple-100/45">{short(n)}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** The side rail on wide screens. */
export default function CommRail({ cats, cat, onPick, onHover, counts, live, world, onOpen }) {
  useLiveQuotesVersion();
  const best = world?.best?.day?.[0] || null;
  const bestX = best && best.p0 > 0 ? (best.pk || best.p || 0) / best.p0 : null;
  const hot = (world?.hot || []).slice(0, 5);
  const day = world?.day || null;
  return (
    <aside className="comm-rail hidden xl:flex flex-col gap-3 sticky top-[84px] max-h-[calc(100vh-96px)] overflow-y-auto no-scrollbar">
      <nav aria-label="Community categories" className="comm-tabs rounded-2xl border border-fuchsia-500/30 bg-[#07040d] p-2">
        <p className="px-2 pt-1 pb-2 flex items-center gap-2 text-[11px] font-black tracking-[0.14em] text-purple-100/50">
          <span className="relative flex w-2 h-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-fuchsia-400 opacity-60 motion-safe:animate-ping" />
            <span className="relative inline-flex w-2 h-2 rounded-full bg-fuchsia-400" />
          </span>
          COMMUNITY · LIVE
        </p>
        <div role="tablist" aria-orientation="vertical" className="flex flex-col gap-1">
          {cats.map(([id, label, about, Icon, tint]) => {
            const on = cat === id;
            const n = counts[id];
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onMouseEnter={() => onHover(id)}
                onClick={() => onPick(id)}
                className={`soc-cat relative flex items-center gap-2.5 rounded-xl px-2 py-2 text-left ${on ? "soc-cat-on" : "hover:bg-fuchsia-500/10"}`}
              >
                <CatIcon Icon={Icon} tint={tint} big />
                <span className="min-w-0 flex-1">
                  <span className={`block font-black text-[14px] leading-tight ${on ? "text-white" : "text-purple-100/80"}`}>{label}</span>
                  <span className="block text-[11px] text-purple-100/45 truncate">{about}</span>
                </span>
                {id === "yt" && live > 0 ? (
                  <span className="shrink-0 rounded-md bg-red-600 px-1.5 py-0.5 text-[9.5px] font-black text-white" title={`${live} live now`}>
                    LIVE
                  </span>
                ) : (
                  n > 0 && (
                    <span className="shrink-0 text-right leading-tight" title={`${n.toLocaleString("en-US")} in the last 24 hours`}>
                      <b className="block text-[12px] font-black text-white/85">{short(n)}</b>
                      <span className="block text-[9.5px] text-purple-100/40">today</span>
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {day && (
        <div className="comm-side rounded-2xl border border-fuchsia-500/25 bg-[#07040d] p-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-[#120a20]/70 px-2.5 py-2">
            <p className="text-[10px] font-bold text-purple-200/55">Callouts today</p>
            <p className="font-black text-white text-[17px] leading-tight">{short(day.calls) || "0"}</p>
          </div>
          <div className="rounded-xl bg-[#120a20]/70 px-2.5 py-2">
            <p className="text-[10px] font-bold text-purple-200/55">Doubled since called</p>
            <p className="font-black text-emerald-300 text-[17px] leading-tight">{short(day.x2) || "0"}</p>
          </div>
        </div>
      )}

      {best && bestX > 0 && (
        <button type="button" onClick={() => onOpen(best)} className="comm-side text-left rounded-2xl border border-fuchsia-500/25 bg-gradient-to-br from-fuchsia-600/20 via-[#07040d] to-[#07040d] p-3 hover:border-fuchsia-400/60">
          <p className="text-[10.5px] font-black tracking-[0.12em] text-amber-300/90">🏆 BEST CALL TODAY</p>
          <div className="mt-2 flex items-center gap-2.5">
            <TokenLogo src={best.i} mint={best.a} symbol={best.y} sizeClass="w-10 h-10 rounded-xl text-[10px]" />
            <span className="min-w-0 flex-1">
              <b className="block font-black text-white text-[15px] truncate">${best.y}</b>
              <span className="block text-[11px] text-purple-100/50 truncate">{best.n || "called in the last 24 h"}</span>
            </span>
          </div>
          <p className={`mt-2 font-black text-[22px] leading-none ${tone(bestX)}`}>{moveText(bestX)}</p>
          <p className="text-[10.5px] text-purple-100/45">its highest since the call (two readings in a row)</p>
        </button>
      )}

      {hot.length > 0 && (
        <div className="comm-side rounded-2xl border border-fuchsia-500/25 bg-[#07040d] p-2">
          <p className="px-1.5 pt-1 pb-1.5 text-[11px] font-black tracking-[0.12em] text-purple-100/50">🔥 MOST CALLED NOW</p>
          {hot.map((h, i) => {
            const lp = livePrice(h);
            const x = h.x * (h.p > 0 ? lp.p / h.p : 1);
            return (
              <button key={`${h.c}:${h.a}`} type="button" onClick={() => onOpen(h)} className="w-full flex items-center gap-2 rounded-xl px-1.5 py-1.5 text-left hover:bg-fuchsia-500/10">
                <span className={`w-4 text-center text-[11px] font-black ${i < 3 ? "text-amber-300" : "text-purple-100/40"}`}>{i + 1}</span>
                <TokenLogo src={h.i} mint={h.a} symbol={h.y} sizeClass="w-7 h-7 rounded-lg text-[9px]" />
                <span className="min-w-0 flex-1">
                  <b className="block text-[12.5px] font-black text-white truncate">${h.y}</b>
                  <span className="block text-[10px] text-purple-100/45">{(h.by || []).length} sources</span>
                </span>
                {Number.isFinite(x) && x > 0 && <span className={`shrink-0 text-[12px] font-black ${tone(x)}`}>{moveText(x)}</span>}
              </button>
            );
          })}
        </div>
      )}

      <p className="px-2 pb-1 text-[10.5px] leading-relaxed text-purple-100/35">
        Posts and callouts are people&apos;s own opinions, not advice. Coins are checked for scams before they are shown; memecoins can still lose all their value.
      </p>
    </aside>
  );
}
