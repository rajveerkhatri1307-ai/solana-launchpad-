import React from "react";

/** Bluesky's butterfly, to say where a post comes from */
export const BskyMark = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
    <path d="M5.2 3.6C7.9 5.6 10.8 9.7 12 12c1.2-2.3 4.1-6.4 6.8-8.4 1.9-1.4 5.2-2.6 5.2 1 0 .7-.4 6-.7 6.8-.9 3.1-4 3.9-6.8 3.4 4.9.8 6.1 3.6 3.4 6.3-5.1 5.3-7.3-1.3-7.9-3l-.2-.6-.2.6c-.6 1.7-2.8 8.3-7.9 3-2.7-2.7-1.5-5.5 3.4-6.3-2.8.5-5.9-.3-6.8-3.4C.4 10.6 0 5.3 0 4.6c0-3.6 3.3-2.4 5.2-1z" />
  </svg>
);
