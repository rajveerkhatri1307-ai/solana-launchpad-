"use client";

// The Futures money robot: follows every deposit, withdrawal and bridge by itself and shows the one next tap.
//  - deposit sent -> watches the Lighter account until the USDC is credited (~15-20 min)
//  - withdrawal sent -> watches the wallet on Ethereum until it arrives (~27 min), then offers "Move to Base"
//  - Move to Base (Circle's free USDC bridge, cctp.js) -> waits for Circle (~15-19 min), then "Finish on Base"
// The visitor signs each step in their own wallet and pays the networks' own fees; the site holds nothing and
// charges nothing. State is kept on this device (pr_lt_flow_v1 / pr_cctp_v1), so it carries on after a refresh.
import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Check, ArrowRight, X, ShieldAlert } from "lucide-react";
import { ethUsdc, ethBalance, bridgeToBase, bridgeStatus, finishOnBase, savedBridges, dropBridge, MIN_BRIDGE } from "./cctp";

const FKEY = (o) => "pr_lt_flow_v1:" + String(o).toLowerCase();
function readFlow(o) {
  try {
    return JSON.parse(localStorage.getItem(FKEY(o)) || "{}");
  } catch {
    return {};
  }
}
function writeFlow(o, f) {
  try {
    localStorage.setItem(FKEY(o), JSON.stringify(f));
  } catch {}
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("pr:lt-flow"));
}
export function noteDeposit(owner, amount, collateralBefore) {
  writeFlow(owner, { ...readFlow(owner), dep: { amount, at: Date.now(), before: collateralBefore } });
}
export function noteWithdraw(owner, amount, ethBefore, fast = false, to = "") {
  writeFlow(owner, { ...readFlow(owner), wd: { amount, at: Date.now(), ethBefore, fast, to } });
}

const mins = (ms) => Math.max(0, Math.round(ms / 60000));
const plain = (e) => {
  const m = [e?.data?.message, e?.error?.message, e?.message].filter(Boolean).join(" ") || String(e || "");
  if (e?.code === 4001 || /reject|denied|cancel/i.test(m)) return "You cancelled in your wallet.";
  if (/insufficient funds|gas required exceeds|exceeds balance/i.test(m)) return "Not enough ETH for the network fee. Keep a little ETH on this network (MetaMask may let you pay it in USDC).";
  return m.slice(0, 160) || "Something went wrong. Try again.";
};

