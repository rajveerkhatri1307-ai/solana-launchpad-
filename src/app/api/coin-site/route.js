// A coin's free website name: GET /api/coin-site?mint=<address> -> { slug, path } (path = /<slug>, its short address). slug is
// null for a coin that isn't on CreateCrypto's launch settings (or launched a moment ago and not read yet: /site/<address>
// works for it meanwhile).
import { NextResponse } from "next/server";
import { isAddr } from "../curveData";
import { slugOf, siteStats } from "../../site/siteData";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (sp.get("status") === "1") return NextResponse.json(siteStats(), { headers: { "Cache-Control": "no-store" } });
  const mint = String(sp.get("mint") || "").trim();
  if (!isAddr(mint)) return NextResponse.json({ error: "bad mint" }, { status: 400 });
  const slug = await slugOf(mint).catch(() => null);
  return NextResponse.json({ slug, path: slug ? `/${slug}` : `/site/${mint}` }, { headers: { "Cache-Control": "no-store" } });
}
