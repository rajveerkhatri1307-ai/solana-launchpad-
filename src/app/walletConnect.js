"use client";

// WalletConnect for EVM wallets on phones: MetaMask, Trust, Rainbow… connect from Chrome or Safari
// (scan a QR code on a computer, or tap the wallet on the same phone). Off until NEXT_PUBLIC_WC_PROJECT_ID
// (a free project id from Reown, cloud.reown.com) is set. The package is loaded only when someone picks it.
// It is offered alongside the browser wallets found by evmWallets() in lifi.js, so Futures, Options and the
// cross-chain box all get it.

export const WC_PROJECT_ID = (process.env.NEXT_PUBLIC_WC_PROJECT_ID || "").trim();
export const WC_ON = /^[0-9a-f]{32}$/i.test(WC_PROJECT_ID);
export const WC_NAME = "WalletConnect";

// Arbitrum first (Hyperliquid deposits), Ethereum (Derive), then the chains the cross-chain box trades on
const CHAINS = [42161, 1, 8453, 56, 137, 10, 43114];
const METHODS = [
  "eth_sendTransaction",
  "eth_signTypedData_v4",
  "personal_sign",
  "wallet_switchEthereumChain",
  "wallet_addEthereumChain",
];

let ready = null;
function load() {
  if (!ready) {
    ready = (async () => {
      const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
      const origin = window.location.origin;
      return EthereumProvider.init({
        projectId: WC_PROJECT_ID,
        showQrModal: true,
        optionalChains: CHAINS,
        optionalMethods: METHODS,
        metadata: { name: "CreateCrypto", description: "Create and trade crypto", url: origin, icons: [`${origin}/logo.png`] },
      });
    })().catch((e) => {
      ready = null; // let the next tap try again
      throw e;
    });
  }
  return ready;
}

// An EIP-1193 provider that starts WalletConnect on first use. Asking for accounts opens the QR / wallet list;
// reading accounts without a session returns none (no popup), so "reconnect last wallet" stays silent.
export const wcProvider = {
  isWalletConnect: true,
  async request(args) {
    const p = await load();
    if (args?.method === "eth_requestAccounts") return p.enable();
    if (args?.method === "eth_accounts" && !p.session) return [];
    return p.request(args);
  },
  on(event, fn) {
    load().then((p) => p.on(event, fn)).catch(() => {});
  },
  removeListener(event, fn) {
    load().then((p) => p.removeListener(event, fn)).catch(() => {});
  },
  async disconnect() {
    if (!ready) return;
    try {
      const p = await ready;
      if (p.session) await p.disconnect();
    } catch {}
  },
};

export const wcWallet = () => ({ name: WC_NAME, icon: "/walletconnect.svg", provider: wcProvider, phone: true });

// Ends the WalletConnect session when the visitor disconnects; other wallets need nothing
export async function evmDisconnect(provider) {
  if (provider?.isWalletConnect) await provider.disconnect();
}
