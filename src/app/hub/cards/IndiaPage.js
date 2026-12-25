"use client";

// Market → India: the page as it was, with its new cards below (IndiaMore.js).
import React from "react";
import Desk from "../IndiaDesk";
import { CardPage } from "./Cards";
import { SET } from "./IndiaMore";

export default function IndiaPage(ctx) {
  return (
    <div className="space-y-5">
      <Desk {...ctx} />
      <CardPage page="india" set={SET} title="Rupee history" note="Bitcoin and the dollar in rupees since 2010, a ₹1 lakh time machine, Diwali to Diwali." {...ctx} />
    </div>
  );
}
