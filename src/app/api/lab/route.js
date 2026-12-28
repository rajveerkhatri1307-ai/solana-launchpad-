// Chart Lab's searches through every big coin's daily history (see ../labBrain.js).
// POST { kind: "twins", id, closes }   days shaped like this coin's last ones, and what followed
// POST { kind: "test", s }             one strategy on every coin
// GET                                  counters
import { cleanStrategy } from "../../lab/actions";
import { mayCount } from "../jsonAi";
import { labBrainStatus, testEverywhere, twins } from "../labBrain";
import { bodyText } from "../reqBody";
import { visitorIp } from "../visitor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const IPS = (globalThis.__prLabIps ||= new Map());
const json = (d, status = 200) => Response.json(d, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  return json(labBrainStatus());
}
export async function POST(req) {
  const raw = await bodyText(req, 16 * 1024).catch(() => "");
  let b = null;
  try {
    b = raw.length < 8000 ? JSON.parse(raw) : null;
  } catch {}
  if (!b) return json({ error: "Not readable" }, 400);
  const ip = visitorIp(req);
  try {
    if (b.kind === "twins") {
      const closes = (Array.isArray(b.closes) ? b.closes : []).map(Number);
      if (closes.length < 15 || closes.length > 120 || closes.some((v) => !(v > 0) || !Number.isFinite(v))) return json({ error: "Needs 15 to 120 daily closes" }, 400);
      if (!mayCount(IPS, ip, 60)) return json({ error: "That was a lot of searches. Please wait a little." }, 429);
      return json(await twins(/^[a-z0-9_.-]{1,31}$/i.test(b.id) ? b.id : "", closes));
    }
    if (b.kind === "test") {
      const s = cleanStrategy(b.s);
      if (!s) return json({ error: "Add at least one rule to get in" }, 400);
      if (!mayCount(IPS, ip, 60)) return json({ error: "That was a lot of tests. Please wait a little." }, 429);
      return json(await testEverywhere({ ...s, fee: Math.min(5, Math.max(0, Number(b.s.fee) || 0)) }));
    }
  } catch (e) {
    return json({ error: e?.say ? e.message : "The search failed. Please try again." }, 503);
  }
  return json({ error: "Unknown search" }, 400);
}
