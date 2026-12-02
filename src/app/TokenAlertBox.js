"use client";

import React, { useState } from "react";
import { Bell, Check, Trash2 } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

const PCT_PRESETS = [
  { label: "-20%", pct: -20 },
  { label: "-10%", pct: -10 },
  { label: "+10%", pct: 10 },
  { label: "+25%", pct: 25 },
  { label: "+50%", pct: 50 },
  { label: "+100%", pct: 100 },
];

export default function TokenAlertBox({ coin, alerts = new Array(), onAddAlert, onDeleteAlert }) {
  const nowPrice = Number(coin?.priceUsd || 0);
  const mint = coin?.baseToken?.address || "";
  const symbol = coin?.baseToken?.symbol || "COIN";

  const [customPrice, setCustomPrice] = useState("");
  const [savedToast, setSavedToast] = useState(false);

  if (!onAddAlert || !nowPrice) return null;

  const coinAlerts = alerts.filter((a) => a.addr === mint);

  const triggerCreate = (targetPrice, labelSuffix = "") => {
    const target = Number(targetPrice);
    if (!target || target <= 0) return;
    const direction = target >= nowPrice ? "above" : "below";
    onAddAlert({
      id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
      addr: mint,
      symbol,
      target,
      direction,
      note: labelSuffix,
      triggered: false,
    });
    setCustomPrice("");
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    const val = Number(customPrice);
    if (!val || val <= 0) return alert("Enter a valid trigger price");
    const pctDiff = (((val - nowPrice) / nowPrice) * 100).toFixed(1);
    const sign = Number(pctDiff) >= 0 ? "+" : "";
    triggerCreate(val, `${sign}${pctDiff}%`);
  };

  return (
    <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 space-y-2 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-black text-emerald-300">
          <Bell className="w-3.5 h-3.5 text-yellow-400" />
          <span>Price Alert (% from Last Traded or Exact Price)</span>
        </span>
        {savedToast && (
          <span className="inline-flex items-center gap-1 text-emerald-400 font-black text-[10px]">
            <Check className="w-3 h-3" /> Alert Saved!
          </span>
        )}
      </div>

      {/* Quick % from Last Traded Price Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {PCT_PRESETS.map((p) => {
          const target = nowPrice * (1 + p.pct / 100);
          const isUp = p.pct > 0;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => triggerCreate(target, p.label)}
              className={`px-2 py-1 rounded-lg border font-black text-[10px] transition ${
                isUp
                  ? "bg-emerald-500/10 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300"
                  : "bg-red-500/10 hover:bg-red-500/25 border-red-500/40 text-red-300"
              }`}
            >
              {p.label} ({formatExactPrice(target)})
            </button>
          );
        })}
      </div>

      {/* Custom Trigger Price Input */}
      <form onSubmit={handleCustomSubmit} className="flex items-center gap-2">
        <input
          type="number"
          step="any"
          min="0"
          value={customPrice}
          onChange={(e) => setCustomPrice(e.target.value)}
          placeholder={`Enter exact trigger price (Current: ${formatExactPrice(nowPrice)})`}
          className="flex-1 bg-[#08130e] border border-emerald-800/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-white font-mono text-[11px] outline-none"
        />
        <button
          type="submit"
          className="bg-emerald-500 hover:bg-emerald-400 text-black font-black px-3 py-1.5 rounded-lg text-[10px] shrink-0 transition"
        >
          Set Trigger
        </button>
      </form>

      {/* Active Alerts for This Token */}
      {coinAlerts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {coinAlerts.map((a) => (
            <span
              key={a.id}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                a.triggered
                  ? "bg-yellow-400/20 border-yellow-400 text-yellow-300"
                  : "bg-[#08130e] border-emerald-800/70 text-emerald-200"
              }`}
            >
              <span>
                {a.direction === "above" ? "≥" : "≤"} {formatExactPrice(a.target)}{" "}
                {a.note ? `(${a.note})` : ""}
              </span>
              {onDeleteAlert && (
                <button
                  type="button"
                  onClick={() => onDeleteAlert(a.id)}
                  className="text-gray-400 hover:text-red-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
