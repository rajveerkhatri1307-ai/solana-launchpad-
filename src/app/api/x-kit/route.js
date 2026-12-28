// The launch form's AI X kit (see ../xKit.js). The kit never creates or signs in to an X account: the creator signs up themselves.
// GET                                   what is on, and today's counters
// POST { name, sym, about?, lang?, mint? } → { bio, posts, by } | { off } | { wait: "sentence" } | { busy }
import { mayAskXKit, writeXKit, xKitOn, xKitStatus } from "../xKit";
import { bodyText } from "../reqBody";
import { visitorIp } from "../visitor";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const text = (v, n) => String(v || "").replace(/[\u0000-\u0009\u000b-\u001f]+/g, " ").trim().slice(0, n);
const json = (d, status = 200) => Response.json(d, { status, headers: { "Cache-Control": "no-store" } });
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET() {
  return json(xKitStatus());
}

export async function POST(req) {
  const raw = await bodyText(req, 8 * 1024).catch(() => "");
  if (raw.length > 4000) return json({ error: "Too long" }, 413);
  let b;
  try {
    b = JSON.parse(raw);
  } catch {
    return json({ error: "Not readable" }, 400);
  }
  const name = text(b.name, 32);
  const sym = text(b.sym, 10).replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (!name || !sym) return json({ error: "Say the coin's name and ticker" }, 400);
  if (!xKitOn()) return json({ off: true });
  const ip = visitorIp(req);
  const wait = mayAskXKit(ip);
  if (wait) return json({ wait });
  const mint = MINT.test(String(b.mint || "")) ? String(b.mint) : "";
  const link = mint ? `${(process.env.SITE_URL || "https://createcrypto.in").replace(/\/+$/, "")}/c/${mint}` : "";
  try {
    return json(await writeXKit({ name, sym, about: text(b.about, 500), lang: ["en", "hi", "hg"].includes(b.lang) ? b.lang : "en", link }));
  } catch {
    return json({ busy: true });
  }
}
