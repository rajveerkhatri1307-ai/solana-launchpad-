// The launch form's one-tap Telegram group (api/tgGroups.js): POST { name, symbol, about, logo } -> a setup code and the t.me link,
// POST { code, mint } after the launch, GET ?code= -> how far the bot got, GET ?status=1 -> whether it is switched on.
import { NextResponse } from "next/server";
import { newGroupJob, groupJob, groupLaunched, tgGroupsOn, tgGroupStats } from "../tgGroups";
import { bodyJson } from "../reqBody";
import { visitorIp } from "../visitor";

export const dynamic = "force-dynamic";
const json = (b, s = 200) => NextResponse.json(b, { status: s, headers: { "Cache-Control": "no-store" } });

export async function GET(req) {
  const q = new URL(req.url).searchParams;
  if (q.get("status")) return json(tgGroupStats());
  const j = groupJob(q.get("code"));
  return j ? json(j) : json({ error: "unknown code" }, 404);
}

export async function POST(req) {
  if (!tgGroupsOn()) return json({ error: "Telegram groups aren't switched on yet." }, 503);
  let b = {};
  try {
    b = await bodyJson(req, 7 * 1024 * 1024);
  } catch {}
  if (b.code && b.mint) return json({ ok: await groupLaunched(b.code, b.mint) });
  const ip = visitorIp(req);
  try {
    const r = await newGroupJob({ name: b.name, symbol: b.symbol, about: b.about, logo: typeof b.logo === "string" ? b.logo.slice(0, 6e6) : "", ip });
    return r.error ? json(r, 400) : json(r);
  } catch (e) {
    return json({ error: "Telegram didn't answer. Try again in a minute." }, 502);
  }
}
