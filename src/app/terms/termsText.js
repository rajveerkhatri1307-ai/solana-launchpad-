// CreateCrypto's Terms of Use, Risk Disclosure and Privacy Policy as plain data: drawn by /terms and summed up in the
// first-visit window (TermsGate.js). A new TERMS_VERSION asks every visitor to agree again. Keep the figures in step with
// the code (fees, partners, country rules: CLAUDE.md).
export { TERMS_VERSION, TERMS_DATE } from "./version";

// the first-visit window: the points a visitor must see before using the site
export const KEY_POINTS = [
  ["Software, not an exchange", "CreateCrypto is a tool. We never hold your money, coins or keys. Every trade, launch and payment is signed by you in your own wallet and can't be undone."],
  ["You can lose everything", "Crypto, memecoins, futures and options are extremely risky and can fall to zero in minutes. Only use money you can afford to lose."],
  ["Not advice", "Nothing on CreateCrypto is financial, investment, tax or legal advice. Prices, charts, gains, scam checks, AI answers, forecasts and callouts can be wrong or late."],
  ["Others run the trades", "Coins are made by their creators, not by us. Trades run on independent services (Jupiter, Meteora, Lighter, Derive, LI.FI and others) under their own terms."],
  ["Your laws, your taxes", "You are 18 or older and follow the laws of your country. In India, gains on crypto are taxed at 30% with 1% TDS. Futures and options aren't for people in some countries."],
  ["No liability for losses", "CreateCrypto is provided “as is”. We are not liable for any loss of money, coins or profit, however it happens."],
];

