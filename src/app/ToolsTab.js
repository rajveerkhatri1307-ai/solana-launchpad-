"use client";

// The Tools page. The list: one bar that finds a tool by words, or takes any address, transaction or coin name and
// offers the tools that fit; what the tools robot found in its last tries; tiles by category. Tapping a tile opens
// ONE tool with its own link (?tool=<number>). Tools are drawn by the files in tools/ (their numbers: catalog.js).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ArrowLeft, Bot, Check, ChevronRight, FlaskConical, Link2, Loader2, Search, Sparkles, Star, Wallet, Wrench, X } from "lucide-react";
import { lazyPart } from "./lazyPart";
import { usePass, PassCard, PassChip } from "./ToolsGate";
import { CATS, TOOLS, TOOL, NEW_FROM, STARTERS, findTools } from "./tools/catalog";
import { ICONS } from "./tools/icons";
import { TOOL_COUNT } from "./tools/toolCount";
import { ToolFilter, useCoinHits, capText, short, ago, Logo } from "./tools/ui";
import { coinInfo } from "./tools/solanaTools";

const FIRST = 8; // tiles of each category on the "All" view; its own chip shows the rest
// "What do you want to do?": plain questions, each opening the tool that answers it
const GOALS = [
  [102, "Is this coin safe to buy?"],
  [103, "Can I sell it later?"],
  [104, "Is it the real coin or a copy?"],
  [105, "Who is making money on it?"],
  [8, "Get SOL back from my wallet"],
  [31, "Stop sites moving my coins"],
  [118, "Tax report for my CA"],
  [108, "Monthly SIP in Bitcoin?"],
];
// tools for the coin or wallet being worked on, in the order people need them
const COIN_TOOLS = [102, 105, 9, 10, 41, 34, 12, 70, 71, 73, 74, 40, 33, 83, 81, 82, 44, 75, 11];
const WALLET_TOOLS = [48, 13, 51, 63, 64, 53, 54, 52, 55, 65];
const FAV_KEY = "pumproyal_tool_favs_v1";
const RECENT_KEY = "pr_tool_recent_v1";

const Loading = () => (
  <div className="space-y-3" aria-busy="true">
    {[56, 48, 160].map((h) => (
      <div key={h} className="rounded-xl bg-emerald-500/[0.06] animate-pulse" style={{ height: h }} />
    ))}
  </div>
);
// Each group of tools downloads when one of its tiles is touched
const GROUP = {
  chain: lazyPart(() => import("./tools/OnChainTools"), Loading),
  scan: lazyPart(() => import("./tools/ScannerTools"), Loading),
  plan: lazyPart(() => import("./tools/PlannerTools"), Loading),
  growth: lazyPart(() => import("./tools/GrowthTools"), Loading),
  adv: lazyPart(() => import("./tools/AdvancedTools"), Loading),
  pro: lazyPart(() => import("./tools/ProUtilityTools"), Loading),
  wallet: lazyPart(() => import("./tools/WalletTools"), Loading),
  intel: lazyPart(() => import("./tools/MarketIntelTools"), Loading),
  util: lazyPart(() => import("./tools/UtilityTools"), Loading),
  next: lazyPart(() => import("./tools/NextTools"), Loading),
};
const Sims = lazyPart(() => import("./CalculatorsTab"), Loading);

// Each category's icon tint
const TINT = {
  check: "bg-emerald-500/15 text-emerald-300",
  create: "bg-yellow-400/15 text-yellow-300",
  wallet: "bg-sky-500/15 text-sky-300",
  market: "bg-violet-500/15 text-violet-300",
  calc: "bg-amber-500/15 text-amber-300",
  chain: "bg-cyan-500/15 text-cyan-300",
};
const DOT = { ok: "bg-emerald-400", slow: "bg-amber-400", down: "bg-red-500", local: "bg-sky-400" };
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;
const SIG = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;

const fromUrl = () => {
  if (typeof window === "undefined") return { at: 0, coin: "" };
  const q = new URLSearchParams(window.location.search);
  const t = q.get("tool");
  return { at: t === "sims" ? "sims" : TOOL.has(Number(t)) ? Number(t) : 0, coin: MINT.test(q.get("for") || "") ? q.get("for") : "" };
};
const readList = (k) => {
  try {
    const l = JSON.parse(localStorage.getItem(k) || "[]");
    return Array.isArray(l) ? l.map(Number).filter((n) => TOOL.has(n)) : [];
  } catch {
    return [];
  }
};
const writeList = (k, l) => {
  try {
    localStorage.setItem(k, JSON.stringify(l));
  } catch {}
};

