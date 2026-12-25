# FinZoid logo shapes. Sumukha's own design, traced from the original PNG (same shapes, coordinates in the original 2304x1728 image),
# recoloured for the website: F and Z in the site blue, arrow in the site orange, purple piece made blue,
# two flat tones per face instead of bevels and glow, wordmark Fin off-white + Zoid orange, BY SUMUKHA in grey.
import json, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

BG_DARK, BG_LIGHT = '#050608', '#FFFFFF'
TEXT_DARK, TEXT_LIGHT = '#E7EAF0', '#0B0D11'
SUB_DARK, SUB_LIGHT = '#8A93A3', '#5B6472'
ORANGE_DARKBG, ORANGE_LIGHTBG = '#FFA028', '#E58A00'

# ---- the mark, in original-image coordinates (box roughly x 790..1560, y 325..1000)
TOPBAR = [(865, 435), (1303, 435), (1197, 543), (793, 543)]
STEM = [(793, 543), (900, 543), (900, 890), (793, 998)]
MIDBAR = [(793, 640), (1098, 640), (992, 747), (793, 747)]
ZBAR = [(1077, 892), (1433, 892), (1370, 998), (972, 998)]
HOOK = [(1328, 708), (1433, 892), (1311, 892), (1250, 785)]       # was purple
ARROW = [(913, 892), (1370, 433), (1327, 390), (1557, 327), (1500, 557), (1453, 515), (972, 997)]
FOLD_TL = [(793, 543), (865, 435), (900, 543)]                     # corner where the F turns
FOLD_MID = [(793, 640), (853, 693), (793, 747)]
FOLD_ARROW = [(913, 892), (1000, 890), (972, 997)]                 # where the arrow meets the Z
FOLD_ZEND = [(1433, 892), (1370, 998), (1342, 945)]
BOX = (780, 315, 1570, 1010)

def pts(p): return ' '.join(f'{x},{y}' for x, y in p)

def mark(theme, uid='m'):
    def lg(i, a, b, x1, y1, x2, y2):
        return (f'<linearGradient id="{uid}{i}" gradientUnits="userSpaceOnUse" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">'
                f'<stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>')
    if theme == 'dark':
        g = (lg('bl', '#63B6FF', '#3C90F2', 800, 430, 1430, 1000) + lg('bd', '#3F8CF0', '#2463D2', 800, 430, 1430, 1000)
             + lg('ol', '#FF9F2A', '#FFC566', 920, 990, 1560, 330) + lg('od', '#D96F00', '#F7A12C', 920, 990, 1560, 330))
        bf, of = '#1D56BF', '#B85E00'
    else:
        g = (lg('bl', '#4AA2FA', '#2F80EA', 800, 430, 1430, 1000) + lg('bd', '#2C78E6', '#1C58C2', 800, 430, 1430, 1000)
             + lg('ol', '#F59214', '#FFB443', 920, 990, 1560, 330) + lg('od', '#C76400', '#EC8E14', 920, 990, 1560, 330))
        bf, of = '#17489F', '#A65400'
    bl, bd, ol, od = f'url(#{uid}bl)', f'url(#{uid}bd)', f'url(#{uid}ol)', f'url(#{uid}od)'
    # light face = the upper part of each bar; for the arrow, the upper-left half of the shaft and head (x + y < 1886)
    d = g + f'''<clipPath id="{uid}h"><polygon points="0,0 1886,0 0,1886"/></clipPath>'''
    s = ''
    for poly, split in ((TOPBAR, 487), (MIDBAR, 692), (ZBAR, 944)):
        s += f'<polygon points="{pts(poly)}" fill="{bd}"/>'
        s += f'<clipPath id="{uid}{split}"><polygon points="{pts(poly)}"/></clipPath>'
        s += f'<rect x="700" y="0" width="900" height="{split}" fill="{bl}" clip-path="url(#{uid}{split})"/>'
    s += f'<polygon points="{pts(STEM)}" fill="{bd}"/>'
    s += f'<clipPath id="{uid}st"><polygon points="{pts(STEM)}"/></clipPath><rect x="700" y="0" width="153" height="1100" fill="{bl}" clip-path="url(#{uid}st)"/>'
    s += f'<polygon points="{pts(HOOK)}" fill="{bd}"/>'
    s += f'<clipPath id="{uid}hk"><polygon points="{pts(HOOK)}"/></clipPath><polygon points="1250,785 1328,708 1381,800 1300,860" fill="{bl}" clip-path="url(#{uid}hk)"/>'
    s += f'<polygon points="{pts(FOLD_TL)}" fill="{bf}"/><polygon points="{pts(FOLD_MID)}" fill="{bl}"/><polygon points="{pts(FOLD_ZEND)}" fill="{bl}"/>'
    s += f'<polygon points="{pts(ARROW)}" fill="{od}"/>'
    s += f'<polygon points="{pts(ARROW)}" fill="{ol}" clip-path="url(#{uid}h)"/>'
    s += f'<polygon points="{pts(FOLD_ARROW)}" fill="{of}"/>'
    return d, s

# ---- lettering as outlines
def text_paths(txt, size, x, y, font, fills, track=0.0):
    f = TTFont(font); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    sc = size / upm; out = ''; cx = x
    for i, ch in enumerate(txt):
        g = cmap[ord(ch)]; pen = SVGPathPen(gs); gs[g].draw(pen)
        out += f'<path transform="translate({cx:.1f},{y:.1f}) scale({sc:.5f},{-sc:.5f})" d="{pen.getCommands()}" fill="{fills[i]}"/>'
        cx += gs[g].width * sc + (track * size if i < len(txt) - 1 else 0)
    return out, cx - x

GOTHIC = 'C:/Windows/Fonts/GOTHICB.TTF'
MONO = 'C:/Windows/Fonts/consola.ttf'

def wordmark(theme, x, y, size):
    t, o = (TEXT_DARK, ORANGE_DARKBG) if theme == 'dark' else (TEXT_LIGHT, ORANGE_LIGHTBG)
    return text_paths('FinZoid', size, x, y, GOTHIC, [t, t, t, o, o, o, o], -0.01)

def sub(theme, x, y, size):
    c = SUB_DARK if theme == 'dark' else SUB_LIGHT
    return text_paths('BY SUMUKHA', size, x, y, MONO, [c] * 10, 0.32)

def svg(w, h, body, bg=None, defs=''):
    r = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><defs>{defs}</defs>{r}{body}</svg>'

def placed(theme, x, y, size, uid):
    """The mark scaled so its box is `size` tall, top-left at (x, y)."""
    d, s = mark(theme, uid)
    bw, bh = BOX[2] - BOX[0], BOX[3] - BOX[1]; k = size / bh
    return d, f'<g transform="translate({x:.1f},{y:.1f}) scale({k:.5f}) translate({-BOX[0]},{-BOX[1]})">{s}</g>', bw * k

