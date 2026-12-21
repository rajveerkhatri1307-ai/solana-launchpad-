// Onmeta (Indian, FIU-registered on-ramp): visitors buy SOL with UPI / IMPS straight into their own wallet.
// The site never touches the rupees or the SOL. Off until NEXT_PUBLIC_ONMETA_API_KEY (the widget key from
// Onmeta's dashboard; their v1 widget key is used in the browser) is set in Hostinger.
// Docs: docs.onmeta.in → Widget Integration. Solana's chain id there is 101 (production), 102 (staging).

export const ONMETA_KEY = (process.env.NEXT_PUBLIC_ONMETA_API_KEY || "").trim();
export const ONMETA_ENV = (process.env.NEXT_PUBLIC_ONMETA_ENV || "production").trim() === "staging" ? "staging" : "production";
export const UPI_ON = Boolean(ONMETA_KEY);
const SDK = ONMETA_ENV === "staging" ? "https://stg.platform.onmeta.in/onmeta-sdk.js" : "https://platform.onmeta.in/onmeta-sdk.js";
export const SOLANA_CHAIN_ID = ONMETA_ENV === "staging" ? "102" : "101";

let loading = null;
// Loads Onmeta's widget script once; resolves to the onMetaWidget class
export function loadOnmeta() {
  if (typeof window === "undefined") return Promise.reject(new Error("browser only"));
  if (window.onMetaWidget) return Promise.resolve(window.onMetaWidget);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK;
    s.async = true;
    s.onload = () => (window.onMetaWidget ? resolve(window.onMetaWidget) : reject(new Error("Onmeta didn't load")));
    s.onerror = () => {
      loading = null;
      reject(new Error("Onmeta didn't load. Check your connection and try again."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

// Ask any "Add money with UPI" window on the page to open (one window, mounted in the layout)
export function openUpi(detail = {}) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("pr:upi", { detail }));
}
