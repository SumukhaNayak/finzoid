// The plain-language portfolio report: results, what they mean and what may come next, for a reader with no finance training.
// It uses the same analyses as the full report (preport.js) and the same typesetting (report_pdf.js, report_tex.js),
// but shows only results, in everyday words, without the methods behind them.
const M_ = '\u2212';
const pc = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? M_ : '') + Math.abs(v * 100).toFixed(d) + '%');
const sp = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : (v >= 0 ? '+' : M_) + Math.abs(v * 100).toFixed(d) + '%');
const nm = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? M_ : '') + Math.abs(v).toFixed(d));
const rs = (v) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? M_ : '') + 'Rs ' + Math.round(Math.abs(v)).toLocaleString('en-IN'));
const srs = (v) => (v == null || !Number.isFinite(v) ? '–' : (v >= 0 ? '+' : M_) + 'Rs ' + Math.round(Math.abs(v)).toLocaleString('en-IN'));
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const longDate = (d) => { const [y, m, dd] = d.split('-'); return `${+dd} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+m - 1]} ${y}`; };
const clean = (n) => n.replace(/\s+(Ltd\.?|Limited)$/i, '').replace(/ - Direct Plan.*$/i, '');
const VERDICT = { Add: 'Add', Hold: 'Hold', Watch: 'Watch', Trim: 'Reduce', Exit: 'Sell signal' };

// the rule reasons, in everyday words
const PLAIN = [
  [/([\d.]+%) below your buy price, past your (\d+%) stop-loss/, '$1 below your buy price, more than the $2 loss limit used in these checks'],
  [/downtrend: below its 50- and 200-day averages/, 'the price has been falling for months: it is below its average price of both the last 50 and the last 200 trading days'],
  [/closed below the chandelier stop \(3 ATRs under the 22-day high\)/, 'it has dropped much further than usual from its high of the past month'],
  [/below its 50-day average: the trend is weakening/, 'it is below its average price of the last 50 trading days, so the rise is losing strength'],
  [/below its 200-day average: dip-buying rules stand aside/, 'it is below its average price of the last 200 trading days'],
  [/stretched \(RSI \d+(, above the upper Bollinger band)?\): take part of the gain/, 'it has risen very fast recently and looks overheated'],
  [/credit watch: market-implied default probability is high/, 'share and debt prices point to a high chance of financial trouble at the company'],
  [/credit watch: default probability has risen sharply in six months/, 'signs of financial stress at the company have risen sharply in six months'],
  [/options price unusually high volatility \(IV rank \d+\)/, 'option traders expect unusually large price moves'],
  [/recent volatility is ([\d.]+) times its one-year average/, 'its price is swinging $1 times as much as usual'],
  [/uptrend, six-month return positive, RSI below 70/, 'rising steadily, up over six months, and not overheated'],
  [/uptrend but RSI \d+: stretched, not a time to add/, 'rising, but it has run up fast'],
  [/^uptrend$/, 'rising steadily'],
  [/pulled back \(RSI \d+\) inside an uptrend/, 'it dipped recently within a longer rise'],
  [/RSI \d+: neither stretched nor oversold/, 'no sign of being overheated or oversold'],
  [/no risk flags/, 'no warning signs'],
  [/([\d.]+%) of the portfolio, above your (\d+%) cap/, '$1 of your money is in it, more than the $2 limit used in these checks'],
  [/carries ([\d.]+%) of the portfolio's risk on ([\d.]+%) of its value/, 'it causes $1 of the portfolio\'s ups and downs with only $2 of the money'],
  [/(\d+) recent headlines with negative tone/, '$1 recent news headlines, mostly negative'],
];
const plain = (t) => { for (const [re, s] of PLAIN) if (re.test(t)) return t.replace(re, s); return t; };

