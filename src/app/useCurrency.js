"use client";

import { useSyncExternalStore } from "react";
import { subscribeCurrency, currencyVersion, currencyState } from "./currency";

/** Re-draw when the visitor's currency or its rate changes (currency.js). Returns { code, wanted, auto, sym, rate, v }. */
export function useCurrency() {
  useSyncExternalStore(subscribeCurrency, currencyVersion, () => 0);
  return currencyState();
}
