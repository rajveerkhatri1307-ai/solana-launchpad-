# CreateCrypto (formerly pump.royal)

Brand name in all visible text is CreateCrypto (domain createcrypto.in). Internal keys keep the old `pumproyal` prefix
(localStorage keys, temp files, the King of the Hill memo `pumproyal-throne:`, agent labels): don't rename them, they hold users' data and on-chain history.

All-in-one Solana token creation, Meteora liquidity provisioning and real-time trading
terminal. Next.js 14 (App Router, `src/app/`), React 18, Tailwind, `@solana/web3.js`,
`@solana/spl-token`, `@coral-xyz/anchor`, `@meteora-ag/dynamic-bonding-curve-sdk`, Solana
Wallet Adapter, TradingView `lightweight-charts`.

Deployed on Hostinger, which auto-deploys from GitHub `main`
(`rajveerkhatri1307-ai/solana-launchpad-`).

## Core rules

- **100% real market data.** Never generate synthetic candles, "staircase" subdivisions,
  interpolated sparklines or invented price moves. Use only real Binance, GeckoTerminal,
  DexScreener, pump.fun or Solana RPC execution data. If no real data exists yet, show an
  empty/loading state, not a made-up chart.
- **Keep Web3 SDK compatibility.** Keep the `package.json` override
  `"xmlhttprequest-ssl": "2.1.2"` so Anchor and the Meteora SDK build on Hostinger.
- **Verify the build.** Run `npm run build` with zero errors before pushing to `main`.
  Don't commit `node_modules/`, `.next/` or a generated `package-lock.json`.

## Market data notes

- GeckoTerminal's free API allows ~30 requests/min per IP, and far fewer from Hostinger's
  shared address. All server calls go through `src/gtGate.js` (installed in
  `src/instrumentation.js`), which caches, de-duplicates and budgets them. Don't add
  uncached GeckoTerminal calls. Priorities by header `x-pr-prio` (removed before sending): `chart` (an opened
  chart: whole budget, waits up to 6 s), `normal` (default, 85%, waits 8 s), `warm` (chart robot, 65%) and `back`
  (sparkline backfill, 50%) never wait. pump.fun's trade feed has its own gate, `src/pumpGate.js` (`chart` > `warm` >
  `line` > `back`: shares 100/60/45/30% of an adaptive limit, default 120/min, ×0.8 on a 429 (min 30), a 20th per
  second, no waiting out a pause; newest page cached 2 s, older pages 5 min); pump.fun serves only the newest 5 pages
  (500 trades) of a coin without a login (page 6 answers 401) and keeps ~2 weeks. The feed also carries every other coin that trades on PumpSwap (coins of other launchpads,
  addresses not ending in "pump"): `inTradeFeed` in `api/feedCoins.js`, learned from the pools and lists the server reads. Hostinger's shared address gets far
  less than a home connection, so every pump.fun trade reader shares `api/tradeStore.js` (charts, the trade tape in
  `/api/live-trades`, `/api/verify-prices`, `/api/pumpfun-onchain`; only the sparkline route reads pages itself), and
  re-reads stretch with the gate's load (`ageFor`, `pumpPressure`).
- Table sparklines (`/api/sparklines`): the server records each coin's real price every
  minute (DexScreener, plus prices the coin-list routes serve via `api/priceObs.js`), adds pump.fun coins' real trades
  from pump.fun's feed (server only, needs `Origin: https://pump.fun`; matched by venue: `pump` = curve, `pump_amm` = PumpSwap; one price
  per second for the last 15 min, per 10 s for the rest of the hour, per minute before: a trade's `priceQuote` is the curve's exact price
  after it, so trades, the robot's curve reads and live chain states are one measure; a coin under an hour old on a visitor's screen (`vis`)
  has its newest trades re-read every 30 s and its line refreshed in the browser every 15 s), the price robot's exact curve reads (one
  point per change, last 30 min, `globalThis.__prFine`), and
  fills earlier hours and recording holes (restarts, nobody viewing) from GeckoTerminal 5m candles of the same pool (`fillHoles` in `sparkMath.js`, refreshed every 40 min). On a curve, where pump.fun's trades reach, a quiet stretch is truly flat:
  recorded (DexScreener/list) prices, which can lag a curve, are used only before its oldest trade read. Each line uses ONE pool (`POOLS` in the route, chosen by
  `pickTradingPool`, sticky): recorded prices, backfill and the browser fill all come from it, and the browser joins its
  part only when the pool matches. The pool is dropped at once when it stops qualifying (`eligiblePool`: a finished curve, `done` =
  the curve's on-chain complete flag via `peekCurve`, or a pool under $500) and follows the price robot's pool (`robotPool` in
  `priceBot.js`) when that one has differed for 5 min (`ROBOT_DIFF`; `flagPoolChecks` re-checks such coins early). A move (`setPool`)
  clears the old pool's history and re-reads the new one, a pump.fun coin's line ending >8% away from the robot's fresh price has its newest
  trades read at once (`catchUpTrades`, ≤ every 20 s per coin; passes reading back through the day only read older pages), and a line that
  ends ≥1.8x away from the robot's price is withheld (`servable`); both are sent to browsers as `drop: {addr: time}`, and the browser forgets every copy it holds of those lines
  (`applyDrops` in `CoinTable.js`, `forgetSparks` in `sparkStore.js`). Long no-trade gaps are drawn as a faint dotted break, never a solid slope. Visitors' browsers fill the full day
  for rows on screen (`browserSparklines.js`). Shared math is in `sparkMath.js`.
  Ready before a tab opens: `page.js` asks for every tab's first rows (newest, top gainers, 1h movers, losers, big caps; `prefetchSparks`, newest first, `fill` on
  the first request) as soon as the coin list is here, whatever page is open, every 30 s; the first screen robot (`warmTabs` in `firstScreen.js`) keeps the 60 newest
  coins, 30 biggest 1h movers and 15 losers warm with nobody on the site (items `warm: 1`: a young one re-read every 2 min, on a visitor's screen every 30 s; `fill: "warm"` reads up to 24 new coins' trades,
  waiting 9 s; they come first in `?recent=1`, which every visitor loads at start). A pump.fun coin DexScreener doesn't list yet (or refused for a moment) uses its
  live curve while the chain says it is live (`provisionalCurve`, re-checked at the next pool check). A coin the chain shows with a pump.fun curve is in the trade feed whatever its address ends in (`inFeed`), and a read pump.fun or its gate refused is tried again in seconds, not counted as "no trades". A coin with no line yet takes the trades the shared trade store already holds (`fromStore`: no request), and its first read goes at gate priority `warm` (as `line` it waited behind the chart robot). `?status=1&mint=a,b` says why each coin has (or hasn't) a line.
- pump.fun's old candle endpoints (`frontend-api-v3.pump.fun/candlesticks`,
  `swap-api.pump.fun/v2/coins/{mint}/candles`) no longer work (404/410).
  Its trade feed is now `frontend-api-v3.pump.fun/trades/solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/{mint}?limit=100`
  (max 100, older pages by `cursor`), with `priceUsd`/`valueUsd` per trade; `trades/all/{mint}` returns 400.
- A coin can be either side of a pool. Always pass `token=<mint>` to GeckoTerminal OHLCV, read trade prices by
  `from_token_address`/`to_token_address` (`gtTradePrice` in `sparkMath.js`), and skip `is_anomalous` trades.
  DexScreener's price/market cap/% change describe the pool's base token.
- DexScreener `tokens/v1/solana/{mint}` returns ONE pool (often a minor one); use `token-pairs/v1` for every pool.
  Charts and live prices use the coin's most-traded pool right now (`pickPool.js`: most trades in the last hour, then 24h volume; pools under $500 liquidity are skipped; once a coin has a PumpSwap pool its curve pair counts only with trades in the last hour); a pool quoted in another token than SOL / USDC / USDT counts only while its price is within 30% of the middle price of the coin's SOL / USDC / USDT pools (`priceSound`: JUP's $14M Meteora pool against "MM" said $1,866 a coin, the coin page opened on it). The coin link (`?coin=`) and link previews (`c/coinInfo.js`) use this rule, never the deepest pool. When GeckoTerminal has no candles, the chart is built only from pump.fun's real trades; nothing is estimated. Binance charts only for the genuine mints in `BINANCE_SOLANA_MINTS`
  (`genuineMints.js`, browser and `api/chartData.js`), with `data-api.binance.vision` / `data-stream.binance.vision` as fallback everywhere (`binance.js`: `binanceJson`, `BINANCE_WS_HOSTS`), then the coin's DEX pools.
- One live price per coin: the table's per-second quotes are shared through `liveQuotes.js` (`putQuotes`, `withLiveQuote`; `genuineNow` = `isGenuine` on the
  newest figures, so a coin drained after it was listed leaves Spot, the King banner and Signals at once; a `liqExact` 0 counts), so the ticker, King banner and Pro Hub show the same price and % as the table; the Coin Analyzer re-applies the latest live tick to loaded history, so the chart's last close equals the page price.
- Price robot (`api/priceBot.js`, started in `instrumentation.js`, every 2 s; state on `globalThis.__prPriceBot`): one verified quote (price,
  market cap, liquidity, volume, % changes) for every coin on visitors' screens (rows the table's checker and the per-second feed report, seen
  in the last 30 s, up to 300; open coin pages 60 s). A coin still on a SOL pump.fun bonding curve is priced from the curve read on-chain
  (`readCurves` in `curveState.js`, re-read every 2.5 s while on screen; status `exact`): price = virtual SOL / virtual coins × SOL/USD, market
  cap = price × supply, liquidity = the curve's REAL SOL × 2 (like pools; 0 = it holds none and the table shows "On curve"). DexScreener's copy
  of a curve can be minutes behind and never replaces it. Other coins: the newest real trades in the most-traded pool (trade store, no extra
  read), Jupiter's price (`lite-api.jup.ag/price/v3`, every 5 s, 50 per call) and DexScreener's pools (`pickTradingPool`, every 20 s,
  12 s on coin pages; read up to 10 coins per call through `latest/dex/tokens`, ≤24 expected pools per call since an answer stops at
  30 pools: a coin that came back from a full answer with fewer pools than its last read, or with >8 pools, is read alone via `token-pairs`); two that agree within 3% = `verified` (else `single` / `conflict`), only while both were read recently (Jupiter ≤15 s,
  DexScreener ≤45 s, trades ≤60 s: two stale figures agreeing on a fast mover aren't proof); answers carry `ageMs` (the price's data age)
  and the browser holds a row at a verified price against a DexScreener tick >3% away only until that data is 12 s old. % changes (`pctChanges`): each source's reference
  price (where it says the price was 24h / 1h ago = its price / (1 + change)): DexScreener's main pool and Jupiter (24h; Jupiter's
  `createdAt` gives the coin's birth, so a main pool that opened well after the coin, e.g. after graduation, never gives the coin's change).
  Two references within 3% = verified; when they disagree, the coin's real price history decides (`lookupHistory`, GeckoTerminal through
  gtGate "warm", 4 calls/min, one coin at a time, coin pages first, only while the gate isn't paused and has used under half its budget): a coin over a day old = the busiest pool that traded 24h ago: its own
  24h change from its 15m candles, put in the site's price units by its latest close (a pool >15% off the coin's price, e.g. quoted in an
  odd token, isn't used; 10% tolerance; both sources off = that pool's change, status `history`); a younger coin = its first real trade
  (pump.fun's trades when the trade store holds its whole life, else GeckoTerminal's first 1m candle; a pump.fun coin's GeckoTerminal pool
  is its curve account; 12% tolerance; both off = the source below, never a blank). Each source's reference is remembered (`S.refs`:
  10 min for a coin under a day old, whose launch price never moves; 2 min otherwise), so a figure never flips between sources as their
  reads age. While the sources disagree and history hasn't settled it, ONE source stands in, always the same for the same kind of coin
  (`pick`: a young coin off its curve = Jupiter's coin-level figure; any other = its main pool's / curve pair's own, DexScreener), status
  `single` with `pcDisputed` (first in the history queue). A young pump.fun coin that left its curve is measured from its launch price,
  from DexScreener's record of that curve (`dexFigures` keeps the coin's finished curve pair as `curve`): after a real curve life (first other
  pool opened >3 min after the curve) = the curve's last price / (1 + its h24), its first trade (matched pump.fun's own first trade to 0.05%);
  a curve bought out at launch = the curve's last price, where its pool opened. Status `history` ("first trade (its curve)") unless a source
  is within 12% (`verified`); kept all its first day (`S.refs` `cur`); it also gives the 1h of such a coin under an hour old. A launch read
  from pump.fun's own trades (whole life held) is `sure` and wins too; a GeckoTerminal first candle (can be a minute late) only verifies.
  DexScreener can leave out a pool's opening time (KEKIUS 1225, a curve quoted in a tokenised share: the pool said -51%, its launch says +430%): with the coin's own curve on record
  that pool counts as opened later, and 100+ trades on the curve as a real curve life.
  Jupiter and the pool can start counting late (JESUS 1225: Jupiter +1,216%, its pool +176%, its launch says +3,830%; KEKIUS: +703% / +1,665%
  vs +3,764%); pump.fun's `price_change_24h_bps` is not a since-launch figure for quiet coins (it reads ~0% for coins up 20-40% since launch),
  so it is never the robot's reference. 1h: DexScreener's own (`single`), checked against the first
  trade for coins under an hour old. A curve bought out at launch (complete, main pool opened within 3 min) uses the first trade in
  that pool. `/api/verify-prices` keeps the figure already on screen (another list's, e.g. pump.fun's) when it matches the real history
  and the robot's sources don't (`shownChangeMatches`, also for disputed coins). Launch prices are kept in a temp file. The browser pins the checked references (`setCheckedBaselines` in `useEverySecondPrices.js`, 3 min,
  refreshed by every check; DexScreener's ticks never re-base a pinned coin) so the per-second feed moves the % from them; the coin page computes its 24h/1h chips from `quote.pcBase`.
  Coins shown outside the table get the same check: `useCoinCheck` (priceVerifier.js) for the King banner's top 5 contenders (KingSpotlight.js)
  and the ticker's Solana coins (page.js), every 15-20 s unless the table checked them a moment ago; it pins their references and puts the
  robot's figures in the quote store, so the banner, ticker and table show one price and one % per coin whatever tab is open.
  Every % on the site is written by `fmtPct` (pctFormat.js): 2 decimals under 100%, 1 under 1,000%, whole numbers to 100,000%, then
  K/M ("+682.9K%"); `pctTitle` puts the exact figure in the cell's tooltip. A gain is never written as a multiple ("10x"): always a %
  (`times()` in `worldSources.js` writes a price ratio as a % change).
  Budgets per minute: Jupiter 40, DexScreener 80, on-chain
  reads 60 "live" (on-screen prices) + 30 "list" (coin lists, safety) with in-flight reads shared; over budget, cached states serve (live up
  to 15 s, list 60 s); an `exact` quote needs a read under 15 s old. Disagreements are logged once per 10 min per coin. Answers:
  `/api/verify-prices` (the table's checker: `priceVerifier.js`, every 8 s, 15 s on phones, corrects price >1.5% off (1% off an exact curve
  price, 4% for a curve with no on-chain answer), market cap >3% and liquidity >10% off on their own, and a 24h volume under 3/4 of the main
  pool's own (a higher figure can be a total over all pools); a price only one source gave (or sources in conflict) that is over 20 s old never replaces a row's;
  never the price of a row that got newer live data or an on-chain curve price
  (`curveSeenAt`) while the check ran, but such a row's market cap (at its own price), liquidity and volume are still corrected (not a live curve's)), `/api/pumpfun-onchain` (the per-second feed: live curves on-chain first, DexScreener
  for the rest, and a coin DexScreener has no pool for gets the robot's own recent price (`robotPrice`, source `robot`, its sources
  read <20 s ago and not in conflict; the browser asks again in 4 s); `useEverySecondPrices` asks it every second for on-screen curve coins and never shows DexScreener's curve price for them, only
  its % changes re-based with `computeLiveGrowthRates(…, refPrice)`; a coin read on-chain in the last 2 min, or that the checker found
  `exact` (`noteExactCurve`), stays a curve when one answer had to come from DexScreener (a coin never read on-chain is asked again in 20 s,
  a pool coin or finished curve, `curveDone`, in 5 min), and the checker's exact price beats any newer non-curve tick (`exactWins`); `liqExact` rows set liquidity even when 0), `/api/quote?mint=` (coin pages:
  `useLiveCandleStream` polls it every 3 s (4 s on phones); a curve's exact price mutes DexScreener's price ticks for 10 s; "✓ On-chain price" /
  "✓ Verified" chip next to the price). Status `/api/price-bot` (`?mint=` for one coin's quote and sources; `otherChains` = the robot below), card on `/admin`.
  Other chains: `api/chainCheck.js` (robot "chaincheck", state `globalThis.__prChainCheck`): the table's checker also sends up to 20 other-chain rows (`chains` in
  `/api/verify-prices`, answer `chainResults`); each coin's main pool (all-chains robot, re-read when over 15 s old via `refreshNow`) against DefiLlama's price
  (coins.llama.fi, 100 a call, every 10 s; its own price time up to 15 min old confirms, under 5 min contradicts) and GeckoTerminal's own (simple token price, 30 a call, one call
  per 15 s, gate priority warm, when the gate has room): a second source within 3% = verified, all over 10% away = conflict (logged, `recentConflicts`), else single.
  The browser corrects a row only from a verified answer under 20 s old (price >1.5%, market cap >3%, liquidity >10%, volume under 3/4), and a 24h % only
  when the pool and GeckoTerminal give it alike. The 3 s other-chain feed counts a pool's 0 liquidity as 0 (`liqExact`), so a drained pool is hidden.
  `PriceVerifiedBadge.js` shows when the table was last checked. `npm run verify:prices [site]` runs a check from the command line.
- No TradingView links: lightweight-charts' logo is off (`attributionLogo: false` in `chartTheme`, `AnalyzerChart` and `MiniCandleChart`)
  and the site footer credits TradingView Lightweight Charts™ as plain text; the coin page's TradingView tab (`BinanceTVChart.js`) has
  transparent covers over the widget's logo and snapshot button.
- Live ticks only extend real history: no candle from an empty chart, and no flat candle when the price didn't move.
- Big coins on Binance: the 20 s history refresh replaces the last candle with Binance's fetched one (keeping the shown close froze the
  chart wherever the trade stream was blocked). `useLiveCandleStream` reconnects a dropped Binance stream and, while it is silent
  for 4 s, polls Binance's REST price every 2 s (`binanceJson`), so the chart always moves with the real price.
- Chart loading (`useChartHistory.js`) is progressive: the browser's GeckoTerminal calls (chart priority, with headroom kept in `gtBrowser.js`'s per-minute window) and the server start at once, pump.fun trades join after 1 s; hovering or touching a table row prefetches its candles (`prefetchChart`), and the coin page's first ask reuses that same request (`askServerChart`: one request per coin/pool/timeframe, 15 s; the page used to send two or three identical ones, ~150 ms after the tap); the best real series shown so far is never replaced by a worse one. The last real candles of each coin/pool/timeframe are kept in localStorage (`pr_cndl_v1:`, 6 h) and shown while fresh ones load, only if saved in the last 10 minutes, and any fresh real series replaces them (a refresh never ends on an old copy). `/api/chart-candles` (thin route over `api/chartData.js`) answers from its cache at once and refreshes in the background (stale-while-revalidate, 20 s fresh, 20 min max); it asks GeckoTerminal and the shared trade store (`api/tradeStore.js`: each pump.fun coin's real trades in chain order, newest re-read only until they meet the kept ones, older pages read back once, up to 3,000 per coin, 160 coins) at the same time, continues GeckoTerminal's last candle with the same pool's newer trades (`withTradeTail`), and returns `alt` (the same trades as 5m/1m candles when the timeframe has under 8), `pool` and the robot's `check`. A candle the kept trades only partly cover (it began before the oldest kept trade) is never drawn on its own. No pool on DexScreener → GeckoTerminal's top pool, like `/api/pool-resolver`. The page asks the server before its pool lookup finishes, offers `alt`, keys its chosen pool by coin (a new coin never starts with the last coin's pool), drops its queued GeckoTerminal requests when the visitor leaves the coin (`gtBrowser.js` AbortSignal), and its 20 s refresh asks GeckoTerminal at most once a minute (the server answers the rest; earlier real candles of the same timeframe are kept, so a refresh never shortens the chart).
- Charts are ready before the click: `/api/chart-pack` (POST, ≤24 rows) returns the candles the server already holds (≤8 min old, never fetches) for the
  rows on a visitor's screen (`requestCharts` in `chartMemory.js`, called by CoinTable, bundled every 4 s); the browser keeps them in memory
  (`rememberChart`/`recallChart`, 10 min); rows on screen the server had none ready for get the same real 24 hours of 5-minute candles straight
  from GeckoTerminal in the browser (`setMissingCharts` → `warmNext` in `browserSparklines.js`, one at a time, background priority, never while a coin page is open), with the table's own 5m candles from GeckoTerminal (`keepForChart`, any coin: the 24-hour view the page opens on) and charts
  opened earlier. Everything a coin page learns (pool, safety answer, ticks) is kept with the coin it belongs to: the last coin's pools used to open the next
  coin's chart on the wrong pool. While nothing is held, the chart draws the row's real 24h line (`lineOf` → `previewLine`) until real candles arrive. A coin's link
  (`/?coin=`) starts its requests in the page's first script (`earlyScript.js` → `takeEarly` in `earlyLink.js`). `/api/chart-candles` takes `net` (GeckoTerminal
  network) for another chain's coin: only its own pool's candles, never Binance's by ticker (a PEPE copy on Ethereum used to get the real PEPE's chart); `cg`
  (CoinGecko id) for an exchange coin: Binance's candles only when its price agrees within 10%. The chart cache survives restarts (`createcrypto-charts-v1.json`).
