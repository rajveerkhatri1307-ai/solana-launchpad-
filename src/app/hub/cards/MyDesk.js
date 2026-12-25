"use client";

// Market → My desk: the cards this visitor pinned, from any page, in their own order (kept in this browser only).
import React from "react";
import { Pin } from "lucide-react";
import { Flow, usePins } from "./Cards";
import { cardOf } from "./catalog";
import { SET as A } from "./Health";
import { SET as B } from "./Seasons";
import { SET as C } from "./Cycle";
import { SET as D } from "./Rare";
import { SET as E } from "./Strength";
import { SET as F } from "./Levels";
import { SET as G } from "./FuturesMore";
import { SET as H } from "./Options";
import { SET as I } from "./World";
import { SET as J } from "./ChainMoney";
import { SET as K } from "./Solana";
import { SET as M } from "./IndiaMore";
import { SET as N } from "./Radar";

const ALL = { ...A, ...B, ...C, ...D, ...E, ...F, ...G, ...H, ...I, ...J, ...K, ...M, ...N };
const START = ["score", "halving", "expected", "fundall", "rotation", "btcinr"];

export default function MyDesk(ctx) {
  const { list } = usePins();
  const mine = list.filter((id) => ALL[id] && cardOf(id));
  return (
    <div className="space-y-3">
      <div className="pt-1">
        <h2 className="text-[18px] font-black text-white leading-tight">My desk</h2>
        <p className="text-[13px] text-emerald-200/65 mt-1 max-w-3xl leading-snug">
          {mine.length ? (
            <>Your pinned cards, from every page. Move them with the arrows; the pin takes one off. Kept in this browser only.</>
          ) : (
            <>
              Tap <Pin className="inline w-3.5 h-3.5 -mt-0.5" /> on any card of any page and it appears here, so the figures you check every day sit on one screen. Six to start with:
            </>
          )}
        </p>
      </div>
      <Flow ids={mine.length ? mine : START} of={(id) => ALL[id]} ctx={ctx} order={mine.length > 1} />
    </div>
  );
}
