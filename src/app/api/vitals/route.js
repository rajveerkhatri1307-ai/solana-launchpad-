import { noteVisit } from "../speedGuard";

// How fast the site was in a visitor's browser (speedWatch.js): a few numbers in milliseconds, nothing
// that identifies anyone. The speed guard keeps them in memory only.
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const text = await request.text();
    if (text.length < 1000) noteVisit(JSON.parse(text));
  } catch {}
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
