"use client";

import React, { useState } from "react";
import { Bell, Trash2 } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

export default function ChartAlertsCard({
  addr,
  sym,
  livePrice,
  alerts = [],
  onAddAlert,
  onDeleteAlert,
}) {
  const [alertTarget, setAlertTarget] = useState("");
  const [toast, setToast] = useState("");

  const coinAlerts = Array.isArray(alerts) ? alerts.filter((a) => a.addr === addr) : [];

  const handleCreateAlert = (e) => {
    e.preventDefault();
    const target = Number(alertTarget);
    if (!target || target <= 0) return;

    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }

    if (onAddAlert) {
      onAddAlert({
        id: `${addr}_${Date.now()}`,
        addr,
        symbol: sym,
        target,
        direction: target >= livePrice ? "above" : "below",
        triggered: false,
      });
    }
    setAlertTarget("");
    setToast(`Alert set at ${formatExactPrice(target)}`);
    setTimeout(() => setToast(""), 2400);
  };

  return (
    <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black text-white flex items-center gap-1.5">
          <Bell className="w-3.5 h-3.5 text-amber-400" />
          <span>Price Alerts</span>
        </span>
        <span className="text-[10px] text-emerald-300/60">Live Notification</span>
      </div>

      {toast && (
        <div className="bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold px-2 py-1 rounded">
          {toast}
        </div>
      )}

      <form onSubmit={handleCreateAlert} className="flex gap-1.5">
        <input
          type="number"
          step="any"
          value={alertTarget}
          onChange={(e) => setAlertTarget(e.target.value)}
          placeholder={`Target USD (${formatExactPrice(livePrice)})`}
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
    </div>
  );
}
