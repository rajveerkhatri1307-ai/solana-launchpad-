import { noteVisit } from "../speedGuard";
import { bodyText } from "../reqBody";

// How fast the site was in a visitor's browser (speedWatch.js): a few numbers in milliseconds, nothing
// that identifies anyone. The speed guard keeps them in memory only.
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const text = await bodyText(request, 4 * 1024);
    if (text.length < 1000) noteVisit(JSON.parse(text));
  } catch {}
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
