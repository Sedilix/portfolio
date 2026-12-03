"""The hero art, painted with claude-drawing-skill's Jiangnan Garden style (numpy + Pillow, no image model).

Two images, both covering the hero art box (viewBox 0 0 800 1000, from y = -40), at 2 px per unit:
  scene.webp   - the street inside the torn paper: sky, Marina Bay skyline, a Chinese temple, Peranakan
                 shophouses, rain trees and the bay with reflections. The page clips it to the torn strip.
  merlion.webp - the Merlion, its wave plinth and water jet, drawn in ballpoint ink on cream paper (claude-drawing-skill's
                 Ballpoint style) and cut out along its outline, so it can break out of the torn paper.

Run:  python singapore.py <claude-drawing-skill dir> <out dir>
"""
import os, re, sys
import numpy as np
from PIL import Image

skill, out_dir = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.join(skill, 'lib'))
from jiangnan import JiangnanGarden
from jiangnan import hexc
from ballpoint import Ballpoint
from PIL import ImageDraw
from core import blur

W, H = 1600, 2080
P = lambda x, y: (x * 2, (y + 40) * 2)                    # hero-art units -> canvas px
M = lambda x, y: (x * 1.64 + 138, y * 1.64 + 416)          # Merlion drawing units -> canvas px


def sample(d, f=M, n=22):
    """flatten an absolute SVG path (M L H V C Q Z) into canvas points"""
    pts, cur = [], (0.0, 0.0)
    for cmd, args in re.findall(r'([MLHVCQZ])([^MLHVCQZ]*)', d):
        v = [float(a) for a in re.findall(r'-?\d+\.?\d*', args)]
        if cmd in 'ML':
            for i in range(0, len(v), 2): cur = (v[i], v[i + 1]); pts.append(cur)
        elif cmd == 'H': cur = (v[0], cur[1]); pts.append(cur)
        elif cmd == 'V': cur = (cur[0], v[0]); pts.append(cur)
        elif cmd in 'CQ':
            k = 6 if cmd == 'C' else 4
            for i in range(0, len(v), k):
                c = [cur] + [(v[j], v[j + 1]) for j in range(i, i + k, 2)]
                for t in np.linspace(0, 1, n)[1:]:
                    if cmd == 'C':
                        x = sum(w * p[0] for w, p in zip(((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3), c))
                        y = sum(w * p[1] for w, p in zip(((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3), c))
                    else:
                        x = sum(w * p[0] for w, p in zip(((1 - t) ** 2, 2 * t * (1 - t), t * t), c))
                        y = sum(w * p[1] for w, p in zip(((1 - t) ** 2, 2 * t * (1 - t), t * t), c))
                    pts.append((x, y))
                cur = c[-1]
    return [f(*p) for p in pts]


# ================================================================ the street inside the paper
def scene():
    g = JiangnanGarden(W, H, seed=21, keep_stages=False)
    g.camera(horizon=1060, eye=3.0, focal=1400)
    r = np.random.default_rng(5)

    # sky and the far skyline: towers, Marina Bay Sands, Supertrees, all in the haze
    g.sky(top='#86aac2', bottom='#efe4cc', y1=520, clouds=0.9, seed=1)
    for x, top, w in [(860, 330, 70), (930, 270, 54), (990, 360, 60), (1500, 300, 64), (1560, 360, 50)]:
        g.fill(g.poly([(x, 520), (x, top), (x + w, top + 6), (x + w, 520)]), '#a9b9c4')
        gx, gy = np.meshgrid(np.arange(x + 8, x + w - 4, 9.0), np.arange(top + 14, 510, 13.0))
        g.dabs(gx.ravel(), gy.ravel(), 3.2, 2.2, hexc('#d5dee3'), shape='dot', alpha=0.7)
    for x in (1100, 1180, 1260):  # three towers, legs splayed at the foot
        g.fill(g.poly([(x, 520), (x + 10, 330), (x + 58, 330), (x + 70, 520)]), '#9fb4c6')
        g.fill(g.poly([(x + 34, 520), (x + 38, 340), (x + 58, 330), (x + 70, 520)]), '#8aa1b5')
        for y in range(344, 516, 10):
            g.stroke([(x + 12, y), (x + 60, y)], 1.0, 1.0, colour='#c7d5df', alpha=0.6)
    deck = [(1040, 330), (1180, 312), (1340, 314), (1400, 326), (1400, 338), (1340, 328), (1180, 326), (1040, 344)]
    g.fill(g.poly(deck), '#b4c1cb')
    g.dabs(np.arange(1060, 1390, 12.0), np.full(28, 309.0), 7, 6, hexc('#7f9e8a'), shape='round')
    for x, h in [(1440, 120), (1480, 90), (1520, 140)]:  # Supertrees
        g.stroke([(x, 520), (x - 2, 520 - h * 0.6), (x, 520 - h)], 9, 4, colour='#8a7f8f')
        g.dabs(x + np.linspace(-28, 28, 9), np.full(9, 520.0 - h), 10, 6, hexc('#9a8fa6'), angle=0.0, shape='leaf')
    g.haze(380, 500, 560, colour='#e9e2d0', strength=0.55, seed=2)

    # rain trees behind the temple
    for i, (x, y, w, h) in enumerate([(930, 600, 300, 190), (1600, 580, 320, 200), (1250, 520, 260, 140)]):
        g.foliage(g.crown(x, y, w, h, n=18, seed=10 + i), 'jade', leaf=(3, 5.4), density=1.1, far=0.25, seed=20 + i)
    g.haze(520, 640, 700, colour='#efe7d4', strength=0.25, seed=3)

    # a Chinese temple: stone terrace, red columns, lattice doors, gilded plaque, a swept tiled roof
    g.stonework(1010, 760, 1560, 800, course=(12, 13), block=(40, 90), damp=0.4, seed=30)
    yy = np.arange(H, dtype=np.float32)[:, None]; xx = np.arange(W, dtype=np.float32)[None]
    g.fill(((yy > 640) & (yy < 760) & (xx > 1040) & (xx < 1530)).astype(np.float32), '#20211f')
    for i in range(6):
        a = 1060 + i * 75
        g.lattice(a, 662, a + 75, 760, 'lantern' if i in (0, 5) else 'grid', cell=10, bar=1.9, frame=3.4, colour='lacquer' if i % 2 else 'jade',
                  back='interior', kind='door', seed=31 + i)
    g.fretwork(1050, 1520, 642, h=18, cell=8)
    g.beam(1036, 1534, 626, 644)
    for x in (1046, 1196, 1376, 1526):
        g.column(x, 626, 762, 15)
    g.roof(1285, 500, 616, 330, 640, upturn=58, flare=36, rows=60, courses=14, ridge_h=22, soffit=12, shadow=40, seed=32)
    g.plaque(1285, 668, 120, 34, '創建')
    for x in (1120, 1450):
        g.lantern(x, 640, h=44, cord=14)

    # Peranakan shophouses: pastel walls, tiled coping, green louvred windows, tile pilasters, five-foot way
    base, top = 1050, 800
    for i, (x0, wall) in enumerate([(700, '#9fd4c4'), (925, '#ef9f86'), (1150, '#f1d27a'), (1375, '#a9d1e6')]):
        x1 = x0 + 225
        g.wall(x0, top + 26, x1, base, wall, stains=0.25, damp=0.35, seed=40 + i)
        g.coping(x0 - 6, min(x1 + 6, W), top + 26, h=26, seed=50 + i)
        g.beam(x0 - 4, min(x1 + 4, W), 942, 952, colour='#f2ead8', band='#d8cfba')
        for k in range(3):  # upper windows with louvred shutters
            a = x0 + 18 + k * 72
            g.lattice(a, 852, a + 50, 930, 'grid', cell=6, bar=1.6, frame=3.0, colour='#2d6a5a', back='#1f3b34', seed=60 + i * 3 + k)
        for k in range(4):  # pilasters faced with Peranakan tiles
            px = x0 + 6 + k * 72
            g.fill(g.poly([(px, 846), (px + 10, 846), (px + 10, 938), (px, 938)]), '#f2ead8')
            g.dabs(np.full(9, px + 5.0), np.arange(852, 934, 10.0), 7, 7, [hexc(c) for c in ['#2f5f9e', '#c8402f', '#3c8a6e'] * 3], shape='round')
        # the five-foot way: a dark arcade, arches, pots and a hanging lantern
        g.fill(((yy > 966) & (yy < base) & (xx > x0) & (xx < x1)).astype(np.float32), '#2b2421')
        for k in range(2):
            cx = x0 + 60 + k * 110
            arch = [(cx - 42, base)] + [(cx + 42 * np.cos(t), 990 - 30 * np.sin(t)) for t in np.linspace(np.pi, 0, 18)] + [(cx + 42, base)]
            g.fill(g.poly([(cx - 52, 958), (cx + 52, 958), (cx + 52, base), (cx - 52, base)]) - g.poly(arch), wall)
        g.lantern(x0 + 115, 968, h=30, cord=8)
        rx, ry = g.pot(x0 + 30, base, 20, 18, 'terracotta')
        g.foliage(np.array([[rx, ry - 12, 16, 14]], np.float32), 'spring', leaf=(3, 5), seed=70 + i)
    for x, text in ((812, '創記'), (1037, '建記'), (1262, '同興')):  # shop signboards over the five-foot way
        g.plaque(x, 956, 104, 26, text, size=18)
    g.stonework(690, base, W, base + 14, course=(14, 14), block=(40, 80), damp=0.3, seed=80)

    # the bay, with the town reflected in it, and a bumboat
    src = g.C.copy()
    g.lake(base + 14, H, bank=np.full(W, base + 14, np.float32), seed=90)
    g.reflect(np.full(W, base + 14, np.float32), strength=0.78, blur=(2.0, 9.0), ripple=2.4, src=src, seed=91)
    before = g.layer()
    g.boat(1250, 1500, 1150, h=24, seed=92)
    g.reflect_layer(before, 1150, (1230, 1080, 1520, 1150), strength=0.6, seed=93)
    g.ripples((0, base + 20, W, H), n=700, light='#e2efea', dark='#2f6358', alpha=0.26, seed=94)
    g.grain(1.0)
    paint = np.asarray(g.composite(), np.float32) / 255
    ink = architecture_ink()
    Image.fromarray((paint * ink * 255 + 0.5).astype(np.uint8)).save(os.path.join(out_dir, 'scene.webp'), quality=82, method=6)


def architecture_ink():
    """pen-and-ink linework for the street, on white, to multiply over the painting: an architectural drawing's detail"""
    b = Ballpoint(W, H, seed=52, pen_width=1.8)
    b.paper('#ffffff', tooth=0.0, fibres=0, mottle=0.0, cockle=0.0, vignette=0.0)
    INK = (0.2, 0.2, 0.27)
    pen = lambda pts, pr=0.7, w=None, **k: b.line(np.asarray(pts, np.float32), pen=INK, pressure=pr, width=w, smooth=False, wobble=0.2, hook=0.0, gloop=0.03, skip=0.08, **k)
    many = lambda paths, pr=0.6, w=1.4: b.lines([np.asarray(q, np.float32) for q in paths], pen=INK, pressure=pr, width=w, smooth=False, wobble=0.15, hook=0.0, gloop=0.02, skip=0.04)
    hatch = lambda m, ang, sp, pr=0.5: b.pen_hatch(m, pen=INK, angle=ang, spacing=sp, pressure=pr, length=(18, 34), overshoot=0.5, zigzag=0.6)
    box = lambda x0, y0, x1, y1: [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]
    rect_m = lambda x0, y0, x1, y1: mask(box(x0, y0, x1, y1)[:4])

    # the skyline: tower outlines and window grids, Marina Bay Sands' legs and deck
    for x, top, w in [(860, 330, 70), (930, 270, 54), (990, 360, 60), (1500, 300, 64), (1560, 360, 50)]:
        pen(box(x, top, x + w, 520), 0.45)
        many([[(x + 4, y), (x + w - 4, y)] for y in range(top + 10, 516, 9)] + [[(xx, top + 4), (xx, 516)] for xx in range(x + 9, x + w, 9)], 0.3, 0.9)
    for x in (1100, 1180, 1260):
        pen([(x, 520), (x + 10, 330), (x + 58, 330), (x + 70, 520)], 0.5)
        pen([(x + 34, 520), (x + 38, 340)], 0.4)
        many([[(x + 12 + (y - 330) * 0.05, y), (x + 58 + (y - 330) * 0.06, y)] for y in range(340, 516, 7)], 0.28, 0.8)
    pen([(1040, 330), (1180, 312), (1340, 314), (1400, 326), (1400, 338), (1340, 328), (1180, 326), (1040, 344), (1040, 330)], 0.55)

    # the temple: tile courses on the roof, bracket sets under the eaves, ridge curls, columns, doors and steps
    cx, yr, ye, rw, ew = 1285, 500, 616, 330, 640
    for k in range(1, 9):
        v = k / 9; y = yr + (ye - yr) * v ** 1.3; half = rw / 2 + (ew - rw) / 2 * v ** 1.6
        pen([(cx - half - 30 * v ** 6, y - 40 * v ** 8), (cx, y + 3), (cx + half + 30 * v ** 6, y - 40 * v ** 8)], 0.35, 1.0)
    for x in range(cx - 300, cx + 301, 14):
        u = (x - cx) / 320; top = yr + 4; bot = ye - 46 * abs(u) ** 6
        pen([(cx + (x - cx) * 0.52, top), (x, bot)], 0.28, 0.8)
    pen([(cx - ew / 2 - 20, ye - 46), (cx - ew / 2 + 40, ye - 4), (cx, ye + 2), (cx + ew / 2 - 40, ye - 4), (cx + ew / 2 + 20, ye - 46)], 0.8, 2.0)
    pen([(cx - rw / 2, yr), (cx + rw / 2, yr)], 0.8, 2.2)
    for sgn in (-1, 1):
        ex = cx + sgn * rw / 2
        pen([(ex, yr), (ex + sgn * 14, yr - 18), (ex + sgn * 4, yr - 30), (ex - sgn * 8, yr - 22), (ex - sgn * 2, yr - 14)], 0.8, 1.8)
    for x in range(1050, 1525, 28):
        many([[(x - 9, 616), (x + 9, 616)], [(x - 6, 621), (x + 6, 621)], [(x - 3, 616), (x - 3, 626)], [(x + 3, 616), (x + 3, 626)], [(x - 9, 612), (x - 9, 616)], [(x + 9, 612), (x + 9, 616)]], 0.55, 1.1)
    for x in (1046, 1196, 1376, 1526):
        pen([(x - 7, 626), (x - 7, 760)], 0.6, 1.4); pen([(x + 7, 626), (x + 7, 760)], 0.6, 1.4)
        pen(box(x - 11, 752, x + 11, 762), 0.6, 1.2)
    for i in range(7):
        pen([(1060 + i * 75, 662), (1060 + i * 75, 760)], 0.55, 1.2)
    hatch(rect_m(1040, 644, 1530, 662), 60, 3.4, 0.55)
    many([[(1010, y), (1560, y)] for y in (770, 780, 790, 800)], 0.45, 1.1)

    # Peranakan shophouses: coping tiles, frieze with swags, arched window heads, pilasters with capitals,
    # a dentilled cornice, and the five-foot way's arches with voussoirs, shaded inside
    base, top = 1050, 800
    for x0 in (700, 925, 1150, 1375):
        x1 = min(x0 + 225, W - 1)
        many([[(x, top + 2), (x - 3, top + 24)] for x in range(int(x0), int(x1), 6)], 0.35, 0.9)
        pen([(x0 - 6, top + 26), (x1 + 6, top + 26)], 0.8, 1.8)
        many([[(x0, 832), (x1, 832)], [(x0, 838), (x1, 838)]], 0.5, 1.1)
        hatch(rect_m(x0, 826, x1, 832), 45, 2.6, 0.5)
        for k in range(3):
            a = x0 + 18 + k * 72
            pen([(a - 4 + 58 * t, 844 - 10 * np.sin(np.pi * t)) for t in np.linspace(0, 1, 12)], 0.6, 1.4)      # arched head
            pen(box(a + 22, 834, a + 28, 843), 0.6, 1.0)                                                       # keystone
            pen(box(a - 2, 850, a + 52, 932), 0.65, 1.4); pen(box(a + 2, 854, a + 48, 928), 0.4, 1.0)
            many([[(a + 3, y), (a + 24, y)] for y in range(858, 928, 4)] + [[(a + 26, y), (a + 47, y)] for y in range(858, 928, 4)], 0.3, 0.8)
            pen([(a - 6, 934), (a + 56, 934)], 0.7, 1.6)
            many([[(a + 2, 934), (a + 2, 940)], [(a + 48, 934), (a + 48, 940)]], 0.6, 1.2)
            pen([(a + 4 + 42 * t, 847 - 7 * np.sin(np.pi * t)) for t in np.linspace(0, 1, 10)], 0.4, 1.0)    # swag
        for k in range(4):
            px = x0 + 6 + k * 72
            if px > W - 12: continue
            pen(box(px - 1, 846, px + 11, 938), 0.55, 1.1)
            many([[(px - 4, 846), (px + 14, 846)], [(px - 3, 850), (px + 13, 850)], [(px - 4, 938), (px + 14, 938)]], 0.6, 1.2)
        many([[(x0, y), (x1, y)] for y in (942, 947, 952)], 0.6, 1.2)
        many([[(x, 952), (x, 957)] for x in range(int(x0) + 3, int(x1), 7)], 0.5, 1.0)
        for k in range(2):
            c = x0 + 60 + k * 110
            if c > W: continue
            arch = [(c + 42 * np.cos(t), 990 - 30 * np.sin(t)) for t in np.linspace(np.pi, 0, 18)]
            pen([(c - 42, base)] + arch + [(c + 42, base)], 0.75, 1.6)
            many([[(c + 42 * np.cos(t), 990 - 30 * np.sin(t)), (c + 52 * np.cos(t), 990 - 40 * np.sin(t))] for t in np.linspace(np.pi, 0, 11)], 0.55, 1.1)
            hatch(mask([(c - 42, base)] + arch + [(c + 42, base)]), 70, 4.6, 0.3)
        pen([(x0, base), (x1, base)], 0.8, 1.8)
    return np.asarray(b.composite(), np.float32)[..., :3] / 255 / np.asarray(hexc('#ffffff'), np.float32)



# ================================================================ the Merlion, cut out
BODY = 'M395 400C372 470 360 560 362 640C364 720 380 790 398 840H610C628 770 640 690 636 610C632 540 620 470 600 430Z'
FIN = 'M400 835C360 780 330 700 322 620C316 560 322 500 336 465C350 470 372 500 380 540C392 600 395 660 398 720Z'
SPIRAL = 'M470 640C520 630 560 665 555 710C550 750 505 760 485 735C468 712 485 690 505 695C520 700 520 718 507 720'
MANE = ('M420 215C450 180 560 175 605 225C640 265 640 330 645 400L655 495L620 478L612 525L578 505L566 548L532 526'
        'L520 565L486 540L470 578L440 548L428 470C420 440 405 420 395 405Z')
EAR = 'M445 228C450 205 470 200 478 218C470 228 458 232 445 228Z'
FACE = ('M440 225C410 222 385 238 370 255C352 262 330 270 312 282C298 288 292 300 298 310C300 318 296 326 304 330L368 342'
        'C345 348 318 350 306 356C300 366 312 380 330 386C350 392 380 400 400 405C420 380 440 330 445 290C448 260 450 238 440 225Z')
MOUTH = 'M304 330L368 342L306 356C302 348 300 338 304 330Z'
EYE = 'M362 268Q378 258 394 266Q380 276 362 268Z'
PLINTH = ('M228 880V850C228 820 250 798 282 798C306 798 318 820 302 832C292 840 278 832 284 822C330 812 380 832 430 822'
          'C480 812 530 830 580 818C612 811 640 820 652 842V880Z')
PEN = (0.13, 0.26, 0.33)        # a deep teal-indigo ink, like an engraving
SHEET = '#f4ecda'


def mask(pts):
    im = Image.new('L', (W * 2, H * 2), 0)
    ImageDraw.Draw(im).polygon([(float(x) * 2, float(y) * 2) for x, y in pts], fill=255)
    return np.asarray(im.resize((W, H), Image.BOX), np.float32) / 255


def bez(p0, p1, p2, p3, n=40):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2, p3 = (np.array(M(*q), np.float32) for q in (p0, p1, p2, p3))
    return (1 - t) ** 3 * p0 + 3 * t * (1 - t) ** 2 * p1 + 3 * t * t * (1 - t) * p2 + t ** 3 * p3


def arc(cx, cy, rx, ry, a0=0.15, a1=np.pi - 0.15, n=14):
    return np.array([(cx + rx * np.cos(t), cy + ry * np.sin(t)) for t in np.linspace(a0, a1, n)], np.float32)


def merlion_ink():
    """the Merlion as a ballpoint ink drawing on cream paper; returns RGBA (cut out along its outline)"""
    b = Ballpoint(W, H, seed=41, pen_width=2.6)
    b.paper(SHEET, tooth=0.5, fibres=60, mottle=0.008, cockle=0.3, vignette=0.0)
    xx = np.arange(W, dtype=np.float32)[None]; yy = np.arange(H, dtype=np.float32)[:, None]
    ramp = lambda a, c, v: np.clip((v - a) / (c - a), 0, 1)
    pen = lambda pts, pr=0.85, w=None, **k: b.line(np.asarray(pts, np.float32), pen=PEN, pressure=pr, width=w, wobble=0.3,
                                                     hook=0.15, gloop=0.15, skip=0.2, **k)
    hatch = lambda m, ang, sp, pr=0.55, cross=None: b.pen_hatch(m, pen=PEN, angle=ang, spacing=sp, pressure=pr, length=(26, 52),
                                                                overshoot=1.0, zigzag=0.7, cross=cross)

    body, fin, mane = mask(sample(BODY)), mask(sample(FIN)), mask(sample(MANE))
    face, ear, plinth = mask(sample(FACE)), mask(sample(EAR)), mask(sample(PLINTH))

    # (the water jet is drawn live in WebGL: src/hero/water.js)

    # the body: an outline, then engraved scales (each an arc with two inner arcs), wrapped round the barrel
    rows = np.where(body.max(1) > 0.5)[0]
    paths = []
    for row, y in enumerate(np.arange(rows.max() - 8, rows.min() + 30, -24.0)):
        on = np.where(body[int(y)] > 0.5)[0]
        if len(on) < 10: continue
        cx, R = (on.min() + on.max()) / 2, (on.max() - on.min()) / 2 + 8
        n = max(4, int(np.pi * R / 42))
        th = (np.arange(n) + 0.5 * (row % 2)) / n * np.pi - np.pi / 2
        for q in th[np.abs(th) < 1.48]:
            x, w = cx + R * np.sin(q), max(42 * np.cos(q), 8) / 2
            paths += [arc(x, y, w, 15), arc(x, y - 4, w * 0.66, 9.5, n=10), arc(x, y - 7, w * 0.34, 5, n=8)]
    b.lines(paths, pen=PEN, pressure=0.75, width=2.0, clip=body)
    shade = body * (ramp(1000, 1170, xx) + ramp(1660, 1800, yy)).clip(0, 1)
    hatch((shade > 0.25).astype(np.float32), 58, 5.2)
    hatch((shade > 0.65).astype(np.float32), -32, 5.6, 0.5)
    cast = np.clip(blur(np.roll(mane, 34, 0), 14) * 1.6 - mane, 0, 1) * body
    hatch((cast > 0.3).astype(np.float32), 64, 3.6, 0.6, cross=-20)

    # the flank fin: a shell-like fan of curving ribs round a spiral with a dark eye
    ccx, ccy = M(505, 712)
    fan_pts = [(ccx, ccy)] + [(ccx + 150 * np.cos(q), ccy + 150 * np.sin(q)) for q in np.linspace(np.pi * 0.92, np.pi * 1.66, 16)]
    fan = mask(fan_pts) * body
    b.base[fan > 0.5] = hexc(SHEET)  # paper over the scales under the fan (ink density is drawn after)
    b.D[fan > 0.5] = 0
    for q in np.linspace(np.pi * 0.95, np.pi * 1.63, 11):
        mid = (ccx + 80 * np.cos(q - 0.12), ccy + 80 * np.sin(q - 0.12))
        pen([(ccx + 18 * np.cos(q), ccy + 18 * np.sin(q)), mid, (ccx + 148 * np.cos(q), ccy + 148 * np.sin(q))], 0.8, 2.1)
    edge = [(ccx + 150 * np.cos(q), ccy + 150 * np.sin(q)) for q in np.linspace(np.pi * 0.92, np.pi * 1.66, 30)]
    pen(edge, 0.9, 2.6)
    spiral = sample(SPIRAL)
    pen(spiral, 0.95, 3.0)
    pen([(x + 6, y + 4) for x, y in spiral[10:]], 0.6, 1.6)
    hatch(mask([(ccx + 18 * np.cos(q), ccy + 18 * np.sin(q)) for q in np.linspace(0, 2 * np.pi, 20)]), 45, 2.4, 0.9, cross=-45)
    pen(sample(BODY), 0.95, 3.4, closed=True, twice=0.6)

    # the front fin rising to the chest: ribbed like a tulip petal, shaded on its far side
    b.base[fin > 0.5] = hexc(SHEET); b.D[fin > 0.5] = 0
    ribs = ('M398 820C370 740 345 640 340 480', 'M398 790C380 700 365 610 360 505', 'M392 830C360 760 340 660 330 520',
            'M398 760C388 680 380 600 374 530')
    for r_d in ribs: pen(sample(r_d), 0.7, 1.8)
    hatch((fin * ramp(690, 780, xx) > 0.3).astype(np.float32), 70, 4.6)
    pen(sample(FIN), 0.95, 3.2, closed=True, twice=0.5)

    # the mane: a heavy drape with deep folds; each fold is a long line, shaded on its far side, with a stepped hem
    b.base[mane > 0.5] = hexc(SHEET); b.D[mane > 0.5] = 0
    folds = [((458, 210), (474, 320), (472, 450), (458, 556)), ((488, 198), (520, 320), (518, 460), (500, 574)),
             ((520, 192), (556, 320), (556, 450), (540, 556)), ((552, 196), (592, 320), (594, 440), (576, 540)),
             ((582, 208), (620, 320), (626, 430), (612, 522)), ((606, 228), (640, 310), (650, 420), (648, 498))]
    for k, f in enumerate(folds):
        cl = bez(*f)
        pen(cl, 0.85, 2.4)
        band = mask(np.vstack([cl, (cl + np.array([22, 0]))[::-1]]).tolist()) * mane
        hatch((band > 0.4).astype(np.float32), 78, 4.6, 0.42)
    hatch((mane * ramp(1040, 1200, xx) > 0.45).astype(np.float32), 62, 6.0, 0.38)
    hem = sample('M655 495L620 478L612 525L578 505L566 548L532 526L520 565L486 540L470 578L440 548')
    for (x0, y0), (x1, y1) in zip(hem[:-1], hem[1:]):
        if y1 > y0: hatch(mask([(x0, y0), (x1, y1), (x1 + 4, y1 - 26), (x0 + 4, y0 - 26)]), 20, 2.8, 0.7)
    pen(sample(MANE), 0.95, 3.4, closed=True, twice=0.6)

    # the face: carved brow, deep-set eye, wrinkled muzzle, open roaring mouth with fangs
    b.base[(face > 0.5) | (ear > 0.5)] = hexc(SHEET); b.D[(face > 0.5) | (ear > 0.5)] = 0
    pen(sample(EAR), 0.9, 2.6, closed=True)
    pen(sample('M452 226C456 212 467 209 471 219'), 0.7, 1.8)
    hatch((face * (ramp(820, 880, xx) + ramp(1020, 1070, yy)).clip(0, 1) > 0.35).astype(np.float32), 55, 4.2, 0.5)
    hatch(mask([M(366, 262), M(398, 258), M(396, 276), M(368, 276)]), 30, 2.6, 0.6)                         # eye socket
    for d_, pr, w in (('M352 257Q376 243 404 252', 0.95, 3.2), ('M362 268Q378 258 394 266', 0.95, 2.6),
                      ('M364 270Q378 277 392 268', 0.6, 1.6), ('M376 238Q392 232 408 238', 0.55, 1.4),
                      ('M370 230Q388 221 404 226', 0.5, 1.3), ('M312 288Q326 284 342 278', 0.7, 1.6),
                      ('M318 296Q332 292 348 286', 0.55, 1.4), ('M306 312Q328 328 354 318', 0.85, 2.2),
                      ('M332 386Q352 378 364 362', 0.7, 1.8), ('M400 300Q395 340 382 370', 0.7, 1.8),
                      ('M422 290Q418 348 404 398', 0.75, 2), ('M440 240Q426 272 432 300', 0.6, 1.6)):
        pen(sample(d_), pr, w)
    b.eye(*M(381, 267), 6.5, 6.5, pen='black', shine=0.3)
    nose = sample('M290 296C292 288 302 284 312 288C316 296 310 304 300 306C294 306 290 302 290 296Z')
    hatch(mask(nose), 40, 2.2, 0.85, cross=-40); pen(nose, 0.95, 2.4, closed=True)
    mouth = sample(MOUTH)
    hatch(mask(mouth), 35, 2.4, 0.9, cross=-35)
    for d_ in ('M310 330L314 348L319 331Z', 'M322 333L324 341L327 334Z', 'M318 356L321 342L326 356Z'):
        tooth = sample(d_); b.base[mask(tooth) > 0.5] = hexc(SHEET); b.D[mask(tooth) > 0.5] = 0; pen(tooth, 0.9, 1.8, closed=True)
    pen(mouth, 0.95, 2.8, closed=True)
    for i in range(4):
        for j in range(3): b.dot(*M(320 + 9 * i + 3 * j, 314 + 5 * j + 2 * i), 2.2, pen=PEN)
    pen(sample(FACE), 0.95, 3.4, closed=True, twice=0.6)

    # the wave plinth: flowing parallel lines, a curling crest, and a few bubbles
    b.base[plinth > 0.5] = hexc(SHEET); b.D[plinth > 0.5] = 0
    for i in range(7):
        y0 = 1725 + i * 22
        pen([(x, y0 + 12 * np.sin(x / 85 + i * 0.7)) for x in range(400, 1180, 20)], 0.7, 1.8, clip=plinth)
    hatch((plinth * ramp(1760, 1880, yy) > 0.4).astype(np.float32), 20, 4.0, 0.5)
    pen(sample('M240 846C236 822 252 802 280 800C300 800 312 814 304 828C298 836 286 834 288 824'), 0.95, 3.0)
    pen(sample(PLINTH), 0.95, 3.2, closed=True)

    alpha = np.clip(blur(np.clip(body + fin + mane + face + ear + plinth, 0, 1), 0.8) * 1.2, 0, 1)
    rgb = np.asarray(b.composite(), np.float32)[..., :3] / 255
    return np.dstack([rgb, alpha])


_rng = np.random.default_rng(7)
def r_(n, a, b=None):
    return _rng.uniform(-a, a, n) if b is None else _rng.uniform(a, b, n)


if __name__ == '__main__':
    os.makedirs(out_dir, exist_ok=True)
    if '--merlion-only' not in sys.argv: scene()
    rgba = merlion_ink()
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(out_dir, 'merlion.webp'), quality=84, method=6)
    print('saved scene.webp and merlion.webp to', out_dir)
