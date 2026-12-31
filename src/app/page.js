"use client";
import { preloadSparks, prefetchSparks, seedSparks, seedLaunchSparks } from "./CoinTable";
import { isGenuine } from "./coinQuality";

import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchSolanaCoins } from "./fetchSolanaCoins";
import { useSafeCoins, seedSafety, dropSafety } from "./coinSafety";
import { seedLogos } from "./logoStore";
import { setCheckedBaselines, withCheckedRefs } from "./useEverySecondPrices";
import Navbar from "./Navbar";
import { useCurrency } from "./useCurrency";
import LiveTicker from "./LiveTicker";
import { pickTradingPool, priceSound } from "./pickPool";
import MarketBlocks from "./home/MarketBlocks";
import { withLiveQuote, useLiveQuotesVersion } from "./liveQuotes";
import { useCoinCheck } from "./priceVerifier";
import { startSpeedWatch, markTap } from "./speedWatch";
import HomeTabs, { HOME_PAGES } from "./home/HomeTabs";
import HomeOverview from "./home/Overview";
import MarketTerminal from "./MarketTerminal";
import ComplianceFooter from "./ComplianceFooter";
import MobileBottomNav from "./MobileBottomNav";
import { startBrowserDiscovery } from "./browserDiscovery";
import { startChainScout } from "./chainScout";
import { lazyPart, preloadIdle } from "./lazyPart";
// the first-visit window is small and must show with the first screen (never wait for the big sections or the wallet)
import TermsGate from "./TermsGate";
import { loadBoot } from "./social/store";
import { SectionLoading, CoinPageLoading, WindowLoading } from "./SectionLoading";
import { takeEarly, takeHome } from "./earlyLink";
import { setGlow } from "./AmbientGlow";
import { captureRef } from "./referral";
import { useTgAlertSync } from "./tgAlerts";
import { TERMS_KEY, TERMS_VERSION } from "./terms/version";

// Everything but the market table loads after it (lazyPart.js): the coin page first, then the rest one by
// one while the browser is idle, so opening any section is instant
const CoinAnalyzer = lazyPart(() => import("./CoinAnalyzer"), CoinPageLoading);
const LaunchCopilot = lazyPart(() => import("./LaunchCopilot"));
const HomeHubPage = lazyPart(() => import("./HomeHubPage"), SectionLoading);
const TradePage = lazyPart(() => import("./TradePage"), SectionLoading);
const CommunityPage = lazyPart(() => import("./CommunityPage"), SectionLoading);
const ToolsTab = lazyPart(() => import("./ToolsTab"), SectionLoading);
const CreatedCoinsPage = lazyPart(() => import("./CreatedCoinsPage"), SectionLoading);
const CreateModal = lazyPart(() => import("./CreateModal"), WindowLoading);
const PriceAlerts = lazyPart(() => import("./PriceAlerts"));
const ShareFlex = lazyPart(() => import("./ShareFlex"));
import UpdateBar from "./UpdateBar"; // tiny: in the first download, so its build stamp is the page's own
const TradeCards = lazyPart(() => import("./TradeCards"));
const LiveButton = lazyPart(() => import("./LiveButton")); // small LIVE button while a big Indian crypto YouTuber streams
const HomeLaunchpad = lazyPart(() => import("./home/Launchpad"), SectionLoading);
const HomeStart = lazyPart(() => import("./home/StartHere"), SectionLoading);
if (typeof window !== "undefined" && /[?&]coin=/.test(window.location.search)) CoinAnalyzer.preload();

const COIN_SNAP_KEY = "pr_coins_snap_v1";
function saveCoinSnapshot(list) {
  try {
    if (!Array.isArray(list) || !list.length) return;
    localStorage.setItem(COIN_SNAP_KEY, JSON.stringify({ t: Date.now(), coins: list.slice(0, 260) }));
  } catch {}
}
function loadCoinSnapshot() {
  try {
    const o = JSON.parse(localStorage.getItem(COIN_SNAP_KEY) || "null");
    if (!o || !Array.isArray(o.coins) || Date.now() - o.t > 5 * 60 * 1000) return [];
    return o.coins;
  } catch {
    return [];
  }
}

// The earliest real time a source gives for the coin (its birth; a later pool's opening is later)
function earliestTime(a, b) {
  const t = (v) => (typeof v === "number" ? v : Date.parse(v || "") || 0);
  const x = t(a), y = t(b);
  if (x > 0 && y > 0) return x <= y ? a : b;
  return x > 0 ? a : y > 0 ? b : null;
}

