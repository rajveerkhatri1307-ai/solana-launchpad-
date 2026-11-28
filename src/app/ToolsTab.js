"use client";

import React from "react";
import MyPortfolio from "./MyPortfolio";
import TokenInspector from "./TokenInspector";
import HolderVisualizer from "./HolderVisualizer";
import SupplyBurnTracker from "./SupplyBurnTracker";
import RugScoreMeter from "./RugScoreMeter";
import AuthorityRevoker from "./AuthorityRevoker";
import AirdropSender from "./AirdropSender";
import CloseEmptyAccounts from "./CloseEmptyAccounts";
import VanityGrinder from "./VanityGrinder";
import AddressValidator from "./AddressValidator";
import SolanaAccountLookup from "./SolanaAccountLookup";
import TokenMetadataViewer from "./TokenMetadataViewer";
import TokenTickerPreview from "./TokenTickerPreview";
import TokenBioGenerator from "./TokenBioGenerator";
import QrShareModal from "./QrShareModal";
import TrendingHashtags from "./TrendingHashtags";
import TokenSnapshotCard from "./TokenSnapshotCard";

export default function ToolsTab() {
  return (
    <>
      <MyPortfolio />
      <TokenInspector />
      <HolderVisualizer />
      <SupplyBurnTracker />
      <SolanaAccountLookup />
      <RugScoreMeter />
      <AuthorityRevoker />
      <AirdropSender />
      <CloseEmptyAccounts />
      <VanityGrinder />
      <AddressValidator />
      <TokenMetadataViewer />
      <TokenTickerPreview />
      <TokenBioGenerator />
      <QrShareModal />
      <TrendingHashtags />
      <TokenSnapshotCard />
    </>
  );
}
