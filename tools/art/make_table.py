"""the date table and the dishes on it. writes webapp/scene/px/table/.
the table is wide (1200x280) and the page crops it from the top,
so on a phone only the middle ~340 px show. plates, candle and
glasses all live in x 430..770 for that reason"""
import hashlib
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from px import OUT, Layer, hexc  # noqa: E402

TW, TH = 1200, 280
PLATES = {'her': (600, 40, 0.58), 'me': (588, 124, 1.0)}
LINEN = ['#e8d6b2', '#d6be96', '#c3a67e', '#a88a64', '#8a6e4e', '#6a5038', '#4a3828']


def table():
    t = Layer(TW, TH)
    cx, cy, rx, ry = 600, 340, 800, 330
    inside = lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1  # noqa: E731
    t.ramp(0, 0, TW, TH, LINEN, lambda x, y: 0.12 + 0.75 * (y / TH) + 0.18 * abs(x - 600) / 600, mask=inside)
    edge = lambda x, y: inside(x, y) and not inside(x, y - 3)  # noqa: E731
    t.ramp(0, 0, TW, 12, ['#f4e6c8', '#e8d6b2'], lambda x, y: 0.5, mask=edge)
    px = t.img.load()
    for y in range(TH):
        for x in range(TW):
            if px[x, y][3] and (x * 7 + y * 3) % 11 == 0:
                r, g, b, a = px[x, y]
                px[x, y] = (max(r - 10, 0), max(g - 10, 0), max(b - 10, 0), a)
    for y in range(4, TH):
        k = y / TH
        for x in (round(548 - 90 * k), round(652 + 90 * k)):
            t.point(x, y, '#f4e6c8')
    t.over(lambda d: d.polygon([(549, 4), (651, 4), (742, TH), (458, TH)], fill=(255, 245, 225, 18)))

    t.glow(470, 34, 150, 70, '#ffc070', a=70)
    plate(t, *PLATES['her'])
    cutlery(t, 600, 40, 0.58, flip=True)
    t.poly([(440, 96), (470, 94), (466, 168), (432, 168)], '#7a5154')
    t.poly([(440, 96), (470, 94), (469, 100), (439, 102)], '#a1707a')
    plate(t, *PLATES['me'])
    cutlery(t, 588, 124, 1.0)
    glass(t, 712, 14, 0.7)
    glass(t, 756, 70, 1.0)
    candle(t, 470, 34)

    flame = Layer(TW, TH)
    flame.poly([(470, 0), (465, 10), (467, 17), (473, 17), (475, 10)], '#ffcc6f')
    flame.rect(469, 9, 3, 7, '#fff8d4')
    return t, flame


def plate(t, x, y, s):
    rx, ry = round(112 * s), round(34 * s)
    t.over(lambda d: d.ellipse([x - rx + 4, y - ry + 8, x + rx + 4, y + ry + 8], fill=(60, 40, 28, 70)))
    t.ell(x - rx, y - ry, rx * 2, ry * 2, '#a08f76')
    t.ell(x - rx + 1, y - ry, rx * 2 - 2, ry * 2 - 2, '#ece0cb')
    t.ell(x - rx + 1, y - ry, rx * 2 - 6, ry * 2 - 6, '#f6eedd')
    ix, iy = round(rx * 0.7), round(ry * 0.7)
    t.ell(x - ix, y - iy, ix * 2, iy * 2, '#d9cbb0')
    t.ell(x - ix + 1, y - iy + 1, ix * 2 - 2, iy * 2 - 2, '#f1e7d4')
    for a in range(0, 360, 3):
        r = math.radians(a)
        t.point(round(x + (rx - 4) * math.cos(r)), round(y + (ry - 2) * math.sin(r)), '#b8a27a')


FORK = [(0, 3.5), (.06, 3.5), (.38, 2.6), (.5, 1.4), (.58, 1.6), (.66, 5), (.74, 5.5)]
KNIFE = [(0, 3.5), (.06, 3.5), (.4, 3), (.44, 3.6), (.47, 2.2), (.5, 4), (.9, 4), (1, 1)]
METAL = ['#5e5142', '#9a8c74', '#d8cdb8', '#fff6e2']


