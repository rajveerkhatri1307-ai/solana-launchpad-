// CreateCrypto launch settings on Meteora's Dynamic Bonding Curve (one config, created once by
// the treasury on /admin). Every coin launched on the site follows these rules:
//  - 1B supply, 6 decimals, no mint authority (the curve program mints everything once)
//  - starts at a ~$1,560 market cap and graduates to a Meteora DAMM v2 pool at ~$10,000
//    (both are converted to SOL with the live SOL price when the config is created)
//  - 3.69% of supply reserved for the treasury ("leftover"), withdrawable after graduation
//  - 4% of supply locked for the coin's creator, released at graduation
//  - 1% trading fee on the curve, split 50/50 between treasury and creator (Meteora keeps 20%)
//  - 0.01 SOL launch fee (Meteora keeps 10%), 1% graduation fee to the treasury
//  - the graduated pool charges 1%; its LP is split 50/50 treasury/creator, permanently locked
import {
  ActivationType,
  BaseFeeMode,
  CollectFeeMode,
  DammV2DynamicFeeMode,
  MigratedCollectFeeMode,
  MigrationFeeOption,
  MigrationOption,
  TokenAuthorityOption,
  TokenDecimal,
  TokenType,
  buildCurveWithMarketCap,
} from "@meteora-ag/dynamic-bonding-curve-sdk";

// The figures live in curveFacts.js (no SDK), so pages that only show them don't download Meteora's SDK
import {
  DBC_PROGRAM_ID, CURVE_SUPPLY, CURVE_DECIMALS, START_MCAP_USD, GRADUATION_MCAP_USD, TREASURY_SHARE_PCT, CREATOR_SHARE_PCT,
  TRADE_FEE_PCT, CREATOR_FEE_SPLIT_PCT, LAUNCH_FEE_SOL, GRADUATION_FEE_PCT, MIN_FIRST_BUY_USD,
} from "./curveFacts";
export {
  DBC_PROGRAM_ID, CURVE_SUPPLY, CURVE_DECIMALS, START_MCAP_USD, GRADUATION_MCAP_USD, TREASURY_SHARE_PCT, CREATOR_SHARE_PCT,
  TRADE_FEE_PCT, CREATOR_FEE_SPLIT_PCT, LAUNCH_FEE_SOL, GRADUATION_FEE_PCT, MIN_FIRST_BUY_USD,
};

export function buildCurveParams(solUsd) {
  if (!(solUsd > 0)) throw new Error("Live SOL price unavailable");
  return buildCurveWithMarketCap({
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: TokenDecimal.SIX,
      tokenQuoteDecimal: 9,
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: CURVE_SUPPLY,
      leftover: Math.round((CURVE_SUPPLY * TREASURY_SHARE_PCT * 100) / 10000), // whole coins (3.69% = 36,900,000)
    },
    fee: {
      baseFeeParams: {
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        feeSchedulerParam: { startingFeeBps: TRADE_FEE_PCT * 100, endingFeeBps: TRADE_FEE_PCT * 100, numberOfPeriod: 0, totalDuration: 0 },
      },
      dynamicFeeEnabled: false,
      collectFeeMode: CollectFeeMode.QuoteToken,
      creatorTradingFeePercentage: CREATOR_FEE_SPLIT_PCT,
      poolCreationFee: LAUNCH_FEE_SOL,
      enableFirstSwapWithMinFee: false,
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      migrationFeeOption: MigrationFeeOption.FixedBps100,
      migrationFee: { feePercentage: GRADUATION_FEE_PCT, creatorFeePercentage: 0 },
      migratedPoolFee: { collectFeeMode: MigratedCollectFeeMode.QuoteToken, dynamicFee: DammV2DynamicFeeMode.Disabled, poolFeeBps: 100 },
    },
    liquidityDistribution: {
      partnerLiquidityPercentage: 0,
      partnerPermanentLockedLiquidityPercentage: 50,
      creatorLiquidityPercentage: 0,
      creatorPermanentLockedLiquidityPercentage: 50,
    },
    lockedVesting: {
      totalLockedVestingAmount: Math.round((CURVE_SUPPLY * CREATOR_SHARE_PCT * 100) / 10000),
      numberOfVestingPeriod: 1,
      cliffUnlockAmount: 0,
      totalVestingDuration: 1,
      cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    initialMarketCap: START_MCAP_USD / solUsd,
    migrationMarketCap: GRADUATION_MCAP_USD / solUsd,
  });
}
