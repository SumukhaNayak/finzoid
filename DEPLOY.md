# Deploying FinZoid for free

FinZoid is a static website: after `npm run build` the folder `dist/` holds everything. Any free static host works. Pick one option.

## Option 1: Netlify Drop (no account setup, about 2 minutes)

1. Open https://app.netlify.com/drop and sign in (free).
2. Drag the `dist` folder from this project onto the page.
3. Netlify gives you a link such as `https://random-name.netlify.app`.
4. To change the name: Site configuration → Change site name → for example `finzoid-sumukha`.

To update later, run `npm run build` again and drag the new `dist` folder onto the site's Deploys page.

## Option 2: GitHub Pages (updates itself on every push)

1. Create a free GitHub account and a new **public** repository, for example `finzoid`.
2. In this folder, run:
   ```bash
   git init
   git add .
   git commit -m "FinZoid"
   git branch -M main
   git remote add origin https://github.com/<your-username>/finzoid.git
   git push -u origin main
   ```
3. On GitHub: repository → Settings → Pages → Source: **GitHub Actions**.
4. The workflow in `.github/workflows/deploy.yml` builds and publishes the site. After about 2 minutes it is live at `https://<your-username>.github.io/finzoid/`.

The site uses relative paths (`base: './'` in `vite.config.js`), so it works in a sub-folder like this without changes.

## Option 3: Vercel

1. Push the folder to GitHub (step 2 above).
2. On https://vercel.com, choose Add New → Project → import the repository.
3. Vercel reads `vercel.json` (build `npm run build`, output `dist`). Click Deploy.

## Option 4: Cloudflare Pages

1. Push to GitHub.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → connect the repository.
3. Build command `npm run build`, output directory `dist`.

## Updating the data

| Data | Script | Needs |
|---|---|---|
| Ticker, Market Risk, Investments | `scripts/build_data.py` | the original project folders on this PC |
| Data Portal (prices, F&O, full market) | `scripts/build_portal.py` | `pip install pandas numpy yfinance requests` |
| News & Sentiment | `scripts/build_news.py` (run after the portal script) | `pip install feedparser transformers torch` |

```bash
python -X utf8 scripts/build_portal.py
python -X utf8 scripts/build_news.py
npm run build
```

Then deploy again as above.

### Automatic updates (GitHub Pages, Option 2)

Once the site is on GitHub Pages, `.github/workflows/deploy.yml` keeps it current with no PC and no manual work:

| When | What updates |
|---|---|
| Every 3 hours | News headlines, FinBERT sentiment, stock reactions, tone index |
| 8 pm IST, Monday to Friday | Everything: prices and returns of all 108 series, volatility models, futures, option chains, index option indicators, the full market, the market tape and the Market Risk and Investments data, plus news |

