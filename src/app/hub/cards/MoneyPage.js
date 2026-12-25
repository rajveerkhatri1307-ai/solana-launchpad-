"use client";

// Market → Money: the page as it was, with its new cards below (ChainMoney.js).
import React from "react";
import Desk from "../MoneyFlow";
import { CardPage } from "./Cards";
import { SET } from "./ChainMoney";

export default function MoneyPage(ctx) {
  return (
    <div className="space-y-5">
      <Desk {...ctx} />
      <CardPage page="money" set={SET} title="Money in apps, dollars and hacks" note="Where money sits in crypto apps, what it earns, digital dollars over the years, and what was stolen." {...ctx} />
    </div>
  );
}
