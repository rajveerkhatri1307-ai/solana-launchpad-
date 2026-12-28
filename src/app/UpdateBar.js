"use client";
// "CreateCrypto was updated": a tab left open across a deploy keeps running the code it loaded (sections are preloaded), so it asks
// /api/build every 3 minutes while visible (and when it comes back to the screen) and, when the running build is newer than its own,
// shows a small bar with Refresh. Never reloads by itself: a phone wallet leaves the page while a trade is signed.
import { useEffect, useState } from "react";

const MINE = process.env.NEXT_PUBLIC_BUILD_STAMP || "";

export default function UpdateBar() {
  const [fresh, setFresh] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!MINE) return undefined;
    let last = 0;
    const ask = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      try {
        const j = await fetch("/api/build", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
        if (j?.build && j.build !== MINE && Number(j.build) > Number(MINE)) setFresh(true);
      } catch {}
    };
    const first = setTimeout(ask, 20_000);
    const id = setInterval(ask, 180_000);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener("visibilitychange", ask);
    };
  }, []);
  if (!fresh || hidden) return null;
  return (
    <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-20 sm:bottom-5 z-[90] flex items-center gap-3 rounded-2xl border border-emerald-500/50 bg-[#06140d] px-4 py-2.5 shadow-2xl text-[13px] text-emerald-50 max-w-[92vw]">
      <span className="font-bold">CreateCrypto was updated.</span>
      <button type="button" onClick={() => window.location.reload()} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black">
        Refresh
      </button>
      <button type="button" onClick={() => setHidden(true)} aria-label="Not now" className="text-emerald-200/60 hover:text-white px-1">
        ✕
      </button>
    </div>
  );
}
