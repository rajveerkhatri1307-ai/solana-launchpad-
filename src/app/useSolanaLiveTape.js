"use client";

import { useEffect, useRef } from "react";
import { PublicKey } from "@solana/web3.js";

const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");

function readU64LE(bytes, offset) {
  let val = 0n;
  for (let i = 0; i < 8; i++) {
    val |= BigInt(bytes[offset + i]) << BigInt(8 * i);
  }
  return Number(val);
}

// When each coin's bonding curve last reported its exact on-chain price (mint -> ms)
const CURVE_SEEN = new Map();
export function curveSeenAt(mint) {
  return CURVE_SEEN.get(mint) || 0;
}
// The per-second feed got the curve's on-chain figures from the server's price robot
export function markCurveSeen(mint) {
  CURVE_SEEN.set(mint, Date.now());
}

export function useSolanaLiveTape(visibleCoins = [], solUsdPrice = 0, onOnchainTick) {
  const callbackRef = useRef(onOnchainTick);
  const solPriceRef = useRef(solUsdPrice);
  callbackRef.current = onOnchainTick;
  solPriceRef.current = solUsdPrice > 0 ? solUsdPrice : 0;

  const mintKey = (visibleCoins || [])
    .slice(0, 15)
    .map((c) => c?.baseToken?.address || "")
    .filter((a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) && a.endsWith("pump"))
    .join(",");

  useEffect(() => {
    if (!mintKey) return;
    const mints = mintKey.split(",").filter(Boolean);
    if (mints.length === 0) return;

    const wsUrl = "wss://" + ["api", "mainnet-beta", "solana", "com"].join(".");
    let ws = null;
    let closed = false;
    const subIdToMint = new Map();
    const reqIdToMint = new Map();

    try {
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        if (closed) return;
        mints.forEach((mint, idx) => {
          try {
            const mintPk = new PublicKey(mint);
            const [pda] = PublicKey.findProgramAddressSync(
              [Buffer.from("bonding-curve"), mintPk.toBuffer()],
              PUMP_PROGRAM_ID
            );
            const reqId = idx + 1;
            reqIdToMint.set(reqId, mint);
            ws.send(
              JSON.stringify({
                jsonrpc: "2.0",
                id: reqId,
                method: "accountSubscribe",
                params: [pda.toBase58(), { encoding: "base64", commitment: "processed" }],
              })
            );
          } catch {}
        });
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.id && typeof msg.result === "number" && reqIdToMint.has(msg.id)) {
            subIdToMint.set(msg.result, reqIdToMint.get(msg.id));
            return;
          }

          if (msg.method === "accountNotification" && msg.params?.subscription) {
            const mint = subIdToMint.get(msg.params.subscription);
            const b64 = msg.params?.result?.value?.data?.[0];
            if (!mint || !b64) return;

            const bin = atob(b64);
            if (bin.length < 49) return;
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

            // Curves priced in another token (pump.fun custom pairs) are left to the server,
            // which knows that token's price; only SOL curves are priced here
            if (bytes.length >= 114 && bytes.subarray(82, 114).some((x) => x !== 0)) return;
            const vTok = readU64LE(bytes, 8) / 1e6;
            const vSol = readU64LE(bytes, 16) / 1e9;
            const realSol = readU64LE(bytes, 32) / 1e9; // SOL actually in the curve
            const complete = bytes[48] === 1;

            const solUsd = solPriceRef.current;
            if (solUsd > 0 && !complete && vTok > 0 && vSol > 0 && typeof callbackRef.current === "function") {
              const exactPriceUsd = (vSol / vTok) * solUsd;
              CURVE_SEEN.set(mint, Date.now());
              const exactMcapUsd = Math.round(exactPriceUsd * (readU64LE(bytes, 40) / 1e6 || 1e9));
              callbackRef.current({
                [mint]: {
                  priceUsd: exactPriceUsd,
                  mcap: exactMcapUsd,
                  // real SOL in the curve x 2 (what sellers can take out), 0 when it holds none
                  liq: realSol > 0 ? Math.round(realSol * solUsd * 2) : 0,
                  liqExact: true,
                  onCurve: true,
                  ts: Date.now(),
                },
              });
            }
          }
        } catch {}
      };
    } catch {}

    return () => {
      closed = true;
      try {
        if (ws && ws.readyState === WebSocket.OPEN) ws.close();
      } catch {}
    };
  }, [mintKey]);
}
