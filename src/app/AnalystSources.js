"use client";

// AI Analyst: cards for the extra free sources (aiAnalyst.js `crossMarket` → a.xr). Each card is drawn only when its
// source answered; every figure is the source's own.
import { Shuffle, Sigma, Landmark, Vote } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";
import { cv, cs, groupNum, moneyShort } from "./currency";

// in the visitor's currency (currency.js)
const usd = (v) => (v == null ? "—" : moneyShort(v));
const pct = (v, d = 1) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`);
const tone = (v) => (v == null ? "text-white" : v > 0 ? "text-emerald-300" : v < 0 ? "text-red-300" : "text-white");
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
// in the visitor's currency (currency.js), like the rest of the report; the Coinbase/Binance gap stays a dollar comparison below
const px = (v) => (v == null || !(v > 0) ? "—" : cv(v) >= 1000 ? `${cs()}${groupNum(Math.round(cv(v)), 0, 0)}` : formatExactPrice(v));
const prem = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(Math.abs(v) < 0.01 ? 4 : 3)}%`;

function Box({ icon: Icon, title, right, children }) {
  return (
    <section className="bg-[#07110c] border border-emerald-900/60 rounded-2xl p-3 sm:p-4 min-w-0">
      <div className="flex items-center gap-2 mb-2.5">
        <Icon className="w-4 h-4 text-emerald-400 shrink-0" />
        <h3 className="font-black text-white text-[13px] sm:text-sm flex-1 min-w-0 truncate">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}
function Tile({ label, value, sub, cls = "text-white" }) {
  return (
    <div className="bg-black/25 border border-emerald-900/40 rounded-xl px-2.5 py-2 min-w-0">
      <p className="text-[10px] uppercase tracking-wide font-bold text-emerald-200/50 truncate">{label}</p>
      <p className={`font-black text-sm sm:text-base truncate ${cls}`}>{value}</p>
      {sub && <p className="text-[10.5px] text-emerald-100/50 leading-snug">{sub}</p>}
    </div>
  );
}

export default function AnalystSources({ a }) {
  const x = a?.xr;
  if (!x) return null;
  const venues = (x.venues || []).filter((v) => v.funding8h != null || v.oiUsd);
  const showVenues = venues.length > 1;
  const o = x.options, cb = x.coinbase, ch = x.chain, st = x.stables, pm = x.polymarket;
  if (!showVenues && !o && !cb && !ch && !st && !pm?.length) return null;
  const maxOi = Math.max(1, ...venues.map((v) => v.oiUsd || 0));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
      {(showVenues || cb) && (
        <Box icon={Shuffle} title="Across exchanges" right={x.avgFunding8h != null ? <span className={`text-[11px] font-black ${x.avgFunding8h > 0.03 ? "text-red-300" : x.avgFunding8h < 0 ? "text-sky-300" : "text-emerald-300"}`}>avg funding {pct(x.avgFunding8h, 4)}</span> : null}>
          {showVenues && (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-emerald-200/50 text-left">
                  <th className="py-1">Exchange</th>
                  <th className="py-1 text-right">Funding / 8h</th>
                  <th className="py-1 pl-3">Open interest</th>
                </tr>
              </thead>
              <tbody>
                {venues.map((v) => (
                  <tr key={v.venue} className="border-t border-emerald-900/40">
                    <td className="py-1.5 font-black text-white">{v.venue}</td>
                    <td className={`py-1.5 text-right font-mono font-black ${v.funding8h == null ? "text-emerald-200/40" : v.funding8h > 0.03 ? "text-red-300" : v.funding8h < 0 ? "text-sky-300" : "text-emerald-300"}`}>{v.funding8h != null ? pct(v.funding8h, 4) : "—"}</td>
                    <td className="py-1.5 pl-3">
                      <span className="flex items-center gap-1.5">
                        <span className="relative flex-1 h-1.5 rounded-full bg-emerald-950 overflow-hidden min-w-[40px]">
                          <span className="absolute inset-y-0 left-0 bg-emerald-500/70" style={{ width: `${((v.oiUsd || 0) / maxOi) * 100}%` }} />
                        </span>
                        <span className="text-white/85 w-16 text-right">{usd(v.oiUsd)}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {cb && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Tile label="Coinbase premium" value={prem(cb.premiumPct)} cls={tone(cb.premiumPct)} sub={cb.premiumPct >= 0 ? "US buyers paying more than Binance" : "US buyers paying less than Binance"} />
              <Tile label="Prices compared" value={px(cb.coinbaseUsd)} sub={`Binance ${px(cb.binanceUsdt)} USDT · 1 USDT = $${cb.usdtUsd.toFixed(4)}`} />
            </div>
          )}
          <p className="text-[10.5px] text-emerald-100/40 mt-2 leading-snug">
            Positive funding = longs pay shorts; the average is weighted by each exchange&apos;s open interest. Hourly funding (Hyperliquid) is shown per 8 hours to compare.
          </p>
        </Box>
      )}

      {o && (
        <Box icon={Sigma} title="Options market (Deribit)" right={<span className="text-[10px] font-bold text-emerald-100/45">{usd(o.oiUsd)} open</span>}>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <Tile label="Put/call (open)" value={o.putCallOi?.toFixed(2) ?? "—"} cls={o.putCallOi > 1 ? "text-red-300" : o.putCallOi < 0.7 ? "text-emerald-300" : "text-white"} sub={o.putCallOi > 1 ? "more puts than calls" : "more calls than puts"} />
            <Tile label="Put/call (24h vol.)" value={o.putCallVol?.toFixed(2) ?? "—"} cls={o.putCallVol > 1 ? "text-red-300" : "text-white"} />
            {o.dvol && <Tile label="Implied volatility" value={`${o.dvol.now.toFixed(1)} DVOL`} sub={`higher than ${o.dvol.pctile}% of the past year · ±${(o.dvol.now / Math.sqrt(365)).toFixed(1)}% a day`} />}
            {o.skew && <Tile label="Skew (≈30 days)" value={`${o.skew.diff >= 0 ? "+" : ""}${o.skew.diff.toFixed(1)} vol pts`} cls={o.skew.diff > 2 ? "text-red-300" : o.skew.diff < -2 ? "text-emerald-300" : "text-white"} sub={`${px(o.skew.putStrike)} put ${o.skew.putIv.toFixed(0)}% vs ${px(o.skew.callStrike)} call ${o.skew.callIv.toFixed(0)}%`} />}
            {o.maxPain != null && <Tile label={`Max pain · ${day(o.mainExpiry)}`} value={px(o.maxPain)} sub={`${usd(o.mainExpiryOiUsd)} expiring · ${pct(((o.maxPain - a.price) / a.price) * 100)} from now`} />}
            <Tile label="Calls / puts open" value={`${usd(o.callOiUsd)} / ${usd(o.putOiUsd)}`} />
          </div>
          <p className="text-[10.5px] text-emerald-100/40 mt-2 leading-snug">
            Skew = implied volatility of a put 10% below the price minus a call 10% above it: positive means traders pay more for protection. Max pain is the price at which option buyers would collect least at that expiry; it is
            not a target.
          </p>
        </Box>
      )}

      {(ch || st) && (
        <Box icon={Landmark} title="On-chain & money flows (DefiLlama)">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ch && <Tile label={`DeFi value on ${ch.name}`} value={usd(ch.tvlUsd)} sub={`7d ${pct(ch.tvlChange7d)} · 30d ${pct(ch.tvlChange30d)}`} />}
            {ch?.fees24hUsd != null && <Tile label="Fees paid (24h)" value={usd(ch.fees24hUsd)} sub={ch.fees30dUsd != null ? `30 days ${usd(ch.fees30dUsd)}` : null} />}
            {ch?.dexVol24hUsd != null && <Tile label="DEX volume (24h)" value={usd(ch.dexVol24hUsd)} sub={ch.dexVolChange30d != null ? `30d vs prior 30d ${pct(ch.dexVolChange30d)}` : null} />}
            {st && <Tile label="Stablecoins (all)" value={usd(st.totalUsd)} cls="text-white" sub={`7d ${pct(st.change7d, 2)} · 30d ${pct(st.change30d, 2)}`} />}
          </div>
          <p className="text-[10.5px] text-emerald-100/40 mt-2 leading-snug">Growing stablecoin supply means more money parked in crypto, ready to buy. Value locked, fees and DEX volume show how much the network is really used.</p>
        </Box>
      )}

      {pm?.length > 0 && (
        <Box icon={Vote} title="Prediction markets (Polymarket)">
          <div className="space-y-1.5">
            {pm.map((m) => (
              <div key={m.question} className="bg-black/25 border border-emerald-900/40 rounded-xl px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12px] text-white/90 leading-snug min-w-0">{m.question}</p>
                  <span className="shrink-0 font-black text-sky-200 text-sm">{m.yesPct.toFixed(0)}%</span>
                </div>
                <span className="block mt-1 h-1 rounded-full bg-emerald-950 overflow-hidden">
                  <span className="block h-full bg-sky-400/80" style={{ width: `${m.yesPct}%` }} />
                </span>
                <p className="text-[10px] text-emerald-100/40 mt-0.5">
                  {usd(m.volumeUsd)} traded · ends {day(m.end)}
                </p>
              </div>
            ))}
          </div>
          <p className="text-[10.5px] text-emerald-100/40 mt-2 leading-snug">What people betting real money give as the chance of &quot;Yes&quot; right now. Odds, not a forecast; only open markets still between 5% and 95%.</p>
        </Box>
      )}
    </div>
  );
}
