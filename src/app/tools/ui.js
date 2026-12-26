"use client";

// The frame and the parts every tool on the Tools page is built from. The page opens one tool at a time:
// ToolsTab.js puts the open tool's number, the coin and wallet being looked at and the robot's fresh examples
// in ToolFilter, and each ToolCard draws itself only when it is the open one.
import CopyText from "../CopyText";
import TokenLogo from "../TokenLogo";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { CheckCircle2, Loader2, MinusCircle, Search, X, XCircle } from "lucide-react";
import { coinInfo, accountRent } from "./solanaTools";
import { ACCOUNT_RENT } from "./calc";
import { cv, cs, groupNum, moneyShort as moneyShortCur } from "../currency";

const nothing = () => {};
export const ToolFilter = createContext({ only: 0, coin: "", setCoin: nothing, wallet: "", setWallet: nothing, examples: {}, open: nothing });
export const useTools = () => useContext(ToolFilter);

// An address or transaction pasted into the page's search bar before tool n was opened lands in the tool's own field
export function useGiven(n, put) {
  const { given } = useTools();
  useEffect(() => {
    if (given?.n === n && given.text) put(given.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [given, n]);
}

export function ToolCard({ n, children }) {
  const { only } = useTools();
  if (only && only !== n) return null;
  return <div className="space-y-3">{children}</div>;
}

// "Use the Airdropper" inside a tool's text: opens that tool
export function ToolLink({ n, children }) {
  const { open } = useTools();
  return (
    <button type="button" onClick={() => open(n)} className="font-bold text-emerald-400 hover:text-white underline underline-offset-2">
      {children}
    </button>
  );
}

const inputCls = "w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2.5 text-white text-sm outline-none placeholder:text-emerald-200/35";

export function Field({ label, hint, ...props }) {
  return (
    <label className="block space-y-1">
      {label && <span className="text-xs font-bold text-emerald-200/70">{label}</span>}
      {props.rows ? <textarea {...props} className={`${inputCls} font-mono text-xs leading-relaxed`} /> : <input {...props} className={inputCls} />}
      {hint && <span className="block text-[11px] text-emerald-200/50">{hint}</span>}
    </label>
  );
}

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;
const KNOWN = new Map(); // mint -> name, ticker and logo already looked up

// A coin's logo from the site's logo robot (mint: its address, or its CoinGecko id for an exchange coin)
export const Logo = ({ src, mint, sym, size = "w-7 h-7" }) => <TokenLogo src={src} mint={mint} symbol={sym || "?"} sizeClass={`${size} rounded-full text-[10px]`} />;

// a market cap in the visitor's currency (currency.js)
export const capText = (x) => (!(x > 0) ? "" : moneyShortCur(x));

/** Coins matching a name, ticker or address, as the visitor types (the site's own search, 0.3 s after the last key). */
export function useCoinHits(q, on = true) {
  const [st, setSt] = useState({ q: "", rows: [], busy: false });
  useEffect(() => {
    const s = String(q || "").trim();
    if (!on || s.length < 2) return setSt({ q: "", rows: [], busy: false });
    const ctrl = new AbortController();
    setSt((p) => ({ ...p, busy: true }));
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(s)}`, { signal: ctrl.signal, cache: "no-store" });
        const j = r.ok ? await r.json() : null;
        setSt({ q: s, rows: Array.isArray(j?.coins) ? j.coins : [], busy: false, failed: !j });
      } catch (e) {
        if (e?.name !== "AbortError") setSt({ q: s, rows: [], busy: false, failed: true });
      }
    }, 300);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [q, on]);
  return st;
}

export const hitKey = (c) => c.cgId || c.baseToken?.address || "";
export const CHAIN_SHORT = { solana: "Solana", ethereum: "Ethereum", bsc: "BNB Chain", base: "Base", polygon: "Polygon", arbitrum: "Arbitrum", ton: "TON", sui: "Sui", tron: "Tron" };

function HitRow({ c, onPick }) {
  const isEx = Boolean(c.cgId);
  return (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c)} className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-emerald-500/10">
      <Logo src={c.info?.imageUrl} mint={hitKey(c)} sym={c.baseToken?.symbol} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-white truncate">
          {c.baseToken?.name} <span className="text-emerald-400">{c.baseToken?.symbol}</span>
        </span>
        <span className="block text-[11px] text-emerald-200/55 truncate">{isEx ? "On exchanges" : `${CHAIN_SHORT[c.chainId] || c.chainId || "Solana"} · ${short(c.baseToken?.address)}`}</span>
      </span>
      <span className="text-xs font-bold text-emerald-200/80 shrink-0">{capText(Number(c.marketCap)) || "—"}</span>
    </button>
  );
}

/** Any coin by name: calls onPick(row) with the search row. `filter` keeps only the coins a tool can use. */
export function PickCoin({ label, picked, onPick, filter, placeholder = "Type a coin's name, ticker or address" }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const hits = useCoinHits(q, open);
  const rows = filter ? hits.rows.filter(filter) : hits.rows;
  if (picked)
    return (
      <div className="space-y-1">
        {label && <span className="text-xs font-bold text-emerald-200/70">{label}</span>}
        <div className="flex items-center gap-2.5 bg-[#040a07] border border-emerald-700/70 rounded-xl px-3 py-2">
          <Logo src={picked.info?.imageUrl} mint={hitKey(picked)} sym={picked.baseToken?.symbol} />
          <span className="min-w-0 flex-1 text-sm font-black text-white truncate">
            {picked.baseToken?.name} <span className="text-emerald-400">{picked.baseToken?.symbol}</span>
          </span>
          <button type="button" onClick={() => { setQ(""); onPick(null); }} title="Pick another coin" className="p-1.5 rounded-lg text-emerald-200/60 hover:text-white hover:bg-white/5">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  return (
    <div className="space-y-1 relative">
      {label && <span className="text-xs font-bold text-emerald-200/70">{label}</span>}
      <div className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 focus-within:border-emerald-400 rounded-xl px-3">
        <Search className="w-4 h-4 text-emerald-300/70 shrink-0" />
        <input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder={placeholder} aria-label={label || placeholder} className="flex-1 min-w-0 bg-transparent py-2.5 text-sm text-white outline-none placeholder:text-emerald-200/35" />
        {hits.busy && <Loader2 className="w-4 h-4 animate-spin text-emerald-300 shrink-0" />}
      </div>
      {open && q.trim().length > 1 && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-[#08130e] border border-emerald-700/70 rounded-xl shadow-2xl overflow-hidden max-h-72 overflow-y-auto">
          {rows.slice(0, 12).map((c) => (
            <HitRow key={`${c.chainId}:${hitKey(c)}`} c={c} onPick={(x) => { setOpen(false); onPick(x); }} />
          ))}
          {!rows.length && <p className="px-3 py-2.5 text-xs text-emerald-200/60">{hits.busy || hits.q !== q.trim() ? "Searching…" : hits.failed ? "The search is busy. Try again in a moment." : "No coin found with that name."}</p>}
        </div>
      )}
    </div>
  );
}

/** The Solana coin a tool works on: paste its address or type its name. The same coin stays picked from tool to tool
 *  (unless the tool keeps its own `value`), and the robot's fresh example is one tap away. */
export function CoinField({ value, onChange, label = "Coin", hint, optional = false }) {
  const { coin, setCoin, examples } = useTools();
  const own = typeof onChange === "function";
  const val = own ? value || "" : coin;
  const put = own ? onChange : setCoin;
  const [text, setText] = useState(val);
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(() => KNOWN.get(val) || null);
  const isMint = MINT.test(text.trim());
  const hits = useCoinHits(text, open && !isMint);
  const rows = hits.rows.filter((c) => !c.cgId && (c.chainId || "solana") === "solana" && MINT.test(c.baseToken?.address || ""));

  const last = useRef(val);
  useEffect(() => {
    if (val !== last.current) {
      last.current = val;
      setText(val);
    }
  }, [val]);
  const type = (t) => {
    // a link to the coin's page here works too
    const m = /[?&]coin=([1-9A-HJ-NP-Za-km-z]{32,44})/.exec(t);
    const s = m ? m[1] : t;
    setText(s);
    const next = MINT.test(s.trim()) ? s.trim() : "";
    if (next !== last.current) {
      last.current = next;
      put(next);
    }
  };
  // The coin's name, ticker and logo, so nobody checks the wrong address
  useEffect(() => {
    if (!MINT.test(val)) return setInfo(null);
    if (KNOWN.has(val)) return setInfo(KNOWN.get(val));
    let on = true;
    setInfo(null);
    coinInfo([val])
      .then((r) => {
        if (r[val]) KNOWN.set(val, r[val]);
        if (on) setInfo(r[val] || null);
      })
      .catch(nothing);
    return () => {
      on = false;
    };
  }, [val]);
  const pick = (c) => {
    const m = c.baseToken.address;
    KNOWN.set(m, { symbol: c.baseToken.symbol, name: c.baseToken.name, icon: c.info?.imageUrl || "", marketCap: Number(c.marketCap) || null });
    setOpen(false);
    type(m);
  };
  const ex = examples?.coin;
  const young = examples?.young;

  return (
    <div className="space-y-1.5 relative">
      <span className="text-xs font-bold text-emerald-200/70">
        {label} {optional && <span className="font-normal text-emerald-200/45">(optional)</span>}
      </span>
      <div className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 focus-within:border-emerald-400 rounded-xl px-3">
        {isMint && info ? <Logo src={info.icon} mint={text.trim()} sym={info.symbol} /> : <Search className="w-4 h-4 text-emerald-300/70 shrink-0" />}
        <input
          value={text}
          onChange={(e) => type(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Type a name or paste the coin's address"
          aria-label={label}
          spellCheck={false}
          className={`flex-1 min-w-0 bg-transparent py-2.5 text-sm text-white outline-none placeholder:text-emerald-200/35 ${isMint ? "font-mono text-xs" : ""}`}
        />
        {hits.busy && <Loader2 className="w-4 h-4 animate-spin text-emerald-300 shrink-0" />}
        {text && (
          <button type="button" onClick={() => type("")} title="Clear" className="p-1 text-emerald-200/50 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {isMint && info && (
        <p className="text-xs text-emerald-200/70">
          <b className="text-white">{info.name || info.symbol}</b> {info.symbol && <span className="text-emerald-400 font-bold">{info.symbol}</span>}
          {info.marketCap > 0 && <> · market cap {capText(info.marketCap)}</>}
        </p>
      )}
      {hint && <p className="text-[11px] text-emerald-200/50">{hint}</p>}
      {!text && (ex || young) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-200/60">
          Try it with
          {[ex, young].filter(Boolean).map((x) => (
            <button key={x.mint} type="button" onClick={() => type(x.mint)} className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-bold hover:text-white">
              {x.sym}
            </button>
          ))}
        </div>
      )}
      {open && !isMint && text.trim().length > 1 && (
        <div className="absolute z-30 left-0 right-0 top-[68px] bg-[#08130e] border border-emerald-700/70 rounded-xl shadow-2xl overflow-hidden max-h-72 overflow-y-auto">
          {rows.slice(0, 12).map((c) => (
            <HitRow key={hitKey(c)} c={c} onPick={pick} />
          ))}
          {!rows.length && (
            <p className="px-3 py-2.5 text-xs text-emerald-200/60">
              {EVM.test(text.trim()) ? "That's an address of another network. This tool reads Solana coins; the Honeypot Test works on other networks too." : hits.busy || hits.q !== text.trim() ? "Searching…" : hits.failed ? "The search is busy. Try again in a moment." : "No Solana coin found with that name."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Any wallet to look at. Left blank it is the visitor's own connected one; it stays filled from tool to tool. */
export function WalletField({ label = "Wallet" }) {
  const { wallet, setWallet } = useTools();
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58() || "";
  return <Field label={label} value={wallet} onChange={(e) => setWallet(e.target.value.trim())} spellCheck={false} placeholder={me ? `Your wallet (${short(me)}), or paste another` : "Paste a wallet address"} />;
}
export function useWalletAddr() {
  const { wallet } = useTools();
  const { publicKey } = useWallet();
  return (wallet || publicKey?.toBase58() || "").trim();
}

/** SOL a new coin account needs, read from Solana (its rate changes: 0.002 until late 2026, then 0.00075). */
export function useAccountRent() {
  const { connection } = useConnection();
  const [rent, setRent] = useState(ACCOUNT_RENT);
  useEffect(() => {
    let on = true;
    accountRent(connection).then((r) => on && setRent(r));
    return () => {
      on = false;
    };
  }, [connection]);
  return rent;
}
export const solText = (x) => `${Number(x.toPrecision(2))} SOL`;

export function RunButton({ busy, onClick, children, tone = "green", disabled }) {
  const tones = {
    green: "bg-emerald-500 hover:bg-emerald-400 text-black",
    red: "bg-red-500 hover:bg-red-400 text-white",
    yellow: "bg-yellow-400 hover:bg-yellow-300 text-black",
    ghost: "bg-[#040a07] border border-emerald-700/70 text-emerald-300 hover:text-white",
  };
  return (
    <button type="button" disabled={busy || disabled} onClick={onClick} className={`w-full inline-flex items-center justify-center gap-2 font-black text-sm py-3 rounded-xl disabled:opacity-60 transition-colors ${tones[tone]}`}>
      {busy && <Loader2 className="w-4 h-4 animate-spin" />} {children}
    </button>
  );
}

export function Result({ state }) {
  if (!state) return null;
  if (state.status)
    return (
      <p className="text-xs text-emerald-300 font-bold inline-flex items-center gap-1.5">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> {state.status}
      </p>
    );
  if (state.error) return <p className="text-xs text-red-300 font-bold bg-red-500/10 border border-red-500/30 rounded-xl p-3">{state.error}</p>;
  if (state.text && !state.quiet)
    return (
      <div className="text-xs text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 space-y-1">
        <p className="font-bold break-words">{state.text}</p>
        {state.sig && (
          <CopyText value={state.sig} title="Copy transaction ID" className="inline-flex items-center gap-1 text-emerald-400 hover:text-white">
            Copy transaction ID
          </CopyText>
        )}
      </div>
    );
  return null;
}

/** Any error in words a visitor understands: never a server's raw answer. */
export function plainError(e) {
  const m = String(e?.message || e || "");
  if (/user rejected|rejected the request|user denied/i.test(m)) return "Cancelled in your wallet.";
  if (/\b(403|429)\b|too many requests|access forbidden|rate limit/i.test(m)) return "Solana's servers are busy right now. Try again in a few seconds.";
  if (/failed to fetch|fetch failed|networkerror|load failed|timed? ?out|aborted|socket|ECONN|internal server error|bad gateway|service unavailable|gateway time/i.test(m)) return "No answer from the network. Check your connection and try again.";
  if (/^\s*[{<]|jsonrpc|Unexpected token/i.test(m) || !m) return "Something went wrong. Try again in a moment.";
  return m.replace(/^Error:\s*/, "");
}

// Runs an async tool action with busy/status/result state; confirm() guards irreversible actions
export function useRunner() {
  const [busy, setBusy] = useState("");
  const [results, setResults] = useState({});
  const run = async (key, fn, confirmText) => {
    if (confirmText && typeof window !== "undefined" && !window.confirm(confirmText)) return;
    setBusy(key);
    setResults((r) => ({ ...r, [key]: { status: "Working..." } }));
    try {
      const out = await fn((status) => setResults((r) => ({ ...r, [key]: { status } })));
      // a result the tool draws itself needs no "Done." line under it
      setResults((r) => ({ ...r, [key]: out?.text || out?.error ? out : { text: "Done.", quiet: true } }));
    } catch (e) {
      setResults((r) => ({ ...r, [key]: { error: plainError(e) } }));
    } finally {
      setBusy("");
    }
  };
  return { busy, results, run };
}

/** One button's work and its answer: { data, state, busy, go(fn) }. The last answer stays while a new one loads. */
export function useTask() {
  const [data, setData] = useState(null);
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);
  const go = useCallback(async (fn) => {
    const me = ++turn.current;
    setBusy(true);
    setState({ status: "Working..." });
    try {
      const out = await fn((status) => me === turn.current && setState({ status }));
      if (me !== turn.current) return;
      setData(out);
      setState(null);
    } catch (e) {
      if (me === turn.current) setState({ error: plainError(e) });
    } finally {
      if (me === turn.current) setBusy(false);
    }
  }, []);
  return { data, setData, state, busy, go };
}

// ---------- results ----------
export const Box = ({ children, className = "", tall = false }) => <div className={`bg-[#040a07] border border-emerald-900/50 rounded-xl p-3 space-y-1.5 text-[13px] ${tall ? "" : "max-h-[30rem] overflow-y-auto"} ${className}`}>{children}</div>;
export const Row = ({ k, v, cls = "text-white" }) => (
  <div className="flex justify-between gap-3">
    <span className="text-emerald-200/60 shrink-0 max-w-[55%] truncate">{k}</span>
    <span className={`font-bold text-right break-words min-w-0 ${cls}`}>{v}</span>
  </div>
);
export const Two = ({ children }) => <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{children}</div>;
export const Bar = ({ pct, cls = "bg-emerald-500" }) => (
  <div className="h-2 bg-emerald-950 rounded-full overflow-hidden">
    <div className={`h-full rounded-full ${cls}`} style={{ width: `${Math.min(100, Math.max(0, pct || 0))}%` }} />
  </div>
);
export const Mark = ({ ok }) => (ok == null ? <MinusCircle className="w-4 h-4 text-emerald-200/40 shrink-0" /> : ok ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <XCircle className="w-4 h-4 text-red-400 shrink-0" />);
export const Checks = ({ rows }) => (
  <ul className="space-y-2">
    {rows.map((c) => (
      <li key={c.label} className="flex items-start gap-2 text-[13px] leading-snug">
        <Mark ok={c.ok} />
        <span>
          <b className="text-white">{c.label}</b> {c.detail && <span className="text-emerald-200/65">{c.detail}</span>}
        </span>
      </li>
    ))}
  </ul>
);
/** Big figures in a row: [[label, value, colour?], …] */
export const Stats = ({ items }) => (
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
    {items.filter(Boolean).map(([k, v, cls]) => (
      <div key={k} className="bg-[#040a07] border border-emerald-900/50 rounded-xl p-2.5 min-w-0">
        <span className="block text-[11px] text-emerald-200/55 truncate">{k}</span>
        <b className={`block text-base leading-tight truncate ${cls || "text-white"}`} title={typeof v === "string" ? v : undefined}>
          {v}
        </b>
      </div>
    ))}
  </div>
);
export const Note = ({ children }) => <p className="text-[11px] leading-snug text-emerald-200/50">{children}</p>;
export const Acct = ({ a, label }) => (
  <CopyText value={a} title="Copy address" className="text-emerald-400 hover:text-white font-mono text-xs">
    {label || short(a)}
  </CopyText>
);
/** A choice between two or more things: [[id, label], …] */
export const Pills = ({ items, value, onChange }) => (
  <div className="flex flex-wrap gap-1.5">
    {items.map(([id, label]) => (
      <button key={id} type="button" onClick={() => onChange(id)} className={`px-3 py-2 rounded-xl text-xs font-black ${value === id ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75 hover:text-white"}`}>
        {label}
      </button>
    ))}
  </div>
);

// Real SOL/USD price (Binance, then CoinGecko, then DexScreener). 0 until loaded.
export function useSolPrice() {
  const [price, setPrice] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sources = [
        ["https://api.binance.com/api/v3/ticker/price?symbol=SOLUSDT", (d) => d?.price],
        ["https://data-api.binance.vision/api/v3/ticker/price?symbol=SOLUSDT", (d) => d?.price],
        ["https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd", (d) => d?.solana?.usd],
        ["https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112", (d) => (d?.pairs || []).find((p) => p.quoteToken?.symbol === "USDC")?.priceUsd],
      ];
      for (const [url, pick] of sources) {
        try {
          const r = await fetch(url);
          const v = Number(pick(r.ok ? await r.json() : null));
          if (v > 0) {
            if (!cancelled) setPrice(v);
            return;
          }
        } catch {}
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return price;
}

// dollar amounts in the visitor's currency (currency.js), at today's real rate
export const usd = (n, max = 2) => (Number.isFinite(n) ? (n < 0 ? "-" : "") + cs() + groupNum(Math.abs(cv(n)), 0, max) : "—");
export const short = (a) => (a ? `${a.slice(0, 4)}...${a.slice(-4)}` : "");
export const fmt = (n, d = 4) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: d }) : "—");
export const price = (p) => {
  if (!Number.isFinite(p) || p <= 0) return "—";
  const v = cv(p);
  return v < 0.01 ? cs() + v.toPrecision(4) : cs() + groupNum(v, 0, v < 1 ? 5 : v < 100 ? 4 : 2);
};
export const pct = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : `${Number(n) >= 0 ? "+" : ""}${Number(n).toFixed(2)}%`);
export const pctCls = (n) => (n == null || !Number.isFinite(Number(n)) ? "text-white" : Number(n) >= 0 ? "text-emerald-400" : "text-red-400");
export const ago = (t) => {
  const ms = typeof t === "number" ? t : Date.parse(t);
  if (!ms) return "—";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  return s < 90 ? `${Math.round(s)}s` : s < 5400 ? `${Math.round(s / 60)}m` : s < 172800 ? `${(s / 3600).toFixed(1)}h` : `${Math.round(s / 86400)}d`;
};
// "1,000" or "1000" typed by a visitor -> 1000; d when it isn't a number
export const num = (v, d = 0) => (String(v ?? "").trim() !== "" && Number.isFinite(Number(String(v).replace(/,/g, ""))) ? Number(String(v).replace(/,/g, "")) : d);
