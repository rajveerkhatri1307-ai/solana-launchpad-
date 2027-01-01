// Runs once when the Next.js server starts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Speed guard: times every answer, sees when the server is busy and puts visitors before background work
    const { startSpeedGuard } = await import("./app/api/speedGuard");
    startSpeedGuard();
    const { registerRobot } = await import("./app/api/robots");
    const { installGtGate } = await import("./gtGate");
    installGtGate();
    // pump.fun's trade feed: one budget for the whole server, open charts first
    const { installPumpGate } = await import("./pumpGate");
    installPumpGate();
    // CoinGecko: the free API allows only a few calls a minute, shared by the whole server
    const { installCgGate } = await import("./cgGate");
    installCgGate();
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
    const { startChainCheck } = await import("./app/api/chainCheck");
    startChainCheck();
    // Exchange coins robot: every coin on Binance, CoinDCX, WazirX, OKX… with its live price
    const { startCexCoins } = await import("./app/api/cexCoins");
    startCexCoins();
    // Fee robot: collects the treasury's earnings every 2 hours (only when FEE_BOT_SECRET is set)
    const feeJob = { id: "fees", name: "Fee robot", job: "Collects the treasury's launch and trading fees every 2 hours", everyMs: 2 * 3600000 };
    if (process.env.FEE_BOT_SECRET) {
      const { startFeeBot } = await import("./app/api/feeBot");
      startFeeBot();
      registerRobot({ ...feeJob, alive: () => true });
    } else registerRobot({ ...feeJob, off: "waiting for FEE_BOT_SECRET on Hostinger" });
    // Launch alerts: every new coin and graduation to a Telegram channel (only when it's set up)
    const alertJob = { id: "alerts", name: "Launch alert robot", job: "Posts every new coin and graduation to your Telegram channel", everyMs: 60000 };
    if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHANNEL) {
      const { startLaunchAlerts } = await import("./app/api/launchAlerts");
      startLaunchAlerts();
      registerRobot({ ...alertJob, alive: () => true });
    } else registerRobot({ ...alertJob, off: "waiting for the Telegram bot token and channel on Hostinger" });
    // Telegram alert robot: people's price alerts reach their Telegram even with the site closed (only with TELEGRAM_BOT_TOKEN)
    // every new Solana coin within seconds of its launch (pump.fun from the chain itself, other launchpads from Jupiter)
    const { startNewCoins } = await import("./app/api/newCoins");
    startNewCoins();

    const { startTgAlerts } = await import("./app/api/tgAlerts");
    startTgAlerts();
    // World callout robot: coins called all over the world, each one checked and followed to its real result
    const { startWorldCalls } = await import("./app/api/worldCalls");
    startWorldCalls();
    // Post and reel robot: the real X posts and Instagram reels coins are made from
    const { startSocialBot } = await import("./app/api/socialBot");
    startSocialBot();
    // Bluesky robot: open Bluesky posts about crypto, futures, gold and commodities of the last 48 hours
    const { startBlueskyBot } = await import("./app/api/blueskyPosts");
    startBlueskyBot();
    // News & forums robot: crypto and markets news headlines, Hacker News and Lemmy threads of the last 48 hours
    const { startNewsBot } = await import("./app/api/newsPosts");
    startNewsBot();
    // YouTube live robot: big Indian crypto YouTubers streaming now (official YouTube Data API; needs YOUTUBE_API_KEY)
    const { startYtLive } = await import("./app/api/ytLive");
    startYtLive();
    // pump.fun coin finder: its living coins that no trending list carries
    const { startPumpFinder } = await import("./app/api/pumpFinder");
    startPumpFinder();
    // First screen robot: the coin table's first rows ready in one answer for every new visitor
    const { startFirstScreen } = await import("./app/api/firstScreen");
    startFirstScreen();
    // Market desk robot: the whole market's totals, themes, money by chain, real earners, stablecoins, betting odds
    const { startHubData } = await import("./app/api/hubData");
    startHubData();
    // Market brain robot: years of daily candles of the biggest coins, their trends and price outlook
    const { startMarketBrain } = await import("./app/api/marketBrain");
    startMarketBrain();
    // Market statistics robot: market health, records, strength, levels and seasons from those candles
    const { startMarketStats } = await import("./app/api/marketStats");
    startMarketStats();
    // Tools robot: tries every tool on the Tools page all day with real coins and wallets
    const { startToolsBot } = await import("./app/api/toolsBot");
    startToolsBot();
    // Trade robot: tries buys, sells and limit orders all day, stands beside every review, follows every trade
    const { startTradeBot } = await import("./app/api/tradeBot");
    startTradeBot();
    const { startLaunchBot } = await import("./app/api/launchBot");
    startLaunchBot();
    // Sell guard: watches every coin on screen each second and hides one the moment it can't be sold
    const { startSellGuard } = await import("./app/api/sellGuard");
    startSellGuard();
    // Site doctor: checks every page, chart, price feed and data source, restarts stopped robots
    const { startSiteDoctor } = await import("./app/api/siteDoctor");
    startSiteDoctor();
  }
}