/** The tools robot's last look at every tool, asked again each minute while the page is seen. */
function useToolsBot() {
  const [bot, setBot] = useState(null);
  useEffect(() => {
    let on = true;
    const load = () =>
      document.visibilityState === "visible" &&
      fetch("/api/tools-bot", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => on && j?.tools && setBot(j))
        .catch(() => {});
    load();
    const id = setInterval(load, 60000);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, []);
  return bot;
}

const Icon = ({ t, big = false }) => {
  const I = ICONS[t.icon] || Wrench;
  return (
    <span className={`${big ? "w-12 h-12 rounded-2xl" : "w-9 h-9 rounded-xl"} ${TINT[t.cat]} inline-flex items-center justify-center shrink-0`}>
      <I className={big ? "w-6 h-6" : "w-[18px] h-[18px]"} />
    </span>
  );
};

const Tile = React.memo(function Tile({ t, state, fav, onOpen }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(t.n)}
      onPointerEnter={() => GROUP[t.g].preload()}
      onTouchStart={() => GROUP[t.g].preload()}
      className="group text-left rounded-2xl border border-emerald-900/60 bg-[#08130e] hover:border-emerald-500/60 hover:bg-[#0a1812] p-3 flex flex-col gap-2 min-w-0"
    >
      <span className="flex items-center gap-2 w-full">
        <Icon t={t} />
        <span className="ml-auto flex items-center gap-1.5">
          {t.n >= NEW_FROM && <span className="rounded-md bg-yellow-400 px-1.5 py-0.5 text-[10px] font-black text-black leading-none">NEW</span>}
          {fav && <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />}
          {DOT[state] && <span className={`w-1.5 h-1.5 rounded-full ${DOT[state]}`} title={state === "down" ? "Being repaired" : state === "slow" ? "Working, slower than usual" : "Working"} />}
        </span>
      </span>
      <span className="min-w-0">
        <span className="block font-black text-[13px] sm:text-sm text-white leading-tight">{t.t}</span>
        <span className="hidden sm:block mt-1 text-xs text-emerald-200/60 leading-snug line-clamp-2">{t.d}</span>
      </span>
    </button>
  );
});

const Grid = ({ list, bot, favs, onOpen }) => (
  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2 sm:gap-2.5">
    {list.map((t) => (
      <Tile key={t.n} t={t} state={bot?.tools?.[t.n]?.s} fav={favs.includes(t.n)} onOpen={onOpen} />
    ))}
  </div>
);
const Head = ({ title, sub, right }) => (
  <div className="flex items-end justify-between gap-3">
    <div>
      <h2 className="text-base sm:text-lg font-black text-white leading-tight">{title}</h2>
      {sub && <p className="text-xs text-emerald-200/60">{sub}</p>}
    </div>
    {right}
  </div>
);

