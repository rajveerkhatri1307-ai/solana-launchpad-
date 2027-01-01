"use client";

import { usdInr } from "./fx";
import { cv, cs, curCode, groupNum, shortNum, isUsd, money as moneyCur } from "./currency";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Wallet, RefreshCw, ArrowUpRight, ArrowDownRight, Clock, Eye, EyeOff, Search, LineChart, History, Layers, Share2, Coins as CoinsIcon } from "lucide-react";
import { openFlex, flexLink } from "./flexCard";
import { ledger } from "./pnlLedger";
import { UpiButton } from "./BuyWithUpi";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import TokenLogo from "./TokenLogo";
import { savedTrades } from "./jupiterSwap";
import { savedXTrades } from "./lifi";
import { refLink, REF_SHARE_BPS } from "./referral";
import { ltAccountIndex, ltAccount } from "./lighter";
import { fmtPct } from "./pctFormat";
import { readHistory, savedHistory, historyLedger } from "./walletHistory";

// My portfolio (CoinDCX-style): every coin the connected Solana wallet holds right now (read from Solana, both token
// programs), valued like an exchange portfolio: Jupiter's live price, else the coin's own on-chain
// price if it was launched here (/api/curve), else DexScreener's most-liquid pool. Values in ₹ (live
// USD/INR from open.er-api.com) and $, 24h change from the same sources, and profit/loss for coins
// bought (cost from the wallet's own trades on Solana, walletHistory.js, else the visitor's saved trades here). A figure no
// source gives shows "—". The last portfolio of each wallet is kept in this browser (pr_port_v1:<wallet>, a data cache)
// and shown at once while the fresh one is read.
const SNAP = (w) => `pr_port_v1:${w}`;
function readSnap(w) {
  try {
    const d = JSON.parse(localStorage.getItem(SNAP(w)) || "null");
    if (d?.rows && Date.now() - d.at < 7 * 86400000) return d;
  } catch {}
  return null;
}
function writeSnap(w, sol, rows) {
  try {
    localStorage.setItem(SNAP(w), JSON.stringify({ at: Date.now(), sol, rows: rows.filter((r) => r.value >= 0.001 || r.onSite).slice(0, 300) }));
  } catch {}
}
// The wallet's balances from Jupiter's holdings list (one answer, ~0.3 s, readable from the browser): SOL and every
// token account with coins in it, both token programs. null when Jupiter can't answer.
async function jupHoldings(w) {
  try {
    const r = await fetch(`https://lite-api.jup.ag/ultra/v1/holdings/${w}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    const d = r.ok ? await r.json() : null;
    if (!d || typeof d.tokens !== "object") return null;
    const byMint = {};
    for (const [mint, accs] of Object.entries(d.tokens || {}))
      for (const a of Array.isArray(accs) ? accs : []) {
        const ui = Number(a?.uiAmountString ?? a?.uiAmount ?? 0);
        if (ui > 0) byMint[mint] = (byMint[mint] || 0) + ui;
      }
    return { sol: Number(d.uiAmountString ?? d.uiAmount ?? 0) || 0, byMint };
  } catch {
    return null;
  }
}

const SOL_MINT = "So11111111111111111111111111111111111111112";

const usd = (v) => {
  if (!(v > 0)) return "—";
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(2)}K`;
  if (v >= 1) return `$${v.toFixed(2)}`;
  if (v >= 0.01) return `$${v.toFixed(3)}`;
  return "<$0.01";
};
// a dollar amount in the visitor's currency (currency.js): $12,345 · ₹10,49,325 → ₹10.49 L past a million
const loc = (usdV) => {
  if (!(usdV > 0)) return "—";
  const v = cv(usdV);
  const s = cs();
  if (v >= 1e6) return `${s}${shortNum(v)}`;
  if (v >= 100) return `${s}${groupNum(v, 0, 0)}`;
  if (v >= 1) return `${s}${v.toFixed(2)}`;
  if (v >= 0.01) return `${s}${v.toFixed(3)}`;
  return `<${s}0.01`;
};
// Price of one coin in the visitor's currency: 4 significant digits, tiny prices as $0.0₅3926 (zero count in subscript)
const each = (usdV) => {
  if (!(usdV > 0)) return "—";
  const v = cv(usdV);
  const s = cs();
  if (v >= 1) return `${s}${groupNum(v, 0, v >= 1000 ? 0 : 2)}`;
  const z = Math.floor(-Math.log10(v));
  const digits = Math.round(v * 10 ** (z + 4)).toString().replace(/0+$/, "") || "0";
  return z >= 4 ? `${s}0.0${String(z).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[d]).join("")}${digits}` : `${s}${v.toPrecision(4)}`;
};
const pct = (p) => (Number.isFinite(p) ? `${p >= 0 ? "+" : ""}${p.toFixed(2)}%` : "—");
const tone = (p) => (!Number.isFinite(p) || p === 0 ? "text-emerald-200/60" : p > 0 ? "text-emerald-400" : "text-red-400");


// Coins Jupiter doesn't price yet: coins launched on this site (real on-chain curve/pool price from
// /api/curve, x live SOL/USD), then DexScreener (most-liquid pool where the coin is the base token).
async function fallbackPrices(mints) {
  const out = {};
  if (!mints.length) return out;
  try {
    const d = await (await fetch("/api/curve?all=1", { cache: "no-store" })).json();
    const solUsd = Number(d?.solUsd) || 0;
    for (const c of Array.isArray(d?.coins) ? d.coins : []) {
      if (mints.includes(c.mint) && c.priceSol > 0 && solUsd > 0 && !c.graduated) out[c.mint] = { price: c.priceSol * solUsd, change: null, onSite: true };
      else if (mints.includes(c.mint)) out[c.mint] = { ...(out[c.mint] || {}), onSite: true };
    }
    // Graduated coins launched here: their Meteora pool's live price
    await Promise.all(
      mints
        .filter((m) => out[m]?.onSite && !(out[m]?.price > 0))
        .slice(0, 10)
        .map(async (m) => {
          try {
            const c = (await (await fetch(`/api/curve?mint=${m}`, { cache: "no-store" })).json())?.coin;
            if (c?.priceSol > 0 && solUsd > 0) out[m] = { price: c.priceSol * solUsd, change: null, onSite: true };
          } catch {}
        })
    );
  } catch {}
  const rest = mints.filter((m) => !(out[m]?.price > 0)).slice(0, 60);
  for (let i = 0; i < rest.length; i += 30) {
    try {
      const pairs = await (await fetch(`https://api.dexscreener.com/tokens/v1/solana/${rest.slice(i, i + 30).join(",")}`)).json();
      const best = {};
      for (const p of Array.isArray(pairs) ? pairs : []) {
        const m = p?.baseToken?.address;
        if (!rest.includes(m) || !(Number(p.priceUsd) > 0)) continue;
        if (!best[m] || (p.liquidity?.usd || 0) > (best[m].liquidity?.usd || 0)) best[m] = p;
      }
      for (const [m, p] of Object.entries(best)) {
        const ch = Number(p.priceChange?.h24);
        out[m] = { ...(out[m] || {}), price: Number(p.priceUsd), change: Number.isFinite(ch) ? ch : null, symbol: p.baseToken?.symbol, name: p.baseToken?.name, icon: p.info?.imageUrl };
      }
    } catch {}
  }
  return out;
}

const amt = (n) => {
  const v = Number(n);
  if (!(v > 0)) return "0";
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(2)}K`;
  if (v >= 1) return v.toFixed(2);
  return v.toPrecision(3);
};

// Names, logos and live prices from Jupiter, 50 coins per request, 4 requests at a time
// (at most 400 coins: wallets holding thousands of airdropped tokens stay fast).
async function tokenInfo(mints) {
  const out = {};
  const parts = [];
  for (let i = 0; i < Math.min(mints.length, 400); i += 50) parts.push(mints.slice(i, i + 50));
  for (let i = 0; i < parts.length; i += 4) {
    await Promise.all(
      parts.slice(i, i + 4).map(async (part) => {
        try {
          const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${part.join(",")}`);
          const list = r.ok ? await r.json() : [];
          for (const t of Array.isArray(list) ? list : []) if (t?.id) out[t.id] = t;
        } catch {}
      })
    );
  }
  return out;
}



// EVM wallets this browser used on Trade → Futures (public addresses only)
function futuresAddresses() {
  const out = new Set();
  try {
    for (const a of JSON.parse(localStorage.getItem("pr_lt_addr_v1") || "[]")) out.add(String(a).toLowerCase());
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || "";
      const m = k.match(/^pr_lt_(?:key|exaddr)_v1:(0x[0-9a-fA-F]{40})$/);
      if (m) out.add(m[1].toLowerCase());
    }
  } catch {}
  return [...out].slice(0, 3);
}

