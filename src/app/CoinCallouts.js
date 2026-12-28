"use client";

// Callouts of one coin, on its page (pump.fun shows them under the chart): every time CreateCrypto's callout robot heard
// the coin called somewhere (worldCalls.js: big runs, exchange listings, Jupiter and GeckoTerminal trending, takeovers,
// livestreams…) and every person who called it from their own wallet (callsStore.js), newest first, each with its real
// move since the call at the price shown on this page. Nothing is written for a coin nobody called: it says so and
// offers to call it.
import { useEffect, useMemo, useState } from "react";
import { Megaphone } from "lucide-react";
import { SOURCES, why } from "./worldSources";
import { SrcIcon, ago } from "./WorldFeed";
import { CallGain } from "./callLive";
import { openFlex, flexLink } from "./flexCard";

const short = (a) => `${String(a).slice(0, 4)}…${String(a).slice(-4)}`;
const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const get = (u) => fetch(u, { cache: "no-store", signal: AbortSignal.timeout(12000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

export default function CoinCallouts({ addr, chain = "solana", sym = "", price = 0, isSolana = true, me = "" }) {
  const [world, setWorld] = useState(null);
  const [people, setPeople] = useState([]);
  useEffect(() => {
    if (!addr) return undefined;
    let off = false;
    const load = async () => {
      const [w, p] = await Promise.all([get(`/api/world-calls?coin=${encodeURIComponent(isSolana ? addr : addr.toLowerCase())}&sort=new&n=30`), isSolana ? get("/api/calls") : null]);
      if (off) return;
      setWorld(Array.isArray(w?.calls) ? w.calls : Array.isArray(w?.items) ? w.items : Array.isArray(w) ? w : []);
      if (p?.calls) setPeople(p.calls.filter((c) => c.mint === addr));
    };
    load();
    const id = setInterval(load, 20000);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [addr, isSolana]);

  // one list, newest first: the robot's callouts and people's calls
  const rows = useMemo(() => {
    const out = [];
    for (const x of world || []) out.push({ kind: "w", at: x.t, x });
    for (const c of people) out.push({ kind: "p", at: c.at, x: c });
    return out.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 40);
  }, [world, people]);

  const callIt = () => {
    try {
      window.history.pushState(null, "", `/?community=1&call=${encodeURIComponent(addr)}`);
    } catch {}
    window.dispatchEvent(new CustomEvent("pr:goto", { detail: "community" }));
  };

  return (
    <section className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 sm:p-4" aria-label="Callouts">
      <div className="flex items-center gap-2 mb-2">
        <Megaphone className="w-4 h-4 text-purple-300" />
        <h3 className="text-[13px] font-black uppercase tracking-wide text-white flex-1">
          Callouts {rows.length > 0 && <span className="text-purple-200/60">({rows.length})</span>}
        </h3>
        {isSolana && (
          <button type="button" onClick={callIt} className="px-3 py-1.5 rounded-lg text-[12px] font-black text-white bg-purple-600 hover:bg-purple-500">
            Call ${sym || "it"}
          </button>
        )}
      </div>
      {world === null ? (
        <p className="text-[12px] text-emerald-200/50 py-3">Reading the callouts…</p>
      ) : !rows.length ? (
        <p className="text-[12.5px] text-emerald-200/60 py-3">
          Nobody has called ${sym || "this coin"} in the last 48 hours: not CreateCrypto&apos;s callout robot, not anyone with a wallet.{isSolana ? " Be the first: your call is a free signature from your wallet." : ""}
        </p>
      ) : (
        <ul className="max-h-[620px] overflow-y-auto pr-1 divide-y divide-white/5">
          {rows.map(({ kind, x }) => {
            if (kind === "w") {
              const src = SOURCES[x.s] || {};
              const ratio = price > 0 && x.p0 > 0 ? price / x.p0 : null;
              return (
                <li key={`w${x.id || x.t}`} className="flex gap-3 py-3">
                  <SrcIcon s={x.s} size="w-9 h-9" icon="w-4 h-4" title={src.about} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-tight">
                      <b className="text-white">{src.name || "Callout"}</b>
                      {src.paid && <span className="ml-1 text-[10px] font-black px-1 rounded border border-slate-400/40 text-slate-300">paid</span>}
                      <span className="text-white/40"> · {ago(x.t)}</span>
                    </p>
                    <p className="mt-0.5 text-[13px] text-white/85 break-words">{why(x)}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <CallGain ratio={ratio} p0={x.p0} now={price} dead={Boolean(x.d)} />
                      {ratio >= 1.05 && !x.d && (
                        <button
                          type="button"
                          onClick={() => openFlex({ kind: "call", symbol: sym || x.y, name: x.n, mint: addr, logo: x.i, pct: (ratio - 1) * 100, fromUsd: x.p0, toUsd: price, fromLabel: "Called at", toLabel: "Now", label: `Called on CreateCrypto · ${src.name || "Callouts"}`, link: flexLink(addr, chain, me), ref: Boolean(me), at: Date.now() })}
                          className="px-2 py-1 rounded-lg text-[12px] font-black text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/10"
                        >
                          Flex
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            }
            const ratio = price > 0 && x.priceAt > 0 ? price / x.priceAt : null;
            return (
              <li key={`p${x.sig || x.key || x.at}`} className="flex gap-3 py-3">
                <span className="w-9 h-9 rounded-full shrink-0" style={{ background: `linear-gradient(135deg, hsl(${hue(x.wallet)} 75% 58%), hsl(${(hue(x.wallet) + 60) % 360} 70% 42%))` }} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] leading-tight">
                    <b className="text-white font-mono">{x.wallet === me ? "You" : short(x.wallet)}</b>
                    <span className="text-white/40"> · {ago(x.at)}</span>
                  </p>
                  <p className="mt-0.5 text-[13px] text-white/85 break-words">{x.note || `Called $${sym || "this coin"}`}</p>
                  {x.priceAt > 0 && (
                    <div className="mt-1.5">
                      <CallGain ratio={ratio} p0={x.priceAt} now={price} />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
