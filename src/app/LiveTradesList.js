"use client";
import CopyText from "./CopyText";
import { gtJson as gtQueue, GT_PRIORITY } from "./gtBrowser";

import React, { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";
import { gtTradePrice, sameAddr } from "./sparkMath";
import { explorerUrl, chainLabel } from "./chains";
import { money as moneyCur } from "./currency";

function timeAgo(unixSec) {
  if (!(Number(unixSec) > 0)) return "—";
  const diff = Math.max(1, Math.floor(Date.now() / 1000) - Number(unixSec || 0));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

// Other chains: real swaps straight from GeckoTerminal, read in this browser
async function gtTrades(network, pool, mint) {
  const j = await gtQueue(`https://api.geckoterminal.com/api/v2/networks/${network}/pools/${encodeURIComponent(pool)}/trades`, GT_PRIORITY.CHART);
  return (Array.isArray(j?.data) ? j.data : [])
    .map((x) => x?.attributes || {})
    .filter((a) => !a.is_anomalous)
    .map((a) => {
      const isBuy = sameAddr(a.to_token_address, mint) || (!sameAddr(a.from_token_address, mint) && a.kind === "buy");
      return {
        sig: a.tx_hash || "",
        side: isBuy ? "BUY" : "SELL",
        usd: Number(a.volume_in_usd || 0),
        tokens: Number(isBuy ? a.to_token_amount : a.from_token_amount) || 0,
        price: gtTradePrice(a, mint),
        time: a.block_timestamp ? Math.floor(Date.parse(a.block_timestamp) / 1000) || 0 : 0,
      };
    })
    .filter((t) => t.price > 0)
    .slice(0, 50);
}

export default function LiveTradesList({ mint, pair, symbol = "TOKEN", isSolana = false, network = "", chain = "solana" }) {
  const dexFeed = isSolana || Boolean(network && pair);
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!dexFeed || !mint) {
      setTrades([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      try {
        if (!isSolana) {
          const rows = await gtTrades(network, pair, mint);
          if (!cancelled) setTrades(rows);
          return;
        }
        const params = new URLSearchParams({ mint, pool: pair || "" });
        const res = await fetch(`/api/live-trades?${params.toString()}`, { cache: "no-store" });
        if (res.ok && !cancelled) {
          const json = await res.json();
          if (Array.isArray(json?.trades)) {
            setTrades(json.trades);
          }
        }
      } catch {} finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    // GeckoTerminal allows each browser ~30 calls a minute, shared with the chart
    const id = setInterval(load, isSolana ? 5000 : 15000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [mint, pair, isSolana, network]);

  if (!dexFeed) return null;

  return (
    <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black text-white">Live On-Chain Trades</span>
        <span className="text-[10px] font-mono text-emerald-300/60">{isSolana ? "Solana Mainnet Feed" : `${chainLabel(chain)} on-chain feed`}</span>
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
                const solscanUrl = explorerUrl(chain || "solana", "tx", t.sig);
                return (
                  <tr key={`${t.sig}_${i}`} className="hover:bg-emerald-950/30">
                    <td className="py-1 text-emerald-200/60">{timeAgo(t.time)}</td>
                    <td className={`py-1 font-black ${isBuy ? "text-emerald-400" : "text-red-400"}`}>{t.side}</td>
                    <td className="py-1 text-right text-white font-bold">{moneyCur(t.usd, { digits: 2 })}</td>
                    <td className="py-1 text-right text-emerald-200/80">
                      {t.tokens >= 1e6 ? `${(t.tokens / 1e6).toFixed(2)}M` : t.tokens >= 1e3 ? `${(t.tokens / 1e3).toFixed(1)}K` : t.tokens.toFixed(0)}
                    </td>
                    <td className="py-1 text-right text-emerald-300">{formatExactPrice(t.price)}</td>
                    <td className="py-1 text-right">
                      {t.sig && solscanUrl ? (
                        <CopyText value={t.sig} title="Copy transaction ID" className="inline-flex text-emerald-300/70 hover:text-white">
                          <Copy className="w-3 h-3" />
                        </CopyText>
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
