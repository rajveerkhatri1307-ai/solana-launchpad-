// Chart Lab's AI (see ../labAi.js).
// GET                                        what is on, and today's counters
// POST { ask, chart, history?, lang? }       → { say, actions, by } | { off } | { wait: "sentence" } | { busy }
// POST { why: { name, sym, t0, t1, facts } } → { say, news, by } | the same
import { editChart, explainMove, labAiOn, labAiStatus, mayAsk } from "../labAi";
import { bodyText } from "../reqBody";
import { visitorIp } from "../visitor";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

const text = (v, n) => String(v || "").replace(/[\u0000-\u0009\u000b-\u001f]+/g, " ").trim().slice(0, n);
const json = (d, status = 200) => Response.json(d, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  return json(labAiStatus());
}
export async function POST(req) {
  const raw = await bodyText(req, 32 * 1024).catch(() => "");
  if (raw.length > 14000) return json({ error: "Too long" }, 413);
  let b;
  try {
    b = JSON.parse(raw);
  } catch {
    return json({ error: "Not readable" }, 400);
  }
  if (!labAiOn()) return json({ off: true });
  const ip = visitorIp(req);
  const lang = ["en", "hi", "hg"].includes(b.lang) ? b.lang : "en";
  const w = b.why;
  if (w) {
    const t0 = Math.floor(Number(w.t0));
    const now = Date.now() / 1000;
    if (!(t0 > 1.2e9 && t0 < now + 3600) || !text(w.name, 60) || !text(w.facts, 1500)) return json({ error: "Say which moment" }, 400);
    const wait = mayAsk(ip);
    if (wait) return json({ wait });
    try {
      return json(await explainMove({ name: text(w.name, 60), sym: text(w.sym, 16), t0, t1: Math.min(Math.max(t0, Math.floor(Number(w.t1)) || t0), t0 + 14 * 86400), facts: text(w.facts, 1500), lang, small: Boolean(w.small) }));
    } catch {
      return json({ busy: true });
    }
  }
  const ask = text(b.ask, 400);
  const chart = text(b.chart, 9000);
  if (!ask || !chart) return json({ error: "Say what to do" }, 400);
  const wait = mayAsk(ip);
  if (wait) return json({ wait });
  try {
    return json(await editChart({ ask, chart, history: (Array.isArray(b.history) ? b.history : []).map((h) => text(h, 160)).filter(Boolean).slice(-4), lang }));
  } catch {
    return json({ busy: true });
  }
}
