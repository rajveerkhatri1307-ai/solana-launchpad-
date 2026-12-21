# CreateCrypto — Non-Custodial Solana SPL Token Studio & Live DEX Terminal

**CreateCrypto** is a 100% self-custodial, no-code Solana SPL token creation studio and real-time market intelligence terminal. Creators can mint fixed-supply Solana tokens in 60 seconds with automatic authority revocation while traders inspect live DEX candlesticks, liquidity grades, and on-chain safety metrics.

---

## Key Features

- **60-Second No-Code SPL Token Minting (`0.01 SOL` Flat Fee):**
  - Fixed `1,000,000,000` supply (`6` decimals) minted directly to the creator's connected wallet.
  - Permanent **Mint Authority** and **Freeze Authority** revocation executed atomically at creation.
  - Decentralized IPFS metadata storage (via Pinata) supporting custom artwork, a built-in 3D emblem generator, and official social links (`X / Twitter`, `Website`, `Telegram`).
- **Real-Time Multi-Source Market Screener (2,500+ Markets):**
  - Aggregates live Solana DEX pools (GeckoTerminal & DexScreener) alongside global market tickers.
  - Real-time on-chain liquidity & volume grading (`A+`, `A`, `B`, `C`), 24h sparklines, watchlists, and price alerts.
- **Institutional Candlestick Charts (`lightweight-charts`):**
  - Interactive HTML5 canvas candlesticks (`15M`, `1H`, `1D`) with sub-penny precision, volume histograms, and live OHLC crosshair inspection.
- **On-Chain Solana Creator Utilities:**
  - **Token Safety Scanner:** Verifies on-chain Mint and Freeze authority revocation.
  - **Token Supply Burner:** Permanently burns SPL tokens strictly from the connected user's own wallet balance.
  - **Multi-Wallet Airdropper:** Batches SPL transfers to up to 12 wallets in a single transaction.
  - **SOL Rent Reclaimer:** Closes empty zero-balance token accounts to recover locked rent (`~0.002039 SOL` per account).

---

## Security & Self-Custody Architecture

- **100% Non-Custodial:** `CreateCrypto` never requests, stores, or accesses user private keys or recovery phrases. All transactions are constructed client-side and signed directly inside the user's own wallet (`Phantom`, `Solflare`).
- **Atomic On-Chain Execution:** Standard SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) and Metaplex Token Metadata (`metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s`) instructions are used exclusively.
- **Transparent Flat Fees:** All platform service fees (`0.01 SOL` token launch, `0.015–0.02 SOL` creator pass) are explicitly displayed prior to wallet signature confirmation.

---

## Tech Stack

- **Framework:** Next.js 14 (App Router), React 18, Tailwind CSS
- **Blockchain:** `@solana/web3.js` (v1), `@solana/spl-token`, `@solana/wallet-adapter-react`
- **Charting:** TradingView `lightweight-charts` v4
- **Storage & RPC:** Pinata IPFS, Helius Solana Mainnet RPC

---

## Local Development

1. Clone the repository:
   ```bash
   git clone https://github.com
   cd solana-launchpad-
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure `.env.local`:
   ```env
   NEXT_PUBLIC_TREASURY_WALLET=14jfSysw4Gds2Sznf7oP1AXLEC7ePJC79MG9gnGemAxj
   NEXT_PUBLIC_SOLANA_RPC_URL=https://helius-rpc.com
   NEXT_PUBLIC_PINATA_JWT=YOUR_PINATA_JWT
   GEMINI_API_KEY=YOUR_GEMINI_API_KEY
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
