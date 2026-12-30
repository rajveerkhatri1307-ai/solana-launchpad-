"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { AlertTriangle, Check, Clock, Loader2, ShieldCheck, Wallet, X, ArrowRightLeft } from "lucide-react";
import TradeSuccess from "./TradeSuccess";
import { LivePrice, RobotChecks, fmtPrice, useTick } from "./TradeDesk";
import {
  ZERO,
  SOL_NATIVE,
  SITE_FEE_ON,
  lifiChainId,
  lifiChain,
  lifiToken,
  lifiRoutes,
  lifiStepTx,
  routeFacts,
  lifiPlain,
  evmWallets,
  evmConnect,
  evmBalance,
  runEvm,
  runSolana,
  lifiStatus,
  phantomBtcAddress,
  isEvmAddress,
  PASTE_NET,
  savedXTrades,
  saveXTrade,
  savedApprovals,
  allowanceLeft,
  cancelApproval,
  forgetApproval,
} from "./lifi";
import { cv, cs, groupNum, priceWith } from "./currency";

// Trade box for coins that live on another blockchain (Ethereum, Base, BNB Chain…) and for the
// real BTC / ETH / BNB on their own networks, through LI.FI, from the visitor's own wallets.
// Pay with SOL from a Solana wallet, or with the chain's own coin from an EVM wallet; sell back to
// the chain's coin or to SOL. The review stays live up to the last tap (the coin's price as it moves, the
// route asked again every 12 seconds) with the trade robot's checks beside it, a re-price right before
// signing, a test-run of every transaction, then delivery is tracked until the coins arrive.

const SOL_CHAIN = lifiChainId("solana");
const MOVE_LIMIT = 1.5; // % worse than reviewed -> review again
const LIVE_MS = 12000; // an open review asks for the route again (LI.FI allows ~100 questions an hour without a key)
const OLD_MS = 30000; // a route price older than this can't be confirmed