- Chart robot (`api/chartBot.js`, started in `instrumentation.js`, every 10 s): also keeps the 60 biggest exchange coins' daily candles ready (Binance) and, while
  GeckoTerminal has room, on-screen rows of other chains; keeps the charts visitors have open (seen in the last 90 s, up to 30) and the top rows of their tables (first 12 rows of each sparkline request, `row`/`born` = the row's own pool and creation time) ready in the chart cache, reads their newest trades (`warm`), checks each chart's last close against the newest same-pool trade (else the latest observed price, `latestObserved` in `priceObs.js`; tolerance 6% on a curve, 2.5% elsewhere), rebuilds a chart that is off (at most once a minute per chart, logged as an issue) and asks the sparkline route to read trades first for small charts still missing (`globalThis.__sparkHooks`). The coin page shows "✓ Checked Ns ago" while the last check passed. Status: `/api/chart-bot` (`?mint=` for one coin), card on `/admin`.
- The table's ATH column (pump.fun-style bar) uses pump.fun `ath_market_cap` (`/api/pumpfun-exact`), CoinGecko's ATH for exchange coins, else the
  highest real price on the coin's line, tagged with the stretch the line covers ("24h", "8h"; no tag only when the line starts within 10 min of a
  young coin's birth). A line under an hour, or none = "—", never today's market cap. The bar is current market cap / that high.
- Endless coin list: `/api/jup-coins` (`api/jupCoins.js`, state `globalThis.__prJupCoins`) adds every coin Jupiter can trade with real figures (verified list every 10 min, top
  traded/trending/organic 5m-24h every minute; its newest list comes from the new-coin robot, `noteRecent`; every coin seen in those lists, and the pump.fun finder's living coins (`wantJup`), is remembered and
  read again through Jupiter's `search` (100 a call, 5 calls a turn, each coin every 4 min, a 429 waits 4 s once) while it trades ($500+ a day) and passes the rules below,
  up to 9,000 coins for a day after a list last named it: a coin no longer vanishes when it slips off a top-100 list; busiest first, `?n=2500` for phones, `?since=` = only coins read
  again after that answer, `?status=1` counters; gzip; pool coins under $1K liquidity, $200B+ caps and 50x-mcap wash
  volume dropped; a window longer than the coin's life gives no % change). It only fills gaps for coins other sources list.
  A Solana token with an exchange coin's ticker and price (USDC, JUP…) is listed once, as the exchange coin. The table grows by
  100 rows as the visitor scrolls (no pages, no count) and `CoinTable.js` draws only the rows near the screen past 150 rows.
- New coins in seconds (`api/newCoins.js`, robot "newcoins", state `globalThis.__prNewCoins`, `/api/new-coins?since=`, `?status=1` counters incl.
  why coins failed or were dropped): pump.fun's launches are heard from the chain itself (web3.js `onLogs` on pump.fun's mint authority
  `TSLvdd1…`, publicnode then mainnet-beta, `SOLANA_WS_URL` first if set; a 45 s silence switches server): name, ticker, curve, creator and the
  launch's own trades from `CreateEvent` / `TradeEvent` lines that pump.fun's program itself wrote (call stack followed through the log; the curve
  must be the coin's own PDA). The reserves are NOT taken from the launch record (its reserve fields aren't laid out the same in every launch:
  a $870 coin read as $436K): the mint and the curve account are read together from public servers (`readPublic`, 8 s timeout on every chain
  read: web3.js has none), seeded into `curveState` (`seedCurve`, SOL curves), then `checkCoins(…, { infos, noJup, fresh })` decides before the coin
  is served. About a fifth of launches are curves priced in another coin (USDC, another pump.fun coin; its mint at bytes 83..115,
  byte 82 is another flag): priced as the curve's price in that coin x its dollar price (`quoteInfo`: decimals from its mint
  account, price from its busiest DexScreener pool, else Jupiter's; 30 s), like the per-second feed. A pump.fun coin Jupiter's list
  names that the chain feed missed goes through the same curve read (`viaJup`); another launchpad's curve gets no liquidity figure
  (Jupiter's counts the unsold coins). Jupiter's `tokens/v2/recent` (30 newest, ~45 s of launches) every 6 s while someone
  watches (30 s otherwise; a 429 pauses 30 s) brings every other launchpad's new coins (checked with its record, `jup`) and the pump.fun
  coins' volume, trades, holders and logo; coins 1-30 min old are read again through `search` every 20 s. `noteJupAudit` fails a listed coin
  the moment Jupiter's audit does (answer `bad`, browser `dropSafety`). Rows are real: curve price x supply, real SOL x 2, the launch's own
  trades until Jupiter counts them; marked `fillOnly` + `newCoin` (any other list wins). `page.js` asks every 2 s on Home and Trade (4 s
  phones, 20 s elsewhere), seeds the verdicts that come with the rows, and forgets robot-only rows after an hour. Kept 2 h, 3,000 coins.
  Measured: launches on the table 1-10 s after they happen (pump.fun's own list shows 4-11 s). Each launch's logo is read from the
  metadata file its launch record names (`launchImage`, four IPFS gateways at once, never ipfs.io, 8 at a time in a queue, a miss tried again after 20 s) and handed to the logo robot before the coin is listed;
  its real line (`launchLine`: the launch's own trades, then every curve state read since, `R.line`) comes with the row (`sparks` in the
  answer → `seedLaunchSparks` in CoinTable.js) and from `/api/sparklines` while the coin has no longer line, so a row seconds old draws its
  small chart at once. Names `harmful` (socialWords.js: slurs, sexual) are never listed. A new coin is never shown with letters standing in for
  its logo (the owner's rule): the robot holds a coin until the logo robot has its picture, it failed, or 15 s
  passed (`logoOf`, `LOGO_HOLD`; status `heldForLogo`, `waitedForLogoMs`), and sends each newly ready logo with the row
  (`logos` → `seedLogos`). From Hostinger's address the public IPFS gateways refuse pictures (measured 29 Dec 2026 with
  `/api/logo-bot` → `sources`: Pinata 429, dweb.link / w3s.link / ipfs.io 403, cf-ipfs no DNS; Jupiter's icon CDN, GeckoTerminal,
  DexScreener's CDN work), so pump.fun's own gateway `pump.mypinata.cloud` is tried first, and the visitor's browser fetches
  what the robot can't: `useLogoGate` (logoStore.js, used by CoinTable) holds a row of a coin under 2 minutes old among the
  first 40 until the robot's copy or the browser's own load of the picture (`loadDirect`: Pinata, then dweb.link; `TokenLogo`
  then shows it from the cache) is in, 15 s at most. The row's logo address is the one read from the launch record before
  Jupiter's (ipfs.io). The logo robot downloads 10 at a time with 20 s per picture and tries a first miss again after 45 s
  (`MISS_FIRST`). The chart's preview takes any real line of 2+ points ("Real prices since launch").
- Coin safety (`api/coinSafety.js`, `/api/coin-safety`, browser `coinSafety.js`): a Solana coin is listed only after it passes: no mint or
  freeze authority left on, no Token-2022 trap (permanent delegate, transfer hook, non-transferable, frozen by default, pausable, transfer
  fee >5%), not `audit.isSus` on Jupiter, top holders ≤60%, and Jupiter (or a live curve, below) can sell $2 of it for SOL (background queue, ~1/s; a coin that can
  only sell $0.20 is "too little money in its pools"). A pump.fun coin on its bonding curve fails at once, from the curve read on-chain, when coins
  were bought out of it (or it is a Mayhem-mode curve, byte 81 = 1) but its real SOL can't pay a $2 sell (`curveUnsellable`; Mayhem curves keep
  ~0 real SOL, so sells fail everywhere); such a verdict (`curveNo`) is re-read after 2 min, and every passing coin is re-tested this way.
  A live SOL curve that CAN pay a $2 sell passes the sell test from the curve itself (`sellBy: "curve"`, the curve buys coins back): a coin
  launched seconds ago doesn't wait for Jupiter to list it; once it graduates its pool goes through Jupiter's test like any pool. Jupiter-"verified" coins may keep authorities and concentration; sus, no sell route,
  non-transferable and >10% transfer tax hide any coin. A market cap on paper hides too: Jupiter's liquidity under 1.5% of the market cap in the first week, 0.1% later
  (`backed`; a copy "Kaspa" shown with $12.66M liquidity had $56K of real SOL beside 97% of its own coins); other chains: `paperCap` in `coinQuality.js` (row flag `paper`). A new rule in
  `decide()` raises `RULES`, so kept passing verdicts are checked again at once. Verdicts cached 30 min (ok; 5 min for a coin under a day old, server and browser) / 6 h (bad; Jupiter's `isSus` only 10 min, `SUS_TTL` / `soon`: Jupiter flags many coins in their first minutes and clears them once its checks finish, a site launch was hidden by it), unsellable re-checked after 20 min; Jupiter liquidity under $300 (not a launch curve) fails, and a Solana coin is never decided without Jupiter's record: `readJup` marks coins whose call Jupiter refused or didn't answer (asked again after 1.5 s; Hostinger's address is refused about half the time at busy moments) and such a coin keeps a verdict that had Jupiter's record (`jupSeen`), else waits hidden (`wait`, asked again each minute; copies named Pepe / Dogecoin / ApeCoin / SOL with a DexScreener CLMM "liquidity" of $1-1,180M and $15-$7K of real money passed as safe and topped Spot's Top losers at -100%); the browser never shows a waiting Solana coin on its listed liquidity (`otherChainOk` is for other chains only);
  in a temp file and in the browser (`pr_safe_v2`). `page.js` hands every list `safeCoins` (`useSafeCoins`); search (`useCoinSearch`,
  table search), old local pools, King of the Hill (`?mint=` refuses, a failing paid king isn't shown), community calls (check refuses,
  board hides) and callouts use it too. Unchecked coins wait (hidden) unless the check can't be reached twice (then shown, so an outage
  never empties the site). Other chains: checked by `api/chainSafety.js` (GoPlus Security's free token-security API: its contract analysis and
  buy/sell simulation; hidden: honeypot, can't sell all, can't buy, buy/sell tax >10%, unpublished code, hidden owner, owner can take control
  back / change balances / set a tax per wallet / self-destruct, a creator who made honeypots, airdrop scam, copy of a known coin, and while the owner is still in control: mintable, pausable, blacklist, adjustable tax, cooldown, sell caps, proxy; wallets
  holding >60% (contracts are pools, lockers, bridges or launchpad vaults and don't count, nor locked or burnt coins: GoPlus's holder list
  can be stale for a new coin, e.g. a flap.sh vault still shown with 84%); GoPlus's trust list passes; a chain it answers "not supported"
  (code 2022, e.g. Ink) is `unchecked`; not analysed yet, or no pool it can test (`is_in_dex` 0) = `wait` (hidden), asked again in 10 min, then less often; ONE address per call (a free call answers only the
  first address: batches of 20 left 19 coins hidden as "not analysed"), 9 calls a minute, evenly spaced (the 11th is refused), visitors' screens first, then the busiest coins; ok = re-asked after 3 h, kept up to 9 h, also when
  the scanner has no answer that time; "top holders" 40 min (its holder list of a new coin is often from its first minutes: ASTERMAS "100%", really 20%); other bad 6 h; temp file). `/api/coin-safety` takes `{mint, chain}` items (key `chain:address`, EVM lowercase); chains
  GoPlus doesn't cover (`unchecked`) and an unreachable check keep the old rule: $50K+ liquidity and a pool 3+ days old. A failing coin opened by link shows a red
  "Hidden from CreateCrypto" banner and its trade box is sell-only (`sellOnly`), with no Buy button.
- Sell guard (`api/sellGuard.js`, robot "sellguard", every 1 s, state `globalThis.__prSellGuard`, status `/api/sell-guard`): watches every Solana coin on
  visitors' screens through the price robot's own fresh quotes (no extra reads) and its last 5 minutes: a curve read on-chain that can't pay a $2 sell is failed
  at once (`failCurve`); a pool coin whose liquidity is under $300, falls 60%+ or whose price falls 70%+ in 5 min gets its sell route tested now, ahead of the
  queue (`retestSell`, 24 urgent tests a minute, one per coin a minute); every on-screen pool coin is re-tested when its last test is over 15 min old (one every
  5 s). Failed coins of what was asked ride on every `/api/verify-prices` and `/api/pumpfun-onchain` answer (`bad` = `failedOf`), and the browser hides them
  (`dropSafety(bad, 3 min)`: asked again after 3 min, not 6 h). The browser's own curve stream (`curveStream.js`) hides a curve the moment a state shows it
  bought out with under $2 of real SOL (the same rule as `curveUnsellable`), and a pool whose live liquidity drops under $1K leaves through `isGenuine`.
  Measured locally: 15 coins on screen caught in 90 s, gone from the screen 1-5 s later.
- Coin table figures are the sources' own (pump.fun `price_change_24h_bps`, `volume_24h_usd`,
  `canonical_pool_liquidity_usd`; DexScreener/GeckoTerminal pools). A missing figure stays `null`
  and shows "—"; never derive 1h/6h from 24h or estimate volume/liquidity from market cap. A coin younger than a window
  (24h/1h) shows its real change since its first trade only from coin-level sources (pump.fun's API, Jupiter's stats: rows carry
  `lifeStart`) or its curve, tagged with its age in the table (`WinTag` `life`: "19h") and in Spot (`figures()` `life`); a pool that
  opened after the coin started trading elsewhere gives no such figure (`gateByAge` nulls it, "—"). `page.js` keeps each window's
  last known figure 10 min (`keepKnownChanges`, re-based to the new price; `pcAt` per window) when a later list has none, and a
  coin's age is the earliest of its lists' (`earliestTime`). `src/app/coinQuality.js` (`isGenuine`) hides coins
  whose market cap isn't backed by liquidity/trading, and 1000%+ gains that trading didn't drive.
  GeckoTerminal no longer sorts pools by price change (only `h24_volume_usd_desc`, `h24_tx_count_desc`).
