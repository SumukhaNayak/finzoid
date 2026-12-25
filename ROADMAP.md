# FinZoid roadmap

Done 25 Dec 2026 (pushed): Market Today (risk report, volatility forecasts + live ledger, option volatility,
FII/DII positions, credit watch), Data Portal mutual funds / beta and alpha / API page, News "Test the models"
labelling, data health check job (emails on stale data), print-to-PDF of the brief.

Done 25 Dec 2026 (round 2): portfolio tracker, glossary (in search), What's new, light chart bundle
(1.4 MB instead of 4.7 MB), Telegram post / GoatCounter / Supabase sign-in built but off until keys are added (DEPLOY.md).

Next ideas:
- Daily Telegram post of the risk brief (needs a bot token from Sumukha as a GitHub secret)
- Visitor counter (GoatCounter account needed) and own domain
- Login with Supabase (Sumukha must create the project)
- Sentiment accuracy report once about 300 headlines are labelled

## NEXT SESSION: Portfolio Lab (Sumukha's idea, 25 Dec) - start here
Goal: user builds a custom portfolio (stocks from the 108 Data Portal series + the 30 mutual funds in
public/data/insights/mf/), then EVERY analysis on the site runs on that portfolio. Big win if done well.

Build as a new module `src/modules/plab.js` (key P), reading holdings from store.js `getMe().port`
(already used by the My portfolio tab in me.js; extend each holding with kind: 'stock'|'mf', and weights mode
as an alternative to quantities). Share holdings with My FinZoid so there is one portfolio, synced by Supabase.

Data: stocks from load('portal/px/<T>') (fields c, a, s; dates from portal/cal); funds from
load('insights/mf/<code>') (NAV series, different calendar: align on common dates, forward-fill NAV max 3 days).

