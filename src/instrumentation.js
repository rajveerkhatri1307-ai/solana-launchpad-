// Runs once when the Next.js server starts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installGtGate } = await import("./gtGate");
    installGtGate();
    // Fee robot: collects the treasury's earnings every 2 hours (only when FEE_BOT_SECRET is set)
    if (process.env.FEE_BOT_SECRET) {
      const { startFeeBot } = await import("./app/api/feeBot");
      startFeeBot();
    }
  }
}