- Graduated pump.fun coins: DexScreener and GeckoTerminal keep listing the finished curve pair (its address is the curve account)
  frozen at the pre-graduation price, often ~10x the real price with a big fake "24h gain". `api/curveState.js` reads curve
  accounts on-chain (`complete` flag, reserves; 100 per RPC call): `/api/pumpfun-live` picks each coin's pair from every pair
  seen (`pickCand`: never a finished curve, then the `pickPool.js` rule) and looks up the real pools of finished coins, and both
  coin-list routes run `applyCurveTruth` (graduated coins re-priced from their most-traded real pool when the row came from a curve,
  a pool under $500 or is >20% off it, up to 200 coins, pools cached 2 min in `poolsOf`; finished-curve rows with no real pool dropped, live SOL curves priced from their reserves (liquidity = the curve's real SOL × 2) with % changes
  re-based, and `gateByAge`: a window longer than the pool's life is null). `npm run verify:prices` flags >5% off a verified
  price and >20% off a single source.
- Bonding-curve coins (DexScreener `dexId: "pumpfun"`, GeckoTerminal dex `pump-fun`) are reported with $0
  liquidity; tag them `onCurve` so `isGenuine` doesn't hide them (most 1000%+ runners are on the curve). Other launchpads' curves
  (`curveDex.js` `isOtherCurve`: meteora-dbc, bags-fm, raydium-launchlab, letsbonk-fun, boop-fun, moonshot/moonit; DexScreener meteoradbc,
  launchlab) are curve rows too, with no liquidity figure: GeckoTerminal's "reserve" for them is $0 or counts the unsold coins (≈ market cap);
  every list feed blanks it or, where a feed requires real liquidity (`solanaFeeds.js`, solana-gainers/-discovery, moonshot runners), skips the pool.
  `browserDiscovery.js` adds GeckoTerminal trending/new pools fetched by each visitor's browser, then sweeps
  ~175 more GeckoTerminal pool pages (top volume/tx, trending, new, each Solana DEX) in the background.
- All-chains coin robot (`api/chainCoins.js`, started in `instrumentation.js`, every 5 s; state on `globalThis.__prChainCoins`): finds every
  coin being traded on any chain: GeckoTerminal's global trending (5m/1h/6h/24h, 3 pages) and newest pools (5 pages), and each of ~35
  networks' trending (24h/1h) and most-traded pools (gtGate priority `back`, one call per 30 s while the gate has room), plus DexScreener's latest profiles, boosts,
  top boosts, community takeovers and ads (every minute); a GeckoTerminal page refused for want of budget is asked again next turn (3 tries).
  Visitors' desktop browsers scout too (`chainScout.js`: one GeckoTerminal list of another chain every 25 s at background priority,
  random start, never while a chart is open; addresses reported once a minute by POST `/api/all-chains` → `scoutCoins`: known chains
  and address formats only, ≤150 per report, ≤400 new a minute, ≤1,500 waiting; each coin is read and checked by the robot itself). Each new coin's pools are read once (`token-pairs/v1/{chain}/{addr}`, 5 every 5 s,
  again every 30 min, and at once when its main pool vanishes): main pool = `pickTradingPool`, age = its first pool's opening; main pools
  re-read 30 at a time per chain (`latest/dex/pairs`, busiest first, two batches every 5 s, each coin at most every 4 min); a row is served only
  while its pool was read in the last 30 min. The list survives restarts (deploys) in a temp file (`createcrypto-chain-coins-v1.json`, saved
  every 3 min). `rowFromPair`: a main pool that opened >10 min after the coin's first pool has no
  window longer than its life; one that is the first pool carries `lifeStart` (not on Solana:
  a Solana coin's since-launch change comes from coin-level sources and the price robot, never one DexScreener pool). Each coin's main-pool
  reads are kept as its mini chart (`notePoint` → `chainSpark`, one point a minute at most, 25 h, 400 points, 3,000 coins, restarts with a new main pool; saved every 6 min to `createcrypto-chain-lines-v1.json`, ≤150 points each, so a deploy doesn't blank them; coins on a visitor's screen (`noteWanted`, items with `vis`) have their pool read every 2 min before any other, the rest every 4 min):
  `/api/sparklines` serves it for items carrying `chain` (CoinTable sends up to 40 other-chain rows besides 120 Solana ones, and its tab prefetch
  too), marked partial when it starts late; the browser's GeckoTerminal fill (`browserSparklines.js`) takes on-screen rows with no line first
  and asks again after 1 min when nothing came back. Pools are compared with `sameAddr` (sparkMath.js): an EVM pool is the same pool in any letter case (DexScreener writes it mixed-case, GeckoTerminal lowercase; a plain `!==` dropped the browser's full day for the server's few points). The GeckoTerminal sweep runs one list every 30 s and skips while the gate is paused or
  has sent 12+ calls in the last minute (charts and the price robot's history checks come first). Dropped: under $1K liquidity, no volume for a day, unseen
  in every source for 2 days, an address with no pool; 8,000 coins at most; stablecoins (USD-tickers, or a coin holding $1.00 all day) and wrapped majors are never DEX rows. Other-chain
  coins are served only after `chainSafety` passed them (`chainSafe`); Solana coins it finds ride as `fillOnly` (like Jupiter's: another
  list's row wins) and pass the browser's usual Solana check. `/api/all-chains` (gzip, rebuilt every 15 s: the top of each table tab, i.e. 700 busiest,
  500 biggest 24h gainers, 400 newest, 400 biggest 1h movers, so phones don't download thousands of rows; `?chain=` one chain's list, 2,000 at
  most; `?status=1` the robot's and the checker's counters); `page.js` loads it every 60 s (phones 2 min). Rows key EVM addresses lowercase
  (`applyCoinBatch`; the same address on two chains keeps the busier coin). The Market table has a chain picker (`pr_chain_v1`, All chains or
  one; Trending/New/Movers/Watchlist… not Big Market Cap) listing the chains its rows hold (`chainName` in `chains.js`). On-screen
  other-chain rows get live prices from their main pool every 3 s (5 s on phones; `pollOtherChains` in `useEverySecondPrices.js`: DexScreener
  `latest/dex/pairs`, 30 pools of one chain per call, chains in turn, `dexNews` so copies never zigzag; a late pool's longer windows keep the
  row's own figure).
- `/api/search` finds any coin on any chain by name, ticker or contract address (the site's own listed coins first (`ownCoins`, the index in `worldCalls.js`): DexScreener often refuses Hostinger's address; with those to show, the others get 2.5 s; exchange coins from the robot; CoinGecko's index only when it knows none, and
  only coins with $10K+ traded a day: the index is full of dead namesakes; DexScreener search and
  `latest/dex/tokens/{addr}`, pump.fun `coins/search-v2`, GeckoTerminal `search/pools` without a network filter, and
  the Solana bonding curve on-chain); the browser also asks DexScreener directly. Coins carry `chainId` (DexScreener
  id; `chains.js` maps it to GeckoTerminal networks, labels and explorers). Non-Solana coins chart, sparkline and
  list trades from GeckoTerminal in the browser; Solana-only panels (safety, holders) stay hidden for them.
  Links use `?coin=<addr>&chain=<id>`. The site never shows a total coin count. Search hits skip `isGenuine` but carry `suspect` (shown as RISKY).
  pump.fun's `coins?sort=`, `coins/for-you` and `coins/{mint}` return 404; `coins/currently-live` and
  `coins/search-v2?searchTerm=` work (search-v2 also returns other chains: filter `chain_id`).
- Exchange coins' Age is their real launch date from `/api/coin-ages` (CoinPaprika `started_at`, else CoinGecko `genesis_date`, else first trade day;
  top coins pre-collected in `api/coinAgesSeed.json`, others looked up one coin at a time and kept in a temp file). No published date shows "—", never "1y+". In Big Market Cap the
  Liquidity/Trades columns become Supply and From ATH (CoinGecko), since exchange coins have no single pool.
- Exchange coins robot (`api/cexCoins.js` + `api/exchanges.js`, started in `instrumentation.js`, every 5 s; state `globalThis.__prCex`, file
  `createcrypto-exchange-coins-v1.json`): every coin traded on Binance, OKX, Bybit, KuCoin, Gate, Bitget, MEXC, and (listing only) CoinDCX, WazirX,
  Coinbase. Who a coin is, supply, market cap, ATH, 24h line: CoinGecko (14 pages of 250 in turn). Price, 24h change and where it trades: the exchanges'
  own public price lists (every 60 s; 3 min when nobody looks). A pair is tied to a coin only when ticker AND price agree (without a usable price: ticker +
  full name); "1000X" pairs are scaled; `ALIAS` = an exchange's own ticker for a CoinGecko coin (BEAMX = BEAM, BTTC = BTT, RONIN = RON…); a ticker ending in
  UP/DOWN/3L is a leveraged token only when no coin has that ticker (SYRUP was dropped as one). Exchange markets none of CoinGecko's pages match, with real
  trading, are looked up: CoinGecko's full coin index (`coins/list`, once a day, kept in `createcrypto-cg-index-v1.json`), the exchange's own name narrows a
  crowded ticker (BB, ACH), and every second page turn reads up to 100 such coins by id (`readExtras`, page 99; each ticker's likeliest coin first; a
  refused call marks nothing tried): CoinGecko gives some traded coins no market cap (FTX Token, Alchemy Pay, BounceBit, WBTC), so its pages never held them;
  they show "—" as market cap. `?why=id,…` says why a coin is or isn't listed (`$TICKER` = what the robot knows of a ticker). Listed: the 250 biggest and coins with
  $10K+ daily volume ($50K+ when only Gate/MEXC list them; every coin CoinDCX or WazirX list from $100, the owner's rule: every CoinDCX coin on the site); ids of 32+
  characters (funds, share certificates) are left out: the site tells an exchange coin from a contract address by its id being under 32 characters.
  1h change from the robot's own minute record once it is an hour long, else CoinGecko's. CoinSwitch has no public coin list.
  Rows carry `cex: { supply, athPct, ath, on: [exchanges], live }` (`ath` = the all-time high's own price, so "from ATH" moves with the live price) (`live` "binance" = the browser follows Binance's stream; "bn" or another exchange =
  `/api/cex-live`), `cexMore` outside the top 250, and `createdAt` (+ `firstTrade`) from `coinAges.js`. Routes: `/api/cex-coins` (`from`, `n`, `ex`, `sort`,
  `top=1`, `id`, `q`, `india=1`, `status=1`), `/api/cex-live?ids=` (`bn=1` also prices Binance's coins, for browsers that can't hear its stream;
  `useCexLive.js` asks for on-screen rows every 3 s), `/api/cex-market?id=` (order book + trades; `&tf=&end=` candles; `&venues=1` its price on every exchange, facts, and its futures market on Lighter). `/api/big-coins` serves the robot's
  top 250; the browser reads CoinGecko/Binance itself only when the server has none (`browserBigCoins`). Exchange rows are keyed by CoinGecko id
  (`GLOBAL_<id>`; several coins share a ticker). In the table a small exchange coin that also trades in a DEX pool here ($20K+) is shown as its DEX row
  with the exchange figures (`withCex`). Big Market Cap has an exchange picker (`pr_exchange_v1`) and loads 250 more coins at a time while scrolling.
  Charts of coins not on Binance: `cexCandles` (`exchange_ohlcv`, the page shows e.g. "OKX feed").
- CoinGecko calls from the server all go through `src/cgGate.js` (4-12 a minute, `x-pr-prio` chart > normal > back; a 429 pauses as long as it says).
- SOL/USD comes from `api/solUsd.js` (Binance → CoinGecko → DexScreener). Never fall back
  to a hard-coded SOL price.

## Security

- Terms (the owner's rule, like pump.fun): on the first visit `TermsGate.js` (imported directly by `page.js`, never a `lazyPart`: it must show with the first screen; its points are in the small `terms/keyPoints.js`; a small square box, 380 px, the points scroll inside it with a thin scrollbar `.terms-scroll`) shows six key points and a tick ("18 or older, read and
  agree"); the site can't be used until it is ticked. Kept as `pr_terms_v1` `{v}` (kept, not a view key); a new `TERMS_VERSION` (`terms/version.js`, tiny: `page.js`
  imports it) asks everyone again. The full Terms of Use, Risk Disclosure and Privacy Policy are data in `terms/termsText.js`, drawn by `/terms` (`/privacy`,
  `/risk` redirect to its sections; "risk" is in the coin sites' `RESERVED`), linked in the site footer. Keep its fees, partners and country rules in step with
  the code and bump the version when they change. Written to Indian rules (IT Act s.79 + IT Rules 2021 3(1)(b) banned-content list and
  grievance times, DPDP Act 2023 rights, ASCI's VDA risk line `ASCI_LINE`, also in the footer and first in the window; Contract Act s.28: no shortened claim
  periods; no unilateral arbitrator). Written by Claude, not a lawyer: the owner was told to have it checked and to add their name as Grievance Officer.

- Every POST body is read through `api/reqBody.js` (`bodyJson(req, max)` / `bodyText`): Next.js route handlers have no size limit of their own,
  so a plain `req.json()` would hold a 1 GB body in memory. New POST routes use it with a limit fitting the route.
- Anything the server downloads from an address a visitor or a coin's metadata gave (logos, the Copilot's `read_webpage`, launch-form logo
  links, Telegram pictures, tool data) goes through `publicFetch` (`api/publicFetch.js`): http(s) on ports 80/443 only, no credentials, and
  every connection's address is checked at connect time (`lookup: guardedLookup`), redirects too, so a name that answers with an internal or
  cloud-metadata address (DNS rebinding) is refused. Never `fetch()` such an address directly.
- Per-visitor limits: `api/visitor.js` (`visitorIp`: x-real-ip, else the LAST X-Forwarded-For entry, the one the host's proxy appended; the
  first entry is whatever the caller typed; `tooMany(req, bucket, perMin)`; `overDailyCap`). Flood-level only (Indian mobile networks share
  addresses). `LIMIT_MODE` "on" enforces ("watch" only counts would-be refusals, `/api/speed-guard` → `limits`); on Hostinger x-real-ip is
  the host's own (a typed one is replaced) and equals the last X-Forwarded-For entry, no CDN in front (checked Dec 2026). The server's own
  robots carry `x-pr-self` (a random per-process key from `selfToken()` in speedGuard.js) and are never counted. `/api/speed-guard?me=1`
  shows how the address reached the server (header kinds only, never an address).
- Security headers on every answer (`next.config.mjs`): X-Frame-Options SAMEORIGIN + CSP `frame-ancestors 'self'; object-src 'none';
  base-uri 'self'` (no other site can frame the Buy buttons), nosniff, Referrer-Policy, HSTS, Permissions-Policy (geolocation, usb, serial,
  hid, bluetooth off; the microphone stays for voice input). No strict script-src: Onmeta, the Lighter WASM signer and X/Instagram frames need more.
- Next.js 14.2.35 (the last 14.x). Advisories still open for 14.x need 15.5+/16 (React 19, async request APIs: a major move): image
  optimizer (`images.unoptimized`, `/_next/image` answers 404), Server Actions (none used), middleware (none), Windows hosting: don't apply.
- Links drawn from outside data must be http(s) (a `javascript:` link would run as this site): coin websites (`link()` in curveData,
  `Social` in CoinSite.js), Copilot sources, coin links (`classify`).
- The removed `/api/king` route accepted any coin as king without payment; King of the Hill is only `/api/king-throne` (on-chain payments).
- `speedGuard.js`: an `unhandledRejection` never stops the server (counted, last error in status); a heartbeat file
  (`createcrypto-alive-v1.json`, every 30 s) tells the next start how the last process ended (`restartReasons24h`, `lastRestarts`: new
  version / crashed / stopped / killed without warning by the host, with `peakRssMB` since the heartbeat before, every 10 s), and memory
  pressure also counts the host's cgroup cap (`memoryCapMB`; Hostinger shows none). First log (28 Dec 2026): the host stopped the server every
  2-5 minutes at 670-850 MB (some killed outright, some exit 0), which explains ~56 restarts a day; `memoryParts` in the status shows heap vs
  outside-heap memory. sharp runs with `cache(false)` and `concurrency(1)`.
- Partners' country rules (checked Dec 2026), shown on the screens: Lighter's terms bar the US, Canada, UK, China, North Korea, Russia,
  Ukraine, Cuba, Iran, Venezuela, Sudan, Belarus, Myanmar, Syria and sanctioned persons (Futures "How it works"); Derive's bar US persons,
  Ontario, Australian tax residents and sanctioned persons (Options note). India is in neither list. Jupiter has announced the end of its
  keyless free API (lite-api.jup.ag; date postponed, not set): the site's spot trading, prices and token lists use it, so when Jupiter sets the
  date the site needs Jupiter's paid plan (a free key is 60 calls a minute for the whole site).
- No server route builds or signs a visitor's transaction; only the fee robot holds a key (`FEE_BOT_SECRET`). The browser-side Helius key
  (`NEXT_PUBLIC_SOLANA_RPC_URL`) is public by design: restrict it to createcrypto.in in Helius's dashboard.

## Speed

- Speed guard (`api/speedGuard.js`, started first in `instrumentation.js`): times every answer per route, watches the event loop, CPU and memory, and sets the
  ease level (`easeLevel()` in `api/robots.js`: 1 = busy, robots skip background work; 2 = only what visitors look at), frees stores under memory pressure
  (`onMemoryShort`). `askSelf(url)` asks this same server. Browsers send one timing beacon per visit (`speedWatch.js` → POST `/api/vitals`; no personal data)
  and ease themselves on a slow device (`browserEase()`, `<html data-ease>` stops decoration only). Status `/api/speed-guard`.
- Robots register and report in `api/robots.js` (`registerRobot`, `beat`; `off` = why it isn't running). The site doctor (`api/siteDoctor.js`) checks every page,
  feed and data source (its own pages every 5 min, sources every 10, a miss again within a minute; two misses = a problem), restarts stopped robots and keeps the
  incident log. Status `/api/site-health`, panel `admin/RobotsPanel.js`; owner alerts need `TELEGRAM_ADMIN_CHAT`. New pages or sources get a line in `OWN` / `OUT`.
- First screen robot (`api/firstScreen.js`): the coin table's first 40 rows in one ~20 KB answer (`/api/first-screen`: safe rows by true 24h gain, the price robot's
  figures and reference prices, scam-check verdicts, thinned small charts, logos on a first visit), kept ready even with nobody on the site; `earlyScript.js` asks for it
  in the page's first script, `takeHome()` hands it to `page.js` (rows drawn ~0.4 s after opening on a fast line, before ~2-3 s). List rows arriving later keep the checked
  references (`withCheckedRefs`), so a gain never flips to another list's figure. It also keeps the other tabs' small charts ready (`warmTabs`, see Table sparklines).
- A finished launch curve is never a coin's market: `pickTradingPool` skips a curve pair that went quiet while a real pool opened after it trades (`leftCurve`), the
  all-chains robot also reads the curve's on-chain finished flag; a pool that opened well after the coin never gives its 24h change (`no24h`).
- Logos (`TokenLogo.js`): the logo robot (`api/logoBot.js`, started in `instrumentation.js`) hears every coin list the server serves (`noteLogos`, called by
  `observePrices`, jup-coins, big coins, search and the all-chains robot), downloads each logo from the address the list gave (else the coin's on-chain metadata,
  `logoLookup.js`; another chain's coin with no picture: GeckoTerminal's token record, `gtLogos`, 30 per call, gate priority back, one call per 4 s) and keeps it as a 96px WebP (7,000 in memory, 4,000 saved in `createcrypto-logos-v1.json`). `/api/logo-batch` sends a whole screen of them in one
  answer (`logoStore.js`: bundled every 60 ms, kept in IndexedDB `pr_logos_v1` 14 days); only when it has none does the browser try the picture's own hosts. Browsers send
  coin addresses only, never picture addresses. `hd` (big logos) shows the small copy, then the original. Pictures found by ticker are for exchange coins only (a DEX coin
  calling itself ETH must not get Ethereum's logo). `publicFetch.js`: anything downloaded from an address in a coin's metadata goes through it (public
  internet addresses only, size limit), and `logoCache.js` always redraws the picture (an SVG passed through could run a script as this site). Status `/api/logo-bot`.
  ipfs.io answers "429, switching to a service worker gateway only" (checked 29 Dec 2026), and most pump.fun launches point there: every IPFS
  address goes through Pinata's gateway first (`gateway.pinata.cloud`, then dweb.link / w3s.link; ipfs.io last), in the browser's `TokenLogo`
  fallbacks, the logo cache, metadata reads, coin websites and link previews.
- A link that opens a section (`?coin=`, `?trade=`, `?hub=`, `?community=`, `?mycoin=`) starts downloading that section's code in the page's first script: `sectionFiles.js`
  reads the file names from the build's `react-loadable-manifest.json` when `layout.js` is rendered (`earlyScript(sectionFiles())`).
- Fresh start (the owner's rule: a refresh shows the site new, only money stays): `earlyScript.js` clears `VIEW_KEYS` / `VIEW_PREFIXES` on every load
  (Spot category, chain and exchange pickers, Futures market tabs, chart wall, compare baskets, Chart Lab's recent orders, coin page drawings `pr_draw_v1:`,
  the Copilot chat) from both storages before anything reads them, so they last for the visit only. Which page is open (`PAGE_KEYS`: section and Home page in
  `pr_where_v1` (sessionStorage, written by `page.js`), Pro Hub tab and Market page, AI Analyst page, Trade tab, Community category and tab) survives a refresh
  or Back (`window.__prWhere`, restored by `page.js`; the visitor stays on the same page with fresh data) and is cleared on a new visit (Home). On a refresh
  the address drops every parameter but `KEEP_ON_RELOAD` (coin, chain, mycoin, tool, for, ref), so a link's old section never wins over where the visitor
  was. Kept: trades, futures and options keys and accounts, alerts, launched coins, the visitor's lists (watchlist, favourites, follows, pins, notes, saved
  layouts and strategies), preferences (theme, language, currency, hidden balances) and data caches. A new saved key is a view (`VIEW_KEYS`) or a page
  (`PAGE_KEYS`) unless it is one of those. Chart Lab starts with a clean chart (no automatic drawings).
- Update bar (`UpdateBar.js`, in `page.js`): a build stamp (`NEXT_PUBLIC_BUILD_STAMP`, set in `next.config.mjs`) is baked into the page; an open tab asks `/api/build`
  every 3 minutes while visible and on coming back, and when the server runs a newer build shows "CreateCrypto was updated" + Refresh. Never reloads by itself
  (a phone wallet leaves the page while a trade is signed).
- `withCheckedChanges` (priceBot.js): the coin lists carry the % changes the price robot has already checked, so a row is right in its first frame.
- The first download holds only the market table (241 KB instead of 743 KB): every other section (coin page, Pro Hub, Trade, Tools, Community, My Coins,
  launch form, Copilot) is a `lazyPart` (`lazyPart.js`). `preloadIdle` downloads their files (link prefetch, not run) once the page has loaded and runs
  them one by one only after the visitor's first touch, click, key or scroll (`onFirstUse` in `firstUse.js`, 25 s at most), so opening one later is instant
  and the first seconds stay free (Lighthouse phone score 54 → ~92-97 locally, Dec 2026). The coin page (`CoinAnalyzer`) is mounted only while a coin is open. A section
  whose file vanished in a deploy is asked for twice, then the page reloads once. Never import those sections statically into `page.js`, and keep heavy
  libraries (Meteora SDKs, Anchor, lightweight-charts) out of the table's code.
- Coin links (`api/coinLinks.js`, `/api/coin-links`, browser `coinLinks.js`): each coin's own website / X / Telegram as small icons under its name in the
  coin tables (pump.fun style; new tab, never opens the chart). Heard from the lists the server already reads (`heardLinks` → `noteLinks`: pump.fun's search,
  Jupiter's token records, DexScreener pairs incl. the price robot's reads); a Solana coin on screen that no list gave links for has its metadata file read
  (`metaUris` / `metaJson` in `logoLookup.js`: twitter / telegram / website). Only x.com / twitter.com, t.me, and a public https website that isn't a launchpad,
  explorer or social page (`classify`); a coin with none shows no icons. Kept in a temp file (`createcrypto-coin-links-v1.json`) and the browser (`pr_links_v1`).
- `CoinTable.js` rows are memoized `CoinRow`s; ages use one shared clock (`AgeText`), price flashes are per row, and
  `MarketTerminal.js` reuses a row's object while its live figures are unchanged. Keep it that way.
- Table rows are keyed by coin address, and `MarketTerminal.js` keeps the row order between re-sorts (Trending re-ranks on
  its 6s block shuffle, Big Market Cap every 15s): re-sorting on every live tick moved and rebuilt rows constantly. No
  `backdrop-blur` on the sticky header/phone bar (animated children made the blur re-render every frame).
- Continuous animations must move only `transform`/`opacity` (no animated SVG attributes, box-shadow, filters or
  background-position on many elements): the old per-row sparkline ping kept the page repainting. `AmbientGlow.js`
  (site illumination, night and day palettes: drifting aurora ribbons, still edge flames, a slowly turning halo ring behind the top, corner
  flares brightening in turn, fire plumes flickering along the bottom edge, comets crossing the top, rising embers that drift, glowing rim;
  the Home page (`setGlow("home")` from `page.js`, Home's first page only) adds stronger fire, more embers and shockwaves from the top) follows this rule; its CSS lives in `globals.css`. The Community page turns it purple (`setGlow("community")` from `page.js` sets `<html data-glow>`, AmbientGlow swaps to its `comm`/`commLight` palette and fades in), and the Community header has its own rotating purple rim, drifting glows, sweep and sparks (`.comm-*` in `globals.css`; feed/tabs/marquee/side panel have still neon glows, a light runs along the feed's top, new callouts flash purple; phones and reduce-motion keep the still picture). Phones and reduce-motion get the still picture
  (`.amb-desk` layers hidden). Full-screen fading layers were tried and cost too much on weak computers: keep the flames still.
- Mini charts on screen are live (pump.fun style): every real price redraws a row's chart at once, and in between `LiveSparkline`
  (CoinTable.js, the only part that subscribes to the shared clock, and only while on screen, `isOnScreen`) runs the line on to now as
  often as that is visible: every second for a coin a couple of minutes old (2 s on phones), every few minutes for a 24h line (step =
  the line's seconds per ~0.6 px), carrying the last real price only while it is the row's live price. The end is an HTML head
  (`.spark-head`, moved by transform with a short glide) with the `.spark-live` pulse, and each new real price flashes it green/red
  (`.spark-tick`). The live price continues a line by one market: a curve coin's line takes any real move, a 90% crash in one trade
  too (its row price is the curve's own, on-chain); a pool coin whose row is priced from the very pool its line comes from (the server's
  line or this browser's own fill: `SERVER_POOL`/`BROWSER_POOL` vs `rowPoolFor` = the pool of the row's last DexScreener tick, else its
  verified or main pool) takes moves up to 10x either way; any other row only within 10%.
  Coins still on a SOL pump.fun curve move with each trade: `curveStream.js` follows the curve accounts of on-screen curve coins (up to
  40) over ONE browser WebSocket (`wss://solana-rpc.publicnode.com`, else `NEXT_PUBLIC_SOLANA_WS_URL` / mainnet-beta; accountSubscribe,
  "confirmed"), prices each new state like the robot (virtual SOL / virtual coins x the SOL/USD the server used, mcap = price x supply,
  liquidity = real SOL x 2) and hands the latest state per coin to the feed every 500 ms (1 s on phones). Each state carries its slot:
  `/api/pumpfun-onchain` curve answers carry the slot the robot read them at (plus the curve account and `solUsd`), and an answer older
  than the newest state shown never replaces it (`streamSlot`/`noteSlot`), so prices and lines only move forward. PumpSwap pools are not
  streamed: their vault balances differ 1-3% from real trade prices. The old per-page socket (`useSolanaLiveTape`, first 15 rows,
  "processed", never delivered) is gone; that file only keeps `curveSeenAt`/`markCurveSeen`. The ATH bar slides by transform
  (`.ath-fill`, full-width bar translated left) with each live market cap, and flashes once when a live market cap sets a new high.
  The stream leaves a server that confirms no subscription within 10 s (or refuses 3) for 3 minutes and tries the next (publicnode can keep
  the socket open and simply stop answering account subscriptions); a request left unanswered 20 s is tried again a minute later.
  On-screen curve coins the stream doesn't follow (`streaming`) are read through `/api/pumpfun-onchain` every second, whatever batch they are in.
  `useEverySecondPrices` fetches on-screen rows two polls out of three (30 per call; more than 30 rows on screen take turns), the rest in
  rotation (every 1 s; 2 s on phones). DexScreener's servers hand out copies of a pool a few seconds apart (both endpoints, even one URL
  asked twice), so answers can alternate between a pool's newer and older price: `dexNews` moves a row only on a price that pool never
  served in the last 90 s; going back to an earlier price needs it served 3 times in a row (a real return). An answer at the row's current
  price still refreshes volume, liquidity, market cap and % changes, with `keepPrice`.
  `keepPrice` (also on the checker's corrections that aren't price fixes): the update's price is the row's price a moment ago, so the
  table keeps its newest price and scales a market cap sent with it (`keptPrice` in `liveQuotes.js`, used by `MarketTerminal.js` and
  `TradeSpot.js`); a correction of % or volume never pulls a row (or its live chart) back a tick.
  DexScreener's `tokens/v1` prices every coin of the batch but answers with ONE pool per coin (often a minor one), so `latest/dex/tokens`
  (every pool, but 30 pools at most per answer) is asked for the 10 coins of the batch it saw longest ago; each coin's main pool (the
  robot's pick from the checker, `verifiedPoolFor`, else the best pool of its whole list, `MAIN_POOL`, 10 min) is the only pool a row's
  price, liquidity and volume are taken from (a coin whose main pool isn't in that second's answer is held).
  Phones turn off decorative motion (edge glow, hero/king rims, create-button glow) in `globals.css`.
- On phones (<768px) the coin table scrolls sideways and shows every column; star + coin stay pinned (`.ctm` rules in
  `globals.css`, column widths by `data-col` on the header cells, sized so name, small line (`useSparkSize`: 62 px on phones),
  market cap and change fit a 360-390 px screen, CoinDCX-style). Wider screens keep their breakpoint layout.
- Phone layout (CoinDCX / CoinSwitch style; desktop unchanged): bottom menu `MobileBottomNav.js` has the SAME sections as the desktop
  menu, in the same order (the owner's rule: a phone never has fewer): Home · Trade · Pro Hub · Create · Community · Tools · My Coins; each
  section's own pages are inside it (no "More" sheet). The AI button is a small round icon above the menu (`.copilot-fab` phone rule),
  the ticker is 40 px (50 on md+), the top bar is slimmer, and a chart's toolbar and readout fold behind "Chart tools" below 640 px
  (`toolsOpen` in AnalyzerChart), so the chart is on the first screen.
- My Coins holdings (`WalletHoldings.js`): a tap anywhere on a row or card opens the coin (its buttons keep their own action); every holding, SOL
  included, has Buy and Sell (opens the coin page on that side; SOL is sold for ETH or BNB there); Futures positions have Close (Trade → Futures on
  that market, `closeFutures`) and options Sell / Buy back (Trade → Options); SOL
  opens Solana's exchange page (big-coin list); the wallet's own SOL and a wrapped-SOL token account (shown as wSOL) have separate
  keys (`rowKey`: a shared key left stale SOL lines piling up, ignoring search and sort).
- First paint of the table: `/api/pumpfun-exact` and `/api/pumpfun-live` answer from their last list at once and refresh in the
  background (stale-while-revalidate, 15 s; a list older than 2 min waits up to 4 s for the fresh one); the browser shows each Solana list as it arrives (`onEarly` in `fetchSolanaCoins`)
  and a returning visitor first sees their last real list (`pr_coins_snap_v1`, at most 5 min old) until the fresh one lands.
- Anything that depends on the browser's saved wallet (e.g. `WalletMultiButton`) renders after mount, or the page
  fails hydration.
- The wallet library is not in the first download (it was ~40% of it: 283 KB → 196 KB first-load JS). `WalletContextProvider.js`
  provides only the contexts, imported through webpack aliases `cc-wallet-context` / `cc-connection-context` /
  `cc-wallet-modal-context` (next.config.mjs → the wallet libraries' own esm files, so every import of
  `@solana/wallet-adapter-react(-ui)` reads the same contexts), with a quiet "not connected" value; `WalletBridge.js` (ConnectionProvider +
  WalletProvider + the picker) fills them in: at once for a visitor with a saved wallet (`walletName`) or a link with a query, else at the first
  touch / click / scroll (`onFirstUse`), when the wallet window opens, or after 20 s. The 11 older adapters (~1 MB: WalletConnect, Ledger, Trust…)
  load only when the wallet window opens or a saved wallet needs them; Wallet Standard wallets and Mobile Wallet Adapter connect without them. Never wrap the page in the wallet providers again (that redraws every section). Every `lazyPart` waits for `walletReady()`
  (10 s at most), so a trade box never reads a missing connection. First-download code must not import `@solana/web3.js`:
  use `web3Later.js` (`loadWeb3`, `web3Now`; curveStream's curve addresses (it uses the server's `pda` first and loads web3.js only at first use or after 15 s) and referral checks do).
  Coin lists after the first are gathered for 60 ms and drawn with `startTransition` (`applyCoinBatch` in page.js), and per-second figures (ticker, King
  banner) are recalculated from their leading candidates only (`hotPool`, `kingPool`), never from every listed coin; the ticker's boxes have fixed widths
  and are keyed by place, and Home's board placeholders are five rows high, so nothing jumps while data arrives. A link to a section also
  preloads the wallet files in the page's first script (`wallet` in `sectionFiles.js`), so sections don't wait for them.
- Logos the visitor saw lately are also kept in localStorage (`pr_logo_hot_v1`, ~140, read before the first frame), so a
  returning visitor's rows and logos appear in the same frame (the IndexedDB copy takes 0.3-1 s). Spot links ask for the
  first-screen pack too (`earlyScript.js`), so Spot's Top gainers draw from it like the Markets table.

## Home

- Section "market" (menu "Home") has four pages (`home/HomeTabs.js` `HOME_PAGES`, link `?home=markets|launchpad|start`, not saved: a new visit and
  the menu's Home open the first one), with one coin search for any coin on any chain (`useCoinSearch`, "/" focuses it).
  - Home (`home/Overview.js`, part of the first download, so keep it light: no chart library, no Solana SDK, no `curveSettings.js`): what
    CreateCrypto does, `KingSpotlight` (the market-today strip and "Happening now" were removed at the owner's request, Dec 2026), four boards
    (top gainers, hot this hour, just launched, big coins; membership re-picked every 15 s, prices live through `useEverySecondPrices` +
    `useCoinCheck` for Solana coins and `/api/cex-live` every 4 s for exchange coins; "See all" opens Markets on that tab via `filterReq`), coins
    up 500%+ (`/api/world-calls?sums=1` club, up to 10, 6 on phones), "Why people use CreateCrypto" (five feature cards with a real figure each; the big one lists the three
    biggest real 24h gains right now), top news (`/api/social?k=n`), every section in four groups (Trade, Research, People and help, Build and keep; `Group`/`Item`) and how a launch works. Data shared per URL
    by `useFeed` (`home/kit.js`, which also holds the links into Trade / Pro Hub / Community tabs). It calls `markRows()` for the speed guard.
  - Markets = market blocks (`home/MarketBlocks.js`, CoinDCX-style but our own: Top gainers, Top losers, Hot this hour, New listings, Big market cap,
    Small caps ($50K-$2M, busiest), Futures (Lighter gainers / losers / most traded from `/api/radar?k=lighter`, tap = that market) and Options (Deribit's
    biggest trades of the last hour, `/api/radar?k=opts`); 5 rows each, re-picked every 10 s, live prices like Home's boards (Row/Board/pct/sound/born shared
    from `Overview.js`); a grid on wide screens, one swipeable row on phones; "See all" opens Spot's Top gainers / losers or switches the table below),
    then `MarketTerminal` as before (the old `HeroBanner` is no longer drawn).
  - Launchpad (`home/Launchpad.js`, `lazyPart`): launch status (`/api/curve`), cost and creator-earnings arithmetic on typed figures, who owns
    the coins (no list of the coins launched here: the owner removed it), King of the Hill (`/api/king-throne`), creator tools, the fixed rules.
  - Start here (`home/StartHere.js`, `lazyPart`): five beginner steps (wallet, money in: UPI when `UPI_ON`, find, trade, track), what
    everything costs (our fee 0% unless `CROSS_FEE_ON` + `NEXT_PUBLIC_LIFI_FEE` / `NEXT_PUBLIC_DERIVE_FEE_PCT` are on; partners' own fees in the note), staying
    safe, India tax basics (with "check with your CA"), FAQ, `ContactEmail`. Keep its fee table in step with the code.
- The launch figures live in `curveFacts.js` (plain numbers, re-exported by `curveSettings.js`), so pages that only show them don't load
  Meteora's SDK.

## Pro Hub

- `HomeHubPage.js`: King banner (the small exchange-coin ticker `HubTicker.js` was removed at the owner's request; the site's top ticker `LiveTicker.js` is 50 px tall, 20% bigger), then four tabs (`HUB_TABS`: Market, Chart Lab, AI Analyst, Radar; saved as `pr_hub_tab`, link `?hub=`; a `pr:hubtab` event switches tab), only the open one drawn.
- Radar tab = `hub/HubRadar.js` (`lazyPart`, link `?hub=radar&f=<card>`): 32 cards of what is happening right now in `hub/cards/Radar.js` (catalog page `radar`, pinnable to My desk; Market's "Find a feature" opens them in the Radar tab), in eight groups (Exchanges: `rcex` this hour's movers with $1M+ volume and `rlisted` new pairs, both from the exchange coins robot's memory, kind `cex`; while no exchange listed a coin lately `rlisted` shows the youngest exchange coins (`young`, real launch dates); Solana adds `rfast`, rising/falling fastest from the first to the last trade of 15 minutes, 6+ trades and $1,500+, and `rnewc`, listed coins under 3 hours old (their row's creation time) with trades in the last 15 minutes; Other chains (kind `chains`, the all-chains robot's `chainRows`, scam-checked, never Solana): `rchup` 1h movers with $50K+ volume and $20K+ pool, `rchnew` pools under 6 h with $10K+ in them, `rchmood` each chain's middle coin over 1 h (8+ coins with $20K+ volume); Futures and options: `rfund` funding on Lighter, Binance, Bybit and Hyperliquid from Lighter's own `funding-rates` list (all per 8 hours: Hyperliquid's own hourly × 8 matches it; the lowest marked = cheapest to hold a long), `rfgap` widest gaps (3+ exchanges), `ropt` Deribit's BTC/ETH options of the last hour (`get_last_trades_by_currency_and_time`, premium = price in the coin × index × amount, calls vs puts bought); Callouts (kind `calls`, `worldFeed`): `rcall` the last hour's, `rcbest` best since the call of the last 24 h). Lists carry more rows than they show (16 trades, 12-14 others): a card with room shows more of them. Two-column card pages (`Flow` in `hub/cards/Cards.js`) are one CSS grid of 4 px rows: each card spans its measured height (`Brick`, ResizeObserver) with `row dense` placement; cards go under the shorter column, then are moved or swapped between columns while that brings the bottoms 30+ px closer (heights in 40 px steps choose, so cards don't jump), and the last card of the shorter column gets the rest as room (`hub/room.js`, `RoomCtx`): the first chart (`LineChart` up to +90% height, `Columns`, `Dots`) or list (`useMoreRows`) inside it that asks takes it, so no empty box is left beside a long card. A card's share/pin buttons stay top-right (`Panel` title `flex-1`), and `BarList` names longer than their column wrap to two lines instead of being cut:
  Solana (pump.fun trades of the last 15 min from the trade store, only coins of the site's index that passed the scam check: biggest buys/sells, net in/out, busiest, buyer share; curves closest to finishing, read on-chain), Binance BTC/ETH/SOL (last 1,000 aggTrades: whale trades, taker share; depth 500: walls within 2% in 0.1% steps, book balance within 1%; 1h klines: today's Asia/Europe/America/late parts in UTC, hourly swing vs 30 days),
  networks (`eth_gasPrice` on 7 publicnode EVM servers × Binance prices for 21k/65k/180k gas, Solana base fee + median priority fee, Bitcoin mempool.space; mempool and next blocks), Lighter (`orderBookDetails`: open interest = `open_interest` × last price, 24h movers with $100K+ volume, Long/Short via `openFutures`), tools (CoinGecko most searched from `/api/world-calls?src=cg`, a market clock computed in the browser, a crypto↔₹ converter from `/api/cex-live` and `useUsdInr`).
  Server: `api/radarData.js` + `/api/radar?k=cex,sol,curves,tape,walls,day,fees,lighter,btcq,funding,opts,chains,calls` (each kind cached 8 s-2 min, an older answer served while a fresh one is read, read only while someone looks; site doctor lines `radar`, `radar2`).
- Market tab = `hub/HubMarket.js`: twenty pages in groups (link `?desk=`, `&f=<card>` opens one card; kept for the visit in `pr_hub_desk`), each its own `lazyPart`, only the open one drawn; a
  grouped rail on wide screens, sticky chips on phones; "Find a feature" (`/` or Ctrl+K) searches every page and card (`findCards`).
  The 153 cards of Market health, Rare today, Strength, Levels, Bitcoin cycle, Seasons, Options, World markets, Solana, Ethereum and the second halves of Futures, Money flow and
  India live in `hub/cards/` (Ethereum = `cards/Ethereum.js`, kind `eth` in `api/hubMore.js`: 8 × `eth_feeHistory` of 1,024 blocks ≈ 27 h on public Ethereum servers, each page's
  first block read for its real time and gas limit (block times in between in step), hourly base fee / tip / fullness / blob fee and use / ETH burnt (base fee × gas used),
  send/token/swap costs at base fee + the middle tip × Binance's ETH price, Ether in Bitcoin from daily closes; site doctor line `ethnet`) (`catalog.js` = the list: id, page, name, plain note, search words; every card has a line there). `Cards.js`: a card mounts and asks for data
  only near the screen, has its own error boundary, a share link and a pin (`pr_hub_pins_v1`, `usePins`); `MyDesk.js` = the pinned cards in the visitor's order.
  `cards/kit.js`: `useKind` (one shared poll per data kind), `useBtc` (Bitcoin's daily close since 18 Aug 2010: Blockchain.com's `api/btcEarly.json` to Aug 2017, then
  Binance), `useCloses` (any big coin), `Columns` (upright bars), `Dots` (scatter with names that don't collide), `Track`. Figures from candles: `api/marketStats.js`
  ("stats" robot, `/api/hub-stats?k=health,coins,months,season,pairs,btc`, state `globalThis.__prStats`; packs remade daily or when 10% more coins are read).
  Other figures: `api/hubMore.js` (22 more kinds for `/api/hub-data`: chain, holders, fx, events, markets, gold, hours, funding, fundpast, bets, liq, venues, options,
  tvl, defi, yields, dollars, dexpast, perps, hacks, mood, solnet; mempool.space, Blockchain.com (often 503: kept 12 h), Frankfurter, Forex Factory's week, OKX, Deribit,
  Hyperliquid, Lighter, DefiLlama, alternative.me, CoinGecko). Kinds with idle factor 0 are read only while someone looks. Every card names its source and how many
  years or cases it rests on; past patterns are never shown as promises.
  Older pages: `Overview` (six totals, the day in plain sentences, each written only when its figure is there, big coins as tiles, movers), `ChartsDesk` =
  `ChartWall` (1-9 live charts; every chart has a pencil → `CoinPicker` search of any coin, its own timeframe, move/enlarge/remove, one linked crosshair (`makeBus` in
  `GridChart.js`), presets; saved without prices in `pr_hub_grid_v1`) + `Compare.js` (up to 6 coins from 0% at the same moment, or against one of them; a coin keeps its
  colour `slot`; basket `useBasket`, `pr_hub_cmp_v1`; and which big coins move together), `Scanner` (12 filters over every scam-checked DEX coin, any chain; a coin lacking a
  filter's figure is left out), `BigCoins` (the market brain's board), `MoneyFlow`, `FuturesDesk` (`/api/derivatives`), `ThemesDesk`, `IndiaDesk` (CoinDCX/WazirX rupee price
  against the world price at the bank rate), `OddsDesk` (Polymarket's prices, no links). Shared pieces `hub/ui.js`, data `hub/useHub.js` (`useShared` = one poll per URL for all
  viewers, `useHubFeed` = one live-price feed for the rows/charts on screen, `useLive`), candles `hub/candles.js` (the coin page's loader). No treemap (the owner had it removed).
- Charts in panels: `vizKit.js` (`BarList` rows share fixed columns so bar lengths compare; `HeatGrid figures` writes the figure in the square when it fits).
- Market desk robot (`api/hubData.js`, `/api/hub-data?k=world,themes,chains,apps,stables,odds`, state `globalThis.__prHub`, file `createcrypto-hub-v1.json`): totals (CoinGecko, else
  CoinPaprika; the market's 24h move is weighted from the 200 biggest coins, CoinGecko's own doesn't fit Bitcoin's), themes and chain groups added up from CoinPaprika's
  tickers and tags (dollar coins and wrapped/staked copies left out; a chain group counts coins living on that chain only), DefiLlama volumes/fees/stablecoins,
  Polymarket price ladders and rate bets. One read per 20 s turn, slower when nobody looks.
- Market brain robot (`api/marketBrain.js`, `/api/market-brain`, state `globalThis.__prBrain`, file `createcrypto-brain-v1.bin`): years of daily candles of the ~280 biggest coins
  (Binance, else the coin's main exchange; coins tied to a dollar are left out), `?board=1` (trend checks, RSI, rarest highs/lows, volume, calm/wild, vs Bitcoin), `?id=` one coin's
  outlook, `?corr=ids&days=`, `?closes=`, `?record=1` (its live record since training), `?status=1`.
- Outlook engine (`outlookMath.js` shared sums, `api/outlookModel.json` the trained figures, `scripts/train-outlook.mjs <folder> [--offline]` rebuilds them): trained on every
  Binance USDT pair ever listed, delisted ones too (648 coins, 826,000 daily candles), and tested on past dates 2020-2026: ranges that promise 8 in 10 held 79.5-81.7% of the time
  from 1 day to 1 year; up or down is hardly better than a coin toss (50.9% at 1 day), so a chance of being higher is shown only up to 30 days, and never as a promise. The
  strongest fifth of coins beat the middle one 55-57% of the time.
- `feedTruth.js`: a pool quoted in an odd token (a tokenised share, another memecoin) is priced by GeckoTerminal at whatever rate it holds for that token, sometimes two in turn
  (LEAR / OPENAI: $0.00006 and $0.0003 from candle to candle). `oddQuote` rows of the Solana lists take DexScreener's figures of the same pool, else Jupiter's price
  (`soundPrices` in `priceBot.js`; browser lists skip them); candles that turn round by 2.5x ten times or more (`sound`) are never drawn (big charts, small charts, history
  checks) and the pool is remembered for 6 h (`badPool`), so the coin's real trades are used.
- `HubChartLab.js` (Chart Lab tab) + `lab/`: any coin's real chart (`useLabChart.js`: `useChartHistory` + `useLiveCandleStream` + `useOlderCandles`, candles bound to coin and
  size) that does what the visitor types or says. Drawings last for the visit only (key `lab:<chain>:<addr>`): a refresh starts clean. "/" focuses the coin search. The "say it" box sits right under
  the chart everywhere (coin, chart, "say it" box, tools; on wide screens the chart and the box form the left column and stay in view
  beside the tools while both fit on the screen).
  - The "say it" box (`LabAI.js`): examples in four groups (Draw, Indicators, Find & test, Ask), all understood by `readOrder` at once; the visitor's own orders of the visit
    (`pr_lab_recent_v1`, 6) as chips, and arrow up / down in the box walks through them.
  - The reader also knows: lists of averages ("EMA 21 and 50", "ema 9 21 50" → one indicator each), "N day average / N dma / ma N" (SMA 20/50/200),
    the newer indicators by name (`IND_FIRST`, read before drawings and other indicators: "keltner channel" is not the channel drawing, "on balance volume"
    not volume: supertrend, ichimoku, donchian, keltner, parabolic sar, pivot points, adx/dmi, obv, cci, mfi, williams %r, atr),
    finder words around an order ("find", "spot", "where is", "what is": `ASKS`), and tools by what they do (`TOOL_WORDS`: biggest moves, best hours to trade → `season`,
    average price paid → `vwap`, risk calculator, practice trading → replay, how wild, story, quick read, signals, guess, notes, layouts, other timeframes). `plain()` turns
    "where" into "when", so "when is/are …" that isn't a rule is read as an order. The AI part asks Groq first (`first: "Groq"` in `askJson`, then Gemini), and the browser asks
    once more after 1.5 s when the host answers 5xx (`post` in `HubChartLab.js`).
  - Orders: `actions.js` is the whole list of what an order can do (`cleanActions` lets nothing else through) and the local reader `readOrder` (English, Hinglish, Hindi; `sure` = every word
    understood, so no AI is asked). Anything else goes to `/api/lab-ai` (`api/labAi.js`, `askJson` in `api/jsonAi.js`: Gemini's small models, then Groq; never paid Claude; 40 an hour per
    visitor, `LAB_AI_DAILY_LIMIT` 900) with `brief()` (`apply.js`: the chart in ~3,000 characters). The AI may only place things at real places of the chart (swings H1/L1…, levels, averages);
    `realPrices` drops any price that isn't the visitor's, the chart's or round. `apply.js` turns actions into drawings; `HubChartLab.run` does them one by one (a new coin or candle size loads
    first, the rest waits) and keeps a snapshot for Undo.
  - "Why did it move": `why.js` (the real figures around the moment, Bitcoin in the same time) + headlines of those days (`api/news.js`, Google News) → the AI's words; no AI = the figures alone.
  - Automatic drawings: `layers.js` (15: levels, trend lines, channel, patterns, structure, zones, gaps, divergence, day lines, sessions, volume, Fibonacci, average paid, range ahead,
    look-alikes) as plain shapes, drawn by `autoEls` in `ChartDrawings.js` under the visitor's own (a label that can't stay beside its line is left out); "Make them mine" turns them into drawings.
  - All sums in `engine.js`, `patterns.js`, `measure.js` (pure, no React; tested on real Binance candles). Every "worked" figure is measured beside a coin toss. `rangeAhead` is centred on
    the price now: held 79-80% of 1,060 later stretches (ranges leaning with the past drift held 74-80%, and their middle line picked the right side only 45-47% of the time).
  - 26 tools in five groups (`ReadTools`, `ChartTools`, `FindTools`, `LevelTools`, `TestTools`, `PlanTools`): story, quick read, candle sizes, how wild, busy prices, compare; highs & lows,
    patterns, candles, signals, divergence, big moves, look-alikes; support & resistance, zones & gaps, day lines, sessions, average paid; strategy builder (rules without code, compared with
    holding and with random entries), replay with practice trades, guess, range ahead, best hours; risk, notes (`pr_lab_notes_v1:`), layouts and export.
  - `/api/lab` (`api/labBrain.js`, uses the market brain's years of daily candles): `twins` = past stretches of every big coin shaped like this one, `test` = the visitor's strategy on every
    big coin. One job at a time, kept for the UTC day, refused while the server is very busy.
  - `AnalyzerChart` props for it: `control` (a ref: look, setLook, view, between, last, zoom, drawings, setDrawings, picture…), `autoShapes`, `room`, `onCandle`, `overlayLines`, `overlayMarkers`.

- Short-term engine (`analyst/shortTerm.js`, pure; shown by `analyst/Short.js` in every coin report, before the long-term outlook): the next 1 h / 4 h / 12 h (hourly
  candles) and 24 h / 3 days (4-hour candles) from the price now. Size = the coin's moves of the last day, week and month (weights 0.2 / 0.45 / 0.35), each hour of the day
  weighted by how much that hour usually moves (shrunk to the average until 30 cases); shape = the real spread of past moves next to that size (fat tails kept). Each range is
  learned on the first half of the candles and tested on the second, and the page says how often it held; a range or reach that held under 8 in 10 (9 in 10) there is
  widened until it does (`widened`, never narrowed). Binance coins read 3,000 hourly + 3,000 4-hour candles (`klinesPaged`; others 2,000 / 1,500). Walk-forward test on 30
  big coins, three years (2024, 2025, 2026; a case every day, only earlier candles): the 8-in-10 range held 77.7-85.5% from 1 h to 3 days (the old 1,000-candle engine
  76.3-82.7%), reaches 88-96%. "Can it reach my price?" (`touchChance`) was within ~5 points: never corrected toward a trend. Up or down is never shown. Also the busiest /
  calmest hours (local time).
  Buy now or wait (`analyst/levels.js`, `BuyWait.js` under the headline range): for someone buying or selling in the next 24 h, the buy level = the nearest real swing low
  of 14 days between the typical dip and the 9-in-10 reach (else the typical dip; sell mirrors it) with its touch chance, and what happened in past cases at the same
  distance from the 20-day average (`trendCase`: under 5% below, over 5% below, under 5% above, over 5% above): a limit order at the level, bought at the close 24 h
  later when not filled, against trading at once. Record `analyst/levelModel.json`, made by `scripts/train-levels.mjs <year files>` (30 coins, 3 years, 83,789 cases
  every 6 h, errors clustered by 2-day blocks): `verdict` = "wait"/"now" only when every year agrees, `sure` at 2 standard errors, a "lean" at 1, else "no edge". Trained
  result: under 5% below the average, waiting to buy +0.15% (lean), selling at once beats waiting by 0.29% (sure); over 5% below, waiting to buy +0.14% (lean);
  under 5% above, selling at once by 0.14% (lean); the rest no edge. Fractions of a percent: shown as timing help, never a forecast. A random walk gives no edge here, so
  this measures real momentum / reversal; retrain yearly.
  The plain-words box shows "Buying in the next 24 hours?" (the buy answer and the 24 h range) beside today's read; the long-term panel (`Outlook.js`) is "weeks to a year"
  (1 week-1 year, with 6 months), from the last daily close, and the brief (`shortBrief` + `planBrief` in `aiAnalyst.js`) gives the AI the short-term ranges and the plan
  (the analyst rules put it in "## Plan" as timing help). The ask box shows on every report tab once the AI's report is done.
- `HubAnalyst.js` (AI Analyst tab; link `?hub=ai&ai=coins|report|vs|port|sip`, kept for the visit in `pr_ai_mode`): search box, a row of ready-made questions (`asks`: each opens the page
  that answers it: a coin report, the one-minute briefing, Compare with BTC/ETH/SOL, the SIP tester on Ethereum, My portfolio) + five pages from `analyst/`. Every coin report opens with
  "<coin> in plain words" (`Plain` in `Report.js`: today's read with timeframes up/down, the tested 1-month 8-in-10 range, nearest buy and sell zone with their past tests, the
  price where the read is wrong (`a.stop`), a normal day's swing; tiles open the Plan or History tab). "All coins" =
  `Board.js` (every coin of the market brain: tested 8-in-10 range for a week/month/3 months, strength rank, trend; a list on phones) with `Briefing.js` ("Today's market in one minute", AI)
  and the visitor's alerts and past analyses; "Coin report" = `Report.js` (tabs Summary, Buy & sell plan, Big traders & mood, History); "Compare" = `Versus.js` (2-4 coins, `pr_ai_vs_v1`);
  "My portfolio" = `Portfolio.js` (typed holdings, this browser only, `pr_ai_port_v1`: the same mix over every past stretch, which coin carries the risk); "SIP tester" = `Sip.js` (a rupee
  amount every week/month at real closes and that day's official rupee rate, against a fixed deposit). Sums in `analyst/math.js` (server-safe, no React); `Outlook.js` (ranges and fan chart from
  `/api/market-brain?id=`), `Target.js` ("Can it reach my price?": how often a move that big completed in this coin's own past), `ReportTools.js` (English / Hindi / Hinglish, reading aloud,
  share picture drawn by `card.js`, alert bells), `common.js` (`useMoney` $ or ₹ `pr_ai_cur_v1`; `about()` writes estimates without false digits; `BigCoinPicker`). The model's figures and tests: Outlook engine above.
- `aiAnalyst.js` (`collect` → `analyse` → `brief`): any exchange coin. On Binance the browser reads the full daily history (paged), 1,000 weekly/4h/1h candles, the order book (1,000 levels)
  and 1,000 latest trades; other coins come from their main exchange through `/api/cex-market` (no taker share there). Computed only from them: bias on 4
  timeframes (`technicalRead`), buy/sell zones (swing points that turned price 2+ times, the year's heaviest-traded prices, 50D/200D/50W/200W
  averages, 1-year high/low, ATH; order-book walls add weight but never make a zone alone), invalidation (zone 1 minus one daily ATR),
  similar past setups (RSI, distance from 200D average, 30-day move) with real 7/30/90-day outcomes and sample sizes, every month of every year (`months`),
  past drawdowns, aggressive-buyer share (kline taker volume), book depth and large trades.
  Deep research: `/api/analyst-research?sym=&id=&price=` (server, cached 2 min; the coin is the exact CoinGecko id, and futures under the same ticker at another price are left out) adds Binance USDⓈ-M futures (funding, open interest, top traders' and all accounts'
  long share, taker ratio; `1000PEPEUSDT`-style symbols), the alternative.me Fear & Greed index and CoinGecko's global market and coin fundamentals (else the exchange robot's row);
  plus `api/researchExtra.js` (all free, optional, cached): the coin's perps on OKX, Bybit (geo-blocked from some regions) and Hyperliquid (`kPEPE`-style;
  funding normalised to 8 h, OI-weighted average), Deribit options for BTC/ETH (put/call OI and volume, OI in $, max pain of the biggest expiry within 45 days,
  skew = 10% OTM put IV − call IV on the expiry nearest 30 days, DVOL with 1-year percentile), the Coinbase premium (Coinbase USD vs Binance USDT × Coinbase
  USDT/USD; only when both prices have 5+ significant digits), DefiLlama (the coin's own chain if it holds $50M+ in DeFi: value locked 7/30d, fees, DEX volume;
  not for BTC; total stablecoin supply 7/30d) and open Polymarket markets about the coin (5-95% Yes, $10K+ traded, 2+ days left). `crossMarket` → `a.xr`,
  `AnalystSources.js` draws the cards, `xrLines` adds them to the brief. Also in `researchExtra.js` (Jan 2027): `okxFlow` (OKX's trader statistics,
  `rubik/stat/…` for all the coin's futures there: open interest now / 24h / 7 / 30 days, share of accounts long now / 24h / 7 days / 30-day average,
  takers' buy share 24h vs the day before; only when OKX's contract under the ticker is this coin, `okxOwn`), `okxLiquidations` (OKX's last 100 forced
  closes of the USDT swap: longs vs shorts in $, over what time, the biggest), `futuresBasis` (BTC, ETH: Deribit's dated futures vs the index as a
  yearly rate; benchmark = first future 60+ days out), `btcNetwork` (BTC: mempool.space hashrate now, vs a month and 3 months ago, next difficulty
  change) and `protocolFees` (DefiLlama fees, revenue and holders' revenue for the coin's protocol, 30 days vs the 30 before, a year; the map
  CoinGecko id → DefiLlama protocol is `api/llamaFees.json`, taken once from DefiLlama's `lite/protocols2` (7 MB: not read at runtime); an answer
  naming another gecko id is refused; market cap ÷ the 30-day pace × 365/30 = "cap = N yrs"). Binance's futures statistics answer 451 to some
  regions (this build sandbox), so OKX's stand in for the futures pillar when Binance's are missing;
  the browser also reads BTC's daily history (coin vs BTC, correlation, beta). A research scorecard weighs seven pillars (trend 30%, similar setups 15%,
  spot flow 10%, futures 20% (Binance's top traders, else "Futures traders (OKX)": takers' buy share, funding, open interest with the move), Fear & Greed 10%,
  vs Bitcoin 15%, options, futures curve & US demand 10%: put/call OI, skew, Coinbase premium, the Deribit basis (below 0 +0.6, over 10%/yr -0.3, over 15% -0.6);
  plus "Business (fees paid to use it)" 10% for coins DefiLlama tracks: revenue (else fees) growth 30d vs the 30 before / 40; a missing pillar is left out). Zones show how they held in past tests
  (`zoneTests`); signal track records (golden/death crosses, weekly RSI extremes, below the 200-week average), typical 7/30-day ranges,
  volatility percentile and crash recovery times are computed from the real candles. A figure or box that didn't load is not shown.
- The analyst's AI (`/api/ai-chat` with `analysis` = the brief, `analysisCoin`, `analysisKind` market / compare / basket, `analysisLang` en / hi / hg): Google News headlines (`newsHeadlines`, sent as `{t:"n"}`),
  `ANALYST_RULES` (only the brief's numbers; the tested ranges first; past outcomes, never a promise) and its own short system prompt (`ANALYST_SYSTEM`, no tools, web search for follow-ups only): the
  Copilot's site facts made every report ~14,000 tokens, over Groq's free per-minute limit. Hindi goes to Gemini before Groq.
  Follow-up questions: sent with `analysisFollowUp: true`, the report and last 4 Q&As as history and the report's
  headlines (`analysisNews`, no new news fetch); `ANALYST_FOLLOWUP_RULES` answers from the same brief. The AI's final `>> q1 | q2` line is
  shown as tappable question chips (`splitFollow`), never as text.
  `AnalystExtras.js`: Your past analyses (`pr_ai_hist_v1`, 30 kept, one per coin per hour: price, bias, zones, stop at the time, and the real move since).
- Price alerts (`PriceAlerts.js`, mounted in `page.js` only when there are any; list `pumproyal_alerts`): set on a coin's page (`ChartAlertsCard.js`), on a chart line or by a bell in the analyst's plan; while the
  site is open anywhere in the browser, every waiting coin's price is read every 12 s (exchange coins `/api/cex-live`, Solana `/api/verify-prices`, never a price in conflict; other chains their main pool), and a hit
  shows a card and a browser notification.
- Alerts on the device (Web Push, the owner's choice: no app needed): "Notify me on this device" asks the browser's permission, registers `public/sw.js`
  (push + notification click only: no fetch handler, no cache) and subscribes with the server's VAPID key; `/api/tg-alerts` `{op:"push"}` keys it
  (`pr_push_alerts_v1`, with the key it used: a changed server key re-subscribes by itself). `api/webPush.js` = VAPID (ES256) + aes128gcm with Node's
  crypto only (no library: web-push's dependencies need Node 20+; checked against http_ece's decrypt); keys from `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`,
  else made once in `createcrypto-vapid-v1.json`; posts only to the browsers' push services (FCM, Mozilla, Apple, Windows; `cleanSub`), drops a 404/410/403
  subscription. iPhone: only from the Home Screen app (iOS 16.4+), the box says how. The open site's own notifications go through the worker too (`localNotify`:
  phones show none otherwise), and a hit it caught itself isn't pushed again to that device. Telegram is the second choice, under it.
- Alerts on Telegram (`api/tgAlerts.js` robot "tgalerts", every 15 s, state `globalThis.__prTgAlerts`, file `createcrypto-tg-alerts-v1.json`; route `/api/tg-alerts`;
  browser `tgAlerts.js` + `TgAlertsButton.js`, in the coin page's alert card and "Your price alerts"): "Get alerts on Telegram" opens the site's bot
  (`TELEGRAM_BOT_TOKEN`, the launch alerts' bot) with `?start=al_<code>` (15 min); "Start" links the chat and the browser receives a random key once
  (`pr_tg_alerts_v1`, kept; the server stores only its SHA-256). The browser sends its whole alert list on every change and every minute (`useTgAlertSync`
  in `page.js`); the robot prices them like `PriceAlerts.js` (exchange robot, `/api/verify-prices` without conflicts, another chain's main pool) and messages
  the chat in the person's currency with dollars beside and a button to the coin; a hit the open site caught first is also sent once (if under 10 min old).
  Answers `fired` (marked reached in the browser) and trailing stops' new highs. Bot commands /list, /stop; a chat that blocked the bot is dropped; 50 alerts
  per browser. The bot's messages are read once for everyone through `api/tgUpdates.js` (`listen` / `pull`; group setup in `tgGroups.js` uses it too: two
  getUpdates readers would steal each other's messages). Hidden while the bot token isn't set. `?status=1` counters.

## Trade (top menu, section "trade")

- `TradePage.js`: three tabs (Spot, Futures, Options; saved as `pr_trade_tab`, link `?trade=`), only the open one drawn. Futures is Lighter only
  (`LighterFutures.js`, loaded when opened; Hyperliquid was removed at the owner's request).
- Spot (`TradeSpot.js`): market list in categories (`FILTERS`, saved as `pr_spot_cat_v1`): Top gainers (the default), New, Movers 1h, Top losers
  (Solana coins passing `isGenuine` + `tradeable`), Big market cap (exchange coins without stablecoins, plus Solana coins over $1M); other-chain
  coins only by search (`useCoinSearch` from `HubChartLab.js`). Live like the Market page: `useEverySecondPrices` and the price checker (`usePriceVerifier`) for the Solana rows on screen
  (`putQuotes`, so cells flash on each real move) and `useLiveExchangeStream` (Binance) for exchange coins (`withCexTick`).
  No blank cells: `figures()` takes the list's figure (with `withLiveQuote`), else Jupiter's own (`spotStats.js`, `tokens/v2/search`, 100
  coins a call, 60 s); Jupiter writes no `priceChange` when nothing moved the price: a window it recorded with no trade = a real 0%, and a window
  whose only trade is a new coin's first (a launch with just the creator's buy) = 0% since launch (`jupChange`; such site launches were hidden even from search); a coin younger than 24h (or 1h) shows its real change over the longest window it has lived (6h/1h/5m, tagged), and a
  row still missing any figure isn't shown. Top gainers/losers use only true 24h changes, Movers only true 1h ones.
  Each category shows only its top 35 (`CAT_MAX`), New its 60 newest (`NEW_MAX`); any other coin is reached by search (up to 60 hits). The Futures market picker
  and board list every market of a group, with each group's count on its button (`groupCounts`).
  The list is drawn by the Market page's own `CoinTable` (`trade` prop: Buy instead of copy/chart, an interactive `.spot-buy` (globals.css: gradient, shine on hover,
  press; transform/opacity only); Sell (`.spot-sell`) only on coins the connected wallet holds (`owned`: `/api/wallet-tokens` every 30 s → CoinTable `owned` → row `own`); the change each list is ranked by:
  Top gainers / Top losers Change 24h only, New / Movers 1h Change 1h only, Big market cap and search results both; real 24h lines,
  ATH, age, volume, liquidity/trades or supply/from-ATH on Big market cap); `toRow` passes the verified figures, `pcWin` tags a shorter window.
  Rows also need age, liquidity (or on curve) and trades 24h (Jupiter fills them), exchange coins a supply.
  Buy / Sell open the coin page with `tradeSide`, which switches its trade box to that side.
  Above the tabs: four overview cards (`highlights`: top true 24h gainer, biggest 1h rise, most traded 24h, newest coin; from every listed
  Solana coin whatever tab is open, a card with no coin isn't drawn; tap = coin page), then a one-line trust strip with a "How it works" toggle.
- Options (`TradeOptions.js`): BTC, ETH, SOL, XRP, HYPE plus gold (XAUT), WTI oil, S&P 500, Nasdaq-100, NVDA, TSLA, GOOGL; the chain comes from Derive (`/api/derive-chain?sym=`, cached 8 s: `public/get_all_live_instruments` +
  `public/get_tickers` per expiry), falling back to Deribit (`/api/options-chain`, read-only) when Derive doesn't answer; calls/puts by expiry
  and strike, payoff calculator for buying one option.

## Options orders (Derive)

- `OptionsTrade.js` + `derive.js`: buy options (and sell ones held, reduce-only) on Derive v3 (on-chain, settles on Ethereum) from the visitor's
  own EVM wallet; the site never holds funds and adds no fee. Derive blocks browser calls from other sites, so every call goes through
  `/api/derive` (a plain relay of whitelisted methods; nothing is signed there; public market data cached briefly).
- Accounts: subaccounts under a margin manager; `managerFor(sym)` picks the standard-margin manager listing `<SYM>-OPTION` (BTC+ETH share one,
  SOL/XRP/… another, HYPE another). Deposit (min 10 USDC on Ethereum): the wallet's deposit address (`public/register_deposit_address`, swept in
  ~2 min; for exchange withdrawals) or approve + `depositToNewSubaccount`/`deposit` on the ActionManager. The account exists only after a deposit.
- "Enable options trading": the wallet signs a set_session_key Action (eth_signTypedData_v4, domain Matching/1.0/chainId 1) and a login
  (personal_sign of the ms timestamp) to register a browser key (`pr_dv_key_v1:<wallet>`, 30 days, scope `trade:orderbook:option` +
  `account_info`; can't withdraw). The key signs orders and login headers; withdrawals are signed by the wallet (Derive ~1 USD fee).
- Signing matches the official SDK `@derivexyz/derive-ts` byte for byte (19 checks) and Derive's `public/withdraw_debug` hashes: keep
  `encodeTradeData`, `actionDigest`, the Action type order and the domain exactly as they are.
- Orders: "Low fee" (the default) = limit `post_only` + `reject_post_only` (Derive's maker fee: 0.01% × notional, no $0.5 base fee, like
  CoinDCX's options fee), pre-filled one tick inside the spread; "Instant" = market IOC at ask +3% / bid −3% (clamped to the ticker's minp/maxp band, taker fee); amount floored to `amount_step`, min
  `minimum_amount`; `max_fee` per unit = 3 × index × taker rate + base fee / max(step, amount/20) + extra_fee / amount. Review screen with a risk tick for buys.
- Site earnings (off until set): `NEXT_PUBLIC_DERIVE_REFERRAL` (API Broker referral code, default = the owner's Derive wallet address, case
  sensitive; sent as `referral_code` on every order, Derive pays 10%+ of its net fees) and `NEXT_PUBLIC_DERIVE_FEE_PCT` (builder fee, % of the
  premium at the signed price, max 5; sent as `extra_fee` in USDC, only with the referral code; paid every 4 weeks). Needs the Derive API
  Broker application. `extra_fee` and `referral_code` are not signed, but `max_fee` must cover the extra fee.

## Futures (Lighter)

- Trade → Futures = Lighter only (Hyperliquid's screen, `HubFutures.js`/`hyperliquid.js`, was removed; its builder-fee env vars are unused).
- Order box controls (`futuresControls.js`, looks only; values still go through setSide / setLev / setPctOf): slanted Long / Short halves
  (`SideSwitch`, see-through like pump.fun's: the picked side a soft tint of its colour with coloured words, the other plain dark; `.fx-side` in globals.css), Cross / Isolated as a segmented pair, the leverage button coloured by risk (`riskOf`: ≤3× low, ≤10× medium, ≤25× high, else
  extreme), a leverage window with a big number, a green→red slider with evenly spaced marks (`levMarks`: 1×, 10×, 20×… max), buying power and the
  wipe-out move, and the size slider with diamond marks at 0/25/50/75/100% (`MarkSlider`, a styled layer over a real range input). The submit
  button shows margin, leverage and mode.
- First screen = the market list like Spot (`FuturesBoard` in `LighterFutures.js`, `view` "board"; not saved, a new visit starts there): four cards
  (top gainer / loser 24h and most traded among markets with $100K+ volume, biggest funding), the visitor's positions when connected, a trust line with
  "How it works", categories (`LT_GROUPS`, Crypto first, then ★ Favourites last; no "All" chip, the owner's choice; a search looks through every market), sorts, search, every market of the category, Long / Short on every row. A click anywhere on
  a row (table row, phone card, picker row; star and Long / Short keep their own action with `stopPropagation`) opens the trading screen (`openFromBoard`,
  Long/Short preset), and an open-market tab switches from anywhere on it; only the name used to react. Its "All markets" button comes back. The chart,
  book and trades streams run only on the trading screen. A coin page's "Open futures" link still goes straight to that market's trading screen.
- Stray trades on Futures charts (`strayScale.js`, `AnalyzerChart` prop `strayScale`, only Futures turns it on): thin Lighter books get swept now and then
  (palladium, 27 Dec 2026: one sell at $470.6 with the price at $941; copper: one buy at $16.57 at $5.51), and that one wick squashed every other candle
  into a flat line. A wick 5%+ of the price beyond every other candle in view, 12+ typical candle ranges and more than the whole spread of the others is
  left out of the price scale (`autoscaleInfoProvider` on the main series); the candle is still drawn exactly as it traded and the H / L label names it at the
  pane's edge ("L $470.60 ↓ off scale"). Of the newest candle only the wick can be left out. Tested on all 182 Lighter markets at 15m / 1h / 1d: only those two
  prints (and STBL's single October launch-day wick) qualify; Lighter's candles are otherwise sound every day, weekends included.
- `LighterFutures.js` + `lighter.js`: perpetuals on Lighter (zk-rollup on Ethereum, API `mainnet.zklighter.elliot.ai`, CORS open) from the visitor's own
  EVM wallet. **Free**: Lighter Standard accounts pay 0% maker / 0% taker and the site adds NO fee (every order's integrator fields are 0; the owner
  asked to keep Lighter free for now). Market orders on Standard accounts wait ~300 ms (Lighter's rule; shown in the box).
- Markets: every active zero-fee perp from `orderBookDetails` (the owner's rule: futures only from Lighter and only at 0% brokerage; `free` in
  `ltMarkets` drops a market whose maker or taker fee Lighter turns on), re-read every minute, grouped by `strategy_index` (`LT_GROUPS`: crypto, gold & commodities incl. XAU/XAG/WTI/Brent/natural gas/copper, US stocks & indices). Forex, Asian stocks and pre-IPO markets are not offered (the owner's choice: Indian rules allow forex only on RBI-authorised platforms; `ltScope.js` `ltOffered`, used by `ltMarkets`, the Radar and Community's Long / Short words); `ltMarkets({ all: true })` (Futures screen only) still loads them so a position already held in one shows and can be closed (Reduce only; the market isn't in any list, link or picker); max leverage = 10000 / `min_initial_margin_fraction`.
  REST is limited to 60 requests/min per IP, so live data comes from ONE shared WebSocket (`ltSubscribe`): `market_stats/all` (partial),
  `order_book/{id}`, `trade/{id}`, `candle/{id}/{res}` (only extends real REST history; scrolling back loads older real pages of 500 (`loadOlder` → `onNeedOlder` on
  `AnalyzerChart`, which keeps the view in place when candles are added in front; up to 25,000 kept); REST re-read every 15 s while the stream is down or the newest candle is
  over two candles old, after a reconnect (`reopened`) and on returning to the tab; the stream is dropped and reopened after 25 s of silence, a
  network change or a long-hidden tab, since a socket can stay "open" but dead) and
  `account_all/{account}`. Funding (`funding_rate`) is % per hour, paid hourly.
- Account: `accountsByL1Address` (none until the first deposit). Deposit: USDC on Base (listed first: Phantom has Base, not Arbitrum) or Arbitrum to the
  wallet's own Lighter intent address (`createIntentAddress`, CCTP, min 5 USDC, ~15-20 min; works from exchanges too), sent from the wallet after
  `eth_estimateGas`; the window has Max, warns when the wallet has no ETH on that network, and (only with `NEXT_PUBLIC_ONMETA_FUTURES=1`, once Onmeta
  confirms native USDC on Base or Arbitrum) a "Pay by UPI" box at the top that has Onmeta deliver USDC on the network picked (Base or Arbitrum) straight to the
  user's Lighter deposit address (`openUpi({ evm: { address: depAddr, chainId, tokenAddress: depChain.usdc, label } })`; the exact native USDC contract is
  passed so Onmeta can't send bridged USDC.e, which Lighter's CCTP address wouldn't credit; the box asks for enough ₹ that 5 USDC still arrives after
  Onmeta's fees, from the live rate): no exchange, no ETH. Onmeta's widget is buy-only; selling to INR needs Onmeta's server API (KYC, linked bank,
  whitelisted server IPs, payout within 24 banking hours, 1% TDS) and their docs list Polygon, Solana, BSC and Base for selling, not Ethereum (where Lighter pays out). Withdraw: secure
  withdrawal of USDC to the wallet's own address on Ethereum (min 1, `withdrawalDelay` ~27 min; Lighter pays out only on Ethereum), or
  (the default when Lighter offers it) Fast withdrawal (`fastWithdraw` in `lighter.js`, as lighter-python's `withdraw_fast.py`: a transfer to the pool from
  `fastwithdraw/info` with the wallet's own address in the memo, fee from `transferFeeInfo`, wallet `personal_sign`s the L1 message, POST
  `/api/v1/fastwithdraw`; min 4 USDC, minutes).
- No ETH needed (the owner's rule: users must never have to buy ETH to trade): the deposit window leads with "send from your exchange" (USDC on Base/Arbitrum
  straight to the intent address; "I've sent it" starts the robot's tracking), the own-wallet send is folded under it; Withdraw defaults to "To my exchange":
  a fast withdrawal to the exchange's USDC (ERC20) deposit address the user pastes (kept in `pr_lt_exaddr_v1:<wallet>`, tick to confirm, min 4; the wallet's
  free signature shows the address). The browser trading key alone still can't send money anywhere but the owner's own address.
  Payout network of fast withdrawals is unconfirmed (Lighter's docs: Ethereum; several guides: Arbitrum), so the screen asks for an exchange whose USDC
  address works on both and a small first test; confirm with a real withdrawal. "Switch off trading key" (`disableTrading` = `enableTrading(…, keep=false)`)
  registers a throwaway key at our index with one wallet signature, so a copied key stops working (Lighter's Nov 2026 loss came from a leaked trader API key).
  Markets with `is_frozen` or a `multiplier`/`quote_multiplier` other than 1 are left out (display vs wire values; all are 1 today).
- Money robot (`FuturesMoney.js`, on the account card): follows each deposit (collateral rise), withdrawal (USDC arriving on Ethereum) and bridge on
  this device (`pr_lt_flow_v1`, `pr_cctp_v1`) and shows the next tap. "Move to Base" = Circle CCTP V2 Standard transfer from the visitor's wallet
  (`cctp.js`: approve exact amount + `depositForBurn` to their own address, domain 6, maxFee from Circle's fee API, which is 0 for Standard; then
  `receiveMessage` on Base once `/api/cctp` (relay of `iris-api.circle.com`) has the attestation; "Nonce already used" = already on Base). Users sign
  every step and pay the networks' fees; the site holds nothing and pays nothing (the owner chose not to fund a gas robot).
- "Enable trading": the browser makes an API key (index `LT_KEY_INDEX` 141) with Lighter's official signer (lighter-go v1.0.16 compiled to WASM:
  `public/lighter/lighter-signer.wasm.gz` + Go's `wasm_exec.js`, loaded only when needed), the wallet `personal_sign`s Lighter's
  "Register Lighter Account" message (ChangePubKey, `L1Sig`). The key never leaves the browser: AES-GCM encrypted with a non-extractable key in
  IndexedDB (`pr_lt_v1`), ciphertext in `pr_lt_key_v1:<wallet>`. It can trade and withdraw only to the owner's own address.
- Orders: Market (IOC at best ask/bid ±2%), Limit (optional post-only), Stop market / Stop limit (SL or TP type picked by trigger vs mark),
  reduce-only, TP/SL on open (grouped OTOCO / OTO), position TP/SL (OCO), close (reduce-only market, ±3%), cancel / cancel all, leverage + margin
  mode (`setLeverage`, sent before an order when the market's setting differs), isolated margin add/remove. After a market order `orderOutcome`
  reads the real result (`statusText` explains Lighter's cancel reasons). Review screen with a risk tick; min order = Lighter's `min_base_amount`
  and `min_quote_amount` ($10 position value).
- Screen like an exchange's: open markets as tabs (`pr_lt_tabs_v1`), header (mark, ₹, 24h, index, high/low, volume, OI, funding countdown),
  open-market tabs with a + button, header (mark price, index, 24h high/low/volume, OI, $⇌₹ rate, funding countdown), one-tap Sell price / margin / Buy price
  on the chart's candle-size line (market order through the same review), candle sizes 1m-12h (no 1d button: the 90-day/1-year periods use daily candles) and the periods in that same top row, the local clock under the chart, timeframes plus periods (`RANGES`, `visibleBars`; labelled "Last 24h / 7 days / 30 days / 90 days / 1 year" by `RANGE_LABEL` so they aren't confused with candle sizes, and the candle size in use stays outlined) and
  the local clock, order book (cumulative depth, both/bids/asks view, Total in $ or ₹ via `inrShort`, sizes at the market's decimals via `szTxt`, buy/sell balance, tap a price → limit),
  trades tape; order box: Cross/Isolated dropdown, leverage popover (presets, slider, ± ), price −/+ one tick, size as margin $/USD/coin/₹ with a
  0-100% slider, Max Long/Short, TP/SL with % chips and P&L, calculator (`FuturesCalculator`); account card (Current value ₹ first, Available,
  Locked margin, Unrealised P&L, margin ratio, positions value, Add funds/Withdraw); bottom tabs Positions (exchange-style table on md+: instrument
  with side bar, size, entry, mark, liq., margin, P&L (ROE), TP / SL from the reduce-only trigger orders (`tpslByMarket`) with Edit, Limit / Market
  close; cards on phones; Close all), Open orders, Order history, Trade history, Funding, Deposits & withdrawals (`ltTransfers`:
  `deposit/history` + `withdraw/history`, auth token). Limit close = reduce-only limit order for the whole position (`limitClose`).
  Two layouts (`useIsWide`, 1280px): wide = exchange layout: chart | Order book/Market trades | order column (order form with an "Add TP / SL" button,
  Margin and Est. liq. rows, then the account card) spanning two rows, and `positionsPanel` under the chart and book; narrower = exchange-app layout with the
  chart folded on phones (Chart button), header stats in a 3-column grid on phones, no wallet = one compact connect row, the order form (`orderForm(true)`: Buy/Sell, order-type dropdown, Avbl, price, size + unit, 0-100%,
  Cost/Max/liq./fee) beside a compact book with funding, then the account card. No bottom sheet or fixed Long/Short bar any more.
- All 19 order/account transactions (and the API-key message) were checked field by field against Lighter's official Python SDK
  (`lighter-sdk` 1.3.2): keep `orderArgs`, `tpslChild`, `setLeverage` (`Math.floor(10000 / leverage)`) and the order/cancel index handling as they are.
- Phone EVM wallets: `walletConnect.js` (`@walletconnect/ethereum-provider`, loaded only when picked) is added to `evmWallets()` in `lifi.js` when
  `NEXT_PUBLIC_WC_PROJECT_ID` (free Reown project id, 32 hex) is set, so Futures (Lighter), Options and the cross-chain box get it; `evmDisconnect` ends the session.

## King of the Hill

- `KingSpotlight.js` (Home page, Markets page and Pro Hub) only shows the king: it has no claim button (the owner's choice). A claim is a flat ₹4,650 (`KING_INR` in `curveFacts.js`)
  paid in SOL at today's rates (`/api/king-throne` works it out from `fxRates` + `getSolUsd` and returns `priceInr`/`priceUsd`/`lamports`; a payment counts
  at 80%+ of today's figure, so a SOL move between paying and the check never refuses an honest claim; `kingPrice`/`kingPriceTxt` in `KingClaim.js`): a
  payment to the treasury with the memo `pumproyal-throne:<mint>`, made only for a creator's own coins: ticked in the launch form (same
  transaction) or with "King of the Hill · 1 SOL" on the coin in My Coins and on its coin page (`KingClaim.js`, which also holds `throneMemoIx`).
  `/api/king-throne` reads claims from the treasury's on-chain history, queues them 24h each and returns the current
  king for every visitor; `?mint=` checks a coin is real before paying. With no paid claim the banner shows the top
  genuine 24h gainer among Solana coins (a coin under a day old shows its change since launch tagged with its age, `lifeAge.js`, as does
  the top ticker `LiveTicker.js`). Keep the price in step with the Copilot facts.

## Coin Analyzer

- Clicking any coin opens `CoinAnalyzer.js`, a full page with its own link (`/?coin=<mint>`; Back closes it).
- Exchange coins (an id under 32 characters: Bitcoin, Kaspa…) get the exchange screen (`CexTrade.js`), laid out like Futures: a strip of live figures, chart
  (every button is a stretch of time, the owner's choice: "1 min / 5 min / 15 min / 1 hour / 4 hours / 24 hours / 7 days / 30 days / 90 days / 1 year" (`CEX_RANGES`),
  each drawn with candles small enough to fill it (1s, 5s, 15s from Binance's real 1-second klines; 1m, 5m, 15m, 1h, 4h, daily), the view set to exactly that
  much time (`visibleSecs` on `AnalyzerChart`, at least 20 candles) and the candle size written at the row's end (`CANDLE_WORDS`); second periods only for
  coins Binance trades; DEX coin pages have the same row (from "1 hour" unless Binance has the coin). Every coin page opens on "24 hours" (15-minute
  candles), a coin under 15 hours old on "1 hour" (1-minute candles) (the owner's rule; `chartOpen.js` `openTf` / `openRange`, used by the coin page,
  `prefetchChart`, the first script's link request, the chart pack and the chart robot, so what is kept ready is what opens); `useOlderCandles` loads older
  real candles while scrolling back, not for second candles) | order book / trades / depth | trade boxes, a futures
  card (`FuturesCard` → `window.__prOpenTrade` + `pr:goto`/`pr:trade` opens Trade → Futures on that market; `api/lighterMarkets.js`: same ticker and a price
  within 3%) and alerts; under them the coin on every exchange (gap to the busiest one, both read in the same minute; rupee prices at the bank rate), buyers
  and sellers (Binance klines' taker volume, else the live trades), past performance from real daily candles, and facts. `useCexMarket`: a Binance coin's whole
  book is kept in the browser from Binance's stream (REST snapshot + every `depthUpdate` in order; a missed one = a new snapshot), drawn every 350 ms (900 ms on
  phones); others, or a browser that can't hear the stream for 6 s, read `/api/cex-market` every 2-3 s. Prices are grouped (`groupSteps`, `bookMath.js`, shared with
  Futures) unless the visitor picks "No grouping". A 24h high/low always holds the price now.
  Trade from the chart (like Padre's): a right-click (a 600 ms long-press on phones) on the chart opens `PriceMenu` (AnalyzerChart.js) at that price: below
  the price now "Buy the dip at", above it "Take profit: sell at" (Jupiter limit orders only fill that way round, so the other side is never offered), an alert
  above/below, copy price. `onPriceMenu {buy, sell, go}` from CoinAnalyzer (Solana trade box only, not a wrapped coin behind the real one; a coin that failed
  its check gets sell only); `go` sends `sideReq.limitUsd`, and TradePanel switches to Limit with that price in SOL (`limitWant`). Cashback like Padre's
  isn't possible: the site takes 0% on trades, so there is no fee to give back.
  Chart: `AnalyzerChart.js` (lightweight-charts v4: candles or line and volume by default; EMA 9/21/50, Bollinger, VWAP, Supertrend 10/3 (green/red by side),
  Ichimoku (tenkan, kijun and the two cloud lines 26 candles ahead: whitespace times past the last candle only while it is on), Donchian 20, Keltner 20/2,
  Parabolic SAR (dots), pivot points (previous UTC day, or week on daily candles, as price lines),
  swing-point S/R levels and synced RSI/MACD/Stochastic panes plus ONE more panel picked from ADX/DMI, OBV, CCI, MFI, Williams %R, ATR (`OSC`, `pickPanes`
  turns the others off) sit in one Indicators menu, off by default). The page is kept simple: key stats, chart, live trades, buy/sell pressure, safety, holders, alerts and links (no technical-read, levels, volume-profile, pools or market-health cards). Indicators are in
  `analyzerMath.js`, computed only from the real candles shown. Chart types (candles, hollow, Heikin Ashi, bars, line, area, baseline), Auto/Log/% scale, SMA 20/50/200, volume MA, a
  Stochastic pane, fullscreen (toolbar button and a corner box button), PNG snapshot, go-to-latest and a next-candle countdown. The time axis and crosshair show the visitor's local time (lightweight-charts defaults to UTC); tiny prices use 4 significant digits with a subscript zero count ($0.0₅3926); the visible range's highest high and lowest low are marked with their exact prices (arrows as series markers, the H/L texts as HTML labels kept inside the pane and clear of the corner button: the library's marker text was cut off at the edges); daily and longer candles show only their UTC date on the axis, crosshair and readout (`dayTick`/`dayTime`), never a clock time; on intraday
  candles a day mark (the library puts them at 00:00 UTC) also says its local clock time, "17 Dec 05:30" (`clockTick`); a flask button at the chart's top right
  ("View on Chart Lab" on hover) opens Pro Hub → Chart Lab on the same coin and candle size (`window.__prOpenLab` + `pr:goto` "home" + `pr:lab`); line/area colours and the last-price line follow the real direction. Candles keep a fixed ~8px spacing (a coin with few candles shows them at the right edge, never stretched wide). Drawing tools (`ChartDrawings.js`,
  "Draw" button: trend line, ray, horizontal/vertical line, rectangle, parallel channel, Fib retracement, long/short
  position with R:R, price-range measure, brush, text, magnet, eraser, undo, hide; a horizontal line can set a price alert; a selected drawing can change colour, thickness, solid/dashed/dotted, rectangle fill, trend extend, text and size, and be duplicated, locked or hidden; a list button shows every drawing) are an SVG layer storing real (time, price)
  points, kept per coin for the visit (`pr_draw_v1:<chain>:<addr>`, cleared at the next load); they never change chart data. Under the live trades, Callouts (`CoinCallouts.js`): every callout of the coin by the world callout robot (`/api/world-calls?coin=`) and people's calls of it (`/api/calls`), newest first, each with its move since the call at the page's price, a Flex card on gains and "Call $X" (opens Community's composer); a coin nobody called says so. Holders carry the names their owners gave themselves in public (`api/walletNames.js`: pump.fun profile names from pump.fun's own trade feed, kept by the trade store's `noteTraders`; .sol names read on-chain: favourite domain, else an owned .sol domain via the name program, a few indexed reads a minute; never invented; `/api/analyzer?names=1` = counts), pool holders named by their exchange. `/api/analyzer?mint=` returns on-chain
  safety, top holders and every DexScreener pool (cached 2 min).

## Solana RPC and Meteora pools

- Server routes get a connection via `withRpc()` in `src/app/api/solanaRpc.js`: a server-only `SOLANA_RPC_URL` if set, then the
  public servers (publicnode, mainnet-beta), and the site's Helius RPC (`NEXT_PUBLIC_SOLANA_RPC_URL`) LAST, as a backup: its
  monthly allowance is for visitors' own trades, and the robots' reads used it up (31 Dec 2026: Helius answered "429 Too Many
  Requests: max usage reached" and every buy and sell on the site failed). A server answering "max usage" / 401 / 403 is left
  out 30 min, a plain 429 for 30 s (`rpcTrouble`, `markOut`, `rpcIsOut`; the trade robot's raw calls and logo lookup's paid
  `getAssetBatch` follow it); every call has a 10 s timeout. publicnode blocks `getTokenLargestAccounts`/`getTokenAccountsByOwner`;
  api.mainnet-beta rate-limits them, so those still reach Helius when the public servers refuse.
- The browser's connection (`WalletBridge.js` ConnectionProvider config and the launch form's own) uses `rpcFetch` (`rpcFallback.js`):
  Helius first, and on 429 / 401 / 403 / 5xx or an allowance error the same request goes to publicnode, then mainnet-beta, with
  Helius skipped 30 min (30 s for a plain rate limit). publicnode's 403 "Indexed requests require a personal token" (wallet token-account reads) sends only that request on, never takes publicnode out (it once left mainnet-beta alone, and a busy moment there showed visitors Helius's "max usage reached"); public servers get a second round after 1.2 s, and while Helius is out its own refusal is never shown ("Solana's servers are busy"). The server's `rpcTrouble` ignores that 403 too. `patchConfirm` makes `confirmTransaction` ask `getSignatureStatuses`
  every 1.5 s (block height checked for expiry, one last look before "expired") instead of web3.js's websocket, which stays on
  Helius and went silent when it refused. Tested against a stand-in answering Helius's exact "max usage reached": the plain
  connection failed like the live site, the fallback read blockhashes, fees and confirmations; the trade robot's test buy,
  sell, limit and cross-chain trade passed; the launch form reached the wallet in 2.8 s.
  `sendEverywhere` (rpcFallback.js): every signed trade (`jupiterSwap.js`), limit order sent by the site (`jupiterLimit.js`) and
  launch (re-sends in `CreateModal.js`) goes to every server at once (the connection's own, `NEXT_PUBLIC_SOLANA_RPC_URLS` = more
  paid servers, comma-separated, tried before the public ones, and publicnode / mainnet-beta) and again while it waits; one
  signature, so it lands once. Site doctor line `siterpc` asks Helius itself and turns red (Telegram alert to the owner) on "max
  usage" / 401 / 403, since trades quietly use the public servers meanwhile. Scale limits that need the owner's money, not code:
  Helius's plan (free = 1M credits a month), the Hostinger plan (the server is killed at ~1 GB, 20 times on 31 Dec 2026), and
  Jupiter's paid API once lite-api.jup.ag ends.
  The server may use the paid server(s) (`NEXT_PUBLIC_SOLANA_RPC_URL(S)`) only within an hourly budget (`paidRoom` / `spendPaid` in
  solanaRpc.js, `withRpc(fn, { budget: [name, perHour] })`): all of the server `SERVER_PAID_RPC_PER_HOUR` (default 3,000 ≈ 2.2M a
  month), tools robot 300, trade robot 300, callouts 300, wallet names 0; over it the paid server is left out. Measured 31 Dec
  2026: with the public servers refusing, the tools robot alone sent ~46 reads a minute to Helius (~2M a month). Spent this hour:
  `/api/speed-guard` → `paidSolanaThisHour`. Helius (checked 31 Dec 2026): Free 1M credits / 10 rps / 1 sendTransaction a second;
  Developer $49, 10M / 50 rps / 5 sends a second; Business $499, 100M / 200 / 50; most calls 1 credit, getProgramAccounts and DAS
  10. One buy or sell from a browser ≈ 15 credits (account reads, lookup tables, blockhash, 2 test runs, ~3 sends, ~3 status
  reads); the open trade box reads 2 balances every 20 s, only while the tab is in view.
- **Launches use Meteora's Dynamic Bonding Curve** (`@meteora-ag/dynamic-bonding-curve-sdk`, program
  `dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN`). All rules live in `src/app/curveSettings.js`: 1B supply, 6 decimals,
  no mint authority, start ~$1,560 market cap, graduation (auto-migration to a DAMM v2 pool by Meteora's migrator) at
  ~$10,000 market cap (the owner set it in Dec 2026, before the config existed; both converted to SOL when the config is created), 3.69% of supply to the treasury ("leftover", 36,900,000 coins,
  withdrawable only after graduation), 4% locked for the creator (40,000,000 coins; the owner's split, Dec 2026, was 5% + 5%; released at graduation into a Jupiter Lock escrow; claimed with "Claim my 4%" on My Coins: `creatorLock.js`, Jupiter Lock's own `claim_v2`, tested in LiteSVM),
  1% trading fee split 50/50 treasury/creator (Meteora keeps 20%), 0.01 SOL launch fee (Meteora keeps 10%), 1%
  graduation fee, graduated pool LP 50/50 treasury/creator, permanently locked.
- ONE config, created once by the fee robot itself (first run holding ≥0.015 SOL with no config found by two reads, none treasury-signed and no
  `CURVE_CONFIG` pin; live SOL price; checks every 2 min until it exists); `/admin` (`src/app/admin/page.js`) can still create it with the treasury wallet. Its fee claimer is the fee robot
  (`src/app/api/feeBot.js`): its own wallet, key only in Hostinger env `FEE_BOT_SECRET` (never the treasury's key; refused if it
  is). Started by `instrumentation.js`, every 2 h (and caught up by `/api/curve` calls) it collects into the treasury: curve trading
  fees and launch fees (paid straight to the treasury), and after graduation the graduation fee, the 5% share (`withdrawLeftover`) and
  its locked DAMM v2 position's pool fees (`receiver` = treasury); graduates a coin Meteora's migrator left full for 30+ min; keeps
  0.02 SOL and forwards the rest, never while the launch settings don't exist yet. Every transaction is simulated first, from its raw bytes
  (`liveSender`: Anchor is a server external, so the SDK's transactions come from another copy of web3.js and `simulateTransaction(tx)` crashed with "reading 'numRequiredSignatures'" on the first live run). Status `/api/fee-bot` (`?run=1` at most every 15 min) on
  `/admin`. Before graduation a coin's first fee claim waits for 0.01 SOL (it opens the treasury's token account for the coin, a ~0.002 SOL deposit). Tested in LiteSVM against Meteora's real programs, including a lamport-exact ledger of every payment to treasury and creator (fees 50/50, launch fee 0.009, graduation fee 1%, both 5%s). The fee claimer can't be changed after the config exists;
  a leaked robot key would expose future fees, never the 5% or the liquidity. `/admin` won't create the config until the robot is set. `/api/curve` finds that config on-chain
  (fee claimer + leftover receiver = treasury; pin with env `CURVE_CONFIG` if more than one exists) and returns
  coin status (`?mint=`, `?creator=`, `?all=1`; `all` adds each coin's Metaplex name/ticker/logo). Coins launched here that are still on the curve join the
  market lists through `siteCoinRows` in `fetchSolanaCoins.js` like any other coin (no ranking boost; another source's row for the coin wins). Until the config exists the launch form says launches are being set up.
- Site launches' own files (`api/launchFiles.js`): Pinata's public gateway refuses Hostinger (429), so the site couldn't read its own
  launches' logos and links. The upload route keeps the logo and the metadata file by IPFS address (temp folder
  `createcrypto-launch-files-v1/<cid>.img|.json`), and `curveData` (`metaJson`), `logoLookup` and `logoCache.getLogo` read that copy before any
  gateway. A coin whose file the server never saw gets Jupiter's copy of its logo (`jupIcons`: `addMeta`, `chainLogos`, and the logo robot after
  a failed download, `tryJupiter`); a metadata file that couldn't be read is asked again after 2 min (`retryAt`). `/api/curve?all=1` hands every
  launch to the logo robot. Calling a coin (`checkCoinWhy` in `callsStore.js`, `/api/calls?check=` → `{coin, why: unsafe|checking|noprice}`) no longer
  refuses when Jupiter's price API refuses the server: `pricesNow` falls back to the price robot's quote, then the coin's own curve (`sitePrice`);
  the composer says the real reason (the OM launch was refused as "honeypot" while it only lacked Jupiter's price).
  Search (`/api/search`, `siteLaunches`) finds the site's own launches by name, ticker or address from `/api/curve?all=1`'s list (the route leaves it on
  `globalThis.__prSearchSite` each time a visitor's page asks; else read in the background): DexScreener / GeckoTerminal answer "OM" with big coins and
  never reached the OM launch.
- Every coin's logo is on IPFS (`/api/token-metadata`, needs `PINATA_JWT`): redrawn at 512px at most before upload (`walletLogo` in CreateModal.js: PNG, or JPEG for a big photo with no see-through parts; an animated GIF as sent), since wallets give up on slow pictures (OM's 1.27 MB logo took 7 s from Pinata's public gateway; pump.fun points its coins at its own `dbd.mypinata.cloud`, so set `PINATA_GATEWAY` to a dedicated gateway); otherwise uploads as sent. Right after the upload the creator's browser asks for the details file and logo once (`no-cors`), so the gateway has them ready for the first wallet. Tickers are letters and numbers only (`cleanTicker`: A-Z, 0-9, up to 10): an emoji ticker (OM launched as 🕉) shows blank in some wallets and apps and can't be searched (an uploaded SVG is turned into a 512px PNG in the
  browser: an SVG data link was being dropped), images ≤3MB. The logo box comes last in the form and offers only two choices, "Make with AI"
  (the logo maker) or "Upload image"; there are no built-in styles and no link box, the preview coin stays blank ("Upload image", a tap opens the
  picker) and a launch needs a logo. Once there is one it shows with a remove button. No paid "Verified" badge (it only ever showed in the creator's browser).
- The launch form is five numbered steps for beginners: left column = the live preview, **1 Your logo** (Make with AI / Upload image) and "You earn" (`CreatorEarnings` in CreateModal.js: four positive, true tiles from `curveFacts.js`: 0.4% of every trade = 1% fee x 80% after Meteora x 50%, the first buy and 4% grow with the price, half the graduated pool's fees, My Coins' one-tap claim; the owner wants only the upsides there); right =
  **2 Name your coin**, **3 Get noticed** (optional website / X / Telegram links and the free website card: a big highlighted card, `.cc-site` in
  globals.css: title, FREE badge, one line and "See an example"; no address, no feature chips, no small print, the owner's choice), **4 Your first buy**, **5 Launch**
  (King of the Hill extra, total, button). The "Same fair rules for every coin" box was removed at the owner's request (Dec 2026). On phones (<1024 px, the owner's order; desktop unchanged) the logo step comes just before Launch (`logoStep(n)`: 1 Name, 2 Get noticed,
  3 First buy, 4 Logo, 5 Launch; one shared file picker) and "You earn" moves to the success screen after the launch. The success screen shows the coin's website address (`createcrypto.in/<name>`) with a small Copy button and an Open link.
- `CreateModal.js` launches with `createPoolWithFirstBuy` (minimum $1 first buy by the creator, `MIN_FIRST_BUY_USD`),
  simulates, then re-sends the signed transaction until confirmed. Fast path (measured 1.1 s from the Launch tap to the wallet's request): the coin's address and its logo +
  details are uploaded while the form is filled in (`uploadMeta`, 2.5 s after the fields stop changing, 6 uploads at most, reused
  when nothing changed), the launch settings are kept fresh every 45 s, and the upload, settings, blockhash and the network's
  priority fees are read at once; a priority fee (`setComputeUnitPrice`: the median of recent fees, 20,000-200,000 micro-lamports,
  at most ~0.0003 SOL) lands it in busy blocks. Right after it confirms the form tells the server (`/api/curve?mint=&fresh=1`, at
  0/2/5/10 s, then `/api/coin-safety`). `fresh=1` (launch form, My Coins) skips the 10-minute "not a curve coin" memory, which
  used to hide a coin asked about a moment before the server's Solana connection saw it. Coins the curve route reads on the site's
  config are noted as the site's own (`noteSiteLaunch` in coinSafety.js, `globalThis.__prSiteMints`): their rules are fixed
  on-chain, so the safety check never leaves them waiting for Jupiter's record and Jupiter's early `isSus` flag doesn't hide
  them (every other rule applies). Phantom and Jupiter decide their own listing and warnings. There is no separate liquidity-pool step any more
  (the old Meteora DAMM v1 pool page and `/api/meteora-pool` were removed).
- Launch robot (`api/launchBot.js`, robot "launchcheck", every 30 s, state `globalThis.__prLaunchBot`, `/api/launch-bot`, `?mint=` one coin, `&now=1` checks it
  at once; site doctor line `launchbot`): checks every coin launched on the site's config (list from `/api/curve?all=1`; under 1 h old every minute, under a day
  every 10 min, else every 6 h; a failing coin again after 2 min): ticker letters/digits (wallets show an emoji ticker blank), the details file and logo answer
  fast and small enough for wallets (the server's own copy as fallback), Jupiter's record (logo, sus, authorities, holders, organic score), RugCheck's summary
  (`api.rugcheck.xyz/v1/tokens/<mint>/report/summary`, 3 h), the site's safety verdict, the coin website, the logo robot (repairs with `noteLogos`), a price
  and search. Pinata's public gateway refuses Hostinger's address (429), so the robot and the server's IPFS reader (`metaJson` in curveData.js) read the
  site's own launches through the site's own gateway (`ownGateway()` in launchFiles.js = `PINATA_GATEWAY`); a read every gateway refused is marked `skip`
  ("this server couldn't check it"), shown neutral and never counted as the coin's problem. The server refuses a non-alphanumeric ticker at upload (`/api/token-metadata`), and the website content check runs on the words and logo right
  at upload (`precheckSite`, keyed by `contentKey` = name/ticker/description/logo), so a coin's website is ready the moment it launches. The creator's coin page
  shows the robot's checks ("What wallets see") and the launch success screen and coin page have "Open in Phantom / Solflare" buttons (`WalletOpen.js`:
  the wallets' own browse links, so the coin opens inside the wallet app where its balance shows).
- Site launches have a price at once: the price robot reads the site's own curves from `/api/curve?all=1` (`refreshSiteCurves`, every 12 s while one is on
  screen; `siteCurve`: price = priceSol x SOL/USD, liquidity = the curve's real SOL x 2, status `exact` under 15 s old), since Meteora DBC curves are in no
  other price source for minutes.
- My Coins (`CreatedCoinsPage.js`, section "portfolio"; "pool" renders it too) lists each coin with its curve progress;
  "Open coin page" shows `MyCoinPage.js` (link `?mycoin=<mint>`; a new launch opens it): on-chain price, market cap and
  SOL in the curve/pool from `/api/curve?mint=` (`priceSol`, `mcapSol`, `liquiditySol`), the creator's fee and pool-fee
  claims, View on Meteora (`app.meteora.ag/dammv2/<pool>` after graduation; the curve pool on Solscan before), Jupiter,
  sharing, and `CoinLaunchDetails.js` (wallet checklist, real chart, holders). "Claim everything" (`creatorClaims.js`:
  `readCreatorEarnings` + `buildCreatorClaims`) claims the creator's curve fees, pool fees and 4% lock as separate
  transactions signed with one `signAllTransactions` approval (each simulated first); My Coins shows a reminder of what is waiting.
  Creator claims always need the creator's own signature, so they can't be automatic without custody (by design).
- After graduation the DAMM v2 pool (`dammPool` in `/api/curve`) has two permanently locked positions, treasury and
  creator; `src/app/poolFees.js` (`@meteora-ag/cp-amm-sdk`) builds their "Claim pool fees" transactions (`/admin` and
  My Coins). The whole life cycle (settings, launch, buys, every claim, graduation, 3.69% / 4% withdrawal and sale, pool fees; re-run with 3.69% / 4% at SOL $90, $125, $185)
  was tested against Meteora's real programs in a local Solana (LiteSVM).

- AI logo maker (`logo/LogoMaker.js`, a `lazyPart` of the launch form; links `/?create=1` form, `/?logo=1` straight to it; free). A logo is a small "recipe" (`logo/vocab.js`:
  background, colours, style, pictures/letters/drawn shapes, things worn, effects, frame, text; `cleanRecipe` lets nothing else through) that `logo/engine.js` turns into
  one SVG and `logo/render.js` into a 1024 px PNG in the browser. Parts: `backs.js` (26 backgrounds), `wear.js` (42 things), `anchors.js` (where eyes, head and neck are on each
  picture: a new character needs a line there), `own.js` (samosa, chai, rupee coin…), `text.js` (letters as outlines from `fonts.json`), `paint.js`. Pictures: `public/logo-art`
  (Microsoft Fluent Emoji, MIT, licence file beside them), listed with bounds, main colour and English + Hindi search words in `logo/artIndex.json`.
  `logo/drafts.js` = the instant designer, no AI: `readWish` (English, Hinglish, Hindi), `designs` (4 finished logos), `change` (edits by chat; null when the words aren't an
  edit), `remix`. The AI designer (`api/logoAi.js`, `/api/logo-ai`) adds its own a few seconds later: Gemini's small models first, then Groq, answers checked by `cleanRecipe`;
  Claude only with `LOGO_CLAUDE=1` (paid); limits 30 an hour per visitor, `LOGO_AI_DAILY_LIMIT` 700 a day. Real AI pictures only when the owner sets `CF_ACCOUNT_ID` +
  `CF_AI_TOKEN` (Cloudflare Workers AI, free 10,000 neurons a day) or `GEMINI_IMAGE_MODEL` (Google bills it). Never real people, gods, brands or film characters (`REAL`).
- Telegram group in one tap: REMOVED from the launch form at the owner's request (Dec 2026; the code below is kept, unused). (`TgGroupButton.js`, `api/tgGroups.js`, `/api/tg-group`; shown only while `TELEGRAM_BOT_TOKEN` is set, the
  launch alerts' bot): POST name/ticker/description/logo → a random code (2 h, 8 an hour per visitor, `wordsFlag` names refused) and
  `t.me/<bot>?startgroup=<code>&admin=change_info+pin_messages+invite_users+delete_messages`; Telegram lets the creator pick a group of theirs (only people can create groups,
  so an empty one made in Telegram works), adds the bot as admin with those rights and sends it `/start@bot <code>` (core.telegram.org/bots/features#deep-linking,
  /api/links). The bot (getUpdates every 2 s only while a code waits) sets the title "Name ($TICKER)", the logo as photo (JPEG 640 via sharp), the description, pins a
  welcome post and makes the invite link (`exportChatInviteLink`), which fills the Telegram box; a group Telegram upgrades to a supergroup midway (`migrate_to_chat_id`)
  is followed. Missing rights → the form lists them and `/setup` in the group finishes it. Without the token the card still shows, its button off, with "being switched on" and the paste-a-link fallback; above it a card names the coin's free website address (`createcrypto.in/<ticker>`, made at launch, "See an example"), hidden for coins `wordsFlag` refuses. After launch the form sends `{code, mint}` and the bot pins the address with a
  Buy button. `TELEGRAM_API_BASE` points it at a stand-in server for tests. X accounts can't be made this way (see the X kit).
- AI X kit: REMOVED from the launch form and My Coins at the owner's request (Dec 2026; the code below is kept, unused). (`xkit/XKitBox.js` fold-out → `xkit/XKit.js`, a `lazyPart`; in the launch form under the logo, and on the creator's coin page with the coin's link): username
  ideas, profile name, bio and five first posts at once from `xkit/xText.js` (X's limits: `xLength` counts a link as 23 and emoji as 2), rewritten by the free AIs through
  `/api/x-kit` (`api/xKit.js`: Groq first, Gemini first for Hindi/Hinglish; only the launch rules' figures, nothing promising a price, no links of its own; 20 an hour per
  visitor, `XKIT_AI_DAILY_LIMIT` 600); profile picture (400 px) and banner (1500x500, name and logo clear of where X puts the profile picture) drawn in the browser
  (remote logos through `/api/logo-proxy`). The creator signs up on X themselves and pastes the profile link, which fills the X field. Never build a robot that creates
  or logs in to X accounts or keeps their passwords: X allows only people to make accounts, and its API has no free tier (pay per use since Feb 2026: $0.015 a post,
  $0.20 with a link) and no documented way to set someone's picture or bio.
- `restDecor()` (speedWatch.js): a window that covers the page stops the glows behind it while it is open; full-screen windows use a plain dark cover, never `backdrop-blur`
  (the blur re-rendered with every live price: the logo maker's first designs took 12.9 s instead of 1.4 s on a computer without a graphics card).

## Growth (referrals, sharing, alerts)

- Referrals (`referral.js`): `?ref=<wallet>` is kept 30 days (first link wins, `pr_ref_v1`). In the Swap API route, `REF_SHARE_BPS` (10) of the
  site fee (0.25% when it was on; spot is now 0%, so `REF_SHARE_BPS` = 0 and nothing is paid) goes to that wallet as a second SOL transfer in the same transaction (`buildWithFee`; never the trader's own wallet or the
  treasury; only to a wallet that already holds the rent minimum). Links: My wallet "Refer & earn", coin page Share, My Coins share kit.
- `SupplyBox.js`: who owns a site coin's supply, from its config on-chain (`split` in `/api/curve?mint=`: `swapBaseAmount`,
  `migrationBaseThreshold`, locked vesting, the rest = treasury leftover). With $10,000 graduation: about 66% curve, 26% pool, 4% creator + 3.69% CreateCrypto (Meteora SDK, any SOL price); about $2,620 of buying graduates a coin and the price rises about 540% from the start.
- Community has five categories (switch at the top of `CommunityPage.js`; `?ccat=callouts|x|insta|bsky|news`, kept in `pr_comm_cat_v1`): Callouts (everything below), X, Instagram, Bluesky
  and News (`social/SocialPage.js`, a `lazyPart`). Layout (Jan 2027, `CommRail.js`): on wide screens (xl) a pinned left rail with every category and its count
  of today, callouts today / doubled, the best call of the day and the coins most called now (live prices); below xl one slim sticky row of category chips
  (`CatChips`). `useWorldSums` (WorldBoards.js) is one shared poll every 20 s for every part that reads it.
- Post robot (`api/socialBot.js`, started in `instrumentation.js`, every 5 s; state `globalThis.__prSocial`, file `createcrypto-social-v1.json`): the real X posts and Instagram reels coins
  were made from. The coin robots leave post links of coins' profiles in `api/socialInbox.js` (`heardLinks(chain, addr, {y,n,i,m,b,k}, links)`), and visitors add posts (8 an hour).
  Each post is asked for at X's oEmbed (`publish.x.com/oembed`, free, no key:
  text, writer, language; 404/403 = dropped, asked again after a day) or Instagram's (`graph.facebook.com/v25.0/instagram_oembed`, no token, 1,000 an hour). Instagram's terms allow it for
  embedding only: keep nothing but "it can be shown", never captions, names or likes. `socialWords.js` hides slurs, sexual and "free money" posts; an advert shows only while its coin passes.
  A coin is named only when it passes the scam check, `isGenuine` and was read in the last 45 min. The X page shows only posts of the last 48 hours (post time from its id,
  `isFresh`) about crypto, futures, gold or commodities (`isMarket` in `socialWords.js`, `p.mk`), the same writer's same words once (`dupKey`); older posts stay for coin pages. On wide screens the side column holds
  the "Whose posts become coins" board, then more posts under it (`columns` with a start height), so no space stays empty.
  Lists: hot (every third post = crypto news), crypto (`sort=crypto`, topics
  `cat=t:b|e|s|x|m|d|r|h|i|g|f` from `topicsOf`), winners ("Up 500%+": coins up 500%+ by their checked gain, `gainOf`), new, copied, big, legends (`pk` = pump.fun's ATH or two readings), names
  (`BIG_NAMES` in `socialLinks.js`); filters `cat=memes|gold|futures|media|coins`. 9,000 X + 3,000 Instagram + 5,000 press posts at most, each checked again after 3 days; `api/socialSeed.json` = links of the first day (numbers only). Reports: 3 visitors hide a post.
  `/api/social` (`k`, `sort`, `cat`, `q`, `from`, `n`; `sums=1`; `boot=1` = the first screen of both pages; `coin=&chain=`; `status=1`; POST `add` / `report` / `gone` / `frames`).
- Bluesky robot (`api/blueskyPosts.js`, started in `instrumentation.js`, every 5 s; state `globalThis.__prBsky`, file `createcrypto-bsky-v1.json`): Community's fourth
  category (`?ccat=bsky`, `/api/social?k=b`, sorts hot/new/top/talk, the same `cat` filters plus topics `t:b|e|s|x|d|r|h|i`). Bluesky's public API (`public.api.bsky.app`,
  no key; its search answers 403 without a login, its feeds don't): ~31 crypto/markets feeds (`FEEDS`; Dec 2026 added Crypto Twitter, Solana, memecoins, Dogecoin, trading signals, investing, quant; feeds are found with `app.bsky.unspecced.getPopularFeedGenerators?query=` and kept only when they had fresh posts), each one's newest page in turn (~every 2 min), read back to 48 h every
  30 min. Kept: no replies, no label on the post or writer (adult, spam, `!no-unauthenticated`), English/Hindi, `isMarket` on its words or shared article, no `badWords`; a writer's
  same words (numbers aside) once, `WRITER` 4 posts per writer per list. Bluesky's developer guidelines: reports (3 visitors hide a post, 2 hidden = the writer is blocked),
  deletions (every post asked for again about every 10 min with `getPosts`, gone = dropped), a public contact email (`ContactEmail.js`, the owner's Gmail by their choice: in the footer of every page and Community's note, text with a copy button, never a link; the Copilot gives it when asked). Drawn by `social/BskyPost.js` (pictures and
  videos from cdn.bsky.app / video.bsky.app, HLS plays where the browser plays it natively; a shared article shows its title, never a link). Reddit can't be added: Reddit closed
  new Data API requests on 31 Oct 2026 and ends public access in March 2027 except paid partners; the News category stands in for it.
- News & forums robot (`api/newsPosts.js`, started in `instrumentation.js`, every 5 s; state `globalThis.__prNews`, file `createcrypto-news-v1.json`): Community's fifth category
  (`?ccat=news`, `/api/social?k=n`, sorts hot "Top stories" / new / talk "Most discussed", `cat=news|forums|memes|gold|futures|t:x`, `thread=<key>` = a forum thread's first comments,
  read on a tap, kept 5 min, 30 a minute). News: news sites' own RSS feeds: headline, the feed's summary cut to 280 characters, its picture, the site's name; never the article, never
  a link. The press reader hands every page it reads to `noteFeed` (no second request); `EXTRA` = 14 more feeds read here (each every 10 min, one per 20 s), only where robots.txt
  allows the feed (The Defiant, AMBCrypto disallow theirs; CoinCentral doesn't answer). One story told by several sites = one card (`stories`: shared title words, 12 h), the others
  named ("Also reported by"). Forums: Hacker News (`hn.algolia.com` search, one query a minute in turn, stories with 2+ points or a comment) and Lemmy (an open Reddit-like
  network; `lemmy.world/api/v3/post/list`, one community every 45 s; deleted/removed posts dropped when re-read; no NSFW, no bot accounts). All: last 48 h, crypto / commodities
  as markets / futures words (`COMMOD`, `FUT`, as on Bluesky), no `badWords`, no paid promotion (`PROMO`: presales, casinos, press releases, sponsored). One site's 2nd, 3rd…
  story of a list counts less (`spread`). Reports: 3 visitors hide an item. Drawn by `social/NewsPost.js`.
- Press reader (`api/pressPosts.js`, part of the post robot; every page it reads also goes to the news robot's `noteFeed`): X posts that crypto news sites quote, found in their public RSS feeds (23 sites, newest page every 8 min (Crypto Adventure's one big page every 30), one page every 9 s or more,
  older pages every 6 h back to 48-hour-old articles, only what their robots.txt allows; `w` = who quoted it); a quoted X post over 48 hours old is never asked for; kept only when the
  post itself is about crypto (`isCrypto`; `WIDER` = big names who write about everything). Feeds that only carry summaries (Cointelegraph, Decrypt, CoinDesk…) hold no post links.
- pump.fun coin finder (`api/pumpFinder.js`, every 5 s; state `globalThis.__prPumpFinder`): one page of pump.fun's coin search every 20 s (`socialTerms.js`, 562 words x 150 coins, ~9 h a round)
  and Jupiter's newest coins every 25 s, each looked at again after 4, 20 and 90 min; living ones ($1K+ liquidity or on the curve, $400+ traded a day, $5K+ market cap by Jupiter, 100 a call)
  go to the all-chains robot (`foundCoin`), which reads their pools; the usual scam check follows. 9 in 10 of pump.fun's "living" coins that the lists miss have no trading.
- India in Community (most visitors are in India): every page has an "India" filter second in its row (X, Instagram, Bluesky, News; topic letter `i`
  in `socialWords.js`: India's cities, rupees/lakh/crore/₹, RBI/SEBI/FIU-IND/TDS, Indian exchanges, MCX/NSE/Sensex/Nifty; any Hindi text counts), and India's
  items count more in "For you" / "Top stories" (news and Bluesky ×1.5, X/Instagram +1,500 fading over 12 h). The filters read Hindi (`HI_CRYPTO`, `hiGold`
  ("सोना" alone also means "to sleep": only "सोना-चांदी" or with a price word), `hiFut`), so Hindi posts and headlines pass. Indian sources: Inc42 (news
  robot `EXTRA`), Mudrex's market news and Bitcoin World (press reader `FEEDS`, so their quoted X posts come too; `INDIAN` sids are tagged India), and on
  Instagram India's exchanges, business news (CNBC TV18, Zee Business, NDTV Profit, Mint, Business Standard, Financial Express, ET Now…) and #cryptoindia
  #cryptohindi #bitcoinindia (`INDIAN` in igDiscovery.js; a post keeps its caption's topic letters `ti`, never the caption). Saved items are re-tagged on load.
  `INDIAN_VOICES` (socialWords.js): 100 Indian crypto / trading voices and Indian exchanges the owner listed (Instagram usernames and X handles): the
  Instagram reader asks Meta for each one's newest posts every 90 min (jobs `p`, kept only when the caption names crypto, a commodity or futures; a
  non-professional account is skipped for a week), and an X post by one of them is tagged India (`xTopics`). X has no free way to follow accounts, so
  their X posts come only when a news site quotes them or a visitor adds them. Meta refused coindcx / coinswitch / mudrex / zebpay / wazirxindia /
  bitbns; the exchanges' own usernames (coindcxofficial, coinswitch_co, zebpayofficial, wazirx, officialmudrex) are in the list.
  Not used: Google News' RSS search (its robots.txt disallows `/rss`); Economic Times, Mint, Moneycontrol, Financial Express, The Hindu BusinessLine, NDTV
  Profit, CNBC TV18 and India Today couldn't be reached from the build sandbox to test (the environment tool refuses those hosts); Business Standard, Zee
  Business, The Crypto Times, ZebPay, Giottus and CoinDCX's blog answer 403 to programs.
- YouTube live button (`LiveButton.js`, a `lazyPart` in `page.js`, hidden while a coin page is open): a small red "LIVE" pill at the bottom left
  (above the phone menu) only while a big Indian crypto YouTuber is streaming; a tap plays the stream in our own player (youtube-nocookie
  embed, sandboxed, other live streams beside it), never a link out. Robot `api/ytLive.js` ("ytlive", every 5 s, state `globalThis.__prYtLive`,
  file `createcrypto-yt-live-v1.json`, `/api/yt-live`, `?status=1`): YouTube's official Data API v3 only (its robots.txt disallows
  `/feeds/videos.xml` and its pages for programs), key `YOUTUBE_API_KEY` in Hostinger (sent as `X-Goog-Api-Key`; nothing runs without
  it). Names = `INDIAN_VOICES` + `YT_LIVE_HANDLES` (comma list) looked up as handles (`channels.list forHandle`, every 3 days, a miss
  after a week); channels with `YT_MIN_SUBS` (100,000) subscribers are big: one channel's newest uploads every 20 s (`playlistItems`),
  candidates checked every 60 s (`videos.list`, 50 a call): live, embeddable, `isMarket` title/description, no `badWords`; biggest
  audience first, 12 at most. 6,000 units a day at most (YouTube's free day: 10,000). Checked by the site doctor (`ytlive`).
- YouTube page (Community's sixth category, `?ccat=yt`, `social/YouTubePage.js`, a `lazyPart`; its tab shows only while `/api/yt-live?videos=1` says `on` with videos):
  the YouTube robot (`api/ytLive.js`) also keeps market videos of the last 48 hours: uploads of `YT_INDIA` (the owner's Indian YouTube handles: tagged India, and the only channels the LIVE button shows, with `INDIAN_VOICES` and `YT_LIVE_HANDLES`) + `INDIAN_VOICES` + `YT_WORLD` / `YT_WORLD_MORE` (big crypto, gold and markets channels
  worldwide; a handle with no channel is skipped) + `YT_LIVE_HANDLES`, big channels one every 20 s, smaller ones one every 2 min, and one YouTube search every 3 h
  (`SEARCHES`, 100 units, newest 48 h by views, every third an Indian one). Checked like the live button's videos: public, embeddable, not made for kids, no `badWords`,
  no giveaway / "double your coins" scams (`SCAM_VID`); a search's find needs a market title (`isMarket`) and 1,000+ views, a followed channel's upload may say it in
  its description only when the channel is a markets channel by its name or its title speaks of trading / the share market (`onTopic`, also applied when
  serving: a coding channel's "AI roadmap" isn't shown); rejected ids aren't asked again for 48 h (`skip`); views re-read every 30 min (a video made private or no longer embeddable is dropped). Kept:
  id, title, 200 characters of description (for Buy buttons only), channel name and picture, thumbnail, time, length, views, likes, comments, live, India (`in`:
  an Indian voice or topic `i`), topics. `/api/yt-live?videos=1` (`sums.live` = streams on now; the page's red LIVE button leads the top row and filters to them, a second tap clears it; the Community tab shows YouTube's own red play button on a white tile, tone `bare`) (`sort` hot/new/top/talk, `cat` india/live/shorts/long/t:<letter>, `q`, `from`, `n`; hot = views
  per hour with India x1.5 and live x2, a channel at most twice in ten). Videos play in our own sandboxed youtube-nocookie player on the card, never a link out;
  coins and futures markets a video names get Buy / Long / Short (`MentionStrip`). Budget 9,000 units a day (YouTube's free day: 10,000). `YOUTUBE_API_BASE`
  points the robot at a stand-in server for tests. Nothing shows until the owner sets `YOUTUBE_API_KEY` in Hostinger.
- More Indian X posts: X has no free way to follow accounts; the Indian news sites tried (CoinGape, Coinpedia, Dec 2026) quote no X posts
  in their feeds, so Indian X posts still come from Mudrex / Bitcoin World quotes, `INDIAN_VOICES` tagging and visitors' adds.
- Every Community page shows only the last 48 hours: X (`isFresh`), Instagram (`freshI`: the post's own time from its address, `postTime`; older posts
  stay for coin pages), Bluesky, News and callouts. Instagram's fresh crypto posts come from `api/igDiscovery.js` (Meta's Business Discovery:
  the newest 25 posts of ~30 crypto news, exchange and project accounts (`ACCOUNTS`), plus recent posts under 5 hashtags (`TAGS`); one call every
  22 s (Meta allows 200 per user an hour), each account and hashtag every ~12-20 min; the address and time kept, `p.ig`/`p.cr`, and `p.mw` = only the coins and
  markets its caption names (`mentionWords`: cashtags, capital tickers, coin and market names; never the caption), so Instagram cards get Buy / Futures
  through `MentionStrip` like X and Bluesky; `WIDE` = general business news accounts, kept only when the caption names crypto, a commodity or futures),
  on only when Hostinger has `IG_ACCESS_TOKEN` (the owner's long-lived user key with instagram_basic, instagram_manage_insights, pages_read_engagement,
  pages_show_list, business_management; Meta's "data access" lapses after ~3 months: Generate + Extend again) and `IG_USER_ID` (17841478012690811);
  a new key clears the skip list; status in `/api/social?status=1` → `instagram.fromCryptoAccounts`. Bluesky cards also read the quoted post and the shared
  article's title for coins named.
- X and Instagram pages open at once, are never blank, never lead out of the site and never show accounts (the owner's rules): the data comes from `social/store.js` (memory 30 min, `loadBoot()`,
  asked for by `earlyScript.js`), and `CommunityPage.js` keeps both pages ready behind the open one (`.soc-behind`, `PaneOn` = false: nothing plays; not on phones, slow devices or saved data) and
  preconnects to their hosts. No external links, no "copy link", no "N new" badges, no "View on X / Instagram" wording (the "Watch on X" pill on videos is inside X's frame).
  - `social/frames.js` + `social/embeds.js`: both services' own frames are placed directly (no `widgets.js`, no `embed.js`) and locked with `sandbox`: never add allow-popups or allow-top-navigation.
    Instagram: first `/p|reel/<code>/embed/` with an EMPTY sandbox (no scripts: writer and picture in ~0.5-1.5 s, a third of the requests), 10 at a time, 1,100 px ahead; a reel at least half on screen for
    0.35 s then gets the same page with scripts laid over it (2 at a time), so one tap plays it here; it is taken down when it leaves the screen. `.ig-corner` + `InstaMark` cover "View profile", `TAIL`
    (154 px, "View more on Instagram") is cut off, the writer's name stays (Instagram's attribution). A picture opens in `SwipeView.js`. On slow devices and with data saving the tap itself loads the playing frame. Phones and touch screens (`phone` in `InstaEmbed`) never get the script-less frame: it can't tell whether Instagram put the post in it, and busy shared mobile addresses (Jio, Airtel) get an empty page or the login wall from Instagram, which showed as a white box with links. There a card keeps `Poster` until the full frame reports its height (`MEASURE`), keeps it while near the screen (`held`), and says "Tap to try again" when Instagram sends nothing in 25 s.
    X: a text post is our own card; one with a picture, video or link is `platform.twitter.com/embed/Tweet.html`, its height from X's `twttr.private.resize` messages minus `X_TAIL`.
  - `api/instaShapes.json`: Instagram posts opened and looked at by hand: `plays` / `pictures` (picture height ÷ width, so a card has its final height at once), `crypto` (about crypto: shown first,
    filter "About crypto"), `leave` (never shown: "Watch on Instagram" only, politics, violence, children). Listed posts show even without a passing coin. A post not in it gets its shape from the first
    visitor's frame (`noteShape`, looks only). 3 refusals and no success, or `embed.js` refused = `useInstaShut`: our own pictures (`Poster.js`) and a line with "Try again".
  - Thousands of crypto reels would need Meta's Business Discovery API (the owner's own professional account and token); web pages and coin profiles hold very few.
  - `SwipeView.js` = one at a time over the whole screen (a portal on `body`). `CoinPosts.js` = the post behind a coin on its page. `InstaMark.js` = Instagram's current app icon.
  - Callouts is laid out like pump.fun's: one feed box (tabs Callouts / 500%+ club / Most called / Who calls best / Signals / Following / My calls
    with an underline, always ordered by the biggest real gain since the call (no sort pills, no filter button, no Signals tab: the owner removed them), a one-line "Paste a coin address to call it" composer (the note box opens on focus), then posts: icon with a thread line,
    name, chain badge, time, text, a coin card (logo, name, ticker, the real line, then `CallGain` in `callLive.js`: the real gain since the call
    in % (big, green/red, flashing on each move) with the price then → now under it (a robot's callout has no buyer, so no money amount; the owner
    asked for no market cap comparison), a dead coin = "Gone"; `useLiveCallPrices` prices the callouts on screen every second (Solana through `useEverySecondPrices`, exchange coins `/api/cex-live`
    every 3 s) and the "now" figure flashes on each move; people's calls show the caller's holding "Bought → Position now" (`CallMove`) when their
    balance was read (coins on-chain × the real price then and now), else the gain since the call. No example stake), then Buy (big: 17 px, like every
    Buy / Futures / Long / Short button in Community) / Chart / High / also called, liquidity + share. Side column (`CalloutSide.js`, pinned while the feed scrolls, own scroll): Callouts today (numbers +
    radar), What's happening (Coins = biggest real 24h gainers among listed coins; Perps = Lighter markets with $1M+ volume, read once a minute
    with `ltMarkets` only while that tab is open; 500%+), Who calls best, then `WorldSide`. 500%+ club and Signals use the full width.
  - The page wrapper in `page.js` is `overflow-x-clip` (hidden only where clip isn't supported): `overflow-x-hidden` made it a scroll box,
    so nothing inside stayed pinned (the menu, Callouts' side, Pro Hub's rail, Chart Lab's chart, Tools' side). The ticker and Navbar are
    direct children so the menu (69 px) stays on top while scrolling.
  - All five Community pages bring in new items every 10 s while open: callouts and people's calls poll every 10 s, X / Instagram / Bluesky / News
    (`usePosts` in `SocialPage.js`) add new posts on top near the top of the page (further down they wait, no badge, and come in on scrolling
    back up; `.post-in` fades them in) and a card keeps its column (`columns(…, place)`), so nothing jumps; the robots rebuild their lists every
    10 s (Bluesky reads two feeds a turn, each about every 50 s; Hacker News every 30 s).
  - Every X, Bluesky and News card ends with "Mentioned" + Buy for each coin its words name (`social/mentions.js`: cashtags of any listed coin, big coins by
    capital ticker or full name; only the site's own scam-checked rows, never a dollar coin; a shared cashtag goes to the exchange coin, else the most
    liquid; at most 3, coins already shown on the card left out); a coin Lighter lists (`FUT_COINS`) also gets "Futures", and futures markets named in
    words (gold, silver, oil, gas, copper, S&P 500, Nasdaq, Nvidia, Tesla, SpaceX…: `FUT` in mentions.js; no forex or pre-IPO) get Long / Short
    (`openFutures(sym, side)` → `__prOpenTrade` `{market, side}`). Instagram keeps no captions (its terms), so its cards offer only the coins tied to them. Callout boards (feed, people's calls, 500%+ club, Most called, Best calls, Signals) each
    have a Buy button too.
- Callouts (`CommunityPage.js`, section "community", top menu "Community", phone bar "Social"; `?community=1`, old `?hub=callouts` links and
  `?call=<mint>` land there, `?ctab=` picks a tab, saved as `pr_comm_tab_v1`). A call is the caller's own transaction, a Memo
  `createcrypto-call:v1:<mint>|<note>` plus a 0-lamport self-transfer carrying the read-only key `CALLS_REF` (no payment). `/api/calls` + `api/callsStore.js`
  read them from that key's on-chain history, count one call per wallet per 2 h, record the price at call (Jupiter live price, else the GeckoTerminal 1-minute
  candle close) and return the latest 300 calls (each with the caller's 30-day rank/win rate, market cap then and now), leaderboards for 24 h / 7 d / 30 d
  (`leadersBy`, judged after 15 min, median move), `hot` (coins called by the most wallets in 24 h) and `stats`. People's own calls
  (`CallFeed.js`: Following, My calls) show the caller's real Position (balance read on-chain × price, `/api/calls?pos=wallet:mint,…`, `positionsOf`, cached 60 s)
  and Profit since the call (`balAt`, the balance read when the server saw the call within 15 min, × the price move; else the % move).
  Only callouts of the last 48 hours are shown (feed, records, best calls; `SHOWN` in `worldCalls.js`; people's calls in `callsStore.js` too, their leaderboards keep 24 h / 7 d / 30 d).
  Tabs: World feed, 500%+ club (coins up 500%+ since launch or in 24 h, biggest first, `CLUB_X`), Most called, Who calls best (each source's record, then the people's podium + table), (Signals tab removed by the owner; `HubCallouts.js` kept unused) Signals (`HubCallouts.js`:
  automatic callouts; `CATS` gives each category its own score from the live figures (Momentum, Buyers, New <24h, Volume surge, Big buyers = volume/trades,
  Bounces = up after an 8-60% drop (never a rug or dust), Steady uptrend, Deep liquidity), each tab ranked by its own score, "All" = the top of every category
  in turn, one coin per ticker, up to 1,000, grows as the visitor scrolls. Browsers report the coins being called to `/api/signal-log` (`api/signalLog.js`): the
  server records each coin's first call time and prices it itself from Jupiter (re-callable after 24 h, kept 48 h, temp file) and GET returns the 24 h track record
  (judged after 15 min: share up, median, best, per category)), Following, My calls; a caller's record opens in a sheet. Follows live in `pr_follow_v1`; alerts are
  browser notifications while the site is open (followed callers, a coin up 1,000%+, a coin called by 3+ sources). Opening a person's call runs `offerRef(caller)`
  (referral.js: sets the referrer only when none is stored).
- World callout robot (`api/worldCalls.js`, started in `instrumentation.js`, every 10 s; state `globalThis.__prWorld`, file `createcrypto-world-calls-v1.json`; 7 days,
  20,000 calls): hears coins called anywhere (`worldInbox.js` `heard(src, chain, addr, facts, tier)`), checks and follows them. Sources (`worldSources.js`: names and
  `why()`, one plain sentence from the source's own facts): `run` (+100% to +999,900% since launch or in 24 h, from checked references only; a higher step calls again; written as %),
  `surge`, `list` (a pair an exchange never showed before: `hearNewPairs` in `cexCoins.js`, only after 12 h of following that exchange, never when 12+ appear at once),
  `ex`, `ath`, `cg` (CoinGecko searches), `gt`, `cto` and `boost` (from the all-chains robot; boosts are labelled paid), `jup`, `live` (pump.fun streams with 5+
  watching), `sig`, `wallet`, and posts the site already reads: `x` (X posts), `bsky` (Bluesky), `news` (news sites, Hacker News, Lemmy) that write a coin's contract address or the cashtag of a listed coin (the ticker's owner: an exchange coin, else the most liquid with $10K+; dollar coins and $20B+ giants left out; posts under 2 h old, `mentions()` every minute; shown as "<writer>: “quote”"), `rug` (RugCheck's most checked coins, `api.rugcheck.xyz/v1/stats/recent`, top 20 every 5 min) and `tg` (public Telegram call channels the owner lists in `TG_CALL_CHANNELS`, comma-separated; one channel a minute from Telegram's public web preview `t.me/s/<channel>`, posts under 2 h, same address/cashtag rule; default `trending,OnchainLens` (`TG_DEFAULT`: the active ones of ~40 checked in Dec 2026; @trending's places are paid for by coin teams, so its callouts say so, `TG_PAID`); addresses also read from the post's links (Solscan, pump.fun, GMGN, Birdeye, Etherscan token pages)). A coin becomes a callout only when it passed the scam check, is genuine, holds $1,000+ and can be priced right then; one call per source and
  coin a day. A call's highest price counts only when two readings in a row reached it. A coin that lost its market or later failed the scam check leaves the feed but counts as a
  total loss in its source's record (judged after 1 h). `/api/world-calls` (gzip): the feed (`src`, `chain`, `min`, `sort`, `from`, `n`), `?sums=1` (counts, records, club,
  most called, last hour, DexScreener's themes), `?status=1`. The Callouts feed shows only callouts made by people (`PEOPLE` in worldSources.js: X / Bluesky / Telegram / news writers, a coin's creator
  streaming on pump.fun (`f.u`, named by `walletNames`), wallets' calls; `?people=1`), each under the person's name (`caller`, `said`, `PersonMark`); the robots'
  own finds (big winners, trending lists, boosts…) feed the boards, records and coin pages only. Page: `WorldFeed.js` (posts; the small line is the coin's real 24 h with the call marked on it) and
  `WorldBoards.js` (radar, club, most called, source records, ticker, side column).
- `FirstBuyersKit.js` ("Get your first 10 buyers", creator's coin page before graduation): buyer count = top holders from `/api/analyzer` that are
  on-curve wallets other than the creator; steps saved in `pr_first10_v1:<mint>`.
- Add money with UPI: `onmeta.js` + `BuyWithUpi.js` (one window, mounted in `WalletContextProvider.js`; `openUpi({ amountInr })` opens it). Onmeta's v1
  widget (`platform.onmeta.in/onmeta-sdk.js`, `new onMetaWidget({...}).init()`, `.on("ORDER_COMPLETED_EVENTS")`) with the connected wallet's address,
  `fiatType: "inr"`, Solana `chainId` "101" ("102" staging), `tokenSymbol: "SOL"`, `paymentMethod: "INR_UPI"`. Off until `NEXT_PUBLIC_ONMETA_API_KEY`
  (optional `NEXT_PUBLIC_ONMETA_ENV=staging`); SOL must be enabled in Onmeta's dashboard. Buttons: wallet menu, My wallet, trade box (not enough SOL),
  launch form (not enough SOL). The wallet picker no longer recommends paying with UPI inside wallets (Indian banks often block it).
- Profit cards (`flexCard.js` `drawFlexCard` + `ShareFlex.js`, mounted by `page.js` on a `pr:flex` event / `openFlex(d)`): a dark picture of a real win in
  three sizes (X / Telegram 1200x675, Instagram Story 1080x1920, square 1080x1080): the coin's logo (`/api/logo-proxy`), the real % and profit in the
  visitor's currency, "Bought at → Sold at" (or "Called at → Now"), a QR code (`qrcode`) to the coin on CreateCrypto with the sharer's `?ref=` (`flexLink`), the
  date and "real figures · not advice". Share = the phone's share sheet with the picture (Web Share), else a download; X / Telegram / WhatsApp open a post
  and download the picture first (their links can't carry one). Offered only on real gains: a market sale above the average buy price (`saleResult` in
  `pnlLedger.js`, shown on `TradeSuccess`), a holding at an open profit (My portfolio, the trade box), a callout up 5%+ since the call ("Flex" in `WorldFeed.js`
  and `CallFeed.js`). `pnlLedger.js` (`ledger`) is the one average-cost ledger (My portfolio uses it too).
- Lock in profits (`ProfitLock.js`, in `TradePanel` when the wallet holds the coin): take-profit presets "Sell 50% at 2x" (money back), "25% at 3x", "25% at 5x"
  from the visitor's own average buy price (else from the price now, and it says so); one tap fills a Jupiter limit SELL (Trigger API, `applyPreset`) and opens
  the usual review (`autoRev`); a target already passed becomes a market sale of that share; under Jupiter's $5 minimum the preset is off. Trailing stop: a
  price alert with `trail: { pct, high, share }` (`pumproyal_alerts`, kept): `PriceAlerts.js` checks every 6 s while one waits, raises `high` (`onRaise`) and goes
  off `pct`% under it; its card opens the coin with `tradeSide: "sell"`, `sellPct` (CoinAnalyzer → `sideReq.pct` → a market sale of that share), and the wallet
  confirms. Jupiter's limit orders only sell above the price, so a stop can't be left with Jupiter while the site holds no keys: it works only while the site
  is open in that browser, and the box says so.
- `shareCard.js`: a 1200x630 PNG (logo via `/api/logo-proxy`, real market cap and progress) for My Coins' share kit (WhatsApp, Telegram, X).
- Coin links: `refLink(wallet, { coin })` gives `/c/<mint>?ref=` (`src/app/c/[mint]`): server tags (title, real price/market cap/24h, `opengraph-image.js`
  preview card from `c/coinInfo.js`: DexScreener's most-liquid own pool, else the coin's curve on-chain) for WhatsApp/Telegram/X previews; visitors are sent on to `/?coin=`.
- Coin websites have pages (Jan 2027): `/<name>/chart` (real candles, `SiteCandles.js`: 1H/24H/7D/30D/All, from `/api/chart-candles`, else built from the
  coin's real trades when the feed has none (DBC pools); trade tape and buy/sell pressure from `/api/live-trades`), `/supply` (the on-chain split, fees,
  checks, explorer links), `/holders` (top holders, the curve's vault and the creator labelled), `/buy` (three steps, Phantom / Solflare links, copy
  address) and `/video` (promo video and animated logo); `site/[slug]/[page]/page.js` + `SitePages.js`, `afterFiles` rewrite
  `/:name/:page(chart|supply|holders|buy|video)`, tabs under the header.
- Free coin websites (`src/app/site/`): every coin launched on CreateCrypto's own launch settings gets a one-page website at its short address
  `createcrypto.in/<ticker>` (also `/site/<ticker>`; `next.config.mjs` `afterFiles` rewrite: a one-word address that is no page or file goes to
  `/site/<word>`, real pages and files come first). `siteData.js`: ticker in small letters; when two coins share a ticker the first launched keeps it,
  later ones add the start of their address (`dogwif-7xkp`), and so does a ticker in `RESERVED` (the site's own page and folder names plus common
  words: a new top-level page needs its name there); `/site/<address>` always works and forwards to the short address. `createcrypto.in/example`
  = a real coin's logo, description and live figures (`COIN_SITE_EXAMPLE`, default Peanut the Squirrel) marked "Example website", never as that
  coin's official site, noindex. Made from the coin's launch details (name, ticker, logo, and the description / X / Telegram / website its
  metadata file holds: `metaMore` in `curveData.js`, metadata files read from several IPFS gateways at once) and real figures (server: `coinInfo`;
  browser every 15 s: `/api/quote` (the price robot), else `/api/curve?mint=` for price and progress). Its own look (`site.module.css`; its look is one of 4,576 designs drawn by lucky draw from the coin's address (`site/designs.js` `designFor`: 8 layouts (split, centre stage, mirror, poster, glass card, side panel, magazine, tilted) × 11
  lightings (aurora, spotlight, neon grid, nebula, light beams, halo rings, fireworks, waves, lasers, plasma orb, light rain; a fixed `.fx` layer, transform/opacity only, still on phones) × 13 colour sets (the
  first = the logo's colours) × 4 type styles), the same coin always keeps its design; `/example?design=N` and its "Lucky draw" button show any of them; `setGlow("none")` hides the site's lighting; not Tailwind, so light mode never touches it), Buy opens the coin on CreateCrypto. Interactive parts (`site/SiteExtras.js`): a stage of five live cards
  (logo, price, real line, market cap/progress, Buy) turning on a glossy floor with ‹ pause › and pointer tilt; a glass buy box (amount in the visitor's
  currency, round chips, ≈ coins at the live price, Chart / Share tabs); the coin's real price line from `/api/sparklines` with hover/drag readout and
  1h/6h/24h (holes in the record: the table's rule, ≥45 min and 8× the usual spacing, dotted, no shade); three big tiles; the launch rules as big lines
  revealed on scroll (`useReveal`); a giant outline "Buy $TICKER" that fills on hover. A
  coin the scam check fails shows a red notice and no Buy button, `badWords` descriptions are replaced, any other name shows "No coin website
  here". `CoinVideo.js`: the coin's logo (512 px copy from `/api/logo-proxy?size=512`, `logoCache.js` `BIG`) animated on a canvas, every
  movement a whole number of times per 6 s loop; "Make the video" records one loop (1080x1080) in the browser with MediaRecorder, MP4 where the
  browser can, else WebM, then Download / Share. Shown on the site, on the coin page in My Coins (`CoinSiteCard.js`), and the launch form's
  finished screen links it. The launch form makes the coin's address before uploading its metadata, so a coin with no website of its own gets
  `/site/<address>` as its metadata website (wallets, DexScreener, Jupiter link to it). `/api/coin-site?mint=` = its site name and short path (`?status=1` = how many coins the registry holds); names live in a registry (`globalThis.__prSites`, file `createcrypto-coin-sites-v1.json`): given once, never changed, a coin looked up on its own (its pool on-chain + its name record), never by re-reading every coin; the launch form's call, an opened address or the sweep (pool accounts on the launch settings read 32 bytes each at offset 136, every 10 min, slower past 20,000 coins, 2,000 new per sweep) add coins, so it holds lakhs. The video is made frame by frame with WebCodecs into an MP4 (`makeMp4`, Mediabunny loaded on demand), MediaRecorder only where the browser has no video encoder; `PromoVideo.js` (the site's "Video" section, and "Promo video" on the My Coins card): a 15-second scripted ad in 5 scenes (logo, the coin's own first sentence, live price and market cap only when they exist, how to buy, its short address + "Memecoins are risky"), no promises; interactive player (play/pause, scene chips, seek bar), vertical 1080x1920 or square 1080x1080 (720 px wide if an encoder refuses full HD), MP4 through `makeMp4`, the script copyable as a post; the example's video carries an "Example" mark;
  Content check (`site/siteCheck.js`, words in `site/siteWords.js`): every coin may launch, but one whose name, ticker, description or logo is sexual,
  pornographic, sexualises minors, hateful, violent or about hard drugs gets no website or promo video. A word list (the post filter's `harmful` + English,
  Hindi and Hinglish slang) decides at once, else Gemini's vision model reviews the words AND the logo (12 a minute; Google's own safety refusal = flagged);
  verdicts kept for ever (`createcrypto-site-checks-v1.json`), a coin shows "being prepared" (`SiteHeld.js`, refreshes itself) until it passed, and the words
  alone decide when there is no Gemini key or the AI couldn't answer for 6 h. Nothing of a flagged coin is shown at its address. The launch form warns the
  creator before launch (`wordsFlag`), its finished screen and My Coins say "No free website"; `/api/launchpad` gives such a coin no `website`.
  `/api/coin-site?mint=` adds `check` (ok / no / wait, starting the check for a new coin); `?test=<any coin>` = a dry run, 2 a minute; owner overrides
  `COIN_SITE_ALLOW` / `COIN_SITE_BLOCK` (addresses).
  `/api/launchpad` lists each coin's `website`. No subdomains: Hostinger's Web App can't serve wildcard subdomains or a wildcard certificate
  (Hostinger support, Dec 2026), and the owner keeps DNS on Hostinger. Local tests only: `COIN_SITE_ANY=1` lets any Solana coin show a site.
- Getting listed elsewhere: the fee robot registers CreateCrypto once as a Meteora partner (`createPartnerMetadata`: name, website, `/logo.png`, tied to the
  fee claimer) so trading apps can label the coins; coin metadata JSON carries `website`, `createdOn`, socials and `showName`; `/launchpad` (page) and
  `/api/launchpad` (CORS-open JSON: program, config(s), fee claimer, every coin with pools and links) are for integrators (Axiom, GMGN, Photon, Jupiter, DexScreener).
- Telegram launch alerts (`api/launchAlerts.js`, started by `instrumentation.js`): every minute, new coins and graduations on the site's config
  are posted to `TELEGRAM_CHANNEL` by `TELEGRAM_BOT_TOKEN` (first run only remembers existing coins; seen list in a temp file). Status
  `/api/launch-alerts`, shown on `/admin`. Optional `SITE_URL` for links. `api/curveData.js` holds the config/coin readers shared with `/api/curve`.

## Tools tab (paid)

- 123 tools. `tools/catalog.js` is the list (number, group file, category, icon, title, one line, search words, what it needs `use`, related): the page, the robot and the
  Copilot all read it; `tools/toolCount.js` counts it, `tools/icons.js` holds the icons (add a new one there). Each group file (`tools/*Tools.js`) draws `ToolCard`s; the page
  opens ONE tool at a time (`ToolFilter.only`), with its own link `/?tool=<number>` (old `?tool=sims` links open the "Launch simulators" category). The data work is in the engines (`tools/*Engine.js`,
  `solanaTools.js`: no React, no `window`, so the server can run the same code; `siteJson.js` asks this site's own routes from both sides), sums in `tools/calc.js` with a known
  example each (`CALC_CHECKS`). `solanaTools.js` test-runs every transaction before the wallet signs. The list page (`ToolsTab.js`) opens with
  "What do you want to do?" (`GOALS`: eight plain questions, each opening its tool), and a "Working on" bar (`WorkingOn`) whenever a coin or wallet is set (by a paste,
  a tool's field or `?for=`): name, logo and market cap with chips of the tools for it (`COIN_TOOLS`, `WALLET_TOOLS`); every tool opens with it filled in, for the visit only
  (memory, no storage). Opening a tool from a pasted address clears the search. Category chips show their counts; during the robot's first round after a restart its line reads
  "Robot check: N of 123 tools tried". The five launch simulators are tools 119-123 (category `sims`, group file `CalculatorsTab.js`, one
  simulator per `ToolCard`; the robot rebuilds the curve with `makeCurve` and checks its start and graduation market caps). New tools 102-118: `nextEngine.js` + `NextTools.js`; data that needs the server:
  `api/toolData.js` (`/api/tool-data`). Charts on tools: `vizKit.js` (`LineChart`, `BarList`, `HeatGrid`: one axis, crosshair, keyboard, numbers table, colours checked for
  colour-blind readers in both modes; use it for new charts). Errors reach visitors through `plainError` (ui.js), never as a server's raw text.
- Tools robot (`api/toolsBot.js`, started in `instrumentation.js`): tries every tool all day with real examples it finds itself (a big coin, a young one, one on its curve, a pool, a
  trader's wallet, a transaction), checks the answer and keeps a one-line proof. Transactions go up to the wallet's signature with a stand-in wallet that has no key: only Solana's
  test run happens, nothing is signed or sent. Two misses in a row = "being repaired" on the page, `/admin` and the site doctor. A new tool needs a line in `TRY` (else it counts as
  "local"). GET `/api/tools-bot` = results, examples for "Try it with", most used tools; POST `{n}` counts an opening (no visitor data). Wallet addresses never appear in a proof.
- Shared readers in `solanaTools.js`: `readCoinMetadata` = a coin's name and logo from its Metaplex record or, for Token-2022 coins (PUMP, newer
  pump.fun coins), from the token's own metadata extension (`token2022Metadata`; `token2022Note` says who can still change or lock it, tools 3 and 28
  explain it instead of "no metadata"). `marketInfo` and Liquidity Health (71) give liquidity over all the coin's pools (Jupiter's figure, else
  `poolTotals`: DexScreener's pools against SOL or a dollar coin; PUMP's busiest pool held $36K of its $34M), the price stays the busiest pool's.
  `closableBy`: Rent Reclaimer and Dust Sweeper leave alone accounts another key can close or that hold withheld fees (Solana refused the whole
  transaction). Creator Wallet Finder (34) reads a coin with a long history from its pump.fun curve (bytes 49-80), else Jupiter's `dev`. An empty
  holder list counts as a failed read (some servers answer one), a server that ignores the account slice sends whole accounts (read too:
  owner at byte 32, the slice put every holder at the coin's own address), and the robot's note names what each server answered (`holderRead`). The robot's young example coin is over $6K market cap:
  spam batches nobody bought sit at the launch price with only the curve holding them ("Baby": the holder tools looked broken).
  The holder tools test the smallest such coin (`ex.holders`), the history tools a young coin with 30-1,000 transactions, and an
  example that no longer qualifies is dropped instead of kept.
- `ToolsGate.js` (`usePass`, `PassCard`): without a pass every tool shows what it does and the robot's last real result, but isn't mounted. Nothing is free: the launch simulators need the pass too.
- Solana cut its account deposit in 2026 (2,575 lamports a byte instead of 6,960): a new coin account locks 0.00075 SOL, not 0.002. Read it (`accountRent`), don't write it down.
- The pass is verified on-chain by `/api/tools-pass`: a payment of exactly 0.015 SOL
  (6 months) or 0.02 SOL (1 year) to `NEXT_PUBLIC_TREASURY_WALLET`. Phantom's Lighthouse,
  Memo and ComputeBudget instructions are ignored. Skip publicnode there (it returns empty
  signature history).

## Buy / sell (Jupiter)

- `TradePanel.js` (Coin Analyzer, Solana coins only) trades through Jupiter from the visitor's own wallet; the site never holds
  funds. `jupiterSwap.js`: Jupiter's Swap API (`/swap/v1/quote` + `/swap/v1/swap-instructions`, routes pump.fun curve coins too)
  builds the trade. **Spot is free: `SITE_FEE_BPS` = 0** (0% brokerage, the owner's choice; `REF_SHARE_BPS` = 0 too, so referral rewards
  are paused and the "Refer & earn" boxes read "Invite friends"). The fee code is kept: a non-zero `SITE_FEE_BPS` adds a plain SOL
  transfer to the treasury in the same transaction (buys: share of the SOL paid, taken before the swap; sells: share of the minimum SOL out). Jupiter's own
  fee option can't be used: it takes fees in the bought coin (an account per coin), and Ultra/Swap V2 referral fees start at 0.5%.
  Only when the Swap API has no route does Ultra (`/ultra/v1/order` + `/execute`) trade, with no site fee. Every transaction is
  simulated before the wallet signs; a failed simulation blocks it. Decimals come from the RPC, else Jupiter's `tokens/v2/search`.
  Trades are saved per wallet (`pr_trades_v1:<wallet>`). Keep the Copilot facts in step with the fee.
- The panel is laid out like an exchange order box (Buy/Sell, Market/Limit, price, amount, % slider, total, open orders).
  Protection layers: a review screen with the exact price per coin (fees included) vs the page price, risky orders need a
  tick; a market trade is re-priced for the wallet right before signing and stops for a new review if it got >1.5% worse;
  every transaction is simulated; the wallet shows its own preview.
- **Trade robot** (`api/tradeBot.js`, started in `instrumentation.js`, every 5 s; state `globalThis.__prTrade`, file `createcrypto-trade-bot-v1.json`; route `/api/trade-bot`:
  GET = status, `?mint=` = what a review needs now (price, sources, SOL/USD, scam check, trouble), `?sig=` / POST `{sig}` = what became of a trade). It never holds money and can't
  trade: only the visitor's wallet signs. (1) All day it tries the way: buy and sell-back quotes of coins on people's screens against the shown price, a whole buy, sell, limit order and
  LI.FI trade built for a stand-in wallet without a key (the tools robot's `ex.trader`) and test-run on Solana, Solana's servers; two misses in a row = trouble in the trade box and the
  site doctor. (2) It stands beside every review (`TradeDesk.js`: `LivePrice`, `RobotChecks`, `useDesk`), see below. (3) It follows every sent trade on the chain until landed / failed /
  never (150 s without a trace on any server) and reads back what really moved (`readReceipt`). Signatures only, held an hour in memory; counts and prices are kept, never wallets.
  - `tradeGuard.js` (pure, browser and server): `testRun` = Solana's simulation with the wallet's SOL, wrapped SOL and coin accounts read before and after, `judge` = more out or less in
    than the review showed (0.012 SOL room for fees and a new account) stops the trade before the wallet is asked; `readReceipt` takes raw `getTransaction` JSON asked with
    `maxSupportedTransactionVersion: 1` (Solana now has version-1 transactions web3.js can't read). `siteFees.js` holds the fee figures so `jupiterSwap.js` runs on the server too (no "use client").
  - The review is live up to the last tap: Jupiter is asked for exactly this trade every 2.5 s (LI.FI every 12 s) and the figures and the button's price move with it; a price over 8 s old
    can't be confirmed; the live price is the middle between Jupiter's buying and selling price (`liveQ.mid`, the way back asked every 10 s), since DexScreener's copy trails 1-3% on fast
    coins. On the tap: priced again (asked twice before stopping for >1.5% worse), test run, wallet; after signing one last look: a price past the least shown, or a signature after 80 s, isn't
    sent. ~40 Jupiter calls a minute while a review is open (the free limit is ~60 per visitor).
  - `tradeWatch.js` + `TradeCards.js` (a `lazyPart`, only while something is open: `pr_trade_open_v1`, `pr_limit_open_v1`): a trade whose box is gone or timed out, and limit orders that
    filled or expired (Jupiter's order history, every 30 s), show a card; the exact amounts replace the estimates in `pr_trades_v1` (`exact`, `filled`), so P&L counts filled limit orders.
  - Coin pages take the price of the newest real trades from the price robot (`q.src === "trades"`, under 20 s old, same pool) before DexScreener's tick (`tradeAt` in `useLiveCandleStream.js`):
    typically 0.3% off the real trade price instead of 1.2%.
- Deposits come back in the same trade (`depositCloses` in `jupiterSwap.js`): a multi-step route (SOL > USDC > coin) opens an
  account in the wallet for each in-between coin and leaves it empty (~0.00075 SOL locked each); those that didn't exist before
  the trade are closed at its end, and selling the whole balance (`sellAll` from `TradePanel`, 100% of the coin) closes the coin's
  own account too. If Solana's test run refuses a trade with the closes, it is built again without them. The priority ("go faster")
  fee is Jupiter's "high" estimate capped at 0.2% of the trade (`rushCap`: 0.00015 to 0.001 SOL), so a small order never pays a big
  one's rush fee. Measured on a ₹1,000 buy: Chrome Dino and wrapped BTC each keep ~₹4.3 more in the wallet; a full sell gets ~₹4.3 back.
- Before any buy (market or limit) `sellRoute()` in `jupiterSwap.js` checks Jupiter can sell the coins back (Swap API, then
  Ultra; cached 60 s). When Jupiter says there's no route, buying is blocked (`NO_SELL_MSG`): pump.fun "Mayhem mode" curves
  can hold ~0 real SOL, so they can be bought but not sold anywhere. The safety check now hides such coins (`curveUnsellable`); opened by link, `TradePanel` shows no trade box
  (a notice instead; `canTrade`: 0.01 SOL buy quote, then `sellRoute`). A busy API counts as "unknown" and doesn't block.
- Exchange coins (CoinGecko ids, Big Market Cap) trade their official Solana token when CoinGecko lists one:
  `/api/solana-mint?id=` (CoinGecko `coins/list?include_platform=true`, cached 12 h in memory and a temp file); the panel says
  it trades the Solana version. Coins with no Solana version (BTC, ETH, XRP…) have no trade box.
- Exchange coins with no official Solana token trade their wrapped Solana version (`/api/solana-mint?id=&sym=&price=`:
  Jupiter-verified, same ticker or wTICKER/cbTICKER…, price within 3%, $100K+ liquidity; e.g. BTC→WBTC Portal, ETH→ETH Portal,
  XRP→wXRP; the rule is `pickWrapped` in `wrappedPick.js`). A Jupiter look-up that was refused or got no answer is never kept
  (Hostinger's address is often refused for a moment; keeping it as "none" hid XRP's and ETH's trade box for an hour): the answer
  says `pending`, and after two tries the coin page asks Jupiter itself with the same rule. Jupiter's list is kept per ticker (10 min, read again when it gives no match and is over a minute old) and each request
  checks it against its own price: keeping the pick per coin let one request's wrong price hide XRP's box from everyone for 10 min.
  The route also returns `platforms` (EVM addresses) and `native` (bitcoin/ethereum/bsc…).
- Cross-chain box (`CrossChainPanel.js`, `lifi.js`, LI.FI `li.quest/v1` advanced/routes + stepTransaction, single-step routes only):
  other-chain DEX coins and the real BTC/ETH/BNB. Pay SOL (Solana wallet) or the chain's coin (EVM wallet via EIP-6963); sell
  EVM coins to the chain's coin or SOL. Review, re-price (1.5%), Solana simulation / `eth_estimateGas` before the wallet, exact
  ERC-20 approvals; at the tap only a route delivering what was reviewed (within 1.5%) is built (`lifiStepTx(routes, { least })`:
  when the best route can't be built right now, some others deliver 30% less after their relay fees, so the trade stops instead)
  (an approval left open by a trade that didn't go through is remembered in `pr_xapprovals_v1`, re-checked on-chain
  on load and offered for cancelling: approve 0), delivery tracked by `/v1/status` (`pr_xtrades_v1`). LI.FI takes 0.25%. **The site's cross-chain fee is off (0%, the owner's choice)**:
  `CROSS_FEE_ON` = false in `siteFees.js`, so `NEXT_PUBLIC_LIFI_INTEGRATOR` + `NEXT_PUBLIC_LIFI_FEE` (integrator registered on portal.li.fi with a fee
  wallet) are ignored even while set on Hostinger; `CROSS_FEE_ON` true uses them again. Keep the Copilot facts in step.
- My portfolio opens at once: the last portfolio of each wallet is kept in the browser (`pr_port_v1:<wallet>`, a data cache, 7 days) and
  shown while the fresh one is read; balances come from Jupiter's holdings list (`jupHoldings`: `lite-api.jup.ag/ultra/v1/holdings/<wallet>`,
  ~0.3 s, browser-readable), else `/api/wallet-tokens`, else the browser's connection. Invested / returns / realised P&L come from the wallet's
  own trades on Solana (`walletHistory.js`: `readHistory` in the visitor's browser, api.mainnet-beta first (it keeps the whole history and
  counts each visitor's own address; publicnode keeps only recent transactions), the site's RPC only when it refuses; 3 at a time, newest
  first, up to 1,500 transactions; `parseTx`: the wallet's coin change vs its SOL change (fee in, token-account deposits out, wrapped SOL
  as SOL) or USDC/USDT; a launch (the coin's mint made in the same transaction) costs only the SOL its first buy put into the curve;
  `eventsOf`: b buy, l launch, s sale, i received, o sent; SOL priced at Binance's 1-minute close of that minute; `historyLedger`: average
  cost, a sale takes known and received coins in proportion), kept per wallet in `pr_whist_v1:<wallet>` (only new transactions read again,
  every 2 min while open); the site's own saved trades (`ledger`) only for coins the history found no buy of. Filters All / In profit /
  In loss / My launches, sorts by value, returns %, 24h % and name (a coin without the figure goes last); History lists the wallet's
  trades from the chain too (Solscan link), the site's own trades once.
- Inside a wallet app's own browser (`walletApp.js`: the app's user agent and its wallet object, or any injected wallet on a phone, where
  there are no extensions) the wallet library loads at once and `PickWalletApp` (WalletBridge.js) selects that wallet, so autoConnect
  connects it with no tap (the wallet's own approval the first time); once per page load, so a visitor who disconnects stays disconnected.
- My Coins starts with My portfolio (`WalletHoldings.js`, CoinDCX-style: total value in ₹/$ (spot + Futures + Options) with today's change, three account cards
  Spot / Futures / Options (tap = that tab), Invested / Unrealised P&L / Realised P&L / Futures + options P&L, an allocation bar, tabs Holdings (search, sort by
  value/P&L/24h/name; CoinDCX-style: a CURRENT / INVESTED / TOTAL RETURNS / TOTAL RETURNS % card for the coins bought here, then one card per coin on every screen size: name, amount, RETURNS (money and `fmtPct` since buying, never 24h; "Bought elsewhere" without a cost), CURRENT, INVESTED, Buy/Sell; a coin the wallet launched here (`/api/curve?creator=`) carries "Your coin" and TRADING FEES FOR YOU (curve + pool fees read on-chain with `readCreatorEarnings`, every 60 s while visible) with a Claim button: the same test-run, one-approval claims as "Claim everything" (`buildCreatorClaims`)), Futures (the Lighter account
  of the EVM wallet this browser used on Trade → Futures: `pr_lt_addr_v1`, read-only public data; table on md+ with size, entry, mark, value, margin, liq. price,
  P&L and ROE as the Futures screen counts margin), Options (the Derive account of the wallet used on Trade → Options: `pr_dv_addr_v1` + `pr_dv_key_v1:*`; that it
  exists is public, its positions are read with this browser's options key (`portfolios`, can't withdraw, never a new signature): account value, USDC cash,
  P&L, each option in words with avg price, mark, value, P&L against its cost and days to expiry) and History; it shows without a Solana wallet when a Futures or
  Options account is known; eye button hides amounts (`pr_hide_bal_v1`); P&L = average-cost `ledger` of the visitor's own
  market trades that saved `solUsd` (sells book realised P&L; `saveTrade` keeps 300): every token the connected Solana wallet holds (`/api/wallet-tokens?owner=`, read
  through `withRpc`, both token programs, cached 10 s; the browser's connection is the backup), priced by Jupiter `tokens/v2/search`
  (max 400 coins; coins Jupiter can't price yet: a coin launched here from `/api/curve` × SOL/USD, else DexScreener's most-liquid pool), plus the trades made on this site (`pr_trades_v1:<wallet>`, `pr_xtrades_v1`). Coins sold to zero aren't listed.
  Shown like an exchange portfolio: total in ₹ (live USD/INR from open.er-api.com; no rate → $ only) and $, 24h change (Jupiter `stats24h.priceChange` / DexScreener h24), per-coin value and %, and P&L on coins bought here
  (average cost from market buys that saved `solUsd`; older trades without it are skipped).
- Big coins on their own networks (`PASTE_NET` / `NATIVE_TOKEN` in `lifi.js`, `NATIVE` in `/api/solana-mint`): Bitcoin, TRON and Sui have no wallet
  here, so their box buys only (pay SOL or ETH) and sends the coin to an address the visitor pastes (checked by format; LI.FI routes: 0.5 SOL -> TRX via
  NEAR ~75 s, -> SUI via Mayan ~35 s, Dec 2026); SOL itself is bought with ETH (Base / Ethereum) or BNB into the Solana wallet and sold the same way
  ("Buy or sell SOL with ETH or BNB"). The coin page's Sell button shows only where the page can sell (`canSellHere`: a Solana / wrapped coin, an EVM
  coin, SOL); an exchange coin no partner can route (Cardano…) says so in the trade column instead of an empty space. Spot's Solana row offers Sell
  when the wallet holds SOL. The Markets table's Big Market Cap tab has a Buy button beside copy and chart (`buy` prop on CoinTable, column
  `buybtn`), opening the coin page on its Buy side.
- BTC, ETH, BNB… (exchange coins whose Solana token is wrapped): the real-coin cross-chain box comes first; the wrapped Solana
  version opens from a button under it, so nobody buys the wrapped one thinking it's the real coin.
- After a trade, `TradeSuccess.js` shows a success screen (real figures from the trade; "My wallet" fires `pr:goto` → My Coins).
  The launch form's finished screen uses the same tick animation (`.trade-success-*` in `globals.css`).
- A site fee (now 0%) would ride the Swap API route only. `getQuote` retries a busy Swap API (3 tries) and moves to Ultra (no site fee)
  only on a real no-route answer (`errorCode` / 400 / 404); a trade being signed is never moved to Ultra because Jupiter was busy.
- Limit orders: Jupiter's Trigger API (`lite-api.jup.ag/trigger/v1`: `createOrder`, `execute`, `cancelOrder`,
  `getTriggerOrders?user=&orderStatus=active`) in `jupiterLimit.js`. Price in SOL per coin, min $5 per order, optional
  expiry (unix seconds), filled by Jupiter with 0 slippage, Jupiter charges 0.1% on fill. A site fee, when `SITE_FEE_BPS` > 0 (now 0) (SOL side: buys the SOL put in, sells the SOL
  asked for) is a SOL transfer to the treasury added to Jupiter's order transaction (`withSiteFee`, compute limit +1000), paid at
  placement, not refunded on cancel; such orders go to `/execute` and, if Jupiter doesn't land them, are sent by the site (same signature).
  Jupiter's own fee option (`feeAccount`) needs a Jupiter referral token account of the coin received; a plain wallet there would
  make the order unfillable, so it isn't used.
- Coin page Buy / Sell bar (`CoinAnalyzer.js`): fixed at the bottom and only as wide as the trade column (full width on phones), plain "Buy" / "Sell"
  (no coin name), green #16c784 Buy and red #ea3943 Sell (inline colours so light
  mode keeps them), shown when the coin can be traded (`useTradeCheck` or a cross-chain target). It switches the trade box's side
  (`sideReq`) and scrolls to it; the boxes have no Buy/Sell tabs of their own. Sell on real BTC opens the wrapped BTC box.

## AI Copilot

- `LaunchCopilot.js` (chat UI; its own mark `CopilotMark.js`, an SVG orb with a turning ring on the button) (the box has its own light: a turning emerald rim `.cp-aura` and, inside, drifting glows, a sweep, rising sparks and, while the AI writes, a light running along its top: `.cp-*` in `globals.css`, still on phones and reduce-motion) has a reply-language menu (Auto / English /
  हिंदी / Hinglish, `pr_cp_lang_v1`, sent as `context.lang`; Hindi and Hinglish go to Gemini before Groq), slash commands (`COMMANDS`: /price, /safe,
  /chart, /compare, /convert, /news, /callouts, /wallet, /futures, /launch, /learn, each turned into a plain question before sending), starter cards
  (`MODES`), Ctrl/⌘ + J to open it anywhere and a `pr:copilot` event (`{ detail: { q } }`) other parts can use to ask it something. It streams from `/api/ai-chat`, which runs Claude with live tools
  (token safety check, coin search, SOL price, page navigation, web search). Needs
  `GEMINI_API_KEY` (free, Google AI Studio), `GROQ_API_KEY` (free, console.groq.com) and/or
  `ANTHROPIC_API_KEY` (paid Claude) on Hostinger. Providers are tried in order Claude → Groq → Gemini for text
  questions (Groq is fastest) and Claude → Gemini → Groq when a picture is attached;
  web search uses Gemini's Google Search grounding (free) or Claude's web search tool; `read_webpage` opens a public
  link (public addresses only, never private/internal ones). Visitors can attach a picture (shrunk to 1280px JPEG in the
  browser): Claude and Gemini read it directly; Groq reads pictures only when `GROQ_VISION_MODEL` names a vision model it serves. Optional
  `GEMINI_MODEL`, `GROQ_MODEL`, `COPILOT_MODEL`, `COPILOT_DAILY_LIMIT`.
  Without a key it falls back to the offline answers in `aiKnowledge.js`.
- The site facts in the route's system prompt and in `aiKnowledge.js` must match the real
  fees and limits in the code; update them when prices change.

## Currency

- Every amount is a dollar figure underneath and is shown in the visitor's currency (`currency.js`, pure, server-safe: dollars on the server; the hook is
  `useCurrency.js`). The currency comes from the device's time zone, else its language's country (never an IP lookup); the picker beside night mode
  (`CurrencyPicker.js`, a portal on `body`: Auto, popular, all 160+ with search) saves `pr_cur_v1` (a preference, kept). Rates per dollar: `/api/fx`
  (`api/fxRates.js`: open.er-api.com, checked against the European Central Bank's ~30 rates (Frankfurter) on every read: a currency more than 1% away takes the ECB figure;
  `checked` in `/api/fx` (INR site vs ECB and what was fixed); either alone if the other is down; 30 min, an older table kept up to 3 days; never a made-up rate), cached in the browser
  (`pr_fx_v1`, 1 h) and asked for in the first script. No rate yet = dollars. `page.js` keys its outer box by the currency, so a change redraws everything.
- Write amounts with `money`, `moneyShort`, `moneyAny`, `priceWith(write, usd)` (currency.js) or `formatExactPrice` (chartHelpers, converts); rupees use
  L / Cr and Indian grouping. Typed prices are turned back with `toUsd` (alerts, analyst targets). Keep dollars (`dollars`, `formatUsdPrice`) where the
  market is quoted in USDC: Futures (its chart `usdOnly`, the visitor's currency as the second figure; the size box takes Margin / Value in the visitor's
  currency or coins, with the USDC it comes to written under it, and the one-tap box's margin too) and Options, Polymarket and options strikes, and every text sent to an AI (analyst briefs) or written by the
  server. Exception: link previews (page descriptions and `/c/<mint>/opengraph-image`, also used by coin websites) are written in rupees first with dollars beside
  (`inrRate` / `inrShort` / `inrPrice` in `c/coinInfo.js`): the app fetching a preview can't say where its reader is, and most visitors are in India; the preview
  picture's font has no ₹, so `Amount` draws DejaVu Sans Bold's ₹ outline as an SVG. Charts draw in the visitor's currency through `AnalyzerChart`'s `mult` (drawings and alert lines stay dollars underneath). A server-drawn
  part must not change with the currency in the first frame (React error #418): gate it on `mounted` or on data that only arrives in the browser.
- Trade boxes take money in the visitor's currency: `TradePanel` (market buy amount and limit total: `lcl` / `lclT` typed, `amount` / `lTotal` stay
  the SOL really sent, written under the box; presets ≈ $1/$5/$10/$50 as round local amounts (`nice`); "INR ⇄" switches to typing SOL; a typed
  amount keeps its value when SOL's price moves, never while a review is open), Futures as above, and the launch form: the first buy is typed in the visitor's currency ("You pay", min = $1 at today's rate, presets round amounts
  at or above $1/$5/$10/$50: ₹100 ₹500 ₹1,000 ₹5,000; the SOL it comes to written beside it), and its start / graduation market caps, total and Launch button are in it too.

## Light / dark mode

- Dark is the default design. Light mode puts class `light` on `<html>` (sun/moon `ThemeToggle.js` in the navbar; saved
  as `pr_theme` in localStorage, applied before paint by the script in `layout.js`). Black becomes white, light text
  dark, and greens stay green (emerald shades that read on white; the owner's
  choice, it used to turn cyan).
- `scripts/gen-light-theme.js` writes `src/app/lightTheme.css` (light versions of every colour class in `src/`) and runs
  as `prebuild`, so new classes are covered. Hand-written CSS gets `html.light` rules in `globals.css`; inline colours
  use `cyanize()` (name kept: it now keeps greens green, deepening the palest) / `chartTheme()` from `theme.js`. Candles and up/down lines stay green/red.
