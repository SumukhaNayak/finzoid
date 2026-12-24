// About: the author, the projects behind each module, data sources and method notes.
import { h, panel, read } from '../lib/ui.js';

export const meta = { title: 'About', sub: 'Who built FinZoid, what it is built on, and its limits.', tabs: [['about', 'About']] };

export async function render(root) {
  const who = panel({ title: 'Made by Sumukha K Nayak', span: 6 });
  who.body.append(read(
    'I am a dual-degree student at <b>BITS Pilani</b> (B.E. Chemical Engineering and M.Sc. Chemistry) with a minor in finance. FinZoid is where I put my finance research into a form that can be explored instead of read.',
    'My interests are <b>market and credit risk</b>, volatility modelling, and corporate finance. Everything here started as a research paper, a model workbook or a case study, and was rebuilt as interactive tools.',
  ));
  const proj = panel({ title: 'Projects behind each module', span: 6 });
  proj.body.append(read(
    '<b>Volatility Lab:</b> a research paper on rough volatility in NIFTY 50 and Bank Nifty. Noise-corrected Hurst estimates, a rough state-space model (Kalman filter on a Markov lift of the fractional kernel) with news and calendar effects, a 14-model forecasting race, rough Heston calibration to NSE options, and VaR/ES and portfolio tests.',
    '<b>Credit Risk India:</b> Merton probability of default for 136 NSE-listed companies, validated on 13 real defaults (2017–2021). A hypothetical loan book with Basel IRB capital, Monte Carlo portfolio loss, stress tests, RBI\'s 2027 expected credit loss rules and wrong-way counterparty risk.',
    '<b>Corporate Finance:</b> a review of Sun Pharma\'s $11.75 billion purchase of Organon (EPS, value, return, leverage and market tests, 20,000-run simulation) and a reverse DCF of Deepak Nitrite asking what return its new polycarbonate plant must earn. The analyzer generalises both into an engine that takes any company.',
    '<b>Market Risk Desk:</b> an extension built for FinZoid on daily NSE index data: VaR and ES backtests, correlation regimes, stress replay and an options lab.',
    '<b>Investments:</b> an extension built for FinZoid: a portfolio optimizer tested out of sample, a bond lab, a market regime monitor and an investor allocation planner. Each tool credits the researchers whose theory it uses; the implementation is mine.',
    '<b>News and Sentiment:</b> an extension built for FinZoid: Indian market headlines from public feeds, scored with FinBERT (Araci 2019) and the Loughran–McDonald (2011) word lists, tagged to companies and themes, with an event study of the price reaction.',
    '<b>Market Today:</b> an extension that runs the projects every evening: a market risk report (filtered historical VaR, volatility regime, breadth), next-day volatility forecasts from EWMA, GARCH, HAR and the rough-volatility predictor of Gatheral, Jaisson and Rosenbaum (2018) with an out-of-sample scoreboard and a live record, IV rank and skew for all F&O underlyings, NSE participant-wise open interest, and a daily Merton early-warning list for the 122 companies of the credit project.',
    '<b>Data Portal:</b> an extension built for FinZoid: NSE bhavcopy and Yahoo Finance data cleaned into ready-to-use prices, returns, annualised statistics, volatility estimates, futures and option chains, free to download for study.',
  ));
  const data = panel({ title: 'Data', span: 6 });
  data.body.append(read(
    'NSE daily index data from 2010 (Yahoo Finance and NSE), 5-minute NIFTY and Bank Nifty data from 2015, and NSE F&O bhavcopies (613 dates, 204,982 out-of-the-money option quotes).',
    'Company prices and balance sheets (Yahoo Finance, screener.in), default dates from rating agency and debenture trustee notices, IBBI recovery data, CRISIL default studies.',
    'Deal and company filings: SEC 8-K, DEFM14A and 10-Q for Organon, Sun Pharma and Deepak Nitrite annual reports and earnings calls.',
    'The loan book is <b>hypothetical</b>: no bank publishes loan-level data, so each company is given a loan of 5% of its borrowings (Rs 25 to 1,500 crore). The companies, prices and defaults are real.',
  ));
  const lim = panel({ title: 'Limits I state openly', span: 6 });
  lim.body.append(read(
    'Volatility: H is quoted as a range (0.1 to 0.2). Forecast gains are significant at one day only. The Transformer denoiser was no better than ridge regression.',
    'Credit: only 13 defaults, and the PD calibration uses the same sample. Most safe firms sit at the Basel PD floor of 3 basis points, so the model separates risky firms better than safe ones.',
    'Corporate finance: both cases depend on forecasts of a single business line. The analyzer presets approximate the original workbooks inside a general model, and each preset says how close it gets.',
    'Nothing on this site is investment advice.',
  ));
  const tech = panel({ title: 'How the site works', span: 12 });
  tech.body.append(read(
    'FinZoid is a static site: plain JavaScript with Plotly for charts, built with Vite. All calculations (variograms, fractional Brownian motion, Merton solver, Monte Carlo loss, VaR backtests, DCF, reverse DCF and simulations) run in the browser. The project outputs are stored as compact JSON files, so the site needs no server and can be hosted free.',
  ));
  root.append(h('div', { class: 'grid' }, who.el, proj.el, data.el, lim.el, tech.el));
}
