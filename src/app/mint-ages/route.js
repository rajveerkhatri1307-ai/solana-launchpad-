import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const AGE_CACHE = new Map();
const SOL_RPC = "https://" + ["api", "mainnet-beta", "solana", "com"].join(".");

export async function POST(request) {
  try {
    const body = await request.json();
    const mints = Array.isArray(body?.mints)
      ? body.mints.filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(m))).slice(0, 30)
      : [];

    if (mints.length === 0) {
      return NextResponse.json({ ages: {} });
    }

    const ages = {};
    const toFetch = [];

    for (const m of mints) {
      if (AGE_CACHE.has(m)) {
        ages[m] = AGE_CACHE.get(m);
      } else {
        toFetch.push(m);
      }
    }

    if (toFetch.length > 0) {
      const dexBase = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
      try {
        const dRes = await fetch(`${dexBase}/${toFetch.join(",")}`, { cache: "no-store" });
        if (dRes.ok) {
          const dJson = await dRes.json();
          (dJson?.pairs || []).forEach((p) => {
            if (p.chainId !== "solana") return;
            const m = p.baseToken?.address;
            const ts = Number(p.pairCreatedAt || 0);
            if (m && ts > 0) {
              const prev = ages[m];
              if (!prev || ts < prev) {
                ages[m] = ts;
                AGE_CACHE.set(m, ts);
              }
            }
          });
        }
      } catch {}

      const stillMissing = toFetch.filter((m) => !ages[m]).slice(0, 12);
      await Promise.allSettled(
        stillMissing.map(async (mint) => {
          try {
            const rpcRes = await fetch(SOL_RPC, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method: "getSignaturesForAddress",
                params: [mint, { limit: 1000 }],
              }),
              cache: "no-store",
            });
            if (!rpcRes.ok) return;
            const rpcJson = await rpcRes.json();
            const sigs = rpcJson?.result;
            if (Array.isArray(sigs) && sigs.length > 0) {
              const oldest = sigs[sigs.length - 1];
              if (oldest?.blockTime) {
                const tsMs = Number(oldest.blockTime) * 1000;
                ages[mint] = tsMs;
                AGE_CACHE.set(mint, tsMs);
              }
            }
          } catch {}
        })
      );
    }

    return NextResponse.json({ ages });
  } catch {
    return NextResponse.json({ ages: {} });
  }
}