def width_at(profile, t):
    for (t0, w0), (t1, w1) in zip(profile, profile[1:]):
        if t0 <= t <= t1:
            return w0 + (w1 - w0) * (t - t0) / (t1 - t0 or 1)
    return profile[-1][1]


def utensil(t, cx, y_handle, length, s, kind, up):
    for i in range(length):
        k = i / (length - 1)
        y = y_handle - i if up else y_handle + i
        if kind == 'fork' and k > .74:
            w = 5.5 * s
            for tine in range(4):
                tx = round(cx - w + tine * (2 * w) / 3)
                t.point(tx, y, METAL[2] if tine < 3 else METAL[1])
            continue
        w = width_at(KNIFE if kind == 'knife' else FORK, k) * s
        l, r = round(cx - w), round(cx + w)
        if kind == 'knife' and k > .5:
            l = round(cx - 4 * s)
        for x in range(l, r + 1):
            if x == l:
                col = METAL[3]
            elif x == r:
                col = METAL[0]
            elif x == l + 1:
                col = METAL[2]
            else:
                col = METAL[1] if (kind == 'knife' and k > .5 and x > cx) else METAL[2] if x < cx else METAL[1]
            t.point(x, y, col)


def cutlery(t, x, y, s, flip=False):
    off = round(138 * s)
    length = round(84 * s)
    for cx, kind in ((x - off, 'fork'), (x + off, 'knife')):
        yh = y - length // 2 if flip else y + length // 2
        y0, y1 = sorted((yh, yh - length if not flip else yh + length))
        t.over(lambda d, cx=cx, y0=y0, y1=y1: d.rounded_rectangle([cx - 1, y0 + 3, cx + round(7 * s) + 2, y1 + 4], 2, fill=(60, 40, 28, 55)))
        utensil(t, cx, yh, length, s, kind, up=not flip)


BOWL = [(0, 10), (.3, 13), (.6, 14), (.8, 11.5), (.93, 7), (1, 2)]


