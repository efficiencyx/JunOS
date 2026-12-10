"""the welcome back landing: his door, and the hand holding the
phone. writes webapp/scene/px/hallway/"""
import os
import random
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from px import H, W, Layer, mix, save  # noqa: E402

VP = (568, 300)
WALL = ['#4a443d', '#3a352f', '#2c2824', '#1e1b18', '#141110']
LEFT = [(400, 56), (0, -216), (0, 824), (400, 544)]
RIGHT = [(736, 56), (960, -144), (960, 784), (736, 544)]
FLOOR_Q = [(0, 824), (400, 544), (736, 544), (960, 784), (960, 640), (0, 640)]


def inside(poly):
    def f(x, y):
        n, hit = len(poly), False
        for i in range(n):
            (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % n]
            if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
                hit = not hit
        return hit
    return f


def path(d, s=0.5):
    """svg path to a polygon. only what the hand svgs use: M L H V C
    l h v c z, beziers flattened"""
    pts, cur, start = [], (0, 0), (0, 0)
    for cmd, args in re.findall(r'([MLHVCZmlhvcz])([^MLHVCZmlhvcz]*)', d):
        n = [float(v) for v in re.findall(r'-?\d*\.?\d+', args)]
        rel = cmd.islower()
        c = cmd.upper()
        if c == 'Z':
            cur = start
            continue
        step = {'M': 2, 'L': 2, 'H': 1, 'V': 1, 'C': 6}[c]
        for i in range(0, len(n), step):
            a = n[i:i + step]
            ox, oy = cur if rel else (0, 0)
            if c in 'ML':
                cur = (ox + a[0], oy + a[1])
                if c == 'M':
                    start = cur
                pts.append(cur)
            elif c == 'H':
                cur = ((cur[0] if rel else 0) + a[0], cur[1])
                pts.append(cur)
            elif c == 'V':
                cur = (cur[0], (cur[1] if rel else 0) + a[0])
                pts.append(cur)
            else:
                p0 = cur
                p1, p2, p3 = (ox + a[0], oy + a[1]), (ox + a[2], oy + a[3]), (ox + a[4], oy + a[5])
                for k in range(1, 9):
                    t = k / 8
                    u = 1 - t
                    pts.append(tuple(u ** 3 * p0[j] + 3 * u * u * t * p1[j] + 3 * u * t * t * p2[j] + t ** 3 * p3[j] for j in (0, 1)))
                cur = p3
    return [(x * s, y * s) for x, y in pts]


def fill_ramp(c, poly, cols, t_of):
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    x0, y0 = int(min(xs)), int(min(ys))
    c.ramp(x0, y0, int(max(xs)) - x0 + 2, int(max(ys)) - y0 + 2, cols, t_of, mask=inside(poly))


def walls(c):
    c.rect(0, 0, W, H, '#141110')
    c.ramp(0, 0, W, 60, ['#1e1b18', '#2a2622'], lambda x, y: y / 60)
    c.ramp(400, 56, 336, 488, ['#5a524a', '#4a443d', '#3a352f'], lambda x, y: ((x - 568) ** 2 + (y - 120) ** 2) ** .5 / 380)
    fill_ramp(c, LEFT, WALL, lambda x, y: 1 - x / 400 * 0.8)
    fill_ramp(c, RIGHT, WALL, lambda x, y: (x - 736) / 224 * 0.8 + 0.2)
    fill_ramp(c, FLOOR_Q, ['#3a332c', '#2c2620', '#1e1a16', '#141110'], lambda x, y: (y - 544) / 140 + abs(x - 568) / 900)
    rnd = random.Random(5)
    for poly, x0, x1 in ((LEFT, 0, 400), (RIGHT, 736, 960), ([(400, 56), (736, 56), (736, 544), (400, 544)], 400, 736)):
        m = inside(poly)
        for _ in range(70):
            x = rnd.randrange(x0, x1)
            top, ln = rnd.randrange(-100, 500), rnd.randrange(60, 300)
            col = rnd.choice(['#0e0c0b', '#5a524a'])
            for y in range(max(0, top), min(H, top + ln)):
                if m(x, y) and (y + x) % 3:
                    c.over(lambda d, x=x, y=y, col=col: d.point((x, y), fill=mix(col, col, 0)[:3] + (40,)))
    dado = 416
    c.rect(400, dado, 336, 2, '#57504a')
    c.line([(400, dado), (0, dado + (dado - VP[1]) * 400 / 168)], '#57504a', 2)
    c.line([(736, dado), (960, dado + (dado - VP[1]) * 224 / 168)], '#57504a', 2)
    end = [(400, 56), (736, 56), (736, 544), (400, 544)]
    for poly in (LEFT, RIGHT, end):
        m = inside(poly)

        def damp(x, y, m=m):
            edge = dado if 400 <= x <= 736 else dado + (abs(x - 568) - 168) * (dado - VP[1]) / 168
            return m(x, y) and y > edge + 2
        sheet = Layer()
        sheet.ramp(0, 0, W, H, ['#0a0c08', '#0a0c08'], lambda x, y: 0, mask=damp)
        sheet.img.putalpha(sheet.img.getchannel('A').point(lambda a: 70 if a else 0))
        c.img.alpha_composite(sheet.img)
    c.line([(400, 56), (400, 544)], '#0a0908', 3)
    c.line([(736, 56), (736, 544)], '#0a0908', 3)
    c.line([(404, 58), (404, 542)], '#4a443d')
    c.line([(400, 56), (736, 56)], '#0a0908', 2)
    c.rect(400, 538, 336, 6, '#0d0b0a')
    c.line([(400, 544), (0, 824)], '#0d0b0a', 4)
    c.line([(736, 544), (960, 784)], '#0d0b0a', 4)
    fl = Layer()
    for k in range(-8, 10):
        bx = 568 + k * 40
        fl.line([(VP[0] + (bx - VP[0]) * 0.2, 544), (VP[0] + (bx - VP[0]) * 1.08, 640)], '#100d0b')
    for y in (552, 564, 580, 602, 632):
        fl.line([(0, y), (W, y)], '#100d0b')
    fm = inside(FLOOR_Q)
    fl.cut(lambda x, y: not fm(x, y))
    c.img.alpha_composite(fl.img)
    c.over(lambda d: d.polygon([(470, 544), (676, 544), (740, 640), (380, 640)], fill=(255, 200, 140, 14)))
    c.line([(400, 60), (736, 60)], '#2a2622', 3)
    c.line([(400, 60), (0, -170)], '#2a2622', 3)


