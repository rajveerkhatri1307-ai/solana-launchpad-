"use client";

// Market → Futures: the page as it was, with its new cards below (FuturesMore.js).
import React from "react";
import Desk from "../FuturesDesk";
import { CardPage } from "./Cards";
import { SET } from "./FuturesMore";

export default function FuturesPage(ctx) {
  return (
    <div className="space-y-5">
      <Desk {...ctx} />
      <CardPage page="futures" set={SET} title="More on futures" note="Funding on three exchanges, open bets over time, forced closings and what dated contracts cost." {...ctx} />
    </div>
  );
}
