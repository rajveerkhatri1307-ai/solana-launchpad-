"use client";

import React, { useState } from "react";
import { Bell, X, Trash2, Plus } from "lucide-react";

export default function PriceAlertModal({ open, onClose, coins, alerts, onAddAlert, onDeleteAlert }) {
  const [selectedAddr, setSelectedAddr] = useState("");
  const [targetPrice, setTargetPrice] = useState("");
  const [direction, setDirection] = useState("above");

  if (!open) return null;

  const topList = Array.isArray(coins) ? coins.slice(0, 80) : new Array();

  const handleCreate = (e) => {
    e.preventDefault();
    const coin = topList.find((c) => c.baseToken?.address === selectedAddr) || topList.at(0);
    const num = Number(targetPrice);
    if (!coin || !num || num <= 0) return;

    onAddAlert({
      id: String(Date.now()),
      addr: coin.baseToken.address,
      symbol: coin.baseToken.symbol,
      target: num,
      direction,
      triggered: false,
    });
    setTargetPrice("");
  };

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/50 rounded-2xl w-full max-w-md p-5 space-y-3.5 shadow-2xl text-xs">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-2.5">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5">
            <Bell className="w-4 h-4 text-emerald-400" /> Live Price Alerts
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={selectedAddr}
              onChange={(e) => setSelectedAddr(e.target.value)}
              className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-white font-bold outline-none"
            >
              {topList.map((c) => (
                <option key={c.baseToken.address} value={c.baseToken.address}>
                  ${c.baseToken.symbol} (${Number(c.priceUsd || 0).toFixed(4)})
                </option>
              ))}
            </select>

            <select
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
              className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-emerald-300 font-bold outline-none"
            >
              <option value="above">Rises Above ($)</option>
              <option value="below">Drops Below ($)</option>
            </select>
          </div>

          <div className="flex gap-2">
            <input
              type="number"
              step="any"
              required
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              placeholder="Target USD Price (e.g. 200)"
              className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-lg px-3 py-2 text-white font-bold outline-none"
            />
            <button type="submit" className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-3.5 py-2 rounded-lg">
              <Plus className="w-4 h-4" /> Set
            </button>
          </div>
        </form>

        <div className="space-y-1.5 max-h-48 overflow-y-auto">
          {alerts.length === 0 ? (
            <p className="text-center text-emerald-200/50 py-4">No active price alerts yet.</p>
          ) : (
            alerts.map((a) => (
              <div key={a.id} className="flex items-center justify-between bg-[#040a07] border border-emerald-900/60 rounded-lg px-3 py-2">
                <div>
                  <b className="text-white">${a.symbol}</b>{" "}
                  <span className="text-emerald-200/70">{a.direction === "above" ? "≥" : "≤"} ${a.target}</span>
                  {a.triggered && <span className="ml-2 text-[10px] font-black text-yellow-400">TRIGGERED!</span>}
                </div>
                <button type="button" onClick={() => onDeleteAlert(a.id)} className="text-gray-400 hover:text-red-400">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
