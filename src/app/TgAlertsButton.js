"use client";

// Where price alerts reach the person when CreateCrypto is closed: this device's own notifications (asks the browser's
// permission, Web Push) and, while the site's bot is switched on, Telegram. tgAlerts.js does the work.
import { useEffect, useRef, useState } from "react";
import { BellRing, Check, Send } from "lucide-react";
import { disablePush, enablePush, pushSupport, serverInfo, setTgLink, tgCheck, tgOff, tgStart, tgTest, usePushLink, useTgLink } from "./tgAlerts";

function Device({ compact }) {
  const link = usePushLink();
  const [sup, setSup] = useState("no");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => setSup(pushSupport()), []);
  if (sup === "no") return null;
  const box = `rounded-xl border border-emerald-400/30 bg-emerald-500/[0.07] ${compact ? "p-2" : "p-2.5"} text-[12px]`;
  if (sup === "ios")
    return (
      <div className={box}>
        <p className="flex items-start gap-1.5 text-emerald-100/85">
          <BellRing className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-300" />
          <span>
            Alerts on this iPhone: tap <b>Share</b>, then <b>Add to Home Screen</b>, open CreateCrypto from there and turn them on.
          </span>
        </p>
      </div>
    );
  if (link?.key)
    return (
      <div className={box}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1.5 font-bold text-emerald-200">
            <Check className="w-3.5 h-3.5" /> Alerts on this device are on
          </span>
          <button type="button" onClick={async () => setMsg((await tgTest(link.key))?.sent ? "Test sent: it should pop up in a few seconds." : "Couldn't send. Try again later.")} className="text-emerald-300 hover:text-white">
            Send a test
          </button>
          <button type="button" onClick={async () => (await disablePush(), setMsg("Alerts on this device are off."))} className="text-white/50 hover:text-white">
            Turn off
          </button>
        </div>
        {msg && <p className="mt-1 text-white/60">{msg}</p>}
      </div>
    );
  const turnOn = async () => {
    setBusy(true);
    setMsg("");
    const r = await enablePush();
    setBusy(false);
    if (r === "on") setMsg("On. Your alerts now pop up on this device, even with CreateCrypto closed.");
    else if (r === "denied") setMsg("Notifications are blocked for this site. Allow them in your browser's site settings, then tap again.");
    else setMsg("Couldn't turn them on in this browser. Try again in a minute.");
  };
  return (
    <div className={box}>
      <button type="button" onClick={turnOn} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 px-3 py-2 font-black text-[12.5px] text-black transition">
        <BellRing className="w-3.5 h-3.5" /> {busy ? "Turning on…" : "Notify me on this device"}
      </button>
      <p className="mt-1 text-center text-white/55">{msg || "Even when CreateCrypto is closed. Your browser asks you once. Free."}</p>
    </div>
  );
}

function Telegram({ compact }) {
  const link = useTgLink();
  const [on, setOn] = useState(false);
  const [wait, setWait] = useState(null); // { code, url }
  const [msg, setMsg] = useState("");
  const timer = useRef(null);
  useEffect(() => {
    serverInfo().then((i) => setOn(Boolean(i?.on)));
  }, []);
  useEffect(() => {
    if (!wait?.code) return undefined;
    const t0 = Date.now();
    timer.current = setInterval(async () => {
      const r = await tgCheck(wait.code);
      if (r?.linked && r.key) {
        setTgLink({ key: r.key, at: Date.now() });
        setWait(null);
        setMsg("Connected. Your alerts now also come to Telegram.");
      } else if (r?.gone || Date.now() - t0 > 15 * 60e3) {
        setWait(null);
        setMsg("The link ran out. Tap again to connect.");
      }
    }, 2000);
    return () => clearInterval(timer.current);
  }, [wait?.code]);
  if (!on) return null;
  const box = `rounded-xl border border-sky-400/30 bg-sky-500/[0.07] ${compact ? "p-2" : "p-2.5"} text-[12px]`;
  const connect = async () => {
    setMsg("");
    // the window opens inside the tap (phones block one opened later), then goes to Telegram once the link is here
    const w = window.open("", "_blank");
    const r = await tgStart();
    if (!r?.url) {
      w?.close();
      return setMsg(r?.error || "Couldn't reach Telegram. Try again in a minute.");
    }
    if (w) w.location.href = r.url;
    setWait(r);
  };
  if (link?.key)
    return (
      <div className={box}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1.5 font-bold text-sky-200">
            <Check className="w-3.5 h-3.5" /> Alerts also go to your Telegram
          </span>
          <button type="button" onClick={async () => setMsg((await tgTest(link.key))?.sent ? "Test sent: check Telegram." : "Couldn't send. Try again later.")} className="text-sky-300 hover:text-white">
            Send a test
          </button>
          <button type="button" onClick={async () => (await tgOff(link.key), setTgLink(null), setMsg("Telegram alerts are off."))} className="text-white/50 hover:text-white">
            Turn off
          </button>
        </div>
        {msg && <p className="mt-1 text-white/60">{msg}</p>}
      </div>
    );
  return (
    <div className={box}>
      {wait ? (
        <p className="text-sky-100/90">
          Tap <b>Start</b> in Telegram to finish.{" "}
          <a href={wait.url} target="_blank" rel="noopener noreferrer" className="font-bold text-sky-300 hover:text-white">
            Open Telegram again
          </a>
        </p>
      ) : (
        <button type="button" onClick={connect} className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-400/50 hover:bg-sky-500/20 px-3 py-1.5 font-bold text-[12px] text-sky-200 transition">
          <Send className="w-3.5 h-3.5" /> Or get them on Telegram
        </button>
      )}
      {msg && <p className="mt-1 text-center text-white/55">{msg}</p>}
    </div>
  );
}

export default function TgAlertsButton({ compact = false }) {
  return (
    <div className="space-y-1.5">
      <Device compact={compact} />
      <Telegram compact={compact} />
    </div>
  );
}