// p = a paragraph, l = a list
export const SECTIONS = [
  {
    id: "about",
    title: "1. Who we are and what these terms cover",
    body: [
      { p: "CreateCrypto (createcrypto.in, also called “we”, “us” or “the site”) is a website run from India that offers software tools to look at crypto markets, launch coins on the Solana blockchain, and send trades to independent blockchain services from your own wallet." },
      { p: "These Terms of Use, the Risk Disclosure (section 6) and the Privacy Policy (section 15) form one agreement between you and CreateCrypto. By ticking the box in the first-visit window, or by using the site in any way, you agree to all of them. If you don't agree, don't use the site." },
      { p: "They cover every part of the site: the market tables and charts, Trade (Spot, Futures, Options), Pro Hub (Market, Chart Lab, AI Analyst, Radar), Community and Callouts, Tools, My Coins, the coin launch form, the free coin websites and promo videos, price alerts (on your device and on Telegram), the AI Copilot and anything we add later." },
    ],
  },
  {
    id: "eligibility",
    title: "2. Who may use CreateCrypto",
    body: [
      {
        l: [
          "You must be at least 18 years old and legally able to enter into a binding agreement.",
          "You must not be a person named on any sanctions list (such as those of the United Nations, India, the United States, the United Kingdom or the European Union), or acting for one.",
          "You must not use the site from a country or region where using it, or the service a feature connects to, is against the law.",
          "Futures (through Lighter) are not offered to people in the United States, Canada, the United Kingdom, China, North Korea, Russia, Ukraine, Cuba, Iran, Venezuela, Sudan, Belarus, Myanmar or Syria, as Lighter's own terms require.",
          "Options (through Derive) are not offered to US persons, people in Ontario (Canada) or Australian tax residents, as Derive's own terms require.",
          "Forex markets are not offered on CreateCrypto.",
          "It is your responsibility to know and follow the laws that apply to you. Using a VPN or any other way to get around these limits is not allowed.",
        ],
      },
    ],
  },
  {
    id: "noncustodial",
    title: "3. CreateCrypto is non-custodial software",
    body: [
      {
        l: [
          "We are not an exchange, broker, dealer, bank, payment service, investment adviser, portfolio manager or custodian. We don't take deposits, don't hold your money, coins or private keys, and can't move them.",
          "Every transaction is built for you to review and is signed by you in your own wallet (Phantom, Solflare, MetaMask or another wallet you choose). Once a transaction is on a blockchain it is final: we can't cancel, reverse or refund it.",
          "We never ask for your seed phrase or private key. Anyone who does is a scammer. Keeping your wallet, seed phrase, device and any browser trading key safe is entirely your responsibility.",
          "For Futures and Options, a trading key may be created and kept in your browser so you can trade without signing every order. It can only trade or withdraw to your own wallet address, and you can switch it off at any time. If your device or browser is compromised, that key can be misused.",
          "Before your wallet signs, the site runs a simulation of the transaction and shows you the result. A simulation is not a guarantee: prices, fees and results can change between the simulation and the moment the transaction lands.",
        ],
      },
    ],
  },
  {
    id: "partners",
    title: "4. Services run by others",
    body: [
      { p: "Most of what you do through CreateCrypto is carried out by independent services that we don't own or control. When you use them you also accept their own terms, fees and risks, and they, not us, are responsible for how they work:" },
      {
        l: [
          "Jupiter: spot trading routes, limit orders and token lists on Solana.",
          "Meteora: the bonding curves coins are launched on and the pools they move to after graduation.",
          "Lighter: futures (perpetuals) trading, deposits and withdrawals.",
          "Derive: options trading, deposits and withdrawals.",
          "LI.FI and the bridges and exchanges it uses: cross-chain trades. Circle (CCTP): moving USDC between networks.",
          "Onmeta: buying crypto with UPI, when it is switched on. Your payment, KYC and any refund are handled by Onmeta.",
          "Wallets (Phantom, Solflare, MetaMask, Trust Wallet, WalletConnect and others) and blockchain networks (Solana, Ethereum, Base, Arbitrum and others).",
          "Data sources: DexScreener, GeckoTerminal, CoinGecko, CoinPaprika, Binance, OKX, Bybit and other exchanges, pump.fun, DefiLlama, Deribit, Hyperliquid, Polymarket, RugCheck, GoPlus Security, mempool.space and others.",
          "AI providers: Google (Gemini), Groq and Anthropic (Claude), and Cloudflare for AI pictures when switched on.",
          "Telegram, X, Instagram, Bluesky, news sites and forums whose public posts are shown in Community.",
        ],
      },
      { p: "Any of these services can fail, change, pause, refuse you, charge new fees, lose funds or shut down. CreateCrypto is not responsible for their actions, failures, security or terms, or for any loss they cause." },
    ],
  },
  {
    id: "fees",
    title: "5. Fees",
    body: [
      {
        l: [
          "Spot trading: CreateCrypto adds no fee (0%). Jupiter's limit orders cost 0.1% when filled, charged by Jupiter.",
          "Cross-chain trades: CreateCrypto adds no fee. LI.FI and the bridges it uses charge their own fees, shown before you confirm.",
          "Futures: CreateCrypto adds no fee. Lighter charges no trading fee on Standard accounts today; Lighter can change this.",
          "Options: CreateCrypto adds no fee today. Derive charges its own trading and withdrawal fees.",
          "Coin launches on CreateCrypto: a 0.01 SOL launch fee and a 1% trading fee on the launch curve, shared between CreateCrypto's treasury and the coin's creator, plus a 1% graduation fee. Meteora keeps its own share. Of every coin's supply, 3.69% goes to CreateCrypto's treasury and 4% is locked for the creator, as shown in the launch form.",
          "King of the Hill: a flat ₹4,650 paid in SOL at the day's rate. The Tools pass: 0.015 SOL for 6 months or 0.02 SOL for a year.",
          "Every transaction also pays the blockchain's own network fees, which go to the network, not to us.",
          "All payments to CreateCrypto (launch fees, King of the Hill, the Tools pass) are final and not refundable, including when a coin fails, is hidden, loses value or a feature changes.",
          "We may change our fees in the future. The fee that applies is the one shown on screen before you sign.",
        ],
      },
    ],
  },
  {
    id: "risks",
    title: "6. Risk disclosure: read this carefully",
    body: [
      { p: "Using crypto in any form can lose you all of your money. You accept every one of these risks yourself:" },
      {
        l: [
          "Prices: crypto prices move very fast and can fall 90% or more, or to zero, within minutes. Past performance tells you nothing certain about the future.",
          "Memecoins and new coins: most have no real use or value behind them. Many are abandoned, manipulated or made to cheat buyers (rug pulls, honeypots, hidden mint or freeze powers, fake volume, coordinated pump-and-dumps). A coin listed or shown on CreateCrypto is not endorsed or checked by us to be safe.",
          "Liquidity: you may not be able to sell, or only at a much worse price (slippage and price impact). A coin's market cap is often far above what could ever be sold.",
          "Futures: leverage multiplies losses. Your whole margin can be liquidated by a small move. Funding payments, price gaps and thin order books can cost you more than you expect.",
          "Options: an option can expire worthless and you lose the full premium. Selling options can lose more than you received.",
          "Technology: smart contracts, wallets, bridges, networks, RPC servers and our own site can have bugs, be hacked, freeze or go offline. Funds sent to a wrong address, network or contract are usually lost for ever.",
          "Stablecoins such as USDC and USDT can lose their dollar value. Wrapped coins (for example wrapped BTC on Solana) depend on the bridge that issued them.",
          "Law and tax: laws on crypto in India and elsewhere can change at any time and can affect your ability to use, keep or sell crypto.",
          "Scams: people may impersonate CreateCrypto, coin creators or support staff. We will never message you first asking for money, your seed phrase or remote access.",
        ],
      },
    ],
  },
  {
    id: "noadvice",
    title: "7. No advice; information may be wrong",
    body: [
      {
        l: [
          "Nothing on CreateCrypto is financial, investment, trading, tax, legal or accounting advice, or a recommendation or offer to buy or sell anything. Every decision is yours alone. Speak to a qualified adviser if you need advice.",
          "Prices, market caps, liquidity, volume, % changes, charts, ATHs, ages, holders and every other figure come from third-party sources and our own automated checks. They can be delayed, incomplete or wrong.",
          "The scam and safety check is an automated filter. A coin that passes it can still be a scam or lose all its value; a coin hidden by it may be fine.",
          "AI features (AI Analyst, AI Copilot, Chart Lab's AI, the logo maker and others) produce text and pictures automatically. They can be inaccurate, out of date or made up, and must not be relied on.",
          "Forecasts, ranges, “buy or wait” levels, outlooks, back-tests and chances shown anywhere are statistics from past data. They are not predictions or promises; markets often behave differently.",
          "Callouts, signals, leaderboards, “500%+ club” lists and posts in Community are made by other people or by automated robots from public sources. They are not endorsements by CreateCrypto, can be paid promotions, and can be wrong or misleading.",
          "Price alerts, trailing stops and notifications (on the site, on your device or on Telegram) are best effort. They can arrive late or not at all. A trailing stop does not sell anything by itself: you must confirm the sale in your wallet.",
        ],
      },
    ],
  },
  {
    id: "launches",
    title: "8. Launching coins",
    body: [
      {
        l: [
          "A coin launched through CreateCrypto is created by you, the creator, on Meteora's public programs on Solana. You are solely responsible for it: its name, ticker, logo, description, links and how you promote it.",
          "You confirm the coin is not a security, investment contract, share, deposit or any regulated product, and that you will not promise buyers profits, returns, dividends or any benefit.",
          "You must have the right to use the name, logo and anything else you upload. Do not copy brands, trademarks, real people, celebrities, other coins or copyrighted characters.",
          "Coins that are sexual, hateful, violent, about hard drugs, harmful to children or otherwise unlawful are not allowed. We may refuse them a free website or promo video, hide them anywhere on the site, and report unlawful content.",
          "Launch settings (supply, curve, graduation at about $10,000 market cap, fees and supply split) are fixed in Meteora's programs and can't be changed after launch. Nothing guarantees a coin will be bought, graduate, keep any value or be listed anywhere else.",
          "The free coin website at createcrypto.in/<name> is a page we host as a service. We may change its design, move or remove it at any time. Its address is given once and isn't yours to sell or transfer.",
          "Creator earnings (trading fees, pool fees, the locked 4%) are paid by Meteora's and Jupiter Lock's programs and must be claimed by the creator's own wallet. We don't guarantee any amount.",
        ],
      },
    ],
  },
  {
    id: "conduct",
    title: "9. What you must not do",
    body: [
      {
        l: [
          "Break any law, including laws on money laundering, terrorist financing, sanctions, fraud, securities, gambling and tax.",
          "Manipulate markets: wash trading, spoofing, coordinated pump-and-dumps, fake callouts, buying with many wallets to fake interest, or misleading others to profit.",
          "Launch, promote or call out a coin to cheat buyers, or impersonate CreateCrypto, a project, a company or a person.",
          "Attack, overload, scrape at scale, reverse-engineer or try to break into the site, its servers or its robots, or get around its limits and checks.",
          "Post or upload content that is unlawful, harmful, hateful, sexual, infringing or that exposes someone's private information.",
        ],
      },
      { p: "We may limit, hide or block any coin, content, address or visitor, without notice, if we believe these terms are broken or to protect other users." },
    ],
  },
  {
    id: "tax",
    title: "10. Tax and legal duties in India",
    body: [
      {
        l: [
          "In India, crypto and other virtual digital assets are taxed: currently 30% (plus surcharge and cess) on gains, no set-off of losses, and 1% TDS on transfers above the limits set by law. Rules can change.",
          "You are responsible for working out, paying and reporting your own taxes, and for any TDS that applies to you. CreateCrypto does not deduct or pay tax on your behalf and doesn't give tax advice. Please check with your Chartered Accountant.",
          "Crypto is not legal tender in India and is not regulated by RBI or SEBI as a currency or security. CreateCrypto is not registered with any financial regulator.",
        ],
      },
    ],
  },
  {
    id: "liability",
    title: "11. No warranty and limitation of liability",
    body: [
      { p: "CreateCrypto is provided “as is” and “as available”, without warranties of any kind, express or implied, including fitness for a purpose, accuracy, availability, security or freedom from errors. We may change, pause or remove any feature at any time." },
      { p: "To the fullest extent permitted by law, CreateCrypto, its owner, operators and anyone who works on it are not liable for any loss or damage of any kind arising from or connected with your use of the site, including: trading or investment losses; loss of money, coins, profits, data or opportunity; liquidations; failed, delayed or wrong transactions; wrong prices, charts, alerts or information; scams, hacks or theft; actions of coin creators, other users or third-party services; network or blockchain failures; and changes in law." },
      { p: "Where the law does not allow us to exclude liability completely, our total liability to you for all claims together is limited to the fees you paid directly to CreateCrypto in the 12 months before the claim." },
    ],
  },
  {
    id: "indemnity",
    title: "12. Your responsibility to us",
    body: [{ p: "You agree to cover CreateCrypto and its owner and operators against any claim, loss, penalty or cost (including reasonable legal fees) that arises from your use of the site, a coin you launched or promoted, content you posted, or your breaking these terms or any law." }],
  },
  {
    id: "ip",
    title: "13. Content and trademarks",
    body: [
      {
        l: [
          "The site's design, code, text and robots belong to CreateCrypto. You may use the site for your own personal use; you may not copy or resell it.",
          "Coin names, logos and posts belong to their owners. Their appearance on the site doesn't mean they are connected with or endorsed by CreateCrypto, or the other way round.",
          "Charts use TradingView Lightweight Charts™ (copyright TradingView, Inc.). Pictures in the logo maker include Microsoft Fluent Emoji (MIT licence).",
          "If you believe something on the site infringes your rights or is unlawful, write to us at the contact address below with details and we will look at it promptly.",
        ],
      },
    ],
  },
  {
    id: "changes",
    title: "14. Changes, ending and the law that applies",
    body: [
      {
        l: [
          "We may update these terms. The date at the top shows the latest version; after a change the site asks you to agree again. Using the site after a change means you accept it.",
          "You may stop using CreateCrypto at any time. We may stop offering it, or any part of it, to anyone at any time.",
          "These terms are governed by the laws of India. Before going to court, please write to us so we can try to settle any problem. Any dispute is subject to the jurisdiction of the competent courts in India.",
          "If any part of these terms is found invalid, the rest stays in force. Not enforcing a part doesn't mean we give it up. These terms are the whole agreement between you and CreateCrypto about the site.",
        ],
      },
    ],
  },
  {
    id: "privacy",
    title: "15. Privacy Policy",
    body: [
      { p: "CreateCrypto has no accounts and no sign-up. We don't ask for your name, email, phone number or ID, and we don't sell or rent anyone's data. The site uses no advertising or analytics trackers and sets no tracking cookies." },
      {
        l: [
          "Kept in your own browser (local storage): your watchlist, alerts, settings (theme, language, currency), trade history made on this site, launched coins and similar. You can clear them at any time in your browser's settings.",
          "Your wallet address is public on its blockchain. When you connect a wallet, the site reads that public address and its public balances through blockchain servers to show your portfolio, positions and calls. Calls you make in Community are public on-chain transactions.",
          "Price alerts you turn on for your device or Telegram: our server keeps the coin, your target price, your currency and either your browser's push subscription or your Telegram chat number, so it can notify you. Turning alerts off removes them. We keep only a scrambled copy of the key your browser uses.",
          "Server logs: to protect the site from floods and attacks, the server briefly uses your IP address to count requests. Pages also send an anonymous speed report (load time, device speed) with no personal data.",
          "AI features: what you type or attach (questions, pictures, coin details) is sent to the AI provider that answers (Google, Groq or Anthropic) and handled under their policies. Don't put personal or secret information into them.",
          "Third-party services you use through the site (wallets, Jupiter, Lighter, Derive, LI.FI, Onmeta and others) receive the data they need, such as your wallet address and transactions, under their own privacy policies. Onmeta's KYC is between you and Onmeta.",
          "Pictures and posts from X, Instagram and Bluesky are loaded from those services in your browser, which may then see your visit under their own policies.",
          "The site is not meant for anyone under 18.",
          "To ask about or remove data we hold about you, write to the contact address below.",
        ],
      },
    ],
  },
  {
    id: "contact",
    title: "16. Contact and grievances",
    body: [{ p: "Questions, reports of scams or harmful content, take-down requests and grievances: write to the contact address below. We aim to acknowledge grievances within 24 hours and resolve them within 15 days." }],
  },
];
