"""the back room blackjack happens in, plus the deck and chips that
sit on the css felt. writes webapp/scene/px/cardroom/"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
from px import H, W, Layer, garland, mix, save  # noqa: E402

BRASS = ['#4a3819', '#6b5128', '#9c7b3c', '#e0bb70']
WOOD = ['#4b3724', '#3c2c1d', '#33251a', '#261b12', '#1d1510']
FLOOR = 404
RAIL = 250


def wall(c):
    c.ramp(0, 0, W, RAIL, ['#3a4134', '#2c3129', '#22261f', '#181b16'], lambda x, y: abs(x - 480) / 600 + y / RAIL * 0.3)
    for x in range(0, W, 48):
        for y in range(10, RAIL, 36):
            ox = 24 if (y // 36) % 2 else 0
            c.point(x + ox, y, '#3e4638')
            c.point(x + ox - 1, y + 1, '#3e4638')
            c.point(x + ox + 1, y + 1, '#3e4638')
            c.point(x + ox, y + 2, '#3e4638')
    c.rect(0, RAIL, W, 8, '#5a4128')
    c.rect(0, RAIL, W, 1, '#8a6a40')
    c.rect(0, RAIL + 8, W, 1, '#1a120c')
    c.ramp(0, RAIL + 9, W, FLOOR - RAIL - 9, WOOD, lambda x, y: abs(x - 480) / 640 + (y - RAIL) / 400)
    for x in range(14, W, 96):
        c.box(x, RAIL + 26, 78, FLOOR - RAIL - 56, '#33251a', '#4b3724', '#1d1510', '#16100b')
    c.rect(0, FLOOR - 14, W, 14, '#1d1510')
    c.rect(0, FLOOR - 14, W, 1, '#4b3724')
    c.ramp(0, FLOOR, W, H - FLOOR, ['#33251a', '#261b12', '#1d1510', '#120d09'], lambda x, y: (y - FLOOR) / (H - FLOOR) + abs(x - 480) / 900)
    for x in (110, 300, 560, 790):
        c.rect(x, FLOOR, 2, H - FLOOR, '#100c08')


def lamp(c):
    x = 480
    c.rect(x, 0, 2, 70, '#15120d')
    c.rect(x - 6, 68, 14, 6, BRASS[2])
    c.rect(x - 6, 68, 14, 1, BRASS[3])
    c.poly([(x - 60, 112), (x + 62, 112), (x + 36, 74), (x - 34, 74)], '#1f4a36')
    c.poly([(x + 10, 74), (x + 36, 74), (x + 62, 112), (x + 24, 112)], '#143224')
    c.poly([(x - 34, 74), (x - 26, 74), (x - 48, 112), (x - 60, 112)], '#3f7a5a')
    c.rect(x - 62, 112, 126, 4, BRASS[2])
    c.rect(x - 62, 112, 126, 1, BRASS[3])
    c.rect(x - 40, 116, 82, 3, '#fff3d0')
    c.glow(x + 1, 150, 200, 110, '#ffd79a', 50)
    c.glow(x + 1, 120, 60, 24, '#fff3d0', 110)


def smoke(c):
    rnd = random.Random(4)
    for _ in range(26):
        cx, cy = rnd.randrange(330, 640), rnd.randrange(120, 230)
        c.glow(cx, cy, rnd.randrange(30, 70), rnd.randrange(8, 16), '#c8c0b0', 18, 4)


def door(c):
    x, y, w, h = 690, 150, 128, FLOOR - 14 - 150
    c.box(x - 8, y - 8, w + 16, h + 8, '#4b3724', '#6b5138', '#261b12', '#16100b')
    c.rect(x, y, w, h, '#1a1712')
    for px_, py, pw, ph in ((x + 12, y + 14, 46, 84), (x + 70, y + 14, 46, 84), (x + 12, y + 112, 104, 100)):
        c.box(px_, py, pw, ph, '#14120e', '#24201a', '#0c0a08', '#0a0806')
    c.ell(x + 6, y + 108, 9, 9, BRASS[2])
    c.point(x + 8, y + 110, BRASS[3])
    c.rect(x, y + h - 2, w, 2, '#ffcf88')
    c.over(lambda d: d.polygon([(x, FLOOR - 14), (x + w, FLOOR - 14), (x + w + 30, FLOOR + 6), (x - 20, FLOOR + 6)], fill=(255, 207, 136, 40)))
    sx = x + w + 46
    c.rect(sx, y - 20, 4, FLOOR - y + 10, '#2a1e14')
    c.rect(sx - 16, FLOOR - 12, 36, 4, '#2a1e14')
    for dx in (-12, 10):
        c.line([(sx + 2, y - 10), (sx + 2 + dx, y - 2)], '#2a1e14', 2)
    c.ell(sx - 18, y - 6, 40, 8, '#241c18')
    c.ell(sx - 10, y - 20, 24, 16, '#2e241e')
    c.rect(sx - 10, y - 10, 24, 3, '#6a2a2a')
    c.poly([(sx - 10, y + 2), (sx + 14, y + 2), (sx + 24, y + 120), (sx - 18, y + 124)], '#2c2a26')
    c.poly([(sx + 4, y + 2), (sx + 14, y + 2), (sx + 24, y + 120), (sx + 8, y + 122)], '#1c1a18')


def sideboard(c):
    x, y, w = 96, 300, 230
    c.over(lambda d: d.rectangle([x + 6, FLOOR - 4, x + w + 16, FLOOR + 6], fill=(8, 6, 4, 120)))
    c.box(x, y, w, FLOOR - y, '#4b3724', '#6b5138', '#261b12', '#16100b')
    c.rect(x - 6, y - 6, w + 12, 8, '#5a4128')
    c.rect(x - 6, y - 6, w + 12, 1, '#8a6a40')
    for dx in (10, 80, 150):
        c.box(x + dx, y + 16, 66, 62, '#3c2c1d', '#4b3724', '#1d1510', '#16100b')
        c.rect(x + dx + 30, y + 44, 6, 3, BRASS[2])
    decanter = [(x + 40, y - 6), (x + 64, y - 6), (x + 66, y - 30), (x + 58, y - 40), (x + 56, y - 56), (x + 48, y - 56), (x + 46, y - 40), (x + 38, y - 30)]
    c.poly(decanter, '#6a3a1a')
    c.poly([(x + 40, y - 6), (x + 64, y - 6), (x + 66, y - 26), (x + 38, y - 26)], '#9a5a22')
    c.rect(x + 42, y - 36, 2, 26, '#e8c890')
    c.ell(x + 47, y - 64, 10, 9, '#c8b48a')
    for gx in (x + 86, x + 108):
        c.rect(gx, y - 18, 14, 12, '#d8cdb8')
        c.rect(gx + 1, y - 12, 12, 6, '#9a5a22')
        c.rect(gx, y - 18, 1, 12, '#fff3d8')
    c.box(x + 150, y - 34, 60, 28, '#2a2a22', '#3a3a30', '#141410', '#0c0c0a')
    c.rect(x + 156, y - 30, 48, 20, '#1f4a36')
    c.rect(x + 160, y - 24, 12, 8, '#efe7dd')
    c.rect(x + 176, y - 26, 12, 8, '#efe7dd')
    c.point(x + 165, y - 21, '#af3941')
    c.point(x + 181, y - 23, '#1a1a1a')
    fx, fy = x + 60, 120
    c.rect(fx + 54, fy - 18, 2, 18, '#2a1e14')
    c.box(fx, fy, 112, 88, '#6b5128', '#9c7b3c', '#4a3819', '#2a1e10')
    c.ramp(fx + 8, fy + 8, 96, 72, ['#2a2a3a', '#5a3a3a', '#a0603a', '#c88a4a'], lambda px_, py: (py - fy - 8) / 50)
    c.poly([(fx + 8, fy + 56), (fx + 40, fy + 40), (fx + 70, fy + 52), (fx + 104, fy + 38), (fx + 104, fy + 80), (fx + 8, fy + 80)], '#2a2a22')
    c.poly([(fx + 8, fy + 66), (fx + 50, fy + 56), (fx + 104, fy + 64), (fx + 104, fy + 80), (fx + 8, fy + 80)], '#1a1c16')
    c.rect(fx + 76, fy + 30, 3, 30, '#141410')
    c.ell(fx + 66, fy + 18, 24, 18, '#1a1c16')
    c.ell(fx + 22, fy + 18, 10, 10, '#ffd79a')


def clock(c):
    x, y = 596, 120
    c.ell(x - 20, y - 20, 40, 40, BRASS[1])
    c.ell(x - 20, y - 20, 38, 38, BRASS[2])
    c.ell(x - 17, y - 17, 34, 34, '#efe7d2')
    for a in range(12):
        c.point(round(x + 13 * math.cos(a * math.pi / 6)), round(y + 13 * math.sin(a * math.pi / 6)), '#2a2a22')
    c.line([(x, y), (x + 6, y - 7)], '#1a1a14')
    c.line([(x, y), (x - 3, y + 9)], '#1a1a14')
    c.over(lambda d: d.ellipse([x - 16, y + 20, x + 22, y + 26], fill=(8, 6, 4, 60)))


def deck():
    d = Layer(38, 46)
    for k in range(4, 0, -1):
        d.rect(4, 6 + k * 2, 30, 36, '#efe7dd' if k % 2 else '#8a7b62')
    d.rect(4, 4, 30, 36, '#eee6dd')
    d.rect(6, 6, 26, 32, '#254d40')
    for y in range(6, 38):
        for x in range(6, 32):
            if (x + y) % 5 == 0 or (x - y) % 5 == 0:
                d.point(x, y, '#4a6a54')
    d.rect(8, 8, 22, 28, '#254d40')
    d.rect(8, 8, 22, 1, '#a89a70')
    d.rect(8, 35, 22, 1, '#a89a70')
    d.rect(8, 8, 1, 28, '#a89a70')
    d.rect(29, 8, 1, 28, '#a89a70')
    d.poly([(19, 14), (25, 22), (22, 25), (19, 23), (16, 25), (13, 22)], '#eee0b9')
    d.rect(18, 24, 3, 6, '#eee0b9')
    return d


def chips():
    ch = Layer(56, 44)
    for cx, base, n, cols in ((16, 36, 5, ('#2d5f49', '#173528', '#e5d7b0')), (32, 40, 3, ('#8e3b3a', '#4d1b1b', '#f0ddc4')), (44, 43, 2, ('#2e3434', '#141818', '#b9ae90'))):
        for k in range(n):
            y = base - k * 3
            ch.ell(cx - 10, y - 4, 21, 8, cols[1])
            ch.ell(cx - 10, y - 5, 21, 7, cols[0])
            for sx in (cx - 8, cx - 2, cx + 4, cx + 8):
                ch.point(sx, y, cols[2])
        top = base - (n - 1) * 3 - 5
        ch.ell(cx - 10, top, 21, 7, mix(cols[0], '#ffffff', .12))
        ch.ell(cx - 5, top + 2, 11, 3, cols[2])
        ch.ell(cx - 4, top + 2, 9, 2, mix(cols[0], '#ffffff', .12))
    ch.ell(27, 22, 21, 10, '#4d1b1b')
    ch.ell(27, 21, 21, 9, '#8e3b3a')
    ch.ell(32, 23, 11, 4, '#f0ddc4')
    ch.ell(33, 24, 9, 2, '#8e3b3a')
    return ch


def main():
    back = Layer()
    wall(back)
    sideboard(back)
    door(back)
    clock(back)
    lamp(back)
    haze = Layer()
    smoke(haze)
    xmas = Layer()
    for x0 in (60, 480):
        garland(xmas, x0, x0 + 420, 14, 24, x0)
    save('cardroom', [
        ('back', back, {'depth': 'mid'}),
        ('xmas', xmas, {'depth': 'mid', 'holiday': 'xmas'}),
        ('haze', haze, {'depth': 'far'}),
    ], {'key': {'x': 50, 'y': 4, 'r': 76}}, {'deck': deck(), 'chips': chips()})

if __name__ == '__main__':
    main()
