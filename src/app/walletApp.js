// Is this page open inside a wallet app's own browser (Phantom, Solflare, Backpack, OKX, Bitget, Trust, Coinbase)?
// Then the visitor came from the wallet and expects it connected: WalletContextProvider loads the wallet library at
// once and WalletBridge picks that wallet (connect is the wallet's own approval the first time, silent after).
// A desktop browser with a wallet extension is not a wallet app: there the visitor still chooses.
// Returns the wallet's name as Wallet Standard registers it, "?" for an unknown wallet app, "" otherwise.
export function walletApp() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "";
  const w = window;
  const ua = navigator.userAgent || "";
  const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const known = [
    [/Phantom/i, "Phantom", () => w.phantom?.solana],
    [/Solflare/i, "Solflare", () => w.solflare],
    [/Backpack/i, "Backpack", () => w.backpack],
    [/OKApp|OKEx|OKX/i, "OKX Wallet", () => w.okxwallet],
    [/BitKeep|Bitget/i, "Bitget Wallet", () => w.bitkeep],
    [/Trust/i, "Trust", () => w.trustwallet || w.trustWallet],
    [/CoinbaseWallet|CoinbaseBrowser/i, "Coinbase Wallet", () => w.coinbaseSolana],
  ];
  for (const [re, name, has] of known) if (re.test(ua) && has()) return name;
  if (!phone) return "";
  // phones have no wallet extensions: a wallet object on the page means its app made the page
  if (w.phantom?.solana?.isPhantom) return "Phantom";
  if (w.solflare?.isSolflare) return "Solflare";
  if (w.backpack) return "Backpack";
  if (w.okxwallet) return "OKX Wallet";
  if (w.bitkeep) return "Bitget Wallet";
  if (w.trustwallet || w.trustWallet) return "Trust";
  if (w.coinbaseSolana) return "Coinbase Wallet";
  if (w.solana) return "?";
  return "";
}
