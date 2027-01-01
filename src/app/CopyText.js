"use client";

import React, { useState } from "react";

// Shows text (an address, signature or link) that copies `value` when tapped.
// Used instead of links to outside sites: the site only links out to Meteora.
export default function CopyText({ value, children, className = "", title = "Tap to copy" }) {
  const [done, setDone] = useState(false);
  const copy = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (!value) return;
    try {
      navigator.clipboard?.writeText(String(value))?.catch?.(() => {});
    } catch {}
    setDone(true);
    setTimeout(() => setDone(false), 1200);
  };
  return (
    <span role="button" tabIndex={0} onClick={copy} onKeyDown={(e) => e.key === "Enter" && copy(e)} title={title} className={`cursor-pointer ${className}`}>
      {done ? "Copied" : children}
    </span>
  );
}
