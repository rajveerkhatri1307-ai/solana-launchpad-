// A coin's free website name: GET /api/coin-site?mint=<address> -> { slug, path } (path = /<slug>, its short address). slug is
// null for a coin that isn't on CreateCrypto's launch settings (or launched a moment ago and not read yet: /site/<address>
// works for it meanwhile).
import { NextResponse } from "next/server";
import { isAddr } from "../curveData";
import { slugOf, siteStats, siteFor } from "../../site/siteData";
import { siteVerdict, checkStats, testSite } from "../../site/siteCheck";
import { withRpc } from "../solanaRpc";
import { addMeta, metaMore } from "../curveData";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (sp.get("status") === "1") return NextResponse.json({ ...siteStats(), contentCheck: checkStats() }, { headers: { "Cache-Control": "no-store" } });
  // ?test=<any Solana coin>: a dry run of the content check (words + AI on its name, description and logo), nothing kept
  const test = String(sp.get("test") || "").trim();
  if (isAddr(test)) {
    const [m] = await withRpc((connection) => addMeta(connection, [{ mint: test, test: true }]), { skip: ["publicnode"] }).catch(() => [null]);
    if (!m?.symbol) return NextResponse.json({ error: "coin details not readable" }, { status: 404 });
    const c = { mint: test, name: m.name || m.symbol, symbol: m.symbol, description: String(metaMore(test)?.description || ""), image: m.image || "" };
    return NextResponse.json({ coin: { name: c.name, symbol: c.symbol, logo: Boolean(c.image) }, ...(await testSite(c)) }, { headers: { "Cache-Control": "no-store" } });
  }
  const mint = String(sp.get("mint") || "").trim();
  if (!isAddr(mint)) return NextResponse.json({ error: "bad mint" }, { status: 400 });
  const slug = await slugOf(mint).catch(() => null);
  let check = siteVerdict(mint);
  // not checked yet (a coin launched a moment ago): start its content check now, so its site is ready before the first visitor
  if (!check && slug) {
    const c = await Promise.race([siteFor(mint).catch(() => null), new Promise((r) => setTimeout(() => r(null), 9000))]);
    check = c?.check?.v || "wait";
  }
  // check: "ok" = it has a website, "no" = flagged (adult, hateful or violent content: it trades as usual, with no website), "wait" = being checked
  return NextResponse.json({ slug, path: slug ? `/${slug}` : `/site/${mint}`, check: check || null }, { headers: { "Cache-Control": "no-store" } });
}
