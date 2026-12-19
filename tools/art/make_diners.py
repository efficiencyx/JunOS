"""the three diners date.js seeds between. run from anywhere,
writes webapp/scene/px/diner-*/"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from px import H, W, Layer, garland, mix, save, snow_sill  # noqa: E402

BRASS = ['#4a3819', '#6b5128', '#9c7b3c', '#e0bb70']


def arch(cx, top, r, bottom):
    def inside(x, y):
        if y >= top + r:
            return abs(x - cx) <= r and y <= bottom
        return (x - cx) ** 2 + (y - top - r) ** 2 <= r * r
    return inside


def city(blocks, lights, bottom):
    # white on purpose. scene.js multiplies it by --city-shade at
    # runtime, so the same png is noon grey and midnight black
    sil = Layer()
    for x, y, w, h in blocks:
        sil.rect(x, y, w, bottom - y, '#c8c8c8')
        sil.rect(x, y, w, 2, '#ffffff')
        sil.rect(x + w - 3, y + 2, 3, bottom - y - 2, '#9a9a9a')
    lit = Layer()
    for x, y in lights:
        lit.rect(x, y, 5, 7, '#ffd08a')
    return sil, lit


GLASS = [('#1f3a24', '#3f6a44'), ('#4a1c1c', '#7a3434'), ('#5a3a12', '#9a6a28'), ('#2b3b3a', '#7a9a96')]


def bottles(c, x0, y0, w, rows=2, seed=3):
    rnd = __import__('random').Random(seed)
    for r in range(rows):
        sy = y0 + r * 74
        x = x0 + 6
        while x < x0 + w - 12:
            dark, lit = rnd.choice(GLASS)
            bw, bh = rnd.choice((9, 10, 12)), rnd.randrange(34, 50)
            top = sy + 60 - bh
            c.shade(x + 2, top + 16, bw, bh - 16, 55)
            c.rect(x, top + 14, bw, bh - 14, dark)
            c.rect(x + bw // 2 - 2, top, 4, 15, dark)
            c.rect(x + bw // 2 - 2, top, 4, 3, '#c9a86a' if rnd.random() < .5 else '#2a1a12')
            c.rect(x + 1, top + 16, 1, bh - 20, lit)
            if rnd.random() < .75:
                c.rect(x + 1, top + 26, bw - 2, 9, rnd.choice(('#d9cbb0', '#e6d9b8', '#b8a27a')))
                c.rect(x + 2, top + 29, bw - 4, 1, '#6b5a44')
            x += bw + rnd.randrange(2, 6)
        c.ramp(x0, sy + 60, w, 5, ['#9a6c47', '#7a5236', '#573a26'], lambda x, y, s=sy: (y - s - 60) / 5)
        c.shade(x0 + 2, sy + 65, w - 4, 3, 90)
        for bx in (x0 + 10, x0 + w - 22):
            c.shade(bx + 2, sy + 66, 12, 14, 60)
            c.poly([(bx, sy + 65), (bx + 12, sy + 65), (bx + 2, sy + 77), (bx, sy + 77)], '#3b2a1c')
            c.rect(bx, sy + 65, 12, 1, '#573a26')


def curtain(c, cx, top, bottom, flip):
    for x in range(cx - 18, cx + 19):
        fold = math.sin((x - cx) * 0.55) * 0.5 + 0.5
        tie = top + (bottom - top) * 0.55
        for y in range(top, bottom):
            pinch = 1 - 0.55 * math.exp(-((y - tie) / 26) ** 2)
            if abs(x - cx) > 18 * pinch + 3 * (y > tie) * (y - tie) / (bottom - tie):
                continue
            t = 0.25 + 0.6 * (1 - fold) + 0.15 * (x - cx) * flip / 18
            c.point(x, y, mix('#8a3a36', '#3a1514', min(max(t, 0), 1)))
    tie = top + (bottom - top) * 0.55
    c.rect(cx - 11, round(tie) - 2, 22, 5, '#c9a86a')
    c.rect(cx - 11, round(tie) - 2, 22, 1, '#f0d890')
    c.ramp(cx - 30, top - 8, 60, 6, BRASS, lambda x, y: 1 - (y - top + 8) / 6)


def hook(c, x, y):
    c.over(lambda d: [d.polygon(pts, fill=(0, 0, 0, 60)) for pts in (
        [(x - 7, y + 16), (x - 1, y + 16), (x + 1, y + 100), (x - 11, y + 96)],
        [(x + 7, y + 16), (x + 12, y + 16), (x + 25, y + 124), (x + 5, y + 126)])])
    c.rect(x - 14, y, 28, 5, '#573a26')
    c.rect(x - 14, y, 28, 1, '#9a6c47')
    for hx in (x - 8, x + 6):
        c.rect(hx, y + 5, 2, 8, '#9c7b3c')
    c.poly([(x - 10, y + 12), (x - 4, y + 12), (x - 2, y + 96), (x - 14, y + 92)], '#5a4a6a')
    c.poly([(x - 10, y + 12), (x - 7, y + 12), (x - 9, y + 94), (x - 14, y + 92)], '#3f3350')
    for k in range(4):
        c.rect(x - 14 + k * 3, y + 92 + (k % 2) * 3, 1, 7, '#5a4a6a')
    c.poly([(x + 4, y + 12), (x + 9, y + 12), (x + 22, y + 120), (x + 2, y + 122)], '#2c2a2e')
    c.rect(x + 6, y + 30, 1, 80, '#3d3b40')


def string_lights(c, hooks, sag, step):
    bulbs = []
    for a, b in zip(hooks, hooks[1:]):
        prev = None
        for x in range(a, b + 1):
            t = (x - a) / (b - a)
            y = round(58 + sag * 4 * t * (1 - t))
            if prev is not None:
                c.line([prev, (x, y)], '#1a1410')
            prev = (x, y)
            if (x - a) % step == step // 2:
                bulbs.append((x, y))
    for x, y in bulbs:
        c.rect(x - 1, y + 1, 3, 2, '#2a221a')
        c.rect(x - 1, y + 3, 3, 4, '#ffd9a0')
        c.point(x, y + 4, '#fff3d8')
    c.over(lambda d: [d.ellipse([x - 7, y - 2, x + 7, y + 12], fill=(255, 200, 130, 34)) for x, y in bulbs])


def lantern():
    back = Layer()
    back.ramp(0, 0, W, H, ['#3a4431', '#343d2c', '#2c3227', '#252a22', '#1d201c'],
              lambda x, y: 0.75 * y / H + 0.25 * abs(x - 440) / W)
    back.speckle(0, 0, W, 410, ['#2f3628', '#3d4733'], 0.02, 11)

    win = arch(344, 56, 133, 410)
    frame = arch(344, 42, 147, 416)
    back.ramp(190, 40, 310, 380, ['#3b3022', '#2c241a', '#1f1912'],
              lambda x, y: 0.4 + 0.5 * (x - 190) / 310, mask=frame)
    back.ramp(196, 46, 296, 370, ['#4a3c2a', '#3b3022'],
              lambda x, y: (x - 196) / 120, mask=lambda x, y: frame(x, y) and not arch(344, 50, 138, 412)(x, y) and x < 300)
    back.cut(win)
    back.over(lambda d: [d.line([(240 + i * 54, 90), (262 + i * 54, 400)], fill=(220, 232, 240, 14), width=9) for i in range(5)])
    for bx in (299, 389):
        back.rect(bx - 3, 60, 6, 350, '#241d16')
        back.rect(bx - 3, 60, 1, 350, '#3a2e21')
    back.rect(211, 275, 266, 6, '#241d16')
    back.rect(211, 275, 266, 1, '#3a2e21')
    for i, x in enumerate((232, 281, 323, 365, 407, 445, 263, 305, 386, 465)):
        y0 = 210 + (i * 37) % 120
        for k in range(0, 22 + (i * 7) % 18, 2):
            back.point(x + (k // 6) % 2, y0 + k, '#8c98a2')

    back.ramp(0, 404, W, 82, ['#4a3a2a', '#3e3124', '#33271d', '#271e16', '#1f1812'], lambda x, y: (y - 404) / 82)
    back.ramp(0, 402, W, 10, BRASS, lambda x, y: 0.9 - 0.7 * (y - 402) / 10 - 0.25 * ((x // 37) % 3 == 0))
    back.ramp(201, 404, 286, 14, BRASS, lambda x, y: 1 - (y - 404) / 14)
    for sx in (106, 254, 563, 730, 862):
        back.rect(sx, 418, 2, 60, '#181209')
        back.rect(sx + 2, 418, 1, 60, '#4a3a2a')

    back.shade(684, 220, 14, 40, 60)
    back.shade(668, 262, 54, 28, 50)
    back.ell(680, 212, 20, 30, '#4a3819')
    back.ell(681, 213, 18, 28, '#9c7b3c')
    back.ell(684, 216, 8, 12, '#e0bb70')
    back.point(689, 226, '#2a1d0e')
    back.ramp(687, 236, 7, 22, BRASS, lambda x, y: 1 - (x - 687) / 7)
    shade = [(663, 257), (717, 257), (709, 284), (671, 284)]
    back.poly(shade, '#6b5128')
    back.poly([(665, 258), (715, 258), (708, 283), (672, 283)], '#2a2119')
    back.poly([(672, 260), (708, 260), (702, 281), (678, 281)], '#e9a865')
    back.rect(678, 279, 24, 4, '#ffd9a0')
    back.glow(690, 270, 240, 190, '#ffd79a', a=90)

    back.shade(752, 197, 120, 142, 70)
    back.line([(758, 193), (808, 170), (858, 193)], '#1a140e')
    back.rect(807, 168, 3, 3, '#9c7b3c')
    back.box(748, 192, 120, 142, '#2a2018', '#8a6a35', '#4a3819', '#120e0a')
    back.rect(757, 201, 102, 124, '#1b2420')
    back.rect(757, 284, 102, 41, '#243029')
    back.ell(776, 250, 54, 40, '#3b4a3c')
    back.poly([(757, 325), (781, 283), (799, 307), (814, 289), (859, 325)], '#2e3b32')
    back.shade(757, 201, 102, 6, 70)

    bottles(back, 24, 150, 158)
    for cx, flip in ((196, 1), (492, -1)):
        curtain(back, cx, 40, 404, flip)
    hook(back, 908, 262)
    string_lights(back, [0, 230, 470, 710, 960], 18, 30)

    booth = Layer()
    booth.ramp(0, 470, W, H - 470, ['#5c2724', '#4a1f1d', '#3a1817', '#2a1110', '#1c0c0c'],
               lambda x, y: (y - 470) / (H - 470))
    booth.ramp(0, 456, W, 26, ['#a24a40', '#8a3d36', '#6b302b', '#5c2724'], lambda x, y: (y - 456) / 26)
    for (bx, by) in [(77, 514), (227, 520), (376, 512), (538, 522), (686, 514), (837, 520),
                     (152, 570), (302, 576), (458, 568), (611, 578), (762, 570), (910, 576)]:
        booth.ell(bx - 4, by - 3, 9, 7, '#2a100e')
        booth.point(bx - 1, by - 2, '#7a3530')
        for k in range(1, 30):
            booth.point(bx + k * 5, by + round(3 * math.sin(k / 6)), '#3a1514')
    booth.glow(432, 520, 420, 160, '#ffb87a', a=30)

    sil, lit = city([(211, 336, 38, 0), (261, 310, 29, 0), (302, 354, 46, 0), (362, 293, 32, 0), (406, 333, 38, 0)],
                    [(219, 346), (232, 366), (269, 320), (269, 352), (314, 368), (362, 301), (375, 331),
                     (362, 362), (408, 350), (424, 374)], 410)

    xmas = Layer()
    garland(xmas, 200, 488, 44, 26, 2)
    snow_sill(xmas, 205, 412, 278)
    save('diner-lantern', [
        ('sky', None, {'depth': 'far', 'window': [211, 56, 266, 354]}),
        ('city', sil, {'depth': 'far', 'tint': 'city'}),
        ('lights', lit, {'depth': 'far', 'opacity': 'lit'}),
        ('back', back, {'depth': 'mid'}),
        ('xmas', xmas, {'depth': 'mid', 'holiday': 'xmas'}),
        ('booth', booth, {'depth': 'near'}),
    ], {'key': {'x': 46, 'y': -8, 'r': 92}})


def pendant(c, x, cord_top, y, w, h, cord='#2a2a26', shade=('#b8703c', '#8a4e28', '#e9a865')):
    c.rect(x, cord_top, 1, y - cord_top, cord)
    c.rect(x - 2, y - 3, 5, 3, '#3a3a34')
    c.poly([(x - w // 4, y), (x + w // 4, y), (x + w // 2, y + h), (x - w // 2, y + h)], shade[0])
    c.poly([(x + 1, y), (x + w // 4, y), (x + w // 2, y + h), (x + 2, y + h)], shade[1])
    c.rect(x - w // 2 + 3, y + h, w - 6, 2, shade[2])
    c.glow(x, y + h + 30, w * 2.4, w * 2, '#ffd8a0', a=70)


def plant_pot(c, x, y, leaves, flowers=0, seed=5):
    rnd = __import__('random').Random(seed)
    c.shade(x - 9, y + 26, 26, 4, 80)
    for _ in range(leaves):
        a = rnd.uniform(-2.4, -0.7)
        ln = rnd.randrange(14, 30)
        ex, ey = x + 4 + math.cos(a) * ln, y + 2 + math.sin(a) * ln
        c.line([(x + 4, y + 2), (ex, ey)], '#3f6a44', 1)
        c.ell(round(ex) - 4, round(ey) - 3, 9, 6, rnd.choice(('#3f7d4a', '#6aa35b', '#4f8a50')))
    for _ in range(flowers):
        c.ell(x + rnd.randrange(-10, 16), y - rnd.randrange(8, 26), 5, 5, '#e0b040')
    c.poly([(x - 8, y), (x + 16, y), (x + 13, y + 26), (x - 5, y + 26)], '#b06a3c')
    c.rect(x - 9, y, 26, 4, '#c98050')
    c.rect(x + 10, y + 4, 3, 22, '#8a4e28')


def chair(c, x, y, col='#2a221c'):
    for r, t in ((42, 5), (28, 4)):
        for a in range(0, 181, 2):
            rad = math.radians(a)
            px_, py_ = x + r * math.cos(rad), y - r * 0.9 * math.sin(rad)
            c.rect(round(px_), round(py_), t, t, col)
        c.rect(x - r, y, t, 80 - (42 - r), col)
        c.rect(x + r, y, t, 80 - (42 - r), col)


def marigold():
    back = Layer()
    back.ramp(0, 0, W, 430, ['#b7bda6', '#aab199', '#9aa28a', '#8a927b'], lambda x, y: 0.6 * y / 430 + 0.4 * abs(x - 300) / W)
    for row, y in enumerate(range(0, 430, 30)):
        back.rect(0, y, W, 1, '#8c937e')
        for x in range(-((row % 2) * 24), W, 48):
            back.rect(x, y, 1, 30, '#8c937e')
            back.rect(x + 1, y + 1, 46, 1, '#c3c9b2')
    back.speckle(0, 0, W, 430, ['#a2a991', '#bcc2ab'], 0.015, 21)

    back.shade(479, 66, 418, 362, 60)
    back.box(473, 60, 410, 358, '#5f6150', '#7d806b', '#45473a', '#2f3128')
    back.cut(lambda x, y: 489 <= x < 867 and 76 <= y < 400)
    back.rect(674, 76, 5, 324, '#55574a')
    back.rect(489, 234, 378, 5, '#55574a')
    back.rect(674, 76, 1, 324, '#7d806b')
    back.over(lambda d: [d.line([(510 + i * 70, 80), (560 + i * 70, 396)], fill=(230, 240, 235, 12), width=12) for i in range(5)])
    back.ramp(465, 412, 426, 12, ['#d9c3a0', '#b8a07a', '#8a7658'], lambda x, y: (y - 412) / 12)
    plant_pot(back, 525, 386, 9, 4, seed=7)
    plant_pot(back, 600, 392, 6, 0, seed=8)
    plant_pot(back, 818, 388, 8, 0, seed=9)
    for i, x in enumerate((700, 716, 732)):
        back.rect(x, 398, 12, 14, ('#e6e1d4', '#c9563c', '#3f6a44')[i])
        back.rect(x, 398, 12, 2, '#fbf8f1')

    back.shade(34, 230, 150, 140, 60)
    back.box(30, 226, 150, 140, '#2a2e2a', '#7a5236', '#573a26', '#1b1c1a')
    back.rect(34, 230, 142, 132, '#2f3430')
    import random
    rnd = random.Random(4)
    for k, y in enumerate(range(244, 352, 14)):
        n = rnd.randrange(60, 120)
        for x in range(46, 46 + n, 3):
            if rnd.random() < 0.8:
                back.rect(x, y + rnd.choice((0, 1)), 2, 1, '#d8ddd2')
        back.rect(150, y, 16, 1, '#e0c060')
    back.over(lambda d: d.ellipse([116, 132, 172, 188], fill=(0, 0, 0, 60)))
    back.ell(112, 128, 56, 56, '#2f3128')
    back.ell(116, 132, 48, 48, '#f1ece0')
    for a in range(12):
        r = math.radians(a * 30)
        back.point(round(140 + 20 * math.cos(r)), round(156 + 20 * math.sin(r)), '#45473a')
    back.line([(140, 156), (140, 141)], '#1b1c1a')
    back.line([(140, 156), (151, 160)], '#1b1c1a')

    pendant(back, 240, 0, 82, 74, 34)
    pendant(back, 393, 0, 58, 48, 24)
    for k in range(12):
        y = 40 + k * 9
        back.rect(925 + round(5 * math.sin(k)), y, 3, 9, '#3f6a44')
        back.ell(916 + round(7 * math.sin(k * 1.3)), y + 2, 9, 6, '#6aa35b')
    back.rect(918, 30, 18, 12, '#b06a3c')

    near = Layer()
    near.ramp(0, 425, W, H - 425, ['#a8784a', '#8a5e3a', '#6b4630', '#4a3022', '#2c1d16'], lambda x, y: (y - 425) / (H - 425))
    near.rect(0, 425, W, 3, '#c99a62')
    chair(near, 146, 500)
    chair(near, 776, 512)

    sil, lit = city([(489, 331, 50, 0), (546, 305, 32, 0), (592, 349, 51, 0), (659, 288, 37, 0), (710, 326, 45, 0), (770, 353, 51, 0)],
                    [(499, 341), (556, 320), (556, 352), (606, 366), (670, 305), (686, 336), (746, 345), (780, 367)], 400)
    xmas = Layer()
    garland(xmas, 478, 878, 66, 30, 3)
    snow_sill(xmas, 483, 402, 390)
    save('diner-marigold', [
        ('sky', None, {'depth': 'far', 'window': [489, 76, 378, 324]}),
        ('city', sil, {'depth': 'far', 'tint': 'city'}),
        ('lights', lit, {'depth': 'far', 'opacity': 'lit'}),
        ('back', back, {'depth': 'mid'}),
        ('xmas', xmas, {'depth': 'mid', 'holiday': 'xmas'}),
        ('counter', near, {'depth': 'near'}),
    ], {'key': {'x': 24, 'y': 14, 'r': 110}})


def counter():
    back = Layer()
    back.ramp(0, 0, W, 412, ['#6a4632', '#5a3b2a', '#4a3022', '#3a261c'], lambda x, y: 0.7 * y / 412 + 0.3 * abs(x - 480) / W)
    for x in range(0, W, 12):
        back.rect(x, 0, 1, 412, '#3e281c')
        back.rect(x + 1, 0, 1, 412, '#76503a')
    for x in (76, 202, 305, 452, 594, 708, 846):
        back.rect(x, 0, 6, 412, '#2c1d14')
        back.rect(x, 0, 1, 412, '#5a3b2a')
    back.box(72, 38, 814, 132, '#3a261c', '#6a4632', '#2c1d14', '#1f140e')
    back.cut(lambda x, y: 86 <= x < 872 and 52 <= y < 156)
    for x in (279, 505, 718):
        back.rect(x, 52, 4, 104, '#2c1d14')
    for x, y in ((185, 230), (339, 210), (493, 242), (646, 214), (800, 228)):
        back.rect(x, 170, 1, y - 170, '#1a120c')
        back.rect(x - 2, y - 4, 5, 4, '#2a221a')
        back.ell(x - 9, y, 19, 24, '#ffd9a0')
        back.ell(x - 5, y + 4, 8, 10, '#fff3d8')
        back.glow(x, y + 12, 90, 80, '#ffc98a', a=80)

    back.rect(676, 256, 220, 156, '#1c1410')
    back.ramp(676, 330, 220, 82, ['#2a221c', '#1c1410'], lambda x, y: (y - 330) / 82)
    back.box(668, 248, 228, 14, '#5a3b2a', '#76503a', '#2c1d14', '#1a120c')
    for i, x in enumerate(range(682, 882, 67)):
        back.ramp(x, 262, 64, 92, ['#a8302c', '#8a2826', '#6b1e1e'], lambda xx, yy, x0=x: (xx - x0) / 64)
        back.rect(x, 262, 64, 2, '#c8463c')
        back.rect(x + 24, 290, 16, 16, '#f1ece0')
        back.rect(x + 27, 293, 10, 10, '#a8302c')
    back.over(lambda d: [d.line([(720 + i * 40, 250 - k * 14), (726 + i * 40 + (k % 2) * 6, 236 - k * 14)], fill=(240, 240, 240, 14), width=5) for i in range(4) for k in range(3)])

    import random
    rnd = random.Random(6)
    for i, x in enumerate(range(14, 160, 21)):
        h = rnd.randrange(70, 96)
        back.shade(x + 2, 214, 18, h, 60)
        back.rect(x, 212, 18, h, '#efe7d2')
        back.rect(x, 212, 18, 3, '#c8463c' if i % 3 == 0 else '#2a221a')
        for y in range(222, 210 + h - 6, 7):
            back.rect(x + 7, y, 4, 3, '#2a221a')
    back.rect(8, 206, 160, 4, '#2c1d14')

    back.rect(150, 356, 140, 5, '#76503a')
    for bx in (158, 272):
        back.shade(bx + 2, 362, 10, 12, 60)
        back.poly([(bx, 361), (bx + 10, 361), (bx + 2, 372), (bx, 372)], '#2c1d14')
    for i, x in enumerate(range(156, 284, 16)):
        dark, litc = GLASS[i % len(GLASS)]
        back.rect(x, 318, 11, 38, dark)
        back.rect(x + 3, 306, 5, 13, dark)
        back.rect(x + 1, 322, 1, 30, litc)
        back.rect(x + 1, 330, 9, 10, '#efe7d2')

    near = Layer()
    near.ramp(0, 412, W, H - 412, ['#b08458', '#9a7048', '#7a5638', '#4a3022', '#241812'], lambda x, y: (y - 412) / (H - 412))
    near.rect(0, 412, W, 3, '#c99a62')
    near.rect(0, 474, W, 1, '#5a3b2a')
    near.rect(0, 530, W, 1, '#4a3022')
    near.rect(120, 446, 44, 6, '#2a1a12')
    near.rect(122, 446, 40, 1, '#5a3b2a')
    near.shade(838, 502, 26, 6, 90)
    near.rect(836, 448, 24, 56, '#3a1c14')
    near.rect(843, 432, 10, 18, '#3a1c14')
    near.rect(838, 452, 2, 46, '#7a3a28')
    near.rect(838, 466, 20, 16, '#e6d9b8')

    sil, lit = city([(86, 114, 43, 0), (147, 96, 32, 0), (197, 123, 51, 0), (267, 85, 35, 0), (323, 110, 45, 0), (389, 128, 56, 0),
                     (462, 99, 38, 0), (522, 120, 48, 0), (589, 106, 42, 0), (645, 102, 48, 0), (752, 109, 51, 0), (820, 118, 40, 0)],
                    [(96, 122), (157, 108), (276, 98), (339, 120), (476, 112), (560, 130), (600, 115), (656, 116), (768, 120)], 156)
    xmas = Layer()
    for x0 in (80, 480):
        garland(xmas, x0, x0 + 400, 42, 16, x0)
    snow_sill(xmas, 86, 158, 786)
    save('diner-counter', [
        ('sky', None, {'depth': 'far', 'window': [86, 52, 786, 104]}),
        ('city', sil, {'depth': 'far', 'tint': 'city'}),
        ('lights', lit, {'depth': 'far', 'opacity': 'lit'}),
        ('back', back, {'depth': 'mid'}),
        ('xmas', xmas, {'depth': 'mid', 'holiday': 'xmas'}),
        ('counter', near, {'depth': 'near'}),
    ], {'key': {'x': 50, 'y': 30, 'r': 100}})


if __name__ == '__main__':
    lantern()
    marigold()
    counter()
