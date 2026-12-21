# CreateCrypto — Complete Master Architecture, Revenue & Operations Manual

## 1. Core Infrastructure & Ownership
- **Brand Name:** `CreateCrypto`
- **GitHub Repository:** `rajveerkhatri1307-ai/solana-launchpad-` (Branch: `main`)
- **Hosting Platform:** Hostinger Cloud Next.js (`Node 22.x`, Auto-deployment enabled)
- **Treasury Payout Wallet (Receives 100% of Platform SOL Fees):** `14jfSysw4Gds2Sznf7oP1AXLEC7ePJC79MG9gnGemAxj`
- **Payout Lock File:** `src/app/treasury.js` (hardcoded fallback + `NEXT_PUBLIC_TREASURY_WALLET` so zero fees can ever misroute)

---

## 2. Revenue & Fee Structure (Atomic On-Chain Transfers)
Every fee is executed atomically inside the user's Solana transaction—if the fee transfer fails, the action does not execute:
1. **Token Creation (`CreateModal.js` → `mintToken.js`):**
   - **Platform Fee:** `0.01 SOL` flat per coin minted → goes to `14jfSysw4Gds2Sznf7oP1AXLEC7ePJC79MG9gnGemAxj`
   - **Token Specs:** `1,000,000,000` fixed supply, `6` decimals, Metaplex metadata + Pinata IPFS logo/socials (`X`, `Website`, `Telegram`), automatic Mint & Freeze Authority revocation.
2. **Creator Pro Tools Pass (`ToolsGate.js`):**
   - **6 Months Pass:** `0.015 SOL` (180 days access) → goes to `14jfSysw4Gds2Sznf7oP1AXLEC7ePJC79MG9gnGemAxj`
   - **1 Year Pass:** `0.02 SOL` (365 days access) → goes to `14jfSysw4Gds2Sznf7oP1AXLEC7ePJC79MG9gnGemAxj`
3. **King of the Hill Spotlight (`KingSpotlight.js`):**
   - **Spotlight Fee:** `0.25 SOL` → goes to `14jfSysw4Gds2Sznf7oP1AXLEC7ePJC79MG9gnGemAxj`

---

## 3. Hostinger Environment Variables (Exact Names Required)
Never remove the `NEXT_PUBLIC_` prefix from browser-accessible keys:
- `NEXT_PUBLIC_TREASURY_WALLET` = `14jfSysw4Gds2Sznf7oP1AXLEC7ePJC79MG9gnGemAxj`
- `NEXT_PUBLIC_SOLANA_RPC_URL` = Helius Mainnet RPC URL (`https://helius-rpc.com...`)
- `NEXT_PUBLIC_PINATA_JWT` = Pinata IPFS JWT token (must start with `NEXT_PUBLIC_`)
- `GEMINI_API_KEY` = Google Gemini API key for the AI Launch Copilot (`/api/ai`)

---

## 4. Complete File-by-File Map (`src/app/`)

### A. Layout, SEO, Wallet & Visual Atmosphere
- `src/app/layout.js` — Global SEO metadata, Google `WebApplication` JSON-LD schema, viewport config, `<AmbientGlow />`, and `<WalletContextProvider>`.
- `src/app/AmbientGlow.js` — GPU-accelerated 4-sided breathing emerald/teal edge aurora illumination.
- `src/app/WalletContextProvider.js` — Solana `ConnectionProvider` (Helius RPC) + `WalletProvider` (`Phantom`, `Solflare`, `autoConnect` enabled).
- `src/app/treasury.js` — Single source of truth for `getTreasuryPubkey()`.

### B. Homepage, Navigation & Hero
- `src/app/page.js` — Main client controller (`2,500` max markets, 30s background auto-refresh when tab is visible, Watchlist & Price Alerts persistence in `localStorage`).
- `src/app/Navbar.js` — Top navigation (`Market`, `Callouts`, `Tools`, `Calculators`, `My Coins`, and `WalletMultiButton`).
- `src/app/LiveTicker.js` — Top horizontal scrolling ticker of top 12 24h gainers.
- `src/app/HeroBanner.js` — Padre-style breathing emerald spotlight hero section + `Create Coin (0.01 SOL)` CTA.
- `src/app/MobileBottomNav.js` — Fixed mobile bottom tab bar (`pb-16 md:pb-0` clearance).
- `src/app/ComplianceFooter.js` — Non-custodial self-custody disclaimer & legal footer.

