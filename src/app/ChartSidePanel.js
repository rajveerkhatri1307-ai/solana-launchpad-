"use client";

import React, { useState } from "react";
import { ArrowUpDown, Bell, Trash2 } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

export default function ChartSidePanel({
  addr,
  sym,
  isSolana,
  livePrice,
  alerts = [],
  onAddAlert,
  onDeleteAlert,
}) {
  const [swapSide, setSwapSide] = useState("buy");
  const [swapAmount, setSwapAmount] = useState("0.5");
  const [alertTarget, setAlertTarget] = useState("");

  const coinAlerts = alerts.filter((a) => a.addr === addr);

  const swapUrl = isSolana
    ? swapSide === "buy"
      ? "https://" + ["jup", "ag"].join(".") + `/swap/SOL-${addr}`
      : "https://" + ["jup", "ag"].join(".") + `/swap/${addr}-SOL`
    : "https://" + ["www", "binance", "com"].join(".") + `/en/trade/${sym}_USDT`;

  const handleCreateAlert = (e) => {
    e.preventDefault();
    const target = Number(alertTarget);
    if (!target || target <= 0 || !onAddAlert) return;
    onAddAlert({
      id: `${addr}_${Date.now()}`,
      addr,
      symbol: sym,
      target,
      direction: target >= livePrice ? "above" : "below",
      triggered: false,
    });
    setAlertTarget("");
  };

  return (
    <div className="space-y-3">
      <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-white flex items-center gap-1.5">
            <ArrowUpDown className="w-3.5 h-3.5 text-emerald-400" />
            <span>Instant Swap</span>
          </span>
          <div className="flex bg-[#08130e] rounded-lg p-0.5 text-[10px] font-black">
            <button
              type="button"
              onClick={() => setSwapSide("buy")}
              className={`px-2.5 py-1 rounded ${swapSide === "buy" ? "bg-emerald-500 text-black" : "text-gray-400"}`}
            >
              Buy
            </button>
            <button
              type="button"
              onClick={() => setSwapSide("sell")}
              className={`px-2.5 py-1 rounded ${swapSide === "sell" ? "bg-red-500 text-white" : "text-gray-400"}`}
            >
              Sell
            </button>
          </div>
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase text-emerald-200/65">
            Amount ({swapSide === "buy" ? "SOL" : sym})
          </label>
          <input
            type="number"
            step="any"
            value={swapAmount}
            onChange={(e) => setSwapAmount(e.target.value)}
            className="w-full mt-1 bg-[#08130e] border border-emerald-900/70 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none"
          />
        </div>

        <a
          href={swapUrl}
          target="_blank"
          rel="noreferrer"
          className={`w-full py-2.5 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition ${
            swapSide === "buy" ? "bg-emerald-500 hover:bg-emerald-400 text-black" : "bg-red-500 hover:bg-red-400 text-white"
          }`}
        >
          {swapSide === "buy"
            ? isSolana
              ? `Buy ${sym} via Jupiter`
              : `Buy ${sym} on Spot`
            : isSolana
            ? `Sell ${sym} via Jupiter`
            : `Sell ${sym} on Spot`}
        </a>
      </div>

      <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2">
        <div className="text-xs font-black text-white flex items-center gap-1.5">
          <Bell className="w-3.5 h-3.5 text-amber-400" />
          <span>Price Alerts</span>
        </div>

        <form onSubmit={handleCreateAlert} className="flex gap-1.5">
          <input
            type="number"
            step="any"
            value={alertTarget}
            onChange={(e) => setAlertTarget(e.target.value)}
            placeholder={`Target (${formatExactPrice(livePrice)})`}
            className="flex-1 bg-[#08130e] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-[11px] text-white font-mono outline-none"
          />
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px]">
            Set
          </button>
        </form>

        {coinAlerts.length > 0 && (
          <div className="space-y-1 pt-1">
            {coinAlerts.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between bg-[#08130e] px-2.5 py-1 rounded text-[11px] font-mono"
              >
                <span className={a.triggered ? "text-emerald-400 font-bold" : "text-white/80"}>
                  {a.direction === "above" ? "≥" : "≤"} {formatExactPrice(a.target)}
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteAlert && onDeleteAlert(a.id)}
                  className="text-red-400 hover:text-red-300"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
