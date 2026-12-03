"""The scene inside the hero's torn paper strip: a Singapore street climbing to the skyline.

Painted with the Colour Town style of claude-drawing-skill (gouache + fine ink, numpy + Pillow):
pale sky -> skyline and Marina Bay Sands -> a far row and a near row of Peranakan shophouses
(pastel walls, terracotta roofs, louvred shutters, five-foot-way arches, red signboards and lanterns) -> the bay.

The canvas maps onto the hero art (viewBox 0 0 800 1000): canvas = (art - (230, -40)) * 2.
Run:  python shophouses.py <claude-drawing-skill dir> <out.jpg>
"""
import sys, os

skill, out = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.join(skill, 'lib'))
from colortown import ColorTown, ellipse_pts

W, H = 1240, 1820
A = lambda x, y: ((x - 230) * 2, (y + 40) * 2)  # hero-art units -> canvas px

t = ColorTown(W, H, seed=65, keep_stages=False)
t.finish(soft=0.25, grain=1.0, warmth=0.6, vignette=0.15)
t.paper()

# sky, a gold sun and a few clouds
t.sky(y1=A(0, 200)[1])
t.fill(ellipse_pts(*A(630, 72), 88, 88), '#e2b85a', dir=2)
t.flush()
t.clouds([(560, 210, 230, 70), (980, 120, 190, 56), (1120, 360, 160, 50)])

# far skyline: housing blocks, then Marina Bay Sands, all pushed back into the haze
with t.depth(0.55):
    for x, top, w in [(500, 300, 70), (585, 250, 60), (655, 330, 64), (1150, 320, 80)]:
        t.box(x, top, x + w, 470, 'stone')
        for y in range(top + 14, 460, 16):
            t.ink([(x + 8, y), (x + w - 8, y)], width=1.2, alpha=0.5)
    for x in (820, 905, 990):  # three towers that lean apart slightly at the foot
        t.fill([(x, 470), (x + 8, 300), (x + 58, 300), (x + 64, 470)], 'powder', dir=0)
        t.ink([(x, 470), (x + 8, 300), (x + 58, 300), (x + 64, 470)], closed=True)
        for y in range(316, 466, 12):
            t.ink([(x + 10, y), (x + 54, y)], width=0.9, alpha=0.45)
    deck = [(770, 292), (900, 274), (1060, 276), (1130, 288), (1130, 304), (1060, 294), (900, 292), (770, 310)]
    t.fill(deck, 'stone_mid', dir=1)
    t.ink(deck, closed=True)
    t.flush()

# shophouse rows: pastel walls, red tiled roofs, shutters, arcades at street level
def row(base, h, xs, walls, far):
    with t.depth(far):  # the shade inside the five-foot way, seen through the arches
        t.box(xs[0][0], base - h * 0.3, xs[-1][0] + xs[-1][1], base, '#3b2c2a', line=False)
        t.flush()
    for (x, w), wall in zip(xs, walls):
        t.house(x, base, w, h, wall, roof='side', roof_col='tile', roof_h=h * 0.1, floors=3, cols=3,
                shutters='teal_deep', shutter_p=0.95, curtains=0.1, boxes=0.25, ground='arch', chimneys=0,
                aerials=0, dormers=0, win_kind='arch', win_w=0.5, win_h=0.6, cornice='cream', far=far,
                seed=int(x) * 7 + int(base))

row(A(0, 305)[1], 250, [(420, 190), (610, 190), (800, 190), (990, 190), (1180, 190)],
    ['powder', 'blush', 'mint', 'butter', 'coral'], 0.35)
near = A(0, 470)[1]
row(near, 340, [(300, 240), (540, 240), (780, 240), (1020, 240)], ['mint', 'salmon', 'butter', 'aqua'], 0.0)

# vertical signboards (創 to found, 建 to build) and red lanterns under the five-foot way
for x, ch in [(540, '創'), (780, '建')]:
    t.box(x - 20, near - 300, x + 20, near - 190, 'red')
    t.flush()  # fills are queued; lay the board before its lettering
    t.text(x, near - 268, ch, 30, colour='gold', style='cjk')
    t.text(x, near - 224, '記', 30, colour='gold', style='cjk')
t.flush()
for x in range(330, 1240, 120):
    t.fill(ellipse_pts(x, near - 118, 11, 14), 'red', dir=2)
    t.ink(ellipse_pts(x, near - 118, 11, 14), closed=True, width=1.2)
t.flush()

# the bay in front
t.fill([(0, near + 6), (W, near + 6), (W, H), (0, H)], '#9fc2c4', dir=1)
t.flush()
t.ink([(0, near + 6), (W, near + 6)], width=2.2)
for i in range(46):
    x, y, l = 60 + (i * 211) % 1150, near + 40 + (i * 97) % 760, 26 + (i * 13) % 40
    t.ink([(x, y), (x + l, y)], width=1.6, colour='white', alpha=0.7)
t.flush()

t.save(out, quality=82)
print('saved', out)
