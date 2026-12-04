"use client";

import React from "react";
import { Home, BarChart2, PlusCircle, Radio, Wrench, Coins } from "lucide-react";

const MOBILE_TABS = [
  { id: "market", label: "Home", icon: Home },
  { id: "home", label: "Pro Hub", icon: BarChart2 },
  { id: "create", label: "Create", icon: PlusCircle, isCreate: true },
  { id: "callouts", label: "Callouts", icon: Radio },
  { id: "tools", label: "Tools", icon: Wrench },
  { id: "portfolio", label: "My Coins", icon: Coins },
];

export default function MobileBottomNav({ section, setSection, onOpenCreate }) {
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#050d0a]/95 backdrop-blur-md border-t border-emerald-900/70 px-1 py-1.5">
      <div className="grid grid-cols-6 gap-0.5">
        {MOBILE_TABS.map((t) => {
          const Icon = t.icon;
          const active = !t.isCreate && section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => (t.isCreate ? onOpenCreate && onOpenCreate() : setSection(t.id))}
              className={`flex flex-col items-center justify-center py-1 rounded-lg text-[9px] font-black transition ${
                t.isCreate
                  ? "text-emerald-400"
                  : active
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-emerald-200/60 hover:text-white"
              }`}
            >
              <Icon className={`w-4 h-4 mb-0.5 ${t.isCreate ? "text-emerald-400" : ""}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
