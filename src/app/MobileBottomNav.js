"use client";

import React from "react";
import { Home, BarChart2, Calculator, Wrench, Coins } from "lucide-react";
import CreateCoinButton from "./CreateCoinButton";

export default function MobileBottomNav({ section, setSection, onOpenCreate }) {
  const items = [
    { id: "market", label: "Home", icon: Home },
    { id: "home", label: "Pro Hub", icon: BarChart2 },
    { id: "create", label: "Create", action: onOpenCreate },
    { id: "calculators", label: "Sims", icon: Calculator },
    { id: "tools", label: "Tools", icon: Wrench },
    { id: "portfolio", label: "My Coins", icon: Coins },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#050d0a]/95 backdrop-blur-md border-t border-emerald-900/70 px-1 py-1.5">
      <div className="grid grid-cols-6 gap-0.5 text-center">
        {items.map((item) => {
          const Icon = item.icon;
          const active = !item.action && section === item.id;
          if (item.action)
            return (
              <div key={item.id} className="flex flex-col items-center justify-end">
                <CreateCoinButton onClick={item.action} size={48} raised />
                <span className="mt-0.5 text-[10px] font-black text-yellow-200">Create</span>
              </div>
            );
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => (item.action ? item.action() : setSection(item.id))}
              className={`flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-black transition ${
                item.action
                  ? "text-emerald-400"
                  : active
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-emerald-200/65 hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