export function plainDoc(R) {
  const B = [], add = (b) => B.push(b), para = (text, o = {}) => add({ t: 'p', text, ...o });
  const P = R.P, M = R.M, MB = R.MB, V = R.value, n = P.ids.length, O = R.cone;
  const sig = new Map((R.sig ? R.sig.rows : []).map((r) => [r.id, r]));
  const hold = P.ids.map((id, i) => {
    const s = sig.get(id), x = P.w[i] * V;
    const paid = s && s.pnl != null ? x / (1 + s.pnl) : null;
    return { id, name: clean(P.names[i]), w: P.w[i], value: x, paid, gain: paid != null ? x - paid : null, pnl: s ? s.pnl : null, y1: R.per[i].m.t1y, cagr: R.per[i].m.cagr, risk: R.per[i].risk, v: s ? s.v : null, why: s ? s.why.map(plain) : [] };
  });
  const paidAll = hold.every((x) => x.paid != null) ? hold.reduce((a, x) => a + x.paid, 0) : null;
  const top3 = hold.slice().sort((a, b) => b.w - a.w).slice(0, 3);
  const exits = hold.filter((x) => x.v === 'Exit'), watch = hold.filter((x) => x.v === 'Watch' || x.v === 'Trim');
  const eff = R.eff, bad = R.v99[0].v * V;
  const yrs = R.days / 252;
  const Q = R.liq;

  add({ t: 'title', brand: 'FinZoid by Sumukha', title: 'Portfolio Report', author: 'In plain words · Made by Sumukha K Nayak', date: `Prices to ${longDate(R.date)}${R.liveAt ? `, ${R.liveAt}, before the close` : ''}` });

  // In short
  const vsN = M.cagr - M.bcagr;
  const s1 = [
    `**Your portfolio is worth ${rs(V)}**${paidAll != null ? `, against ${rs(paidAll)} paid: a ${paidAll <= V ? 'gain' : 'loss'} of ${rs(Math.abs(V - paidAll))} (${sp(V / paidAll - 1)})` : ''}. It holds ${n} investment${n > 1 ? 's' : ''}.`,
    `**Past growth.** Over the last ${yrs >= 1.5 ? `${nm(yrs, 1)} years` : `${R.days} trading days`}, this mix grew by ${pc(M.cagr)} a year. The NIFTY 50, India's main share index, grew by ${pc(M.bcagr)} a year over the same days, so the mix did ${Math.abs(vsN) < 0.005 ? 'about the same as' : vsN > 0 ? `${nm(vsN * 100)} points a year better than` : `${nm(-vsN * 100)} points a year worse than`} the index.`,
    `**Ups and downs.** At its worst, the mix fell ${pc(-M.mdd)} from a high point. On about one trading day in a hundred, it can lose more than ${rs(bad)} in a single day.`,
    `**The year ahead.** Out of 5,000 possible paths for the next twelve months, the middle outcome is ${sp(O.at[O.at.length - 1].p50)}. There is a ${pc(O.pLoss, 0)} chance of ending the year with a loss, and a ${pc(O.pRf, 0)} chance of beating a 6.5% fixed deposit.`,
    `**What the checks flag.** ${exits.length ? `${exits.length} holding${exits.length > 1 ? 's show' : ' shows'} a sell signal (${exits.map((x) => x.name).join(', ')})` : 'No holding shows a sell signal'}${watch.length ? `, and ${watch.length} ${watch.length > 1 ? 'are' : 'is'} worth watching` : ''}. See Section {{sec:todo}}.`,
  ];
  if (R.score) s1.unshift(`**FinZoid score: ${R.score.long.score.toFixed(1)} out of 10 for the long term (${R.score.bands.long.toLowerCase()}) and ${R.score.short.score.toFixed(1)} out of 10 for the short term (${R.score.bands.short.toLowerCase()}).** See Section {{sec:score}}.`);
  if (Q) s1.push(`**Selling.** ${pc(Q.sched[0].sold, 0)} of the portfolio could be sold within one day without pushing prices down.`);
  add({ t: 'sec', title: 'In short' });
  add({ t: 'list', items: s1 });
  para('This report describes what the numbers show. It is not advice to buy or sell anything. Past results do not promise future ones.', { small: true });

  // Your money today
  add({ t: 'sec', title: 'What you own' });
  para(`Table {{tab:own}} shows each holding at ${R.liveAt ? `the prices of ${longDate(R.date)} at ${R.liveAt}, about 15 minutes late, while the market was open` : `the closing prices of ${longDate(R.date)}`}. "Share" is the part of your money in that holding. "Last year" is how much its price rose or fell over the past twelve months. The last column is what the checks in Section {{sec:todo}} say about it today.`, { noindent: true });
  add({ t: 'table', label: 'own', caption: 'Your holdings', small: true, cols: [{ h: 'Holding', tw: 0.21 }, { h: 'Value', a: 'r' }, { h: 'Share', a: 'r' }, ...(paidAll != null ? [{ h: 'Paid', a: 'r' }, { h: 'Gain or loss', a: 'r', tw: 0.15 }] : []), { h: 'Last year', a: 'r' }, { h: 'Checks say' }],
    rows: hold.slice().sort((a, b) => b.value - a.value).map((x) => [cut(x.name, 30), rs(x.value), pc(x.w), ...(paidAll != null ? [rs(x.paid), `${srs(x.gain)} (${sp(x.pnl, 0)})`] : []), sp(x.y1, 0), x.v ? `**${VERDICT[x.v]}**` : '–']),
    total: ['Total', rs(V), '100%', ...(paidAll != null ? [rs(paidAll), `${srs(V - paidAll)} (${sp(V / paidAll - 1, 0)})`] : []), sp(M.t1y, 0), ''] });
  const sec = R.sec.slice(0, 4);
  para(`**Where the money is.** The three largest holdings, ${top3.map((x) => x.name).join(', ')}, hold ${pc(top3.reduce((a, x) => a + x.w, 0), 0)} of the money. By business, the largest groups are ${sec.map((s) => `${s.k.toLowerCase()} (${pc(s.w, 0)})`).join(', ')}.`);

  // How it has done
  add({ t: 'sec', title: 'How it has done' });
  para(`Figure {{fig:grow}} follows Rs 100 put into this mix on ${longDate(R.start)}, next to Rs 100 put into the NIFTY 50. It assumes the same mix was kept all along. ${R.days < 740 ? 'The history is shorter than three years because one holding has been listed for a shorter time; only days on which every holding traded are used.' : ''}`, { noindent: true });
  add({ t: 'fig', label: 'grow', caption: 'Growth of Rs 100', chart: { kind: 'line', x: P.A.dates, dates: true, ylabel: 'Rs', series: [{ name: 'Your mix', y: R.growth, color: 'blue', width: 1.1 }, { name: 'NIFTY 50', y: R.growthB, color: 'gray', width: 0.8 }] } });
  const per = [['Last month', 't1m'], ['Last 3 months', 't3m'], ['Last 6 months', 't6m'], ['Last year', 't1y'], ['Whole period, a year', 'cagr'], ['Whole period, in total', 'tot']];
  add({ t: 'table', label: 'per', caption: 'Returns over different periods', cols: [{ h: 'Period' }, { h: 'Your mix', a: 'r' }, { h: 'NIFTY 50', a: 'r' }], rows: per.filter(([, k]) => M[k] != null).map(([l, k]) => [l, sp(M[k]), sp(MB[k])]) });
  para(`The best month was ${sp(M.bestM)} and the worst ${sp(M.worstM)}. The mix rose in ${pc(M.posM, 0)} of months. When the NIFTY 50 moved by 1%, the mix usually moved by about ${nm(M.beta, 2)}%.`);

  // Risk
  add({ t: 'sec', title: 'How bumpy the ride is' });
  para(`Every share portfolio goes up and down. Table {{tab:risk}} puts numbers on how much. "Yearly swing" is how far the value typically moves in a year, up or down: the larger it is, the bumpier the ride.`, { noindent: true });
  add({ t: 'table', label: 'risk', caption: 'Ups and downs', cols: [{ h: '' }, { h: 'Your mix', a: 'r' }, { h: 'NIFTY 50', a: 'r' }], rows: [
    ['Yearly swing', pc(M.vol), pc(MB.vol)], ['Worst fall from a high point', pc(-M.mdd), pc(-MB.mdd)], ['Longest time below a past high', `${M.mddDays} trading days`, `${MB.mddDays} trading days`],
    ['Worst single day', sp(M.worstD), sp(MB.worstD)], ['A bad day (1 in 100) loses more than', pc(M.v99, 2), pc(MB.v99, 2)], ['In money, on your portfolio', rs(M.v99 * V), '']] });
  const big = hold.slice().sort((a, b) => b.risk - a.risk)[0];
  para(`**Where the ups and downs come from.** Figure {{fig:risk}} compares each holding's share of the money with its share of the ups and downs. ${big.name} has ${pc(big.w, 0)} of the money but causes ${pc(big.risk, 0)} of the swings. Although the portfolio has ${n} holdings, they tend to move together, so it behaves like about ${nm(eff, 0)} equal, unrelated holdings.`);
  add({ t: 'fig', label: 'risk', caption: 'Share of the money and share of the ups and downs', chart: { kind: 'bars', cats: hold.map((x) => x.id.startsWith('MF:') ? cut(x.name, 14) : x.id.replace(/^US:/, '')), ylabel: '%', series: [{ name: 'Money', y: hold.map((x) => x.w * 100), color: 'gray' }, { name: 'Ups and downs', y: hold.map((x) => x.risk * 100), color: 'red' }] } });
  if (R.kp && R.kp.x > R.kp.expected * 1.8) para(`**A warning.** In the past year, large daily losses happened ${R.kp.x} times, where about ${nm(R.kp.expected, 0)} would be normal. Bad days for this mix have been worse than its average behaviour suggests.`);

  // Market falls
  add({ t: 'sec', title: 'If the market falls' });
  if (R.scen.length) {
    para('Table {{tab:scen}} shows what would probably happen to your portfolio if one market moved sharply, based on how this mix has moved with that market in the past.', { noindent: true });
    add({ t: 'table', label: 'scen', caption: 'What-if moves', cols: [{ h: 'If this happens' }, { h: 'Your mix would move about', a: 'r' }, { h: 'In money', a: 'r' }],
      rows: R.scen.map((x) => [`${{ 'NIFTY 50': 'The NIFTY 50', 'NIFTY Bank': 'Bank shares', 'NIFTY IT': 'IT shares', 'Gold (rupees)': 'Gold', 'US dollar in rupees': 'The dollar (against the rupee)' }[x.name] || x.name} ${/shares$/.test(x.name) || ['NIFTY Bank', 'NIFTY IT'].includes(x.name) ? (x.shock > 0 ? 'rise' : 'fall') : x.shock > 0 ? 'rises' : 'falls'} ${pc(Math.abs(x.shock), 0)}`, sp(x.port), srs(x.port * V)]) });
  }
  para(`Table {{tab:crash}} replays past crashes on today's holdings. It shows how much the same mix would have lost or gained in each one, against the NIFTY 50. Holdings that were not listed at the time are estimated from how they usually move with the market.`);
  add({ t: 'table', label: 'crash', caption: 'Past crashes replayed on your holdings', cols: [{ h: 'Event' }, { h: 'When' }, { h: 'Your mix', a: 'r' }, { h: 'NIFTY 50', a: 'r' }, { h: 'In money', a: 'r' }],
    rows: R.stress.map((s) => [s.n, s.a.slice(0, 7) === s.b.slice(0, 7) ? s.a.slice(0, 7) : `${s.a.slice(0, 7)} to ${s.b.slice(0, 7)}`, sp(s.port), sp(s.nifty), srs(s.port * V)]) });

  if (R.down) {
    const Dn = R.down, p = Dn.p;
    add({ t: 'sub', title: 'How it behaves on bad days' });
    para(`On days the share market fell, your mix fell about ${pc(p.capD, 0)} as much as the NIFTY 50; on days it rose, your mix rose about ${pc(p.capU, 0)} as much. ${p.capD != null && p.capU != null ? (p.capD < p.capU - 0.05 ? 'It gives up less on bad days than it gains on good days, which is what you want.' : p.capD > p.capU + 0.05 ? 'It loses more on bad days than it gains on good days, which is a weakness.' : 'It falls and rises by similar amounts.') : ''} When the market is falling, a 1% fall in the NIFTY 50 has gone with about a ${nm(p.bD, 2)}% fall in your mix${p.bU != null ? `, against ${nm(p.bU, 2)}% on rising days` : ''}.`, { noindent: true });
    para(`On the market's worst 5% of days, your mix took about ${pc(p.tailBeta, 0)} of the market's fall. ${Dn.crashN ? `On the ${Dn.crashN} days the NIFTY 50 fell 2% or more, it fell ${pc(-Dn.crashB, 1)} on average and your mix ${pc(-Dn.crashP, 1)}.` : ''} Its worst month was ${pc(Dn.w21)} (NIFTY 50: ${pc(Dn.w21B)}), its worst three months ${pc(Dn.w63)} (NIFTY 50: ${pc(Dn.w63B)}), and it spent ${pc(Dn.under, 0)} of days below an earlier high.`);
    const hard = Dn.per.filter((x) => x.bD != null).sort((a, b) => b.bD - a.bD).slice(0, Math.min(6, Dn.per.length));
    add({ t: 'table', label: 'hard', caption: 'Holdings that fall hardest when the market falls', small: true, cols: [{ h: 'Holding' }, { h: 'Share of the money', a: 'r', w: 0.12 }, { h: 'Falls when the market falls 1%', a: 'r', w: 0.15 }, { h: 'Rises when the market rises 1%', a: 'r', w: 0.15 }, { h: 'Share of the falls', a: 'r', w: 0.12 }],
      rows: hard.map((x) => [cut(clean(x.name), 34), pc(x.w, 0), `${nm(x.bD, 2)}%`, `${nm(x.bU, 2)}%`, pc(x.shareD, 0)]) });
    para('"Share of the falls" is how much of your portfolio\'s drop on a bad market day comes from that holding. When it is much bigger than its share of the money, that holding is where the falls come from.', { small: true });
  }

  // Year ahead
  add({ t: 'sec', title: 'The year ahead' });
  const end = O.at[O.at.length - 1];
  const calm = O.volNow < O.volLR * 0.9 ? 'calmer than usual' : O.volNow > O.volLR * 1.1 ? 'stormier than usual' : 'about as calm as usual';
  para(`Nobody knows what the market will do. What can be said is how wide the range of outcomes is. Figure {{fig:fan}} shows 5,000 possible paths for Rs 100 in this mix over the next twelve months: the dark band holds the middle half of the paths, the light band nine in ten. Right now the portfolio's price swings are ${calm} (${pc(O.volNow, 0)} a year against a usual ${pc(O.volLR, 0)}).`, { noindent: true });
  add({ t: 'fig', label: 'fan', caption: 'Possible value of Rs 100 over the next year', chart: { kind: 'line', x: Array.from({ length: O.months + 1 }, (_, i) => i), xlabel: 'Months from now', ylabel: 'Rs', bands: [[O.band[0], O.band[4], 0.88], [O.band[1], O.band[3], 0.76]].map(([a, b, s]) => [a.map((v) => v * 100), b.map((v) => v * 100), s]), series: [{ name: 'Middle', y: O.band[2].map((v) => v * 100), color: 'blue', width: 1.1 }] } });
  add({ t: 'table', label: 'ahead', caption: `What your ${rs(V)} could be worth`, small: true, cols: [{ h: 'After' }, { h: 'Bad case (1 in 20)', a: 'r' }, { h: 'Likely range', a: 'r', tw: 0.2 }, { h: 'Middle', a: 'r' }, { h: 'Good case (1 in 20)', a: 'r' }, { h: 'Chance of a loss', a: 'r' }],
    rows: O.at.map((x) => [`${x.m} month${x.m > 1 ? 's' : ''}`, rs(V * (1 + x.p5)), `${rs(V * (1 + x.p25))} to ${rs(V * (1 + x.p75))}`, rs(V * (1 + x.p50)), rs(V * (1 + x.p95)), pc(x.loss, 0)]) });
  para(`After one year: ${pc(O.pLoss, 0)} chance of a loss, ${pc(O.pDown10, 0)} chance of losing 10% or more, ${pc(O.pDown20, 0)} chance of losing 20% or more, and ${pc(O.pRf, 0)} chance of beating a 6.5% fixed deposit. The middle path assumes the mix grows by ${pc(O.drift, 0)} a year, less than its past ${pc(O.pastDrift, 0)}, because good past years rarely repeat exactly.`);

  // Model
  const MV = R.model;
  if (MV && MV.score != null) {
    add({ t: 'sec', title: 'Our stock-ranking model', label: 'model' });
    const ranked = MV.rows.filter((r) => r.cov);
    para(`FinZoid's own model ranks the 100 largest Indian companies every day by how likely each is to beat the typical stock over the next ${MV.horizon} trading days. It covers ${pc(MV.coverage, 0)} of your money. The ranks shown are from ${longDate(MV.asof)}: they are always shown ${MV.delay} trading days late.`, { noindent: true });
    add({ t: 'table', label: 'model', caption: 'Model view of your holdings', cols: [{ h: 'Holding' }, { h: 'Share', a: 'r' }, { h: 'Rank (100% = best)', a: 'r' }, { h: 'Group' }], rows: ranked.sort((a, b) => b.rank - a.rank).map((r) => [cut(clean(r.name), 34), pc(r.w), pc(r.rank, 0), r.qn]) });
    para(`**How much to trust it.** In past testing, the model's top group beat its bottom group by about ${pc(MV.spread.mean, 2)} every ${MV.horizon} days. That is small, and could partly be luck. Treat the ranking as one opinion among many, never as a reason on its own.`);
  }

  // Warning signs
  add({ t: 'sec', title: 'Warning signs' });
  const warn = [];
  for (const a of R.al.list) {
    const nmz = clean(a.name);
    if (a.kind === 'credit') warn.push(`**${nmz}:** share and debt prices point to a ${/up /.test(a.text) ? 'quickly rising' : 'raised'} chance of financial trouble at the company.`);
    else if (a.kind === 'options') warn.push(`**${nmz}:** option traders expect unusually large price moves.`);
    else if (a.kind === 'news') warn.push(`**${nmz}:** ${a.text.replace('headlines in two weeks', 'news headlines in the last two weeks')}.`);
  }
  if (warn.length) add({ t: 'list', items: warn });
  else para('None of the holdings shows signs of financial stress, unusual nervousness in the options market or clearly negative news in the last two weeks.', { noindent: true });

  // Liquidity
  if (Q) {
    add({ t: 'sec', title: 'How easy it is to sell' });
    const thin = Q.rows.filter((r) => r.kind === 'stock' && r.score < 40);
    para(`Some shares trade crores of rupees every day and can be sold in seconds; others trade little, and a big sale pushes the price down. Selling your whole portfolio today would cost about ${rs(Q.costRs)} (${pc(Q.cost, 2)}) in price impact and dealer margins, and ${pc(Q.sched[0].sold, 0)} of it could be sold within a day without trading more than ${pc(Q.part, 0)} of any share's daily volume.`, { noindent: true });
    add({ t: 'table', label: 'liq', caption: 'How easily each holding trades', small: true, cols: [{ h: 'Holding' }, { h: 'Traded each day', a: 'r' }, { h: 'Your holding sells in', a: 'r' }, { h: 'Trading grade' }],
      rows: Q.rows.map((r) => [cut(clean(r.name), 34), r.adv == null ? '–' : `Rs ${r.adv < 10 ? nm(r.adv, 1) : Math.round(r.adv).toLocaleString('en-IN')} crore`, r.kind === 'fund' ? '1–3 working days' : r.days == null ? '–' : r.days < 0.01 ? 'minutes' : r.days < 1 ? 'under a day' : `${nm(r.days, 1)} days`, r.kind === 'stock' ? `${r.grade} (${r.gradeTxt})` : '–']) });
    para(thin.length ? `${thin.map((r) => clean(r.name)).join(', ')} ${thin.length > 1 ? 'trade' : 'trades'} thinly compared with other large Indian shares, so buying or selling ${thin.length > 1 ? 'them' : 'it'} costs a little more. Grades run from A (trades heavily) to E (trades little).` : 'Every share here trades actively. Grades run from A (trades heavily) to E (trades little).');
  }

  // Things to look at
  add({ t: 'sec', title: 'Things to look at', label: 'todo' });
  para(`These are what the checks flag, most important first. **Sell signal** means a holding has broken one of the loss or trend limits used here. **Reduce** means it has grown too large or too risky for the mix. **Watch** means something has weakened and is worth following. These limits are fixed rules, not a judgement about the company, and you may have good reasons to ignore them.`, { noindent: true });
  const todo = [];
  for (const x of hold.filter((y) => y.v === 'Exit')) todo.push(`**Sell signal, ${x.name}:** ${x.why.join('; ')}.`);
  for (const x of hold.filter((y) => y.v === 'Trim')) todo.push(`**Reduce, ${x.name}:** ${x.why.join('; ')}.`);
  for (const x of hold.filter((y) => y.v === 'Watch')) todo.push(`**Watch, ${x.name}:** ${x.why.join('; ')}.`);
  if (top3[0].w > 0.25) todo.push(`**Concentration:** ${pc(top3[0].w, 0)} of the money is in ${top3[0].name}. A bad year for one company would hurt the whole portfolio.`);
  if (R.opt && R.opt.sets['Minimum risk']) { const mr = R.opt.sets['Minimum risk'], cur = R.opt.desc(P.w); if (mr.vol < cur.vol * 0.85) todo.push(`**A calmer mix:** keeping the same holdings but changing how much is in each could cut the yearly swing from ${pc(cur.vol, 0)} to about ${pc(mr.vol, 0)}. Larger shares would go to ${mr.w.map((w, i) => [w, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, i]) => clean(P.names[i])).join(', ')}.`); }
  if (Q) for (const r of Q.rows) if (r.kind === 'stock' && r.days > 1) todo.push(`**Selling ${clean(r.name)}:** at a careful pace this holding takes about ${nm(r.days, 1)} days to sell.`);
  if (MV && MV.rows) { const lo = MV.rows.filter((r) => r.cov && r.q === 1).map((r) => clean(r.name)), hi = MV.rows.filter((r) => r.cov && r.q === 5).map((r) => clean(r.name)); if (hi.length) todo.push(`**Model view:** the ranking model rates ${hi.join(', ')} among its top fifth${lo.length ? ` and ${lo.join(', ')} among its bottom fifth` : ''}. A weak signal; see Section {{sec:model}}.`); }
  if (todo.length) add({ t: 'list', items: todo });
  else para('Nothing stands out: every holding passes the checks.');
  const okH = hold.filter((y) => y.v === 'Hold' || y.v === 'Add');
  if (okH.length) para(`**No concerns:** ${okH.map((x) => x.name).join(', ')}.`);

  // Report card
  add({ t: 'sec', title: 'Report card' });
  const plainCard = {
    'Return': `grew ${pc(M.cagr)} a year against ${pc(M.bcagr)} for the NIFTY 50`,
    'Risk-adjusted return': `return earned for each unit of ups and downs, compared with the NIFTY 50`,
    'Downside': M.dnCap != null ? `on days the NIFTY 50 fell, the mix fell ${pc(M.dnCap, 0)} as much` : 'not enough falling days to tell',
    'Diversification': `behaves like about ${nm(eff, 0)} equal, unrelated holdings`,
    'Algo model view': R.model && R.model.score != null ? `the ranking model places the holdings it covers at ${pc(R.model.score, 0)} of its list, on average (100% = best)` : '',
    'One-year outlook': `${pc(O.pLoss, 0)} chance of a loss over the next year`,
    'Rule signals': `${hold.filter((x) => x.v === 'Add' || x.v === 'Hold').length} holdings clear, ${exits.length} with a sell signal`,
  };
  const label = { 'Risk-adjusted return': 'Return for the risk taken', 'Algo model view': 'Model view', 'Rule signals': 'Checks' };
  add({ t: 'table', label: 'card', caption: 'Report card', cols: [{ h: 'Area' }, { h: 'Grade' }, { h: 'Why', w: 0.6 }], rows: R.card.map((c) => [label[c[0]] || c[0], `**${c[1]}**`, plainCard[c[0]] || '']) });

  // Score out of 10
  if (R.score) {
    const S = R.score, f1 = (v) => (v == null ? '–' : v.toFixed(1));
    const PN = { 'Growth against the NIFTY 50': 'Growth against the market', 'Sharpe ratio': 'Return for the ups and downs taken', 'Sortino ratio': 'Return for the falls taken', 'Worst fall from a high': 'Worst fall', 'Downside beta': 'How hard it falls when the market falls', 'Down-market capture': 'Share of market falls it takes', 'Effective number of holdings': 'How spread out the money is', 'Diversification ratio': 'How much mixing cuts the swings', 'Largest share of the risk': 'Biggest single source of swings', '1-year windows with a loss': 'Past years that ended in a loss', 'Chance the true Sharpe is above 0': 'How sure we are the good results are not luck', 'Liquidity score (money-weighted)': 'How easily the holdings trade',
      'Stock-ranking model, money-weighted rank': 'Our stock-ranking model', 'Money with no sell signal': 'Money with no sell signal', 'Last 3 months against the NIFTY 50': 'Last 3 months against the market', 'Chance of a loss over the next year': 'Chance of a loss in the next year', 'Volatility now against its 1-year level': 'How stormy it is now', 'Large losses against the risk model': 'Bad days compared with what is normal', 'Distance below the last high': 'Distance below its last high', 'Money without negative news': 'Money without bad news', 'Market news tone (5 days)': 'Mood of market news', 'Market conditions': 'State of the market', 'Money without a credit warning': 'Money without debt worries', 'Days to sell the largest holding': 'Days needed to sell' };
    add({ t: 'sec', title: 'Your FinZoid score', label: 'score' });
    para(`We put the results of all our checks together into two scores out of 10. The **long-term score** looks at how good the mix has been over the years: growth, return for the risk taken, falls, how spread out it is and how easily it trades. The **short-term score** looks at the next few weeks and months: our stock-ranking model, the sell signals, recent performance, how stormy the market is, news and debt warnings. Each line earns between zero and its full points.`, { noindent: true });
    add({ t: 'table', label: 'score0', caption: 'Your FinZoid score', cols: [{ h: 'Score' }, { h: 'Out of 10', a: 'r' }, { h: 'Verdict' }], rows: [['Long term', `**${f1(S.long.score)}**`, S.bands.long], ['Short term', `**${f1(S.short.score)}**`, S.bands.short], ['Overall (60% long term, 40% short term)', `**${f1(S.overall)}**`, S.bands.overall]] });
    for (const [key, cap, lab] of [['long', 'Long-term score in detail', 'scl'], ['short', 'Short-term score in detail', 'scs']]) {
      const T = S[key];
      add({ t: 'table', label: lab, caption: `${cap}: ${f1(T.score)} out of 10`, small: true, cols: [{ h: 'What we looked at', w: 0.4 }, { h: 'Your portfolio', w: 0.3 }, { h: 'Points', a: 'r' }],
        rows: T.parts.filter((x) => x.pts != null).map((x) => [PN[x.name] || x.name, x.val.replace(/(^|[\s(])-(?=\d)/g, `$1${M_}`), `${f1(x.pts)} of ${f1(x.max)}`]), total: ['Total', '', `${f1(T.score)} of 10`] });
    }
    para(`**Where it does well:** ${S.strong.long.concat(S.strong.short).map((x) => (PN[x.name] || x.name).toLowerCase()).join('; ')}. **Where it is weakest:** ${S.weak.long.concat(S.weak.short).map((x) => (PN[x.name] || x.name).toLowerCase()).join('; ')}. For comparison, simply owning the NIFTY 50 index since 2015 scores 4.1 for the long term (5.2 through an ETF that also pays dividends). 8 or more is excellent, 6.5 to 8 good, 5 to 6.5 fair, 3.5 to 5 weak and below 3.5 poor. The score sums up the past and today's readings; it is not a promise about the future.`);
  }

  // Notes
  add({ t: 'sec', title: 'Please note' });
  para(`All figures use daily closing prices up to ${longDate(R.date)}${R.liveAt ? `, with that day's delayed price at ${R.liveAt} in place of its close` : ''}. They describe the past and a range of possible futures; they are not a promise or a forecast of any single outcome. Taxes, brokerage and other charges are left out. The checks are fixed rules applied the same way to every portfolio. This report is for information only and is not investment advice: FinZoid is not registered with SEBI as an investment adviser or research analyst. Speak to a registered adviser before acting on it.`, { noindent: true });
  add({ t: 'sub', title: 'Words used in this report' });
  add({ t: 'defs', items: [
    ['NIFTY 50', 'An index of 50 of the largest companies on the National Stock Exchange; used here as the yardstick for the Indian share market.'],
    ['A year (growth)', 'The steady yearly rate that would turn the starting value into the final one.'],
    ['Yearly swing', 'How far the value typically moves up or down in a year. Bigger means bumpier.'],
    ['Worst fall', 'The largest drop from a high point to a later low.'],
    ['Bad day (1 in 100)', 'A daily loss bigger than this should happen on about one trading day in a hundred.'],
    ['Likely range', 'The middle half of the possible outcomes: a quarter of paths end below it and a quarter above.'],
    ['Trading grade', 'How heavily a share trades compared with other large Indian shares, from A (heavily) to E (little).'],
  ] });
  para('FinZoid by Sumukha', { noindent: true, small: true });

  // numbering and references
  const num = {}; let nt = 0, nf = 0, ns = 0;
  for (const b of B) {
    if (b.t === 'table') { b.n = ++nt; if (b.label) num['tab:' + b.label] = nt; }
    if (b.t === 'fig') { b.n = ++nf; if (b.label) num['fig:' + b.label] = nf; }
    if (b.t === 'sec') { b.n = ++ns; num['sec:' + (b.label || b.title.toLowerCase().split(' ')[0])] = ns; }
  }
  const fill = (t) => (typeof t === 'string' ? t.replace(/\{\{(\w+:\w+)\}\}/g, (_, k) => String(num[k] ?? '?')) : t);
  for (const b of B) { if (b.text) b.text = fill(b.text); if (b.items) b.items = b.items.map((x) => (Array.isArray(x) ? x.map(fill) : fill(x))); }
  return { blocks: B, meta: { title: 'Portfolio Report', date: R.date } };
}