Tabs and what to reuse (check these files for existing functions before writing new ones):
1. Builder - pick stocks/funds, quantities or weights, presets (NIFTY-like, 60/40 equity/gold, user's MF mix).
2. Performance - growth vs NIFTY 50, CAGR, vol, Sharpe, Sortino, max drawdown, rolling 1y return/vol/beta.
3. Risk (Market Risk Desk, risk.js) - VaR/ES by historical, parametric, filtered HS, Monte Carlo; Kupiec backtest;
   risk contribution per holding (component VaR = w_i * marginal VaR), correlation heatmap, concentration (HHI).
4. Stress tests - replay real days on today's weights: Mar 2020 Covid crash, Jun 2022, Jun 2024 election day,
   worst 10 NIFTY days; plus shocks (NIFTY -10%, gold +5%, rupee -3%).
5. Volatility (vol.js + build_insights.py logic) - EWMA, GARCH, HAR, rough forecast of portfolio vol, ported to JS.
6. Optimise (invest.js optimizer) - efficient frontier on the chosen assets, min variance / max Sharpe / risk parity,
   show current portfolio as a dot, suggested weights (label: study only, not advice).
7. Factor view (portal2.js capm) - beta/alpha vs NIFTY with t-stats; sector split; style tilt.
8. Goal planner - Monte Carlo of the portfolio for N years with SIP amount: chance of reaching a target in Rs.
9. Holdings intelligence - credit watch flags (insights/credit_watch.json), IV rank of holdings
   (insights/iv_latest.json), latest news + sentiment per holding (news.json), event-study reactions.
10. Report - one-page print/PDF summary + CSV export + share link (encode holdings in URL).

Rules: compute every number, honest caveats (past data, survivorship, no dividends in price series unless
adjusted 'a' used), no buy/sell signals, "Made by Sumukha K Nayak", no AI mentions. Low memory PC: do heavy
work in the browser on small arrays; test with headless Chrome (scratchpad/qa/*.mjs pattern), then commit+push,
bump APK versionCode 7 / 1.6, add a What's new line in about.js CHANGES.

## AFTER Portfolio Lab: Paper Trading (Sumukha's idea, 25 Dec)
Simulated trading with virtual Rs 10 lakh, no real money (education, SEBI-safe; no tips, no fees, no prizes in money).
- Orders: market (fills at the NEXT close after the order, never a past price, to stop cheating), limit, stop-loss;
  brokerage + STT + GST + stamp duty modelled (Indian charges), so results are realistic. Stocks + index futures
  (lot sizes and margin from F&O bhavcopy) + options at bhavcopy settle prices later.
- Data is end-of-day (NSE real-time needs a paid licence): fills happen in the 8 pm run or in-browser against the
  latest close; say so plainly. Optional: Yahoo delayed intraday quotes for display only.
- Accounts: Supabase (already live). Tables: pt_accounts, pt_orders, pt_positions; row-level security; orders
  filled by a GitHub Action with the service key (stored as a GitHub secret, never in the site) after each close.
- Portfolio of paper positions feeds straight into Portfolio Lab (VaR, stress, beta) - one engine for both.
- Leaderboard: opt-in, nickname only, ranked by risk-adjusted return (Sharpe, max drawdown shown), monthly reset.
  Contests by season. Badges for discipline (stop-loss used, VaR limit respected), not just profit.
- Journal: reason for each trade; later compare with outcome (learning tool).
- Limits: Supabase free tier (50k monthly users, 500 MB) and its email limit; fine for a student project.

## QUEUE (set by Sumukha, 25 Dec) - do in this order
1. Portfolio Lab (plan above).
2. NEW ML automated trading system with sentiment analysis + risk management (old project files are lost;
   build fresh in finance-dashboard, e.g. scripts/trader/ + module `src/modules/algo.js`).
   - Universe: NIFTY 50 stocks + NIFTY index (and later US large caps). Daily bars, decision after close.
   - Features: price (returns, momentum, volatility, RSI-like, gaps), volatility regime (rough/HAR forecast,
     VIX, IV rank), flows (FII OI), news sentiment per stock (FinBERT + LM scores from news.json, decayed),
     market breadth. Labels: next 5-day return sign/excess return.
   - Models: gradient boosting (LightGBM/sklearn HistGB) + logistic baseline; walk-forward training
     (expanding window, retrain monthly), purged/embargoed CV (Lopez de Prado), no look-ahead.
   - Risk management: volatility targeting, position cap, sector cap, stop-loss/ATR exits, max drawdown
     circuit breaker, portfolio VaR limit (reuse Portfolio Lab engine), Indian costs (brokerage, STT, GST, stamp).
   - Runs automatically in the GitHub Action every evening on PAPER money; logs every trade to a public,
     never-edited ledger; equity curve vs NIFTY; honest stats (Sharpe, DSR/probabilistic Sharpe, hit rate,
     turnover, cost drag); ablation: with vs without sentiment = the "one clear finding".
   - SEBI-safe display: research/paper only, show trades with a delay (e.g. after the position is closed or
     T+5), no "buy today" calls, no return promises, no fees.
3. Paper trading platform, multiple markets: India (NSE) + US (NYSE/Nasdaq large caps via Yahoo) to start.
   Plan "AFTER Portfolio Lab: Paper Trading" above, extended with: per-market currency (Rs / $, FX from USDINR),
   market hours and holidays per exchange, US costs (SEC/FINRA fees, zero commission), leaderboards per market,
   the ML trader from step 2 appearing as a "house bot" competitor on the leaderboard.

## Status 25 Dec 2026, 12:35 - the three queued items are LIVE
Portfolio Lab, Algo Trader and Paper Trading (India + US) are built, tested in headless Chrome and published.
Next ideas:
- Paper-trading leaderboard (opt-in nickname). Needs Sumukha to run this in Supabase SQL Editor:
  create table public.pt_board (user_id uuid primary key references auth.users on delete cascade,
    nick text not null check (char_length(nick) between 2 and 24), market text not null, ret real, sharpe real,
    mdd real, trades int, updated_at timestamptz default now());
  alter table public.pt_board enable row level security;
  create policy "read all" on public.pt_board for select using (true);
  create policy "own row" on public.pt_board for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
  grant select on public.pt_board to anon, authenticated; grant insert, update, delete on public.pt_board to authenticated;
  Results are computed in the browser, so label them "self-reported".
- US stocks in Portfolio Lab (needs FX conversion with USDINR).
- Algo Trader for the US list; options paper trading using the F&O bhavcopy.
- Point-in-time NIFTY 100 membership to remove survivorship bias from the backtest.

### Status 25 Dec 13:00
Done since 12:35: SIP backtest with step-up, rebalance planner, US stocks in Portfolio Lab (in rupees), price alerts, US overnight panel, Overview 'Start here', Loans and EMI calculator, CSV downloads in Paper Trading, US stocks in search, API list of new files, what's-new note, APK 1.7.
Next, in order: paper-trading leaderboard (needs Sumukha to run the `pt_board` SQL above in Supabase), a US Algo Trader, options paper trading on the stored chains, a replay mode for paper trading (trade through Covid day by day), buy dates in My portfolio for a tax-harvesting planner, point-in-time NIFTY 100 membership for the Algo backtest.

### Status 25 Dec 14:15 (all LIVE)
- Technical Lab (key C): charts with 14 indicators, NIFTY 100 scanner with breadth (`insights/ta_scan.json`, part "ta"), rule tester (8 rules, stops, parameter grid, all-NIFTY-100 test), research guide. Indicators match pandas to 4 decimals.
- Delayed intraday prices: `scripts/build_live.py` -> `public/data/live/quotes.json`, run after every news run; `src/lib/live.js` (poll, `withLive`, `quote`). Paper Trading fills at the first delayed price after the order. Tape shows "(DELAYED)". 10-minute job is `ops/live.yml`: Sumukha must add it as `.github/workflows/live.yml` (token has no workflow scope), then set `LIVE_BRANCH_URL` (DEPLOY.md section 4).
- Portfolio Lab Signals (`plab_signals.js`): trend, swing or risk rules give Add/Hold/Watch/Trim/Exit per holding with reasons, buy price and date, regime, news, credit, tax note and each rule's 5-year record.
- Algo Trader live tab: book totals marked at delayed prices.
- Stock Desk (key Q, `stock.js`, `stock_opt.js`): quote page, screener, NIFTY 100 heatmap, sector rotation (open RRG version + test: Leading minus Lagging +0.27% per 4 weeks, t = 0.68, not significant), seasonality, results calendar with implied moves, options builder on NSE chains (Black 1976 on the parity forward, Greeks by bumps, risk-neutral chance of profit). Company ratios: `insights/fund.json`, part "fund" (Yahoo; P/B dropped when off from P/E x ROE by over 2x).
- Fixed: NIFTY Midcap 100, Smallcap 100, Media stopped in May 2026; `refresh_market.py` now fills them from NSE `ind_close_all` files.
- Also live by 14:30: Stock Desk Compare (up to 4 stocks), technical alerts (RSI level, close across an N-day average) in My FinZoid, APK 1.8 (code 9).
- Ideas not done yet: index P/E history from the NSE `ind_close_all` files (they carry P/E, P/B, dividend yield), calendar spreads in the options builder, a Portfolio Lab link from the quote page, a paper-trading leaderboard (needs the Supabase table in this file).

### Status 25 Dec 16:40
- The 10-minute delayed price job is ON (`.github/workflows/live.yml`). First run passed: 108 India and 46 US prices on the `live` branch. The site reads it through `LIVE_BRANCH_URL`.

### Status 25 Dec 17:45
- Portfolio Lab: Outlook and Decisions tabs, 69 metrics, PDF and LaTeX report with FinZoid by Sumukha branding, Algo model scores (5-day delay) on Signals, Outlook and Stock Desk quote.
- Android 1.9 (code 10) with in-app updates, on GitHub Release app-v1.9. Needs a test on a real phone: install 1.9, later publish 1.10 and bump app_version.json to see the banner.