// A list that has no figure for a window (e.g. its pool opened after the coin, so its "24h" isn't
// the coin's) never blanks one another source gave in the last 10 minutes: that figure is kept,
// moved to the new price from the same reference price (where the price was at the window's start).
// `pcAt` holds when a source last gave each window's figure.
const PC_KEYS = ["m5", "h1", "h6", "h24"];
function stampChanges(pc, at, now = Date.now()) {
  const out = { ...(at || {}) };
  for (const k of PC_KEYS) if (pc?.[k] != null) out[k] = now;
  return out;
}
function keepKnownChanges(prev, c) {
  const now = Date.now();
  const out = { ...(c.priceChange || {}) };
  const at = stampChanges(c.priceChange, prev.pcAt, now);
  const np = Number(c.priceUsd) || 0;
  const pp = Number(prev.priceUsd) || 0;
  for (const k of PC_KEYS) {
    const was = prev.priceChange?.[k];
    if (out[k] != null || was == null || !(now - (at[k] || 0) < 600000) || !(np > 0) || !(pp > 0) || !(Number(was) > -100)) continue;
    out[k] = Number(((np / (pp / (1 + Number(was) / 100)) - 1) * 100).toFixed(2));
  }
  return { priceChange: out, pcAt: at };
}

export default function HomePage() {
  const [allCoins, setAllCoins] = useState([]);
  const [section, setSection] = useState("market");
  const sectionRef = useRef(section);
  sectionRef.current = section;
  // the visitor's currency (currency.js); a change redraws every amount on the page (the key on the page's box below)
  const cur = useCurrency();
  // Home's own pages (?home=markets|launchpad|start); the overview is the first one
  const [homePage, setHomePage] = useState("home");
  const [filterReq, setFilterReq] = useState(null);
  const goHome = useCallback((p, filter) => {
    const id = HOME_PAGES.some((x) => x.id === p) ? p : "home";
    setHomePage(id);
    if (filter) setFilterReq({ id: filter, n: Date.now() });
    try {
      const u = new URL(window.location.href);
      if (id === "home") u.searchParams.delete("home");
      else u.searchParams.set("home", id);
      window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    } catch {}
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);
  const [watchlist, setWatchlist] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [flex, setFlex] = useState(null); // the profit card being shared (flexCard.js)
  // the first-visit window: the terms' key points and a tick to agree (TermsGate.js; asked again when the terms change)
  const [needTerms, setNeedTerms] = useState(false);
  useEffect(() => {
    try {
      if (JSON.parse(localStorage.getItem(TERMS_KEY) || "null")?.v !== TERMS_VERSION) setNeedTerms(true);
    } catch {
      setNeedTerms(true);
    }
  }, []);
  // A trade still being confirmed or a limit order waiting (of this or an earlier visit): the trade robot's cards watch them
  const [tradeOpen, setTradeOpen] = useState(false);
  useEffect(() => {
    const look = () => {
      try {
        if (["pr_trade_open_v1", "pr_limit_open_v1"].some((k) => (localStorage.getItem(k) || "[]") !== "[]")) setTradeOpen(true);
      } catch {}
    };
    look();
    window.addEventListener("pr:watch", look);
    return () => window.removeEventListener("pr:watch", look);
  }, []);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [chartCoin, setChartCoin] = useState(null);

  const masterCoinsRef = useRef(new Map());

  // The Coin Analyzer is a full page with its own link (?coin=<mint>): the browser's Back
  // button closes it, and a shared link opens it straight away.
  const closeAnalyzer = useCallback(() => {
    if (typeof window !== "undefined" && window.history.state?.analyzer) window.history.back();
    else {
      setChartCoin(null);
      if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("coin")) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }
  }, []);

  useEffect(() => preloadIdle([CoinAnalyzer, LaunchCopilot, HomeHubPage, TradePage, CommunityPage, CreateModal, CreatedCoinsPage, ToolsTab, HomeLaunchpad, HomeStart, { preload: loadBoot }]), []);

  // Speed guard: eases the page on a device that can't keep up (speedWatch.js)
  useEffect(() => startSpeedWatch(), []);

  // Referral links (?ref=<wallet>): remembered 30 days, pays that wallet part of the site fee
  useEffect(() => {
    captureRef();
  }, []);

  const openedAddr = chartCoin?.baseToken?.address || "";
  useEffect(() => {
    if (openedAddr) markTap(performance.now() < 15000 && new URLSearchParams(window.location.search).get("coin") === openedAddr);
  }, [openedAddr]);

  useEffect(() => {
    const addr = chartCoin?.baseToken?.address;
    if (!addr || typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("coin") !== addr) {
      const ch = chartCoin?.chainId && chartCoin.chainId !== "solana" ? `&chain=${encodeURIComponent(chartCoin.chainId)}` : "";
      window.history.pushState({ analyzer: true }, "", `${window.location.pathname}?coin=${encodeURIComponent(addr)}${ch}`);
    }
  }, [chartCoin]);

  useEffect(() => {
    const onPop = () => {
      if (!new URLSearchParams(window.location.search).get("coin")) setChartCoin(null);
    };
    window.addEventListener("popstate", onPop);
    const sp = new URLSearchParams(window.location.search);
    const mint = sp.get("coin") || "";
    const linkChain = (sp.get("chain") || "").replace(/^solana$/i, ""); // a Solana coin needs no chain in its link
    if (mint && (linkChain || /^0x[a-fA-F0-9]{40}$/.test(mint))) {
      // A coin on another chain: its pools on every chain, keeping the linked chain's deepest
      (takeEarly(mint, "pairs") || fetch(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(mint)}`).then((r) => (r.ok ? r.json() : null)))
        .then((j) => {
          const list = (Array.isArray(j?.pairs) ? j.pairs : []).filter(
            (p) => String(p?.baseToken?.address || "").toLowerCase() === mint.toLowerCase() && (!linkChain || p.chainId === linkChain)
          );
          list.sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0));
          if (list[0]) setChartCoin(list[0]);
        })
        .catch(() => {});
    } else if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      // token-pairs lists every pool (tokens/v1 returns only one, often a minor pool)
      (takeEarly(mint, "pairs") || fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`).then((r) => (r.ok ? r.json() : [])))
        .then((pairs) => {
          // the site's one rule (pickPool.js): where it trades now, never a pool priced through a wrongly priced token
          const list = (Array.isArray(pairs) ? pairs : []).filter((p) => p?.baseToken?.address === mint);
          const best = pickTradingPool(list, mint) || [...list].sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0)).find((p) => priceSound(p, list, mint));
          setChartCoin(best || { baseToken: { address: mint, symbol: "TOKEN", name: "Token" }, pairAddress: "", priceUsd: 0 });
        })
        .catch(() => setChartCoin({ baseToken: { address: mint, symbol: "TOKEN", name: "Token" }, pairAddress: "", priceUsd: 0 }));
    }
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // A shared link to a big exchange coin (?coin=bitcoin): the server's cached big-coin list answers at once;
  // if it can't, it opens once the coin list has it (below)
  const linkOpenedRef = useRef(false);
  useEffect(() => {
    const id = (new URLSearchParams(window.location.search).get("coin") || "").toLowerCase();
    const early = id ? takeEarly(id, "big") : null;
    if (!early) return;
    early.then((d) => {
      if (!d?.coin || linkOpenedRef.current) return;
      linkOpenedRef.current = true;
      setChartCoin((c) => c || d.coin);
    });
  }, []);
  useEffect(() => {
    if (linkOpenedRef.current || chartCoin || allCoins.length === 0) return;
    const sp = new URLSearchParams(window.location.search);
    const id = sp.get("coin") || "";
    if (!id || (sp.get("chain") && !/^solana$/i.test(sp.get("chain"))) || /^0x[a-fA-F0-9]{40}$/.test(id) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(id)) return;
    const hit = allCoins.find((c) => c?.baseToken?.address === id);
    if (hit) {
      linkOpenedRef.current = true;
      setChartCoin(hit);
      return;
    }
    // Not in this browser's list (CoinGecko refused it): the server's cached big-coin list
    linkOpenedRef.current = true;
    fetch("/api/big-coins")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const c = (d?.coins || []).find((x) => x?.baseToken?.address === id);
        if (c) setChartCoin(c);
        else linkOpenedRef.current = false;
      })
      .catch(() => (linkOpenedRef.current = false));
  }, [allCoins, chartCoin]);
  const isFetchingRef = useRef(false);

  useEffect(() => {
    try {
      const w = JSON.parse(localStorage.getItem("pumproyal_watchlist") || "[]");
      if (Array.isArray(w)) setWatchlist(w);
      const a = JSON.parse(localStorage.getItem("pumproyal_alerts") || "[]");
      if (Array.isArray(a)) setAlerts(a);
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [section]);

  // The Community page lights the whole site purple, Home's first page adds a fire blast (not while a coin's page covers them)
  useEffect(() => {
    setGlow(chartCoin ? "" : section === "community" ? "community" : section === "market" && homePage === "home" ? "home" : "");
  }, [section, chartCoin, homePage]);

  // A link to a coin's own page (?mycoin=<mint>) opens My Coins
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    if (HOME_PAGES.some((x) => x.id === qs.get("home"))) setHomePage(qs.get("home"));
    if (qs.get("mycoin")) setSection("portfolio");
    else if (qs.get("trade") || qs.get("hub") === "futures") setSection("trade");
    // Callouts moved from the Pro Hub to their own Community page; old ?hub=callouts links land there
    else if (qs.get("community") || qs.get("hub") === "callouts" || qs.get("call")) setSection("community");
    else if (qs.get("hub")) setSection("home");
    else if (qs.get("tool")) setSection("tools");
    // a refresh (or Back) stays on the page the visitor was on: the page's first script kept it (window.__prWhere)
    else {
      const w = window.__prWhere;
      if (w && ["market", "home", "trade", "community", "tools", "portfolio", "pool"].includes(w.s)) {
        setSection(w.s);
        if (w.s === "market" && !qs.get("home") && HOME_PAGES.some((x) => x.id === w.h)) setHomePage(w.h);
      }
    }
    // /?create=1 opens the launch form, /?logo=1 opens it on the free AI logo maker
    if (qs.get("create") || qs.get("logo")) setShowCreate(qs.get("logo") ? "logo" : true);
  }, []);

  // where the visitor is, for this tab only: a refresh comes back to it (a new visit starts on Home)
  useEffect(() => {
    try {
      sessionStorage.setItem("pr_where_v1", JSON.stringify({ s: section, h: homePage }));
    } catch {}
  }, [section, homePage]);

  // The menu's section again while it is open: the section goes back to its own start (Tools: from a tool to the list)
  const go = useCallback((s) => {
    if (s === section) window.dispatchEvent(new CustomEvent("pr:section", { detail: s }));
    // the menu's Home always opens Home's first page
    if (s === "market") goHome("home");
    setSection(s);
  }, [section, goHome]);

  // The Copilot's buttons: a section, or one exact tool of the Tools page
  const goTo = useCallback((s, tool) => {
    closeAnalyzer();
    if (tool) window.history.pushState({ tool }, "", `${window.location.pathname}?tool=${tool}`);
    if (tool && section === "tools") window.dispatchEvent(new CustomEvent("pr:tool", { detail: { n: tool } }));
    setSection(s);
  }, [closeAnalyzer, section]);

  // "My wallet" on a trade's success screen: close the coin page and open My Coins
  useEffect(() => {
    const go = (e) => {
      closeAnalyzer();
      setSection(e.detail || "portfolio");
    };
    window.addEventListener("pr:goto", go);
    return () => window.removeEventListener("pr:goto", go);
  }, [closeAnalyzer]);

  const saveList = (key, setter, fn) => {
    setter((prev) => {
      const next = fn(prev);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const toggleWatch = (addr) => saveList("pumproyal_watchlist", setWatchlist, (p) => (p.includes(addr) ? p.filter((x) => x !== addr) : [...p, addr]));
  const addAlert = (item) => saveList("pumproyal_alerts", setAlerts, (p) => [item, ...p]);
  const deleteAlert = (id) => saveList("pumproyal_alerts", setAlerts, (p) => p.filter((a) => a.id !== id));
  const hitAlerts = (hits) => saveList("pumproyal_alerts", setAlerts, (p) => p.map((a) => { const h = hits.find((x) => x.id === a.id); return h ? { ...a, triggered: true, hitPrice: h.hitPrice, hitAt: h.hitAt } : a; }));
  // a trailing stop's new high (and the price it now goes off at)
  const raiseAlerts = (ups) => saveList("pumproyal_alerts", setAlerts, (p) => p.map((a) => { const u = ups.find((x) => x.id === a.id); return u && a.trail ? { ...a, target: u.target, trail: { ...a.trail, high: u.high } } : a; }));
  // linked to Telegram: the server keeps a copy and checks it all day (tgAlerts.js)
  useTgAlertSync(alerts, hitAlerts, raiseAlerts);
  // other parts (the trade box's trailing stop, profit cards) reach these through window events
  const addAlertRef = useRef(addAlert);
  addAlertRef.current = addAlert;
  const delAlertRef = useRef(deleteAlert);
  delAlertRef.current = deleteAlert;
  useEffect(() => {
    const add = (e) => e.detail?.id && addAlertRef.current(e.detail);
    const del = (e) => e.detail && delAlertRef.current(e.detail);
    const fx = (e) => e.detail && setFlex(e.detail);
    window.addEventListener("pr:addAlert", add);
    window.addEventListener("pr:delAlert", del);
    window.addEventListener("pr:flex", fx);
    return () => {
      window.removeEventListener("pr:addAlert", add);
      window.removeEventListener("pr:delAlert", del);
      window.removeEventListener("pr:flex", fx);
    };
  }, []);
  useEffect(() => {
    window.__prAlerts = alerts;
    window.dispatchEvent(new CustomEvent("pr:alerts"));
  }, [alerts]);

  const flushRef = useRef(0);
  const applyCoinBatch = useCallback((batch) => {
    if (!Array.isArray(batch) || batch.length === 0) return;
    const map = masterCoinsRef.current;
    const firstRows = map.size === 0;

    for (const c0 of batch) {
      // an EVM address is one coin whatever its letter case (sources differ): kept lowercase
      const a0 = c0?.baseToken?.address || "";
      const c1 = /^0x[0-9a-fA-F]{40}$/.test(a0) && a0 !== a0.toLowerCase() ? { ...c0, baseToken: { ...c0.baseToken, address: a0.toLowerCase() } } : c0;
      const c = withCheckedRefs(c1); // a gain the price robot has checked stays, whatever this list says
      const addr = c?.baseToken?.address || "";
      if (!addr) continue;
      // an exchange coin by its CoinGecko id (several share a ticker)
      const key = addr.length >= 32 ? addr : `GLOBAL_${addr}`;
      const prev = map.get(key);
      // the same address on two chains (one deployer, two networks): the coin with the busier market keeps the
      // row, whole (figures never mix across chains)
      if (prev && c.chainId && prev.chainId && c.chainId !== prev.chainId) {
        if (Number(c.volume?.h24 || 0) > Number(prev.volume?.h24 || 0)) map.set(key, { ...c, pcAt: stampChanges(c.priceChange) });
        continue;
      }

      if (!prev) {
        map.set(key, { ...c, pcAt: stampChanges(c.priceChange) });
      } else if ((c.jup || c.fillOnly) && !(prev.jup || prev.fillOnly)) {
        // Jupiter's list only fills figures the coin's own sources (pump.fun, its pools) lack
        const fill = (a, b) => {
          if (!a) return b || a;
          const o = { ...a };
          for (const k of Object.keys(b || {})) if (o[k] == null) o[k] = b[k];
          return o;
        };
        map.set(key, {
          ...prev,
          priceUsd: Number(prev.priceUsd || 0) > 0 ? prev.priceUsd : c.priceUsd,
          priceChange: fill(prev.priceChange, c.priceChange),
          pcAt: stampChanges(Object.fromEntries(PC_KEYS.filter((k) => prev.priceChange?.[k] == null && c.priceChange?.[k] != null).map((k) => [k, 1])), prev.pcAt),
          volume: fill(prev.volume, c.volume),
          txns: fill(prev.txns, c.txns),
          liquidity: Number(prev.liquidity?.usd || 0) > 0 ? prev.liquidity : c.liquidity,
          marketCap: Number(prev.marketCap || 0) > 0 ? prev.marketCap : c.marketCap,
          createdAt: earliestTime(prev.createdAt, c.createdAt), // the coin's birth, not a later pool's opening
          holders: c.holders ?? prev.holders ?? null,
          info: { imageUrl: prev.info?.imageUrl || c.info?.imageUrl || "" },
        });
      } else {
        const hasNewPrice = Number(c.priceUsd || 0) > 0;
        map.set(key, {
          ...prev,
          ...c,
          jup: Boolean(c.jup && prev.jup), // once a coin's own source lists it, Jupiter only fills gaps
          fillOnly: Boolean(c.fillOnly && prev.fillOnly),
          createdAt: earliestTime(c.createdAt, prev.createdAt),
          priceUsd: hasNewPrice ? c.priceUsd : prev.priceUsd,
          ...(hasNewPrice ? keepKnownChanges(prev, c) : { priceChange: prev.priceChange, pcAt: prev.pcAt }),
          volume: hasNewPrice && Number(c.volume?.h24 || 0) > 0 ? c.volume : prev.volume,
          liquidity: hasNewPrice && Number(c.liquidity?.usd || 0) > 0 ? c.liquidity : prev.liquidity,
          marketCap: hasNewPrice && Number(c.marketCap || 0) > 0 ? c.marketCap : prev.marketCap,
          sparkline: Array.isArray(c.sparkline) && c.sparkline.length > 2 ? c.sparkline : prev.sparkline,
          info: { imageUrl: c.info?.imageUrl || prev.info?.imageUrl || "" },
        });
      }
    }

    // Unlimited coin accumulation — never slices or discards daily newly generated coins.
    // The first rows are drawn at once (sliced); later lists (thousands of coins, several a second at start) are gathered for
    // a moment and drawn as one low-priority update that React does in small slices, so the page never freezes
    // and taps, scrolling and live prices stay instant while they come in.
    if (firstRows) {
      // drawn at once too, but in small slices (with the loading switch, which goes in the same update)
      startTransition(() => setAllCoins(Array.from(map.values())));
      return;
    }
    if (flushRef.current) return;
    flushRef.current = setTimeout(() => {
      flushRef.current = 0;
      startTransition(() => setAllCoins(Array.from(masterCoinsRef.current.values())));
    }, 60);
  }, []);

  // The table's first screen (api/firstScreen.js), asked for in the page's very first script: safe rows with
  // checked gains, small charts and logos in one answer, usually here before this code is
  const homeRef = useRef({ asked: false, listsIn: false });
  useEffect(() => {
    const early = takeHome();
    if (!early) return;
    homeRef.current.asked = true;
    early.then((d) => {
      if (!Array.isArray(d?.coins) || !d.coins.length || homeRef.current.listsIn) return;
      seedSafety(d.verdicts);
      for (const [m, [b24, b1]] of Object.entries(d.refs || {})) setCheckedBaselines(m, b24, b1);
      seedSparks(d.sparks, d.pools);
      seedLogos(d.logos);
      applyCoinBatch(d.coins);
      startTransition(() => setLoading(false));
    });
  }, [applyCoinBatch]);

  const loadCoins = useCallback(async (manual = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    if (manual) setRefreshing(true);

    // mini chart lines load alongside the coin list (once per visit); the first screen brings its own, so the
    // big set waits until those rows are drawn
    if (homeRef.current.asked) setTimeout(preloadSparks, 1500);
    else preloadSparks();
    try {
      const list = await fetchSolanaCoins(applyCoinBatch, (early) => {
        homeRef.current.listsIn = true;
        applyCoinBatch(early);
        startTransition(() => setLoading(false));
      });
      applyCoinBatch(list);
      saveCoinSnapshot(list);
    } catch {} finally {
      isFetchingRef.current = false;
      startTransition(() => setLoading(false));
      setRefreshing(false);
    }
  }, [applyCoinBatch]);

  // Returning visitors see the table at once: the last real list this browser loaded (at most 5 min
  // old) is shown while the fresh one loads; live prices then update every row within a second or two
  useEffect(() => {
    const saved = loadCoinSnapshot();
    if (saved.length) {
      applyCoinBatch(saved);
      startTransition(() => setLoading(false));
    }
  }, [applyCoinBatch]);

  // Each visitor's browser also finds the day's trending and new coins on GeckoTerminal
  const [discovery, setDiscovery] = useState(null); // { done, total } of the deep sweep
  useEffect(() => startBrowserDiscovery(applyCoinBatch, 180000, setDiscovery), [applyCoinBatch]);
  // desktop browsers also help the all-chains robot find coins on other chains (chainScout.js)
  useEffect(() => startChainScout(), []);

  // Every coin Jupiter can trade (its verified list, top traded/trending/new lists and every coin seen in them
  // that still trades), added after the first lists so it never slows the first paint; every 60s
  useEffect(() => {
    // after the first full list only the coins read again since are sent (?since=)
    let since = 0;
    // phones take the 2,500 busiest coins (mobile data), computers all of them
    const phoneList = window.matchMedia && window.matchMedia("(max-width: 767px)").matches;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      const q = [phoneList ? "n=2500" : "", since ? "since=" + since : ""].filter(Boolean).join("&");
      fetch("/api/jup-coins" + (q ? "?" + q : ""), { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.coins) && d.coins.length) applyCoinBatch(d.coins);
          if (d?.ts > 0) since = d.ts;
        })
        .catch(() => {});
    };
    const first = setTimeout(load, 2500);
    const id = setInterval(load, 60000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [applyCoinBatch]);

  // Coins launched seconds ago (api/newCoins.js: pump.fun's launches heard from the chain itself, every other
  // launchpad from Jupiter's newest list, each scam-checked first, with its verdict): every 2 s while the coin
  // table can be on screen (Home, Trade), 4 s on phones, every 20 s elsewhere; only what changed is sent
  useEffect(() => {
    let since = 0;
    let timer = null;
    let stop = false;
    let pruned = Date.now();
    const phone = window.matchMedia && window.matchMedia("(max-width: 767px)").matches;
    const run = async () => {
      if (stop) return;
      const seen = document.visibilityState === "visible";
      const hot = seen && ["market", "trade"].includes(sectionRef.current);
      if (seen) {
        try {
          const r = await fetch("/api/new-coins" + (since ? "?since=" + since : ""), { cache: "no-store" });
          const d = r.ok ? await r.json() : null;
          if (d) {
            if (d.bad && Object.keys(d.bad).length) dropSafety(d.bad);
            if (d.verdicts) seedSafety(d.verdicts);
            if (d.sparks) seedLaunchSparks(d.sparks);
            if (d.logos) seedLogos(d.logos);
            if (Array.isArray(d.coins) && d.coins.length) applyCoinBatch(d.coins);
            if (d.ts > 0) since = d.ts;
          }
        } catch {}
        // a launch no other list named within an hour leaves this tab's memory (dozens arrive a minute)
        if (Date.now() - pruned > 60000) {
          pruned = Date.now();
          const map = masterCoinsRef.current;
          let cut = 0;
          for (const [k, c] of map) {
            const born = typeof c.createdAt === "number" ? c.createdAt : Date.parse(c.createdAt || "") || 0;
            if (c.newCoin && c.fillOnly && born > 0 && Date.now() - born > 3600e3) {
              map.delete(k);
              cut++;
            }
          }
          if (cut) setAllCoins(Array.from(map.values()));
        }
      }
      if (!stop) timer = setTimeout(run, hot ? (phone ? 4000 : 2000) : 20000);
    };
    timer = setTimeout(run, 600);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [applyCoinBatch]);

  // Every actively traded coin on every other chain (BNB Chain, Base, Ethereum, Sui, TON…) that passed
  // the safety checks, from the all-chains robot (api/chainCoins.js), plus Solana coins the other lists
  // missed (they only fill gaps); every 60s
  useEffect(() => {
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/all-chains", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.coins) && d.coins.length) applyCoinBatch(d.coins);
        })
        .catch(() => {});
    };
    const first = setTimeout(load, 3500);
    // phones every 2 min (mobile data), else every minute
    const phone = window.matchMedia && window.matchMedia("(max-width: 767px)").matches;
    const id = setInterval(load, phone ? 120000 : 60000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [applyCoinBatch]);

  // The day's and hour's biggest moves among exchange coins outside the 250 biggest (Binance, CoinDCX, OKX…),
  // for Trending and Movers; the whole list loads in pieces when Big Market Cap is opened
  useEffect(() => {
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/cex-coins?top=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.coins) && d.coins.length) applyCoinBatch(d.coins);
        })
        .catch(() => {});
    };
    const first = setTimeout(load, 4500);
    const id = setInterval(load, 120000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [applyCoinBatch]);

  // Continuously poll newly generated daily Pump.fun & PumpSwap coins every 25s
  useEffect(() => {
    loadCoins(false);
    const id = setInterval(() => {
      if (!showCreate && !chartCoin && document.visibilityState === "visible") {
        fetch("/api/pumpfun-live", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (Array.isArray(d?.coins) && d.coins.length > 0) applyCoinBatch(d.coins);
          })
          .catch(() => {});
      }
    }, 25000);
    return () => clearInterval(id);
  }, [loadCoins, applyCoinBatch, showCreate, chartCoin]);

  // every list on the site gets only coins that passed the safety check (coinSafety.js)
  const safeCoins = useSafeCoins(allCoins);

  // Every tab's first rows (Markets and Trade → Spot: newest, top gainers, 1h movers, losers, big caps) get their real
  // small charts as soon as the coin list is here, whatever page is open, so opening New shows its lines at once.
  // The newest coins go first, and those the server holds no line for yet get their trades read right away (fill).
  const sparkCoinsRef = useRef(safeCoins);
  sparkCoinsRef.current = safeCoins;
  const haveCoins = safeCoins.length > 0;
  useEffect(() => {
    if (!haveCoins) return undefined;
    const run = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const live = (sparkCoinsRef.current || []).filter((c) => Number(c.priceUsd || 0) > 0 && (c.isRoyalVerified || c.isLocalPool || isGenuine(c)));
      const ts = (c) => {
        const n = typeof c.createdAt === "number" ? c.createdAt : Date.parse(c.createdAt || "");
        return Number.isFinite(n) && n > 0 ? (n < 1e12 ? n * 1000 : n) : 0;
      };
      const top = (arr, f, n = 60) => [...arr].sort(f).slice(0, n);
      const num = (v) => Number(v || 0);
      prefetchSparks(
        [
          ...top(live.filter((c) => ts(c) > 0), (a, b) => ts(b) - ts(a)),
          ...top(live, (a, b) => num(b.priceChange?.h24) - num(a.priceChange?.h24)),
          ...top(live, (a, b) => Math.abs(num(b.priceChange?.h1)) - Math.abs(num(a.priceChange?.h1))),
          ...top(live, (a, b) => num(a.priceChange?.h24) - num(b.priceChange?.h24), 40),
          ...top(live, (a, b) => num(b.marketCap || b.fdv) - num(a.marketCap || a.fdv), 40),
        ],
        { fill: true }
      );
    };
    const first = setTimeout(run, 700);
    const id = setInterval(run, 30000); // new coins keep arriving: their lines load ahead too
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [haveCoins]);
  const quotesVersion = useLiveQuotesVersion();
  // the ticker's coins: same coins as the Trending tab (real priced coins that pass the quality check), biggest 24h
  // rise first. The candidates are picked once per list update (thousands of coins); each second only they get the
  // table's live figures (same pool, same second) and are put in order again.
  const hotPool = useMemo(
    () =>
      safeCoins
        .filter((c) => Number(c.priceUsd || 0) > 0 && c.priceChange?.h24 != null && (c.isRoyalVerified || isGenuine(c)))
        .sort((a, b) => Number(b.priceChange.h24) - Number(a.priceChange.h24))
        .slice(0, 80),
    [safeCoins]
  );
  const hotCoins = useMemo(
    () =>
      hotPool
        .map(withLiveQuote)
        .filter((c) => Number(c.priceUsd || 0) > 0 && c.priceChange?.h24 != null && (c.isRoyalVerified || isGenuine(c)))
        .sort((a, b) => Number(b.priceChange.h24) - Number(a.priceChange.h24))
        .slice(0, 20),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hotPool, quotesVersion]
  );
  // the ticker's Solana coins get the robot's checked figures like the table's rows (one price and one %
  // per coin on the whole page, whichever tab the table shows)
  useCoinCheck(hotCoins.filter((c) => !c.chainId || c.chainId === "solana").map((c) => c.baseToken?.address), 20000);

  return (
    // keyed by the currency: picking one redraws every amount on the page at once (the coin lists above stay loaded)
    <div key={cur.code} className="min-h-screen w-full overflow-x-hidden supports-[overflow:clip]:overflow-x-clip bg-transparent text-white flex flex-col justify-between pb-16 md:pb-0">
      {/* overflow-x clip, not hidden: a hidden overflow makes this box a scroll box, and nothing inside could stay pinned
          (the menu, Callouts' side column, Pro Hub's page rail, Chart Lab's chart) */}
      <LiveTicker coins={hotCoins} onSelectCoin={setChartCoin} />
      <Navbar section={section} setSection={go} onOpenCreate={() => setShowCreate(true)} />

      <main className="max-w-[1880px] w-full mx-auto px-3 sm:px-4 py-3 flex-1">
        {section === "market" && <HomeTabs page={homePage} onPage={goHome} coins={safeCoins} onChart={setChartCoin} />}

        {section === "market" && homePage === "home" && (
          <HomeOverview
            allCoins={safeCoins}
            onChart={setChartCoin}
            onOpenCreate={() => setShowCreate(true)}
            onOpenLogo={() => setShowCreate("logo")}
            onPage={goHome}
          />
        )}

        {section === "market" && homePage === "launchpad" && (
          <HomeLaunchpad onOpenCreate={() => setShowCreate(true)} onOpenLogo={() => setShowCreate("logo")} onChart={setChartCoin} />
        )}

        {section === "market" && homePage === "start" && <HomeStart />}

        {section === "market" && homePage === "markets" && (
          <MarketBlocks allCoins={safeCoins} onChart={setChartCoin} onTab={(id) => setFilterReq({ id, n: Date.now() })} />
        )}
        {section === "market" && homePage === "markets" && <div id="market-table" className="scroll-mt-20" />}
        {section === "market" && homePage === "markets" && (
          <MarketTerminal
            allCoins={safeCoins}
            loading={loading}
            refreshing={refreshing}
            onRefresh={() => loadCoins(true)}
            onChart={setChartCoin}
            watchlist={watchlist}
            onToggleWatch={toggleWatch}
            onMoreCoins={applyCoinBatch}
            discovery={discovery}
            filterReq={filterReq}
          />
        )}

        {section === "home" && (
          <HomeHubPage
            allCoins={safeCoins}
            onChart={setChartCoin}
            watchlist={watchlist}
            alerts={alerts}
            onAddAlert={addAlert}
            onDeleteAlert={deleteAlert}
          />
        )}

        {section === "community" && <CommunityPage allCoins={safeCoins} onChart={setChartCoin} />}

        {section === "trade" && <TradePage allCoins={safeCoins} onChart={setChartCoin} watchlist={watchlist} onToggleWatch={toggleWatch} />}

        {(section === "tools" || section === "calculators") && <ToolsTab key={section} start={section === "calculators" ? "sims" : ""} />}
        {(section === "portfolio" || section === "pool") && (
          <CreatedCoinsPage onOpenCreate={() => setShowCreate(true)} onChart={setChartCoin} />
        )}
      </main>

      <ComplianceFooter />
      <MobileBottomNav section={section} setSection={go} onOpenCreate={() => setShowCreate(true)} onHomePage={(p) => { closeAnalyzer(); setSection("market"); goHome(p); }} />
      {showCreate && (
        <CreateModal
          openLogo={showCreate === "logo"}
          onClose={() => setShowCreate(false)}
          onOpenMyCoins={(mint) => {
            setShowCreate(false);
            // Open the new coin's own page in My Coins
            if (mint) {
              const u = new URL(window.location.href);
              u.searchParams.set("mycoin", mint);
              window.history.pushState({}, "", u);
              window.dispatchEvent(new PopStateEvent("popstate"));
            }
            setSection("portfolio");
          }}
        />
      )}
      {/* mounted only while a coin is open: its code and Solana's library no longer load on every first screen */}
      {chartCoin && (
        <CoinAnalyzer
          coin={chartCoin}
          onClose={closeAnalyzer}
          watchlist={watchlist}
          onToggleWatch={toggleWatch}
          alerts={alerts}
          onAddAlert={addAlert}
          onDeleteAlert={deleteAlert}
        />
      )}
      {alerts.length > 0 && (
        <PriceAlerts
          alerts={alerts}
          onHit={hitAlerts}
          onRaise={raiseAlerts}
          onOpen={(h) => {
            const c = masterCoinsRef.current.get(h.addr) || masterCoinsRef.current.get(`GLOBAL_${h.addr}`) || { chainId: h.chain || undefined, baseToken: { address: h.addr, symbol: h.symbol, name: h.name || h.symbol }, info: { imageUrl: h.img || "" }, priceUsd: h.hitPrice, priceChange: {}, volume: {}, liquidity: {} };
            // a trailing stop opens the coin's trade box on Sell with its share filled in: the wallet still confirms
            setChartCoin(h.trail ? { ...c, tradeSide: "sell", sellPct: h.trail.share, sellN: Date.now() } : c);
          }}
        />
      )}
      {flex && <ShareFlex data={flex} onClose={() => setFlex(null)} />}
      {needTerms && <TermsGate onAgree={() => setNeedTerms(false)} />}
      {tradeOpen && <TradeCards />}
      <UpdateBar />
      <LiveButton hidden={!!chartCoin} />
      <LaunchCopilot onOpenCreate={() => setShowCreate(true)} onNavigate={goTo} onOpenChart={setChartCoin} section={section} allCoins={safeCoins} focusCoin={chartCoin} />
    </div>
  );
}
