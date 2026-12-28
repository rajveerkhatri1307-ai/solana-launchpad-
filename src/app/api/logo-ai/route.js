// The AI logo designer (see ../logoAi.js).
// GET                                     what is switched on, and today's counters
// POST { ask, coin, current?, history? }  → { say, logos: [recipe…], by } | { off: true } | { wait: "sentence" }
// POST { paint: true, ask, coin }         → { img, say } (only when the owner switched real AI pictures on)
import INDEX from "../../logo/artIndex.json";
import { artSet } from "../../logo/drafts";
import { cleanRecipe } from "../../logo/vocab";
import { designLogos, hasTextAi, logoAiStatus, mayAsk, mayPaint, paintPicture, pictureAi } from "../logoAi";
import { bodyText } from "../reqBody";
import { visitorIp } from "../visitor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const text = (v, n) => String(v || "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
const json = (d, status = 200) => Response.json(d, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  return json(logoAiStatus());
}

export async function POST(req) {
  const raw = await bodyText(req, 64 * 1024).catch(() => "");
  if (raw.length > 40000) return json({ error: "Too long" }, 413);
  let b;
  try {
    b = JSON.parse(raw);
  } catch {
    return json({ error: "Not readable" }, 400);
  }
  const ask = text(b.ask, 400);
  const coin = { name: text(b.coin?.name, 40), symbol: text(b.coin?.symbol, 12), description: text(b.coin?.description, 240) };
  if (!ask && !coin.name && !coin.symbol) return json({ error: "Say what the logo should show" }, 400);
  const ip = visitorIp(req);
  if (b.paint) {
    if (!pictureAi()) return json({ off: true });
    const wait = mayPaint(ip);
    if (wait) return json({ wait });
    try {
      return json({ img: await paintPicture({ ask, coin }) });
    } catch (e) {
      return json({ wait: e?.status === 400 || e?.status === 429 ? e.message : "The picture AI didn't answer. Please try again." });
    }
  }
  if (!hasTextAi()) return json({ off: true });
  const wait = mayAsk(ip);
  if (wait) return json({ wait });
  const current = b.current ? cleanRecipe(b.current, artSet(INDEX)) : null;
  const history = (Array.isArray(b.history) ? b.history : []).map((h) => text(h, 160)).filter(Boolean).slice(-4);
  try {
    return json(await designLogos({ ask, coin, current, history }));
  } catch {
    return json({ busy: true });
  }
}
