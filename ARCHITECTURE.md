# pump.royal — Project Architecture & Owner Guide

## 1. Hosting & Deployment
- **GitHub Repository:** `rajveerkhatri1307-ai/solana-launchpad-` (Branch: `main`)
- **Hosting:** Hostinger Next.js Cloud (`Auto-deployment` enabled; click **Redeploy** in Hostinger hPanel after manual edits if needed)
- **Treasury Payout Wallet:** `14jfSysw4Gds2Sznf7oP1AXLEC7ePJC79MG9gnGemAxj` (configured in `src/app/treasury.js` + `NEXT_PUBLIC_TREASURY_WALLET`)

## 2. Environment Variables (Hostinger hPanel)
- `NEXT_PUBLIC_TREASURY_WALLET` — Receives all platform SOL fees
- `NEXT_PUBLIC_SOLANA_RPC_URL` — Helius Mainnet RPC endpoint
- `NEXT_PUBLIC_PINATA_JWT` — Pinata IPFS JWT for token logos & metadata
- `GEMINI_API_KEY` — Powers the AI Launch Copilot

## 3. File Map (Where to Edit Anything)
- **Main Layout, SEO & 4-Sided Glow:** `src/app/layout.js` & `src/app/AmbientGlow.js`
- **Homepage & Navigation:** `src/app/page.js`, `src/app/Navbar.js`, `src/app/HeroBanner.js`
- **Live Market Screener & Sparklines:** `src/app/MarketTerminal.js`, `src/app/CoinTable.js`, `src/app/coinGrader.js`
- **Market Data & Candlestick APIs:** `src/app/api/coins/route.js` & `src/app/api/candles/route.js`
- **TradingView Lightweight Charts Modal:** `src/app/ChartModal.js`, `src/app/InteractiveChartCanvas.js`, `src/app/chartHelpers.js`, `src/app/pricePrecision.js`
- **0.01 SOL Token Creator & 3D Logo Generator:** `src/app/CreateModal.js`, `src/app/mintToken.js`, `src/app/LogoPickerBox.js`, `src/app/logoMaker.js`
- **Creator Tools & Subscription Gate (0.015 SOL / 6m, 0.02 SOL / 1y):** `src/app/ToolsTab.js`, `src/app/ToolsGate.js`, `src/app/toolsActions.js`
- **Payout Address Lock:** `src/app/treasury.js`

## 4. Golden Rules Before Editing
- Never run `npm audit fix --force` (it upgrades `@solana/web3.js` to v2 and breaks SPL token minting).
- Always hard-refresh (`Cmd + Shift + R` / `Ctrl + Shift + R`) after a Hostinger build turns green.
