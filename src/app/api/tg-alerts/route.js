import { bodyJson } from "../reqBody";
import { tooMany } from "../visitor";
import { botName, checkCode, newCode, startTgAlerts, sync, testMessage, tgAlertStats, unlink } from "../tgAlerts";

// Price alerts on Telegram (api/tgAlerts.js). GET: is it on, the bot's name; ?status=1 counters.
// POST { op: "link", cur } → a t.me link; { op: "check", code } → the browser's key once "Start" was tapped;
// { op: "sync", key, cur, alerts } → kept on the server, answers { fired, raised }; { op: "test" | "off", key }.
export const dynamic = "force-dynamic";
const no = { "Cache-Control": "no-store" };

export async function GET(req) {
  const u = new URL(req.url);
  if (u.searchParams.get("status")) return Response.json(tgAlertStats(), { headers: no });
  const bot = await botName();
  return Response.json({ on: Boolean(bot), bot }, { headers: { "Cache-Control": "public, max-age=300" } });
}

export async function POST(req) {
  startTgAlerts();
  let b;
  try {
    b = await bodyJson(req, 64 * 1024);
  } catch {
    return Response.json({ error: "bad request" }, { status: 400, headers: no });
  }
  const op = String(b?.op || "");
  const key = typeof b?.key === "string" && b.key.length <= 64 ? b.key : "";
  if (op === "link") {
    const lim = tooMany(req, "tgalert-link", 10, 3600e3);
    if (lim) return lim;
    const r = await newCode(String(b.cur || ""));
    return Response.json(r || { error: "Telegram alerts aren't switched on yet." }, { status: r ? 200 : 503, headers: no });
  }
  if (op === "check") {
    const lim = tooMany(req, "tgalert-check", 90);
    if (lim) return lim;
    return Response.json(checkCode(b.code), { headers: no });
  }
  if (!key) return Response.json({ linked: false }, { headers: no });
  if (op === "sync") {
    const lim = tooMany(req, "tgalert-sync", 30);
    if (lim) return lim;
    return Response.json(await sync(key, String(b.cur || ""), b.alerts), { headers: no });
  }
  if (op === "test") {
    const lim = tooMany(req, "tgalert-test", 5, 3600e3);
    if (lim) return lim;
    return Response.json({ sent: await testMessage(key) }, { headers: no });
  }
  if (op === "off") return Response.json({ off: await unlink(key) }, { headers: no });
  return Response.json({ error: "unknown op" }, { status: 400, headers: no });
}
