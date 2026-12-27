// Public, machine-readable launchpad info for trading apps and trackers (Axiom, GMGN, Photon, Jupiter,
// DexScreener, Birdeye…): every coin launched on CreateCrypto comes from the Meteora Dynamic Bonding Curve
// config(s) below, so an integrator can tag them all as "CreateCrypto". CORS-open, cached 60 s.
import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { withRpc } from "../solanaRpc";
import { addMeta, cached, findConfig, poolView } from "../curveData";
import { TREASURY_ADDRESS } from "../../treasury";
import { botKeypair } from "../feeBot";
import { siteVerdict } from "../../site/siteCheck";


export const dynamic = "force-dynamic";
const DBC_PROGRAM = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN";
const CORS = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" };

function site(req) {
  const env = (process.env.SITE_URL || "").replace(/\/+$/, "");
  if (env) return env;
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
  return host && !/^localhost|^127\./.test(host) ? `https://${host}` : "https://createcrypto.in";
}

export async function OPTIONS() {
  return new Response(null, { headers: { ...CORS, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
}

export async function GET(req) {
  const base = site(req);
  const info = {
    name: "CreateCrypto",
    website: base,
    logo: `${base}/logo.png`,
    chain: "solana",
    launchMechanism: "Meteora Dynamic Bonding Curve",
    dbcProgram: DBC_PROGRAM,
    feeClaimer: botKeypair()?.publicKey?.toBase58() || null,
    leftoverReceiver: TREASURY_ADDRESS,
    graduatesTo: "Meteora DAMM v2",
    coinLink: `${base}/c/{mint}`,
    coinWebsite: `${base}/site/{mint}`, // every coin launched here has a free one-page website (also at /site/<its ticker>)
    configs: [],
    coins: [],
  };
  try {
    const found = await findConfig();
    if (found) {
      info.configs = found.all?.length ? found.all : [found.address];
      info.feeClaimer = found.account.feeClaimer?.toBase58?.() || info.feeClaimer;
      info.coins = await cached("launchpad:coins", 60_000, () =>
        withRpc(async (connection) => {
          const client = new DynamicBondingCurveClient(connection, "confirmed");
          const lists = await Promise.all(info.configs.map((c) => client.state.getPoolsByConfig(new PublicKey(c))));
          const views = await addMeta(connection, lists.flat().map((p) => poolView(p, found.account)));
          return views.map((v) => ({
            mint: v.mint,
            name: v.name || null,
            symbol: v.symbol || null,
            image: v.image || null,
            website: siteVerdict(v.mint) === "no" ? null : `${base}/site/${v.mint}`,
            curvePool: v.pool,
            config: v.config,
            creator: v.creator,
            progress: Number((v.progress || 0).toFixed(4)),
            graduated: v.graduated,
            dammV2Pool: v.graduated ? v.dammPool || null : null,
            link: `${base}/c/${v.mint}`,
          }));
        }, { skip: ["publicnode"] })
      );
    }
  } catch (err) {
    info.error = "Could not read Solana right now";
  }
  return NextResponse.json(info, { headers: CORS });
}