def glass(t, x, y, s):
    bh, stem = round(42 * s), round(30 * s)
    foot = y + bh + stem
    t.over(lambda d: d.ellipse([x - round(12 * s) + 5, foot - 1, x + round(14 * s) + 9, foot + round(5 * s) + 2], fill=(60, 40, 28, 55)))

    def bowl(d):
        wine = round(bh * .42)
        for i in range(bh):
            w = width_at(BOWL, i / (bh - 1)) * s
            l, r = round(x - w), round(x + w)
            if i >= wine:
                d.line([(l, y + i), (r, y + i)], fill=(96, 18, 32, 235))
                d.point((l + 1, y + i), fill=(150, 44, 58, 235))
            else:
                d.line([(l, y + i), (r, y + i)], fill=(255, 243, 216, 34))
            d.point((l, y + i), fill=(255, 246, 226, 150))
            d.point((r, y + i), fill=(255, 246, 226, 90))
        ww = width_at(BOWL, wine / (bh - 1)) * s
        d.ellipse([x - ww, y + wine - 2 * s, x + ww, y + wine + 2 * s], fill=(138, 34, 50, 240))
        rw = width_at(BOWL, 0) * s
        d.ellipse([x - rw, y - 2 * s, x + rw, y + 2 * s], outline=(255, 246, 226, 170))
        d.line([(x - rw + 3, y + 4), (x - rw + 2, y + wine - 4)], fill=(255, 250, 236, 170))
    t.over(bowl)
    t.rect(x, y + bh, 1, stem, '#efe3c6')
    t.rect(x + 1, y + bh, 1, stem, '#a8977a')
    fw, fh = round(13 * s), max(3, round(4 * s))
    t.over(lambda d: d.ellipse([x - fw, foot - fh // 2, x + fw, foot + fh // 2], fill=(255, 243, 216, 110), outline=(255, 246, 226, 170)))


def candle(t, x, y):
    t.over(lambda d: d.ellipse([x - 22, y + 14, x + 26, y + 26], fill=(60, 40, 28, 90)))
    t.ell(x - 20, y + 10, 40, 12, '#ab8752')
    t.ell(x - 20, y + 9, 40, 10, '#c9a065')
    t.rect(x - 8, y - 16, 16, 28, '#f6e5b8')
    t.rect(x + 3, y - 16, 5, 28, '#cbb287')
    t.rect(x - 8, y - 17, 16, 2, '#fff6dd')
    t.rect(x, y - 22, 1, 6, '#4c3220')


class Sprite:
    """food drawn around the plate centre in 'me' units, scaled"""
    def __init__(self, s):
        self.s = s
        self.w, self.h = round(200 * s) + 2, round(150 * s) + 2
        self.ox, self.oy = self.w // 2, round(110 * s)
        self.l = Layer(self.w, self.h)

    def P(self, x, y):
        return (round(self.ox + x * self.s), round(self.oy + y * self.s))

    def rect(self, x, y, w, h, col):
        x0, y0 = self.P(x, y)
        self.l.rect(x0, y0, max(1, round(w * self.s)), max(1, round(h * self.s)), col)

    def ell(self, x, y, w, h, col):
        x0, y0 = self.P(x, y)
        self.l.ell(x0, y0, max(1, round(w * self.s)), max(1, round(h * self.s)), col)

    def poly(self, pts, col):
        self.l.poly([self.P(x, y) for x, y in pts], col)

    def shadow(self, w=124, h=22):
        x0, y0 = self.P(-w / 2, -h / 2 + 4)
        x1, y1 = self.P(w / 2, h / 2 + 4)
        self.l.over(lambda d: d.ellipse([x0, y0, x1, y1], fill=(74, 53, 38, 60)))


def bowl(f, col_in, col_out='#f1e7d4', rim='#c9563c'):
    f.shadow(110)
    f.poly([(-52, -12), (52, -12), (40, 22), (-40, 22)], col_out)
    f.poly([(14, -12), (52, -12), (40, 22), (22, 22)], '#d9cbb0')
    f.ell(-54, -22, 108, 22, rim)
    f.ell(-50, -21, 100, 18, col_in)


def dish_club(f):
    f.shadow()
    for dx, dy in ((-26, 0), (24, 4)):
        f.poly([(dx - 30, dy + 14), (dx, dy - 44), (dx + 30, dy + 14)], '#d9a860')
        f.poly([(dx - 25, dy + 10), (dx, dy - 38), (dx + 25, dy + 10)], '#f6e7c3')
        f.rect(dx - 20, dy - 8, 40, 4, '#6aa35b')
        f.rect(dx - 18, dy - 4, 36, 3, '#c43a3f')
        f.rect(dx - 16, dy + 1, 32, 3, '#e0b878')
        f.rect(dx - 1, dy - 54, 2, 16, '#c9a065')
    f.rect(-60, 8, 18, 4, '#e0a030')


def dish_ramen(f):
    bowl(f, '#d9a860', rim='#8a2826')
    f.ell(-36, -20, 30, 10, '#f6e7c3')
    f.ell(-30, -18, 12, 6, '#e0a030')
    for k in range(5):
        f.rect(-4 + k * 7, -20, 3, 9, '#f0d8a0')
    f.ell(18, -20, 26, 9, '#8a4e3a')
    f.rect(-46, -21, 30, 3, '#3f6a44')
    f.rect(30, -40, 3, 34, '#7a5236')
    f.rect(37, -42, 3, 36, '#7a5236')


def dish_omurice(f):
    f.shadow()
    f.ell(-58, -24, 116, 42, '#e8b830')
    f.ell(-52, -26, 104, 34, '#f5d050')
    f.ell(-40, -24, 50, 10, '#fbe68a')
    for k in range(5):
        f.rect(-36 + k * 16, -14 + (k % 2) * 4, 12, 3, '#c4302a')


def dish_curry(f):
    f.shadow()
    f.ell(-62, -22, 124, 40, '#8a5a24')
    f.ell(-56, -20, 60, 34, '#fbf8f1')
    for k in range(6):
        f.rect(-6 + k * 9, -22 + (k % 2) * 3, 8, 14, '#c98a3c')
        f.rect(-6 + k * 9, -22 + (k % 2) * 3, 8, 2, '#e8b060')
    f.ell(-46, -16, 10, 6, '#c4302a')


def dish_salad(f):
    bowl(f, '#4f8a50', '#e6e1d4', '#c9b896')
    for x, y, c in ((-38, -26, '#6aa35b'), (-20, -30, '#3f7d4a'), (0, -28, '#6aa35b'), (20, -30, '#8ab860'),
                    (-28, -20, '#c43a3f'), (10, -22, '#c43a3f'), (30, -22, '#e0b040'), (-6, -20, '#f1e7d4')):
        f.ell(x, y, 16, 9, c)


def dish_pizza(f):
    f.shadow()
    f.poly([(-50, 10), (40, -26), (50, 14)], '#e8b060')
    f.poly([(-44, 8), (40, -20), (46, 10)], '#f0c860')
    f.poly([(36, -26), (52, -22), (54, 16), (48, 16)], '#b0702c')
    for x, y in ((-20, 2), (8, -8), (22, 4), (30, -12)):
        f.ell(x, y, 10, 6, '#b8302c')
    f.ell(-4, 0, 6, 4, '#3f6a44')


def tall_glass(f, drink, top):
    f.shadow(60, 14)
    f.poly([(-20, -66), (20, -66), (16, 14), (-16, 14)], '#e6eef0')
    f.poly([(-18, -48), (18, -48), (15, 12), (-15, 12)], drink)
    f.rect(-18, -48, 36, 3, top)
    f.rect(-16, -62, 2, 70, '#fbf8f1')
    f.rect(8, -86, 3, 44, '#c9563c')


def dish_coffee(f):
    tall_glass(f, '#6a4630', '#d9b890')
    for x, y in ((-10, -36), (4, -20)):
        f.rect(x, y, 9, 8, '#e6eef0')


def dish_lemonade(f):
    tall_glass(f, '#f6e8a0', '#fbf0c0')
    f.ell(10, -60, 16, 16, '#e0c030')
    f.ell(13, -57, 10, 10, '#f6e070')


def dish_steak(f):
    f.shadow()
    f.ell(-56, -26, 80, 40, '#3a1a0c')
    f.ell(-53, -28, 74, 34, '#6a3418')
    f.ell(-44, -26, 40, 12, '#8a4a24')
    for k in range(4):
        f.poly([(-44 + k * 16, -24), (-40 + k * 16, -24), (-48 + k * 16, 0), (-52 + k * 16, 0)], '#2a1208')
    f.ell(-30, -2, 26, 6, '#6a1e18')
    for k in range(9):
        f.rect(24 + (k % 3) * 9, -24 + (k // 3) * 9 - (k % 2) * 3, 5, 18, '#e8b860')
    f.ell(-10, 4, 14, 8, '#3f7d4a')


def dish_carbonara(f):
    f.shadow()
    f.ell(-52, -24, 104, 38, '#e8d090')
    for k in range(5):
        for a in range(0, 300, 12):
            r = math.radians(a)
            f.rect(-30 + k * 13 + 9 * math.cos(r), -10 - (k % 2) * 6 + 5 * math.sin(r), 2, 2, '#f8e8b0')
    for x, y in ((-20, -14), (6, -6), (22, -16), (-6, -20)):
        f.rect(x, y, 6, 5, '#b05a3c')
    f.ell(-6, -18, 14, 9, '#f5c84a')


def dish_sushi(f):
    f.shadow(140)
    f.rect(-70, -6, 140, 18, '#3a2a1c')
    f.rect(-70, -6, 140, 3, '#5a4230')
    for x, c in ((-56, '#f08a5d'), (-22, '#c43a3f'), (12, '#f5c84a'), (44, '#f08a5d')):
        f.ell(x, -18, 28, 16, '#fbf8f1')
        f.ell(x - 1, -24, 30, 12, c)
        f.rect(x + 4, -22, 20, 1, '#fbf8f1')
    f.ell(54, -2, 12, 8, '#6aa35b')


def dish_risotto(f):
    f.shadow()
    f.ell(-52, -24, 104, 38, '#e0cc98')
    f.l.speckle(*f.P(-44, -20), round(88 * f.s), round(28 * f.s), [hexc('#f4e6c0'), hexc('#c9b07a')], 0.25, 9)
    for x, y in ((-24, -14), (0, -20), (18, -10), (-8, -6)):
        f.ell(x, y, 14, 8, '#7a5236')
        f.ell(x + 3, y, 8, 4, '#9a6c47')
    f.ell(-4, -18, 8, 5, '#6aa35b')


def dish_fish(f):
    f.shadow()
    f.poly([(-56, -6), (-20, -26), (40, -22), (52, -8), (40, 6), (-20, 10)], '#c9a878')
    f.poly([(40, -14), (64, -28), (62, 10), (40, -4)], '#b08858')
    for k in range(5):
        f.rect(-36 + k * 14, -18, 2, 18, '#7a5236')
    f.ell(-46, -12, 6, 6, '#1b1c1a')
    f.ell(-62, 4, 16, 10, '#f6e070')


def dish_wine(f):
    f.shadow(50, 12)
    f.ell(-22, -72, 44, 46, '#e6eef0')
    f.l.over(lambda d: d.chord([*f.P(-20, -70), *f.P(20, -28)], 10, 170, fill=(110, 26, 40, 240)))
    f.rect(-1, -28, 2, 34, '#e6d9b8')
    f.ell(-16, 4, 32, 8, '#e6d9b8')
    f.rect(-16, -64, 2, 20, '#fbf8f1')


def dish_tiramisu(f):
    f.shadow()
    f.poly([(-44, -16), (36, -16), (52, -28), (-28, -28)], '#8a5a30')
    f.rect(-44, -16, 80, 30, '#f1e2c0')
    for y, c in ((-8, '#7a4a28'), (0, '#f6eacc'), (6, '#7a4a28')):
        f.rect(-44, y, 80, 3, c)
    f.poly([(36, -16), (52, -28), (52, 2), (36, 14)], '#d8c49c')
    f.l.speckle(*f.P(-40, -28), round(88 * f.s), round(10 * f.s), [hexc('#5a3418')], 0.2, 3)


def dish_cheesecake(f):
    f.shadow()
    f.poly([(30, -16), (50, -28), (50, 0), (30, 12)], '#e2cda1')
    f.rect(-50, -16, 80, 28, '#f6e7c3')
    f.rect(-50, 6, 80, 6, '#b5844a')
    f.poly([(-50, -16), (30, -16), (50, -28), (-18, -28)], '#fbf0d4')
    for k in range(9):
        f.rect(-40 + k * 9, -22 - (k % 3), 8, 3, '#a5233a')
    f.ell(10, -34, 11, 11, '#c4304a')


def mug(f, drink, top, body='#c43a3f', shade='#9a2a30'):
    f.shadow(70, 16)
    f.poly([(-24, -50), (24, -50), (22, 12), (-22, 12)], body)
    f.poly([(10, -50), (24, -50), (22, 12), (12, 12)], shade)
    f.ell(-24, -56, 48, 12, '#d9cbb0')
    f.ell(-21, -54, 42, 8, drink)
    f.ell(-12, -55, 16, 4, top)
    f.rect(24, -38, 12, 4, body)
    f.rect(32, -38, 4, 26, body)
    f.rect(24, -16, 12, 4, body)


def dish_cocoa(f):
    mug(f, '#6a3a22', '#f6efe0')
    for x, y in ((-6, -62), (4, -66)):
        f.ell(x, y, 8, 6, '#fbf8f1')
    f.rect(-30, -8, 6, 3, '#f1e7d4')


def dish_toastie(f):
    f.shadow()
    for dx, dy in ((-28, 2), (22, -2)):
        f.poly([(dx - 32, dy + 12), (dx - 28, dy - 22), (dx + 30, dy - 26), (dx + 32, dy + 8)], '#c98a3c')
        f.poly([(dx - 28, dy + 8), (dx - 24, dy - 18), (dx + 26, dy - 22), (dx + 28, dy + 4)], '#e8b860')
        f.rect(dx - 24, dy - 4, 50, 4, '#e8dcc8')
        f.rect(dx - 22, dy, 46, 3, '#a8243a')
        for k in range(3):
            f.rect(dx - 18 + k * 16, dy - 16, 8, 2, '#a86a2c')
    f.ell(48, 6, 14, 10, '#a8243a')


def dish_duck(f):
    f.shadow()
    f.ell(-54, -24, 86, 38, '#4a1e10')
    f.ell(-50, -26, 78, 32, '#8a3a1c')
    f.ell(-40, -24, 40, 10, '#b45a2c')
    for k in range(4):
        f.poly([(-40 + k * 16, -22), (-36 + k * 16, -22), (-42 + k * 16, 2), (-46 + k * 16, 2)], '#f0c070')
    for x, y in ((28, -18), (36, -4), (22, 2)):
        f.ell(x, y, 18, 12, '#f08a1e')
        f.ell(x + 4, y + 3, 10, 6, '#f6c050')
    f.rect(-24, -30, 10, 4, '#3f7d4a')


def dish_mulled(f):
    mug(f, '#6a1428', '#a8243a', '#3f6a44', '#2e5034')
    f.ell(-10, -58, 12, 6, '#f08a1e')
    f.rect(2, -70, 3, 22, '#7a4a28')
    f.rect(8, -66, 3, 18, '#7a4a28')


def dish_pudding(f):
    f.shadow()
    f.ell(-40, -24, 80, 40, '#6a3a1c')
    f.ell(-36, -30, 72, 30, '#8a5028')
    f.l.over(lambda d: d.chord([*f.P(-36, -40), *f.P(36, -16)], 180, 360, fill=(246, 239, 224, 255)))
    for x in (-24, -8, 8, 20):
        f.rect(x, -24, 4, 10, '#f6efe0')
    f.ell(-6, -44, 10, 8, '#c81e2a')
    f.ell(4, -46, 10, 8, '#c81e2a')
    f.ell(-2, -48, 14, 6, '#2e6a2a')


DISHES = {k[5:]: v for k, v in globals().items() if k.startswith('dish_')}


def write(path, layer):
    layer.img.save(path, optimize=True)
    with open(path, 'rb') as f:
        return hashlib.sha1(f.read()).hexdigest()[:8]


def main():
    out = os.path.join(OUT, 'table')
    os.makedirs(os.path.join(out, 'food'), exist_ok=True)
    base, flame = table()
    spec = {'w': TW, 'h': TH, 'anchor': 'top', 'layers': [
        {'src': 'table.png?v=' + write(os.path.join(out, 'table.png'), base), 'depth': 'near'},
        {'src': 'flame.png?v=' + write(os.path.join(out, 'flame.png'), flame), 'depth': 'near', 'class': 'flame'},
    ], 'slots': {}, 'food': {}}
    for who, (x, y, s) in PLATES.items():
        spec['slots']['plate' + who.capitalize()] = {'x': x, 'y': y, 'class': 'food'}
        for key, fn in DISHES.items():
            f = Sprite(s)
            fn(f)
            v = write(os.path.join(out, 'food', f'{key}-{who}.png'), f.l)
            spec['food'][f'{key}-{who}'] = {'src': f'food/{key}-{who}.png?v={v}', 'w': f.w, 'h': f.h, 'ox': f.ox, 'oy': f.oy}
    with open(os.path.join(out, 'scene.json'), 'w') as fh:
        json.dump(spec, fh, indent=1)
        fh.write('\n')


if __name__ == '__main__':
    main()
