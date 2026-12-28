import { NextResponse } from "next/server";
import { speedGuardStatus } from "../speedGuard";
import { privateIp } from "../publicFetch";

export const dynamic = "force-dynamic";
export async function GET(req) {
  // ?me=1: how this request's address reached the server (which proxy headers exist and in what order), so
  // per-visitor limits key on the address the host's own proxy wrote, not one a caller can type. Only the
  // shape is shown (public / private / the test value), never an address.
  if (new URL(req.url).searchParams.get("me") === "1") {
    const parts = (req.headers.get("x-forwarded-for") || "").split(",").map((x) => x.trim()).filter(Boolean);
    const kind = (ip) => (ip === "203.0.113.77" ? "the test value" : /^[0-9a-f:.]+$/i.test(ip) ? (privateIp(ip) ? "private" : "public") : "not an address");
    const real = req.headers.get("x-real-ip");
    return NextResponse.json(
      {
        forwardedFor: parts.map(kind),
        realIp: real ? kind(real) : null,
        realIpIsLastForwarded: real ? real === parts[parts.length - 1] : null,
        realIpIsFirstForwarded: real ? real === parts[0] : null,
        other: ["cf-connecting-ip", "true-client-ip", "x-client-ip", "forwarded", "x-forwarded-host", "x-forwarded-proto"].filter((h) => req.headers.get(h)),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(speedGuardStatus(), { headers: { "Cache-Control": "no-store" } });
}
