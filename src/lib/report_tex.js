// Writes the report blocks (report_doc.js) as a LaTeX article: booktabs and longtable tables, pgfplots figures.
// Compiles with pdfLaTeX, XeLaTeX, LuaLaTeX or Tectonic (for example on Overleaf).

const UNI = { '\u2212': '\\textminus{}', '\u2013': '--', '\u2014': '---', '\u2026': '\\ldots{}', '\u00b7': '\\textperiodcentered{}', '\u00d7': '\\texttimes{}', '\u00b2': '\\textsuperscript{2}',
  '\u2264': '$\\leq$', '\u2265': '$\\geq$', '\u03bb': '$\\lambda$', '\u2022': '\\textbullet{}', '\u2018': '`', '\u2019': "'", '\u201c': '``', '\u201d': "''", '\u00a0': '~' };
function esc(s) {
  return String(s ?? '').replace(/[\\&%$#_{}~^]/g, (c) => ({ '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' }[c] || '\\' + c))
    .replace(/[\u2212\u2013\u2014\u2026\u00b7\u00d7\u00b2\u2264\u2265\u03bb\u2022\u2018\u2019\u201c\u201d\u00a0]/g, (c) => UNI[c]);
}
// **bold** markup to \textbf
const tx = (s) => String(s ?? '').split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? `\\textbf{${esc(p)}}` : esc(p))).join('');
const num = (v) => (Number.isFinite(v) ? (Math.abs(v) < 1e-4 ? '0' : v.toFixed(Math.abs(v) >= 100 ? 1 : 3)) : 'nan');
import { FZMARK_TEX } from './brand_tex.js';
const COL = { blue: 'fzblue', red: 'fzred', gray: 'fzgray', green: 'fzgreen', orange: 'fzorange' };

export function renderTeX(doc) {
  const o = [];
  const date = doc.meta.date;
  o.push(`% FinZoid by Sumukha: portfolio report, data to ${date}
% Made by Sumukha K Nayak. Compile with pdflatex, xelatex, lualatex or tectonic (Overleaf works).
\\documentclass[11pt,a4paper]{article}
\\usepackage[T1]{fontenc}
\\usepackage{lmodern}
\\usepackage{textcomp}
\\usepackage[margin=2.54cm,headheight=14pt]{geometry}
\\usepackage{microtype}
\\usepackage{booktabs,longtable,array,needspace}
\\usepackage{xcolor}
\\usepackage{enumitem}
\\usepackage{fancyhdr}
\\usepackage{pgfplots}
\\pgfplotsset{compat=1.16}
\\usepgfplotslibrary{fillbetween}
\\usepackage[hidelinks,pdftitle={FinZoid by Sumukha: ${doc.meta.kind || 'Portfolio Report'}, ${date}},pdfauthor={Sumukha K Nayak},pdfcreator={FinZoid by Sumukha}]{hyperref}
\\definecolor{fzblue}{rgb}{0.08,0.24,0.55}\\definecolor{fzred}{rgb}{0.70,0.12,0.12}\\definecolor{fzgray}{rgb}{0.45,0.45,0.45}
\\definecolor{fzgreen}{rgb}{0.10,0.45,0.22}\\definecolor{fzorange}{rgb}{0.80,0.42,0.05}
${FZMARK_TEX}\\pgfplotsset{every axis/.append style={font=\\footnotesize, tick align=inside, legend style={font=\\footnotesize, draw=black, line width=0.3pt, legend cell align=left}, legend pos=north west,
  scaled y ticks=false, yticklabel style={/pgf/number format/fixed, /pgf/number format/1000 sep={,}}}}
\\pagestyle{fancy}\\fancyhf{}
\\fancyhead[L]{\\raisebox{-0.2em}{\\fzmark{0.0155}}\\hspace{0.45em}\\small\\itshape FinZoid by Sumukha \\textperiodcentered{} ${doc.meta.kind || 'Portfolio Report'}}\\fancyhead[R]{\\small\\itshape ${date}}
\\fancyfoot[L]{\\footnotesize\\itshape\\color{darkgray}FinZoid by Sumukha}\\fancyfoot[C]{\\thepage}\\fancyfoot[R]{\\footnotesize\\itshape\\color{darkgray}Made by Sumukha K Nayak}
\\renewcommand{\\headrulewidth}{0.4pt}
\\fancypagestyle{plain}{\\fancyhf{}\\renewcommand{\\headrulewidth}{0pt}\\fancyfoot[L]{\\footnotesize\\itshape\\color{darkgray}FinZoid by Sumukha}\\fancyfoot[C]{\\thepage}\\fancyfoot[R]{\\footnotesize\\itshape\\color{darkgray}Made by Sumukha K Nayak}}
\\setlength{\\LTpre}{6pt}\\setlength{\\LTpost}{10pt}
`);
  let app = false;
  for (const b of doc.blocks) {
    if (b.t === 'title') {
      o.push(`\\title{\\fzmark{0.105}\\\\[10pt]{\\fontsize{28}{34}\\selectfont\\bfseries ${esc(b.brand)}}\\\\[12pt]{\\LARGE ${esc(b.title)}}\\\\[2pt]\\rule{6.3cm}{0.5pt}}\n\\author{${esc(b.author)}}\n\\date{${esc(b.date)}}\n\\begin{document}\n\\maketitle\\thispagestyle{plain}\n`);
    } else if (b.t === 'abstract') o.push(`\\begin{abstract}\n${tx(b.text)}\n\\end{abstract}\n`);
    else if (b.t === 'appendix') { app = true; o.push('\\appendix\n'); }
    else if (b.t === 'sec') o.push(`\n\\section{${tx(b.title)}}\n`);
    else if (b.t === 'sub') o.push(`\n\\subsection{${tx(b.title)}}\n`);
    else if (b.t === 'p') o.push(`${b.noindent ? '\\noindent ' : ''}${b.small ? '{\\small ' : ''}${tx(b.text)}${b.small ? '}' : ''}\n`);
    else if (b.t === 'list') o.push(`\\begin{itemize}[itemsep=1pt,topsep=3pt]\n${b.items.map((x) => `  \\item ${tx(x)}`).join('\n')}\n\\end{itemize}\n`);
    else if (b.t === 'defs') o.push(`\\begin{description}[font=\\normalfont\\bfseries,itemsep=0pt,leftmargin=1.2em]\n${b.items.map(([t, d]) => `  \\item[${esc(t)}.] ${tx(d)}`).join('\n')}\n\\end{description}\n`);
    else if (b.t === 'table') o.push(table(b));
    else if (b.t === 'fig') o.push(figure(b));
  }
  void app;
  o.push('\n\\end{document}\n');
  return o.join('\n');
}