// EVM wallets this browser used on Trade → Options (public addresses), and any that enabled options trading here
function optionsAddresses() {
  const out = new Set();
  try {
    for (const a of JSON.parse(localStorage.getItem("pr_dv_addr_v1") || "[]")) out.add(String(a).toLowerCase());
    for (let i = 0; i < localStorage.length; i++) {
      const m = (localStorage.key(i) || "").match(/^pr_dv_key_v1:(0x[0-9a-fA-F]{40})$/);
      if (m) out.add(m[1].toLowerCase());
    }
  } catch {}
  return [...out].slice(0, 3);
}
// Derive's option name "BTC-20261231-100000-C" in words; options expire at 08:00 UTC
function optName(n) {
  const p = String(n || "").split("-");
  const d = p[1] || "";
  const exp = /^\d{8}$/.test(d) ? Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), 8) : 0;
  const kind = p[3] === "C" ? "Call" : p[3] === "P" ? "Put" : "";
  const strike = Number(p[2]) || 0;
  return { coin: p[0] || n, kind, label: `${p[0] || n}${strike ? ` ${strike.toLocaleString("en-US")}` : ""}${kind ? ` ${kind}` : ""}`, exp };
}
const left = (ms) => {
  if (!(ms > 0)) return "Expired";
  const d = Math.floor(ms / 864e5);
  if (d >= 1) return `${d}d left`;
  const h = Math.floor(ms / 36e5);
  return h >= 1 ? `${h}h left` : `${Math.max(1, Math.round(ms / 6e4))}m left`;
};
const short = (a) => `${String(a).slice(0, 6)}…${String(a).slice(-4)}`;

const HIDE_KEY = "pr_hide_bal_v1";
const SORTS = [
  { id: "value", label: "Value" },
  { id: "pnl", label: "Returns %" },
  { id: "change", label: "24h %" },
  { id: "name", label: "Name" },
];
const SHOWS = [
  { id: "all", label: "All" },
  { id: "up", label: "In profit" },
  { id: "down", label: "In loss" },
  { id: "mine", label: "My launches" },
];
const SEG = ["#10b981", "#22d3ee", "#f59e0b", "#a78bfa", "#f472b6", "#64748b"];

