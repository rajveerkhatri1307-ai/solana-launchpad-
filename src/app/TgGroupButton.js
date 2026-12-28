"use client";
// "Make my Telegram group" in the launch form (api/tgGroups.js): one tap opens Telegram on the site's bot with the rights it needs;
// the creator picks their coin's group and taps Add; the bot names the group, sets the logo, pins a welcome post and sends back
// the invite link, which fills the form's Telegram field. While the bot isn't set up on the server the card shows, switched off.
import { useEffect, useRef, useState } from "react";
import { Send, Check, Loader2 } from "lucide-react";

let statusJob = null;
const botOn = () => (statusJob ||= fetch("/api/tg-group?status=1").then((r) => (r.ok ? r.json() : null)).catch(() => null));

export default function TgGroupButton({ name, symbol, about, logo, onLink, onCode }) {
  const [on, setOn] = useState(null); // null = asking the server
  const [code, setCode] = useState("");
  const [link, setLink] = useState("");
  const [job, setJob] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const done = useRef(false);

  useEffect(() => {
    botOn().then((s) => setOn(Boolean(s?.on)));
  }, []);

  // follow the bot's work every 3 s until the group is ready (or 20 min)
  useEffect(() => {
    if (!code) return undefined;
    const t0 = Date.now();
    const id = setInterval(async () => {
      if (Date.now() - t0 > 20 * 60000) return clearInterval(id);
      const j = await fetch(`/api/tg-group?code=${encodeURIComponent(code)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!j) return;
      setJob(j);
      if (j.state === "done" && j.invite && !done.current) {
        done.current = true;
        onLink?.(j.invite);
        clearInterval(id);
      }
    }, 3000);
    return () => clearInterval(id);
  }, [code, onLink]);


  const start = async () => {
    setErr("");
    if (!name.trim() || !symbol.trim()) return setErr("Fill in the coin's name and ticker first.");
    // the window opens inside the tap (phones block a window opened after a wait), then goes to Telegram
    const w = window.open("", "_blank");
    setBusy(true);
    try {
      const r = await fetch("/api/tg-group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, symbol, about, logo: /^data:image\//.test(logo || "") || /^https:\/\//.test(logo || "") ? logo : "" }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.link) {
        w?.close();
        setErr(j.error || "Couldn't reach Telegram. Try again in a minute.");
        return;
      }
      done.current = false;
      setCode(j.code);
      setLink(j.link);
      setJob({ state: "wait" });
      onCode?.(j.code);
      if (w) w.location.href = j.link;
      else window.location.href = j.link;
    } finally {
      setBusy(false);
    }
  };

  const state = job?.state;
  return (
    <div className="-mt-1 rounded-lg border border-sky-500/30 bg-sky-500/5 p-2.5 text-[11px] text-sky-100/85 space-y-1.5">
      {state === "done" ? (
        <p className="flex items-center gap-1.5 font-bold text-emerald-300">
          <Check className="w-3.5 h-3.5" /> Telegram group ready: {job.title || "your group"}. Its invite link is in the Telegram box above, and the coin's address will be pinned there at launch.
        </p>
      ) : (
        <>
          <button
            type="button"
            onClick={start}
            disabled={busy || !on}
            className="w-full sm:w-auto sm:px-4 flex items-center justify-center gap-1.5 rounded-lg bg-[#229ED9] hover:bg-[#1b8cc2] text-white font-black py-2 text-[12px] disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {code ? "Open Telegram again" : "Make my Telegram group"}
          </button>
          {on === false && (
            <p className="text-amber-200/90">
              One-tap Telegram groups are being switched on. Until then, make a group in Telegram and paste its invite link in the Telegram box above.
            </p>
          )}
          {!code && on !== false && (
            <p className="text-sky-100/60">
              Telegram opens: pick the group for your coin (make an empty one in Telegram first if you have none) and tap Add. Our bot then names it,
              sets your logo, pins a welcome post and puts its invite link here.
            </p>
          )}
          {code && state !== "need" && (
            <p className="flex items-center gap-1.5 text-sky-100/75">
              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
              {state === "working" ? "Setting up your group…" : "Waiting for you to add the bot to your group in Telegram…"}
              {link && (
                <a href={link} target="_blank" rel="noopener noreferrer" className="underline ml-auto shrink-0">
                  Open
                </a>
              )}
            </p>
          )}
          {state === "need" && (
            <p className="text-amber-200">
              The bot is in your group but needs these admin rights: {(job.need || []).join(", ")}. Give them in the group's settings, then send /setup in the group.
            </p>
          )}
          {state === "failed" && <p className="text-red-300">Telegram didn't let the bot finish. Check it's an admin of the group, then send /setup in the group.</p>}
        </>
      )}
      {err && <p className="text-red-300">{err}</p>}
    </div>
  );
}