def door(c):
    x, y, w = 492, 156, 152
    bot = 544
    c.rect(x - 14, y - 13, w + 28, bot - y + 13, '#141110')
    c.rect(x - 14, y - 13, w + 28, 6, '#5a534b')
    c.rect(x - 14, y - 13, 6, bot - y + 13, '#5a534b')
    c.ramp(x, y, w, bot - y, ['#5a4f44', '#4a4038', '#3a322b', '#2a241f'], lambda px_, py: (px_ - x) / w * 0.6 + (py - y) / (bot - y) * 0.4)
    c.d.rectangle([x + 5, y + 6, x + w - 6, bot - 6], outline=(26, 22, 19, 180))
    for gx in (x + 12, x + 36, x + 68, x + 108, x + 140):
        c.over(lambda d, gx=gx: d.line([(gx, y + 12), (gx, bot - 12)], fill=(30, 26, 23, 90)))
    for a, b in (((x + 100, y + 260), (x + 124, y + 280)), ((x + 36, y + 310), (x + 68, y + 302)), ((x + 26, y + 124), (x + 42, y + 129))):
        c.line([a, b], '#6d645a')
    c.rect(x + 61, y + 36, 30, 16, '#8d8170')
    c.rect(x + 61, y + 36, 30, 1, '#b8ab98')
    for i, ch in enumerate('407'):
        gx = x + 64 + i * 9
        glyph = {'4': [(0, 0), (0, 4), (4, 4), (4, 0), (4, 8)], '0': [(0, 0), (5, 0), (5, 8), (0, 8), (0, 0)], '7': [(0, 0), (5, 0), (2, 8)]}[ch]
        c.line([(gx + px_, y + 40 + py) for px_, py in glyph], '#241e19')
    c.ell(x + 72, y + 76, 8, 8, '#6e655b')
    c.ell(x + 74, y + 78, 4, 4, '#0b0909')
    hx, hy = x + 124, y + 180
    c.rect(hx, hy, 10, 46, '#5f5a54')
    c.rect(hx, hy, 2, 46, '#9a948c')
    c.rect(hx - 20, hy + 12, 30, 6, '#8b867f')
    c.rect(hx - 20, hy + 12, 30, 1, '#c8c2b8')
    c.ell(hx + 3, hy + 34, 4, 4, '#1a1715')
    c.rect(x, bot - 28, w, 28, '#2a241f')
    c.rect(x, bot - 28, w, 1, '#6d645a')
    c.poly([(x + 18, y + 110), (x + 52, y + 106), (x + 56, y + 150), (x + 22, y + 154)], '#d8cdb8')
    c.poly([(x + 18, y + 110), (x + 52, y + 106), (x + 52, y + 114), (x + 18, y + 118)], '#b84a3a')
    for k in range(4):
        c.line([(x + 24, y + 124 + k * 7), (x + 48, y + 121 + k * 7)], '#8a8070')
    c.rect(x + 30, y + 104, 8, 4, '#c8c0a0')
    c.over(lambda d: d.polygon([(x - 6, bot + 4), (x + w + 6, bot + 4), (x + w + 30, bot + 26), (x - 30, bot + 26)], fill=(60, 44, 32, 230)))
    for k in range(0, 186, 4):
        c.line([(x - 26 + k, bot + 24), (x - 4 + k * 0.92, bot + 6)], '#4a3626')
    sx = x + w + 30
    c.rect(sx, y + 170, 14, 22, '#cfc8b8')
    c.rect(sx + 2, y + 172, 10, 18, '#e8e0d0')
    c.rect(sx + 5, y + 176, 4, 8, '#b8b0a0')
    c.point(sx + 7, y + 186, '#ff8a3a')
    c.line([(sx + 7, y + 170), (sx + 7, 60)], '#3a352f', 2)
    c.over(lambda d: d.polygon([(436, 260), (452, 252), (466, 262), (458, 276), (440, 274)], fill=(90, 82, 72, 120)))
    c.line([(716, 300), (713, 316), (717, 330)], '#24201c')
    c.line([(426, 440), (429, 456)], '#24201c')


