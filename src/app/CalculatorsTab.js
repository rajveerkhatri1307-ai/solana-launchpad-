"use client";

import React from "react";
import TokenomicsSim from "./TokenomicsSim";
import PriceImpactSim from "./PriceImpactSim";
import ProfitTargetCalc from "./ProfitTargetCalc";
import TokenAgeFilter from "./TokenAgeFilter";
import TokenDecimalsHelper from "./TokenDecimalsHelper";
import SupplyPresets from "./SupplyPresets";
import AirdropCalculator from "./AirdropCalculator";
import SolConverter from "./SolConverter";
import MultiMintEstimator from "./MultiMintEstimator";
import SolanaRentBreakdown from "./SolanaRentBreakdown";
import GasEstimator from "./GasEstimator";
import TokenCompare from "./TokenCompare";
import LpLockGuide from "./LpLockGuide";
import DexBannerSpecs from "./DexBannerSpecs";
import SafetyChecklist from "./SafetyChecklist";
import CreatorBadgesBar from "./CreatorBadgesBar";
import CreatorSupportBanner from "./CreatorSupportBanner";
import ExternalDexLinks from "./ExternalDexLinks";
import SolanaNewsLinks from "./SolanaNewsLinks";
import HowItWorks from "./HowItWorks";
import FaqSection from "./FaqSection";

export default function CalculatorsTab({ onOpenCreate }) {
  return (
    <>
      <TokenomicsSim onOpenCreate={onOpenCreate} />
      <PriceImpactSim />
      <ProfitTargetCalc />
      <TokenAgeFilter />
      <TokenDecimalsHelper />
      <SupplyPresets onOpenCreate={onOpenCreate} />
      <AirdropCalculator />
      <SolConverter />
      <MultiMintEstimator />
      <SolanaRentBreakdown />
      <GasEstimator />
      <TokenCompare />
      <LpLockGuide />
      <DexBannerSpecs />
      <SafetyChecklist />
      <CreatorBadgesBar />
      <CreatorSupportBanner />
      <ExternalDexLinks />
      <SolanaNewsLinks />
      <HowItWorks />
      <FaqSection />
    </>
  );
}
