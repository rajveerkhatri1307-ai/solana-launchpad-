"use client";

// Community → the boards built from the world callout robot's summary (/api/world-calls?sums=1, useWorldSums):
//   Radar: every call of the last hour as a dot (the closer to the middle, the newer; one sector per source)
//   WinnersClub: coins up 500% or more since their launch (or in 24 hours), ranked by %, in steps (never written as "10x")
//   MostCalled: coins the most different sources called in 24 hours, with who called when and the move since the first
//   SourceBoard: each source's real track record (a coin that died or failed the scam check counts as a total loss)
//   WorldTicker / WorldSide: the best real results and the themes money is moving into
import { useEffect, useMemo, useState } from "react";
import { Rocket, Crown, Trophy, Layers, Waves } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { fmtPct } from "./pctFormat";
import { SOURCES, why, times, ageText, PEOPLE, caller } from "./worldSources";
import { SrcIcon, usd, ago, moveText, moveTone, chainText, livePrice, CallLine } from "./WorldFeed";
import { useLiveQuotesVersion } from "./liveQuotes";

// one poll for every part of the page that shows these figures (the callouts, Community's side rail…)
const W = { sums: null, subs: new Set(), timer: null, busy: false };
function pullSums() {
  if (W.busy) return;
  W.busy = true;
  fetch("/api/world-calls?sums=1", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      if (!j?.day) return;
      W.sums = j;
      W.subs.forEach((f) => f(j));
    })
    .catch(() => {})
    .finally(() => (W.busy = false));
}
export function useWorldSums(on = true) {
  const [sums, setSums] = useState(W.sums);
  useEffect(() => {
    if (!on) return undefined;
    W.subs.add(setSums);
    if (W.sums) setSums(W.sums);
    if (!W.timer) {
      pullSums();
      W.timer = setInterval(() => document.visibilityState === "visible" && pullSums(), 20000);
    }
    return () => {
      W.subs.delete(setSums);
      if (!W.subs.size && W.timer) {
        clearInterval(W.timer);
        W.timer = null;
      }
    };
  }, [on]);
  return sums;
}

/* ---------- radar ---------- */
const DOT = {
  run: "bg-amber-400", surge: "bg-yellow-400", list: "bg-sky-400", ex: "bg-emerald-400", ath: "bg-orange-400", cg: "bg-lime-400", gt: "bg-cyan-400", jup: "bg-teal-400",
  live: "bg-rose-400", cto: "bg-violet-400", boost: "bg-slate-400", sig: "bg-fuchsia-400", wallet: "bg-pink-400",
};
const hash = (s) => [...String(s)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
export function Radar({ sums, onOpen }) {
  const [hover, setHover] = useState(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && tick((n) => n + 1), 15000);
    return () => clearInterval(id);
  }, []);
  const dots = sums?.recent || [];
  const srcs = [...new Set(dots.map((d) => d.s))].sort();
  const now = Date.now();
  return (
    <div className="relative w-[212px] shrink-0 select-none" aria-hidden={dots.length ? undefined : "true"}>
      <div className="relative w-[212px] h-[212px] rounded-full border border-fuchsia-500/40 bg-[#0a0514] overflow-hidden world-radar">
        <span className="absolute inset-[16.6%] rounded-full border border-fuchsia-500/20" />
        <span className="absolute inset-[33.3%] rounded-full border border-fuchsia-500/20" />
        <span className="absolute left-1/2 top-0 bottom-0 w-px bg-fuchsia-500/15" />
        <span className="absolute top-1/2 left-0 right-0 h-px bg-fuchsia-500/15" />
        <span className="world-sweep" />
        {dots.map((d) => {
          const age = Math.min(1, Math.max(0.02, (now - d.t) / 3600000));
          const sector = 360 / Math.max(1, srcs.length);
          const deg = srcs.indexOf(d.s) * sector + ((hash(d.id) % 1000) / 1000) * sector;
          const r = 8 + age * 40; // % of the circle: the middle is now, the rim an hour ago
          const x = d.p / d.p0;
          const size = x >= 1.5 ? 11 : x >= 1.1 ? 9 : 7;
          return (
            <button
              key={d.id}
              type="button"
              onMouseEnter={() => setHover(d)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(d)}
              onBlur={() => setHover(null)}
              onClick={() => onOpen(d)}
              aria-label={`${d.y}: ${why(d)}`}
              className={`absolute rounded-full ${DOT[d.s] || DOT.sig} ring-1 ring-black/40 hover:scale-150 transition-transform`}
              style={{ width: size, height: size, left: `calc(${50 + r * Math.cos((deg * Math.PI) / 180)}% - ${size / 2}px)`, top: `calc(${50 + r * Math.sin((deg * Math.PI) / 180)}% - ${size / 2}px)`, opacity: 1 - age * 0.55 }}
            />
          );
        })}
        <span className="absolute left-1/2 top-1/2 w-2 h-2 -ml-1 -mt-1 rounded-full bg-white" />
      </div>
      <p className="mt-1.5 h-8 text-center text-[10.5px] leading-tight text-purple-100/65 overflow-hidden">
        {hover ? (
          <>
            <b className="text-white">${hover.y}</b> {why(hover)} · {ago(hover.t)} ago
          </>
        ) : dots.length ? (
          "Every call of the last hour. Middle = now."
        ) : (
          "Listening for calls…"
        )}
      </p>
    </div>
  );
}