def lamp(c):
    c.ell(551, 96, 36, 18, '#1d1a17')
    c.ell(551, 96, 36, 2, '#3a352f')


def glow():
    g = Layer()
    g.glow(568, 110, 420, 300, '#ffffff', 120, 12)
    g.glow(568, 560, 220, 40, '#ffffff', 90, 8)
    return g


def bulb():
    b = Layer()
    b.ell(555, 99, 26, 12, '#ffffff')
    return b


def hand_back():
    h = Layer(260, 500)
    fingers = ['M200 430c-40-6-92-2-114 8-18 8-18 34 0 42 26 10 76 8 114 2z', 'M200 500c-44-4-96 0-118 10-18 8-18 34 0 42 26 10 80 8 118 2z',
               'M200 572c-40-2-88 2-108 12-16 8-16 32 0 40 24 8 72 6 108 0z', 'M200 640c-34 0-74 4-90 12-14 8-14 28 0 34 20 8 60 6 90 0z']
    for f in fingers:
        poly = path(f)
        ys = [p[1] for p in poly]
        top, bot_ = min(ys), max(ys)
        fill_ramp(h, poly, ['#c1a48e', '#a88a78', '#92756b', '#4b414b'], lambda x, y, top=top, bot_=bot_: (y - top) / (bot_ - top))
        nx, ny = poly[0][0] - 112 * .5, (top + bot_) / 2
        h.line([(nx + 3, top + 6), (nx, ny), (nx + 3, bot_ - 6)], '#d1bba4')
    palm = path('M120 690c10 70 50 140 120 200l40 110h240V760c-30-80-60-130-110-170L380 560 140 640z')
    fill_ramp(h, palm, ['#b49a88', '#a0857a', '#8c7068', '#6a5658', '#49414b'], lambda x, y: (x + y - 300) / 400)
    h.line(path('M180 800c40 40 100 70 170 76')[1:], '#5a4e54')
    sleeve = path('M262 930c80-30 170-50 258-58V1000H262z')
    fill_ramp(h, sleeve, ['#34333e', '#262530', '#171720'], lambda x, y: (y - 436) / 64)
    h.line(path('M262 930c80-30 170-50 258-58')[1:], '#3a3944', 2)
    h.line(path('M286 944c68-26 148-44 234-51')[1:], '#4a4752')
    return h


def hand_front():
    h = Layer(260, 500)
    thumb = path('M520 860c-30-60-60-120-74-200-10-56-22-110-48-148-14-20-34-16-30 10 6 44 8 92 10 140 4 70 20 140 40 210z')
    fill_ramp(h, thumb, ['#c6ac96', '#b39a88', '#a18577', '#7a6468', '#574852'], lambda x, y: (x - 184) / 76 + (y - 250) / 900)
    fill_ramp(h, path('M410 572c16 42 20 81 30 121 15 62 38 116 66 166l-44 5c-28-82-40-155-52-292z'), ['#7a6468', '#6a5660'], lambda x, y: (x + y) % 2)
    fill_ramp(h, path('M374 530c-2-14 8-20 18-14 10 8 14 22 14 36-10 6-26 2-32-22z'), ['#e0cbb8', '#d5bfac'], lambda x, y: 0.4)
    h.line(path('M384 640c12 4 26 2 36-6')[1:], '#6a5660')
    return h


def main():
    back = Layer()
    walls(back)
    door(back)
    lamp(back)
    tint = 'var(--scene-tint, #ffe7bf)'
    save('hallway', [
        ('back', back, {'depth': 'mid'}),
        ('glow', glow(), {'depth': 'far', 'fill': tint, 'blend': 'screen', 'class': 'lamp-glow'}),
        ('bulb', bulb(), {'depth': 'near', 'fill': tint, 'class': 'bulb'}),
    ], {'focus': [60, 50]}, {'hand-back': hand_back(), 'hand-front': hand_front()})


if __name__ == '__main__':
    main()