export default function FuturesMoney({ wallet, collateral }) {
  const owner = wallet?.user;
  const [flow, setFlow] = useState({});
  const [bridges, setBridges] = useState([]);
  const [ethUsd, setEthUsd] = useState(null); // USDC on Ethereum
  const [ethGas, setEthGas] = useState(null); // ETH on Ethereum
  const [ready, setReady] = useState({}); // hash -> { message, attestation }
  const [busy, setBusy] = useState("");
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [, tick] = useState(0);

  const reload = useCallback(() => {
    if (!owner) return;
    setFlow(readFlow(owner));
    setBridges(savedBridges(owner));
  }, [owner]);
  useEffect(() => {
    reload();
    const on = () => reload();
    window.addEventListener("pr:lt-flow", on);
    const id = setInterval(() => tick((n) => n + 1), 30000);
    return () => {
      window.removeEventListener("pr:lt-flow", on);
      clearInterval(id);
    };
  }, [reload]);

  // deposit credited? (collateral rose by ~the amount) — collateral isn't moved by P&L
  useEffect(() => {
    const d = flow.dep;
    if (!owner || !d || d.done) return;
    if (collateral != null && d.before != null && collateral >= d.before + d.amount * 0.95) writeFlow(owner, { ...flow, dep: { ...d, done: Date.now() } });
  }, [collateral, flow, owner]);

  // USDC and ETH on Ethereum: after a withdrawal (every 30 s) or once a minute
  const wd = flow.wd;
  useEffect(() => {
    if (!owner) return;
    let dead = false;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      ethUsdc(owner)
        .then((b) => {
          if (dead) return;
          setEthUsd(b);
          const w = readFlow(owner).wd;
          if (w && !w.done && !w.to && (w.ethBefore == null ? b >= w.amount * 0.99 : b >= w.ethBefore + w.amount * 0.99)) writeFlow(owner, { ...readFlow(owner), wd: { ...w, done: Date.now() } });
        })
        .catch(() => {});
      ethBalance(1, owner).then((g) => !dead && setEthGas(g)).catch(() => {});
    };
    check();
    const id = setInterval(check, wd && !wd.done ? 30000 : 60000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [owner, wd]);

  // Circle's attestation for bridges in flight
  const waiting = bridges.filter((b) => b.stage === "attesting" && !ready[b.hash]);
  useEffect(() => {
    if (!waiting.length) return;
    let dead = false;
    const check = () =>
      waiting.forEach((b) =>
        bridgeStatus(b.hash)
          .then((s) => !dead && s?.status === "complete" && setReady((r) => ({ ...r, [b.hash]: { message: s.message, attestation: s.attestation } })))
          .catch(() => {})
      );
    check();
    const id = setInterval(check, 20000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [waiting.map((b) => b.hash).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (label, f) => {
    setBusy(label);
    setErr("");
    setStep("");
    try {
      await f();
      reload();
    } catch (e) {
      setErr(plain(e));
    } finally {
      setBusy("");
      setStep("");
    }
  };
  const moveToBase = (amount) =>
    act("bridge", async () => {
      await bridgeToBase({ provider: wallet.provider, from: owner, amount, onStep: setStep });
      const f = readFlow(owner);
      if (f.wd) writeFlow(owner, { ...f, wd: undefined });
      setEthUsd(await ethUsdc(owner).catch(() => null));
    });
  const finish = (b) => act("finish:" + b.hash, () => finishOnBase({ provider: wallet.provider, from: owner, hash: b.hash, ...ready[b.hash], onStep: setStep }));
  const clear = (k) => writeFlow(owner, { ...readFlow(owner), [k]: undefined });

  if (!owner) return null;
  const now = Date.now();
  const rows = [];
  const dep = flow.dep;
  if (dep) {
    rows.push(
      dep.done ? (
        <Row key="dep" ok text={`${dep.amount} USDC arrived in your Futures account.`} onClose={() => clear("dep")} />
      ) : (
        <Row key="dep" text={`Deposit of ${dep.amount} USDC on its way · ${mins(now - dep.at)} min so far (usually 15-20 min).`} sub={now - dep.at > 3600e3 ? "Taking longer than usual: check the Deposits & withdrawals tab." : ""} spin onClose={() => clear("dep")} />
      )
    );
  }
  if (wd && !wd.done && wd.to) {
    // sent straight to the user's exchange: it never reaches this wallet, so it just reminds them where to look (gone after an hour)
    if (now - wd.at < 3600000) rows.push(<Row key="wd" text={`${wd.amount} USDC sent to your exchange address ${wd.to.slice(0, 6)}…${wd.to.slice(-4)} (USDC from Lighter's fast-withdrawal pool, on Ethereum or Arbitrum) · ${mins(now - wd.at)} min ago. Fast withdrawals usually reach the exchange within minutes; check your exchange's deposit history.`} onClose={() => clear("wd")} />);
  } else if (wd && !wd.done) {
    rows.push(<Row key="wd" text={`Withdrawal of ${wd.amount} USDC on its way to your wallet on Ethereum · ${mins(now - wd.at)} min so far (${wd.fast ? "fast withdrawal: usually a few minutes" : "about 27 min"}).`} spin onClose={() => clear("wd")} />);
  }
  for (const b of bridges) {
    if (b.stage === "done") {
      rows.push(<Row key={b.hash} ok text={`${b.amount} USDC is now on Base in your wallet. Ready to sell for rupees (UPI partner or exchange, Base network).`} onClose={() => dropBridge(owner, b.hash) || reload()} />);
    } else if (ready[b.hash]) {
      rows.push(
        <Row key={b.hash} text={`${b.amount} USDC is ready on Base. One last signature to receive it (Base network fee, a few paise).`}>
          <Btn busy={busy === "finish:" + b.hash} onClick={() => finish(b)}>Finish on Base</Btn>
        </Row>
      );
    } else if (b.stage === "attesting") {
      rows.push(<Row key={b.hash} spin text={`Moving ${b.amount} USDC to Base · ${mins(now - b.at)} min so far (Circle's bridge, about 15-19 min). You can leave this page; it carries on.`} />);
    } else {
      rows.push(<Row key={b.hash} text={`A move of ${b.amount} USDC to Base was sent. Waiting for Ethereum to confirm.`} spin onClose={() => dropBridge(owner, b.hash) || reload()} />);
    }
  }
  const onEth = ethUsd != null && ethUsd >= MIN_BRIDGE ? Math.floor(ethUsd * 1e6) / 1e6 : 0;
  if (onEth && !bridges.some((b) => b.stage === "sent")) {
    rows.push(
      <Row key="eth" text={`${onEth.toFixed(2)} USDC is in your wallet on Ethereum (where Futures withdrawals arrive). Move it to Base to sell it for rupees or deposit again (Circle's bridge, no bridge fee, about ₹3-5 network fee), or send it from your wallet straight to an Indian exchange that accepts USDC on Ethereum (about ₹1).`} sub={ethGas === 0 ? "You need a little ETH on Ethereum for the network fee (MetaMask may let you pay it in USDC)." : ""}>
        <Btn busy={busy === "bridge"} onClick={() => moveToBase(onEth)}>Move to Base <ArrowRight className="w-3.5 h-3.5" /></Btn>
      </Row>
    );
  }
  if (!rows.length && !err) return null;
  return (
    <div className="space-y-1.5">
      {rows}
      {busy && step && <p className="text-[11px] text-emerald-200/70 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {step}</p>}
      {err && (
        <p className="text-[11.5px] font-bold text-red-300 flex items-start gap-1.5">
          <ShieldAlert className="w-4 h-4 shrink-0" /> {err}
        </p>
      )}
    </div>
  );
}

function Row({ text, sub, ok, spin, onClose, children }) {
  return (
    <div className={`rounded-xl border p-2.5 text-[11.5px] ${ok ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-100" : "border-emerald-900/70 bg-black/30 text-emerald-100/85"}`}>
      <div className="flex items-start gap-2">
        {ok ? <Check className="w-4 h-4 shrink-0 text-emerald-300" /> : spin ? <Loader2 className="w-4 h-4 shrink-0 animate-spin text-emerald-300" /> : <ArrowRight className="w-4 h-4 shrink-0 text-emerald-300" />}
        <span className="flex-1">{text}</span>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Hide" className="text-emerald-200/40 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {sub && <p className="mt-1 ml-6 text-[11px] text-yellow-300/90">{sub}</p>}
      {children && <div className="mt-2 ml-6">{children}</div>}
    </div>
  );
}

function Btn({ busy, onClick, children }) {
  return (
    <button type="button" disabled={busy} onClick={onClick} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black text-[12px] font-black inline-flex items-center gap-1.5 disabled:opacity-50">
      {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {children}
    </button>
  );
}
