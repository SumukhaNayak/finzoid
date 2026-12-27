# FinZoid by Sumukha

A free website and Android app for the Indian market: follow the market, check a portfolio, practise trading with virtual money, and explore the finance research it grew out of. Real NSE and US data, refreshed by scheduled jobs; every calculation runs in the browser.

Made by **Sumukha K Nayak**, BITS Pilani.

## Sections

The menu (sections and tabs) is defined in `src/nav.js`; old addresses are redirected there.

| Section | Page | What it does |
|---|---|---|
| | Home | Index prices, top movers, market mood, latest news, your watchlist, portfolio and paper account, and a map of every tool |
| Markets | Market Today | Evening summary, next-day volatility forecasts with a record, FII and DII positions, credit watch |
| | Stocks | Quote page, compare, screener, market map, sector rotation, seasonality, results calendar, liquidity |
| | Charts | Candlestick charts with 14 indicators, setup scanner, strategy tester |
| | Options | Strategy builder on NSE chains, IV rank and skew, 15 Greeks |
| | News | Headlines scored by FinBERT and Loughran–McDonald, mood index, event study |
| Your money | Portfolio | Holdings (quantities), profit and loss, returns and score, risk (VaR, stress, liquidity), signals and models, plan (optimise, rebalance, SIP, goal), PDF report |
| | Paper Trading | India and US accounts with virtual money, fills after the order, real charges |
| | Watchlist | Watchlist, price and technical alerts, settings and backup |
| | Calculators | Investor profile, loans and EMI, bond calculator |
| Research and models | Algo Trader | Gradient-boosting stock model with news sentiment and risk rules, walk-forward backtest, live paper record |
| | Volatility | Noise-corrected Hurst exponent, rough-path simulator, news memory, forecasting race, NSE option surface |
| | Credit risk | Merton PD for 136 NSE companies, real defaults, Vasicek loss simulation, stress tests, RBI ECL staging, wrong-way CVA |
| | Market risk | VaR and ES backtests (Kupiec, Christoffersen), correlation regimes, stress replay |
| | Valuation | DCF and reverse DCF for any company, M&A lab, capex and real options, Sun–Organon and Deepak Nitrite case files |
| | Asset allocation | Optimisers with out-of-sample tests and Black–Litterman, market regime monitor |
| Data and more | Data and API | Clean NSE data to download, mutual funds, beta and alpha, the Python library |
| | About | What FinZoid is, the author, research findings, what's new, glossary |

Every panel carries a label: **Project data** (numbers from the original project outputs), **Live on real data** (recomputed in the browser), **Simulated** or **Extension**. Each tool names the researchers whose theory it uses.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
npm run preview    # serve dist/ at http://localhost:4173
```

## Data

`public/data/*.json` is produced by `scripts/build_data.py` from the original project folders (read only) and Yahoo Finance for the latest market closes. The site itself needs no server.

## Python library

`python/` holds the FinZoid Python package (data, Portfolio numbers for holdings given as quantities, paper
trading with the website's rules). Install: `pip install finzoid` (on PyPI).
Guide: `python/README.md`.

## Deploying

See [DEPLOY.md](DEPLOY.md). The site is fully static and works on Netlify, GitHub Pages, Vercel or Cloudflare Pages for free.

Nothing on this site is investment advice.

## Android and iPhone

- **Android:** `./build-apk.sh` (Git Bash) builds `FinZoid.apk`, signed with the key in `android-signing/`. Send the file to anyone; see `DEPLOY.md`.
- **iPhone:** open the hosted site in Safari → Share → Add to Home Screen. The `ios/` project is ready for a Mac with Xcode if an App Store build is wanted later.

## Data refresh

`python -X utf8 scripts/build_portal.py` (prices, NSE F&O and cash-market bhavcopy) and `python -X utf8 scripts/build_news.py` (headlines and FinBERT). The GitHub workflow runs both every weekday evening.