const fmt = (n, d = 6) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(2) + "M";
  if (Math.abs(v) >= 1e3) return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return v.toLocaleString(undefined, { maximumSignificantDigits: d });
};
const SUB = "₀₁₂₃₄₅₆₇₈₉";
// in the visitor's currency (currency.js)
const usd = (usdN) => {
  if (!Number.isFinite(usdN) || usdN <= 0) return "—";
  const n = cv(usdN);
  const S = cs();
  if (n >= 0.01) return `${S}${groupNum(n, 0, n >= 1 ? 2 : 4)}`;
  const f = n.toFixed(20).split(".")[1];
  const z = f.match(/^0*/)[0].length;
  return `${S}0.0${String(z).split("").map((c) => SUB[c]).join("")}${f.slice(z, z + 4).replace(/0+$/, "")}`;
};
const toUnits = (s, dec) => {
  const t = String(s || "").trim();
  if (!/^\d*\.?\d*$/.test(t) || !t || t === ".") return 0n;
  const [a, b = ""] = t.split(".");
  return BigInt(a || "0") * 10n ** BigInt(dec) + BigInt((b + "0".repeat(dec)).slice(0, dec) || "0");
};
const fromUnits = (v, dec) => Number(v) / 10 ** dec;
const short = (a) => (a ? `${a.slice(0, 5)}…${a.slice(-4)}` : "");
const mins = (s) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`);
// same-chain swaps land in one transaction; cross-chain ones are delivered by the bridge

export default function CrossChainPanel({ target, priceUsd = 0, heading = "", sideReq = null, sellOnly = false }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const tChainId = lifiChainId(target.chain);
  // a network with no wallet here (Bitcoin, TRON, Sui): bought and sent to an address the visitor pastes, never sold here
  const paste = PASTE_NET[target.chain] || null;
  const isBtc = target.chain === "bitcoin";
  // SOL itself: bought with an EVM network's coin (ETH, BNB…) into the Solana wallet, sold from it the same way
  const isSolT = target.chain === "solana";
  const tIsEvm = !paste && !isSolT;
  const canSell = tIsEvm || isSolT;

  const [tInfo, setTInfo] = useState(null); // LI.FI token facts of the target coin
  const [nInfo, setNInfo] = useState(null); // native coin of the target chain
  const [chainName, setChainName] = useState("");
  const [side, setSide] = useState(sellOnly ? "sell" : "buy");
  // a coin that failed the safety check: holders can only sell it
  useEffect(() => {
    if (sellOnly && side !== "sell") {
      setSide("sell");
      setPay("native");
      setAmount("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sellOnly]);
  // The bar's Buy / Sell buttons switch the side (selling needs an EVM coin)
  useEffect(() => {
    if (!sideReq?.side || (sideReq.side === "sell" && !canSell) || (sellOnly && sideReq.side === "buy")) return;
    setSide(sideReq.side);
    setAmount("");
    setResult(null);
    setPay(sideReq.side === "buy" ? "sol" : "native");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideReq?.n]);
  const [pay, setPay] = useState("sol"); // buy: sol | native | eth  ·  sell: native | sol
  const [amount, setAmount] = useState("");
  const [evm, setEvm] = useState(null); // { address, provider, name }
  const [evmChoices, setEvmChoices] = useState(null);
  const [btcAddr, setBtcAddr] = useState("");
  const [toEvm, setToEvm] = useState("");
  const [bal, setBal] = useState(null);
  const [routes, setRoutes] = useState(null);
  const [routesAt, setRoutesAt] = useState(0);
  const [quoteErr, setQuoteErr] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [review, setReview] = useState(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null);
  const [success, setSuccess] = useState(null);
  const [transfers, setTransfers] = useState([]);

  useEffect(() => setTransfers(savedXTrades()), []);

  // Approvals given for trades that didn't go through, still open on-chain (checked on load)
  const [openApprovals, setOpenApprovals] = useState([]);
  const checkApprovals = useCallback(async () => {
    const out = [];
    for (const a of savedApprovals()) {
      try {
        const left = await allowanceLeft(a);
        if (left > 0n) out.push({ ...a, left: left.toString() });
        else forgetApproval(a);
      } catch {
        out.push(a); // can't read it right now: keep showing it
      }
    }
    setOpenApprovals(out);
  }, []);
  useEffect(() => {
    checkApprovals();
  }, [checkApprovals]);
  const revoke = async (a) => {
    setResult(null);
    if (!evm) return connectEvm();
    try {
      await cancelApproval({ provider: evm.provider, from: evm.address, approval: a, onStep: setBusy });
      setResult({ ok: true, text: `Approval cancelled: nothing can move your ${a.sym || "coins"} now.` });
    } catch (e) {
      setResult({ ok: false, text: lifiPlain(e) });
    } finally {
      setBusy("");
      checkApprovals();
    }
  };

  // The coin and chain facts
  useEffect(() => {
    let off = false;
    setTInfo(null);
    (async () => {
      try {
        const c = await lifiChain(tChainId);
        if (off) return;
        setChainName(c?.name || target.chain);
        const native = c?.nativeToken || null;
        setNInfo(native);
        const t = await lifiToken(tChainId, target.token);
        if (!off) setTInfo(t);
      } catch {
        if (!off) setQuoteErr("This coin isn't available for cross-chain trading right now.");
      }
    })();
    return () => {
      off = true;
    };
  }, [tChainId, target.token, target.chain]);

  // Pay / receive options
  const payOptions = useMemo(() => {
    // SOL: the other side is an EVM network's own coin (both ways)
    if (isSolT)
      return [
        { key: "base", label: "ETH (Base)", chainId: 8453, token: ZERO, dec: 18, sym: "ETH", w: "evm" },
        { key: "eth", label: "ETH (Ethereum)", chainId: 1, token: ZERO, dec: 18, sym: "ETH", w: "evm" },
        { key: "bnb", label: "BNB", chainId: 56, token: ZERO, dec: 18, sym: "BNB", w: "evm" },
      ];
    if (side === "buy") {
      const o = [{ key: "sol", label: "SOL", chainId: SOL_CHAIN, token: SOL_NATIVE, dec: 9, sym: "SOL", w: "sol" }];
      if (tIsEvm && nInfo && target.token.toLowerCase() !== ZERO) o.push({ key: "native", label: nInfo.symbol, chainId: tChainId, token: ZERO, dec: nInfo.decimals, sym: nInfo.symbol, w: "evm" });
      if (paste) o.push({ key: "eth", label: "ETH (Ethereum)", chainId: 1, token: ZERO, dec: 18, sym: "ETH", w: "evm" });
      return o;
    }
    const o = [{ key: "sol", label: "SOL", chainId: SOL_CHAIN, token: SOL_NATIVE, dec: 9, sym: "SOL", w: "sol" }];
    if (nInfo && target.token.toLowerCase() !== ZERO) o.unshift({ key: "native", label: nInfo.symbol, chainId: tChainId, token: ZERO, dec: nInfo.decimals, sym: nInfo.symbol, w: "evm" });
    return o;
  }, [side, tIsEvm, paste, isSolT, nInfo, target.token, tChainId]);
  const opt = payOptions.find((o) => o.key === pay) || payOptions[0];
  useEffect(() => {
    if (opt && opt.key !== pay) setPay(opt.key);
  }, [opt, pay]);

  const tDec = Number(tInfo?.decimals ?? (paste ? paste.dec : isSolT ? 9 : 18));
  const tSym = tInfo?.symbol || target.symbol;
  // trade direction
  const from = side === "buy" ? opt : { chainId: tChainId, token: target.token, dec: tDec, sym: tSym, w: isSolT ? "sol" : "evm" };
  const to = side === "buy" ? { chainId: tChainId, token: target.token, dec: tDec, sym: tSym } : opt;
  const fromAddress = from?.w === "sol" ? wallet.publicKey?.toBase58() || "" : evm?.address || "";
  const toAddress = (() => {
    if (to?.chainId === SOL_CHAIN) return wallet.publicKey?.toBase58() || "";
    if (paste && side === "buy") return paste.ok(btcAddr) ? btcAddr.trim() : "";
    if (isEvmAddress(toEvm)) return toEvm.trim();
    return evm?.address || "";
  })();
  const inRaw = from ? toUnits(amount, from.dec) : 0n;

  // Wallet balance of what's being paid
  useEffect(() => {
    let off = false;
    setBal(null);
    if (!from || !fromAddress) return undefined;
    (async () => {
      try {
        if (from.w === "sol") {
          const l = await connection.getBalance(wallet.publicKey);
          if (!off) setBal(BigInt(l));
        } else {
          const b = await evmBalance(from.chainId, fromAddress, from.token);
          if (!off) setBal(b);
        }
      } catch {}
    })();
    return () => {
      off = true;
    };
  }, [from?.chainId, from?.token, from?.w, fromAddress, connection, wallet.publicKey, result]);

  // Live routes (debounced), refreshed every 20 s
  const qid = useRef(0);
  const reviewing = useRef(false);
  reviewing.current = Boolean(review);
  const fetchRoutes = useCallback(async () => {
    if (!from || !to || !(inRaw > 0n) || !tInfo) return null;
    return lifiRoutes({
      fromChain: from.chainId,
      toChain: to.chainId,
      fromToken: from.token,
      toToken: to.token,
      fromAmount: inRaw.toString(),
      fromAddress: fromAddress || undefined,
      toAddress: toAddress || undefined,
    });
  }, [from?.chainId, from?.token, to?.chainId, to?.token, inRaw, tInfo, fromAddress, toAddress]);
  useEffect(() => {
    setRoutes(null);
    setQuoteErr("");
    if (!(inRaw > 0n) || !tInfo) return undefined;
    const id = ++qid.current;
    let timer = 0;
    const run = async () => {
      setQuoting(true);
      try {
        const r = await fetchRoutes();
        if (id === qid.current) {
          setRoutes(r);
          setRoutesAt(Date.now());
          setQuoteErr("");
        }
      } catch (e) {
        if (id === qid.current) setQuoteErr(lifiPlain(e));
      } finally {
        if (id === qid.current) setQuoting(false);
      }
      const next = () => {
        if (id !== qid.current) return;
        if (reviewing.current) timer = setTimeout(next, 5000); // an open review asks by itself
        else run();
      };
      if (id === qid.current) timer = setTimeout(next, 20000);
    };
    timer = setTimeout(run, 600);
    return () => {
      clearTimeout(timer);
      qid.current++;
    };
  }, [fetchRoutes, inRaw, tInfo]);

  // An open review: the route and its figures are renewed until the tap; the page's live price runs beside them
  const [live, setLive] = useState(null); // { route, facts, at }
  const [conf, setConf] = useState(null); // { usd }: the live price at the moment of the tap
  const [scam, setScam] = useState(null); // the scam check's verdict on this coin
  useTick(Boolean(review));
  const rn = review?.n || 0;
  const getRef = useRef(null);
  getRef.current = fetchRoutes;
  useEffect(() => {
    if (!rn || busy) return undefined;
    let off = false;
    const run = async () => {
      try {
        const r = await getRef.current();
        if (!off && r?.[0]) setLive({ route: r[0], facts: routeFacts(r[0]), at: Date.now() });
      } catch {}
    };
    const id = setInterval(run, LIVE_MS);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [rn, busy]);
  useEffect(() => {
    if (!rn || !tIsEvm || target.token.toLowerCase() === ZERO) return;
    fetch("/api/coin-safety", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ mint: target.token, chain: target.chain }] }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setScam(Object.values(j?.verdicts || {})[0] || null))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rn]);

  const best = routes?.[0] || null;
  const facts = best ? routeFacts(best) : null;
  const tooMuch = bal != null && inRaw > bal;

  // Delivery tracking of sent trades
  useEffect(() => {
    const pending = transfers.filter((t) => t.status === "PENDING" && Date.now() - t.at < 6 * 3600e3);
    if (!pending.length) return undefined;
    const id = setInterval(async () => {
      for (const t of pending) {
        const s = await lifiStatus({ txHash: t.hash, bridge: t.bridge, fromChain: t.fromChain, toChain: t.toChain });
        if (s?.status === "DONE" || s?.status === "FAILED") {
          const next = { ...t, status: s.status, sub: s.substatusMessage || "", recv: s.receiving?.txLink || "", got: s.receiving?.amount ? fromUnits(s.receiving.amount, t.toDec) : null };
          saveXTrade(next);
          setTransfers(savedXTrades());
        }
      }
    }, 8000);
    return () => clearInterval(id);
  }, [transfers]);

  const connectEvm = async (choice) => {
    try {
      const list = choice ? [choice] : await evmWallets();
      if (!list.length) {
        setResult({ ok: false, text: "No Ethereum-type wallet found. Open this page inside Phantom, Trust Wallet or MetaMask's browser, or install one of them." });
        return;
      }
      if (list.length > 1 && !choice) return setEvmChoices(list);
      const w = list[0];
      const address = await evmConnect(w.provider);
      setEvm({ address, provider: w.provider, name: w.name });
      setEvmChoices(null);
    } catch (e) {
      setResult({ ok: false, text: lifiPlain(e) });
    }
  };

  const openReview = () => {
    setResult(null);
    if (from.w === "sol" && !wallet.publicKey) return setVisible(true);
    if (from.w === "evm" && !evm) return connectEvm();
    if (to.chainId === SOL_CHAIN && !wallet.publicKey) return setVisible(true);
    if (!toAddress) {
      if (paste) return setResult({ ok: false, text: `Enter the ${paste.name} address the ${tSym} should be sent to.` });
      if (!evm) return connectEvm();
    }
    if (!best || !facts) return;
    setAgree(false);
    setConf(null);
    setLive({ route: best, facts, at: routesAt });
    setReview({ moved: "", openUsd: priceUsd, n: Date.now() });
  };

  const confirm = async () => {
    if (!review || !live || busy) return;
    const seen = live.facts; // exactly what was on the screen at the tap
    if (seen.loss != null && seen.loss > 5 && !agree) return;
    setConf({ usd: priceUsd });
    setBusy("Last price check…");
    try {
      const fresh = await fetchRoutes();
      const f = routeFacts(fresh[0]);
      if (f.toAmount * 1000n < seen.toAmount * BigInt(Math.round((100 - MOVE_LIMIT) * 10))) {
        setLive({ route: fresh[0], facts: f, at: Date.now() });
        setReview({ moved: `The price moved ${((1 - Number(f.toAmount) / Number(seen.toAmount)) * 100).toFixed(1)}% against you at the last moment, so your wallet wasn't asked. These are the live figures now; confirm again only if they're fine.`, openUsd: priceUsd, n: Date.now() });
        setConf(null);
        setAgree(false);
        setBusy("");
        return;
      }
      setBusy("Building the transaction…");
      // only a route delivering what was reviewed (within the same 1.5% the price check allows)
      const least = (seen.toAmount * BigInt(Math.round((100 - MOVE_LIMIT) * 10))) / 1000n;
      const { route, step, tx } = await lifiStepTx(fresh, { least });
      let hash;
      if (from.w === "sol") {
        hash = await runSolana({ tx, wallet, connection, onStep: setBusy, inRaw: inRaw.toString(), step });
      } else {
        hash = await runEvm({ provider: evm.provider, from: evm.address, chainId: from.chainId, fromToken: from.token === ZERO ? null : from.token, fromAmount: inRaw.toString(), step, tx, sym: from.sym, dec: from.dec, onStep: setBusy });
      }
      const rf = routeFacts(route);
      const rec = {
        id: hash,
        hash,
        at: Date.now(),
        bridge: step.tool,
        fromChain: from.chainId,
        toChain: to.chainId,
        toDec: to.dec,
        text: `${fmt(fromUnits(inRaw, from.dec))} ${from.sym} → ≈${fmt(fromUnits(rf.toAmount, to.dec))} ${to.sym}`,
        status: rf.crossChain ? "PENDING" : "DONE",
        eta: rf.seconds,
      };
      saveXTrade(rec);
      setTransfers(savedXTrades());
      setReview(null);
      setAmount("");
      setResult({
        ok: true,
        text: rf.crossChain
          ? `Sent. ${rf.via} delivers about ${fmt(fromUnits(rf.toAmount, to.dec))} ${to.sym} to ${short(toAddress)} in about ${mins(rf.seconds)}. Progress is shown below.`
          : `Done: about ${fmt(fromUnits(rf.toAmount, to.dec))} ${to.sym} are in your wallet.`,
        hash,
      });
      const got = `${rf.crossChain ? "≈" : "about "}${fmt(fromUnits(rf.toAmount, to.dec))} ${to.sym}`;
      setSuccess({
        side,
        signature: hash,
        title: rf.crossChain ? (side === "buy" ? "Purchase sent!" : "Sale sent!") : side === "buy" ? "Purchase successful!" : "Sale successful!",
        subtitle: rf.crossChain ? `${got} is on its way to ${short(toAddress)}.` : `${got} is now in your wallet.`,
        lines: [
          ["You paid", `${fmt(fromUnits(inRaw, from.dec))} ${from.sym}`],
          [rf.crossChain ? "You receive" : "You received", got],
          ...(rf.crossChain ? [["Arrives in", `about ${mins(rf.seconds)}`], ["Route", rf.via]] : []),
        ],
        note: rf.crossChain ? "Track it under My cross-chain trades or in My wallet." : "It also shows in your wallet's activity.",
      });
    } catch (e) {
      setResult({ ok: false, text: e?.leftover ? `${lifiPlain(e)} The approval you just gave for this trade is still open; cancel it below.` : lifiPlain(e) });
      setReview(null);
      if (e?.leftover) checkApprovals();
    } finally {
      setBusy("");
    }
  };

  if (!tChainId) return null;
  const needEvm = from?.w === "evm" && !evm;
  const needSol = (from?.w === "sol" || to?.chainId === SOL_CHAIN) && !wallet.publicKey;
  const ready = !!facts && inRaw > 0n && !tooMuch && !!toAddress && !quoting;
  const label = busy
    ? busy
    : needSol
    ? "Connect Solana wallet"
    : needEvm
    ? `Connect ${isSolT || paste ? "Ethereum-type" : chainName || "EVM"} wallet`
    : tooMuch
    ? `Not enough ${from.sym}`
    : !(inRaw > 0n)
    ? "Enter an amount"
    : paste && side === "buy" && !toAddress
    ? `Enter your ${tSym} address`
    : quoting && !facts
    ? "Finding the best route…"
    : `${side === "buy" ? "Buy" : "Sell"} ${tSym}`;
  const canClick = !busy && (needSol || needEvm || ready);

  return (
    <section className="bg-[#06100b] border border-sky-500/40 rounded-2xl p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-[11px] font-black text-sky-200 flex items-center gap-1.5">
          <ArrowRightLeft className="w-3.5 h-3.5" /> {heading || `Trade ${tSym} on ${chainName || target.chain}`}
        </p>
        <span className="text-[9px] text-sky-200/50 font-mono">via LI.FI</span>
      </div>

      {/* Side (set by the green Buy / red Sell bar at the bottom of the coin page) */}
      <div className={`flex items-center justify-between gap-2 px-3 py-2 mb-2 rounded-xl border ${side === "buy" ? "bg-emerald-500/15 border-emerald-500/50" : "bg-red-500/15 border-red-500/50"}`}>
        <span className={`text-xs font-black uppercase tracking-wide ${side === "buy" ? "text-emerald-300" : "text-red-300"}`}>
          {side === "buy" ? "Buy" : "Sell"} {tSym}
        </span>
        <span className="text-[10px] text-emerald-200/50">{canSell ? "Switch with the Buy / Sell bar below" : "Buy only on this network"}</span>
      </div>

      <div className="flex items-center gap-1.5 mb-2 text-[11px] flex-wrap">
        <span className="text-emerald-200/60 font-bold">{side === "buy" ? "Pay with" : "Receive"}</span>
        {payOptions.map((o) => (
          <button key={o.key} type="button" onClick={() => setPay(o.key)} className={`px-2 py-0.5 rounded-md border font-black ${opt?.key === o.key ? "border-sky-400 text-sky-100 bg-sky-500/15" : "border-emerald-900/70 text-emerald-200/60"}`}>
            {o.label}
          </button>
        ))}
      </div>

      <label className="block">
        <div className="flex justify-between text-[10px] text-emerald-200/50 font-bold mb-0.5">
          <span>Amount ({from?.sym})</span>
          <span>Avbl {bal != null ? `${fmt(fromUnits(bal, from.dec))} ${from.sym}` : "—"}</span>
        </div>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
          placeholder="0.0"
          className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none focus:border-sky-400"
        />
      </label>
      <div className="flex gap-1 mt-1.5">
        {(from?.key === "sol" && side === "buy" ? ["0.5", "1", "2", "5"] : null)?.map((v) => (
          <button key={v} type="button" onClick={() => setAmount(v)} className="flex-1 py-1 rounded-md bg-black/30 border border-emerald-900/60 text-[10px] font-black text-emerald-200/70">
            {v} SOL
          </button>
        )) ||
          (bal != null &&
            [25, 50, 75, 100].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  // keep the network fee when paying with the chain's own coin
                  const keep = from.token === ZERO || from.token === SOL_NATIVE ? (from.w === "sol" ? 10000000n : 10n ** BigInt(Math.max(0, from.dec - 3))) : 0n;
                  let v = (bal * BigInt(p)) / 100n;
                  if (p === 100) v = v > keep ? v - keep : 0n;
                  setAmount(String(fromUnits(v, from.dec)));
                }}
                className="flex-1 py-1 rounded-md bg-black/30 border border-emerald-900/60 text-[10px] font-black text-emerald-200/70"
              >
                {p === 100 ? "Max" : `${p}%`}
              </button>
            )))}
      </div>

      {/* Receiving address */}
      {paste && side === "buy" && (
        <div className="mt-2">
          <div className="flex justify-between text-[10px] text-emerald-200/50 font-bold mb-0.5">
            <span>Your {paste.name} address ({tSym} is sent here)</span>
            {isBtc && (
              <button type="button" className="text-sky-300 font-black" onClick={async () => setBtcAddr(await phantomBtcAddress())}>
                From Phantom
              </button>
            )}
          </div>
          <input value={btcAddr} onChange={(e) => setBtcAddr(e.target.value.trim())} placeholder={paste.ph} className="w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-2 text-xs font-mono text-white outline-none focus:border-sky-400" />
          {btcAddr && !paste.ok(btcAddr) && <p className="text-[10px] text-red-300 mt-0.5">That isn&apos;t a valid {paste.name} address.</p>}
          {!isBtc && <p className="text-[10px] text-emerald-200/45 mt-0.5">Copy it from your {paste.name} wallet or your exchange&apos;s {tSym} deposit page ({paste.name} network).</p>}
        </div>
      )}
      {(tIsEvm || isSolT) && to?.chainId !== SOL_CHAIN && (
        <div className="mt-2 text-[10px] text-emerald-200/60">
          {evm ? (
            <p>
              Coins arrive at <b className="text-white font-mono">{short(toEvm && isEvmAddress(toEvm) ? toEvm : evm.address)}</b> on {isSolT ? opt.label : chainName} ({evm.name}).{" "}
              <button type="button" className="text-sky-300 font-black" onClick={() => setToEvm(toEvm ? "" : evm.address)}>
                {toEvm ? "Use my wallet" : "Change"}
              </button>
            </p>
          ) : (
            <button type="button" onClick={() => connectEvm()} className="text-sky-300 font-black">
              Connect your {isSolT ? opt.label : chainName || "EVM"} wallet to receive {isSolT ? opt.sym : tSym}
            </button>
          )}
          {toEvm && <input value={toEvm} onChange={(e) => setToEvm(e.target.value.trim())} placeholder="0x…" className="mt-1 w-full bg-black/40 border border-emerald-900/70 rounded-lg px-3 py-1.5 font-mono text-white outline-none" />}
        </div>
      )}

      {evmChoices && (
        <div className="mt-2 rounded-xl border border-sky-500/40 bg-black/40 p-2">
          <p className="text-[10px] font-black text-sky-200 mb-1">Choose your wallet</p>
          <div className="grid grid-cols-2 gap-1">
            {evmChoices.map((w) => (
              <button key={w.name} type="button" onClick={() => connectEvm(w)} className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#08130e] border border-emerald-900/70 text-[11px] font-bold text-white">
                {w.icon ? <img src={w.icon} alt="" className="w-4 h-4 rounded" /> : <Wallet className="w-4 h-4" />} {w.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Estimate */}
      {facts && (
        <div className="mt-2 rounded-lg bg-black/30 border border-emerald-900/50 p-2 text-[11px] space-y-0.5">
          <Row k="You receive about" v={`${fmt(fromUnits(facts.toAmount, to.dec))} ${to.sym}`} />
          <Row k="At least" v={`${fmt(fromUnits(facts.toAmountMin, to.dec))} ${to.sym}`} />
          <Row k="Value" v={`${usd(facts.fromUsd)} → ${usd(facts.toUsd)}`} />
          <Row k="Fees and network costs" v={usd(facts.feesUsd)} />
          <Row k="Arrives in about" v={mins(facts.seconds)} />
          <Row k="Route" v={facts.via} />
        </div>
      )}
      {quoteErr && <p className="mt-2 text-[11px] text-amber-200 flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> {quoteErr}</p>}

      <button
        type="button"
        disabled={!canClick}
        onClick={openReview}
        className={`mt-2 w-full py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 disabled:opacity-50 ${side === "buy" ? "bg-emerald-500 text-black" : "bg-red-500 text-white"}`}
      >
        {(busy || (quoting && !facts && inRaw > 0n)) && <Loader2 className="w-4 h-4 animate-spin" />} {label}
      </button>
      <p className="mt-1.5 text-[9px] text-emerald-200/40 leading-snug flex gap-1">
        <ShieldCheck className="w-3 h-3 shrink-0" /> From your own wallets; the site never holds funds. Every transaction is test-run before your wallet asks. LI.FI&apos;s 0.25% fee is included{SITE_FEE_ON ? " with CreateCrypto's fee" : ""}.
      </p>

      {result && (
        <div className={`mt-2 rounded-lg p-2 text-[11px] ${result.ok ? "bg-emerald-500/10 border border-emerald-500/40 text-emerald-100" : "bg-red-500/10 border border-red-500/40 text-red-100"}`}>
          {result.ok ? <Check className="inline w-3.5 h-3.5 mr-1" /> : <AlertTriangle className="inline w-3.5 h-3.5 mr-1" />}
          {result.text}
          {result.hash && <p className="font-mono text-[9px] opacity-70 mt-0.5 break-all">{result.hash}</p>}
        </div>
      )}

      {openApprovals.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {openApprovals.map((a) => (
            <div key={`${a.chainId}:${a.token}:${a.spender}:${a.owner}`} className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-2 text-[11px] text-amber-100">
              <p className="flex gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px text-amber-300" />
                <span>
                  Unused approval: LI.FI may still move up to{" "}
                  <b>{a.left ? fmt(fromUnits(BigInt(a.left), Number(a.dec ?? 18))) : fmt(fromUnits(BigInt(a.amount || "0"), Number(a.dec ?? 18)))} {a.sym || "coins"}</b> from {short(a.owner)} (a trade that didn&apos;t go through). Cancel it so nothing can use it.
                </span>
              </p>
              <button type="button" disabled={!!busy} onClick={() => revoke(a)} className="mt-1.5 w-full py-1.5 rounded-lg bg-amber-400 text-black text-[11px] font-black disabled:opacity-50">
                {busy && busy.includes("cancel") ? busy : evm ? "Cancel approval" : "Connect wallet to cancel approval"}
              </button>
            </div>
          ))}
        </div>
      )}

      {transfers.length > 0 && (
        <div className="mt-3">
          <p className="text-[10px] font-black text-emerald-200/60 mb-1">My cross-chain trades</p>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {transfers.slice(0, 8).map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 text-[10px] bg-black/30 rounded-md px-2 py-1">
                <span className="text-white truncate">{t.text}</span>
                <span className={`shrink-0 font-black ${t.status === "DONE" ? "text-emerald-300" : t.status === "FAILED" ? "text-red-300" : "text-amber-200"}`}>
                  {t.status === "DONE" ? "Arrived" : t.status === "FAILED" ? "Refund/failed" : <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> On its way</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <TradeSuccess data={success} onClose={() => setSuccess(null)} />

      {review && live && (() => {
        const f = live.facts;
        const age = Date.now() - live.at;
        const stale = age > OLD_MS && age < 90000;
        const n = fromUnits(side === "buy" ? f.toAmount : inRaw, side === "buy" ? to.dec : from.dec);
        const each = n > 0 ? (side === "buy" ? f.fromUsd : f.toUsd) / n : 0; // what one coin costs or brings, all fees in
        const gap = priceUsd > 0 && each > 0 ? (each / priceUsd - 1) * 100 : null;
        const needTick = f.loss != null && f.loss > 5;
        const checks = [
          priceUsd > 0 ? ["ok", "Live price followed up to your last tap"] : ["warn", "No live price for this coin right now; compare the figures yourself"],
          tIsEvm && target.token.toLowerCase() !== ZERO && side === "buy" ? (scam?.ok ? ["ok", "Passed the scam check (its contract, and a trial buy and sell)"] : scam?.ok === false ? ["bad", scam.why || "It failed the scam check"] : ["wait", "No contract check covers this coin; look at it twice"]) : null,
          [busy ? "run" : "wait", `Test run on ${from.w === "sol" ? "Solana" : chainName || "its network"} right before your wallet opens`],
          from.w === "evm" && from.token !== ZERO ? ["ok", "Your wallet approves this exact amount, never more"] : null,
          f.crossChain ? ["ok", "The delivery is followed until it arrives"] : null,
        ];
        return (
          <div className="fixed inset-0 z-[90] bg-black/70 flex items-end sm:items-center justify-center p-3" onClick={() => !busy && setReview(null)}>
            <div data-review="cross" className="w-full max-w-sm max-h-[calc(100dvh-24px)] overflow-y-auto bg-[#07120d] border border-sky-500/50 rounded-2xl p-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-2">
                <p className="font-black text-white">Review your {side}</p>
                <button type="button" aria-label="Close" onClick={() => !busy && setReview(null)} className="text-emerald-200/60"><X className="w-4 h-4" /></button>
              </div>
              <LivePrice usd={priceUsd} side={side} since={conf?.usd || review.openUsd} sinceText={conf ? "since you confirmed" : "since you opened this"} label={conf ? "Live price while you sign" : `Live price of ${tSym}`} />
              {review.moved && <p className="mb-2 rounded-lg bg-amber-500/10 border border-amber-500/50 p-2 text-[11px] text-amber-200">{review.moved}</p>}
              <div className="space-y-1 text-[12px]">
                {each > 0 && <Row k={`You ${side === "buy" ? "pay" : "get"} per ${tSym}`} v={`${priceWith(fmtPrice, each)}${gap != null ? ` (${Math.abs(gap).toFixed(2)}% ${gap > 0 ? "over" : "under"} live)` : ""}`} />}
                <Row k={side === "buy" ? "You pay" : "You sell"} v={`${fmt(fromUnits(inRaw, from.dec))} ${from.sym}`} />
                <Row k="You receive about" v={`${fmt(fromUnits(f.toAmount, to.dec))} ${to.sym}`} />
                <Row k="At least" v={`${fmt(fromUnits(f.toAmountMin, to.dec))} ${to.sym}`} />
                <Row k="Value" v={`${usd(f.fromUsd)} → ${usd(f.toUsd)}`} />
                <Row k="Fees and network costs" v={usd(f.feesUsd)} />
                <Row k="Sent to" v={`${short(toAddress)} on ${to.chainId === SOL_CHAIN ? "Solana" : isSolT ? opt.label : chainName || (to.chainId === 1 ? "Ethereum" : "")}`} />
                <Row k="Arrives in about" v={mins(f.seconds)} />
                <Row k="Route" v={f.via} />
              </div>
              <RobotChecks list={checks} />
              {needTick && !busy && (
                <label className="mt-3 flex items-start gap-2 text-[11px] text-amber-100">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" />
                  You get {f.loss.toFixed(1)}% less value than you pay (fees, network costs and price impact). I understand.
                </label>
              )}
              <button
                type="button"
                disabled={!!busy || stale || (needTick && !agree)}
                onClick={confirm}
                className={`mt-3 w-full py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 disabled:opacity-50 ${side === "buy" ? "bg-emerald-500 text-black" : "bg-red-500 text-white"}`}
              >
                {(busy || stale) && <Loader2 className="w-4 h-4 shrink-0 animate-spin" />}
                <span className="tabular-nums">{busy || (stale ? "Getting the live price…" : `${side === "buy" ? "Buy" : "Sell"}${each > 0 ? ` at ${priceWith(fmtPrice, each)}` : ""}`)}</span>
              </button>
              <p className="mt-2 text-[10px] text-emerald-200/50 text-center">Route price from {age < 1500 ? "just now" : `${Math.round(age / 1000)} s ago`}. If it gets more than {MOVE_LIMIT}% worse, nothing is signed.</p>
            </div>
          </div>
        );
      })()}
    </section>
  );
}

function Row({ k, v }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-emerald-200/60">{k}</span>
      <span className="text-white font-mono text-right">{v}</span>
    </div>
  );
}