### C. Live Market Screener, Grading & Data APIs
- `src/app/api/coins/route.js` — Server-cached (`revalidate = 30`) aggregator combining 6 GeckoTerminal Solana DEX pages (Trending 1–3, New 1–3), DexScreener Boosted/Profiled Solana tokens, CoinGecko 24h sparklines, and up to 2,500 CoinPaprika global markets.
- `src/app/fetchSolanaCoins.js` — Client fetcher calling `/api/coins`.
- `src/app/MarketTerminal.js` — Filter tabs (`Top Gainers`, `Top Losers`, `Big Market Cap`, `Movers`, `Watchlist`), search bar, timeframe selector, and 100-coin pagination.
- `src/app/CoinTable.js` — Desktop 7-column Pump.fun layout (`Coin & Grade | Last 24h | Market cap | Change 24h | Volume 24h | Liquidity | Chart`) + zero-collision 2-side mobile card layout + 42-tick `JaggedSparkline`.
- `src/app/coinGrader.js` — Real-time on-chain liquidity & volume grader (`A+`, `A`, `B`, `C`).

### D. Institutional Candlestick Charts (`lightweight-charts`)
- `src/app/api/candles/route.js` — Server-side OHLCV engine resolving primary DexScreener Solana pool → GeckoTerminal OHLCV → Binance Klines → CoinPaprika historical ticks.
- `src/app/ChartModal.js` — Interactive chart modal (`15M`, `1H`, `1D`), `Candles / Area` switcher, live OHLCV crosshair readout, CA copy button, and Watchlist star toggle.
- `src/app/InteractiveChartCanvas.js` — TradingView `lightweight-charts` v4.2.1 HTML5 canvas renderer with sub-penny auto-precision and bottom volume histogram.
- `src/app/chartHelpers.js` & `src/app/pricePrecision.js` — Sub-penny price formatter (up to 9 decimals), live-close candle alignment, and multi-anchor fallback generator.
- `src/app/ChartFooterBar.js` — `5M / 1H / 6H / 24H` momentum cards + live USD-to-Token value calculator.

### E. Token Creator & 3D Emblem Studio
- `src/app/CreateModal.js` — Coin Name, Ticker, Fixed 1B Supply, Coin Story, visible `X / Twitter`, `Website`, `Telegram` inputs, and bottom `<LogoPickerBox />`.
- `src/app/mintToken.js` — Pinata IPFS image + JSON uploader + atomic Solana Mainnet SPL mint + Metaplex metadata + authority revocation transaction builder.
- `src/app/LogoPickerBox.js` & `src/app/logoMaker.js` — Custom image uploader + 512×512 HTML5 Canvas 3D metallic coin emblem generator (6 rotating luxury color themes).
- `src/app/MintSuccessView.js` — Post-mint confirmation screen with Mint Address copy & Solscan link.
- `src/app/CreatedCoinsPage.js` — Creator portfolio listing coins minted from the user's browser (`pumproyal_created_coins`).

### F. Creator Pro Tools, Callouts, Calculators & AI Copilot
- `src/app/ToolsTab.js` & `src/app/toolsActions.js` — 4 on-chain utilities: **Token Safety Scanner**, **Token Supply Burner** (strictly from connected wallet), **Multi-Wallet Airdropper** (up to 12 wallets/tx), and **SOL Rent Reclaimer** (`~0.002039 SOL` per empty token account).
- `src/app/ToolsGate.js` — Preview overlay + `0.015 SOL` (6m) / `0.02 SOL` (1y) pass gate.
- `src/app/CalloutsPage.js` — Live Solana ecosystem momentum & breakout signals feed.
- `src/app/CalculatorsTab.js` — Profit/Target Market Cap & ROI calculators.
- `src/app/LaunchCopilot.js` — Floating Gemini AI assistant for tokenomics and launch strategy.
- `src/app/HowItWorksModal.js`, `src/app/TokenomicsModal.js`, `src/app/PriceAlertModal.js` — Educational & alert modals.

---

## 5. Locked Dependencies (`package.json`)
- `next`: `14.2.18`
- `react` & `react-dom`: `^18.3.1`
- `@solana/web3.js`: `^1.95.8` (MUST stay v1 — do NOT upgrade to v2)
- `@solana/spl-token`: `^0.4.9`
- `@solana/wallet-adapter-react` / `base` / `react-ui` / `wallets`: v0.15 / v0.9 / v0.19
- `lightweight-charts`: `^4.2.1`
- `lucide-react`: `^0.468.0`

---

## 6. Strict Maintenance & Troubleshooting Rules
1. **NEVER click Hostinger's "Fix vulnerabilities" (`npm audit fix --force`):** It upgrades `@solana/web3.js` to v2 and breaks SPL token minting and wallet adapters.
2. **To Change Any Fee:** Edit `0.01` in `src/app/mintToken.js` (and label in `CreateModal.js` / `HeroBanner.js`), or edit `PLANS` in `src/app/ToolsGate.js`.
3. **To Change Payout Wallet:** Update `TREASURY_ADDRESS` in `src/app/treasury.js` AND `NEXT_PUBLIC_TREASURY_WALLET` in Hostinger hPanel.
4. **If Hostinger Doesn't Auto-Deploy After a GitHub Edit:** Open **Hostinger hPanel → Deployments** and click **`Redeploy`**, then hard-refresh (`Cmd + Shift + R` / `Ctrl + Shift + R`).
