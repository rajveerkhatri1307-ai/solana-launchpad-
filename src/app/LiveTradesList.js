"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

function timeAgo(unixSec) {
  const diff = Math.max(1, Math.floor(Date.now() / 1000) - Number(unixSec || 0));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

export default function LiveTradesList({ mint, pair, symbol = "TOKEN", isSolana = false }) {
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSolana || !mint) {
      setTrades([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
    const dexApi = "https://" + ["api", "dexscreener", "com"].join(".") + `/latest/dex/tokens/${mint}`;

    const load = async () => {
      try {
        let poolAddr = pair && pair !== mint ? pair : "";

        if (!poolAddr) {
          const dRes = await fetch(dexApi).catch(() => null);
          if (dRes && dRes.ok) {
            const dj = await dRes.json();
            const best = (dj?.pairs || [])
              .filter((p) => p.chainId === "solana")
              .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
            if (best?.pairAddress) poolAddr = best.pairAddress;
          }
        }

        if (poolAddr) {
          const tRes = await fetch(`${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/trades?trade_volume_in_usd_greater_than=0.1`).catch(() => null);
          if (tRes && tRes.ok && !cancelled) {
            const tj = await tRes.json();
            const rows = Array.isArray(tj?.data) ? tj.data : [];
            if (rows.length > 0) {
              const parsed = rows.slice(0, 30).map((r) => {
                const a = r.attributes || {};
                const isBuy = a.kind === "buy";
                return {
                  sig: a.tx_hash || r.id,
                  side: isBuy ? "BUY" : "SELL",
                  usd: Number(a.volume_in_usd || 0),
                  tokens: Number(isBuy ? a.to_token_amount : a.from_token_amount) || 0,
                  price: Number(isBuy ? a.price_to_in_usd : a.price_from_in_usd) || 0,
                  time: a.block_timestamp ? Math.floor(Date.parse(a.block_timestamp) / 1000) : Math.floor(Date.now() / 1000),
                };
              });
              setTrades(parsed);
              setLoading(false);
              return;
            }
          }
        }

        const params = new URLSearchParams({ mint, pool: poolAddr });
        const res = await fetch(`/api/live-trades?${params.toString()}`, { cache: "no-store" });
        if (res.ok && !cancelled) {
          const json = await res.json();
          setTrades(Array.isArray(json?.trades) ? json.trades : []);
        }
      } catch {} finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    const id = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [mint, pair, isSolana]);

  if (!isSolana) return null;

  return (
    <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black text-white">Live On-Chain Trades</span>
        <span className="text-[10px] font-mono text-emerald-300/60">Solana Mainnet Feed</span>
      </div>

      {loading && trades.length === 0 ? (
        <div className="text-[11px] text-emerald-200/50 py-3 text-center">Fetching real on-chain swaps...</div>
      ) : trades.length === 0 ? (
        <div className="text-[11px] text-emerald-200/45 py-3 text-center">No recent swaps indexed yet.</div>
      ) : (
        <div className="max-h-48 overflow-y-auto overflow-x-auto">
          <table className="w-full text-left font-mono text-[10px]">
            <thead>
              <tr className="text-emerald-200/50 border-b border-emerald-950">
                <th className="py-1">Age</th>
                <th className="py-1">Type</th>
                <th className="py-1 text-right">USD</th>
                <th className="py-1 text-right">{symbol}</th>
                <th className="py-1 text-right">Price</th>
                <th className="py-1 text-right">Tx</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-950/60">
              {trades.map((t, i) => {
                const isBuy = t.side === "BUY";
                const solscanUrl = "https://" + ["solscan", "io"].join(".") + `/tx/${t.sig}`;
                return (
                  <tr key={`${t.sig}_${i}`} className="hover:bg-emerald-950/30">
                    <td className="py-1 text-emerald-200/60">{timeAgo(t.time)}</td>
                    <td className={`py-1 font-black ${isBuy ? "text-emerald-400" : "text-red-400"}`}>{t.side}</td>
                    <td className="py-1 text-right text-white font-bold">${t.usd.toFixed(2)}</td>
                    <td className="py-1 text-right text-emerald-200/80">
                      {t.tokens >= 1e6 ? `${(t.tokens / 1e6).toFixed(2)}M` : t.tokens >= 1e3 ? `${(t.tokens / 1e3).toFixed(1)}K` : t.tokens.toFixed(0)}
                    </td>
                    <td className="py-1 text-right text-emerald-300">{formatExactPrice(t.price)}</td>
                    <td className="py-1 text-right">
                      {t.sig ? (
                        <a href={solscanUrl} target="_blank" rel="noreferrer" className="inline-flex text-emerald-300/70 hover:text-white">
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
