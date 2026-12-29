"use client";

import React, { useState } from "react";
import { Bell, Trash2 } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";
import { toUsd, cs } from "./currency";
import TgAlertsButton from "./TgAlertsButton";

const DROP_PCTS = new Array(-5, -10, -25, -50);
const PUMP_PCTS = new Array(5, 10, 25, 50);

export default function ChartAlertsCard({
  addr,
  sym,
  chain = "",
  img = "",
  livePrice,
  alerts = [],
  onAddAlert,
  onDeleteAlert,
}) {
  const [alertTarget, setAlertTarget] = useState("");
  const [toast, setToast] = useState("");

  const coinAlerts = Array.isArray(alerts) ? alerts.filter((a) => a.addr === addr) : [];

  const triggerAlertCreation = (targetPrice, labelSuffix = "") => {
    const target = Number(targetPrice);
    if (!target || target <= 0) return;

    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }

    if (onAddAlert) {
      onAddAlert({
        id: `${addr}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        addr,
        chain,
        img,
        symbol: sym,
        target,
        direction: target >= livePrice ? "above" : "below",
        triggered: false,
      });
    }
    setToast(`Alert set${labelSuffix}: ${formatExactPrice(target)}`);
    setTimeout(() => setToast(""), 2400);
  };

  const handleCreateAlert = (e) => {
    e.preventDefault();
    // typed in the visitor's currency (currency.js); alerts keep the dollar price the markets quote
    triggerAlertCreation(toUsd(Number(alertTarget)));
    setAlertTarget("");
  };

  const handleQuickPct = (pct) => {
    if (!livePrice || livePrice <= 0) return;
    const calcTarget = livePrice * (1 + pct / 100);
    triggerAlertCreation(calcTarget, ` (${pct > 0 ? `+${pct}%` : `${pct}%`})`);
  };

  return (
    <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black text-white flex items-center gap-1.5">
          <Bell className="w-3.5 h-3.5 text-amber-400" />
          <span>Price Alerts</span>
        </span>
        <span className="text-[10px] text-emerald-300/60">Quick % or Custom</span>
      </div>

      {toast && (
        <div className="bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold px-2 py-1 rounded">
          {toast}
        </div>
      )}

      <div className="space-y-1.5">
        <div className="grid grid-cols-4 gap-1">
          {DROP_PCTS.map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => handleQuickPct(pct)}
              className="py-1 rounded bg-red-500/15 hover:bg-red-500/30 border border-red-500/30 text-red-300 font-mono font-bold text-[10px] transition"
            >
              {pct}%
            </button>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {PUMP_PCTS.map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => handleQuickPct(pct)}
              className="py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 font-mono font-bold text-[10px] transition"
            >
              +{pct}%
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleCreateAlert} className="flex gap-1.5">
        <input
          type="number"
          step="any"
          value={alertTarget}
          onChange={(e) => setAlertTarget(e.target.value)}
          placeholder={`Target in ${cs().trim()} (now ${formatExactPrice(livePrice)})`}
          className="flex-1 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-[11px] text-white font-mono outline-none"
        />
        <button
          type="submit"
          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px]"
        >
          Notify
        </button>
      </form>

      {coinAlerts.length > 0 && (
        <div className="space-y-1 pt-1 max-h-24 overflow-y-auto">
          {coinAlerts.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between bg-[#08130e] px-2.5 py-1 rounded text-[11px] font-mono"
            >
              <span className={a.triggered ? "text-emerald-400 font-bold" : "text-white/85"}>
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
      <TgAlertsButton compact />
    </div>
  );
}
