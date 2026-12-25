# Writes every FinZoid logo file: SVGs for the website, icons for the browser and the apps, the share image,
# the TikZ version of the mark for the LaTeX report, and a HD set for Sumukha outside the repo.
# Run from the repo root:  python -X utf8 assets/brand/make_brand.py "<folder for the HD set>"
# then:                    node assets/brand/render.mjs assets/brand/_jobs.json
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from logo_shapes import (mark, placed, wordmark, sub, svg, text_paths, BOX, BG_DARK, BG_LIGHT,
                         TOPBAR, STEM, MIDBAR, ZBAR, HOOK, ARROW, FOLD_TL, FOLD_MID, FOLD_ARROW, FOLD_ZEND)

ROOT = Path(__file__).resolve().parents[2]
PUB, BR, AS = ROOT / 'public', ROOT / 'public' / 'brand', ROOT / 'assets'
HD = Path(sys.argv[1]) if len(sys.argv) > 1 else None
BR.mkdir(exist_ok=True)
jobs = []          # [svg file, png file, width, height]

def write(path, s):
    path.parent.mkdir(parents=True, exist_ok=True); path.write_text(s, encoding='utf-8'); return path

def png(svgp, out, w, h): jobs.append([str(svgp), str(out), int(w), int(h)])

MW = (BOX[2] - BOX[0]) / (BOX[3] - BOX[1])      # mark width / height

def mark_svg(theme, uid):
    H = 1000; d, m, mw = placed(theme, 0, 0, H, uid)
    return svg(round(mw), H, m, None, d), round(mw), H

def stacked(theme, bg, uid):
    W, H = 1400, 1100
    d, m, mw = placed(theme, (W - 600 * MW) / 2, 110, 600, uid)
    wm, ww = wordmark(theme, 0, 0, 200); wm, ww = wordmark(theme, (W - ww) / 2, 930, 200)
    sb, sw = sub(theme, 0, 0, 44); sb, sw = sub(theme, (W - sw) / 2, 1010, 44)
    return svg(W, H, m + wm + sb, bg, d), W, H

def horizontal(theme, bg, uid):
    d, m, mw = placed(theme, 30, 30, 240, uid)
    wm, ww = wordmark(theme, 30 + mw + 40, 190, 150)
    sb, sw = sub(theme, 30 + mw + 46, 262, 36)
    W = int(30 + mw + 46 + max(ww, sw) + 40); H = 300
    return svg(W, H, m + wm + sb, bg, d), W, H

def square(theme, bg, size, mark_h, uid, rx=0, border=False):
    d, m, mw = placed(theme, (size - mark_h * MW) / 2, (size - mark_h) / 2, mark_h, uid)
    t = ''
    if bg: t = f'<rect width="{size}" height="{size}" rx="{rx}" fill="{bg}"/>'
    if border: t += f'<rect x="1" y="1" width="{size - 2}" height="{size - 2}" rx="{rx - 1}" fill="none" stroke="#E3E6EC" stroke-width="2"/>'
    return svg(size, size, t + m, None, d)

# ---------------------------------------------------------------- website files (public/brand and public)
files = {}
for th in ('dark', 'light'):
    s, w, h = horizontal(th, None, 'h' + th); files[f'logo-horizontal-{th}'] = (write(BR / f'logo-horizontal-{th}.svg', s), w, h)
    s, w, h = stacked(th, None, 's' + th); files[f'logo-stacked-{th}'] = (write(BR / f'logo-stacked-{th}.svg', s), w, h)
    s, w, h = mark_svg(th, 'k' + th); files[f'mark-{th}'] = (write(BR / f'mark-{th}.svg', s), w, h)
png(files['mark-light'][0], BR / 'mark-light-600.png', 600 * MW, 600)          # embedded in the PDF reports

fav = write(PUB / 'favicon.svg', square('dark', BG_DARK, 512, 300, 'fv', rx=112))
t512 = write(BR / 'icon-tile.svg', square('dark', BG_DARK, 512, 300, 't5', rx=112))
png(t512, PUB / 'icon-512.png', 512, 512); png(t512, PUB / 'icon-192.png', 192, 192)
mask = write(BR / 'icon-maskable.svg', square('dark', BG_DARK, 512, 250, 'mk'))       # mark inside the 80% safe circle
png(mask, PUB / 'icon-maskable-512.png', 512, 512)
apple = write(BR / 'icon-apple.svg', square('dark', BG_DARK, 180, 100, 'ap'))         # iOS rounds the corners itself
png(apple, PUB / 'apple-touch-icon.png', 180, 180)

# share image shown when a link is posted (1200 x 630)
SEG = 'C:/Windows/Fonts/segoeui.ttf'
d, m, mw = placed('dark', 0, 0, 1, 'og')
s, w, h = horizontal('dark', None, 'og')
inner = s[s.index('>') + 1: s.rindex('</svg>')]
k = 900 / w
tag, tw = text_paths('Volatility · Credit risk · Market risk · Valuation · Portfolio analysis · Free NSE data', 30, 0, 0, SEG, ['#C3C9D4'] * 200)
tag, tw = text_paths('Volatility · Credit risk · Market risk · Valuation · Portfolio analysis · Free NSE data', 30, (1200 - tw) / 2, 545, SEG, ['#C3C9D4'] * 200)
grid = ''.join(f'<line x1="0" y1="{60 + i * 50}" x2="1200" y2="{60 + i * 50}" stroke="#12161d" stroke-width="1"/>' for i in range(12))
og = write(BR / 'og-image.svg', f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630"><rect width="1200" height="630" fill="{BG_DARK}"/>{grid}'
           f'<g transform="translate({(1200 - 900) / 2:.1f},110) scale({k:.5f})">{inner}</g>{tag}</svg>')
