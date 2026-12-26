// Every tool on the Tools page, in one list: the page draws its tiles and search from it, the tools robot
// (api/toolsBot.js) checks each one by its number. No browser or React code here: the server reads it too.
//   n: number (never reused: favourites and the pass know a tool by it)   g: the file that draws it (ToolsTab.js)
//   cat: where it is listed   use: what it needs ("coin", "wallet" = any wallet, "own" = your connected wallet, "" = nothing)
//   k: extra words people search for   rel: tools that go well with it
export const CATS = [
  { id: "check", name: "Check a coin", sub: "Is it real, safe and really traded?" },
  { id: "create", name: "For coin creators", sub: "Prepare, launch and look after your own coin." },
  { id: "wallet", name: "Wallet", sub: "See, clean, protect and use any Solana wallet." },
  { id: "market", name: "Market", sub: "Live prices, trends and what the big money does." },
  { id: "calc", name: "Calculators", sub: "Profit, risk, tax and fees worked out for you." },
  { id: "chain", name: "Solana network", sub: "Transactions, accounts and the network itself." },
  { id: "sims", name: "Launch simulators", sub: "Try a launch, a buy or a trade on the real curve settings before you spend anything." },
];

const T = (n, g, cat, icon, t, d, use = "", k = "", rel = []) => ({ n, g, cat, icon, t, d, use, k, rel });

