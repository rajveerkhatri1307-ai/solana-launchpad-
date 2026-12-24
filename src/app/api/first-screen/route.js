import { firstScreenBody, firstScreenStatus } from "../firstScreen";

// The coin table's first screen in one answer (see firstScreen.js). ?l=1: with the logos (a first visit; a
// returning browser has them stored). ?status=1: how fresh and how big it is.
export const dynamic = "force-dynamic";
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (sp.get("status")) return Response.json(firstScreenStatus(), { headers: { "Cache-Control": "no-store" } });
  const gz = firstScreenBody(sp.get("l") === "1");
  if (!gz) return Response.json({ coins: [] }, { headers: { "Cache-Control": "no-store" } });
  return new Response(gz, { headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" } });
}
