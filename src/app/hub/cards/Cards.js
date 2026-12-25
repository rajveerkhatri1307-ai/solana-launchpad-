"use client";

// A page of cards. Every feature is one card (catalog.js): it is drawn and asks for its figures only when it comes
// near the screen, one that fails never takes the page with it, it can be pinned to "My desk" and has its own link
// (?desk=cycle&f=halving).
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Pin, Share2, Check, ChevronUp, ChevronDown } from "lucide-react";
import { Panel, Wait } from "../ui";
import { readSaved, save } from "../useHub";
import { CARDS, cardOf } from "./catalog";

/* ---------- pins, kept in this browser ---------- */
const KEY = "pr_hub_pins_v1";
let pins = null;
const subs = new Set();
const readPins = () => (pins ||= (readSaved(KEY, []) || []).filter((id) => cardOf(id)));
const NONE = [];
const setPins = (l) => {
  pins = l;
  save(KEY, l);
  subs.forEach((f) => f());
};
export function usePins() {
  const list = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), readPins, () => NONE);
  return {
    list,
    toggle: (id) => setPins(list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-30)),
    move: (id, by) => {
      const l = [...list];
      const i = l.indexOf(id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= l.length) return;
      [l[i], l[j]] = [l[j], l[i]];
      setPins(l);
    },
  };
}

class Safe extends React.Component {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  render() {
    return this.state.bad ? (
      <p className="py-8 text-center text-[12.5px] text-emerald-200/60">
        This one didn&apos;t open.{" "}
        <button type="button" className="underline font-bold text-emerald-200" onClick={() => this.setState({ bad: false })}>
          Try again
        </button>
      </p>
    ) : (
      this.props.children
    );
  }
}

/** Drawn when it comes near the screen, then kept. */
function Near({ h = 260, now, children }) {
  const ref = useRef(null);
  const [on, setOn] = useState(!!now);
  useEffect(() => {
    if (on || !ref.current) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setOn(true), { rootMargin: "700px 0px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [on]);
  return on ? children : <div ref={ref} style={{ minHeight: h }} />;
}

const Icon = ({ title, on, onClick, children }) => (
  <button type="button" title={title} aria-label={title} aria-pressed={on} onClick={onClick} className={`w-7 h-7 inline-flex items-center justify-center rounded-lg transition-colors ${on ? "bg-emerald-500 text-black" : "text-emerald-200/45 hover:text-white hover:bg-emerald-500/10"}`}>
    {children}
  </button>
);
export function CardFrame({ id, C, ctx, now, order }) {
  const card = cardOf(id);
  const { list, toggle, move } = usePins();
  const [sent, setSent] = useState(false);
  const pinned = list.includes(id);
  const share = async () => {
    const url = card.page === "radar" ? `${window.location.origin}/?hub=radar&f=${id}` : `${window.location.origin}/?hub=market&desk=${card.page}&f=${id}`;
    try {
      if (navigator.share && window.innerWidth < 768) await navigator.share({ title: `${card.name} · CreateCrypto`, url });
      else {
        await navigator.clipboard.writeText(url);
        setSent(true);
        setTimeout(() => setSent(false), 1800);
      }
    } catch {}
  };
  return (
    <div id={`f-${id}`} className="scroll-mt-32 lg:scroll-mt-24 min-w-0">
      <Panel
        title={card.name}
        note={card.note}
        right={
          <span className="flex items-center">
            {order && (
              <>
                <Icon title="Move up" onClick={() => move(id, -1)}>
                  <ChevronUp className="w-4 h-4" />
                </Icon>
                <Icon title="Move down" onClick={() => move(id, 1)}>
                  <ChevronDown className="w-4 h-4" />
                </Icon>
              </>
            )}
            <Icon title={sent ? "Link copied" : "Share this card"} onClick={share}>
              {sent ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Share2 className="w-3.5 h-3.5" />}
            </Icon>
            <Icon title={pinned ? "Take off My desk" : "Pin to My desk"} on={pinned} onClick={() => toggle(id)}>
              <Pin className="w-3.5 h-3.5" />
            </Icon>
          </span>
        }
      >
        <Safe>
          <Near now={now} h={card.h}>
            {C ? <C {...ctx} /> : <Wait h={card.h || 260} />}
          </Near>
        </Safe>
      </Panel>
    </div>
  );
}

function useTwo() {
  const [two, set] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1100px)");
    const f = () => set(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return two;
}
/** Cards in one column, or two on a wide screen (a wide card takes the whole width), without holes between them. */
export function Flow({ ids, of, ctx, first = null, order = false }) {
  const two = useTwo();
  const parts = useMemo(() => {
    const out = [];
    for (const id of ids) {
      const wide = cardOf(id)?.wide;
      if (!two || wide || !out.length || out.at(-1).wide) out.push({ wide, ids: [id] });
      else out.at(-1).ids.push(id);
    }
    return out;
  }, [ids, two]);
  const draw = (id) => <CardFrame key={id} id={id} C={of(id)} ctx={ctx} now={id === first} order={order} />;
  return (
    <div className="space-y-3">
      {parts.map((p) =>
        two && !p.wide && p.ids.length > 1 ? (
          <div key={p.ids[0]} className="grid grid-cols-2 gap-3 items-start">
            {[0, 1].map((k) => (
              <div key={k} className="space-y-3 min-w-0">
                {p.ids.filter((_, i) => i % 2 === k).map(draw)}
              </div>
            ))}
          </div>
        ) : (
          p.ids.map(draw)
        )
      )}
    </div>
  );
}

/** All cards of one page; `set` holds their components by id. */
export function CardPage({ page, set, title, note, ...ctx }) {
  const ids = useMemo(() => CARDS.filter((c) => c.page === page && set[c.id]).map((c) => c.id), [page, set]);
  const [first] = useState(() => {
    try {
      const f = new URLSearchParams(window.location.search).get("f") || window.__prHubCard;
      return ids.includes(f) ? f : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    const go = (f, smooth) => document.getElementById(`f-${f}`)?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "instant" });
    // cards above it grow while they load: it is brought back into place twice
    const t = first ? [80, 700, 1800].map((ms) => setTimeout(() => go(first), ms)) : [];
    if (first) window.__prHubCard = null;
    const on = (e) => ids.includes(e.detail) && (go(e.detail), setTimeout(() => go(e.detail), 700));
    window.addEventListener("pr:hubcard", on);
    return () => (t.forEach(clearTimeout), window.removeEventListener("pr:hubcard", on));
  }, [first, ids]);
  return (
    <div className="space-y-3">
      {title && (
        <div className="pt-1">
          <h2 className="text-[18px] font-black text-white leading-tight">{title}</h2>
          {note && <p className="text-[13px] text-emerald-200/65 mt-1 max-w-3xl leading-snug">{note}</p>}
        </div>
      )}
      <Flow ids={ids} of={(id) => set[id]} ctx={ctx} first={first} />
    </div>
  );
}
