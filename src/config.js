// Address of the hosted FinZoid website, for example 'https://finzoid.netlify.app/'.
// When set, the Android/iOS app loads the freshest data from it while online,
// and falls back to the copy built into the app when offline. Leave '' to always use the built-in copy.
export const REMOTE_SITE = 'https://sumukhanayak.github.io/finzoid';

// Visitor counter (GoatCounter, free, no cookies). Put your GoatCounter code here, e.g. 'finzoid'
// for https://finzoid.goatcounter.com. Leave '' to count nothing.
export const COUNTER_CODE = 'finzoid';

// Optional sign-in to sync the watchlist and portfolio across devices (Supabase, free tier).
// Paste the Project URL and the anon public key from Supabase → Project Settings → API. Leave '' to keep
// everything on the device only. Setup steps are in DEPLOY.md.
export const SUPABASE_URL = 'https://biudikobmipaadagsvln.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_6gKXcQdQ7RQ_1W7bCr4L2A_AcSWbpT3';

// Delayed intraday prices saved every 10 minutes to the repository's "live" branch by .github/workflows/live.yml.
// Leave empty until that workflow runs; the site's own copy (refreshed every 3 hours) is used meanwhile.
// Ask visitors to sign in (Google, or an email link) before they use the site. It only takes effect once
// Google sign-in is switched on in Supabase (Authentication → Sign In / Providers → Google). false = open to all.
export const REQUIRE_SIGNIN = true;

export const LIVE_BRANCH_URL = 'https://raw.githubusercontent.com/SumukhaNayak/finzoid/live/quotes.json';
