import { NextResponse } from "next/server";
import { getLogo, BIG } from "../logoCache";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rawUrl = String(searchParams.get("url") || "").trim();
  const mint = String(searchParams.get("mint") || "").trim();
  // size=512: the coin websites' video (a few coins); anything else is the usual 96 px copy
  const img = await getLogo(rawUrl, mint, 12000, searchParams.get("size") === String(BIG) ? BIG : undefined);
  if (!img) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new NextResponse(img.body, {
    headers: {
      "Content-Type": img.type,
      "Cache-Control": "public, max-age=604800, s-maxage=604800, immutable",
      // a picture and nothing else, even when someone opens this address directly
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
