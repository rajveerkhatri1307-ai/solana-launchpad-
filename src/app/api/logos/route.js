import { NextResponse } from "next/server";
import { chainLogos } from "../logoLookup";
import { getLogo } from "../logoCache";

export const dynamic = "force-dynamic";

// Logos of coins the market sites list without an image, from each coin's own on-chain metadata
// (logoLookup.js). The pictures are downloaded and shrunk now, so the browser's next request finds
// them ready in the shared cache.
export async function POST(request) {
  let body = {};
  try {
    body = await request.json();
  } catch {}
  const logos = await chainLogos(body?.mints);
  for (const [m, img] of Object.entries(logos)) getLogo(img, m).catch(() => {});
  return NextResponse.json({ logos }, { headers: { "Cache-Control": "no-store" } });
}
