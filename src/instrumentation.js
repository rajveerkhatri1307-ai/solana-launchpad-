// Runs once when the Next.js server starts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installGtGate } = await import("./gtGate");
    installGtGate();
    // pump.fun's trade feed: one budget for the whole server, open charts first
    const { installPumpGate } = await import("./pumpGate");
    installPumpGate();
    // Chart robot: keeps the charts people open ready and checks them against the live price
    const { startChartBot } = await import("./app/api/chartBot");
    startChartBot();
    // Price robot: one verified price, market cap, liquidity and % change for every coin on screen
    const { startPriceBot } = await import("./app/api/priceBot");
    startPriceBot();
    // Logo robot: a small copy of every coin's logo ready before a screen asks for it
    const { startLogoBot } = await import("./app/api/logoBot");
    startLogoBot();
    // All-chains coin robot: every actively traded coin on every chain, safety-checked (honeypots hidden)
    const { startChainCoins } = await import("./app/api/chainCoins");
    startChainCoins();
    // Fee robot: collects the treasury's earnings every 2 hours (only when FEE_BOT_SECRET is set)
    if (process.env.FEE_BOT_SECRET) {
      const { startFeeBot } = await import("./app/api/feeBot");
      startFeeBot();
    }
    // Launch alerts: every new coin and graduation to a Telegram channel (only when it's set up)
    if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHANNEL) {
      const { startLaunchAlerts } = await import("./app/api/launchAlerts");
      startLaunchAlerts();
    }
  }
}
