"use client";

// "Robots & site health" on /admin: the site doctor's checks of every page and data source, every robot's
// state, what visitors' own browsers measured, and what was repaired. Read-only: status routes only.
import React from "react";

const DOT = { ok: "bg-emerald-400", working: "bg-emerald-400", slow: "bg-amber-400", checking: "bg-sky-400", down: "bg-red-500", stopped: "bg-red-500", off: "bg-white/25" };
const WORD = { ok: "Working", working: "Working", slow: "Slow", checking: "Checking", down: "Not working", stopped: "Stopped", off: "Off" };
const ago = (s) => (s == null ? "" : s < 90 ? `${s}s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`);
const sec = (ms) => (ms == null ? "–" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

function useStatus(url, every) {
  const [st, setSt] = React.useState(null);
  React.useEffect(() => {
    const load = () => document.visibilityState === "visible" && fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => d && setSt(d)).catch(() => {});
    load();
    const id = setInterval(load, every);
    return () => clearInterval(id);
  }, [url, every]);
  return st;
}

function Line({ state, name, note, right }) {
  return (
    <li className="flex items-center gap-2 py-1 border-b border-white/5 last:border-0">
      <span className={`w-2 h-2 rounded-full shrink-0 ${DOT[state] || "bg-white/25"}`} title={WORD[state] || state} />
      <span className="truncate shrink-0 max-w-[62%]">{name}</span>
      {note && <span className="truncate text-white/45 text-xs">{note}</span>}
      <span className="ml-auto text-white/50 text-xs whitespace-nowrap">{right}</span>
    </li>
  );
}

function Tile({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 min-w-0">
      <p className="text-white/50 text-[11px] truncate">{label}</p>
      <p className="font-bold text-base truncate">{value}</p>
      {sub && <p className="text-white/40 text-[11px] truncate">{sub}</p>}
    </div>
  );
}

