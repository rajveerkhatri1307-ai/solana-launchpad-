// CreateCrypto launch settings on Meteora's Dynamic Bonding Curve (one config, created once by
// the treasury on /admin). Every coin launched on the site follows these rules:
//  - 1B supply, 6 decimals, no mint authority (the curve program mints everything once)
//  - starts at a ~$1,560 market cap and graduates to a Meteora DAMM v2 pool at ~$5,000
//    (both are converted to SOL with the live SOL price when the config is created)
//  - 5% of supply reserved for the treasury ("leftover"), withdrawable after graduation
//  - 5% of supply locked for the coin's creator, released at graduation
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

export const DBC_PROGRAM_ID = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN";
export const CURVE_SUPPLY = 1_000_000_000;
export const CURVE_DECIMALS = 6;
export const START_MCAP_USD = 1560;
export const GRADUATION_MCAP_USD = 5000;
export const TREASURY_SHARE_PCT = 5;
export const CREATOR_SHARE_PCT = 5;
export const TRADE_FEE_PCT = 1;
export const CREATOR_FEE_SPLIT_PCT = 50;
export const LAUNCH_FEE_SOL = 0.01;
export const GRADUATION_FEE_PCT = 1;
export const MIN_FIRST_BUY_USD = 1;

export function buildCurveParams(solUsd) {
  if (!(solUsd > 0)) throw new Error("Live SOL price unavailable");
  return buildCurveWithMarketCap({
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: TokenDecimal.SIX,
      tokenQuoteDecimal: 9,
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: CURVE_SUPPLY,
      leftover: (CURVE_SUPPLY * TREASURY_SHARE_PCT) / 100,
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
      totalLockedVestingAmount: (CURVE_SUPPLY * CREATOR_SHARE_PCT) / 100,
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
