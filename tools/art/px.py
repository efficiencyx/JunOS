"""shared bits for the room generators. every room is 960x640, the
same 3:2 the old svgs had, so the pages crop it the same way."""
import hashlib
import json
import os
import random

from PIL import Image, ImageDraw

W, H = 960, 640
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'webapp', 'scene', 'px')
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def hexc(c, a=255):
    if isinstance(c, tuple):
        return c if len(c) == 4 else c + (a,)
    c = c.lstrip('#')
    return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), a)


def mix(a, b, t):
    a, b = hexc(a), hexc(b)
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(4))


class Layer:
    def __init__(self, w=W, h=H, fill=None):
        self.w, self.h = w, h
        self.img = Image.new('RGBA', (w, h), hexc(fill) if fill else (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    def rect(self, x, y, w, h, col):
        if w > 0 and h > 0:
            self.d.rectangle([x, y, x + w - 1, y + h - 1], fill=hexc(col))

    def ell(self, x, y, w, h, col):
        self.d.ellipse([x, y, x + w - 1, y + h - 1], fill=hexc(col))

    def poly(self, pts, col):
        self.d.polygon([(round(x), round(y)) for x, y in pts], fill=hexc(col))

    def line(self, pts, col, width=1):
        self.d.line([(round(x), round(y)) for x, y in pts], fill=hexc(col), width=width)

    def point(self, x, y, col):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.img.putpixel((x, y), hexc(col))

    def ramp(self, x0, y0, w, h, cols, t_of, mask=None):
        """ordered dither across a ramp of colours. t 0..1 picks the
        pair, the bayer matrix picks between them"""
        px = self.img.load()
        cols = [hexc(c) for c in cols]
        n = len(cols) - 1
        for y in range(max(0, y0), min(self.h, y0 + h)):
            for x in range(max(0, x0), min(self.w, x0 + w)):
                if mask and not mask(x, y):
                    continue
                t = min(max(t_of(x, y), 0), 1) * n
                i = min(int(t), n - 1)
                px[x, y] = cols[i + 1] if (t - i) * 16 > BAYER[y % 4][x % 4] + 0.5 else cols[i]

    def over(self, fn):
        """semi transparent stuff on its own sheet, then composited,
        so alpha blends instead of replacing"""
        sheet = Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0))
        fn(ImageDraw.Draw(sheet))
        self.img.alpha_composite(sheet)

    def glow(self, cx, cy, rx, ry, col, a=60, levels=8):
        # stacked ellipses band into hard rings, blur or no blur.
        # dithered alpha steps melt into a falloff once blurred
        sheet = Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0))
        px = sheet.load()
        r, g, b, _ = hexc(col)
        for y in range(max(0, int(cy - ry)), min(self.h, int(cy + ry) + 1)):
            for x in range(max(0, int(cx - rx)), min(self.w, int(cx + rx) + 1)):
                d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
                if d >= 1:
                    continue
                t = (1 - d ** 0.5) ** 2 * levels
                q = int(t) + (1 if (t % 1) * 16 > BAYER[y % 4][x % 4] + 0.5 else 0)
                if q:
                    px[x, y] = (r, g, b, round(a * q / levels))
        self.img.alpha_composite(sheet)

    def shade(self, x, y, w, h, a=60, col='#000000'):
        self.over(lambda d: d.rectangle([x, y, x + w - 1, y + h - 1], fill=hexc(col, a)))

    def box(self, x, y, w, h, base, hi, lo, edge):
        self.rect(x, y, w, h, edge)
        self.rect(x + 1, y + 1, w - 2, h - 2, base)
        self.rect(x + 1, y + 1, w - 2, 1, hi)
        self.rect(x + 1, y + 1, 1, h - 2, hi)
        self.rect(x + 1, y + h - 2, w - 2, 1, lo)
        self.rect(x + w - 2, y + 1, 1, h - 2, lo)

    def speckle(self, x0, y0, w, h, cols, density, seed, mask=None):
        rnd = random.Random(seed)
        for _ in range(int(w * h * density)):
            x, y = rnd.randrange(x0, x0 + w), rnd.randrange(y0, y0 + h)
            if mask is None or mask(x, y):
                self.point(x, y, rnd.choice(cols))

    def cut(self, mask):
        """punch a hole, the glass of a window goes clear so the sky
        canvas underneath shows through"""
        px = self.img.load()
        for y in range(self.h):
            for x in range(self.w):
                if mask(x, y):
                    px[x, y] = (0, 0, 0, 0)


def png(out, name, layer):
    path = os.path.join(out, name + '.png')
    layer.img.save(path, optimize=True)
    # pngs are served immutable, the hash is their ?v=
    with open(path, 'rb') as f:
        return f'{name}.png?v={hashlib.sha1(f.read()).hexdigest()[:8]}'


def save(scene, layers, meta, props=None):
    """layers: [(name, Layer, {blur, tint, opacity, ...})] back to front.
    scene.json is what js/trip/scene.js reads"""
    out = os.path.join(OUT, scene)
    os.makedirs(out, exist_ok=True)
    spec = {'w': W, 'h': H, **meta, 'layers': []}
    for name, layer, opts in layers:
        if layer is not None:
            spec['layers'].append({'src': png(out, name, layer), **opts})
        else:
            spec['layers'].append({'canvas': name, **opts})
    if props:
        spec['props'] = {name: {'src': png(out, name, layer)} for name, layer in props.items()}
    with open(os.path.join(out, 'scene.json'), 'w') as f:
        json.dump(spec, f, indent=1)
        f.write('\n')


BULBS = ['#ffd27a', '#ff6a5a', '#8ad8ff', '#fff2c4', '#9be07a']


def garland(l, x0, x1, y, sag, seed, bulbs=True):
    """pine rope hung between two nails, warm bulbs on it. the
    holiday layers draw this over the wall, nothing else sees it"""
    rnd = random.Random(seed)
    pts = []
    for x in range(x0, x1 + 1, 3):
        t = (x - x0) / max(1, x1 - x0)
        pts.append((x, round(y + sag * (1 - (2 * t - 1) ** 2))))
    for x, yy in pts:
        l.ell(x - 4, yy - 3, 8, 7, rnd.choice(['#1f4a2a', '#2a5e34', '#356e3c']))
    for x, yy in pts[::2]:
        l.point(x + rnd.randrange(-3, 4), yy + rnd.randrange(-3, 3), '#5a9a52')
    if bulbs:
        for i, (x, yy) in enumerate(pts[3::7]):
            col = BULBS[i % len(BULBS)]
            l.glow(x, yy + 5, 9, 8, col, 70, 4)
            l.rect(x - 1, yy + 3, 3, 4, col)
            l.point(x, yy + 3, '#fffaf0')
    for x in (x0, x1):
        l.rect(x - 1, y - 2, 3, 3, '#6a5040')


def snow_sill(l, x, y, w):
    l.rect(x, y - 3, w, 3, '#eef2fa')
    l.rect(x, y - 3, w, 1, '#ffffff')
    for k in range(x + 4, x + w - 4, 11):
        l.ell(k, y - 5, 8, 4, '#eef2fa')