function table(b) {
  const n = b.cols.length;
  const size = n >= 9 ? '\\scriptsize' : b.small ? '\\footnotesize' : '\\small';
  const spec = b.cols.map((c) => ({ ...c, w: c.tw ?? c.w })).map((c) => (c.w ? `>{\\${c.a === 'r' ? 'raggedleft' : 'raggedright'}\\arraybackslash}p{${(c.w * 0.84).toFixed(2)}\\linewidth}` : c.a === 'r' ? 'r' : 'l')).join('');
  const row = (r, bold) => r.map((c) => (bold ? `\\textbf{${tx(c)}}` : tx(c))).join(' & ') + ' \\\\';
  const head = row(b.cols.map((c) => c.h));
  const groups = new Set(b.groups || []);
  const keep = Math.min(b.rows.length + (b.after ? b.after.length : 0) + 6, 22);
  const L = [`\\needspace{${keep}\\baselineskip}`, `\\begingroup${size}\\setlength{\\tabcolsep}{${n >= 10 ? 2.8 : n >= 9 ? 3.5 : n >= 8 ? 4 : 5}pt}`, `\\begin{longtable}{${spec}}`,
    `\\caption{${tx(b.caption)}}\\\\`, '\\toprule', head, '\\midrule', '\\endfirsthead',
    `\\caption[]{${tx(b.caption)} (continued)}\\\\`, '\\toprule', head, '\\midrule', '\\endhead',
    `\\midrule\\multicolumn{${n}}{r}{\\itshape continued on the next page}\\\\`, '\\endfoot', '\\bottomrule', '\\endlastfoot'];
  b.rows.forEach((r, i) => { if (groups.has(i)) L.push('\\midrule[0.3pt]'); L.push(row(r)); });
  if (b.total) { L.push('\\midrule'); L.push(row(b.total, true)); }
  if (b.after) { L.push('\\midrule'); b.after.forEach((r) => L.push(row(r))); }
  L.push('\\end{longtable}', '\\endgroup', '');
  return L.join('\n');
}

