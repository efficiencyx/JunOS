"""Annalie's shop, wardrobe.html's fitting room. writes
webapp/scene/px/boutique/"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from make_diners import arch, city  # noqa: E402
from px import OUT, H, W, Layer, garland, hexc, mix, png, save, snow_sill  # noqa: E402

WALL = ['#5c5068', '#4e4458', '#40384b', '#322b3b']
VELVET = ['#26101f', '#3c1531', '#5a2549', '#743a63', '#8e4f7b']
FLOOR = 470
WIN = (586, 64, 180, 332)
MAGENTA = '#b8508f'


def wall(c):
    c.ramp(0, 0, W, FLOOR, WALL, lambda x, y: 0.15 + y / FLOOR * 0.5 + abs(x - 300) / W * 0.4)
    for x in range(14, W, 44):
        for y in range(24, 330, 40):
            c.point(x, y, '#5f536b')
            c.point(x + 22, y + 20, '#5f536b')
    c.rect(0, 330, W, 4, '#5f546b')
    c.rect(0, 334, W, 1, '#2a2432')
    c.ramp(0, 335, W, FLOOR - 335, ['#3a3244', '#2f2839'], lambda x, y: (y - 335) / (FLOOR - 335))
    for x in range(0, W, 64):
        c.rect(x + 6, 348, 52, 100, '#352e40')
        c.rect(x + 6, 348, 52, 1, '#463e52')
        c.rect(x + 6, 348, 1, 100, '#463e52')
        c.rect(x + 57, 349, 1, 99, '#28222f')
    c.rect(0, FLOOR - 14, W, 14, '#2c2536')
    c.rect(0, FLOOR - 14, W, 1, '#4a4054')


def floor(c):
    c.ramp(0, FLOOR, W, H - FLOOR, ['#6a5d47', '#5a4f45', '#4a4041', '#3a3239', '#2b2431'],
           lambda x, y: (y - FLOOR) / (H - FLOOR) * 0.8 + x / W * 0.2)
    y, gap = FLOOR, 6
    while y < H:
        c.rect(0, y, W, 1, '#1e1824')
        for k, x in enumerate(range((y * 37) % 211, W, 211 + (y % 3) * 40)):
            c.rect(x, y + 1, 1, gap - 1, '#2a2230')
        y += gap
        gap = round(gap * 1.16) + 2
    c.rect(0, FLOOR, W, 2, '#8a7c66')


def track(c):
    c.rect(40, 18, 740, 5, '#1b1724')
    c.rect(40, 18, 740, 1, '#3a3445')
    for x in (110, 250, 400, 540):
        c.rect(x, 23, 4, 8, '#1b1724')
        c.poly([(x - 8, 31), (x + 12, 31), (x + 18, 52), (x - 2, 56)], '#2a2432')
        c.poly([(x - 8, 31), (x - 4, 31), (x + 2, 55), (x - 2, 56)], '#4a4356')
        c.poly([(x - 2, 56), (x + 18, 52), (x + 16, 58), (x, 61)], '#ffd9a8')
        c.glow(x + 10, 70, 70, 50, '#ffb87a', 34)


def booth(c):
    c.rect(144, 92, 112, 10, '#241d2e')
    c.rect(144, 92, 112, 1, '#4a4054')
    c.ramp(150, 102, 100, 380, VELVET, lambda x, y: [0.2, 0.55, 0.95, 0.7, 0.35, 0.1, 0.5, 0.9, 0.6, 0.25][(x - 150) // 10] - (y - 102) / 1400,
           mask=lambda x, y: y < 478 - (x - 150) // 10)
    for x in range(152, 250, 14):
        c.rect(x, 96, 5, 7, '#a49eaa')
    c.over(lambda d: d.ellipse([150, 470, 260, 486], fill=(14, 10, 21, 120)))
    c.glow(200, 300, 100, 170, '#ffc79a', 14)


GARMENTS = [
    (292, '#7d7660', '#3f3a2c', '#e2dcc4', 'coat'),
    (344, '#a04a86', '#4f1f42', '#ffc6e9', 'dress'),
    (396, '#3f5f5c', '#223634', '#c8ece7', 'shirt'),
    (446, '#5a4a3a', '#2c241c', '#c8b49a', 'jacket'),
]


def garment(c, cx, top, base, dark, hi, kind):
    c.line([(cx, top - 14), (cx, top - 4)], '#a19cab')
    c.line([(cx - 26, top + 6), (cx, top - 4), (cx + 26, top + 6)], '#a19cab', 2)
    if kind == 'dress':
        pts = [(cx - 14, top), (cx - 5, top), (cx, top + 8), (cx + 5, top), (cx + 14, top), (cx + 16, top + 32),
               (cx + 10, top + 52), (cx + 30, top + 170), (cx - 30, top + 170), (cx - 10, top + 52), (cx - 16, top + 32)]
        bottom = top + 170
    elif kind == 'shirt':
        pts = [(cx - 12, top), (cx - 26, top + 6), (cx - 38, top + 50), (cx - 28, top + 54), (cx - 22, top + 30),
               (cx - 22, top + 124), (cx + 22, top + 124), (cx + 22, top + 30), (cx + 28, top + 54), (cx + 38, top + 50),
               (cx + 26, top + 6), (cx + 12, top), (cx, top + 12)]
        bottom = top + 124
    else:
        long_ = 190 if kind == 'coat' else 112
        pts = [(cx - 12, top), (cx - 28, top + 8), (cx - 40, top + 96), (cx - 30, top + 99), (cx - 24, top + 40),
               (cx - 27, top + long_), (cx + 27, top + long_), (cx + 24, top + 40), (cx + 30, top + 99),
               (cx + 40, top + 96), (cx + 28, top + 8), (cx + 12, top), (cx, top + 16)]
        bottom = top + long_
    c.over(lambda d: d.polygon([(x + 7, y + 4) for x, y in pts], fill=(14, 10, 21, 90)))
    c.poly(pts, base)
    sheet = Layer(c.w, c.h)
    sheet.poly(pts, '#ffffff')
    m = sheet.img.load()
    px = c.img.load()
    D, Hh = hexc(dark), hexc(hi)
    for y in range(top - 2, bottom + 2):
        row = [x for x in range(cx - 44, cx + 45) if m[x, y][3]]
        if not row:
            continue
        l, r = row[0], row[-1]
        for x in row:
            if x <= l + 1:
                px[x, y] = mix(base, hi, .45)
            elif x >= r - 1:
                px[x, y] = D
            elif x > cx + (r - cx) * 0.35 and (x + y) % 2 == 0:
                px[x, y] = mix(base, dark, .5)
    for fx in (-9, 4, 13):
        c.line([(cx + fx, top + 60), (cx + fx * 1.6, bottom - 3)], mix(base, dark, .6))
    if kind in ('coat', 'jacket'):
        c.poly([(cx - 12, top), (cx, top + 16), (cx - 6, top + 44), (cx - 16, top + 12)], mix(base, hi, .25))
        c.poly([(cx + 12, top), (cx, top + 16), (cx + 6, top + 44), (cx + 16, top + 12)], mix(base, dark, .35))
        for by in range(top + 50, bottom - 20, 22):
            c.rect(cx + 2, by, 2, 2, dark)
    if kind == 'dress':
        c.rect(cx - 11, top + 50, 22, 3, mix(base, dark, .55))
        c.rect(cx + 20, top + 60, 7, 10, '#efe7d2')
        c.line([(cx + 23, top + 56), (cx + 23, top + 60)], '#efe7d2')
    if kind == 'shirt':
        c.line([(cx - 20, top + 118), (cx + 20, top + 118)], dark)


def rail(c):
    x0, x1, top = 266, 474, 188
    for x in (x0, x1):
        c.rect(x, top, 6, FLOOR + 30 - top, '#3a3445')
        c.rect(x, top, 2, FLOOR + 30 - top, '#5b5466')
        c.rect(x - 16, FLOOR + 28, 38, 5, '#2a2432')
        c.rect(x - 16, FLOOR + 28, 38, 1, '#5b5466')
    c.over(lambda d: d.ellipse([x0 - 30, FLOOR + 26, x1 + 40, FLOOR + 44], fill=(14, 10, 21, 110)))
    c.rect(x0 - 4, top - 4, x1 - x0 + 14, 7, '#5d5768')
    c.rect(x0 - 4, top - 3, x1 - x0 + 14, 2, '#b3adb9')
    c.rect(x0 - 4, top + 2, x1 - x0 + 14, 1, '#211c2a')
    for cx, base, dark, hi, kind in GARMENTS:
        garment(c, cx, top + 20, base, dark, hi, kind)
    for i, (bx, col) in enumerate(((278, '#6b4a5f'), (326, '#3f5f5c'), (374, '#8a7c66'), (422, '#a04a86'))):
        c.over(lambda d, bx=bx: d.rectangle([bx + 4, FLOOR + 14, bx + 50, FLOOR + 18], fill=(14, 10, 21, 110)))
        for k in range(3):
            y = FLOOR + 4 - k * 11
            c.rect(bx + k % 2, y, 44, 10, mix(col, '#000000', k * .1))
            c.rect(bx + k % 2, y, 44, 1, mix(col, '#ffffff', .25))
            c.rect(bx + k % 2 + 43, y, 1, 10, mix(col, '#000000', .45))


def shelf(c):
    x, y, w = 276, 128, 196
    c.rect(x, y, w, 6, '#6a5040')
    c.rect(x, y, w, 1, '#a08870')
    c.rect(x, y + 6, w, 1, '#2a1e18')
    c.shade(x + 4, y + 7, w, 5, 70)
    for bx in (x + 14, x + w - 24):
        c.poly([(bx, y + 6), (bx + 10, y + 6), (bx + 2, y + 18), (bx, y + 18)], '#2c1d14')
    for bx, bw, bh, col in ((x + 10, 46, 30, '#e8d8c8'), (x + 16, 34, 18, '#b8508f')):
        top = y - bh - (30 if col == '#b8508f' else 0)
        c.rect(bx, top, bw, bh, col)
        c.rect(bx, top, bw, 3, mix(col, '#000000', .2))
        c.rect(bx + bw - 3, top, 3, bh, mix(col, '#000000', .3))
        c.rect(bx, top + bh // 2, bw, 2, mix(col, '#ffffff', .3) if col == '#b8508f' else '#b8508f')
    hx = x + 120
    c.ell(hx - 34, y - 10, 70, 12, '#3a3044')
    c.ell(hx - 34, y - 12, 70, 10, '#4f4258')
    c.ell(hx - 18, y - 34, 38, 28, '#4f4258')
    c.rect(hx - 18, y - 18, 38, 5, '#b8508f')
    c.ell(hx - 14, y - 32, 12, 8, '#6a5c74')
    c.rect(x + 170, y - 26, 3, 26, '#2a2432')
    c.ell(x + 162, y - 40, 20, 16, '#d8cdb8')
    c.ell(x + 162, y - 40, 8, 6, '#efe7d2')


def mirror(c):
    cx, top, r, bottom = 530, 92, 36, FLOOR + 20
    outer = arch(cx, top, r + 9, bottom)
    glass = arch(cx, top + 9, r, bottom - 16)
    c.over(lambda d: d.polygon([(cx - 40, bottom), (cx + 52, bottom), (cx + 74, bottom + 14), (cx - 34, bottom + 14)], fill=(14, 10, 21, 120)))
    c.over(lambda d: d.polygon([(cx + 45, top + 40), (cx + 54, top + 50), (cx + 54, FLOOR - 14), (cx + 45, FLOOR - 14)], fill=(14, 10, 21, 70)))
    c.ramp(cx - r - 9, top, 2 * r + 18, bottom - top, ['#a08870', '#6a5040', '#3a2a20', '#1b1410'],
           lambda x, y: (x - cx + r + 9) / (2 * r + 18) * 0.8 + 0.1, mask=outer)
    c.ramp(cx - r, top + 9, 2 * r, bottom - top, ['#7d7488', '#5a5266', '#3e3748', '#2a2433'],
           lambda x, y: (y - top) / (bottom - top) * 0.7 + (x - cx + r) / (4 * r), mask=glass)
    inner = arch(cx, top + 6, r + 3, bottom - 13)
    c.ramp(cx - r - 3, top + 6, 2 * r + 6, bottom - top, ['#e0bb70', '#9c7b3c'], lambda x, y: (x - cx + r) / (2 * r),
           mask=lambda x, y: inner(x, y) and not glass(x, y))
    fy = top + 9 + round((bottom - top) * 0.62)
    c.ramp(cx - r, fy, 2 * r, bottom - 16 - fy, ['#3a3040', '#2a2430', '#1e1a24'], lambda x, y: (y - fy) / (bottom - 16 - fy), mask=glass)
    c.rect(cx - r, fy, 2 * r, 1, '#6a6070')
    c.glow(cx - 10, top + 40, 26, 18, '#ffb87a', 70)
    c.over(lambda d: d.polygon([(cx - r, top + 150), (cx + r, top + 80), (cx + r, top + 104), (cx - r, top + 182)], fill=(242, 236, 255, 26)))
    c.over(lambda d: d.polygon([(cx - r, top + 196), (cx + r, top + 132), (cx + r, top + 140), (cx - r, top + 206)], fill=(242, 236, 255, 18)))
    for fx in (cx - 30, cx + 24):
        c.rect(fx, bottom, 8, 6, '#2a1e18')
        c.rect(fx, bottom, 8, 1, '#a08870')


def window(c):
    x, y, w, h = WIN
    c.box(x - 10, y - 10, w + 20, h + 20, '#1b1724', '#2f2a3a', '#120e18', '#0c0a10')
    c.cut(lambda px, py: x <= px < x + w and y <= py < y + h)
    c.rect(x + 88, y, 5, h, '#241f2c')
    c.rect(x, y + 168, w, 5, '#241f2c')
    c.rect(x, y + 168, w, 1, '#3a3445')
    c.rect(x - 14, y + h + 8, w + 28, 8, '#2a2432')
    c.rect(x - 14, y + h + 8, w + 28, 1, '#5b5466')
    c.over(lambda d: d.polygon([(x, y + 60), (x + 60, y), (x + 90, y), (x, y + 96)], fill=(207, 216, 228, 26)))
    c.over(lambda d: d.polygon([(x + 93, y + 240), (x + w, y + 150), (x + w, y + 180), (x + 93, y + 270)], fill=(207, 216, 228, 20)))
    sx, sy = x + 136, y + 30
    c.glow(sx, sy + 30, 70, 50, MAGENTA, 50)
    hook = [(sx, sy + 14), (sx, sy + 8), (sx + 5, sy + 4), (sx + 5, sy - 2), (sx, sy - 6), (sx - 5, sy - 2)]
    tri = [(sx, sy + 14), (sx - 38, sy + 38), (sx + 38, sy + 38), (sx, sy + 14)]
    c.line([(sx, sy - 40), (sx, sy - 6)], '#3a3445')
    for pts in (hook, tri):
        c.line(pts, MAGENTA, 3)
        c.line(pts, '#f7bfe0', 1)


def plant(c):
    x = 820
    for i, (dx, dy, col) in enumerate(((-24, -90, '#2d4a34'), (18, -110, '#3a5e40'), (-4, -130, '#4c7a50'), (30, -70, '#2d4a34'), (-30, -50, '#3a5e40'))):
        c.line([(x, FLOOR - 10), (x + dx, FLOOR - 10 + dy)], '#2a3a24', 2)
        c.ell(x + dx - 10, FLOOR - 16 + dy, 22, 12, col)
        c.ell(x + dx - 8, FLOOR - 16 + dy, 10, 4, mix(col, '#ffffff', .2))
    c.over(lambda d: d.ellipse([x - 30, FLOOR + 22, x + 40, FLOOR + 34], fill=(14, 10, 21, 110)))
    c.poly([(x - 24, FLOOR - 12), (x + 24, FLOOR - 12), (x + 18, FLOOR + 28), (x - 18, FLOOR + 28)], '#8a6f96')
    c.poly([(x + 8, FLOOR - 12), (x + 24, FLOOR - 12), (x + 18, FLOOR + 28), (x + 6, FLOOR + 28)], '#5d4a68')
    c.rect(x - 26, FLOOR - 16, 52, 5, '#a08aac')


def stool(c):
    x = 676
    c.over(lambda d: d.ellipse([x - 40, FLOOR + 50, x + 50, FLOOR + 66], fill=(14, 10, 21, 120)))
    for lx in (x - 28, x + 26):
        c.rect(lx, FLOOR + 10, 4, 48, '#2a2030')
    c.ell(x - 40, FLOOR - 4, 84, 22, '#5a2549')
    c.ell(x - 40, FLOOR - 8, 84, 20, '#743a63')
    c.ell(x - 30, FLOOR - 6, 40, 6, '#8e4f7b')
    c.rect(x - 14, FLOOR - 26, 34, 20, '#d8cdb8')
    c.rect(x - 14, FLOOR - 26, 34, 3, MAGENTA)
    c.rect(x + 18, FLOOR - 26, 2, 20, '#a8977a')
    c.line([(x - 4, FLOOR - 26), (x + 2, FLOOR - 36), (x + 8, FLOOR - 26)], '#1b1724')


FOLD = [0, .55, .8, .3, 0, .45, .7, .2, 0]
CSS = os.path.join(os.path.dirname(__file__), '..', '..', 'webapp', 'css', 'pages', 'wardrobe.css')


def curtain_tile():
    t = Layer(96, 320)
    n = len(FOLD) - 1
    t.ramp(0, 0, 96, 320, VELVET, lambda x, y: (lambda k: FOLD[int(k)] + (FOLD[min(int(k) + 1, n)] - FOLD[int(k)]) * (k % 1))(x / 96 * n) - y / 1600)
    for x in (6, 18, 33, 46, 58, 70, 83, 93):
        t.over(lambda d, x=x: d.line([(x, 0), (x, 319)], fill=(18, 6, 15, 70)))
    for x in (13, 26, 51, 77):
        t.over(lambda d, x=x: d.line([(x, 0), (x, 319)], fill=(165, 95, 138, 40)))
    t.over(lambda d: [d.line([(0, y), (95, y)], fill=(0, 0, 0, round(115 * ((y - 150) / 170) ** 1.4))) for y in range(150, 320)])
    t.over(lambda d: [d.line([(0, y), (95, y)], fill=(255, 255, 255, round(18 * (1 - y / 40)))) for y in range(0, 40)])
    return t


def main():
    # css backgrounds can't read scene.json, so the tile's ?v= goes
    # straight into wardrobe.css
    src = png(os.path.join(OUT, 'boutique'), 'curtain', curtain_tile())
    with open(CSS) as f:
        css = f.read()
    with open(CSS, 'w') as f:
        f.write(re.sub(r'url\([^)]*scene/[^)]*curtain[^)]*\)', f'url(../../scene/px/boutique/{src})', css))
    back = Layer()
    wall(back)
    floor(back)
    track(back)
    window(back)
    booth(back)
    shelf(back)
    mirror(back)
    plant(back)
    near = Layer()
    rail(near)
    stool(near)
    spill = Layer()
    spill.over(lambda d: d.polygon([(WIN[0], FLOOR + 4), (WIN[0] + WIN[2], FLOOR + 4), (WIN[0] + WIN[2] - 60, H), (WIN[0] - 200, H)], fill=(255, 255, 255, 110)))
    x, y, w, h = WIN
    sil, lit = city([(x, 290, 34, 0), (x + 40, 240, 26, 0), (x + 70, 300, 40, 0), (x + 116, 220, 30, 0), (x + 150, 270, 30, 0)],
                    [(x + 10, 300), (x + 48, 252), (x + 52, 280), (x + 124, 236), (x + 128, 270), (x + 84, 316)], y + h)
    xmas = Layer()
    garland(xmas, x - 14, x + w + 14, y - 16, 22, 1)
    snow_sill(xmas, x - 14, y + h + 8, w + 28)
    save('boutique', [
        ('sky', None, {'depth': 'far', 'window': list(WIN)}),
        ('city', sil, {'depth': 'far', 'tint': 'city'}),
        ('lights', lit, {'depth': 'far', 'opacity': 'lit'}),
        ('back', back, {'depth': 'mid'}),
        ('xmas', xmas, {'depth': 'mid', 'holiday': 'xmas'}),
        ('spill', spill, {'depth': 'mid', 'tint': 'horizon', 'opacity': 'day'}),
        ('rail', near, {'depth': 'near'}),
    ], {'key': {'x': 17, 'y': -4, 'r': 96}, 'focus': [50, 50]})


if __name__ == '__main__':
    main()