Each run starts from the data of the run before (kept in GitHub's cache), so the news archive keeps growing for 180 days. To force a refresh: repository → Actions → "Refresh data and publish FinZoid" → Run workflow.

If one source fails on a given day (NSE sometimes blocks cloud servers), that step is skipped and the site keeps the last good data for that part. A failed run shows a red cross in the Actions tab; the next run tries again by itself.

The Volatility Lab, Credit Risk and Corporate Finance case pages show the results of the original projects and are meant to stay fixed.

## The Android app (APK)

The app is the same website packed into an Android app with Capacitor. It works offline with the data built into it.

**Send it to people:** share `FinZoid.apk` (Google Drive, WhatsApp, email). On their phone: open the file → allow "Install unknown apps" for that app when asked → Install. Android shows a warning because the app is not from the Play Store; that is normal for any APK.

**Link to send friends (always the newest version):**
https://github.com/SumukhaNayak/finzoid/releases/latest/download/FinZoid.apk

**In-app updates (from version 1.9).** On every start the app reads `data/app_version.json` from the website. When that file lists a higher `code` than the installed app, a banner says "FinZoid <version> is available" with Update and Later. Update downloads the APK inside the app and opens Android's install screen (the first time, Android asks to allow FinZoid to install apps). If anything fails, the download link opens in the browser instead. Phones on 1.8 or older have no update check: send them the link above once.

**Release a new version (three steps):**

1. **Build.** Raise `versionCode` by 1 and set `versionName` in `android/app/build.gradle`, then in Git Bash in this folder run `./build-apk.sh`. It signs `FinZoid.apk` with the key in `android-signing/`.
2. **Upload to a GitHub Release.** In Git Bash:
   `gh release create app-v1.10 FinZoid.apk --repo SumukhaNayak/finzoid --title "FinZoid 1.10" --notes "What changed"`
   (on github.com: Releases → Draft a new release → tag `app-v1.10` → attach `FinZoid.apk` → Publish). Keep the file name `FinZoid.apk`, so the link above always gives the newest release.
3. **Bump the version file.** In `public/data/app_version.json` set `code`, `name`, `notes` and `date`, then commit and push. The site deploys by itself, and every installed app (1.9 or newer) shows the update banner at its next start.

Upload the release (step 2) before pushing the version file (step 3), or the banner would point at the old APK. Never commit `FinZoid.apk` or `android-signing/` to git.

**Keep `android-signing/` safe** (copy it to Google Drive). Android only accepts an update signed with the same key. If the key is lost, people must uninstall the old app before installing a new one. Never upload this folder publicly; `.gitignore` already leaves it out.

**Fresh data inside the app:** after the site is hosted, put its address in `src/config.js` (for example `REMOTE_SITE = 'https://finzoid-sumukha.netlify.app/'`) and build the APK once more. From then on the app loads the latest data from the site whenever the phone is online, so new prices and news reach it without a new APK. Only changes to features or text need a new APK.

The build tools live in `C:\Users\sumuk\AndroidBuild` (Java 21 and the Android SDK, about 1 GB). `build-apk.sh` finds them by itself.

## iPhone

Apple does not allow installing app files the way Android does. Any iPhone app must be built on a Mac with Xcode and signed with an Apple Developer account ($99 a year).

The free route: open the hosted site in **Safari** → Share button → **Add to Home Screen**. FinZoid then opens full screen with its own icon, like an app, and keeps working offline after the first visit.

If an App Store version is wanted later, the `ios/` folder is a ready Xcode project: on a Mac run `npx cap sync ios` and `npx cap open ios`.

## Checklist before sharing

- Open the site on a phone and check the menu and charts.
- Try the light theme (button at the bottom of the sidebar).
- Install the APK on your own phone and try the Data Portal download (it opens the share sheet).
- Put the link on your resume and LinkedIn as "FinZoid: Indian markets, portfolio and paper-trading platform".

## Optional extras (all switched off until you add a key)

### 1. Daily Telegram post of the risk report
1. In Telegram, message **@BotFather**, send `/newbot`, pick a name. It gives you a token like `123456:ABC...`.
2. Make a channel, add the bot as an admin. The chat id is `@yourchannelname` (for a public channel).
3. On GitHub: repo **finzoid → Settings → Secrets and variables → Actions → New repository secret**.
   Add `TELEGRAM_TOKEN` (the token) and `TELEGRAM_CHAT` (e.g. `@finzoid_daily`).
4. From the next weekday 8 pm run, the report is posted automatically.

### 2. Visitor counter (GoatCounter, free, no cookies)
1. Sign up at goatcounter.com and choose a code, e.g. `finzoid` (your stats page becomes finzoid.goatcounter.com).
2. In `src/config.js` set `COUNTER_CODE = 'finzoid'`, then commit and push. The privacy page updates itself.

### 3. Sign-in to sync watchlist and portfolio across devices (Supabase, free)
1. Create a project at supabase.com. In **SQL Editor** run:
```sql
create table finzoid_profiles (
  user_id uuid primary key references auth.users on delete cascade,
  data jsonb not null default '{}',
  updated_at text not null
);
alter table finzoid_profiles enable row level security;
create policy "own row" on finzoid_profiles for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
```
2. **Authentication → URL Configuration**: set Site URL to `https://sumukhanayak.github.io/finzoid/`.
3. **Project Settings → API**: copy the Project URL and the `anon` public key into `SUPABASE_URL` and
   `SUPABASE_ANON_KEY` in `src/config.js`. Commit and push. (The anon key is meant to be public; the policy above
   keeps each person's row private.)

### 4. Delayed intraday prices every 10 minutes (switched on 25 Dec 2026)

The workflow `.github/workflows/live.yml` (a copy is in `ops/live.yml`) runs every 10 minutes in NSE hours and every 15 minutes in US hours on weekdays. Each run writes `quotes.json` to the `live` branch, and the website and the app (1.9 or newer) read it through `LIVE_BRANCH_URL` in `src/config.js`:
`https://raw.githubusercontent.com/SumukhaNayak/finzoid/live/quotes.json`.
Without it, delayed prices still refresh with every news run, every 3 hours.

The job runs about 150 times a weekday for about a minute each, well inside the free GitHub Actions minutes for a public repository.
Prices come from Yahoo Finance and are delayed by up to about 15 minutes; FinZoid does not show real-time exchange data, which needs a paid NSE licence.
