"use client";
import { useEffect } from "react";

// Sends a visitor who opened a shared coin link to the coin page (crawlers don't run this, they read the tags)
export default function OpenCoin({ target }) {
  useEffect(() => {
    window.location.replace(target);
  }, [target]);
  return null;
}
