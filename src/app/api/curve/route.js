import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { DynamicBondingCurveClient, DAMM_V2_MIGRATION_FEE_ADDRESS, deriveDammV2PoolAddress } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { NATIVE_MINT } from "@solana/spl-token";
import { CpAmm } from "@meteora-ag/cp-amm-sdk";
import { withRpc } from "../solanaRpc";
import { getSolUsd } from "../solUsd";
import { TREASURY_ADDRESS } from "../../treasury";
import { isAddr, num, addMeta, cached, findConfig, poolView } from "../curveData";
import { botKeypair, feeBotStatus, kickFeeBot } from "../feeBot";
import { noteLogos } from "../logoBot";
import { noteSiteLaunch } from "../coinSafety";

export const dynamic = "force-dynamic";

// Bonding-curve launches (Meteora Dynamic Bonding Curve).
//   GET /api/curve                 -> the site's launch config (or null until /admin creates it)
//   GET /api/curve?mint=<mint>     -> one coin's real curve status
//   GET /api/curve?creator=<addr>  -> coins that wallet launched on the site's config
//   GET /api/curve?all=1           -> every coin on the config, with the treasury's unclaimed fees
// All figures are read from the program's accounts; nothing is estimated.

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const creator = String(searchParams.get("creator") || "").trim();
  const all = searchParams.get("all") === "1";
  // fresh=1: the creator's own coin (launch form, My Coins): never answered from the "not a curve coin" memory, so a
  // coin launched seconds ago (before this server's Solana connection saw it) is read again at once
  const fresh = searchParams.get("fresh") === "1";
  try {
    const found = await findConfig();
    const solUsd = await getSolUsd().catch(() => 0);
    const feeBot = feeBotStatus();
    kickFeeBot(); // with no settings yet it checks every 2 min, so they're created soon after the robot is funded
    if (!found) {
      return NextResponse.json({ config: null, treasury: TREASURY_ADDRESS, solUsd, feeBot }, { headers: { "Cache-Control": "no-store" } });
    }
    const cfg = found.account;
    const config = {
      address: found.address,
      solToGraduate: num(cfg.migrationQuoteThreshold),
      launchFeeSol: num(cfg.creationFee ?? cfg.poolCreationFee ?? 0),
      feeClaimer: cfg.feeClaimer?.toBase58?.() || null,
      others: found.all || [],
    };

    if (isAddr(mint)) {
      // Coins that aren't on any bonding curve are remembered for 10 min (coin pages ask for every coin)
      const miss = (globalThis.__prCurveMiss ||= new Map());
      if (!fresh && Date.now() - (miss.get(mint) || 0) < 600_000) {
        return NextResponse.json({ config, solUsd, coin: null }, { headers: { "Cache-Control": "no-store" } });
      }
      const data = await cached(`${fresh ? "mf" : "m"}:${mint}`, fresh ? 2_000 : 15_000, () =>
        withRpc(async (connection) => {
          const client = new DynamicBondingCurveClient(connection, "confirmed");
          const p = await client.state.getPoolByBaseMint(new PublicKey(mint));
          if (!p) return null;
          const c = p.account.poolState.config.toBase58() === found.address ? cfg : await client.state.getPoolConfig(p.account.poolState.config);
          const view = { ...poolView(p, c), onSiteConfig: p.account.poolState.config.toBase58() === found.address };
          if (view.onSiteConfig) noteSiteLaunch([mint]);
          // After graduation the coin trades in its Meteora DAMM v2 pool: read price and SOL there
          if (view.graduated && view.dammPool) {
            try {
              const ps = await new CpAmm(connection).fetchPoolState(new PublicKey(view.dammPool));
              const raw = (Number(ps.sqrtPrice.toString()) / 2 ** 64) ** 2;
              const coinIsA = ps.tokenAMint.toBase58() === mint;
              view.priceSol = (coinIsA ? raw : 1 / raw) * 1e-3;
              view.mcapSol = view.priceSol * view.supply;
              const vault = coinIsA ? ps.tokenBVault : ps.tokenAVault;
              view.liquiditySol = (await connection.getTokenAccountBalance(vault)).value.uiAmount || 0;
            } catch {}
          }
          return view;
        }, { skip: ["publicnode"] })
      );
      if (!data && !fresh) {
        if (miss.size > 5000) miss.clear();
        miss.set(mint, Date.now());
      }
      if (data) miss.delete(mint);
      return NextResponse.json({ config, solUsd, coin: data }, { headers: { "Cache-Control": "no-store" } });
    }

    if (isAddr(creator) || all) {
      const key = all ? "all" : `c:${creator}`;
      const list = await cached(key, 20_000, () =>
        withRpc(async (connection) => {
          const client = new DynamicBondingCurveClient(connection, "confirmed");
          const pools = all
            ? await client.state.getPoolsByConfig(new PublicKey(found.address))
            : (await client.state.getPoolsByCreator(new PublicKey(creator))).filter(
                (p) => (p.account.poolState || p.account).config.toBase58() === found.address
              );
          const out = await addMeta(connection, pools.map((p) => poolView(p, cfg)));
          out.readAt = Date.now(); // when the curves were read (the list is kept 20 s)
          return out;
        }, { skip: ["publicnode"] })
      );
      // the search finds launches by name from this copy, and the price robot prices them from it (at = when it was read on-chain)
      if (all && Array.isArray(list) && solUsd > 0) globalThis.__prSearchSite = { at: list.readAt || Date.now(), coins: list, solUsd };
      if (Array.isArray(list)) noteSiteLaunch(list.map((c) => c.mint));
      // the logo robot gets every launch's picture ready before a visitor's table asks for it
      try {
        noteLogos((list || []).map((c) => ({ baseToken: { address: c.mint }, info: { imageUrl: c.image || "" } })), 200);
      } catch {}
      return NextResponse.json({ config, solUsd, coins: list }, { headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({ config, solUsd, treasury: TREASURY_ADDRESS, feeBot }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Could not read the bonding curve" }, { status: 502 });
  }
}
