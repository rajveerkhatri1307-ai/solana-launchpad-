"use client";

import React, { useState } from "react";
import { Check, Copy, Mail } from "lucide-react";

// The site's public contact address (the owner's choice). Bluesky's developer guidelines ask apps that show its posts
// for one that is read regularly: reports, take-down requests and questions come here.
export const CONTACT_EMAIL = "rajveerkhatri1307@gmail.com";

// Shown as text with a copy button, never as a link that leaves the site.
export default function ContactEmail({ className = "", label = "Contact" }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {}
  };
  return (
    <span className={`inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 max-w-full ${className}`}>
      <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {label && <span>{label}:</span>}
      <span className="inline-flex items-center gap-1 min-w-0">
      <span className="select-all font-semibold break-all">{CONTACT_EMAIL}</span>
      <button type="button" onClick={copy} aria-label="Copy the contact email" title="Copy" className="p-0.5 rounded hover:bg-white/10">
        {done ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
      </span>
    </span>
  );
}
