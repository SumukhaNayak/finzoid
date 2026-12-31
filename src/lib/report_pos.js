// The stock position report: one stock and, if given, one open position in it, written for the person who has to
// decide what to do next. Figures come from position.js; typesetting from report_pdf.js and report_tex.js.
const M_ = '\u2212';
const pc = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? M_ : '') + Math.abs(v * 100).toFixed(d) + '%');
const sp = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : (v >= 0 ? '+' : M_) + Math.abs(v * 100).toFixed(d) + '%');
const nm = (v, d = 2) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? M_ : '') + Math.abs(v).toFixed(d));
const rs = (v) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? M_ : '') + 'Rs ' + Math.round(Math.abs(v)).toLocaleString('en-IN'));
const srs = (v) => (v == null || !Number.isFinite(v) ? '–' : (v >= 0 ? '+' : M_) + 'Rs ' + Math.round(Math.abs(v)).toLocaleString('en-IN'));
const px2 = (v) => (v == null || !Number.isFinite(v) ? '–' : 'Rs ' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (d) => { const [y, m, dd] = d.split('-'); return `${+dd} ${MONTHS[+m - 1]} ${y}`; };
const shortDate = (d) => { const [y, m, dd] = d.split('-'); return `${+dd} ${MONTHS[+m - 1].slice(0, 3)} ${y}`; };
const tone = (v) => (v == null ? '–' : (v >= 0 ? '+' : M_) + Math.abs(v).toFixed(2));
const arrow = (s) => (s > 0 ? 'up' : s < 0 ? 'down' : 'neither way');

export function positionDoc(R) {
  const B = [], add = (b) => B.push(b), para = (text, o = {}) => add({ t: 'p', text, ...o });
  const E = R.E, name = R.name.replace(/\s+(Ltd\.?|Limited)$/i, ''), id = R.id;
  const when = R.live && R.live.open ? `the delayed price of ${longDate(R.date)} at ${R.live.label}` : `the close of ${longDate(R.date)}`;
  const o3 = E ? R.odds.find((x) => x.H === 3) : null, o5 = E ? R.odds.find((x) => x.H === 5) : null, o20 = E ? R.odds.find((x) => x.H === 20) : null;
  const rec = R.record, rg = rec[rec.nowG];
  const out5 = R.outcome.find((x) => x.H === 5);

  add({ t: 'title', brand: 'FinZoid by Sumukha', title: E ? 'Stock Position Report' : 'Stock Report', author: `${name} (NSE: ${id}) · Made by Sumukha K Nayak`, date: `Prices to ${longDate(R.date)}${R.live && R.live.open ? `, ${R.live.label}, before the close` : ''}` });

  // ------------------------------------------------------------ In short
  const s1 = [];
  if (E) {
    s1.push(`**The position.** ${E.q.toLocaleString('en-IN')} shares bought at an average of ${px2(E.avg)}${E.mtf ? ' with margin funding (MTF)' : ''}. At ${when} the price is ${px2(R.px)}, so the position shows ${E.gross >= 0 ? 'a gain' : 'a loss'} of ${rs(Math.abs(E.gross))}. Sold at this price, after the buying and selling charges${E.intSoFar ? ' and the margin interest so far' : ''}, the result would be ${srs(E.netNow)}.`);
    s1.push(`**Breakeven.** The price has to reach ${px2(E.be0)} (${sp(R.need0)} from here) to get all the money back after charges.${E.mtf ? ` Margin interest of about ${rs(E.perDay)} a day raises this by about ${px2((E.perDay * 1.4) / E.q)} for each trading day the position stays open.` : ''}`);
    s1.push(`**Chance of breakeven soon.** On ${name}'s own past ${R.histN.toLocaleString('en-IN')} trading days, a rise of the size needed was reached within 3 trading days in ${pc(o3.hist, 0)} of cases and within 5 in ${pc(o5.hist, 0)}. A formula that uses only today's ${R.sigSrc === 'options' ? 'option-implied ' : ''}volatility gives ${pc(o3.formula, 0)} and ${pc(o5.formula, 0)}. Within 20 trading days the two give ${pc(o20.hist, 0)} and ${pc(o20.formula, 0)}.`);
  }
  s1.push(`**Where the numbers point.** Of ${R.read.avail} readings (trend, momentum, volume, delivery, futures, news, the market), ${R.read.up} point up, ${R.read.dn} point down and ${R.read.avail - R.read.up - R.read.dn} point neither way, so taken together they **${R.read.word}** for the next few days. ${rg && rec.all ? `On this stock's history, days with a similar price reading were followed by a higher price five days later ${pc(rg.up5, 0)} of the time, against ${pc(rec.all.up5, 0)} for all days${Math.abs(rec.edge5) < 0.03 ? ', which is almost no difference' : ''}.` : ''}`);
  s1.push(`**Tomorrow.** Over the history used, the stock closed higher on ${pc(R.tom.upAll, 0)} of days${R.tom.nAfter >= 30 ? `, and on ${pc(R.tom.upAfter, 0)} of days after a session like the last one (${R.tom.bucket === 'up2' ? 'a rise of 2% or more' : R.tom.bucket === 'dn2' ? 'a fall of 2% or more' : 'a move of less than 2% either way'})` : ''}. On about two days in three it closes between ${px2(R.tom.lo68)} and ${px2(R.tom.hi68)}${E ? `, which is ${srs(E.atPrice(R.tom.lo68, 1))} to ${srs(E.atPrice(R.tom.hi68, 1))} on the position after charges` : ''}.`);
  s1.push(`**With the market.** Over the last year the daily moves of ${name} and the NIFTY 50 had a correlation of ${nm(R.mkt.c250)}, and the stock moved on average ${nm(R.mkt.beta)} times as much as the index (beta). On days the NIFTY 50 rose, ${name} rose ${pc(R.mkt.upWith, 0)} of the time.`);
  s1.push(`**Risk.** On about one trading day in twenty the stock falls more than ${pc(R.risk.var95)}${E ? `, a loss of more than ${rs(R.risk.var95 * E.value)} on this position` : ''}; on one day in a hundred more than ${pc(R.risk.var99)}.${E && E.mtf ? ` Because part of the purchase is borrowed, each 1% fall costs ${pc(0.01 * E.value / E.ownMoney)} of the money put in.` : ''}`);
  add({ t: 'sec', title: 'In short' });
  add({ t: 'list', items: s1 });
  para('This report describes what the numbers show and how often similar readings worked in the past. It is not advice to buy, hold or sell, and no reading here can say for certain which way the price will move.', { small: true });

  // ------------------------------------------------------------ The position
  if (E) {
    add({ t: 'sec', title: 'The position', label: 'pos' });
    para(`Table {{tab:pos}} sets out the money in the position at ${when}. Charges follow the rates for delivery trades on NSE: securities transaction tax 0.1% on each side, stamp duty 0.015% on the purchase, exchange and SEBI fees with GST on them, and a depository charge of Rs 15.34 on the sale. Brokerage is taken as zero.${E.mtf ? ` For margin funding the report assumes that ${pc(E.own, 0)} of the purchase was paid from your own money and the rest was funded by the broker at ${pc(E.rate, 2)} a year (${pc(E.rate / 365, 3)} a day); change these on the website if your contract note says otherwise. Pledge charges are not included.` : ''}`, { noindent: true });
    const rows = [
      ['Shares', E.q.toLocaleString('en-IN')], ['Average buy price', px2(E.avg)], ['Price now', `${px2(R.px)} (${sp(R.d1, 2)} on the day)`],
      ['Amount paid for the shares', rs(E.cost)], ['Buying charges (estimated)', rs(E.cb)], ['Value now', rs(E.value)],
      ['Gain or loss on the price', srs(E.gross) + ` (${sp(R.px / E.avg - 1, 2)})`], ['Selling charges at this price', rs(E.sellNow)],
    ];
    if (E.mtf) rows.push(['Your own money in the trade', rs(E.ownMoney)], ['Funded by the broker', rs(E.funded)], ['Margin interest per day', rs(E.perDay)], ['Interest so far', E.buyDate ? `${rs(E.intSoFar)} over ${E.held} day${E.held === 1 ? '' : 's'}` : 'not counted (buy date not given)']);
    rows.push(['**Result if sold now, after all costs**', `**${srs(E.netNow)}**`], ['**Breakeven price today**', `**${px2(E.be0)}** (${sp(R.need0, 2)})`]);
    if (E.mtf) rows.push(['Price where the loss uses up half of your money', px2(E.halfOwn)], ['Price where the loss uses up all of your money', px2(E.allOwn)]);
    add({ t: 'table', label: 'pos', caption: 'The position in money', cols: [{ h: 'Item', w: 0.55 }, { h: 'Amount', a: 'r' }], rows });
    if (E.mtf) para(`With margin funding a fall hurts more than the price change suggests. The broker asks for more money (a margin call) or sells the shares when the loss eats into the margin it needs, so check its rules for this stock: a fall to ${px2(E.halfOwn)} (${sp(E.halfOwn / R.px - 1)} from here) would take away half of the money you put in.`);
  }

  // ------------------------------------------------------------ Breakeven odds
  if (E) {
    add({ t: 'sec', title: 'Breakeven in the next few days', label: 'be' });
    para(`Table {{tab:odds}} answers how likely it is that the price reaches the breakeven price within a given number of trading days. The breakeven rises a little each day${E.mtf ? ' because of the margin interest' : ''}, and the table uses the breakeven of each day. Two estimates are given. **Past cases** looks at every trading day since ${longDate(R.histFrom)} and checks whether the day's high reached the needed rise within the period. **Formula** uses only today's ${R.sigSrc === 'options' ? 'option-implied' : 'recent'} volatility of ${pc(R.iv ? R.iv.iv : R.volA, 0)} a year and assumes no drift up or down. The last two columns give the chance that the price first fell a further 5% or 10% at some point in the period.`, { noindent: true });
    add({ t: 'table', label: 'odds', caption: 'Chance of reaching breakeven', small: true, cols: [{ h: 'Within (trading days)' }, { h: 'Breakeven price', a: 'r' }, { h: 'Rise needed', a: 'r' }, { h: 'Past cases', a: 'r' }, { h: 'Formula', a: 'r' }, { h: 'Typical wait when reached', a: 'r' }, { h: 'Fell 5% on the way', a: 'r' }, { h: 'Fell 10%', a: 'r' }],
      rows: R.odds.map((o) => [String(o.H), px2(o.be), sp(o.need, 2), pc(o.hist, 0), pc(o.formula, 0), o.med != null ? `${o.med} day${o.med === 1 ? '' : 's'}` : '–', pc(o.fall5, 0), pc(o.fall10, 0)]) });
    add({ t: 'fig', label: 'odds', caption: 'Chance of reaching breakeven within each period', chart: { kind: 'bars', cats: R.odds.map((o) => `${o.H} day${o.H > 1 ? 's' : ''}`), ylabel: '%', h: 0.34, series: [{ name: 'Past cases', y: R.odds.map((o) => o.hist * 100), color: 'blue' }, { name: 'Formula', y: R.odds.map((o) => o.formula * 100), color: 'gray' }] } });
    para(`A high that touches the breakeven price during a day counts as reaching it, so a sell order at that price would have had to be waiting. ${o5.fall5 > 0.3 ? `In ${pc(o5.fall5, 0)} of past five-day periods the price also fell 5% or more at some point, so the path to breakeven is often bumpy.` : ''}`);
  }

  // ------------------------------------------------------------ Direction
  add({ t: 'sec', title: 'Where the numbers point', label: 'dir' });
  para(`Table {{tab:read}} lists each reading for ${name} today and which way it points for the next few days. Each reading counts as one point up, one point down or nothing. Together they come to ${R.read.tot > 0 ? '+' : R.read.tot < 0 ? M_ : ''}${Math.abs(R.read.tot)} out of a possible ${R.read.avail} either way, so the readings **${R.read.word}**.`, { noindent: true });
  add({ t: 'table', label: 'read', caption: 'Readings today', small: true, cols: [{ h: 'Reading', w: 0.22 }, { h: 'What the data shows', w: 0.6 }, { h: 'Points', w: 0.14 }],
    rows: R.read.F.map((x) => [x.name, x.txt, `**${arrow(x.s)}**`]),
    total: ['Together', `${R.read.up} up, ${R.read.dn} down, ${R.read.avail - R.read.up - R.read.dn} neither`, R.read.dir > 0 ? 'up' : R.read.dir < 0 ? 'down' : 'mixed'] });
  if (rec.up && rec.mid && rec.dn) {
    para(`**How reliable is this?** The price readings in the table (trend, last 5 days, RSI, against NIFTY, volume and the market) can be worked out for every past day, so we can check what followed them. Table {{tab:rec}} groups the days since ${longDate(rec.from)} by their price score: 2 or more points up, 2 or more points down, or in between. Today's price score is ${rec.now > 0 ? '+' : rec.now < 0 ? M_ : ''}${Math.abs(rec.now)}, so today belongs to the "${{ up: 'points up', mid: 'in between', dn: 'points down' }[rec.nowG]}" group.`);
    const row = (l, g) => [l, g.n.toLocaleString('en-IN'), pc(g.up1, 0), pc(g.up5, 0), sp(g.m1, 2), sp(g.m3, 2), sp(g.m5, 2)];
    add({ t: 'table', label: 'rec', caption: `What followed each price reading on ${name}'s own history`, small: true, cols: [{ h: 'Price reading' }, { h: 'Days', a: 'r' }, { h: 'Higher next day', a: 'r' }, { h: 'Higher after 5 days', a: 'r' }, { h: 'Average next day', a: 'r' }, { h: 'Average 3 days', a: 'r' }, { h: 'Average 5 days', a: 'r' }],
      rows: [row('Points up (+2 or more)', rec.up), row('In between', rec.mid), row('Points down (−2 or less)', rec.dn)], total: row('All days', rec.all) });
    para(rec.useful
      ? `On this stock, days that pointed up were followed by better five-day returns (${sp(rec.up.m5, 2)} on average) than days that pointed down (${sp(rec.dn.m5, 2)}). The difference is real but small, and single trades still went either way.`
      : `On this stock the price readings have not told the next days apart well: days that pointed up averaged ${sp(rec.up.m5, 2)} over five days and days that pointed down ${sp(rec.dn.m5, 2)}. Treat today's reading as a description of the present, not as a forecast.`);
  }
  if (R.news.check) para(`**Does news tone help?** For the whole market, FinZoid has ${R.news.check.n} days of scored headlines. The correlation between a day's average headline tone and the next day's NIFTY 50 move is ${nm(R.news.check.corr)}. After days with positive tone the index rose ${pc(R.news.check.upWhenPos, 0)} of the time, and after days with negative tone ${pc(R.news.check.upWhenNeg, 0)} of the time. News tone describes the mood; on its own it has been a weak guide to the next day.`);

  // ------------------------------------------------------------ Tomorrow and the next weeks
  add({ t: 'sec', title: 'Tomorrow and the weeks ahead', label: 'next' });
  para(`The stock's recent daily swing (volatility, weighted towards the last few weeks) is ${pc(R.volD, 2)} a day, or ${pc(R.volA, 0)} a year${R.iv ? `. Option prices imply ${pc(R.iv.iv, 0)} a year, which is ${pc(R.tom.ivD, 2)} a day` : ''}. From the recent swing, the next close should fall between ${px2(R.tom.lo68)} and ${px2(R.tom.hi68)} on about two days in three, and between ${px2(R.tom.lo95)} and ${px2(R.tom.hi95)} on 19 days in 20. Since ${longDate(R.histFrom)} the stock closed higher on ${pc(R.tom.upAll, 0)} of days.${R.tom.nAfter >= 30 ? ` After the ${R.tom.nAfter} sessions that moved like the last one (${R.tom.bucket === 'up2' ? 'up 2% or more' : R.tom.bucket === 'dn2' ? 'down 2% or more' : 'less than 2% either way'}), the next day was higher ${pc(R.tom.upAfter, 0)} of the time, with an average move of ${sp(R.tom.meanAfter, 2)}.` : ''}`, { noindent: true });
  para(`Table {{tab:out}} shows the spread of outcomes over longer holding periods, from every start since ${longDate(R.histFrom)}. "1 in 10 worse" means that one start in ten ended below this price.${E ? ' The result columns include the charges and margin interest for the period.' : ''}`);
  add({ t: 'table', label: 'out', caption: 'Where the price ended after each holding period, in the past', small: true, cols: [{ h: 'Held for' }, { h: '1 in 10 worse', a: 'r' }, { h: '1 in 4 worse', a: 'r' }, { h: 'Middle', a: 'r' }, { h: '1 in 4 better', a: 'r' }, { h: '1 in 10 better', a: 'r' }, { h: 'Ended higher', a: 'r' }, ...(E ? [{ h: 'At breakeven or better', a: 'r' }] : [])],
    rows: R.outcome.flatMap((o) => {
      const pr = o.qs.map((q) => R.px * (1 + q));
      const r1 = [`${o.H} days`, ...pr.map((p, k) => `${px2(p)} (${sp(o.qs[k], 1)})`), pc(o.up, 0), ...(E ? [pc(o.beHit, 0)] : [])];
      return E ? [r1, ['  result', ...pr.map((p) => srs(E.atPrice(p, o.H))), '', '']] : [r1];
    }) });

  // ------------------------------------------------------------ Scenarios
  if (E) {
    add({ t: 'sec', title: 'What different prices would mean', label: 'scen' });
    const lv = [-0.10, -0.05, -0.02, 0, 0.02, 0.05, 0.10].map((m) => R.px * (1 + m)).concat([E.be0]).sort((a, b) => a - b);
    para(`Table {{tab:scen}} shows the result of selling at a range of prices, today and after five more trading days${E.mtf ? ' (the later column includes five more days of interest)' : ''}.`, { noindent: true });
    add({ t: 'table', label: 'scen', caption: 'Result of selling at different prices', cols: [{ h: 'Sale price' }, { h: 'From now', a: 'r' }, { h: 'Result, sold today', a: 'r' }, { h: 'Result, sold in 5 trading days', a: 'r' }],
      rows: lv.map((p) => [Math.abs(p - E.be0) < 0.005 ? `**${px2(p)} (breakeven)**` : px2(p), sp(p / R.px - 1, 1), srs(E.atPrice(p, 0)), srs(E.atPrice(p, 5))]) });
  }

  // ------------------------------------------------------------ With the market
  add({ t: 'sec', title: 'How it moves with the NIFTY 50', label: 'mkt' });
  const Mk = R.mkt;
  para(`Correlation runs from −1 to +1: at +1 the stock and the index always move the same way, at 0 there is no link. Beta says how far the stock moves for a 1% move in the index. Over the last ${Mk.n} trading days the correlation was ${nm(Mk.c250)} and the beta ${nm(Mk.beta)}, so ${pc(Mk.r2, 0)} of the stock's daily ups and downs went with the market and the rest came from the company itself.${E ? ` For this position, a 1% move in the NIFTY 50 goes with a move of about ${rs(Mk.beta * 0.01 * E.value)} on average.` : ''}`, { noindent: true });
  add({ t: 'table', label: 'mkt', caption: 'Link with the NIFTY 50', cols: [{ h: 'Measure', w: 0.62 }, { h: 'Value', a: 'r' }], rows: [
    ['Correlation, last 60 trading days', nm(Mk.c60)], ['Correlation, last year', nm(Mk.c250)], ['Correlation, last two years', nm(Mk.c500)],
    ['Beta, last year', nm(Mk.beta)], ['Beta, last 60 trading days', nm(Mk.beta60)],
    [`Days the NIFTY 50 rose (${Mk.nUp}): stock also rose`, pc(Mk.upWith, 0)], [`Days the NIFTY 50 fell (${Mk.nDn}): stock also fell`, pc(Mk.dnWith, 0)],
    ['Average stock move on NIFTY up days', sp(Mk.avgOnUp, 2)], ['Average stock move on NIFTY down days', sp(Mk.avgOnDn, 2)]] });
  add({ t: 'table', label: 'rel', caption: `${name} against the NIFTY 50`, cols: [{ h: 'Period' }, { h: name, a: 'r' }, { h: 'NIFTY 50', a: 'r' }, { h: 'Difference', a: 'r' }],
    rows: R.rel.map((x) => [x.l, sp(x.s), sp(x.m), x.m != null ? sp(x.s - x.m) : '–']) });
  add({ t: 'fig', label: 'growth', caption: `Rs 100 put into ${name} and into the NIFTY 50 a year ago`, chart: { kind: 'line', x: R.growth.d, dates: true, ylabel: 'Rs', h: 0.36, series: [{ name, y: R.growth.s, color: 'blue', width: 1.1 }, { name: 'NIFTY 50', y: R.growth.m, color: 'gray', width: 0.8 }] } });
  if (R.mkt.roll.c.length > 10) add({ t: 'fig', label: 'rc', caption: 'Correlation with the NIFTY 50 over each 60-day window', chart: { kind: 'line', x: R.mkt.roll.d, dates: true, ylabel: 'correlation', h: 0.28, series: [{ name: 'Correlation', y: R.mkt.roll.c, color: 'orange', width: 1 }] } });

  // ------------------------------------------------------------ Risk
  add({ t: 'sec', title: 'How much it can move', label: 'risk' });
  const K = R.risk;
  add({ t: 'table', label: 'risk', caption: 'Size of the moves', cols: [{ h: 'Measure', w: 0.55 }, { h: 'Stock', a: 'r' }, ...(E ? [{ h: 'On the position', a: 'r' }] : [])], rows: [
    ['Typical daily swing (recent)', pc(R.volD, 2), ...(E ? [rs(R.volD * E.value)] : [])],
    ['Typical day range, high to low (ATR 14)', `${px2(R.ta.atr)} (${pc(R.ta.atrP, 1)})`, ...(E ? [rs(R.ta.atr * E.q)] : [])],
    ['One-day fall beaten on 1 day in 20', pc(K.var95), ...(E ? [rs(K.var95 * E.value)] : [])],
    ['One-day fall beaten on 1 day in 100', pc(K.var99), ...(E ? [rs(K.var99 * E.value)] : [])],
    ['Five-day fall beaten 1 time in 20', pc(K.var95w), ...(E ? [rs(K.var95w * E.value)] : [])],
    ['Worst fall from a high, last year', pc(K.mdd1y), ...(E ? [''] : [])],
    ['52-week high and low', `${px2(K.hiY)} and ${px2(K.loY)}`, ...(E ? [''] : [])],
    ['Price against the 52-week high', sp(K.fromHi), ...(E ? [''] : [])]] });
  para(`The five worst days of the last year were ${K.worst.map((x) => `${shortDate(x.d)} (${sp(x.s)}, NIFTY ${sp(x.m)})`).join(', ')}. The best three were ${K.best.map((x) => `${shortDate(x.d)} (${sp(x.s)})`).join(', ')}.`, { noindent: true });

  // ------------------------------------------------------------ Flows
  add({ t: 'sec', title: 'Buying, selling and futures', label: 'flow' });
  const fl = [];
  if (R.deliv && R.deliv.last) fl.push(['Delivery on the last session', `${R.deliv.last.p.toFixed(1)}% (20-day average ${R.deliv.avg20 != null ? R.deliv.avg20.toFixed(1) + '%' : '–'})`], ['Delivery on up days and on down days, 20 sessions', `${R.deliv.upD != null ? R.deliv.upD.toFixed(1) + '%' : '–'} and ${R.deliv.dnD != null ? R.deliv.dnD.toFixed(1) + '%' : '–'}`]);
  if (R.press) fl.push(['Volume on up days ÷ volume on down days, 20 sessions', R.press.ratio != null ? nm(R.press.ratio) + '×' : '–'], ['Where the closes sat in the day\'s range (−1 low, +1 high)', nm(R.press.clv)]);
  if (R.ta.vr != null) fl.push(['Volume on the last session against its 20-day average', nm(R.ta.vr) + '×']);
  if (R.liq) fl.push(['Average value traded per day, last 60 sessions', `Rs ${nm(R.liq.adv, 0)} crore${R.liq.sharesDay ? ` (about ${Math.round(R.liq.sharesDay).toLocaleString('en-IN')} shares)` : ''}`]);
  if (R.iv) fl.push(['Volatility priced in options', `${pc(R.iv.iv, 1)} a year; rank ${R.iv.rank != null ? Math.round(R.iv.rank) : '–'} of 100 over the past year`]);
  if (R.fo) fl.push(['Futures over the share price', sp(R.fo.basis, 2)], ['Open futures positions, last 5 sessions', `${sp(R.fo.oi5, 1)} (futures price ${sp(R.fo.p5, 1)})`]);
  para('Delivery is the share of traded shares that buyers took into their demat accounts instead of selling the same day. High delivery on a rising day points to real buying; on a falling day, to real selling. The live order book (pending buy and sell orders) is not published for free and changes in seconds, so this report uses what actually traded.', { noindent: true });
  if (fl.length) add({ t: 'table', label: 'flow', caption: 'Trading readings', cols: [{ h: 'Reading', w: 0.6 }, { h: 'Value', a: 'r' }], rows: fl });
  if (R.fo) {
    add({ t: 'table', label: 'fo', caption: `${id} futures, last sessions`, small: true, cols: [{ h: 'Session' }, { h: 'Futures close', a: 'r' }, { h: 'Price change', a: 'r' }, { h: 'Open positions', a: 'r' }, { h: 'Change', a: 'r' }, { h: 'Reading' }],
      rows: R.fo.out.map((x) => [shortDate(x.d), nm(x.f), sp(x.dp, 2), Math.round(x.oi).toLocaleString('en-IN'), sp(x.doi, 1), x.lab]) });
    para('Rising price with rising open positions is a long build-up (new buyers); falling price with rising positions is a short build-up (new sellers); rising price with falling positions is short covering; falling price with falling positions is long unwinding.', { small: true });
  }

  // ------------------------------------------------------------ Levels
  add({ t: 'sec', title: 'Price levels', label: 'lev' });
  para(`Traders watch these prices: recent highs and lows, the moving averages, and pivot points worked out from the last session's high, low and close. Levels within one typical day range (${pc(R.ta.atrP, 1)}) of the price are marked in bold.`, { noindent: true });
  add({ t: 'table', label: 'lev', caption: 'Levels above and below the price', cols: [{ h: 'Level' }, { h: 'Price', a: 'r' }, { h: 'From now', a: 'r' }],
    rows: R.levels.map((x) => { const b = Math.abs(x.d) < R.ta.atrP; return [b ? `**${x.l}**` : x.l, px2(x.v), sp(x.d, 1)]; }) });

  // ------------------------------------------------------------ News
  add({ t: 'sec', title: 'News and sentiment', label: 'news' });
  const Nw = R.news;
  para(`Each headline is scored from −1 (negative) to +1 (positive) by FinBERT, a language model trained on financial text, with a word list as a check. ${Nw.n30 ? `In the last 30 days ${Nw.n30} headline${Nw.n30 > 1 ? 's' : ''} named ${name}, with an average tone of ${tone(Nw.tone30)}${Nw.n7 ? `; the ${Nw.n7} from the last week average ${tone(Nw.tone7)}` : ''}.` : `No headline in FinZoid's news feeds named ${name} in the last 30 days.`}${Nw.sector ? ` Recent ${Nw.sector.name.toLowerCase()} sector headlines average ${tone(Nw.sector.tone)} (${Nw.sector.n} headlines).` : ''}${Nw.market ? ` Market headlines from ${shortDate(Nw.market.from)} to ${shortDate(Nw.market.to)} average ${tone(Nw.market.tone)}.` : ''}`, { noindent: true });
  if (Nw.items.length) add({ t: 'table', label: 'nw', caption: `Headlines naming ${name}`, small: true, cols: [{ h: 'Date' }, { h: 'Source' }, { h: 'Tone', a: 'r' }, { h: 'Headline', w: 0.6 }],
    rows: Nw.items.map((x) => [shortDate(String(x.time).slice(0, 10)), cut(x.source || '', 16), tone(+x.s), cut(x.title, 140)]) });

  // ------------------------------------------------------------ Company and dividends
  add({ t: 'sec', title: 'Company, results and dividends', label: 'co' });
  const f = R.f;
  if (f) {
    add({ t: 'table', label: 'co', caption: 'Company figures (Yahoo Finance)', cols: [{ h: 'Figure', w: 0.5 }, { h: 'Value', a: 'r' }], rows: [
      ['Industry', f.ind || R.sector], ['Market value', f.mcap ? `Rs ${Math.round(f.mcap).toLocaleString('en-IN')} crore` : '–'], ['Price to earnings, last 12 months', f.pe ? nm(f.pe, 1) : '–'], ['Price to earnings, next 12 months', f.fpe ? nm(f.fpe, 1) : '–'],
      ['Price to book value', f.pb ? nm(f.pb) : '–'], ['Return on equity', pc(f.roe)], ['Debt to equity', f.de != null ? nm(f.de) : '–'], ['Revenue growth, year on year', sp(f.revg)], ['Profit growth, year on year', sp(f.epsg)], ['Dividend yield', pc(f.dy, 2)],
      ['Next results', R.results ? `${longDate(R.results.d)}${R.results.est ? ' (estimated)' : ''}` : '–']] });
  } else para(`Yahoo Finance has no company figures for ${name} in FinZoid's data, so valuation ratios and the results date are not shown.`, { noindent: true });
  if (R.results && R.results.days >= 0 && R.results.days <= 21) para(`Results are ${R.results.est ? 'expected' : 'due'} in ${R.results.days} days. Prices often move more than usual around results, in either direction.`);
  if (R.nextEx) para(`The stock goes ex-dividend on ${longDate(R.nextEx.d)}${R.nextEx.amt ? ` (Rs ${nm(R.nextEx.amt)} a share)` : ''}. On that day the price usually opens lower by about the dividend, which shareholders on the record date receive in cash.`);
  if (R.divs.length) add({ t: 'table', label: 'div', caption: 'Recent dividends, from the gap between plain and dividend-adjusted closes', cols: [{ h: 'Ex-date' }, { h: 'Dividend a share', a: 'r' }, { h: 'Yield', a: 'r' }, { h: 'Close vs day before', a: 'r' }],
    rows: R.divs.map((x) => [shortDate(x.d), px2(x.amt), pc(x.amt / x.prev, 2), sp(x.close / x.prev - 1, 2)]) });

  // ------------------------------------------------------------ The choice
  if (E) {
    add({ t: 'sec', title: 'Weighing the choice', label: 'choice' });
    const o10 = R.odds.find((x) => x.H === 10), out20 = R.outcome.find((x) => x.H === 20);
    add({ t: 'list', items: [
      `**Selling now** fixes the result at ${srs(E.netNow)} and ends the risk${E.mtf ? ' and the interest' : ''}.`,
      `**Keeping for up to 5 trading days.** Breakeven was reached within 5 days in ${pc(o5.hist, 0)} of past cases (formula ${pc(o5.formula, 0)}). In the middle of past five-day outcomes the price ended at ${px2(R.px * (1 + out5.qs[2]))}, a result of ${srs(E.atPrice(R.px * (1 + out5.qs[2]), 5))}; one time in ten it ended at or below ${px2(R.px * (1 + out5.qs[0]))}, a result of ${srs(E.atPrice(R.px * (1 + out5.qs[0]), 5))}.${E.mtf ? ` Interest for the five days is about ${rs(E.perDay * 7)}.` : ''}`,
      `**Keeping for up to 10 or 20 trading days.** Breakeven was reached within 10 days in ${pc(o10.hist, 0)} of past cases and within 20 in ${pc(o20.hist, 0)}; over 20 days one time in ten the price ended at or below ${px2(R.px * (1 + out20.qs[0]))}.${E.mtf ? ` Twenty days of interest is about ${rs(E.perDay * 28)}.` : ''}`,
      `**The readings today ${R.read.word}** (${R.read.up} up, ${R.read.dn} down). ${rec.useful ? 'On this stock such readings have had a small edge in the past.' : 'On this stock such readings have not had a clear edge in the past.'}`,
      `**Things that could move the price sharply:** ${[R.results && R.results.days >= 0 && R.results.days <= 21 ? `results ${R.results.est ? 'expected ' : ''}on ${shortDate(R.results.d)}` : null, R.nextEx ? `the ex-dividend date on ${shortDate(R.nextEx.d)}` : null, R.iv && R.iv.rank >= 70 ? `option traders pricing unusually large moves (rank ${Math.round(R.iv.rank)})` : null, `a market fall, which on past days took the stock down ${pc(-Mk.avgOnDn, 1)} on an average NIFTY down day`].filter(Boolean).join('; ')}.`,
    ] });
    para('Which choice is right depends on how much loss you can accept, how long you can wait and what else the money is needed for. This report does not make that choice.', { small: true });
  }

  // ------------------------------------------------------------ Notes
  add({ t: 'sec', title: 'Please note' });
  para(`Prices are NSE prices from Yahoo Finance, adjusted for splits, bonuses and dividends for the history. ${R.live && R.live.open ? `The last price is a delayed price taken at ${R.live.label}, before the close. ` : ''}Delivery figures and futures data come from NSE's daily files; news from public news feeds. Past cases use the stock's history since ${longDate(R.histFrom)}; markets change and the next days may not look like the past. All charges are estimates. This report is for information only and is not investment advice: FinZoid is not registered with SEBI as an investment adviser or research analyst.`, { noindent: true });
  add({ t: 'sub', title: 'Words used in this report' });
  add({ t: 'defs', items: [
    ['Breakeven price', 'The sale price at which the money received, after selling charges, pays back the purchase, the buying charges and any margin interest.'],
    ['MTF (margin trading facility)', 'The broker pays part of the purchase and charges daily interest on that part until the shares are sold or fully paid for.'],
    ['Moving average', 'The average closing price of the last 20, 50 or 200 trading days. A price above its averages is in a rising trend.'],
    ['RSI', 'Relative strength index: from 0 to 100, how strongly the price rose against how strongly it fell over the last 14 days.'],
    ['Volatility', 'How far the price typically moves in a day or a year, as a percentage.'],
    ['Correlation and beta', 'How closely the stock moves with the NIFTY 50, and how far it moves for each 1% move of the index.'],
    ['Delivery', 'The part of the day\'s traded shares that buyers kept instead of selling the same day.'],
    ['Open positions (open interest)', 'The number of futures contracts that are still open at the end of the day.'],
  ] });
  para('FinZoid by Sumukha', { noindent: true, small: true });

  const num = {}; let nt = 0, nf = 0, ns = 0;
  for (const b of B) {
    if (b.t === 'table') { b.n = ++nt; if (b.label) num['tab:' + b.label] = nt; }
    if (b.t === 'fig') { b.n = ++nf; if (b.label) num['fig:' + b.label] = nf; }
    if (b.t === 'sec') { b.n = ++ns; num['sec:' + (b.label || b.title.toLowerCase().split(' ')[0])] = ns; }
  }
  const fill = (t) => (typeof t === 'string' ? t.replace(/\{\{(\w+:\w+)\}\}/g, (_, k) => String(num[k] ?? '?')) : t);
  for (const b of B) { if (b.text) b.text = fill(b.text); if (b.items) b.items = b.items.map((x) => (Array.isArray(x) ? x.map(fill) : fill(x))); }
  return { blocks: B, meta: { title: E ? 'Stock Position Report' : 'Stock Report', kind: E ? 'Stock Position Report' : 'Stock Report', date: R.date } };
}