export default function RobotsPanel() {
  const h = useStatus("/api/site-health", 15000);
  const s = useStatus("/api/speed-guard", 15000);
  const f = useStatus("/api/first-screen?status=1", 30000);
  const l = useStatus("/api/logo-bot", 30000);
  const t = useStatus("/api/trade-bot", 30000);
  const [open, setOpen] = React.useState(false);
  if (!h) return null;
  const site = h.checks.filter((c) => c.group === "site");
  const src = h.checks.filter((c) => c.group === "source");
  const pc = s?.visitors24h?.computers;
  const ph = s?.visitors24h?.phones;
  const show = (list) => (open ? list : list.filter((c) => c.state !== "ok"));
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold text-lg">🤖 Robots &amp; site health</h2>
        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${h.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"}`}>
          {h.ok ? "Everything works" : `${h.problems.length} problem${h.problems.length > 1 ? "s" : ""}: ${h.problems.slice(0, 3).join(", ")}`}
        </span>
        <button onClick={() => setOpen((v) => !v)} className="ml-auto px-2 py-1 rounded-md border border-white/15 bg-white/5 hover:bg-white/10 text-xs">
          {open ? "Show problems only" : "Show every check"}
        </button>
      </div>

      {s && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <Tile label="Table shown (computers, median)" value={sec(pc?.tableShownMs?.median)} sub={`slowest 10%: ${sec(pc?.tableShownMs?.slowest10)}`} />
          <Tile label="Table shown (phones, median)" value={sec(ph?.tableShownMs?.median)} sub={`slowest 10%: ${sec(ph?.tableShownMs?.slowest10)}`} />
          <Tile label="Tap a coin → its chart" value={sec(pc?.tapToChartMs?.median ?? ph?.tapToChartMs?.median)} sub={`${(pc?.tapToChartMs?.count || 0) + (ph?.tapToChartMs?.count || 0)} charts opened today`} />
          <Tile label="Server" value={s.ease?.level ? `Busy (level ${s.ease.level})` : "Relaxed"} sub={`${s.server?.cpuPercentOfOneCore ?? "–"}% CPU · ${s.server?.memoryMB ?? "–"} MB · worst pause ${s.server?.blockedMsWorstLastHour ?? "–"} ms`} />
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        <div>
          <h3 className="font-semibold text-white/70 mb-1">Robots</h3>
          <ul>
            {h.robots.map((r) => (
              <Line key={r.id} state={r.state} name={r.name} note={r.off} right={r.state === "off" ? "" : r.lastWorkedSecondsAgo != null ? ago(r.lastWorkedSecondsAgo) : ""} />
            ))}
          </ul>
        </div>
        <div>
          <h3 className="font-semibold text-white/70 mb-1">Pages and feeds ({site.filter((c) => c.state === "ok").length}/{site.length} fine)</h3>
          <ul>
            {show(site).map((c) => (
              <Line key={c.id} state={c.state} name={c.name} note={c.note} right={`${sec(c.ms)} · ${c.worked24h ?? "–"}%`} />
            ))}
          </ul>
        </div>
        <div>
          <h3 className="font-semibold text-white/70 mb-1">Data sources ({src.filter((c) => c.state === "ok").length}/{src.length} fine)</h3>
          <ul>
            {show(src).map((c) => (
              <Line key={c.id} state={c.state} name={c.name} note={c.note || (open ? c.neededFor : "")} right={c.state === "off" ? "" : `${sec(c.ms)} · ${c.worked24h ?? "–"}%`} />
            ))}
          </ul>
        </div>
      </div>

      {t && (
        <div>
          <h3 className="font-semibold text-white/70 mb-1">Trade robot</h3>
          <p className="text-white/50 text-xs mb-1">
            {t.stats.trades} trades followed ({t.stats.buys} buys, {t.stats.sells} sells, {t.stats.orders} limit orders), {t.stats.failed} refused by Solana, {t.stats.never} never arrived.
            {t.typicalDifference != null && ` Typical difference between the price paid and the price shown: ${t.typicalDifference}%.`}
            {t.shownPriceDifference != null && ` Shown prices against real trade prices, ${t.coinsTried} coins tried: ${t.shownPriceDifference}% apart (typical).`}
          </p>
          <ul>
            {t.paths.map((p) => (
              <Line key={p.id} state={p.ok === false ? "down" : p.ok ? "ok" : "checking"} name={p.name} note={p.err || p.say || ""} right={p.checkedSecondsAgo != null ? `${sec(p.ms)} · ${ago(p.checkedSecondsAgo)}` : ""} />
            ))}
          </ul>
          {t.notes.slice(0, open ? 10 : 2).map((n, i) => (
            <p key={i} className="text-white/50 text-xs">{new Date(n.at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {n.text}</p>
          ))}
        </div>
      )}
      {(f || l) && (
        <p className="text-white/50 text-xs">
          {f && `First screen: ${f.rows} rows, ${f.smallCharts} small charts, ${f.logos} logos ready (${f.kb?.firstVisit ?? "–"} KB, built ${ago(f.builtSecondsAgo)}). `}
          {l && `Logos ready: ${l.logosReady} (${l.readyAtOnce ?? "–"}% of those asked for were there at once).`}
        </p>
      )}
      {h.incidents.length > 0 && (
        <div className="text-xs space-y-0.5">
          <h3 className="font-semibold text-white/70">Latest problems</h3>
          {h.incidents.slice(0, open ? 25 : 5).map((x, i) => (
            <p key={i} className={x.over ? "text-white/50" : "text-amber-300"}>
              {new Date(x.from).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {x.name}: {x.err} · {x.over ? `lasted ${x.minutes} min` : `for ${x.minutes} min now`}
            </p>
          ))}
        </div>
      )}
      {h.repairs.length > 0 && <p className="text-xs text-emerald-300/80">Last repair: {h.repairs[0].text} ({new Date(h.repairs[0].at).toLocaleString()})</p>}
      <p className="text-white/40 text-[11px]">
        The percentage is how often each check worked in the last 24 hours. To get a private Telegram message when something stays broken for 15 minutes, set TELEGRAM_ADMIN_CHAT (your chat id) next to TELEGRAM_BOT_TOKEN on Hostinger.
      </p>
    </section>
  );
}