png(og, PUB / 'og-image.png', 1200, 630)

# ---------------------------------------------------------------- app icon and splash sources (assets/, used by capacitor-assets)
io = write(BR / 'app-icon.svg', square('dark', BG_DARK, 1024, 600, 'ai'))
png(io, AS / 'icon-only.png', 1024, 1024)
fg = write(BR / 'app-foreground.svg', square('dark', None, 1024, 500, 'af'))
png(fg, AS / 'icon-foreground.png', 1024, 1024)
bgs = write(BR / 'app-background.svg', svg(1024, 1024, '', BG_DARK)); png(bgs, AS / 'icon-background.png', 1024, 1024)
s, w, h = stacked('dark', None, 'sp')
inner = s[s.index('>') + 1: s.rindex('</svg>')]
sp = write(BR / 'splash.svg', f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732" width="2732" height="2732"><rect width="2732" height="2732" fill="{BG_DARK}"/>'
           f'<g transform="translate({(2732 - 1500) / 2},{(2732 - 1500 * h / w) / 2:.1f}) scale({1500 / w:.5f})">{inner}</g></svg>')
png(sp, AS / 'splash.png', 2732, 2732); png(sp, AS / 'splash-dark.png', 2732, 2732)

# ---------------------------------------------------------------- TikZ version of the mark for the LaTeX report (flat tones, white page)
C = {'fzBL': '3C91F2', 'fzBD': '2468D4', 'fzBF': '17489F', 'fzOL': 'FAA32C', 'fzOD': 'D9790A', 'fzOF': 'A65400'}
P = lambda p: '--'.join(f'({x - BOX[0]},{y - BOX[1]})' for x, y in p) + '--cycle'
R = lambda x0, y0, x1, y1: f'({x0 - BOX[0]},{y0 - BOX[1]}) rectangle ({x1 - BOX[0]},{y1 - BOX[1]})'
t = []
for poly, split in ((TOPBAR, 487), (MIDBAR, 692), (ZBAR, 944)):
    t.append(f'\\fill[fzBD] {P(poly)};\\begin{{scope}}\\clip {P(poly)};\\fill[fzBL] {R(700, 0, 1600, split)};\\end{{scope}}')
t.append(f'\\fill[fzBD] {P(STEM)};\\begin{{scope}}\\clip {P(STEM)};\\fill[fzBL] {R(700, 0, 853, 1100)};\\end{{scope}}')
t.append(f'\\fill[fzBD] {P(HOOK)};\\begin{{scope}}\\clip {P(HOOK)};\\fill[fzBL] {P([(1250, 785), (1328, 708), (1381, 800), (1300, 860)])};\\end{{scope}}')
t.append(f'\\fill[fzBF] {P(FOLD_TL)};\\fill[fzBL] {P(FOLD_MID)};\\fill[fzBL] {P(FOLD_ZEND)};')
t.append(f'\\fill[fzOD] {P(ARROW)};\\begin{{scope}}\\clip {P(ARROW)};\\fill[fzOL] {P([(0, 0), (1886, 0), (0, 1886)])};\\end{{scope}}')
t.append(f'\\fill[fzOF] {P(FOLD_ARROW)};')
tex = ''.join(f'\\definecolor{{{k}}}{{HTML}}{{{v}}}' for k, v in C.items()) + '\n'
tex += '\\newcommand{\\fzmark}[1]{\\begin{tikzpicture}[x=#1pt,y=-#1pt]' + ''.join(t) + '\\end{tikzpicture}}\n'
write(ROOT / 'src' / 'lib' / 'brand_tex.js',
      '// The FinZoid mark drawn in TikZ for the LaTeX report. Written by assets/brand/make_brand.py, do not edit by hand.\n'
      '// \\fzmark{s}: s is points per unit; the mark is 790 x 695 units.\n'
      f'export const FZMARK_TEX = {json.dumps(tex)};\n')

# ---------------------------------------------------------------- HD set for Sumukha
if HD:
    for th, bg in (('dark', BG_DARK), ('light', BG_LIGHT)):
        for kind, fn, sc in (('stacked', stacked, 3), ('horizontal', horizontal, 4)):
            for b, tag_ in ((bg, ''), (None, '-transparent')):
                s, w, h = fn(th, b, f'x{kind[0]}{th}{tag_}')
                p = write(HD / 'SVG (sharp at any size)' / f'FinZoid logo {kind} {th}{tag_}.svg', s)
                png(p, HD / f'FinZoid logo {kind} {th}{tag_}.png', w * sc, h * sc)
        s, w, h = mark_svg(th, 'xm' + th)
        p = write(HD / 'SVG (sharp at any size)' / f'FinZoid mark {th} transparent.svg', s)
        png(p, HD / f'FinZoid mark {th} transparent.png', 2048 * MW, 2048)
        p = write(HD / 'SVG (sharp at any size)' / f'FinZoid app icon {th}.svg', square(th, bg, 512, 300, 'xi' + th, rx=112, border=th == 'light'))
        png(p, HD / f'FinZoid app icon {th}.png', 1024, 1024)
    p = write(HD / 'SVG (sharp at any size)' / 'FinZoid square profile picture.svg', square('dark', BG_DARK, 1024, 560, 'xpp'))
    png(p, HD / 'FinZoid square profile picture (Telegram, GitHub, LinkedIn).png', 1024, 1024)
    png(og, HD / 'FinZoid share image 1200x630.png', 1200, 630)

(Path(__file__).parent / '_jobs.json').write_text(json.dumps(jobs), encoding='utf-8')
print(len(jobs), 'images to render')
