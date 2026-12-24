import { NextResponse } from "next/server";
import { getLogo } from "../logoCache";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rawUrl = String(searchParams.get("url") || "").trim();
  const mint = String(searchParams.get("mint") || "").trim();
  const img = await getLogo(rawUrl, mint);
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
