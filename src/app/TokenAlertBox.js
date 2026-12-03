"use client";

import React, { useState } from "react";
import { Bell, Check, Trash2, ChevronDown } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

const PCT_STEPS = [-40, -30, -20, -10, 10, 20, 30, 40];

export default function TokenAlertBox({ coin, alerts = new Array(), onAddAlert, onDeleteAlert }) {
  const nowPrice = Number(coin?.priceUsd || 0);
  const mint = coin?.baseToken?.address || "";
  const symbol = coin?.baseToken?.symbol || "COIN";

  const [expanded, setExpanded] = useState(false);
  const [pct, setPct] = useState(10);
  const [customPrice, setCustomPrice] = useState("");
  const [savedToast, setSavedToast] = useState(false);

  if (!onAddAlert || !nowPrice) return null;

  const coinAlerts = alerts.filter((a) => a.addr === mint);
  const sliderTarget = nowPrice * (1 + pct / 100);

  const saveAlert = (targetPrice, labelSuffix) => {
    const target = Number(targetPrice);
    if (!target || target <= 0) return;
    onAddAlert({
      id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
      addr: mint,
      symbol,
      target,
      direction: target >= nowPrice ? "above" : "below",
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
    const diff = (((val - nowPrice) / nowPrice) * 100).toFixed(1);
    saveAlert(val, `${Number(diff) >= 0 ? "+" : ""}${diff}%`);
  };

  return (
    <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden text-[11px]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-emerald-950/30 transition"
      >
        <span className="inline-flex items-center gap-1.5 font-black text-emerald-300">
          <Bell className="w-3.5 h-3.5 text-yellow-400" />
          <span>Set Price Alert</span>
          {coinAlerts.length > 0 && (
            <span className="bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[9px] px-1.5 py-0.2 rounded-full">
              {coinAlerts.length} Active
            </span>
          )}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[10px] text-emerald-200/70 font-bold">
          {savedToast && (
            <span className="inline-flex items-center gap-0.5 text-emerald-400 font-black">
              <Check className="w-3 h-3" /> Saved!
            </span>
          )}
          <span>{expanded ? "Hide" : "+/- % or Trigger Price"}</span>
          <ChevronDown className={`w-3.5 h-3.5 text-emerald-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </span>
      </button>

      {expanded && (
        <div className="p-2.5 pt-2 border-t border-emerald-900/60 space-y-2.5">
          {/* Interactive Percentage Selector Bar (-40% to +40%) */}
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-lg p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-emerald-200/70 font-bold">Percentage From Last Traded:</span>
              <b className={pct >= 0 ? "text-emerald-400" : "text-red-400"}>
                {pct >= 0 ? "+" : ""}{pct}% ({formatExactPrice(sliderTarget)})
              </b>
            </div>
            <input
              type="range"
              min="-40"
              max="40"
              step="10"
              value={pct}
              onChange={(e) => setPct(Number(e.target.value))}
              className="w-full accent-emerald-400 cursor-pointer"
            />
            <div className="grid grid-cols-8 gap-1">
              {PCT_STEPS.map((step) => {
                const active = pct === step;
                const isUp = step > 0;
                return (
                  <button
                    key={step}
                    type="button"
                    onClick={() => setPct(step)}
                    className={`py-1 rounded font-black text-[9px] border transition ${
                      active
                        ? isUp
                          ? "bg-emerald-500 text-black border-emerald-400"
                          : "bg-red-500 text-white border-red-400"
                        : "bg-[#040a07] border-emerald-900/70 text-emerald-200/75 hover:text-white"
                    }`}
                  >
                    {isUp ? `+${step}%` : `${step}%`}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => saveAlert(sliderTarget, `${pct >= 0 ? "+" : ""}${pct}%`)}
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-1.5 rounded-lg text-[10px] transition"
            >
              Set {pct >= 0 ? `+${pct}%` : `${pct}%`} Alert at {formatExactPrice(sliderTarget)}
            </button>
          </div>

          {/* Or Enter Exact Trigger Price */}
          <form onSubmit={handleCustomSubmit} className="flex items-center gap-2">
            <input
              type="number"
              step="any"
              min="0"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              placeholder={`Or enter trigger price (Now: ${formatExactPrice(nowPrice)})`}
              className="flex-1 bg-[#08130e] border border-emerald-800/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-white font-mono text-[11px] outline-none"
            />
            <button
              type="submit"
              className="bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-500/50 text-emerald-300 hover:text-black font-black px-3 py-1.5 rounded-lg text-[10px] shrink-0 transition"
            >
              Set Price
            </button>
          </form>

          {coinAlerts.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {coinAlerts.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border bg-[#08130e] border-emerald-800/70 text-emerald-200 text-[10px] font-bold">
                  <span>{a.direction === "above" ? "≥" : "≤"} {formatExactPrice(a.target)} ({a.note})</span>
                  {onDeleteAlert && (
                    <button type="button" onClick={() => onDeleteAlert(a.id)} className="text-gray-400 hover:text-red-400">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
