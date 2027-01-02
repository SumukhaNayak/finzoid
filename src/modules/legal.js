// Disclaimer, privacy, data terms and contact.
import { h, panel, read } from '../lib/ui.js';
import { COUNTER_CODE, SUPABASE_URL, REQUIRE_SIGNIN } from '../config.js';

export const meta = { title: 'Disclaimer and privacy', sub: 'How FinZoid may be used, what it keeps about you, and where its data comes from.', tabs: [['legal', 'Legal']] };

const REPO = 'https://github.com/SumukhaNayak/finzoid';

export async function render(root) {
  const d = panel({ title: 'Not investment advice', span: 6 });
  d.body.append(read(
    'FinZoid is a student research and teaching project. Nothing on it is a recommendation to buy, sell or hold any security, and it is not investment, tax or legal advice.',
    'Models are simplifications and can be wrong. Market data can be late, missing or contain errors from the source. Check any number against an official source before relying on it.',
    'Signals, scanner results and strategy tests (Add, Hold, Watch, Trim, Exit, "buy at next close" and the like) are the mechanical result of the published rules shown next to them, applied to public prices. They are there to show how such rules behave, including when they fail, and are not personal recommendations.',
    'Intraday prices are from Yahoo Finance and are delayed by up to about 15 minutes. FinZoid does not show real-time exchange data.',
    'The author is not registered with SEBI as an investment adviser or research analyst. Use of the site is at your own risk.'));

  const p = panel({ title: 'Privacy', span: 6 });
  p.body.append(read(
    COUNTER_CODE ? 'FinZoid has no cookies and no advertising. It counts page views with GoatCounter, which stores no cookies and no personal data and only keeps totals per page.' : 'FinZoid has no cookies, no analytics and no advertising. It does not collect or send any personal data.',
    SUPABASE_URL ? (REQUIRE_SIGNIN ? 'FinZoid asks you to sign in with Google or a one-time email link. When you sign in with Google, Google tells FinZoid your email address, your name and your profile picture; FinZoid asks for nothing else (no contacts, no Drive, no Gmail). These, and your watchlist, portfolio holdings, paper-trading accounts, price alerts and what you write on your profile (name, nickname, a few words about you and a picture, if you add them), are stored with Supabase (the sign-in and database service FinZoid uses) so they can sync between your devices. Each account can read only its own data. Signing out stops the sync and removes your data from that device; it stays in your account. To have your account and its data deleted, write to the support email that Google shows on the FinZoid sign-in screen.' : 'Signing in is optional. If you sign in, your email address and your watchlist, portfolio, portfolio holdings, paper-trading accounts, price alerts and display name are stored with Supabase so they can sync between your devices. Signing out stops the sync on that device.') : '',
    'The Help panel works on your device. Questions you type there are not stored or sent anywhere; it downloads its matching files from FinZoid once and compares your question with them in the browser.',
    'Your watchlist, portfolio, portfolio holdings, paper-trading accounts, price alerts, display name, theme and recently viewed pages are stored in your own browser (local storage). You can export or delete them at any time on <a href="#/me/settings">Watchlist → Settings and backup</a>.',
    'The site is hosted on GitHub Pages, which keeps standard server logs (such as IP addresses) under <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener">GitHub\'s privacy statement</a>. Headlines link to their publishers, whose own policies apply once you leave FinZoid.'));

  const s = panel({ title: 'Data sources and terms', span: 6 });
  s.body.append(read(
    '<b>NSE India:</b> F&amp;O and cash-market bhavcopies from the public NSE archives. NSE data is the property of NSE and is shown here for education.',
    '<b>Yahoo Finance:</b> daily prices for indices, stocks, gold and currencies.',
    '<b>News:</b> public RSS feeds of Indian financial publishers and RBI press releases. Only headlines and links are shown; the articles stay with their publishers.',
    '<b>Models:</b> FinBERT (ProsusAI), the Loughran–McDonald word lists, and the published methods credited on each page. The Help panel matches questions with all-MiniLM-L6-v2 (sentence-transformers, Apache-2.0) running in ONNX Runtime Web (Microsoft, MIT).',
    'Downloads from FinZoid are for study, assignments and research. Cite the original source (NSE or Yahoo Finance) and FinZoid. Do not resell the data.'));

  const c = panel({ title: 'Contact and feedback', span: 6 });
  c.body.append(read(
    `Found a wrong number, a broken page or a missing feature? Open an issue on <a href="${REPO}/issues" target="_blank" rel="noopener">GitHub</a>. Please include the page address and what you expected to see.`,
    `Source code: <a href="${REPO}" target="_blank" rel="noopener">github.com/SumukhaNayak/finzoid</a>.`,
    'Made by <b>Sumukha K Nayak</b>, BITS Pilani.'));
  root.append(h('div', { class: 'grid' }, d.el, p.el, s.el, c.el));
}