/** What was pasted or typed, and the tools that fit it. */
function Paste({ q, onOpen, setCoin, setWallet }) {
  const kind = SIG.test(q) ? "tx" : MINT.test(q) ? "sol" : EVM.test(q) ? "evm" : "";
  const [info, setInfo] = useState(undefined); // undefined = looking, null = not a coin
  useEffect(() => {
    if (kind !== "sol") return;
    let on = true;
    setInfo(undefined);
    coinInfo([q])
      .then((r) => on && setInfo(r[q]?.symbol ? r[q] : null))
      .catch(() => on && setInfo(null));
    return () => {
      on = false;
    };
  }, [q, kind]);
  if (!kind) return null;
  const isCoin = kind === "sol" && info;
  const list = kind === "tx" ? [32, 98, 100] : kind === "evm" ? [103] : isCoin ? [102, 103, 105, 9, 10, 41, 73, 34, 11, 44] : info === null ? [48, 51, 63, 53, 47, 99, 31] : [];
  const go = (n) => {
    if (kind === "sol") {
      if (isCoin) setCoin(q);
      else setWallet(q);
    }
    onOpen(n, { text: q });
  };
  return (
    <div className="rounded-2xl border border-emerald-500/50 bg-emerald-500/[0.07] p-3.5 space-y-2.5">
      <p className="text-sm text-white flex items-center gap-2 min-w-0">
        {kind === "sol" && info === undefined && <Loader2 className="w-4 h-4 animate-spin text-emerald-300 shrink-0" />}
        {isCoin && <Logo src={info.icon} mint={q} sym={info.symbol} />}
        <span className="min-w-0">
          {kind === "tx" ? (
            <b>A Solana transaction</b>
          ) : kind === "evm" ? (
            <b>An address on Ethereum, BNB Chain, Base or a similar network</b>
          ) : isCoin ? (
            <>
              <b>{info.name}</b> <span className="text-emerald-400 font-black">{info.symbol}</span> <span className="text-emerald-200/65">{capText(info.marketCap)}</span>
            </>
          ) : info === null ? (
            <b>A wallet or another Solana account</b>
          ) : (
            "Looking it up..."
          )}{" "}
          <span className="font-mono text-xs text-emerald-200/45">{short(q)}</span>
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        {list.map((n) => {
          const t = TOOL.get(n);
          const I = ICONS[t.icon] || Wrench;
          return (
            <button key={n} type="button" onClick={() => go(n)} className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/60 bg-[#08130e] hover:border-emerald-400 px-3 py-2 text-xs font-black text-white">
              <I className="w-4 h-4 text-emerald-300" /> {t.t}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Coins with the typed name: one tap opens the X-ray of it. */
function CoinHits({ q, onPick }) {
  const hits = useCoinHits(q, q.length > 1 && !MINT.test(q) && !EVM.test(q) && !SIG.test(q));
  const rows = hits.rows.filter((c) => !c.cgId && (c.chainId || "solana") === "solana").slice(0, 4);
  if (!rows.length) return null;
  return (
    <div className="space-y-2">
      <Head title="Coins with that name" sub="Tap one to X-ray it." />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-2">
        {rows.map((c) => (
          <button key={c.baseToken.address} type="button" onClick={() => onPick(c.baseToken.address)} className="flex items-center gap-2.5 rounded-xl border border-emerald-900/60 bg-[#08130e] hover:border-emerald-500/60 px-3 py-2 text-left min-w-0">
            <Logo src={c.info?.imageUrl} mint={c.baseToken.address} sym={c.baseToken.symbol} size="w-8 h-8" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-black text-white truncate">{c.baseToken.name} <span className="text-emerald-400">{c.baseToken.symbol}</span></span>
              <span className="block text-[11px] text-emerald-200/55">{capText(Number(c.marketCap)) || "—"} · {short(c.baseToken.address)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The coin and wallet being worked on: every tool opens with them filled in, so nothing is pasted twice. */
function WorkingOn({ coin, meta, wallet, onOpen, clearCoin, clearWallet }) {
  if (!coin && !wallet) return null;
  const chips = (list) => (
    <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
      {list.map((n) => {
        const t = TOOL.get(n);
        if (!t) return null;
        const I = ICONS[t.icon] || Wrench;
        return (
          <button key={n} type="button" onClick={() => onOpen(n)} onPointerEnter={() => GROUP[t.g].preload()} className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-emerald-800/60 bg-[#040a07] hover:border-emerald-400 px-2.5 py-1.5 text-xs font-bold text-white whitespace-nowrap">
            <I className="w-3.5 h-3.5 text-emerald-300" /> {t.t}
          </button>
        );
      })}
    </div>
  );
  return (
    <section className="rounded-2xl border border-emerald-500/40 bg-emerald-500/[0.06] p-3 sm:p-3.5 space-y-3">
      {coin && (
        <div className="space-y-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Logo src={meta?.icon} mint={coin} sym={meta?.symbol} size="w-8 h-8" />
            <p className="min-w-0 flex-1 text-sm text-white">
              <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-200/55 block">Working on this coin</span>
              <b>{meta?.name || meta?.symbol || short(coin)}</b> {meta?.symbol && <span className="text-emerald-400 font-black">{meta.symbol}</span>}{" "}
              {meta?.marketCap > 0 && <span className="text-emerald-200/60 text-xs">{capText(meta.marketCap)}</span>}
            </p>
            <button type="button" onClick={clearCoin} title="Stop using this coin" aria-label="Stop using this coin" className="p-1.5 rounded-lg text-emerald-200/50 hover:text-white hover:bg-white/5">
              <X className="w-4 h-4" />
            </button>
          </div>
          {chips(COIN_TOOLS)}
        </div>
      )}
      {wallet && (
        <div className="space-y-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-sky-500/15 text-sky-300 inline-flex items-center justify-center shrink-0"><Wallet className="w-4 h-4" /></span>
            <p className="min-w-0 flex-1 text-sm text-white">
              <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-200/55 block">Working on this wallet</span>
              <b className="font-mono text-[13px]">{short(wallet)}</b>
            </p>
            <button type="button" onClick={clearWallet} title="Stop using this wallet" aria-label="Stop using this wallet" className="p-1.5 rounded-lg text-emerald-200/50 hover:text-white hover:bg-white/5">
              <X className="w-4 h-4" />
            </button>
          </div>
          {chips(WALLET_TOOLS)}
        </div>
      )}
      <p className="text-[11px] text-emerald-200/50">Every tool opens with it filled in. It stays until you clear it or leave the site.</p>
    </section>
  );
}

/** Plain questions: one tap opens the tool that answers it. */
function Goals({ onOpen }) {
  return (
    <section className="space-y-2.5">
      <Head title="What do you want to do?" sub="Tap a question: it opens the tool that answers it." />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {GOALS.map(([n, q]) => {
          const t = TOOL.get(n);
          if (!t) return null;
          return (
            <button key={n} type="button" onClick={() => onOpen(n)} onPointerEnter={() => GROUP[t.g].preload()} onTouchStart={() => GROUP[t.g].preload()} className="flex items-center gap-2.5 rounded-2xl border border-emerald-900/60 bg-[#08130e] hover:border-emerald-500/60 p-2.5 sm:p-3 text-left min-w-0">
              <Icon t={t} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] sm:text-sm font-black text-white leading-tight">{q}</span>
                <span className="block mt-0.5 text-[11px] text-emerald-200/50 truncate">{t.t}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** The robot's newest real results, as a way into the tools: the ones that say something about the market today. */
const FINDS = [107, 111, 108, 105, 78, 106, 112, 79, 102, 115, 109, 83, 41, 113, 66, 67];
function RobotFinds({ bot, onOpen }) {
  const rows = useMemo(
    () =>
      FINDS.map((n) => ({ t: TOOL.get(n), ...bot?.tools?.[n] }))
        .filter((x) => (x.s === "ok" || x.s === "slow") && x.proof && Date.now() - x.at < 6 * 3600000)
        .slice(0, 6),
    [bot]
  );
  if (rows.length < 3) return null;
  return (
    <section className="space-y-2.5">
      <Head title="What the tools say right now" sub="Real answers from our robot's latest tries." />
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
        {rows.map((x) => (
          <button key={x.t.n} type="button" onClick={() => onOpen(x.t.n)} className="flex items-center gap-3 rounded-2xl border border-emerald-900/60 bg-[#08130e] hover:border-emerald-500/60 p-3 text-left min-w-0">
            <Icon t={x.t} />
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-emerald-200/60 truncate">
                {x.t.t} · {ago(x.at)} ago
              </span>
              <span className="block text-[13px] font-bold text-white leading-snug">{x.proof}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-emerald-200/40 shrink-0" />
          </button>
        ))}
      </div>
    </section>
  );
}

function RobotBadge({ r }) {
  if (!r || r.s === "wait") return <p className="text-xs text-emerald-200/55 inline-flex items-center gap-1.5"><Bot className="w-4 h-4" /> Our robot will try this tool soon.</p>;
  if (r.s === "local") return <p className="text-xs text-emerald-200/70 inline-flex items-center gap-1.5"><Bot className="w-4 h-4 text-sky-300" /> {r.proof}</p>;
  if (r.s === "down")
    return (
      <p className="text-xs text-red-200 bg-red-500/10 border border-red-500/40 rounded-xl px-3 py-2 flex items-start gap-2">
        <Bot className="w-4 h-4 shrink-0 text-red-300" /> Our robot couldn&apos;t get an answer from this tool {ago(r.at)} ago and keeps trying. It may not work right now.
      </p>
    );
  return (
    <p className="text-xs text-emerald-200/75 flex items-start gap-1.5">
      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
      <span>
        <b className="text-emerald-300">Working{r.s === "slow" ? ", a bit slow right now" : ""}.</b> Our robot tried it {ago(r.at)} ago: {r.proof}
      </span>
    </p>
  );
}

export default function ToolsTab({ start = "" }) {
  const first = useRef(null);
  first.current ||= fromUrl();
  const [at, setAt] = useState(start === "sims" ? "sims" : first.current.at);
  const [coin, setCoin] = useState(first.current.coin);
  const [wallet, setWallet] = useState("");
  const [given, setGiven] = useState({ n: 0, text: "" }); // what was pasted before a tool that keeps its own field was opened
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [favs, setFavs] = useState([]);
  const [recent, setRecent] = useState([]);
  const [copied, setCopied] = useState(false);
  const input = useRef(null);
  const bot = useToolsBot();
  const pass = usePass();
  const { publicKey } = useWallet();

  useEffect(() => {
    setFavs(readList(FAV_KEY));
    setRecent(readList(RECENT_KEY));
  }, []);

  // name, ticker, logo and market cap of the coin being worked on
  const [coinMeta, setCoinMeta] = useState(null);
  useEffect(() => {
    setCoinMeta(null);
    if (!MINT.test(coin || "")) return;
    let on = true;
    coinInfo([coin])
      .then((r) => on && setCoinMeta(r[coin] || null))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [coin]);

  const open = useCallback((n, extra) => {
    setAt(n);
    if (typeof n === "number" && n) {
      setGiven({ n, text: extra?.text || "" });
      setRecent((l) => {
        const next = [n, ...l.filter((x) => x !== n)].slice(0, 6);
        writeList(RECENT_KEY, next);
        return next;
      });
      fetch("/api/tools-bot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ n }), keepalive: true }).catch(() => {});
    }
    const u = n ? `${window.location.pathname}?tool=${n}` : window.location.pathname;
    if (u !== window.location.pathname + window.location.search) window.history.pushState({ tool: n || 0 }, "", u);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);

  // Back and Forward move between the list and the tools; leaving the page clears its link
  useEffect(() => {
    const pop = () => {
      if (!new URLSearchParams(window.location.search).get("coin")) setAt(fromUrl().at);
    };
    // "Tools" tapped in the menu while a tool is open: back to the list
    const menu = (e) => e.detail === "tools" && open(0);
    const jump = (e) => {
      if (!e.detail?.n) return;
      if (e.detail.coin) setCoin(e.detail.coin);
      open(e.detail.n);
    };
    window.addEventListener("popstate", pop);
    window.addEventListener("pr:section", menu);
    window.addEventListener("pr:tool", jump);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("pr:section", menu);
      window.removeEventListener("pr:tool", jump);
      if (new URLSearchParams(window.location.search).get("tool")) window.history.replaceState(null, "", window.location.pathname);
    };
  }, [open]);

  // "/" jumps to the search, Escape goes back to the list
  useEffect(() => {
    const key = (e) => {
      const typing = /^(input|textarea|select)$/i.test(e.target?.tagName || "") || e.target?.isContentEditable;
      if (e.key === "/" && !typing && !at) {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key === "Escape" && !typing && at) open(0);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [at, open]);

  const toggleFav = (n) =>
    setFavs((l) => {
      const next = l.includes(n) ? l.filter((x) => x !== n) : [...l, n];
      writeList(FAV_KEY, next);
      return next;
    });

  const ctx = useMemo(() => ({ only: typeof at === "number" ? at : 0, coin, setCoin, wallet, setWallet, examples: bot?.examples || {}, open, given }), [at, coin, wallet, bot, open, given]);
  const s = q.trim();
  const found = useMemo(() => (s && !MINT.test(s) && !EVM.test(s) && !SIG.test(s) ? findTools(s) : []), [s]);
  const pick = (ns) => ns.map((n) => TOOL.get(n)).filter(Boolean);

  // ---------- the simulators (free) ----------
  if (at === "sims")
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => open(0)} className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-300 hover:text-white py-1">
          <ArrowLeft className="w-4 h-4" /> All tools
        </button>
        <Sims />
      </div>
    );

  // ---------- one tool ----------
  const t = at ? TOOL.get(at) : null;
  if (t) {
    const Tool = GROUP[t.g];
    const r = bot?.tools?.[t.n];
    const rel = pick([...new Set([...t.rel, ...TOOLS.filter((x) => x.cat === t.cat && x.n !== t.n).map((x) => x.n)])]).slice(0, 6);
    const fav = favs.includes(t.n);
    const share = () => {
      navigator.clipboard?.writeText(`${window.location.origin}/?tool=${t.n}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    };
    return (
      <div className="space-y-4">
        <button type="button" onClick={() => open(0)} className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-300 hover:text-white py-1">
          <ArrowLeft className="w-4 h-4" /> All tools
        </button>
        <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
          <div className="rounded-3xl border border-emerald-900/60 bg-[#08130e] p-4 sm:p-6 space-y-4 min-w-0">
            <div className="flex items-start gap-3">
              <Icon t={t} big />
              <div className="min-w-0 flex-1">
                <h1 className="text-xl sm:text-2xl font-black text-white leading-tight">{t.t}</h1>
                <p className="mt-0.5 text-[13px] sm:text-sm text-emerald-100/75 leading-snug">{t.d}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => toggleFav(t.n)} title={fav ? "Remove from favourites" : "Add to favourites"} aria-pressed={fav} className="p-2 rounded-xl hover:bg-white/5">
                  <Star className={`w-5 h-5 ${fav ? "fill-amber-400 text-amber-400" : "text-emerald-200/50"}`} />
                </button>
                <button type="button" onClick={share} title="Copy this tool's link" className="p-2 rounded-xl text-emerald-200/50 hover:text-white hover:bg-white/5">
                  {copied ? <Check className="w-5 h-5 text-emerald-400" /> : <Link2 className="w-5 h-5" />}
                </button>
              </div>
            </div>
            <RobotBadge r={r} />
            {pass.info ? (
              <ToolFilter.Provider value={ctx}>
                <Tool key={t.g} />
              </ToolFilter.Provider>
            ) : (
              <PassCard pass={pass} />
            )}
          </div>
          <aside className="space-y-2.5 lg:sticky lg:top-20">
            <h2 className="text-sm font-black text-white">Goes well with</h2>
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
              {rel.map((x) => (
                <button key={x.n} type="button" onClick={() => open(x.n)} onPointerEnter={() => GROUP[x.g].preload()} className="flex items-center gap-2.5 rounded-xl border border-emerald-900/60 bg-[#08130e] hover:border-emerald-500/60 p-2.5 text-left min-w-0">
                  <Icon t={x} />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-bold text-white leading-tight">{x.t}</span>
                    {x.use === "coin" && coin && coinMeta?.symbol && <span className="block text-[11px] text-emerald-300/80">with {coinMeta.symbol}</span>}
                  </span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // ---------- the list ----------
  const cats = cat === "all" ? CATS : CATS.filter((c) => c.id === cat);
  const showCat = (id) => {
    setCat(id);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  };
  const working = bot ? bot.checked - bot.down.length : 0;
  const popular = pick(bot?.popular?.length ? bot.popular : STARTERS);
  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-emerald-900/60 bg-gradient-to-br from-[#0a1f15] via-[#08130e] to-[#050d0a] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-black text-white leading-none">Tools</h1>
            <p className="mt-1 text-[13px] sm:text-sm text-emerald-100/75">{TOOL_COUNT} tools for coins, wallets and trades.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {bot?.checked > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-900/70 bg-[#040a07] px-3 py-1.5 text-xs font-bold text-emerald-200/80" title="Our robot tries every tool all day with real coins and wallets">
                <span className="relative flex w-2 h-2">
                  <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" />
                  <span className="relative w-2 h-2 rounded-full bg-emerald-400" />
                </span>
                {bot.checked < bot.total
                  ? `Robot check: ${bot.checked} of ${bot.total} tools tried${bot.down.length ? `, ${bot.down.length} being repaired` : ", all working so far"}`
                  : bot.down.length
                    ? `${working} of ${bot.checked} working, ${bot.down.length} being repaired`
                    : `All ${bot.checked} tools work`}{" "}
                · last try {ago(bot.last)} ago
              </span>
            )}
            <PassChip pass={pass} />
          </div>
        </div>
        <label className="flex items-center gap-2.5 rounded-2xl border border-emerald-700/60 focus-within:border-emerald-400 bg-[#040a07] px-4">
          <Search className="w-5 h-5 text-emerald-300 shrink-0" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a tool, or paste any coin, wallet or transaction"
            aria-label="Find a tool, or paste any coin, wallet or transaction"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent py-3.5 text-[15px] text-white outline-none placeholder:text-emerald-200/40"
          />
          {s && (
            <button type="button" onClick={() => setQ("")} title="Clear" className="p-1 text-emerald-200/60 hover:text-white">
              <X className="w-5 h-5" />
            </button>
          )}
        </label>
        <Paste q={s} onOpen={(n, extra) => (open(n, extra), setQ(""))} setCoin={setCoin} setWallet={setWallet} />
        {!s && (
          <div className="flex gap-1.5 overflow-x-auto pb-1 -mb-1">
            {[{ id: "all", name: "All" }, ...CATS].map((c) => (
              <button key={c.id} type="button" onClick={() => showCat(c.id)} aria-pressed={cat === c.id} className={`rounded-xl px-3.5 py-2 text-[13px] font-black whitespace-nowrap ${cat === c.id ? "bg-emerald-500 text-black" : "bg-[#08130e] border border-emerald-900/60 text-emerald-200/80 hover:text-white"}`}>
                {c.name}
                {c.id !== "all" && <span className={`ml-1.5 text-[11px] font-bold ${cat === c.id ? "text-black/60" : "text-emerald-200/45"}`}>{TOOLS.filter((x) => x.cat === c.id).length}</span>}
              </button>
            ))}
            <button type="button" onClick={() => open("sims")} className="inline-flex items-center gap-1.5 rounded-xl border border-yellow-400/40 px-3.5 py-2 text-[13px] font-black whitespace-nowrap text-yellow-200 hover:text-white">
              <FlaskConical className="w-4 h-4" /> Launch simulators <span className="rounded bg-yellow-400/20 px-1 text-[10px]">FREE</span>
            </button>
          </div>
        )}
      </div>

      {s ? (
        <div className="space-y-5">
          {found.length > 0 && (
            <section className="space-y-2.5">
              <Head title={`${found.length} ${found.length === 1 ? "tool" : "tools"} found`} />
              <Grid list={found} bot={bot} favs={favs} onOpen={open} />
            </section>
          )}
          <CoinHits q={s} onPick={(m) => { setCoin(m); setQ(""); open(102); }} />
          {!found.length && !MINT.test(s) && !EVM.test(s) && !SIG.test(s) && <p className="text-sm text-emerald-200/70">No tool with those words. Try &quot;holders&quot;, &quot;tax&quot;, &quot;airdrop&quot; or &quot;burn&quot;.</p>}
        </div>
      ) : (
        <>
          <WorkingOn coin={MINT.test(coin || "") ? coin : ""} meta={coinMeta} wallet={MINT.test(wallet || "") ? wallet : ""} onOpen={open} clearCoin={() => setCoin("")} clearWallet={() => setWallet("")} />
          {!pass.info && !(pass.checking && publicKey) && <PassCard pass={pass} wide />}
          {cat === "all" && (
            <>
              <Goals onOpen={open} />
              {favs.length > 0 && (
                <section className="space-y-2.5">
                  <Head title="Your favourites" />
                  <Grid list={pick(favs)} bot={bot} favs={favs} onOpen={open} />
                </section>
              )}
              <section className="space-y-2.5">
                <Head title={<span className="inline-flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-yellow-300" /> Start here</span>} sub={bot?.popularKnown ? "The tools people use most." : "Good ones to try first."} />
                <Grid list={popular} bot={bot} favs={favs} onOpen={open} />
              </section>
              <RobotFinds bot={bot} onOpen={open} />
              {recent.length > 0 && (
                <section className="space-y-2">
                  <Head title="You used these last" />
                  <div className="flex flex-wrap gap-2">
                    {pick(recent).map((x) => {
                      const I = ICONS[x.icon] || Wrench;
                      return (
                        <button key={x.n} type="button" onClick={() => open(x.n)} className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-900/60 bg-[#08130e] hover:border-emerald-500/60 px-3 py-2 text-xs font-bold text-white">
                          <I className="w-4 h-4 text-emerald-300" /> {x.t}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
          {cats.map((c) => {
            const list = TOOLS.filter((x) => x.cat === c.id);
            const all = cat !== "all" || list.length <= FIRST + 2;
            return (
              <section key={c.id} className="space-y-2.5">
                <Head
                  title={c.name}
                  sub={c.sub}
                  right={
                    !all && (
                      <button type="button" onClick={() => showCat(c.id)} className="shrink-0 inline-flex items-center gap-1 text-[13px] font-black text-emerald-300 hover:text-white">
                        See all {list.length} <ChevronRight className="w-4 h-4" />
                      </button>
                    )
                  }
                />
                <Grid list={all ? list : list.slice(0, FIRST)} bot={bot} favs={favs} onOpen={open} />
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
