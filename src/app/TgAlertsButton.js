"use client";

// "Get alerts on Telegram": links this browser's price alerts to the person's Telegram (tgAlerts.js). Shown only while
// the site's bot is switched on. One tap opens Telegram on the bot; "Start" there links it, and this box says so by itself.
import { useEffect, useRef, useState } from "react";
import { Check, Send } from "lucide-react";
import { setTgLink, tgAlertsOn, tgCheck, tgOff, tgStart, tgTest, useTgLink } from "./tgAlerts";

export default function TgAlertsButton({ compact = false }) {
  const link = useTgLink();
  const [on, setOn] = useState(false);
  const [wait, setWait] = useState(null); // { code, url }
  const [msg, setMsg] = useState("");
  const timer = useRef(null);
  useEffect(() => {
    tgAlertsOn().then(setOn);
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
  const box = `rounded-xl border border-sky-400/30 bg-sky-500/[0.07] ${compact ? "p-2" : "p-2.5"} text-[12px]`;

  if (link?.key)
    return (
      <div className={box}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1.5 font-bold text-sky-200">
            <Check className="w-3.5 h-3.5" /> Alerts also go to your Telegram
          </span>
          <button type="button" onClick={async () => setMsg((await tgTest(link.key))?.sent ? "Test sent: check Telegram." : "Couldn't send. Try again later.")} className="text-sky-300 hover:text-white underline-offset-2 hover:underline">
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
        <button type="button" onClick={connect} className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-2 font-black text-[12.5px] text-white transition">
          <Send className="w-3.5 h-3.5" /> Get alerts on Telegram
        </button>
      )}
      <p className="mt-1 text-center text-white/55">{msg || "Even when CreateCrypto is closed. Free."}</p>
    </div>
  );
}