function figure(b) {
  const C = b.chart;
  const h = ((C.h || 0.4) * 0.92 * 16).toFixed(1); // in cm, about the PDF proportions on a 16 cm wide text block
  const n = C.kind === 'bars' ? C.cats.length : C.x.length;
  const step = Math.max(1, Math.ceil(n / 220));
  const idx = []; for (let i = 0; i < n; i += step) idx.push(i); if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
  const opts = [`width=0.95\\linewidth`, `height=${h}cm`, `xmin=${C.kind === 'bars' ? 0.4 : 0}`, `xmax=${C.kind === 'bars' ? n + 0.6 : n - 1}`];
  if (C.ylabel) opts.push(`ylabel={${esc(C.ylabel)}}`);
  if (C.xlabel) opts.push(`xlabel={${esc(C.xlabel)}}`);
  const L = ['\\begin{figure}[tbp]', '\\centering', '\\begin{tikzpicture}'];
  if (C.kind === 'bars') {
    opts.push('ybar', `bar width=${Math.max(3, Math.min(14, 120 / (n * C.series.length))).toFixed(1)}pt`, `xtick={${C.cats.map((_, i) => i + 1).join(',')}}`, `xticklabels={${C.cats.map((c) => `{${esc(c.length > 14 ? c.slice(0, 13) + '…' : c)}}`).join(',')}}`,
      n > 6 ? 'x tick label style={rotate=35,anchor=east,font=\\scriptsize}' : '', 'legend pos=north east', 'ymin=0', 'enlarge x limits=false');
    L.push(`\\begin{axis}[${opts.filter(Boolean).join(', ')}]`);
    for (const s of C.series) L.push(`\\addplot[fill=${COL[s.color] || 'fzgray'}, draw=none] coordinates {${s.y.map((v, i) => `(${i + 1},${num(v)})`).join(' ')}};`, `\\addlegendentry{${esc(s.name)}}`);
  } else {
    if (C.dates) {
      const D = C.x, y0 = +D[0].slice(0, 4), y1 = +D[n - 1].slice(0, 4), marks = [];
      const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      if (y1 - y0 >= 2) { const every = Math.ceil((y1 - y0 + 1) / 8); D.forEach((d, i) => { if (i > 0 && d.slice(0, 4) !== D[i - 1].slice(0, 4) && (+d.slice(0, 4) - y0) % every === 0) marks.push([i, d.slice(0, 4)]); }); }
      else D.forEach((d, i) => { if (i > 0 && d.slice(5, 7) !== D[i - 1].slice(5, 7) && (+d.slice(5, 7) - 1) % 3 === 0) marks.push([i, `${MN[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`]); });
      opts.push(`xtick={${marks.map((m) => m[0]).join(',')}}`, `xticklabels={${marks.map((m) => m[1]).join(',')}}`);
    } else opts.push(`xtick={${C.x.filter((v) => v % 3 === 0).join(',')}}`);
    L.push(`\\begin{axis}[${opts.join(', ')}]`);
    const xs = (i) => (C.dates ? i : C.x[i]);
    (C.bands || []).forEach(([lo, hi, shade], k) => {
      const g = Math.round((1 - shade) * 100);
      L.push(`\\addplot[draw=none, name path=lo${k}, forget plot] coordinates {${idx.map((i) => `(${xs(i)},${num(lo[i])})`).join(' ')}};`,
        `\\addplot[draw=none, name path=hi${k}, forget plot] coordinates {${idx.map((i) => `(${xs(i)},${num(hi[i])})`).join(' ')}};`,
        `\\addplot[black!${g}, forget plot] fill between[of=lo${k} and hi${k}];`);
    });
    for (const s of C.series) {
      const pts = idx.filter((i) => Number.isFinite(s.y[i])).map((i) => `(${xs(i)},${num(s.y[i])})`).join(' ');
      if (s.fill) L.push(`\\addplot[draw=${COL[s.color]}, line width=${s.width || 1}pt, fill=${COL[s.color]}!15] coordinates {${pts}} \\closedcycle;`);
      else L.push(`\\addplot[${COL[s.color] || 'black'}, line width=${s.width || 1}pt${s.dash ? ', dashed' : ''}, mark=none] coordinates {${pts}};`);
      L.push(C.series.length > 1 ? `\\addlegendentry{${esc(s.name)}}` : '');
    }
  }
  L.push('\\end{axis}', '\\end{tikzpicture}', `\\caption{${tx(b.caption)}}`, '\\end{figure}', '');
  return L.filter((x) => x !== '').join('\n') + '\n';
}