/* ---------- the 500%+ club ---------- */
// steps by price ratio: 1,001 = +100,000%
const STEPS = [
  [1001, "Up 100,000% or more", "from-fuchsia-500 via-pink-400 to-amber-300"],
  [101, "Up 10,000% or more", "from-violet-400 via-fuchsia-400 to-pink-300"],
  [51, "Up 5,000% or more", "from-indigo-400 to-fuchsia-400"],
  [11, "Up 1,000% or more", "from-sky-400 to-violet-400"],
  [6, "Up 500% or more", "from-emerald-400 to-cyan-400"],
];
export function WinnersClub({ sums, onOpen }) {
  const [chain, setChain] = useState("");
  const list = useMemo(() => (sums?.club || []).filter((c) => c.x >= 6 && (!chain || (c.c || "exchanges") === chain)).sort((a, b) => b.x - a.x), [sums, chain]);
  const chains = useMemo(() => [...new Set((sums?.club || []).map((c) => c.c || "exchanges"))], [sums]);
  const groups = STEPS.map(([v, name, grad], i) => ({ v, name, grad, rows: list.filter((c) => c.x >= v && (i === 0 || c.x < STEPS[i - 1][0])) })).filter((g) => g.rows.length);
  if (!sums) return <Empty>Loading the winners…</Empty>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[12px] text-purple-100/65 max-w-2xl">
          Every coin up 500% or more since it launched (coins under a day old) or in the last 24 hours, biggest rise first. Only checked figures of coins that passed the scam check.
        </p>
        <select value={chain} onChange={(e) => setChain(e.target.value)} aria-label="Chain" className="ml-auto bg-[#120a20] border border-purple-900/60 rounded-lg px-2 py-1.5 text-[11.5px] font-black text-purple-100/90 outline-none focus:border-fuchsia-400">
          <option value="">Every chain</option>
          {chains.map((c) => (
            <option key={c} value={c}>
              {c === "exchanges" ? "Exchange coins" : chainText(c)}
            </option>
          ))}
        </select>
      </div>
      {!groups.length && <Empty>No coin is up 500% or more right now.</Empty>}
      {groups.map((g) => (
        <section key={g.v}>
          <h3 className="flex items-center gap-2 mb-2">
            <Rocket className="w-4 h-4 text-fuchsia-300" />
            <span className={`text-lg font-black bg-gradient-to-r ${g.grad} bg-clip-text text-transparent`}>{g.name}</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2.5">
            {g.rows.slice(0, 60).map((c) => (
              <div
                key={`${c.c}:${c.a}`}
                role="button"
                tabIndex={0}
                onClick={() => onOpen(c)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(c))}
                className="relative overflow-hidden text-left rounded-2xl border border-fuchsia-500/25 bg-[#0c0716] p-3 hover:border-fuchsia-400/60 cursor-pointer"
              >
                <span aria-hidden="true" className={`absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b ${g.grad}`} />
                <div className="flex items-center gap-2.5">
                  <TokenLogo src={c.i} mint={c.a} symbol={c.y} sizeClass="w-11 h-11 rounded-xl text-[11px]" />
                  <div className="min-w-0 flex-1">
                    <p className="font-black text-white text-[14px] truncate">{c.y}</p>
                    <p className="text-[11px] text-purple-100/50 truncate">
                      {c.n} · {chainText(c.c)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`text-xl font-black leading-none bg-gradient-to-r ${g.grad} bg-clip-text text-transparent`}>{times(c.x)}</p>
                    <p className="text-[10.5px] text-purple-100/50 mt-0.5">{c.age ? `in ${ageText(c.age)}` : "in 24 h"}</p>
                  </div>
                </div>
                <CallLine coin={c} t={0} price={c.p} h={34} whole className="w-full mt-2" />
                <div className="mt-2 flex items-center gap-3 text-[11px] text-purple-100/55">
                  {c.m > 0 && (
                    <span>
                      MC <b className="text-white/85">{usd(c.m)}</b>
                    </span>
                  )}
                  {c.v > 0 && <span>Vol {usd(c.v)}</span>}
                  {c.l > 0 && <span>Liq {usd(c.l)}</span>}
                  <span className="ml-auto flex gap-1">
                    {(c.s || []).filter((s) => s !== "run").slice(0, 4).map((s) => (
                      <SrcIcon key={s} s={s} size="w-5 h-5" icon="w-3 h-3" title={`Called by ${SOURCES[s]?.name}`} />
                    ))}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(c, "buy");
                    }}
                    className="px-4 py-1.5 rounded-xl text-[17px] font-black text-white"
                    style={{ background: "#16c784" }}
                  >
                    Buy
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/* ---------- most called ---------- */
export function MostCalled({ sums, onOpen }) {
  useLiveQuotesVersion();
  const list = sums?.hot || [];
  if (!sums) return <Empty>Loading…</Empty>;
  if (!list.length) return <Empty>No coin has been called by two different sources in the last 24 hours yet.</Empty>;
  return (
    <div className="space-y-2.5">
      <p className="text-[12px] text-purple-100/65">Coins that the most different sources called in the last 24 hours, with who called first.</p>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
        {list.map((h, i) => {
          const live = livePrice(h);
          const x = h.x * (h.p > 0 ? live.p / h.p : 1);
          return (
            <div key={`${h.c}:${h.a}`} className="rounded-2xl border border-fuchsia-500/25 bg-[#0c0716] p-3">
              <div className="flex items-center gap-3">
                <span className={`w-6 text-center font-black text-sm ${i < 3 ? "text-amber-300" : "text-purple-100/45"}`}>{i + 1}</span>
                <button type="button" onClick={() => onOpen(h)} className="shrink-0" aria-label={`Open ${h.y}`}>
                  <TokenLogo src={h.i} mint={h.a} symbol={h.y} sizeClass="w-11 h-11 rounded-xl text-[11px]" />
                </button>
                <button type="button" onClick={() => onOpen(h)} className="min-w-0 flex-1 text-left">
                  <p className="font-black text-white text-[14px] truncate">{h.n || h.y}</p>
                  <p className="text-[11px] text-purple-100/50 truncate">
                    ${h.y} · {chainText(h.c)}
                    {live.m ? ` · ${usd(live.m)}` : ""}
                  </p>
                </button>
                <span className="hidden sm:block w-28 shrink-0">
                  <CallLine coin={h} t={h.first} p0={h.by[0]?.p0} price={live.p} h={38} />
                </span>
                <div className="text-right">
                  <p className={`font-black text-[16px] leading-tight ${moveTone(x)}`}>{moveText(x)}</p>
                  <p className="text-[10.5px] text-purple-100/45">since first call</p>
                </div>
                <button type="button" onClick={() => onOpen(h, "buy")} className="shrink-0 px-5 py-2 rounded-xl text-[17px] font-black text-white" style={{ background: "#16c784" }}>
                  Buy
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {h.by.map((b) => (
                  <span key={b.s} className="inline-flex items-center gap-1.5 rounded-full border border-purple-900/55 bg-purple-500/[0.08] pl-1 pr-2.5 py-1 text-[11px] font-bold text-white/85" title={why(b)}>
                    <SrcIcon s={b.s} size="w-5 h-5" icon="w-3 h-3" title={why(b)} />
                    {SOURCES[b.s]?.name} <span className="font-normal text-purple-100/45">{ago(b.t)} ago</span>
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- who calls best ---------- */
export function SourceBoard({ sums, onPick }) {
  const list = useMemo(() => [...(sums?.sources || [])].sort((a, b) => (b.judged >= 10) - (a.judged >= 10) || (b.midPeak ?? -1e9) - (a.midPeak ?? -1e9)), [sums]);
  if (!sums) return <Empty>Loading…</Empty>;
  if (!list.length) return <Empty>No callouts yet.</Empty>;
  const cell = "py-2.5 px-2 text-right whitespace-nowrap";
  return (
    <section className="comm-side rounded-2xl border border-fuchsia-500/25 bg-[#0c0716] p-3 sm:p-4">
      <h3 className="flex items-center gap-2 font-black text-white text-[15px]">
        <Trophy className="w-4 h-4 text-amber-300" /> Whose calls really worked
      </h3>
      <p className="mt-0.5 mb-2 text-[11.5px] text-purple-100/55">
        The last 48 hours, on real prices. A call goes on the record one hour after it was made; a coin that died or failed the scam check later counts as a total loss.
      </p>
      <div className="overflow-x-auto no-scrollbar">
        <table className="w-full text-[12.5px] min-w-[720px]">
          <thead>
            <tr className="text-[11px] text-purple-100/50">
              <th className="text-left font-bold py-1.5 px-2">Source</th>
              <th className={cell} title="Callouts in 48 hours (24 hours)">Calls</th>
              <th className={cell} title="Share of its judged calls that are above the price they were called at">Up now</th>
              <th className={cell} title="Share of its judged calls that rose 100% or more at some point after the call">Rose 100%+</th>
              <th className={cell} title="The middle one of all its calls: move since the call">Typical now</th>
              <th className={cell} title="The middle one of all its calls: highest price reached after the call">Typical high</th>
              <th className={cell} title="Coins that died or failed the scam check after the call">Lost</th>
              <th className={cell}>Best call</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s, i) => (
              <tr key={s.s} className="border-t border-purple-900/45 hover:bg-white/[0.02]">
                <td className="py-2 px-2">
                  <span className="flex items-center gap-2.5">
                    <SrcIcon s={s.s} size="w-8 h-8" icon="w-4 h-4" />
                    <span className="min-w-0">
                      <span className="block font-black text-white">
                        {SOURCES[s.s]?.name} {i === 0 && s.judged >= 10 && <Crown className="inline w-3.5 h-3.5 text-amber-300 -mt-0.5" />}
                        {SOURCES[s.s]?.paid && <span className="ml-1 text-[9.5px] font-black px-1 rounded bg-slate-500/20 text-slate-300">paid</span>}
                      </span>
                      <span className="block text-[10.5px] text-purple-100/45">{SOURCES[s.s]?.about}</span>
                    </span>
                  </span>
                </td>
                <td className={`${cell} text-white/85`}>
                  {s.week.toLocaleString("en-US")} <span className="text-purple-100/40">({s.day})</span>
                </td>
                {s.judged ? (
                  <>
                    <td className={`${cell} font-black ${s.up >= 50 ? "text-emerald-400" : "text-white/80"}`}>{s.up}%</td>
                    <td className={`${cell} text-amber-300 font-black`}>{s.x2}%</td>
                    <td className={`${cell} font-black ${moveTone(1 + s.mid / 100)}`}>{fmtPct(s.mid)}</td>
                    <td className={`${cell} font-black text-emerald-400`}>{fmtPct(s.midPeak)}</td>
                    <td className={`${cell} ${s.lost > 0 ? "text-red-400" : "text-white/60"}`}>{s.lost}%</td>
                    <td className={cell}>
                      {s.best && s.best.x > 1.01 ? (
                        <button type="button" onClick={() => onPick({ c: s.best.c, a: s.best.a, y: s.best.y, i: s.best.i })} className="inline-flex items-center gap-1.5 font-black text-white hover:underline">
                          <TokenLogo src={s.best.i} mint={s.best.a} symbol={s.best.y} sizeClass="w-5 h-5 rounded-full text-[7px]" />${s.best.y} <span className="text-amber-300">{moveText(s.best.x)}</span>
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </>
                ) : (
                  <td colSpan={6} className={`${cell} text-purple-100/45`}>its first calls are judged an hour after they were made</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ---------- ticker and side column ---------- */
export function WorldTicker({ sums, onOpen }) {
  const items = useMemo(() => {
    const out = [];
    for (const c of (sums?.club || []).slice(0, 14)) out.push({ k: `w${c.c}${c.a}`, c, value: times(c.x), up: true, sub: c.age ? `since launch ${ageText(c.age)} ago` : "in 24 h" });
    for (const c of (sums?.best?.day || []).slice(0, 14)) {
      const x = c.pk / c.p0;
      if (x >= 1.3) out.push({ k: `b${c.id}`, c, value: moveText(x), up: true, sub: PEOPLE.has(c.s) ? `after ${caller(c).name} called it` : "since it was called" });
    }
    // winners and calls in turn
    const half = Math.ceil(out.length / 2);
    return out.slice(0, half).flatMap((x, i) => [x, out[half + i]].filter(Boolean));
  }, [sums]);
  if (items.length < 4) return null;
  const row = (dup) =>
    items.map((it) => (
      <button key={`${dup}${it.k}`} type="button" onClick={() => onOpen(it.c)} tabIndex={dup === "b" ? -1 : 0} className="shrink-0 inline-flex items-center gap-1.5 px-3 text-[12.5px] hover:opacity-80">
        <TokenLogo src={it.c.i} mint={it.c.a} symbol={it.c.y} sizeClass="w-5 h-5 rounded-full text-[7px]" />
        <span className="font-bold text-white/90">${it.c.y}</span>
        <span className="font-black text-emerald-400">{it.value}</span>
        <span className="text-[10.5px] text-purple-100/40">{it.sub}</span>
      </button>
    ));
  return (
    <div className="comm-tick relative overflow-hidden rounded-xl border border-fuchsia-500/25 bg-[#0c0716] py-2" title="Real results: the biggest winners now, and the best calls of the last 24 hours">
      <div className="comm-ticker flex w-max">
        {row("a")}
        {row("b")}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#0c0716] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#0c0716] to-transparent" />
    </div>
  );
}

export function WorldSide({ sums, onOpen }) {
  const best = (sums?.best?.day || []).filter((c) => c.pk / c.p0 >= 1.2).slice(0, 7);
  const themes = (sums?.themes || []).filter((t) => t.h24 != null).slice(0, 8);
  const hours = sums?.hours || [];
  const top = Math.max(1, ...hours);
  return (
    <aside className="space-y-3">
      {best.length > 0 && (
        <section className="comm-side rounded-2xl border border-fuchsia-500/25 bg-[#0c0716] p-3">
          <h3 className="flex items-center gap-1.5 font-black text-white text-[15px] mb-1">
            <Trophy className="w-4 h-4 text-amber-300" /> Best calls today
          </h3>
          <p className="text-[11px] text-purple-100/45 mb-1.5">Highest price reached after the call</p>
          {best.map((c) => (
            <div key={c.id} className="flex items-center gap-1.5 hover:bg-white/[0.03] rounded-lg">
              <button type="button" onClick={() => onOpen(c)} title={why(c)} className="min-w-0 flex-1 flex items-center gap-2.5 py-2 text-left">
                <TokenLogo src={c.i} mint={c.a} symbol={c.y} sizeClass="w-9 h-9 rounded-xl text-[9px]" />
                <span className="min-w-0 flex-1">
                  <span className="block font-black text-white text-[13px] truncate">{c.y}</span>
                  <span className="block text-[11px] text-purple-100/45 truncate">
                    {SOURCES[c.s]?.name}, {ago(c.t)} ago
                  </span>
                </span>
                <span className="font-black text-emerald-400 text-[14px]">{moveText(c.pk / c.p0)}</span>
              </button>
              <button type="button" onClick={() => onOpen(c, "buy")} className="shrink-0 px-3.5 py-1.5 rounded-lg text-[16px] font-black text-white" style={{ background: "#16c784" }}>
                Buy
              </button>
            </div>
          ))}
        </section>
      )}
      {themes.length > 0 && (
        <section className="comm-side rounded-2xl border border-fuchsia-500/25 bg-[#0c0716] p-3">
          <h3 className="flex items-center gap-1.5 font-black text-white text-[15px] mb-1">
            <Layers className="w-4 h-4 text-fuchsia-300" /> Themes moving now
          </h3>
          <p className="text-[11px] text-purple-100/45 mb-1.5">Change in the theme&apos;s total market cap, 24 h</p>
          {themes.map((t) => (
            <div key={t.n} className="flex items-center gap-2 py-1.5 text-[12.5px]">
              <span className="w-6 text-center text-base leading-none">{t.e}</span>
              <span className="min-w-0 flex-1 font-bold text-white/90 truncate">{t.n}</span>
              <span className="text-[11px] text-purple-100/45">{usd(t.v)} traded</span>
              <span className={`w-16 text-right font-black ${t.h24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{fmtPct(t.h24)}</span>
            </div>
          ))}
        </section>
      )}
      {hours.some((n) => n > 0) && (
        <section className="comm-side rounded-2xl border border-fuchsia-500/25 bg-[#0c0716] p-3">
          <h3 className="flex items-center gap-1.5 font-black text-white text-[15px]">
            <Waves className="w-4 h-4 text-cyan-300" /> When the world calls
          </h3>
          <p className="text-[11px] text-purple-100/45 mb-2">Callouts in each of the last 24 hours</p>
          <div className="flex items-end gap-[3px] h-16">
            {hours.map((n, i) => (
              <span key={i} className="flex-1 rounded-t bg-gradient-to-t from-fuchsia-700 to-fuchsia-400" style={{ height: `${Math.max(n ? 6 : 2, (n / top) * 100)}%`, opacity: n ? 1 : 0.25 }} title={`${n} callouts, ${23 - i} to ${24 - i} hours ago`} />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-purple-100/40">
            <span>24 h ago</span>
            <span>now</span>
          </div>
        </section>
      )}
    </aside>
  );
}

const Empty = ({ children }) => <div className="text-xs text-purple-100/50 text-center py-12 bg-[#0c0716] border border-fuchsia-500/20 rounded-2xl">{children}</div>;
