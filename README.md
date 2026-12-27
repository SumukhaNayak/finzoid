# FinZoid by Sumukha

An interactive quantitative and corporate finance terminal built on real Indian market data.

Made by **Sumukha K Nayak**, BITS Pilani.

## Modules

| Key | Module | What it does |
|---|---|---|
| 1 | Overview | Headline findings and the four research projects |
| 2 | Volatility Lab | Noise-corrected Hurst exponent, rough-path simulator, news memory, forecasting race, NSE option surface, vol targeting |
| 3 | Credit Risk India | Merton PD for 136 NSE companies, real defaults, Vasicek loss simulation, stress tests, RBI ECL staging, wrong-way CVA |
| 4 | Market Risk Desk | VaR and ES backtests (Kupiec, Christoffersen, Basel traffic light), correlation regimes, stress replay, options Greeks |
| 5 | Corporate Finance | DCF and reverse DCF for any company, sensitivity, Monte Carlo, DDM / residual income / EVA / APV, M&A lab, capex and real options, Sun–Organon and Deepak Nitrite case files |
| 6 | Investments | Portfolio optimizer with out-of-sample tests and Black–Litterman, bond lab, market regime monitor, investor planner |
| 7 | News & Sentiment | Indian market headlines scored by FinBERT and Loughran–McDonald word lists, tagged to companies and themes, with the abnormal return after each story and an event study |
| 8 | Data Portal | Clean NSE data to download: prices and returns (daily, weekly, monthly), annualised statistics, seven volatility models, futures, option chains with implied vol, the full market each day |
| 9 | About | Author, data sources and stated limits |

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

`python/` holds the FinZoid Python package (data, Portfolio Lab numbers for holdings given as quantities, paper
trading with the website's rules). Install: `pip install "git+https://github.com/SumukhaNayak/finzoid.git#subdirectory=python"`.
Guide: `python/README.md`.

## Deploying

See [DEPLOY.md](DEPLOY.md). The site is fully static and works on Netlify, GitHub Pages, Vercel or Cloudflare Pages for free.

Nothing on this site is investment advice.

## Android and iPhone

- **Android:** `./build-apk.sh` (Git Bash) builds `FinZoid.apk`, signed with the key in `android-signing/`. Send the file to anyone; see `DEPLOY.md`.
- **iPhone:** open the hosted site in Safari → Share → Add to Home Screen. The `ios/` project is ready for a Mac with Xcode if an App Store build is wanted later.

## Data refresh

`python -X utf8 scripts/build_portal.py` (prices, NSE F&O and cash-market bhavcopy) and `python -X utf8 scripts/build_news.py` (headlines and FinBERT). The GitHub workflow runs both every weekday evening.
