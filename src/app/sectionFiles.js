import fs from "fs";
import path from "path";

// Which code files each big section needs (server side: read from the build's own list when layout.js is
// rendered). The page's first script starts downloading the right ones at once for a link that opens a
// section (/?coin=…, /?trade=…), instead of after the main code has loaded and run.
const SECTIONS = {
  coin: "./CoinAnalyzer",
  hub: "./HomeHubPage",
  trade: "./TradePage",
  community: "./CommunityPage",
  social: "./social/SocialPage", // the X and Instagram categories of Community
  mycoin: "./CreatedCoinsPage",
  tools: "./ToolsTab",
  launchpad: "./home/Launchpad", // Home's own pages (?home=launchpad, ?home=start)
  start: "./home/StartHere",
  // the wallet library (WalletContextProvider.js): every section waits for it, so a link to one fetches it at once too
  wallet: ["WalletContextProvider.js", "./WalletBridge"],
};

export function sectionFiles() {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(process.cwd(), ".next", "react-loadable-manifest.json"), "utf8"));
    const out = {};
    for (const [name, spec] of Object.entries(SECTIONS)) {
      const [from, file] = Array.isArray(spec) ? spec : [`${name === "social" ? "CommunityPage" : "page"}.js`, spec];
      const key = Object.keys(list).find((k) => k.endsWith(`app/${from} -> ${file}`));
      const files = (key && list[key]?.files) || [];
      const js = files.filter((f) => /^static\/chunks\/[\w./-]+\.js$/.test(f));
      if (js.length) out[name] = js.map((f) => f.slice("static/chunks/".length));
    }
    return out;
  } catch {
    return {};
  }
}
