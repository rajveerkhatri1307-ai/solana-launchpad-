"use client";

// Room under a card: on a two-column page the last card of the shorter column gets the height left over beside the
// longer one (Flow in cards/Cards.js). The first chart or list inside it that asks (useRoom) takes it, so a chart is
// drawn taller or a list shows more of its real rows, instead of an empty box under the card. Nothing asks = the
// card keeps an empty space of that height, as before.
import { createContext, useContext, useEffect, useLayoutEffect, useRef } from "react";

export const RoomCtx = createContext(null);
const useBefore = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Extra height (px) this part may use, up to `max`, rounded down to whole `step`s (a list's row height). */
// `use` (optional) turns the room given into the room really drawn, when a part can't use every step of it
export function useRoom(max = 0, step = 1, use) {
  const r = useContext(RoomCtx);
  const me = useRef(null);
  if (!me.current) me.current = {};
  // the first part of the card to ask owns the room for as long as it is on screen
  const mine = !!r && (r.owner.v == null ? ((r.owner.v = me.current), true) : r.owner.v === me.current);
  const extra = mine ? Math.max(0, Math.floor(Math.min(r.room, max) / step) * step) : 0;
  const taken = mine ? Math.max(0, Math.min(extra, use ? use(extra) : extra)) : 0;
  useBefore(() => {
    if (mine) r.take(taken);
  }, [mine, r, taken]);
  useEffect(
    () => () => {
      if (r && r.owner.v === me.current) {
        r.owner.v = null;
        r.take(0);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  return extra;
}

/** How many more rows of `rowPx` a list may show (at most `most`). */
export function useMoreRows(rowPx, most, use) {
  const extra = useRoom(rowPx * Math.max(0, most), rowPx, use ? (px) => use(Math.floor(px / rowPx)) * rowPx : undefined);
  return Math.floor(extra / rowPx);
}
