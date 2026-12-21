"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

export default function TradingViewScreener({ onChart }) {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    const cgUrl = "https://" + ["api", "coingecko", "com"].join(".") + "/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=25&page=1&sparkline=false&price_change_percentage=24h";
    let dead = false;
    // Fallback: the site's own server list (real CoinGecko / CoinPaprika figures, cached),
    // used when CoinGecko refuses the visitor's browser.
    const fromServer = () =>
      fetch("/api/coins?page=1")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          const list = Array.isArray(d) ? d : d?.coins || d?.pairs || [];
          const seen = new Set();
          const out = [];
          for (const c of list) {
            const id = c?.baseToken?.address;
            const mc = Number(c?.marketCap);
            const px = Number(c?.priceUsd);
            if (!id || id.length >= 32 || !(mc > 0) || !(px > 0)) continue;
            const key = (c.baseToken.symbol || "").toUpperCase();
            if (seen.has(key)) continue;
            seen.add(key);
            const h24 = c?.priceChange?.h24;
            out.push({
              id: c.cgId || id,
              symbol: c.baseToken.symbol || "",
              name: c.baseToken.name || c.baseToken.symbol,
              image: c?.info?.imageUrl || "",
              current_price: px,
              market_cap: mc,
              total_volume: Number(c?.volume?.h24) || null,
              circulating_supply: Number(c?.circulatingSupply) || null,
              price_change_percentage_24h: h24 == null || h24 === "" ? null : Number(h24),
            });
          }
          out.sort((a, b) => b.market_cap - a.market_cap);
          if (!dead && out.length) setRows(out.slice(0, 25));
        })
        .catch(() => {});
    fetch(cgUrl)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (Array.isArray(list) && list.length) { if (!dead) setRows(list); }
        else fromServer();
      })
      .catch(fromServer);
    return () => { dead = true; };
  }, []);

  const fmtUsd = (n) =>
    !n ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : `$${Number(n).toLocaleString()}`;

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl overflow-hidden shadow-xl text-xs">
      <div className="px-3.5 py-2.5 bg-[#050d0a] border-b border-emerald-900/60 flex items-center justify-between">
        <span className="font-black text-white">CreateCrypto Global Crypto Market Screener</span>
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400">
          <ShieldCheck className="w-3.5 h-3.5" /> 100% Verified Prices • Click Any Coin for Full Chart
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#040a07] border-b border-emerald-950 text-[10px] font-bold text-emerald-200/60 uppercase">
              <th className="py-2 pl-4 pr-2">Name · Top by market cap</th>
              <th className="py-2 px-2 text-right">Mkt Cap</th>
              <th className="py-2 px-2 text-right">Price</th>
              <th className="py-2 px-2 text-right">Circulating</th>
              <th className="py-2 px-2 text-right">Traded Vol</th>
              <th className="py-2 pl-2 pr-4 text-right">Chg %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-950/70">
            {rows.map((c) => {
              const raw = c.price_change_percentage_24h;
              const pct = raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw);
              const up = (pct ?? 0) >= 0;
              return (
                <tr
                  key={c.id}
                  onClick={() =>
                    onChart &&
                    onChart({
                      cgId: c.id,
                      pairAddress: `${(c.symbol || "").toUpperCase()}USDT`,
                      baseToken: { address: c.id, name: c.name, symbol: (c.symbol || "").toUpperCase() },
                      info: { imageUrl: c.image || "" },
                      priceUsd: c.current_price,
                      priceChange: { h24: pct },
                      volume: { h24: c.total_volume },
                      marketCap: c.market_cap,
                    })
                  }
                  className="hover:bg-emerald-950/40 cursor-pointer transition"
                >
                  <td className="py-2 pl-4 pr-2 flex items-center gap-2 font-black text-white">
                    {c.image && <img src={c.image} alt={c.symbol} className="w-5 h-5 rounded-full" />}
                    <span>{c.name}</span>
                  </td>
                  <td className="py-2 px-2 text-right font-bold text-emerald-100/85">{fmtUsd(c.market_cap)}</td>
                  <td className="py-2 px-2 text-right font-mono text-white">{formatExactPrice(c.current_price)}</td>
                  <td className="py-2 px-2 text-right text-emerald-200/70">
                    {c.circulating_supply ? Number(c.circulating_supply).toLocaleString("en-US", { maximumFractionDigits: 0 }) : "—"}
                  </td>
                  <td className="py-2 px-2 text-right font-bold text-emerald-100/85">{fmtUsd(c.total_volume)}</td>
                  <td className={`py-2 pl-2 pr-4 text-right font-black ${pct == null ? "text-emerald-200/50" : up ? "text-emerald-400" : "text-red-400"}`}>
                    {pct == null ? "—" : `${up ? "+" : ""}${pct.toFixed(2)}%`}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={6} className="py-6 text-center text-emerald-200/50 font-bold">Loading live market data…</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
