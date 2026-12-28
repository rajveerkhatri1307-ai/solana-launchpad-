import { gzipSync } from "node:zlib";
import { logosFor } from "../logoBot";
import { bodyJson } from "../reqBody";

// The logos of the coins on a visitor's screen, in one answer: { logos: { key: dataUrl }, soon: [key] }.
// Only pictures the logo robot already holds are sent (`soon`: it is fetching them now, ask again in a
// moment), so this answers in milliseconds. The browser sends coin addresses only, never picture addresses.
export const dynamic = "force-dynamic";

export async function POST(request) {
  let body = null;
  try {
    body = await bodyJson(request);
  } catch {}
  const keys = (Array.isArray(body?.keys) ? body.keys : []).slice(0, 60).map((k) => String(k).slice(0, 120));
  const text = JSON.stringify(logosFor(keys));
  const gz = text.length > 1500 && /gzip/.test(request.headers.get("accept-encoding") || "");
  return new Response(gz ? gzipSync(text, { level: 4 }) : text, {
    headers: { "content-type": "application/json", "cache-control": "no-store", ...(gz ? { "content-encoding": "gzip" } : {}) },
  });
}