export const TOOLS = [
  // ---------- the launch simulators: the same bonding curve real launches use, at the live SOL price (CalculatorsTab.js)
  T(119, "sims", "sims", "Rocket", "Launch Simulator", "Launch a coin on the bonding curve and watch it fill up to graduation: your first buy, other buyers, your share and earnings.", "", "launch simulate curve graduation first buy plan creator", [120, 122, 121]),
  T(120, "sims", "sims", "Coins", "Buy on the Curve", "How many coins a buy gets and how far it moves the price, at any point before graduation.", "", "buy curve tokens price impact simulate", [119, 123]),
  T(121, "sims", "sims", "GraduationCap", "After Graduation: Path to a Market Cap", "How much net buying a graduated coin needs to reach a market cap, and what a holding sells for there.", "", "graduation pool target market cap simulate sell holding", [119, 123]),
  T(122, "sims", "sims", "Wallet", "Creator Earnings", "What a coin's creator earns from trading fees at a daily volume, on the curve and in the pool.", "", "creator earnings fees volume income simulate", [119, 121]),
  T(123, "sims", "sims", "TrendingUp", "Trade ROI Simulator", "Profit or loss of a trade from one market cap to another, with the fees on both sides.", "", "roi profit trade market cap entry exit simulate", [120, 121]),
  // ---------- new
  T(102, "next", "check", "ScanEye", "Coin X-ray", "One tap, full report: scam check, holders, creator, liquidity, real traders and a plain verdict.", "coin", "scan audit full report rug safe check everything analysis", [105, 104, 34, 41]),
  T(103, "next", "check", "Bug", "Honeypot Test (any chain)", "Can this coin really be sold? Tests its contract on Solana, Ethereum, BNB Chain, Base and more.", "", "scam rug tax sell honeypot ethereum bnb base bsc polygon arbitrum contract", [102, 104]),
  T(104, "next", "check", "BadgeCheck", "Real or Fake Coin", "Type a coin's name: see the real one with its official addresses, and the copies using its name.", "", "fake copy scam official contract address find name ticker", [103, 102]),
  T(105, "next", "check", "Swords", "Top Traders of a Coin", "Who made and lost money on a coin, wallet by wallet, from its real trades.", "coin", "smart money whales profit pnl winners snipers wallets copy", [41, 10, 102]),
  T(106, "next", "market", "Store", "Price on Every Exchange", "One coin's price on Binance, OKX, Bybit, CoinDCX, WazirX and more, and where it is cheapest.", "", "arbitrage cheapest exchange binance coindcx wazirx compare gap", [107, 76]),
  T(107, "next", "market", "IndianRupee", "India Premium", "How much more (or less) CoinDCX and WazirX charge in rupees than the world price.", "", "india rupee inr usdt coindcx wazirx premium", [106, 95]),
  T(108, "next", "calc", "PiggyBank", "Crypto SIP Back-test", "What a daily, weekly or monthly SIP in any big coin would be worth today, from its real past prices.", "", "sip dca invest monthly weekly bitcoin backtest returns rupees", [109, 89, 87]),
  T(109, "next", "calc", "Shuffle", "What If It Had Its Market Cap?", "The price of coin A if it grew to the size of coin B, from both coins' live market caps.", "", "market cap swap compare potential multiple", [85, 15]),
  T(110, "next", "calc", "Scale", "Futures Profit & Liquidation", "Profit, ROE, liquidation price and funding cost of a leveraged trade before you open it.", "", "futures leverage liquidation long short margin roe perp", [86, 111]),
  T(111, "next", "market", "Percent", "Funding Rate Scanner", "Which futures traders pay the most to hold longs or shorts right now.", "", "funding rate futures perp crowded longs shorts binance", [110, 77]),
  T(112, "next", "market", "Radar", "New Listing Radar", "Coins that exchanges started trading in the last days, and how they moved since.", "", "listing exchange new binance okx pairs", [66, 67]),
  T(113, "next", "chain", "Fuel", "Network Fees (all chains)", "What a send or a swap costs right now on Solana, Ethereum, Base, BNB Chain, Bitcoin and more.", "", "gas fee ethereum bitcoin base bnb arbitrum polygon cheap", [43, 58]),
  T(114, "next", "create", "SearchCheck", "Is My Ticker Free?", "Before you launch: which coins already use your name or ticker, and how big they are.", "", "ticker name taken unique launch symbol", [117, 21]),
  T(115, "next", "create", "AlarmClock", "Best Time to Launch", "The hours and days Solana trades most, in your own time zone, from the last 30 days.", "", "timing hour day launch when busy volume", [114, 117]),
  T(116, "next", "create", "Crop", "Logo & Banner Fitter", "Fit any picture into a perfect coin logo, a round preview and an X or DexScreener banner.", "", "logo resize crop banner header twitter dexscreener png 512", [22, 117]),
  T(117, "next", "create", "Wand2", "AI Launch Writer", "X posts, Telegram welcome, description and a story for your coin, in English, Hinglish or Hindi.", "", "ai write post tweet telegram description story hindi hinglish marketing", [23, 24, 116]),
  T(118, "next", "wallet", "ReceiptIndianRupee", "India Tax Report", "The coins you bought and sold on this site, with gain, 30% tax and 1% TDS for each sale, as a file for your CA.", "own", "tax india tds 30% ca report csv income", [94, 48]),
  // ---------- check a coin
  T(9, "scan", "check", "ShieldCheck", "Rug-Check Report", "Authorities, metadata lock, whale share and liquidity, scored out of 100.", "coin", "rug safe score audit", [102, 10, 34]),
  T(10, "scan", "check", "Users", "Top Holders & Whales", "The 20 largest accounts and who owns them, with pools and programs marked.", "coin", "whales holders concentration", [40, 11, 105]),
  T(11, "scan", "check", "Download", "Holder Snapshot (CSV)", "Every wallet holding the coin with its exact balance: ready for airdrops and rewards.", "coin", "export list holders csv airdrop whitelist", [6, 40]),
  T(12, "scan", "check", "LineChart", "Live Market Analyzer", "Price, liquidity, market cap, volume and buys against sells right now.", "coin", "price liquidity volume", [70, 71]),
  T(33, "adv", "check", "Layers", "All Pools Finder", "Every trading pool of a coin with its liquidity and volume. Spots split or fake pools.", "coin", "pools liquidity raydium meteora orca", [69, 80]),
  T(34, "adv", "check", "UserSearch", "Creator Wallet Finder", "The wallet that made a coin, when, and how much of it that wallet still holds.", "coin", "dev developer creator deployer wallet", [41, 48]),
  T(35, "adv", "check", "ListChecks", "Bulk Coin Checker", "Up to 25 coins at once: authorities, liquidity and market cap side by side.", "", "many list compare check batch", [68, 102]),
  T(40, "pro", "check", "PieChart", "Holder Distribution", "How the supply is spread: whales, dolphins, fish and shrimp, and what pools hold.", "coin", "holders spread whales", [10, 11]),
  T(41, "pro", "check", "Radar", "Early Buyers & Bundle Scanner", "The first wallets to buy, whether they bought in the launch block, and what they still hold.", "coin", "sniper bundle insider first buyers launch", [34, 105]),
  T(44, "pro", "check", "FileSearch", "Coin Details Viewer", "Everything stored about a coin: name, logo, links, authorities, royalties and creators.", "coin", "metadata logo website links", [28, 82]),
  T(82, "intel", "check", "Trash2", "Burned Supply Check", "Coins sent to Solana's incinerator, which nobody can ever spend.", "coin", "burn incinerator supply", [37, 44]),
  T(83, "intel", "check", "Gauge", "pump.fun Curve Progress", "How close a coin is to graduating, read from its bonding curve on-chain.", "coin", "pump fun bonding curve graduate", [102, 41]),
  T(81, "intel", "check", "Clock", "Coin Age & First Pool", "When the coin's first pool opened and on which DEX.", "coin", "age born created first", [34, 33]),
  T(75, "intel", "check", "Link2", "Coin Links & Socials", "The coin's website and social pages as listed on DexScreener.", "coin", "website twitter telegram social", [44, 100]),
  // ---------- creators
  T(1, "chain", "create", "ShieldOff", "Revoke Mint Authority", "Fixes the supply forever: nobody can mint more. Traders check this first. Can't be undone.", "own", "mint revoke authority supply", [2, 3, 39]),
  T(2, "chain", "create", "Snowflake", "Revoke Freeze Authority", "Gives up the power to freeze holders' coins. Pools and most buyers want this. Can't be undone.", "own", "freeze revoke authority", [1, 3, 39]),
  T(3, "chain", "create", "FileLock2", "Lock Name & Logo Forever", "Makes the coin's name, ticker and logo impossible to change. Can't be undone.", "own", "metadata immutable lock", [28, 1]),
  T(28, "adv", "create", "PenLine", "Update Name, Ticker & Logo", "Change your coin's name, ticker, logo, description or links while they aren't locked.", "own", "metadata edit change logo", [3, 44]),
  T(39, "adv", "create", "ClipboardCheck", "Live Launch Checklist", "Checks your live coin for everything buyers look for, and which tool fixes each gap.", "coin", "launch ready list", [1, 2, 3]),
  T(4, "chain", "create", "Flame", "Token Burner", "Destroys coins from your wallet forever, which lowers the total supply.", "own", "burn destroy supply", [37, 82]),
  T(5, "chain", "create", "PlusCircle", "Mint More Supply", "Makes new coins in your wallet, while you still hold the mint authority.", "own", "mint supply create", [1, 56]),
  T(6, "chain", "create", "Send", "Token Airdropper", "Send any coin to up to 500 wallets with one wallet approval.", "own", "airdrop send many wallets", [19, 59, 11]),
  T(56, "wallet", "create", "KeyRound", "Transfer Token Authority", "Hand your coin's mint or freeze authority to another wallet, such as a multisig.", "own", "authority transfer multisig", [1, 2]),
  T(57, "wallet", "create", "Snowflake", "Freeze / Thaw a Holder", "Freeze or unfreeze one holder's coins, if you still hold the freeze authority.", "own", "freeze thaw", [2, 56]),
  T(45, "pro", "create", "MessageSquare", "On-Chain Message", "A public message on Solana signed by your wallet, forever: an announcement or a proof.", "own", "memo message announce", [60, 117]),
  T(22, "growth", "create", "Sparkles", "Instant Coin Badge", "A 512px coin badge for your ticker in one tap. Press again for new colours.", "", "logo badge picture", [116, 117]),
  T(23, "growth", "create", "Share2", "X Launch Post", "A ready launch post that only claims what the blockchain confirms.", "coin", "twitter x tweet post launch", [117, 24]),
  T(24, "growth", "create", "MessageSquare", "Telegram Pinned Post", "A welcome message with your coin's address, facts and chart link.", "coin", "telegram group pin welcome", [117, 23]),
  T(25, "growth", "create", "FileText", "Coin Fact Sheet", "Name, supply, authorities and address in one block to copy.", "coin", "facts litepaper sheet", [26, 44]),
  T(26, "growth", "create", "AtSign", "Short Social Bio", "A bio under 280 characters for X, DexScreener or Telegram.", "coin", "bio dexscreener description", [25, 117]),
  T(14, "scan", "create", "Link2", "Share Links Kit", "Ready links for your coin on every big Solana site.", "coin", "links share solscan dexscreener birdeye", [100, 46]),
  T(21, "plan", "create", "DollarSign", "Launch Budget", "What launching a coin here costs in total, in SOL and dollars.", "", "cost budget launch fee", [114, 19]),
  T(17, "plan", "create", "Droplets", "Starting Price Simulator", "The first price and market cap from the SOL and coins you put in a pool.", "", "liquidity pool initial price", [18, 20]),
  T(20, "plan", "create", "PieChart", "Supply Split Planner", "How your supply divides between the pool and your own wallet.", "", "allocation tokenomics supply", [93, 17]),
  T(19, "plan", "create", "Fuel", "Airdrop Cost Planner", "The SOL an airdrop needs, if every wallet has to open a new account.", "", "airdrop cost fee", [6, 59]),
  T(93, "util", "create", "CalendarRange", "Vesting Planner", "A team unlock plan: share at launch, a cliff, then equal monthly unlocks.", "", "vesting unlock team tokenomics", [20]),
  // ---------- wallet
  T(48, "wallet", "wallet", "Briefcase", "Portfolio Value", "Every coin in any wallet at live prices, plus its SOL.", "wallet", "holdings balance worth net", [13, 53, 63]),
  T(13, "scan", "wallet", "Wallet", "Wallet Scanner", "SOL, every coin held and the empty accounts of any wallet.", "wallet", "balance tokens scan", [48, 8]),
  T(31, "adv", "wallet", "ShieldX", "Approval Revoker", "Finds sites you let move your coins and takes that permission back.", "own", "drain approve delegate security revoke", [29, 60]),
  T(8, "chain", "wallet", "Coins", "SOL Rent Reclaimer", "Closes your empty token accounts and returns the SOL locked in them.", "own", "rent close accounts get back", [29, 13]),
  T(29, "adv", "wallet", "Brush", "Dust Sweeper", "Burns tiny or dead balances you pick and returns their locked SOL.", "own", "dust clean burn close", [8, 31]),
  T(7, "chain", "wallet", "Coins", "SOL Multi-Sender", "Pay up to 500 wallets in SOL with one wallet approval.", "own", "send many pay team bulk", [59, 50]),
  T(50, "wallet", "wallet", "Coins", "Send SOL (with note)", "Send SOL to one wallet with a note they can see on-chain.", "own", "transfer pay memo", [49, 46]),
  T(49, "wallet", "wallet", "Send", "Send Tokens", "Send any coin to one wallet; its account is opened if needed.", "own", "transfer token", [50, 6]),
  T(30, "adv", "wallet", "Repeat", "Wrap / Unwrap SOL", "Turn SOL into wSOL, or stuck wSOL back into normal SOL.", "own", "wsol wrap unwrap stuck", [8]),
  T(42, "pro", "wallet", "Wallet", "Multi-Wallet Balances", "SOL and one coin's balance for up to 200 wallets at once, as a file.", "", "many wallets check csv", [59, 62]),
  T(51, "wallet", "wallet", "History", "Transaction History", "A wallet's last 25 transactions with time, result and note.", "wallet", "activity history", [32, 63]),
  T(63, "wallet", "wallet", "ArrowLeftRight", "SOL In / Out", "How a wallet's SOL changed in each of its last 30 transactions.", "wallet", "flow money in out", [64, 52]),
  T(64, "wallet", "wallet", "Repeat", "Token Transfers", "Which coins came into or left a wallet in its last 25 transactions.", "wallet", "moves transfers", [63, 51]),
  T(53, "wallet", "wallet", "CalendarClock", "Wallet Age", "When a wallet made its first transaction.", "wallet", "age old first", [48, 62]),
  T(54, "wallet", "wallet", "Search", "Token Balance Lookup", "How much of a coin any wallet holds, and its share of the supply.", "wallet", "balance holds share", [48, 42]),
  T(62, "wallet", "wallet", "GitCompare", "Compare Two Wallets", "Coins two wallets both hold, to spot linked creator or bundle wallets.", "", "linked same owner compare", [41, 53]),
  T(52, "wallet", "wallet", "Receipt", "Network Fee Spend", "What a wallet paid in Solana fees over its last 50 transactions.", "wallet", "fees paid spend", [63, 113]),
  T(55, "wallet", "wallet", "Layers", "Stake Accounts", "Every stake account a wallet controls: SOL staked, state and validator.", "wallet", "staking validator", [48, 101]),
  T(65, "wallet", "wallet", "FileDown", "Export Holdings (CSV)", "Every coin a wallet holds as a spreadsheet file.", "wallet", "csv excel download", [48, 118]),
  T(27, "growth", "wallet", "KeyRound", "Vanity Wallet Maker", "A wallet whose address starts or ends with your word, made only in your browser.", "", "vanity address custom", [60]),
  T(46, "pro", "wallet", "QrCode", "QR Code Maker", "A QR for your wallet or coin, or a payment request that opens ready in a wallet.", "", "qr pay solana pay", [50, 14]),
  T(60, "wallet", "wallet", "PenLine", "Sign a Message", "Prove you own your wallet: sign any text for free.", "own", "proof ownership sign", [61, 45]),
  T(61, "wallet", "wallet", "BadgeCheck", "Verify a Signed Message", "Check that a signed message really came from a wallet.", "", "proof verify signature", [60]),
  T(59, "wallet", "wallet", "ListChecks", "Address List Validator", "Finds invalid, repeated and program-owned addresses before an airdrop.", "", "list clean addresses check", [6, 7]),
  // ---------- market
  T(77, "intel", "market", "Sun", "SOL Market", "SOL's live price, 24h change, high, low and traded volume.", "", "solana price", [95, 78]),
  T(76, "intel", "market", "Globe", "Any Crypto Lookup", "Price, market cap and moves of any exchange coin by name.", "", "bitcoin ethereum find price", [106, 78]),
  T(66, "intel", "market", "Flame", "Most Boosted Coins", "Solana coins with the most paid DexScreener boosts right now, with their real move.", "", "boost trending paid", [67, 112]),
  T(67, "intel", "market", "Sparkle", "Newest Pools", "The latest Solana pools to open, with age, liquidity and trades.", "", "new launch pools", [66, 102]),
  T(68, "intel", "market", "Tags", "Multi-Coin Price Check", "Live price, 24h change and market cap for up to 30 coins at once.", "", "many prices list", [35, 72]),
  T(70, "intel", "market", "Scale", "Buy / Sell Pressure", "Buys against sells over 5 minutes, 1, 6 and 24 hours.", "coin", "pressure buyers sellers", [74, 105]),
  T(71, "intel", "market", "Droplet", "Liquidity Health", "Liquidity against market cap and volume: how easily a big sell moves the price.", "coin", "depth liquidity ratio", [18, 33]),
  T(72, "intel", "market", "Columns2", "Compare Two Coins", "Two coins side by side: price, change, size, liquidity and volume.", "", "versus vs compare", [109, 68]),
  T(73, "intel", "market", "ScrollText", "Recent Trades", "The last 30 real trades of a coin, with wallet and size.", "coin", "trades tape live", [105, 70]),
  T(74, "intel", "market", "Zap", "Volume Spike Check", "Is the last hour busier than this coin's usual hour?", "coin", "volume spike surge", [70, 12]),
  T(80, "intel", "market", "Building2", "Volume by DEX", "Where a coin trades: each DEX's share of its 24h volume.", "coin", "dex share raydium", [33]),
  T(69, "intel", "market", "Microscope", "Pool Inspector", "Everything about one pool by its address.", "", "pair pool address", [33]),
  T(78, "intel", "market", "TrendingUp", "Top 250: Biggest Gainers", "The biggest coins that rose most in 24 hours.", "", "gainers top winners", [79, 76]),
  T(79, "intel", "market", "TrendingDown", "Top 250: Biggest Losers", "The biggest coins that fell most in 24 hours.", "", "losers dip", [78, 76]),
  T(95, "util", "market", "IndianRupee", "SOL ↔ Rupees", "Convert SOL and rupees at the live rate.", "", "inr rupee convert", [38, 107]),
  // ---------- calculators
  T(94, "util", "calc", "Landmark", "India Crypto Tax", "30% tax with cess and 1% TDS on a sale, worked out in rupees.", "", "tax india tds", [118, 36]),
  T(36, "adv", "calc", "TrendingUp", "Trade Profit", "What a buy is worth if the market cap goes from here to there, after fees.", "", "profit pnl return", [18, 88]),
  T(86, "util", "calc", "ShieldAlert", "Position Size (Risk)", "How big a buy should be if you only risk a set share of your money.", "", "risk stop loss size", [110, 88]),
  T(87, "util", "calc", "Layers3", "Average Entry", "Your average buy price across several buys.", "", "dca average", [108, 36]),
  T(18, "plan", "calc", "Activity", "Price Impact", "How far one buy moves the price in a pool.", "", "slippage impact pool", [71, 90]),
  T(88, "util", "calc", "Target", "Break-Even Move", "How much a coin must rise just to cover fees and slippage.", "", "fees breakeven", [36, 90]),
  T(15, "plan", "calc", "TrendingUp", "Market Cap Target", "How many times a market cap must grow, and what your bag is worth there.", "", "multiple x target", [109, 85]),
  T(85, "util", "calc", "ArrowRightLeft", "Market Cap ↔ Price", "What price a target market cap means, and the other way round.", "", "supply price cap", [109, 15]),
  T(16, "plan", "calc", "ShieldCheck", "Liquidity to Market Cap", "How deep a pool is compared with the coin's market cap.", "", "ratio liquidity", [71]),
  T(37, "adv", "calc", "Flame", "Burn Impact", "What burning coins does to supply and market cap.", "", "burn supply", [4, 82]),
  T(38, "adv", "calc", "ArrowLeftRight", "Unit Converter", "SOL, lamports and dollars; coin amounts and raw units.", "", "lamports convert decimals", [95, 96]),
  T(84, "util", "calc", "Percent", "Percent Change", "The move between two prices, and the multiple.", "", "percentage", [36]),
  T(89, "util", "calc", "Sprout", "Compound Growth", "What an amount becomes after repeated gains or losses.", "", "compound interest", [108]),
  T(90, "util", "calc", "SlidersHorizontal", "Slippage: Least You Get", "The least you receive at a slippage setting.", "", "slippage minimum", [18]),
  T(91, "util", "calc", "PieChart", "LP Share Value", "What your liquidity-pool share is worth.", "", "lp liquidity share", [92]),
  T(92, "util", "calc", "Waves", "Impermanent Loss", "What providing liquidity loses against just holding.", "", "il lp loss", [91]),
  // ---------- network
  T(32, "adv", "chain", "ScanSearch", "Transaction Inspector", "Paste any transaction to see exactly what it did: money moved, fee and programs.", "", "tx signature decode", [98, 99]),
  T(98, "util", "chain", "FileCheck2", "Transaction Status", "Did a transaction go through?", "", "tx confirm failed", [32]),
  T(47, "pro", "chain", "Fingerprint", "Address Identifier", "What any Solana address is: a wallet, coin, pool, program or nothing yet.", "", "address what is", [99, 100]),
  T(99, "util", "chain", "Boxes", "Account Inspector", "Any account's owner, SOL balance, size and rent.", "", "account owner data", [47, 58]),
  T(43, "pro", "chain", "Activity", "Network Monitor", "Solana's live speed, epoch and the priority fee that gets through now.", "", "tps speed priority fee", [113, 101]),
  T(101, "util", "chain", "Hourglass", "Epoch Progress", "How far the current epoch is and when the next one starts.", "", "epoch staking reward", [43, 55]),
  T(97, "util", "chain", "Timer", "Slot → Time", "When a Solana slot happened.", "", "slot block time", [101]),
  T(58, "wallet", "chain", "Database", "Rent Calculator", "The SOL an account of any size must hold to stay free of rent.", "", "rent bytes", [99, 8]),
  T(100, "util", "chain", "ExternalLink", "Explorer Links", "Ready links for any address or transaction on the big explorers.", "", "solscan explorer", [14, 47]),
  T(96, "util", "chain", "Binary", "Base58 ↔ Hex", "Convert keys and signatures between base58 and hex.", "", "encode decode", [38]),
];