export default function WalletHoldings({ onChart }) {
  const { connection } = useConnection();
  const { publicKey, signAllTransactions, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [rows, setRows] = useState(null);
  const [sol, setSol] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [showSmall, setShowSmall] = useState(false);
  const [trades, setTrades] = useState([]);
  const [xtrades, setXtrades] = useState([]);
  const [fx, setFx] = useState(0);
  const [refCopied, setRefCopied] = useState(false);
  const [tab, setTab] = useState("holdings");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("value");
  const [show, setShow] = useState("all");
  const [hist, setHist] = useState({ events: [], n: 0, end: false, busy: false });
  const [hide, setHide] = useState(false);
  const [fut, setFut] = useState(null); // { addr, acct } | { none: true }
  const [opt, setOpt] = useState(null); // { none: true } | { addr, ids } | { addr, ids, subs } (subs need this browser's options key)

  useEffect(() => {
    usdInr().then((r) => r > 0 && setFx(r)).catch(() => {});
  }, []);

  useEffect(() => {
    try {
      setHide(localStorage.getItem(HIDE_KEY) === "1");
    } catch {}
  }, []);
  const toggleHide = () => {
    setHide((v) => {
      try {
        localStorage.setItem(HIDE_KEY, v ? "0" : "1");
      } catch {}
      return !v;
    });
  };

  const load = useCallback(async () => {
    if (!publicKey || !connection) return;
    setLoading(true);
    setErr("");
    try {
      // The site's server reads the wallet through its own RPC (Helius); the browser's
      // connection is the backup.
      let solAmt = 0;
      let byMint = {};
      let viaServer = false;
      const w = publicKey.toBase58();
      const jh = await jupHoldings(w);
      if (jh) {
        solAmt = jh.sol;
        byMint = jh.byMint;
        viaServer = true;
      }
      if (!viaServer)
        try {
          const r = await fetch(`/api/wallet-tokens?owner=${w}`, { cache: "no-store" });
          const d = r.ok ? await r.json() : null;
          if (d && Array.isArray(d.tokens)) {
            solAmt = Number(d.sol) || 0;
            for (const t of d.tokens) byMint[t.mint] = Number(t.amount) || 0;
            viaServer = true;
          }
        } catch {}
      if (!viaServer) {
        const [lamports, a, b] = await Promise.all([
          connection.getBalance(publicKey),
          connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID }),
          connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_2022_PROGRAM_ID }).catch(() => ({ value: [] })),
        ]);
        solAmt = lamports / 1e9;
        for (const acc of [...(a?.value || []), ...(b?.value || [])]) {
          const info = acc?.account?.data?.parsed?.info;
          const ui = Number(info?.tokenAmount?.uiAmountString ?? info?.tokenAmount?.uiAmount ?? 0);
          if (!info?.mint || !(ui > 0)) continue;
          byMint[info.mint] = (byMint[info.mint] || 0) + ui;
        }
      }
      const mints = Object.keys(byMint);
      const [info, rate] = await Promise.all([tokenInfo([SOL_MINT, ...mints]), usdInr()]);
      if (rate > 0) setFx(rate);
      const ch = (t) => {
        const v = Number(t?.stats24h?.priceChange);
        return Number.isFinite(v) ? v : null;
      };
      const extra = await fallbackPrices(mints.filter((m) => !(Number(info[m]?.usdPrice) > 0)));
      const solPx = Number(info[SOL_MINT]?.usdPrice) || 0;
      const solRow = { mint: SOL_MINT, isSol: true, symbol: "SOL", name: "Solana", icon: info[SOL_MINT]?.icon || "", amount: solAmt, price: solPx, value: solAmt * solPx, change: ch(info[SOL_MINT]) };
      const list = mints.map((m) => {
          const t = info[m] || {};
          const x = extra[m] || {};
          const jp = Number(t.usdPrice) || 0;
          const price = jp > 0 ? jp : Number(x.price) || 0;
          const wsol = m === SOL_MINT; // wrapped SOL kept in a token account, apart from the wallet's own SOL
          return {
            mint: m,
            amount: byMint[m],
            symbol: wsol ? "wSOL" : t.symbol || x.symbol || m.slice(0, 4),
            name: wsol ? "Wrapped SOL" : t.name || x.name || "",
            icon: t.icon || x.icon || "",
            price,
            value: byMint[m] * price,
            change: jp > 0 ? ch(t) : x.change ?? null,
            onSite: !!x.onSite,
          };
        });
      setSol(solRow);
      setRows(list);
      writeSnap(w, solRow, list);
    } catch {
      setErr("Couldn't read your wallet right now. Try Refresh in a moment.");
    } finally {
      setLoading(false);
    }
    setTrades(savedTrades(publicKey.toBase58()));
    setXtrades(savedXTrades());
  }, [publicKey, connection]);

  // What the wallet paid for its coins: its own trades on Solana (kept in this browser, only new ones read again)
  useEffect(() => {
    if (!publicKey) return setHist({ events: [], n: 0, end: false, busy: false });
    const w = publicKey.toBase58();
    setHist({ ...savedHistory(w), busy: true });
    const stop = new AbortController();
    const run = () => readHistory(w, (h) => !stop.signal.aborted && setHist(h), stop.signal);
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), 120_000);
    return () => {
      stop.abort();
      clearInterval(id);
    };
  }, [publicKey]);

  // Futures (Lighter) account of the EVM wallet this browser used on Trade → Futures: read-only, public data
  const loadFut = useCallback(async () => {
    const addrs = futuresAddresses();
    if (!addrs.length) return setFut({ none: true });
    for (const addr of addrs) {
      try {
        const idx = await ltAccountIndex(addr);
        if (idx == null) continue;
        const acct = await ltAccount(idx);
        return setFut({ addr, acct });
      } catch {}
    }
    setFut({ none: true, addr: addrs[0] });
  }, []);

  useEffect(() => {
    const snap = publicKey ? readSnap(publicKey.toBase58()) : null;
    setRows(snap ? snap.rows : null);
    setSol(snap ? snap.sol : null);
    if (!publicKey) return;
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 30000);
    // After a UPI purchase, read the wallet again a few times while the SOL arrives
    const later = () => [20_000, 60_000, 180_000].forEach((ms) => setTimeout(load, ms));
    window.addEventListener("pr:wallet-refresh", later);
    return () => {
      clearInterval(id);
      window.removeEventListener("pr:wallet-refresh", later);
    };
  }, [publicKey, load]);

  useEffect(() => {
    loadFut();
    const id = setInterval(() => document.visibilityState === "visible" && loadFut(), 30000);
    return () => clearInterval(id);
  }, [loadFut]);

  // Options (Derive) account of the Ethereum wallet this browser used on Trade → Options. Whether it exists is public;
  // positions are read with the options key this browser made ("Enable options trading": it can't withdraw), never a new signature.
  const loadOpt = useCallback(async () => {
    const addrs = optionsAddresses();
    if (!addrs.length) return setOpt({ none: true });
    try {
      const { subaccountIds, savedKey, portfolios } = await import("./derive");
      for (const addr of addrs) {
        const ids = await subaccountIds(addr).catch(() => null);
        if (!ids?.length) continue;
        if (!savedKey(addr)) return setOpt({ addr, ids });
        const subs = await portfolios(addr).catch(() => null);
        return setOpt({ addr, ids, subs });
      }
      setOpt({ none: true, addr: addrs[0] });
    } catch {
      setOpt((o) => o || { none: true });
    }
  }, []);

  useEffect(() => {
    loadOpt();
    const id = setInterval(() => document.visibilityState === "visible" && loadOpt(), 30000);
    return () => clearInterval(id);
  }, [loadOpt]);

  const goFutures = () => {
    try {
      localStorage.setItem("pr_trade_tab", "futures");
    } catch {}
    window.dispatchEvent(new CustomEvent("pr:goto", { detail: "trade" }));
  };
  // a futures position's Close: Trade → Futures on that market, where its Close / Limit close buttons are
  const closeFutures = (sym) => {
    window.__prOpenTrade = { tab: "futures", market: sym, at: Date.now() };
    goFutures();
    setTimeout(() => window.dispatchEvent(new Event("pr:trade")), 50);
  };
  const goOptions = () => {
    try {
      localStorage.setItem("pr_trade_tab", "options");
    } catch {}
    window.dispatchEvent(new CustomEvent("pr:goto", { detail: "trade" }));
  };
  // a holding at a profit (bought here) as a profit card
  const flex = (r) =>
    openFlex({ kind: "holding", symbol: r.symbol, name: r.name, mint: r.mint, logo: r.icon || "", pct: r.upnlPct, profitUsd: r.upnl, fromUsd: r.avg, toUsd: r.price, fromLabel: "Bought at", toLabel: "Now", label: "Open profit", link: flexLink(r.mint, "solana", publicKey?.toBase58() || ""), ref: Boolean(publicKey), at: Date.now() });
  // A holding opens its coin page. SOL (the wallet's own SOL and wrapped SOL alike) opens Solana's exchange page, from the
  // server's big-coin list when it has it.
  const open = (r, side) => {
    if (r.isSol || r.mint === SOL_MINT) {
      const plain = { baseToken: { address: "solana", symbol: "SOL", name: "Solana" }, info: { imageUrl: r.icon || "" }, priceUsd: r.price || 0, priceChange: {}, volume: {}, liquidity: {} };
      fetch("/api/big-coins")
        .then((x) => (x.ok ? x.json() : null))
        .then((d) => {
          const c = (d?.coins || []).find((x) => x?.baseToken?.address === "solana") || plain;
          onChart?.(side ? { ...c, tradeSide: side } : c);
        })
        .catch(() => onChart?.(side ? { ...plain, tradeSide: side } : plain));
      return;
    }
    onChart?.({ baseToken: { address: r.mint, symbol: r.symbol, name: r.name || r.symbol }, pairAddress: "", priceUsd: r.price || 0, ...(side ? { tradeSide: side } : {}) });
  };
  // One key per line: the wallet's own SOL and a wrapped-SOL token account share the mint, and a shared key left old SOL lines on
  // screen (piling up, ignoring search and sort)
  const rowKey = (r) => (r.isSol ? "sol:native" : r.mint);
  // Tapping anywhere on a holding opens it; its own buttons (Buy, Sell, share) keep their action
  const tapRow = (r) => (e) => {
    if (e.target.closest("button, a, input")) return;
    open(r);
  };

  // ---- coins this wallet launched here: trading fees waiting for it (read on-chain), claimed from the coin's card ----
  // mint -> { view (/api/curve coin), earn ({ curveSol, poolSol, lockTokens }) }
  const [mine, setMine] = useState({});
  const [claiming, setClaiming] = useState("");
  const [claimMsg, setClaimMsg] = useState({});
  const readMine = useCallback(async () => {
    if (!publicKey) return setMine({});
    try {
      const d = await (await fetch(`/api/curve?creator=${publicKey.toBase58()}`, { cache: "no-store" })).json();
      const list = Array.isArray(d?.coins) ? d.coins.filter((c) => c?.mint && c?.pool) : [];
      if (!list.length) return setMine({});
      const { readCreatorEarnings } = await import("./creatorClaims");
      const out = {};
      await Promise.all(
        list.slice(0, 30).map(async (c) => {
          const earn = await readCreatorEarnings(connection, { pool: c.pool, dammPool: c.dammPool, mint: c.mint, owner: publicKey, graduated: c.graduated }).catch(() => null);
          out[c.mint] = { view: c, earn, solUsd: Number(d?.solUsd) || 0 };
        })
      );
      setMine(out);
    } catch {}
  }, [publicKey, connection]);
  useEffect(() => {
    readMine();
    const id = setInterval(() => document.visibilityState === "visible" && readMine(), 60_000);
    return () => clearInterval(id);
  }, [readMine]);
  const feesOf = (mint) => {
    const m = mine[mint];
    if (!m?.earn) return null;
    const sol = (m.earn.curveSol || 0) + (m.earn.poolSol || 0);
    return { sol, usd: sol * (m.solUsd || 0), lock: m.earn.lockTokens || 0 };
  };
  // The same claims as "Claim everything" on My Coins: each test-run on Solana, signed with one approval, sent one by one
  const claimFees = async (mint) => {
    const m = mine[mint];
    if (!publicKey || !m?.view?.pool) return;
    setClaiming(mint);
    setClaimMsg((x) => ({ ...x, [mint]: "" }));
    try {
      const { readCreatorEarnings, buildCreatorClaims } = await import("./creatorClaims");
      const args = { pool: m.view.pool, dammPool: m.view.dammPool, mint, owner: publicKey, graduated: m.view.graduated };
      const e = await readCreatorEarnings(connection, args);
      const claims = await buildCreatorClaims(connection, args, e);
      if (!claims.length) throw new Error("Nothing to claim right now.");
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const ok = [];
      for (const cl of claims) {
        cl.tx.feePayer = publicKey;
        cl.tx.recentBlockhash = blockhash;
        const sim = await connection.simulateTransaction(cl.tx).catch(() => null);
        if (!sim?.value?.err) ok.push(cl);
      }
      if (!ok.length) throw new Error("Solana rejected the claim in a test run, so nothing was sent.");
      const done = [];
      if (signAllTransactions) {
        const signed = await signAllTransactions(ok.map((cl) => cl.tx));
        for (let i = 0; i < signed.length; i++) {
          const sig = await connection.sendRawTransaction(signed[i].serialize(), { skipPreflight: true, maxRetries: 3 });
          const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
          if (!res.value.err) done.push(ok[i].label);
        }
      } else {
        for (const cl of ok) {
          const sig = await sendTransaction(cl.tx, connection);
          await connection.confirmTransaction(sig, "confirmed");
          done.push(cl.label);
        }
      }
      setClaimMsg((x) => ({ ...x, [mint]: done.length ? `Claimed to your wallet: ${done.join(" + ")}` : "Nothing was claimed." }));
      readMine();
    } catch (err) {
      setClaimMsg((x) => ({ ...x, [mint]: err?.message || "Claim failed" }));
    } finally {
      setClaiming("");
    }
  };

  // ---- figures (all from the wallet's real balances, live prices and the visitor's own saved trades) ----
  const book = useMemo(() => ledger(trades), [trades]);
  const chain = useMemo(() => historyLedger(hist.events), [hist.events]);
  const all = useMemo(() => {
    return [...(sol ? [sol] : []), ...(rows || [])].map((row) => {
      const r = { ...row, avg: null, invested: null, upnl: null, upnlPct: null, part: null, from: null };
      if (r.isSol || !(r.price > 0)) return r;
      const c = chain[r.mint];
      const b = book[r.mint];
      if (c && c.qty > 0 && c.cost > 0) {
        // from the wallet's own trades on Solana: the coins with a known cost, scaled to what the wallet holds now
        const held = c.qty + c.unk;
        const share = Math.min(1, r.amount / held);
        const qty = c.qty * share;
        r.avg = c.cost / c.qty;
        r.invested = c.cost * share;
        r.upnl = qty * r.price - r.invested;
        r.part = qty < r.amount * 0.98 ? qty / r.amount : null;
        r.from = "chain";
      } else if (b && b.qty > 0) {
        const qty = Math.min(r.amount, b.qty);
        r.avg = b.cost / b.qty;
        r.invested = qty * r.avg;
        r.upnl = qty * r.price - r.invested;
        r.part = qty < r.amount * 0.98 ? qty / r.amount : null;
        r.from = "site";
      }
      if (r.invested > 0) r.upnlPct = (r.upnl / r.invested) * 100;
      return r;
    });
  }, [rows, sol, book, chain]);

  if (!publicKey && !fut?.acct && !opt?.ids?.length) {
    return (
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-black text-sm text-white flex items-center gap-2"><Wallet className="w-4 h-4 text-emerald-400" /> My portfolio</h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">Connect your wallet to see your coins, their value in your currency, profit and loss, and your trades. Futures and Options accounts you use on CreateCrypto show here too.</p>
        </div>
        <button type="button" onClick={() => setVisible(true)} className="shrink-0 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl">
          Connect wallet
        </button>
      </div>
    );
  }

  const spotOn = Boolean(publicKey);
  const ready = !spotOn || Boolean(rows);
  const acct = fut?.acct || null;
  const futValue = acct ? acct.value : 0;
  const futUpnl = acct ? acct.positions.reduce((s, p) => s + p.upnl, 0) : 0;
  const optSubs = opt?.subs || null;
  const optValue = optSubs ? optSubs.reduce((s, p) => s + (Number(p.subaccount_value) || 0), 0) : 0;
  const optPos = optSubs ? optSubs.flatMap((p) => (p.positions || []).filter((x) => Number(x.amount) !== 0)) : [];
  const optUpnl = optPos.reduce((s, x) => s + (Number(x.unrealized_pnl) || 0), 0);
  const optCash = optSubs ? optSubs.reduce((s, p) => s + (p.collaterals || []).filter((c) => c.asset_name === "USDC" || c.currency === "USDC").reduce((a, c) => a + (Number(c.amount) || 0), 0), 0) : 0;
  const optOrders = optSubs ? optSubs.reduce((s, p) => s + (p.open_orders?.length || 0), 0) : 0;
  const spotValue = all.reduce((s, r) => s + (r.value || 0), 0);
  const total = spotValue + futValue + Math.max(0, optValue);
  const nCoins = all.filter((r) => r.value >= 0.01).length;
  // Today's change of the coins whose source gives a 24h figure
  let now24 = 0;
  let then24 = 0;
  for (const r of all) {
    if (!(r.value > 0) || !Number.isFinite(r.change) || r.change <= -100) continue;
    now24 += r.value;
    then24 += r.value / (1 + r.change / 100);
  }
  const day = then24 > 0 ? now24 - then24 : null;
  const dayPct = then24 > 0 ? (day / then24) * 100 : null;
  const invested = all.reduce((s, r) => s + (r.invested || 0), 0);
  const upnl = all.reduce((s, r) => s + (r.upnl || 0), 0);
  const realized =
    Object.values(chain).reduce((s, b) => s + b.realized, 0) +
    Object.entries(book).reduce((s, [m, b]) => s + (chain[m]?.buys || chain[m]?.sells ? 0 : b.realized), 0);
  const hasPnl = invested > 0 || realized !== 0;

  // the visitor's currency first; the dollars behind it as the second figure when they use another currency
  const money = (v) => (hide ? `${cs().trim()} ••••` : loc(v));
  const dollars = (v) => (hide ? "••••" : usd(v));
  const signed = (v) => (hide ? "••••" : (v >= 0 ? "+" : "−") + loc(Math.abs(v)).replace("<", ""));

  // Allocation: the five biggest holdings, everything else, and the Futures account
  const segs = [];
  if (total > 0) {
    const byVal = all.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
    byVal.slice(0, 5).forEach((r, i) => segs.push({ label: r.symbol, v: r.value, c: SEG[i] }));
    const rest = byVal.slice(5).reduce((s, r) => s + r.value, 0);
    if (rest > 0) segs.push({ label: "Others", v: rest, c: SEG[5] });
    if (futValue > 0) segs.push({ label: "Futures", v: futValue, c: "#ef4444" });
    if (optValue > 0) segs.push({ label: "Options", v: optValue, c: "#60a5fa" });
  }

  // a Futures position: mark price from its value, margin as the Futures screen counts it, return on that margin
  const futRow = (p) => {
    const mark = Math.abs(p.size) > 0 ? p.value / Math.abs(p.size) : 0;
    const margin = p.isolated ? p.margin : p.lev > 0 ? (Math.abs(p.size) * p.entry) / p.lev : 0;
    return { mark, margin, roe: margin > 0 ? (p.upnl / margin) * 100 : null };
  };
  // an option: bought (amount above 0) or sold, its cost at the average price, and P&L against that cost
  const optRow = (x) => {
    const n = optName(x.instrument_name);
    const amount = Math.abs(Number(x.amount) || 0);
    const avg = Number(x.average_price) || 0;
    const pnl = Number(x.unrealized_pnl) || 0;
    const cost = amount * avg;
    return { n, amount, bought: Number(x.amount) > 0, avg, mark: Number(x.mark_price) || 0, value: Number(x.mark_value) || 0, pnl, pnlPct: cost > 0 ? (pnl / cost) * 100 : null };
  };

  const needle = q.trim().toLowerCase();
  const tiny = (r) => !r.isSol && !(r.value >= 0.01);
  const smallCount = all.filter(tiny).length;
  const label = (r) => (r.name || r.symbol || "").trim();
  const keep = (r) =>
    show === "up" ? r.upnl > 0 : show === "down" ? r.upnl < 0 : show === "mine" ? Boolean(mine[r.mint]) || chain[r.mint]?.launched : true;
  // a coin a sort has no figure for goes last, biggest value first
  const last = (a, b, va, vb) => (va == null && vb == null ? b.value - a.value : va == null ? 1 : vb == null ? -1 : vb - va || b.value - a.value);
  const shown = all
    .filter((r) => (showSmall || !tiny(r) || needle || show !== "all") && keep(r))
    .filter((r) => !needle || label(r).toLowerCase().includes(needle) || r.symbol.toLowerCase().includes(needle) || r.mint.toLowerCase() === needle)
    .sort((a, b) =>
      sort === "name" ? label(a).localeCompare(label(b), undefined, { sensitivity: "base" })
      : sort === "pnl" ? last(a, b, a.upnlPct, b.upnlPct)
      : sort === "change" ? last(a, b, Number.isFinite(a.change) ? a.change : null, Number.isFinite(b.change) ? b.change : null)
      : b.value - a.value || b.amount - a.amount
    );
  const siteSigs = new Set(trades.map((t) => t.signature).filter(Boolean));
  const nameOf = Object.fromEntries(all.map((r) => [r.mint, r.symbol]));
  const history = [
    ...trades.map((t) => ({ ...t, src: "spot", at: t.t || 0 })),
    ...xtrades.map((t) => ({ ...t, src: "x", at: t.t || t.at || 0 })),
    ...hist.events.filter((e) => !siteSigs.has(e.s)).map((e) => ({ ...e, src: "chain", at: e.t * 1000, symbol: nameOf[e.m] || `${e.m.slice(0, 4)}…` })),
  ].sort((a, b) => b.at - a.at);

  const Stat = ({ label, value, sub, cls = "text-white" }) => (
    <div className="bg-black/30 border border-emerald-900/50 rounded-xl px-3 py-2 min-w-0">
      <p className="text-[10px] font-bold text-emerald-200/55 truncate">{label}</p>
      <p className={`font-black text-sm leading-tight truncate ${cls}`}>{value}</p>
      {sub != null && <p className="text-[10px] text-emerald-200/50 truncate">{sub}</p>}
    </div>
  );
  // where the money is: spot wallet, Futures account, Options account (tap = that tab)
  const Wal = ({ id, icon: Icon, label, value, sub, subCls = "text-emerald-200/50" }) => (
    <button type="button" onClick={() => setTab(id)} aria-pressed={tab === id} className={`text-left rounded-xl px-2.5 sm:px-3 py-2 min-w-0 border transition-colors ${tab === id ? "bg-emerald-500/15 border-emerald-400/60" : "bg-black/30 border-emerald-900/50 hover:border-emerald-600/60"}`}>
      <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-200/60"><Icon className="w-3.5 h-3.5 shrink-0" /> {label}</span>
      <span className="block mt-0.5 font-black text-[13px] sm:text-[16px] text-white leading-tight truncate">{value}</span>
      <span className={`block text-[9.5px] sm:text-[10.5px] truncate ${subCls}`}>{sub}</span>
    </button>
  );
  const TabBtn = ({ id, icon: Icon, children }) => (
    <button type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex-1 sm:flex-none flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-black whitespace-nowrap ${tab === id ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white"}`}>
      <Icon className="hidden sm:block w-3.5 h-3.5" /> {children}
    </button>
  );

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 sm:p-4 space-y-3">
      {/* header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-black text-sm text-white flex items-center gap-2"><Wallet className="w-4 h-4 text-emerald-400" /> My portfolio</h2>
          <p className="text-[11px] text-emerald-200/60 mt-0.5 truncate">
            {spotOn ? `Wallet ${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)} · live from Solana` : "Futures & Options accounts in this browser · live"}
            {acct ? (spotOn ? ", Lighter" : " from Lighter") : ""}
            {optSubs ? (spotOn || acct ? " and Derive" : " from Derive") : ""}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <UpiButton compact label="Add ₹ with UPI" />
          <button type="button" onClick={toggleHide} title={hide ? "Show amounts" : "Hide amounts"} aria-label={hide ? "Show amounts" : "Hide amounts"} className="p-2 rounded-xl bg-[#040a07] border border-emerald-800/70 text-emerald-300">
            {hide ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
          <button type="button" onClick={() => { load(); loadFut(); loadOpt(); }} disabled={loading} title="Refresh" aria-label="Refresh" className="p-2 rounded-xl bg-[#040a07] border border-emerald-800/70 text-emerald-300">
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* summary card */}
      <div className="rounded-2xl bg-gradient-to-br from-emerald-500/20 via-emerald-950/30 to-black/40 border border-emerald-700/50 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div>
            <p className="text-[11px] font-bold text-emerald-200/70">Total portfolio value</p>
            <p className="font-black text-white text-3xl leading-tight tracking-tight">{ready ? money(total) : "…"}</p>
            {ready && !isUsd() && <p className="text-[11px] text-emerald-200/60">{dollars(total)} · $1 = {moneyCur(1, { digits: 2 })}</p>}
          </div>
          {ready && day != null && (
            <span className={`px-2.5 py-1 rounded-lg text-xs font-black ${day >= 0 ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"}`}>
              Today {signed(day)} ({pct(dayPct)})
            </span>
          )}
        </div>
        {ready && (
          <div className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-2">
            <Wal
              id="holdings"
              icon={CoinsIcon}
              label="Spot"
              value={spotOn ? money(spotValue) : "—"}
              sub={spotOn ? `${nCoins} coin${nCoins === 1 ? "" : "s"}${dayPct != null ? ` · today ${pct(dayPct)}` : ""}` : "Connect wallet"}
              subCls={spotOn && dayPct != null ? tone(dayPct) : undefined}
            />
            <Wal
              id="futures"
              icon={LineChart}
              label="Futures"
              value={acct ? money(futValue) : "—"}
              sub={acct ? `${acct.positions.length} open · ${signed(futUpnl)}` : fut ? "Not opened yet" : "Reading…"}
              subCls={acct && acct.positions.length ? tone(futUpnl) : undefined}
            />
            <Wal
              id="options"
              icon={Layers}
              label="Options"
              value={optSubs ? money(optValue) : "—"}
              sub={optSubs ? `${optPos.length} open · ${signed(optUpnl)}` : opt?.ids?.length ? "Tap to see" : opt ? "Not opened yet" : "Reading…"}
              subCls={optSubs && optPos.length ? tone(optUpnl) : undefined}
            />
          </div>
        )}
        {spotOn && rows && (
          <div className="mt-2 grid grid-cols-2 lg:grid-cols-4 gap-2">
            <Stat label="Invested" value={invested > 0 ? money(invested) : hist.busy ? "Reading…" : "—"} sub={invested > 0 ? `Now ${money(invested + upnl)}` : hist.busy ? "Your trades on Solana" : "No buys found yet"} />
            <Stat label="Unrealised P&L" value={invested > 0 ? signed(upnl) : "—"} sub={invested > 0 ? pct((upnl / invested) * 100) : "On coins you still hold"} cls={invested > 0 ? tone(upnl) : "text-white"} />
            <Stat label="Realised P&L" value={realized !== 0 ? signed(realized) : "—"} sub="From coins you sold" cls={realized !== 0 ? tone(realized) : "text-white"} />
            <Stat label="Futures + options P&L" value={acct || optSubs ? signed(futUpnl + optUpnl) : "—"} sub={acct || optSubs ? "On positions still open" : "Trade → Futures or Options"} cls={acct || optSubs ? tone(futUpnl + optUpnl) : "text-white"} />
          </div>
        )}
        {segs.length > 0 && !hide && (
          <div className="mt-3">
            <div className="flex h-2 rounded-full overflow-hidden bg-black/40">
              {segs.map((s) => <span key={s.label} title={`${s.label} ${((s.v / total) * 100).toFixed(1)}%`} style={{ width: `${(s.v / total) * 100}%`, background: s.c }} />)}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
              {segs.map((s) => (
                <span key={s.label} className="flex items-center gap-1 text-[10px] text-emerald-100/70">
                  <span className="w-2 h-2 rounded-full" style={{ background: s.c }} /> {s.label} {((s.v / total) * 100).toFixed(1)}%
                </span>
              ))}
            </div>
          </div>
        )}
        {spotOn && rows && (
          <p className="mt-2 text-[10px] text-emerald-200/50">
            {hist.busy ? (
              <span className="inline-flex items-center gap-1"><RefreshCw className="w-3 h-3 animate-spin" /> Reading your wallet's trades on Solana{hist.n ? ` · ${hist.n} transactions so far` : ""}…</span>
            ) : hist.n ? (
              `Invested and returns come from your wallet's own trades on Solana (${hist.n} transactions${hist.end ? ", its whole history" : ""}): what you paid in SOL at that minute's price. Coins you received with nothing paid show their value only.`
            ) : (
              "Invested and returns come from your wallet's own trades on Solana. Coins you received with nothing paid show their value only."
            )}
          </p>
        )}
      </div>

      {err && <p className="text-[11px] text-amber-200">{err}</p>}

      {/* tabs */}
      <div role="tablist" className="flex gap-1 p-1 bg-black/30 border border-emerald-900/50 rounded-xl overflow-x-auto no-scrollbar">
        <TabBtn id="holdings" icon={CoinsIcon}>Holdings{rows ? ` (${all.filter((r) => !tiny(r)).length})` : ""}</TabBtn>
        <TabBtn id="futures" icon={LineChart}>Futures{acct?.positions?.length ? ` (${acct.positions.length})` : ""}</TabBtn>
        <TabBtn id="options" icon={Layers}>Options{optPos.length ? ` (${optPos.length})` : ""}</TabBtn>
        <TabBtn id="history" icon={History}>History</TabBtn>
      </div>

      {tab === "holdings" && !spotOn && (
        <div className="rounded-xl bg-black/25 border border-emerald-900/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-[11px] text-emerald-200/70">Connect your Solana wallet to see your coins, their value in your currency and your profit and loss.</p>
          <button type="button" onClick={() => setVisible(true)} className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px]">Connect wallet</button>
        </div>
      )}
      {tab === "holdings" && spotOn && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex-1 min-w-[150px] flex items-center gap-1.5 bg-black/30 border border-emerald-900/60 rounded-lg px-2.5 py-1.5">
              <Search className="w-3.5 h-3.5 text-emerald-200/50" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your coins" aria-label="Search your coins" className="bg-transparent outline-none text-xs text-white w-full placeholder:text-emerald-200/40" />
            </label>
            <div className="flex items-center gap-1 text-[11px]">
              <span className="text-emerald-200/50 font-bold">Sort</span>
              {SORTS.map((s) => (
                <button key={s.id} type="button" aria-pressed={sort === s.id} onClick={() => setSort(s.id)} className={`px-2 py-1 rounded-md font-black ${sort === s.id ? "bg-white text-black" : "text-emerald-200/60 hover:text-white"}`}>{s.label}</button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px]">
            {SHOWS.map((f) => {
              const n = f.id === "all" ? null : all.filter((r) => (f.id === "up" ? r.upnl > 0 : f.id === "down" ? r.upnl < 0 : Boolean(mine[r.mint]) || chain[r.mint]?.launched)).length;
              return (
                <button key={f.id} type="button" aria-pressed={show === f.id} onClick={() => setShow(f.id)} className={`shrink-0 px-2.5 py-1 rounded-full border font-black ${show === f.id ? "bg-emerald-500 border-emerald-400 text-black" : "border-emerald-800/70 text-emerald-200/70 hover:text-white"}`}>
                  {f.label}{n != null ? ` (${n})` : ""}
                </button>
              );
            })}
          </div>

          {/* CoinDCX-style summary of the coins bought here: current value, invested, returns since buying */}
          {invested > 0 && (
            <div className="rounded-2xl bg-black/35 border border-emerald-800/60 p-3 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5">
              <div><p className="text-[10px] font-bold tracking-wider text-emerald-200/50">CURRENT</p><p className="font-black text-white text-[15px]">{money(invested + upnl)}</p></div>
              <div><p className="text-[10px] font-bold tracking-wider text-emerald-200/50">INVESTED</p><p className="font-black text-white text-[15px]">{money(invested)}</p></div>
              <div><p className="text-[10px] font-bold tracking-wider text-emerald-200/50">TOTAL RETURNS</p><p className={`font-black text-[15px] ${tone(upnl)}`}>{signed(upnl)}</p></div>
              <div><p className="text-[10px] font-bold tracking-wider text-emerald-200/50">TOTAL RETURNS %</p><p className={`font-black text-[15px] ${tone(upnl)}`}>{hide ? "••••" : fmtPct((upnl / invested) * 100)}</p></div>
            </div>
          )}

          {/* one card per coin (every screen size): returns since you bought it, current value, invested */}
          <p className="text-[10px] font-bold tracking-wider text-emerald-200/50 pt-1">YOUR COINS</p>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
            {shown.map((r) => {
              const fee = !r.isSol ? feesOf(r.mint) : null;
              const mineCoin = !r.isSol && mine[r.mint];
              return (
                <div key={rowKey(r)} onClick={tapRow(r)} role="link" className="rounded-xl bg-black/30 border border-emerald-900/60 hover:border-emerald-600/60 cursor-pointer active:bg-emerald-950/40 transition-colors overflow-hidden">
                  <div className="flex items-center gap-2.5 px-3 pt-2.5 pb-2">
                    <button type="button" onClick={() => open(r)} className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
                      <TokenLogo src={r.icon} mint={r.mint} symbol={r.symbol} sizeClass="w-9 h-9 rounded-full text-xs" />
                      <span className="min-w-0">
                        <span className="block font-black text-white text-[14px] truncate">
                          {r.name || r.symbol}
                          {(r.onSite || mineCoin) && <span className="ml-1.5 text-[9px] font-black text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-1 py-px align-middle">{mineCoin ? "Your coin" : "Launched here"}</span>}
                        </span>
                        <span className="block text-[10.5px] text-emerald-200/50 truncate">{r.price > 0 ? `${each(r.price)} each` : "No price yet"}</span>
                      </span>
                    </button>
                    <span className="shrink-0 text-right text-[11px] text-emerald-100/70 font-mono">{hide ? "••••" : amt(r.amount)} {r.symbol} ›</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 px-3 py-2 border-t border-emerald-900/40 text-[11px]">
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-bold tracking-wider text-emerald-200/45">RETURNS</p>
                      {r.upnl != null ? (
                        <>
                          <p className={`font-black text-[13px] ${tone(r.upnl)}`}>{signed(r.upnl)}</p>
                          <p className={`font-bold text-[10.5px] ${tone(r.upnlPct)}`} title="Since you bought it">{hide ? "" : fmtPct(r.upnlPct)}</p>
                        </>
                      ) : (
                        <p className="text-emerald-200/40 text-[10.5px] leading-tight pt-0.5">{r.isSol ? "—" : hist.busy && !chain[r.mint] ? "Reading…" : chain[r.mint]?.unk > 0 ? "Received, no cost" : "No buy found"}</p>
                      )}
                    </div>
                    <div className="min-w-0 text-center">
                      <p className="text-[9.5px] font-bold tracking-wider text-emerald-200/45">CURRENT</p>
                      <p className="font-black text-white text-[13px] truncate">{r.price > 0 ? money(r.value) : "—"}</p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[9.5px] font-bold tracking-wider text-emerald-200/45">INVESTED</p>
                      <p className="font-black text-white text-[13px] truncate">{r.invested != null ? money(r.invested) : "—"}</p>
                      {r.part != null && <p className="text-[9.5px] text-emerald-200/45 truncate" title="The rest of these coins arrived with nothing paid, or before the history read">for {Math.round(r.part * 100)}% of them</p>}
                    </div>
                  </div>
                  {mineCoin && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-amber-500/20 bg-amber-500/[0.06]">
                      <div className="min-w-0">
                        <p className="text-[9.5px] font-bold tracking-wider text-amber-200/70">TRADING FEES FOR YOU</p>
                        <p className="font-black text-amber-200 text-[13px]">{!fee ? "Reading…" : fee.sol < 0.00001 ? "Nothing yet" : fee.usd > 0 ? money(fee.usd) : `${fee.sol.toFixed(5)} SOL`}{fee?.lock > 0 ? <span className="ml-1 text-[10px] font-bold text-amber-200/70">+ 4% unlocked</span> : null}</p>
                      </div>
                      <button
                        type="button"
                        disabled={claiming === r.mint || !fee || (fee.sol < 0.00001 && !(fee.lock > 0))}
                        onClick={() => claimFees(r.mint)}
                        className="shrink-0 px-3.5 py-1.5 rounded-lg text-[12px] font-black text-black bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {claiming === r.mint ? "Claiming…" : "Claim"}
                      </button>
                    </div>
                  )}
                  {claimMsg[r.mint] && <p className="px-3 pb-1.5 text-[10.5px] text-amber-100/80">{claimMsg[r.mint]}</p>}
                  <div className="grid grid-cols-2 gap-1.5 px-3 pb-2.5 pt-1">
                    <button type="button" onClick={() => open(r, "buy")} className="py-1.5 rounded-lg text-[12px] font-black text-white" style={{ background: "#16c784" }}>Buy</button>
                    <button type="button" onClick={() => open(r, "sell")} className="py-1.5 rounded-lg text-[12px] font-black text-white" style={{ background: "#ea3943" }}>Sell</button>
                  </div>
                  {r.upnl > 0 && (
                    <button type="button" onClick={() => flex(r)} className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-black text-emerald-200 border-t border-emerald-900/40 hover:bg-emerald-500/10">
                      <Share2 className="w-3.5 h-3.5" /> Share profit card
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {rows && shown.length === 0 && <p className="py-3 text-[11px] text-emerald-200/60">{needle ? "No coin in your wallet matches that." : "No coins in this wallet yet. Coins you buy on any coin page appear here."}</p>}
          {!rows && !err && <p className="py-3 text-[11px] text-emerald-200/60">Reading your wallet…</p>}
          {smallCount > 0 && !needle && (
            <button type="button" onClick={() => setShowSmall((v) => !v)} className="text-[11px] font-bold text-emerald-300">
              {showSmall ? "Hide small balances" : `Show ${smallCount} small balance${smallCount > 1 ? "s" : ""} (under $0.01)`}
            </button>
          )}
        </div>
      )}

      {tab === "futures" && (
        <div className="space-y-2">
          {!fut && <p className="py-3 text-[11px] text-emerald-200/60">Reading your Futures account…</p>}
          {fut?.none && (
            <div className="rounded-xl bg-black/25 border border-emerald-900/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-[11px] text-emerald-200/70">
                {fut.addr ? "That wallet has no Futures account yet: the first deposit opens one." : "Open Trade → Futures and connect your Ethereum wallet once: your Futures balance and positions then show here too."}
                {" "}0% brokerage, up to 50x.
              </p>
              <button type="button" onClick={goFutures} className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px]">Open Futures</button>
            </div>
          )}
          {acct && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                <Stat label="Account value" value={money(acct.value)} sub={dollars(acct.value)} />
                <Stat label="Available" value={money(acct.available)} sub="Free to trade or withdraw" />
                <Stat label="Unrealised P&L" value={signed(futUpnl)} sub={`${acct.positions.length} open position${acct.positions.length === 1 ? "" : "s"}`} cls={tone(futUpnl)} />
                <Stat label="Open orders" value={String(acct.openOrders)} sub={short(fut.addr)} />
              </div>
              {acct.positions.length > 0 ? (
                <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-[12px]">
                      <thead>
                        <tr className="text-[10.5px] text-emerald-200/50 text-left">
                          <th className="py-1.5 px-2 font-bold">Market</th>
                          <th className="py-1.5 px-2 font-bold text-right">Size</th>
                          <th className="py-1.5 px-2 font-bold text-right">Entry</th>
                          <th className="py-1.5 px-2 font-bold text-right">Mark</th>
                          <th className="py-1.5 px-2 font-bold text-right">Value</th>
                          <th className="py-1.5 px-2 font-bold text-right">Margin</th>
                          <th className="py-1.5 px-2 font-bold text-right">Liq. price</th>
                          <th className="py-1.5 px-2 font-bold text-right">P&amp;L (ROE)</th>
                          <th className="py-1.5 px-2 font-bold text-right"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {acct.positions.map((p) => {
                          const f = futRow(p);
                          return (
                            <tr key={p.marketId} className="border-t border-emerald-900/40">
                              <td className="py-2 px-2">
                                <span className={`inline-block w-1 h-7 rounded-full mr-2 align-middle ${p.isLong ? "bg-emerald-400" : "bg-red-400"}`} />
                                <span className="inline-block align-middle">
                                  <span className="block font-black text-white">{p.sym}</span>
                                  <span className={`block text-[10.5px] font-bold ${p.isLong ? "text-emerald-300" : "text-red-300"}`}>
                                    {p.isLong ? "Long" : "Short"}{p.lev ? ` ${p.lev}x` : ""} · {p.isolated ? "Isolated" : "Cross"}
                                  </span>
                                </span>
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-white">{hide ? "••••" : Math.abs(p.size)}</td>
                              <td className="py-2 px-2 text-right font-mono text-emerald-100/80">{each(p.entry)}</td>
                              <td className="py-2 px-2 text-right font-mono text-white">{each(f.mark)}</td>
                              <td className="py-2 px-2 text-right text-white">{money(p.value)}</td>
                              <td className="py-2 px-2 text-right text-emerald-100/80">{f.margin > 0 ? money(f.margin) : "—"}</td>
                              <td className="py-2 px-2 text-right font-mono text-amber-200">{p.liq > 0 ? each(p.liq) : "—"}</td>
                              <td className="py-2 px-2 text-right">
                                <p className={`font-black ${tone(p.upnl)}`}>{signed(p.upnl)}</p>
                                <p className={`text-[10.5px] font-bold ${tone(f.roe)}`}>{f.roe != null ? pct(f.roe) : "—"}</p>
                              </td>
                              <td className="py-2 px-2 text-right">
                                <button type="button" onClick={() => closeFutures(p.sym)} className="px-2.5 py-1 rounded-md text-[11px] font-black text-white" style={{ background: "#ea3943" }}>Close</button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="md:hidden space-y-1.5">
                    {acct.positions.map((p) => {
                      const f = futRow(p);
                      return (
                        <div key={p.marketId} className={`rounded-xl bg-black/25 border border-emerald-900/50 border-l-4 p-2.5 ${p.isLong ? "border-l-emerald-400" : "border-l-red-400"}`}>
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-black text-white text-[13px] min-w-0 truncate">
                              {p.sym}
                              <span className={`ml-1.5 text-[10.5px] ${p.isLong ? "text-emerald-300" : "text-red-300"}`}>{p.isLong ? "Long" : "Short"}{p.lev ? ` ${p.lev}x` : ""}</span>
                              <span className="ml-1 text-[10px] text-emerald-200/45">{p.isolated ? "Isolated" : "Cross"}</span>
                            </p>
                            <p className="text-right shrink-0">
                              <span className={`block font-black text-[13px] ${tone(p.upnl)}`}>{signed(p.upnl)}</span>
                              <span className={`block text-[10.5px] font-bold ${tone(f.roe)}`}>{f.roe != null ? `${pct(f.roe)} ROE` : ""}</span>
                            </p>
                          </div>
                          <div className="mt-2 grid grid-cols-4 gap-1.5 text-[10.5px]">
                            <div><p className="text-emerald-200/45">Size</p><p className="font-mono text-white truncate">{hide ? "••••" : Math.abs(p.size)}</p></div>
                            <div><p className="text-emerald-200/45">Entry</p><p className="font-mono text-white truncate">{each(p.entry)}</p></div>
                            <div><p className="text-emerald-200/45">Mark</p><p className="font-mono text-white truncate">{each(f.mark)}</p></div>
                            <div className="text-right"><p className="text-emerald-200/45">Liq.</p><p className="font-mono text-amber-200 truncate">{p.liq > 0 ? each(p.liq) : "—"}</p></div>
                          </div>
                          <button type="button" onClick={() => closeFutures(p.sym)} className="mt-2 w-full py-1.5 rounded-lg text-[12px] font-black text-white" style={{ background: "#ea3943" }}>Close position</button>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-emerald-200/60">No open positions.</p>
              )}
              <button type="button" onClick={goFutures} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px]">Open Futures</button>
            </>
          )}
        </div>
      )}

      {tab === "options" && (
        <div className="space-y-2">
          {!opt && <p className="py-3 text-[11px] text-emerald-200/60">Reading your Options account…</p>}
          {opt && !opt.ids?.length && (
            <div className="rounded-xl bg-black/25 border border-emerald-900/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-[11px] text-emerald-200/70">
                {opt.addr ? "That wallet has no Options account yet: the first deposit opens one." : "Open Trade → Options and connect your Ethereum wallet once: your options balance and positions then show here too."}
                {" "}Calls and puts on Bitcoin, Ethereum, Solana, gold and more, from your own wallet.
              </p>
              <button type="button" onClick={goOptions} className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px]">Open Options</button>
            </div>
          )}
          {opt?.ids?.length > 0 && !optSubs && (
            <div className="rounded-xl bg-black/25 border border-emerald-900/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-[11px] text-emerald-200/70">
                Options account found for {short(opt.addr)}. To see its positions and P&amp;L here, open Trade → Options in this browser and tap &quot;Enable options trading&quot; once: one free signature, and that key can&apos;t withdraw your money.
              </p>
              <button type="button" onClick={goOptions} className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px]">Open Options</button>
            </div>
          )}
          {optSubs && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                <Stat label="Account value" value={optValue > 0 ? money(optValue) : "—"} sub={optValue > 0 ? dollars(optValue) : "No money in it yet"} />
                <Stat label="Cash (USDC)" value={optCash > 0 ? money(optCash) : "—"} sub="Free to buy options or withdraw" />
                <Stat label="Unrealised P&L" value={optPos.length ? signed(optUpnl) : "—"} sub={`${optPos.length} open position${optPos.length === 1 ? "" : "s"}`} cls={optPos.length ? tone(optUpnl) : "text-white"} />
                <Stat label="Open orders" value={String(optOrders)} sub={short(opt.addr)} />
              </div>
              {optPos.length > 0 ? (
                <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-[12px]">
                      <thead>
                        <tr className="text-[10.5px] text-emerald-200/50 text-left">
                          <th className="py-1.5 px-2 font-bold">Option</th>
                          <th className="py-1.5 px-2 font-bold text-right">Amount</th>
                          <th className="py-1.5 px-2 font-bold text-right">Avg price</th>
                          <th className="py-1.5 px-2 font-bold text-right">Mark</th>
                          <th className="py-1.5 px-2 font-bold text-right">Value</th>
                          <th className="py-1.5 px-2 font-bold text-right">P&amp;L</th>
                          <th className="py-1.5 px-2 font-bold text-right">Expires</th>
                          <th className="py-1.5 px-2 font-bold text-right"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {optPos.map((x) => {
                          const o = optRow(x);
                          return (
                            <tr key={x.instrument_name} className="border-t border-emerald-900/40">
                              <td className="py-2 px-2">
                                <span className={`inline-block w-1 h-7 rounded-full mr-2 align-middle ${o.bought ? "bg-emerald-400" : "bg-red-400"}`} />
                                <span className="inline-block align-middle">
                                  <span className="block font-black text-white">{o.n.label}</span>
                                  <span className={`block text-[10.5px] font-bold ${o.bought ? "text-emerald-300" : "text-red-300"}`}>{o.bought ? "Bought" : "Sold"}</span>
                                </span>
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-white">{hide ? "••••" : o.amount}</td>
                              <td className="py-2 px-2 text-right font-mono text-emerald-100/80">{each(o.avg)}</td>
                              <td className="py-2 px-2 text-right font-mono text-white">{each(o.mark)}</td>
                              <td className="py-2 px-2 text-right text-white">{o.value < 0 ? `−${money(-o.value)}` : money(o.value)}</td>
                              <td className="py-2 px-2 text-right">
                                <p className={`font-black ${tone(o.pnl)}`}>{signed(o.pnl)}</p>
                                <p className={`text-[10.5px] font-bold ${tone(o.pnlPct)}`}>{o.pnlPct != null ? pct(o.pnlPct) : "—"}</p>
                              </td>
                              <td className="py-2 px-2 text-right">
                                <p className="text-white">{o.n.exp ? new Date(o.n.exp).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "—"}</p>
                                <p className="text-[10.5px] text-emerald-200/50">{o.n.exp ? left(o.n.exp - Date.now()) : ""}</p>
                              </td>
                              <td className="py-2 px-2 text-right">
                                <button type="button" onClick={goOptions} className="px-2.5 py-1 rounded-md text-[11px] font-black text-white" style={{ background: o.bought ? "#ea3943" : "#16c784" }}>{o.bought ? "Sell" : "Buy back"}</button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="md:hidden space-y-1.5">
                    {optPos.map((x) => {
                      const o = optRow(x);
                      return (
                        <div key={x.instrument_name} className={`rounded-xl bg-black/25 border border-emerald-900/50 border-l-4 p-2.5 ${o.bought ? "border-l-emerald-400" : "border-l-red-400"}`}>
                          <div className="flex items-center justify-between gap-2">
                            <p className="min-w-0">
                              <span className="block font-black text-white text-[13px] truncate">{o.n.label}</span>
                              <span className="block text-[10.5px] text-emerald-200/55 truncate">
                                {o.bought ? "Bought" : "Sold"} {hide ? "••••" : o.amount} · {o.n.exp ? left(o.n.exp - Date.now()) : ""}
                              </span>
                            </p>
                            <p className="text-right shrink-0">
                              <span className={`block font-black text-[13px] ${tone(o.pnl)}`}>{signed(o.pnl)}</span>
                              <span className={`block text-[10.5px] font-bold ${tone(o.pnlPct)}`}>{o.pnlPct != null ? pct(o.pnlPct) : ""}</span>
                            </p>
                          </div>
                          <div className="mt-2 grid grid-cols-3 gap-1.5 text-[10.5px]">
                            <div><p className="text-emerald-200/45">Avg price</p><p className="font-mono text-white truncate">{each(o.avg)}</p></div>
                            <div><p className="text-emerald-200/45">Mark</p><p className="font-mono text-white truncate">{each(o.mark)}</p></div>
                            <div className="text-right"><p className="text-emerald-200/45">Value</p><p className="text-white truncate">{o.value < 0 ? `−${money(-o.value)}` : money(o.value)}</p></div>
                          </div>
                          <button type="button" onClick={goOptions} className="mt-2 w-full py-1.5 rounded-lg text-[12px] font-black text-white" style={{ background: o.bought ? "#ea3943" : "#16c784" }}>{o.bought ? "Sell" : "Buy back"}</button>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-emerald-200/60">No open options.</p>
              )}
              <button type="button" onClick={goOptions} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px]">Open Options</button>
            </>
          )}
        </div>
      )}

      {tab === "history" && (
        <div className="space-y-1">
          {history.length === 0 && <p className="py-3 text-[11px] text-emerald-200/60">{hist.busy ? "Reading your wallet's trades on Solana…" : "No trades found for this wallet yet."}</p>}
          {history.slice(0, 150).map((t) => {
            if (t.src === "chain") {
              const word = { b: "Bought", l: "Launched, first buy", s: "Sold", i: "Received", o: "Sent" }[t.k] || "Moved";
              const inn = t.k === "b" || t.k === "l" || t.k === "i";
              return (
                <div key={`c${t.s}${t.m}`} className="flex items-center gap-2.5 text-[11px] bg-black/30 rounded-lg px-2.5 py-2">
                  {inn ? <ArrowDownRight className="w-4 h-4 text-emerald-400 shrink-0" /> : <ArrowUpRight className="w-4 h-4 text-red-400 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-white font-bold truncate">{word} {hide ? "••••" : amt(t.q)} {t.symbol}</p>
                    <p className="text-emerald-200/50 truncate">
                      {new Date(t.at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      {t.u != null && t.q > 0 && (t.k === "b" || t.k === "l" || t.k === "s") ? ` · ${each(t.u / t.q)} each` : ""}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {t.u != null && (t.k === "b" || t.k === "l" || t.k === "s") ? (
                      <p className={`font-black ${t.k === "s" ? "text-emerald-300" : "text-red-300"}`}>{t.k === "s" ? "+" : "−"}{money(t.u)}</p>
                    ) : (
                      <p className="text-emerald-200/40">{t.k === "i" ? "Nothing paid" : "—"}</p>
                    )}
                    <a href={`https://solscan.io/tx/${t.s}`} target="_blank" rel="noreferrer" className="text-[10px] text-emerald-300/70 hover:text-emerald-200">On Solscan</a>
                  </div>
                </div>
              );
            }
            if (t.src === "x")
              return (
                <div key={`x${t.id}`} className="flex items-center justify-between gap-2 text-[11px] bg-black/30 rounded-lg px-2.5 py-2">
                  <span className="text-white truncate">{t.text}</span>
                  <span className={`shrink-0 font-black ${t.status === "DONE" ? "text-emerald-300" : t.status === "FAILED" ? "text-red-300" : "text-amber-200"}`}>
                    {t.status === "DONE" ? "Arrived" : t.status === "FAILED" ? "Refund/failed" : <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> On its way</span>}
                  </span>
                </div>
              );
            const buy = t.side === "buy";
            const coins = buy ? Number(t.got) : Number(t.spent);
            const solAmt = buy ? Number(t.spent) : Number(t.got);
            const per = t.solUsd > 0 && coins > 0 ? (solAmt * t.solUsd) / coins : null;
            return (
              <div key={t.signature || t.t} className="flex items-center gap-2.5 text-[11px] bg-black/30 rounded-lg px-2.5 py-2">
                {buy ? <ArrowDownRight className="w-4 h-4 text-emerald-400 shrink-0" /> : <ArrowUpRight className="w-4 h-4 text-red-400 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <p className="text-white font-bold truncate">
                    {t.kind !== "limit" ? (buy ? "Bought" : "Sold") : t.filled ? (buy ? "Limit buy filled:" : "Limit sell filled:") : buy ? "Limit buy order:" : "Limit sell order:"} {hide ? "••••" : amt(coins)} {t.symbol}
                  </p>
                  <p className="text-emerald-200/50 truncate">
                    {t.t ? new Date(t.t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}
                    {per != null ? ` · ${each(per)} each` : ""}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`font-black ${buy ? "text-red-300" : "text-emerald-300"}`}>{buy ? "−" : "+"}{hide ? "••••" : amt(solAmt)} SOL</p>
                  {t.solUsd > 0 && <p className="text-emerald-200/50">{money(solAmt * t.solUsd)}</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Invite friends: links carry this wallet */}
      {spotOn && (() => {
        const link = refLink(publicKey.toBase58());
        const msg = encodeURIComponent(`Launch and trade Solana coins on CreateCrypto: ${link}`);
        return (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="font-black text-amber-200 text-xs">{REF_SHARE_BPS > 0 ? `Refer & earn ${(REF_SHARE_BPS / 100).toFixed(2)}% of their trades` : "Invite friends"}</p>
              <p className="text-[10px] text-amber-100/70 mt-0.5">
                {REF_SHARE_BPS > 0
                  ? `For 30 days after someone opens your link, ${(REF_SHARE_BPS / 100).toFixed(2)}% of every trade they make in the Buy/Sell box is sent straight to this wallet.`
                  : "Share CreateCrypto with your link: 0% brokerage on spot and futures, coin launches from your own wallet."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(link);
                  setRefCopied(true);
                  setTimeout(() => setRefCopied(false), 1500);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-400 text-black font-black text-[11px]"
              >
                {refCopied ? "Copied" : "Copy my link"}
              </button>
              <a href={`https://wa.me/?text=${msg}`} target="_blank" rel="noreferrer" className="px-2.5 py-1.5 rounded-lg bg-[#25D366] text-black font-black text-[11px]">WhatsApp</a>
              <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Launch and trade Solana coins on CreateCrypto")}`} target="_blank" rel="noreferrer" className="px-2.5 py-1.5 rounded-lg bg-[#229ED9] text-white font-black text-[11px]">Telegram</a>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
