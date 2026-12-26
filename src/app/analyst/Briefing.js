"use client";

// "Today's market in one minute": the AI's short briefing, written only from the market brain's board (every big
// coin's real figures and tested ranges), the market totals, the Fear & Greed index and the latest headlines.
import { useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { Panel, usd } from "../hub/ui";
import { Markdown } from "../LaunchCopilot";
import { formatUsdPrice as formatExactPrice } from "../chartHelpers";
import { about, signed } from "./common";
import { askAnalyst, splitFollow } from "./ai";
import { LangSeg, Listen } from "./ReportTools";

export function marketBrief(rows, world, mood) {
  const all = rows.filter((r) => r.o);
  const big = [...all].sort((a, b) => (b.mcap || 0) - (a.mcap || 0)).slice(0, 12);
  const n = all.length;
  const above = all.filter((r) => r.a200 != null);
  const h24 = all.map((r) => r.h24).filter((v) => v != null).sort((a, b) => a - b);
  const by = (k, dir = 1) => [...all].filter((r) => r[k] != null).sort((a, b) => (b[k] - a[k]) * dir).slice(0, 6);
  const rank = (dir) => [...all].sort((a, b) => (a.rank[30] - b.rank[30]) * dir).slice(0, 7);
  const line = (l, f) => l.map(f).join(", ");
  return [
    `THE CRYPTO MARKET on ${new Date().toUTCString().slice(0, 22)} UTC, from ${n} big coins' own daily histories.`,
    world?.mcap ? `Whole market ${usd(world.mcap)}${world.pct != null ? `, ${signed(world.pct, 2)} in 24h` : ""}${world.btc != null ? `; Bitcoin is ${world.btc.toFixed(1)}% of it` : ""}.` : "",
    mood?.now ? `Fear & Greed index ${mood.now.value} (${mood.now.label}); 30-day average ${mood.avg30?.toFixed(0)}.` : "",
    `Breadth: ${h24.filter((v) => v > 0).length} of ${h24.length} coins are up in 24h (middle coin ${signed(h24[Math.floor(h24.length / 2)], 2)}); ${above.filter((r) => r.a200 > 0).length} of ${above.length} trade above their 200-day average.`,
    "BIGGEST COINS (price; 24h; 30 days; 1 year; trend checks passed of 5; tested 8-in-10 range for the next month, middle case; strength rank for the next month, 1 = strongest):",
    ...big.map((r) => `- ${r.name} (${r.sym}): ${formatExactPrice(r.p)}; ${signed(r.h24, 2)}; ${signed(r.m30)}; ${signed(r.y1)}; ${r.tr ?? "n/a"}; ${about(r.p * (1 + r.o[1][0] / 100))} to ${about(r.p * (1 + r.o[1][2] / 100))}, middle ${signed(r.o[1][1])}; #${r.rank[30]} of ${n}`),
    `Strongest for the next month by the tested ranking: ${line(rank(1), (r) => `${r.sym} (30 days ${signed(r.m30)})`)}. Weakest: ${line(rank(-1), (r) => `${r.sym} (30 days ${signed(r.m30)})`)}. In tests the strongest fifth beat the middle coin 55-57% of the time: a small edge.`,
    `Biggest 24h risers: ${line(by("h24"), (r) => `${r.sym} ${signed(r.h24)}`)}. Biggest fallers: ${line(by("h24", -1), (r) => `${r.sym} ${signed(r.h24)}`)}.`,
    `Unusual volume (times its normal day): ${line(by("volx").filter((r) => r.volx >= 1.5), (r) => `${r.sym} ${r.volx.toFixed(1)}x`) || "none"}.`,
    `RSI 70 or more (overbought): ${line(all.filter((r) => r.rsi >= 70).slice(0, 8), (r) => r.sym) || "none"}. RSI 30 or less (oversold): ${line(all.filter((r) => r.rsi != null && r.rsi <= 30).slice(0, 8), (r) => r.sym) || "none"}.`,
  ].filter(Boolean).join("\n");
}

export default function Briefing({ rows, lang, setLang, onClose }) {
  const [say, setSay] = useState({ text: "", state: "loading" });
  const ctrl = useRef(null);
  useEffect(() => {
    const c = new AbortController();
    ctrl.current = c;
    setSay({ text: "", state: "loading" });
    (async () => {
      const get = (u) => fetch(u, { signal: AbortSignal.timeout(9000) }).then((r) => r.json()).catch(() => null);
      const [w, r] = await Promise.all([get("/api/hub-data?k=world"), get("/api/analyst-research?sym=BTC&id=bitcoin")]);
      if (c.signal.aborted) return;
      const brief = marketBrief(rows, w?.world, r?.fearGreed);
      const end = await askAnalyst({ kind: "market", coin: "Crypto market", brief, lang, text: "Give me today's crypto market briefing.", signal: c.signal }, (t) => setSay({ text: t, state: "writing" }));
      if (!end.stopped) setSay((s) => ({ text: end.off || s.text || "No answer came back. Please try again.", state: "done" }));
    })();
    return () => c.abort();
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Panel
      title="Today's market in one minute"
      note={`Written by the AI from ${rows.length} coins' real figures and the latest headlines.`}
      right={
        <>
          <LangSeg lang={lang} onChange={setLang} />
          {say.state === "done" && <Listen text={say.text} />}
          <button type="button" onClick={onClose} aria-label="Close the briefing" className="p-1 text-emerald-200/60 hover:text-white"><X className="w-4 h-4" /></button>
        </>
      }
    >
      {say.state === "loading" ? (
        <p className="flex items-center gap-2 text-[13.5px] text-emerald-200/70"><Loader2 className="w-4 h-4 animate-spin" /> Reading the market and the news…</p>
      ) : (
        <div className="text-[14px] text-emerald-50/90 leading-relaxed max-w-3xl"><Markdown text={splitFollow(say.text).body} /></div>
      )}
    </Panel>
  );
}