export const TOOL = new Map(TOOLS.map((t) => [t.n, t]));
export const NEW_FROM = 102; // tools with this number or higher carry a "New" mark
// Shown first until enough people have used the tools for the robot to know the favourites
export const STARTERS = [102, 103, 105, 108, 31, 8, 48, 117];

const words = (s) => String(s || "").toLowerCase().normalize("NFKD").split(/[^a-z0-9%]+/).filter(Boolean);
const HAY = new Map(TOOLS.map((t) => [t.n, { t: t.t.toLowerCase(), all: [...words(t.t), ...words(t.d), ...words(t.k)] }]));

/** Tools matching every word typed (a word may be the start of one of the tool's words), best first. */
export function findTools(q) {
  const s = String(q || "").trim().toLowerCase();
  const w = words(s);
  if (!w.length) return [];
  const out = [];
  for (const t of TOOLS) {
    const h = HAY.get(t.n);
    let score = String(t.n) === s ? 100 : 0;
    let miss = 0;
    for (const x of w) {
      if (h.t.split(" ").some((y) => y.startsWith(x))) score += 6;
      else if (h.all.some((y) => y.startsWith(x))) score += 3;
      else if (h.all.some((y) => y.includes(x))) score += 1;
      else miss++;
    }
    if (h.t.startsWith(s)) score += 5;
    if (score > 0 && !miss) out.push([score, t]);
  }
  return out.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}
