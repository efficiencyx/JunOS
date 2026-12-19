"""karaoke booth (karaoke.html, watch.html) and the table she sits
behind. writes webapp/scene/px/lounge/ and lounge-front/"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
from px import H, Layer, garland, hexc, mix, save  # noqa: E402

# wide on purpose. the page scales it off the height, the panel
# folding away shows more room instead of zooming in (good to 2.4:1)
LW = 1536
FLOOR = 422
CYAN = '#8ce6ff'
PINK = '#ff5fae'
VINYL = ['#3a0f22', '#5a1a34', '#7c2c49', '#8e3455']


def foam(c):
    c.rect(0, 0, LW, FLOOR, '#1c1828')
    for ty in range(0, FLOOR, 22):
        for tx in range(0, LW, 22):
            if (tx // 22 + ty // 22) % 2:
                for k in range(0, 22, 4):
                    c.rect(tx, ty + k, 22, 2, '#241f32')
                    c.rect(tx, ty + k + 2, 22, 1, '#141120')
            else:
                for k in range(0, 22, 4):
                    c.rect(tx + k, ty, 2, 22, '#241f32')
                    c.rect(tx + k + 2, ty, 1, 22, '#141120')
    c.rect(0, FLOOR - 6, LW, 6, '#2b2438')
    c.rect(0, FLOOR - 6, LW, 1, '#3b3348')


def carpet(c):
    c.ramp(0, FLOOR, LW, H - FLOOR, ['#2a2236', '#1e1828', '#120e1a'], lambda x, y: (y - FLOOR) / (H - FLOOR))
    rnd = random.Random(2)
    for _ in range(900):
        x, y = rnd.randrange(LW), rnd.randrange(FLOOR + 2, H)
        c.point(x, y, rnd.choice(['#3a2a4a', '#2a3a4a', '#4a2a3a']))


def screen(c):
    x, y, w, h = 480, 131, 286, 172
    c.rect(x - 8, y - 8, w + 16, h + 16, '#0a0912')
    c.rect(x - 8, y - 8, w + 16, 1, '#2a2638')
    c.ramp(x, y, w, h, ['#3a8aa8', '#5ab8d0', '#2a6a8a', '#1a3a5a'], lambda px_, py: (px_ - x) / w * 0.5 + (py - y) / h * 0.5)
    for lx, ly, lw in ((x + 36, y + 98, 150), (x + 36, y + 116, 96)):
        c.rect(lx, ly, lw, 7, '#c8f0ff')
        c.rect(lx, ly, lw * 2 // 3, 7, '#ff9fd0')
    c.rect(x + 36, y + 30, 60, 4, '#a8e0f0')
    for sy in range(y, y + h, 3):
        c.over(lambda d, sy=sy: d.line([(x, sy), (x + w - 1, sy)], fill=(5, 8, 16, 46)))
    c.rect(x + w // 2 - 30, y + h + 8, 60, 6, '#0a0912')
    c.rect(x + w // 2 - 4, y + h + 8, 8, 30, '#0a0912')
    cab_y = 352
    c.over(lambda d: d.rectangle([x + 34, FLOOR - 2, x + w - 6, FLOOR + 8], fill=(4, 3, 8, 140)))
    c.box(x + 20, cab_y, w - 40, FLOOR - cab_y, '#221d2c', '#342e3f', '#141020', '#0a0810')
    c.rect(x + w // 2 - 1, cab_y + 4, 2, FLOOR - cab_y - 8, '#141020')
    c.box(x + 40, cab_y - 22, 120, 22, '#2b2536', '#4a4258', '#171320', '#0d0a14')
    for k in range(10):
        c.rect(x + 50 + k * 6, cab_y - 14, 4, 6, ['#3aff9a', '#3aff9a', '#3aff9a', '#3aff9a', '#3aff9a', '#ffd04a', '#ffd04a', '#ff5a5a', '#2a2a2a', '#2a2a2a'][k])
    c.ell(x + 128, cab_y - 17, 12, 12, '#4a4258')
    c.point(x + 134, cab_y - 15, '#c8c0d8')
    c.line([(x + 100, cab_y), (x + 96, FLOOR + 4), (x + 60, FLOOR + 8)], '#0a0810', 2)


def sign(c):
    x, y = 958, 172
    c.glow(x, y, 90, 80, PINK, 70)
    caps = [(x - 11, y - 30), (x - 11, y - 8), (x - 9, y - 2), (x, y + 2), (x + 9, y - 2), (x + 11, y - 8), (x + 11, y - 30), (x + 9, y - 36), (x, y - 40), (x - 9, y - 36), (x - 11, y - 30)]
    cradle = [(x - 21, y - 14), (x - 19, y - 2), (x - 12, y + 8), (x, y + 12), (x + 12, y + 8), (x + 19, y - 2), (x + 21, y - 14)]
    stem = [(x, y + 12), (x, y + 28)]
    base = [(x - 14, y + 32), (x + 14, y + 32)]
    for shape in (caps, cradle, stem, base):
        c.line(shape, PINK, 5)
    for shape in (caps, cradle, stem, base):
        c.line(shape, '#ffd4ea', 1)
    for gy in range(y - 30, y - 6, 6):
        c.line([(x - 8, gy), (x + 8, gy)], '#7a2a52')


def speaker(c, cone):
    x, top = 1012, 186
    c.rect(x + 24, top + 140, 6, FLOOR - top - 150, '#2a2436')
    c.rect(x + 24, top + 140, 2, FLOOR - top - 150, '#4a4258')
    for dx in (-30, 30):
        c.line([(x + 27, FLOOR - 40), (x + 27 + dx, FLOOR + 6)], '#241f2e', 3)
    c.over(lambda d: d.ellipse([x - 10, FLOOR, x + 66, FLOOR + 12], fill=(4, 3, 8, 120)))
    body = [(x - 20, top), (x + 76, top - 4), (x + 70, top + 142), (x - 12, top + 146)]
    c.poly(body, '#221d2c')
    c.poly([(x + 28, top - 2), (x + 76, top - 4), (x + 70, top + 142), (x + 28, top + 144)], '#171320')
    c.poly([(x - 20, top), (x - 12, top), (x - 6, top + 146), (x - 12, top + 146)], '#3a3445')
    c.line(body + [body[0]], '#433b52')
    c.poly([(x + 4, top + 12), (x + 52, top + 10), (x + 48, top + 32), (x + 8, top + 34)], '#100d18')
    c.poly([(x + 12, top + 16), (x + 44, top + 15), (x + 41, top + 28), (x + 15, top + 29)], '#2b2536')
    c.rect(x + 14, top + 126, 36, 6, '#07060c')
    c.point(x + 64, top + 10, CYAN)
    cx, cy = x + 28, top + 82
    cone.ell(cx - 33, cy - 33, 66, 66, '#0b0912')
    cone.ramp(cx - 30, cy - 30, 60, 60, ['#4a4258', '#2b2536', '#171320', '#0b0912'],
              lambda px_, py: math.hypot(px_ - cx + 10, py - cy + 10) / 50,
              mask=lambda px_, py: (px_ - cx) ** 2 + (py - cy) ** 2 <= 900)
    cone.d.ellipse([cx - 23, cy - 23, cx + 23, cy + 23], outline=(10, 8, 16, 200), width=3)
    cone.ramp(cx - 10, cy - 10, 20, 20, ['#6a6078', '#3a3445', '#1a1622'], lambda px_, py: math.hypot(px_ - cx + 4, py - cy + 4) / 14,
              mask=lambda px_, py: (px_ - cx) ** 2 + (py - cy) ** 2 <= 100)
    cone.d.arc([cx - 27, cy - 27, cx + 27, cy + 27], 200, 260, fill=(158, 147, 176, 90), width=2)
    return cx, cy


def ball(c):
    x, y, r = 846, 46, 14
    c.line([(x, 0), (x, y - r)], '#2a2436')
    for py in range(y - r, y + r + 1):
        for px_ in range(x - r, x + r + 1):
            if (px_ - x) ** 2 + (py - y) ** 2 <= r * r:
                lit = (px_ - x) * -0.6 + (py - y) * -0.6 > 0
                facet = ((px_ // 3) + (py // 3)) % 3
                c.point(px_, py, ['#c8c0d8', '#8a8098', '#e8f8ff'][facet] if lit else ['#4a4258', '#2b2536', '#6a6078'][facet])
    rnd = random.Random(7)
    for _ in range(60):
        a = rnd.uniform(0, math.tau)
        d = rnd.uniform(60, 420)
        sx, sy = round(x + math.cos(a) * d * 1.4), round(y + 30 + abs(math.sin(a)) * d * 0.6)
        if sy < FLOOR - 8:
            col = rnd.choice([CYAN, PINK, '#ffffff'])
            c.rect(sx, sy, 2, 2, col)
            c.over(lambda dr, sx=sx, sy=sy, col=col: dr.rectangle([sx - 1, sy - 1, sx + 2, sy + 2], fill=hexc(col, 60)))


def records(c):
    for i, (x, col) in enumerate(((230, '#c84a6a'), (300, '#4a8ac8'), (370, '#d8a84a'))):
        y = 170 + (i % 2) * 8
        c.over(lambda d, x=x, y=y: d.rectangle([x + 3, y + 3, x + 56, y + 56], fill=(4, 3, 8, 110)))
        c.box(x, y, 54, 54, '#2b2536', '#4a4258', '#171320', '#0d0a14')
        c.rect(x + 4, y + 4, 46, 46, mix(col, '#000000', .3))
        c.ell(x + 9, y + 9, 36, 36, '#111018')
        c.ell(x + 21, y + 21, 12, 12, col)
        c.ell(x + 25, y + 25, 4, 4, '#111018')
        c.d.arc([x + 12, y + 12, x + 41, y + 41], 200, 250, fill=(90, 86, 110, 255))


def door(c):
    x, y, w = 1100, 160, 106
    bot = FLOOR - 4
    c.box(x - 8, y - 8, w + 16, bot - y + 8, '#2b2438', '#3b3348', '#1a1622', '#0d0a14')
    c.rect(x - 8, bot, w + 16, 4, '#1a1622')
    c.ramp(x, y, w, bot - y, ['#4a2a3a', '#3a1f2e', '#2a1622', '#1c0e18'], lambda px_, py: (px_ - x) / w * 0.7 + (py - y) / 900)
    for ty in range(y + 12, bot - 8, 22):
        for tx in range(x + 10, x + w - 6, 20):
            ox = 10 if (ty - y) // 22 % 2 else 0
            if x + 4 < tx + ox < x + w - 4:
                c.rect(tx + ox, ty, 2, 2, '#14080e')
                c.point(tx + ox, ty, '#6a3a52')
    c.rect(x, y, w, 1, '#5a3448')
    c.rect(x, y, 1, bot - y, '#5a3448')
    c.rect(x + w - 1, y, 1, bot - y, '#0d0610')
    px_, py, r = x + w // 2, y + 58, 19
    c.ell(px_ - r - 3, py - r - 3, 2 * r + 6, 2 * r + 6, '#6a6078')
    c.ell(px_ - r - 3, py - r - 3, 2 * r + 6, 2 * r + 4, '#8a8098')
    c.ramp(px_ - r, py - r, 2 * r, 2 * r, ['#ffd9a8', '#ffb27a', '#c87a4a'], lambda qx, qy: (qy - py + r) / (2 * r),
           mask=lambda qx, qy: (qx - px_) ** 2 + (qy - py) ** 2 <= r * r)
    c.over(lambda d: d.line([(px_ - 8, py + 6), (px_ + 6, py - 8)], fill=(255, 255, 255, 120), width=2))
    c.glow(px_, py, 34, 34, '#ffb27a', 40)
    c.rect(x + 8, y + 150, 10, 34, '#6a6078')
    c.rect(x + 8, y + 150, 3, 34, '#c8c0d8')
    c.rect(x + 11, y + 162, 14, 5, '#8a8098')
    c.rect(x + 11, y + 162, 14, 1, '#c8c0d8')
    c.rect(px_ - 9, y + 92, 18, 10, '#c8a860')
    c.rect(px_ - 9, y + 92, 18, 1, '#f0d890')
    c.rect(px_ - 3, y + 94, 2, 6, '#2a2010')
    c.rect(px_ + 1, y + 94, 3, 2, '#2a2010')
    c.rect(px_ + 2, y + 96, 2, 4, '#2a2010')
    c.rect(x + 2, bot - 3, w - 4, 3, '#ffb27a')
    c.glow(x + w // 2, bot + 6, 70, 14, '#ffb27a', 70)
    c.rect(x + w // 2 - 22, y - 34, 44, 14, '#0e3a22')
    c.rect(x + w // 2 - 20, y - 32, 40, 10, '#2acb6a')
    c.rect(x + w // 2 - 16, y - 30, 6, 6, '#e8fff0')
    c.rect(x + w // 2 - 6, y - 29, 22, 4, '#e8fff0')
    c.glow(x + w // 2, y - 26, 50, 26, '#2acb6a', 50)
    hx = 1262
    c.rect(hx + 2, 204, 6, 4, '#8a8098')
    c.rect(hx + 4, 208, 2, 8, '#8a8098')
    c.poly([(hx - 8, 214), (hx + 18, 214), (hx + 26, 330), (hx - 16, 332)], '#2a2e3a')
    c.poly([(hx + 6, 214), (hx + 18, 214), (hx + 26, 330), (hx + 10, 331)], '#1c1f28')
    c.poly([(hx - 8, 214), (hx - 2, 214), (hx - 10, 331), (hx - 16, 332)], '#3a4050')
    c.poly([(hx - 2, 214), (hx + 5, 226), (hx + 12, 214)], '#141018')
    c.over(lambda d: d.polygon([(hx + 26, 330), (hx + 34, 334), (hx + 24, 216), (hx + 18, 214)], fill=(4, 3, 8, 90)))


def banquette(c):
    right = 896
    c.rect(0, 452, right - 10, 75, VINYL[1])
    c.ramp(0, 452, right - 10, 75, VINYL[:3], lambda x, y: (y - 452) / 90 + 0.2)
    for x in range(-60, right - 20, 88):
        c.rect(x + 80, 456, 2, 68, '#180814')
        c.rect(x + 82, 456, 1, 68, VINYL[2])
    c.rect(0, 446, right, 9, VINYL[3])
    c.rect(0, 446, right, 1, '#b24a72')
    c.rect(0, 455, right, 1, '#2a0a18')
    c.ramp(0, 527, right, H - 527, [VINYL[3], VINYL[2], VINYL[1], VINYL[0]], lambda x, y: (y - 527) / 120)
    c.rect(0, 527, right, 2, '#b24a72')
    for x in range(-60, right, 177):
        c.rect(x + 160, 531, 2, H - 531, '#180814')
    c.ramp(right - 14, 452, 18, H - 452, [VINYL[2], VINYL[0]], lambda x, y: (x - right + 14) / 18)
    c.over(lambda d: d.rectangle([0, 530, right, 536], fill=(10, 4, 8, 90)))


def table():
    f = Layer(LW, H)
    cx, cy, rx, ry = 768, 634, 499, 122
    inside = lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
    f.ramp(cx - rx, cy - ry, 2 * rx, 2 * ry, ['#2a2436', '#1e1a28', '#141020', '#0d0a14'], lambda x, y: (y - cy + ry) / 140 + abs(x - cx) / 1400, mask=inside)
    f.d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], outline=(77, 68, 89, 255), width=2)
    f.d.arc([cx - rx, cy - ry, cx + rx, cy + ry], 200, 248, fill=(159, 217, 234, 70), width=2)
    f.over(lambda d: d.polygon([(560, 520), (700, 514), (640, 600), (470, 610)], fill=(159, 217, 234, 12)))
    bx, by = 370, 556
    f.over(lambda d: d.polygon([(bx + 4, by + 22), (bx + 116, by + 14), (bx + 118, by + 30), (bx + 6, by + 38)], fill=(4, 3, 8, 120)))
    f.poly([(bx, by + 4), (bx + 112, by - 6), (bx + 114, by + 18), (bx + 2, by + 28)], '#8c3f60')
    f.poly([(bx, by + 4), (bx + 112, by - 6), (bx + 112, by - 2), (bx, by + 8)], '#c1748f')
    f.poly([(bx + 2, by + 28), (bx + 114, by + 18), (bx + 114, by + 22), (bx + 2, by + 32)], '#e8dcc8')
    f.line([(bx + 56, by - 1), (bx + 58, by + 23)], '#5a2440', 2)
    rx_, ry_ = 488, 572
    f.poly([(rx_, ry_), (rx_ + 40, ry_ + 8), (rx_ + 37, ry_ + 20), (rx_ - 3, ry_ + 12)], '#211b2b')
    f.line([(rx_, ry_), (rx_ + 40, ry_ + 8)], '#3d3550')
    f.point(rx_ + 8, ry_ + 6, CYAN)
    f.point(rx_ + 14, ry_ + 8, '#ff5a5a')
    for gx, gy, gh, lvl in ((920, 514, 50, .4), (962, 528, 40, .75)):
        f.over(lambda d, gx=gx, gy=gy, gh=gh: d.ellipse([gx - 4, gy + gh - 4, gx + 30, gy + gh + 6], fill=(4, 3, 8, 110)))
        f.over(lambda d, gx=gx, gy=gy, gh=gh: d.polygon([(gx, gy), (gx + 26, gy), (gx + 23, gy + gh), (gx + 3, gy + gh)], fill=(203, 228, 240, 40)))
        ly = gy + round(gh * lvl)
        f.over(lambda d, gx=gx, gh=gh, gy=gy, ly=ly: d.polygon([(gx + 1, ly), (gx + 25, ly), (gx + 23, gy + gh), (gx + 3, gy + gh)], fill=(201, 121, 63, 170)))
        f.over(lambda d, gx=gx, ly=ly: d.line([(gx + 1, ly), (gx + 25, ly)], fill=(240, 180, 110, 200)))
        f.d.ellipse([gx, gy - 3, gx + 26, gy + 3], outline=(220, 240, 250, 120))
        f.line([(gx + 4, gy + 4), (gx + 5, gy + gh - 6)], '#ffffff')
        f.rect(gx + 3, gy + gh - 2, 21, 2, '#cbe4f0')
    return f


def desk_mic():
    m = Layer(46, 100)
    m.ell(4, 88, 38, 10, '#0d0912')
    m.ell(4, 86, 38, 9, '#3a3245')
    m.ell(8, 86, 18, 3, '#6a6078')
    m.rect(21, 58, 4, 30, '#2a2436')
    m.line([(6, 40), (6, 62), (23, 66), (40, 62), (40, 40)], '#2a2436', 3)
    m.ramp(9, 2, 28, 62, ['#120d18', '#4a4156', '#8a7f98', '#3a3245', '#0d0912'], lambda x, y: (x - 9) / 28)
    m.d.rectangle([9, 2, 36, 63], outline=(13, 9, 18, 255))
    for gy in range(6, 36, 3):
        m.line([(12, gy), (33, gy)], '#1e1826')
    m.rect(9, 38, 28, 3, '#6a6078')
    m.point(22, 48, CYAN)
    m.point(22, 49, CYAN)
    m.ell(4, 40, 5, 5, '#4a4258')
    m.ell(37, 40, 5, 5, '#4a4258')
    return m


def main():
    back = Layer(LW, H)
    foam(back)
    carpet(back)
    records(back)
    screen(back)
    ball(back)
    sign(back)
    cone = Layer(LW, H)
    cx, cy = speaker(back, cone)
    door(back)
    banquette(back)
    glow = Layer(LW, H)
    glow.glow(623, 230, 420, 260, CYAN, 46, 10)
    xmas = Layer(LW, H)
    for k in range(3):
        garland(xmas, 20 + k * (LW - 40) // 3, 20 + (k + 1) * (LW - 40) // 3, 10, 18, 10 + k)
    save('lounge', [
        ('back', back, {'depth': 'mid'}),
        ('xmas', xmas, {'depth': 'mid', 'holiday': 'xmas'}),
        ('cone', cone, {'depth': 'mid', 'class': 'cone', 'origin': [round(cx / LW * 100, 2), round(cy / H * 100, 2)]}),
        ('glow', glow, {'depth': 'far', 'class': 'screenglow'}),
    ], {'w': LW, 'fit': 'height', 'key': {'x': 41, 'y': 28, 'r': 70, 'color': CYAN, 'level': 0.45}},
        {'desk-mic': desk_mic()})
    save('lounge-front', [('table', table(), {'depth': 'near'})], {'w': LW, 'fit': 'height'})


if __name__ == '__main__':
    main()
