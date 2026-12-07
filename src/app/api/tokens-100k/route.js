import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let SERVER_CACHE = null;
let SERVER_CACHE_TS = 0;

export async function GET() {
  if (SERVER_CACHE && Date.now() - SERVER_CACHE_TS < 3600 * 1000) {
    return NextResponse.json({ tokens: SERVER_CACHE });
  }

  const urls = [
    "https://" + ["lite-api", "jup", "ag"].join(".") + "/tokens/v1/all",
    "https://" + ["token", "jup", "ag"].join(".") + "/all",
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) continue;
      const list = await res.json();
      if (!Array.isArray(list) || list.length === 0) continue;

      const compact = [];
      for (let i = 0; i < list.length && compact.length < 102000; i++) {
        const t = list[i];
        const a = t?.address || "";
        const s = (t?.symbol || "").trim();
        const n = (t?.name || s).trim();
        if (a.length >= 32 && s && n) {
          compact.push([a, n.slice(0, 26), s.slice(0, 12), t.logoURI || ""]);
        }
      }

      if (compact.length > 0) {
        SERVER_CACHE = compact;
        SERVER_CACHE_TS = Date.now();
        return NextResponse.json({ tokens: compact });
      }
    } catch {}
  }

  return NextResponse.json({ tokens: [] });
}
