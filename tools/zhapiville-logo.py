#!/usr/bin/env python3
"""画《扎啤小镇》的标志：一个像素一个像素画的四个字 + 自家的红顶房子 + 写着 ZHAPIVILLE 的木牌。
用法：python3 -I tools/zhapiville-logo.py <游戏文件夹> <输出文件夹>      （要装 Pillow）
输出：logo.png（整个标志：房子、字、木牌，登录页用）、logo-word.png（只有字，首页机器的灯箱和进场动画用）、
      share.png（发链接时的预览图 1200×630：gate.png 那幅小镇 + 标志；要先有 gate.png）。
字不是字库里的，是照笔画自己搭的：粗笔 3 格、密的地方 2 格，拐角都削一格，和游戏里的房子一个描边。"""
import json, sys
from pathlib import Path
from PIL import Image

src, out = Path(sys.argv[1]), Path(sys.argv[2])
INK = (43, 34, 40, 255); HI = (255, 255, 246, 255); CREAM = (255, 244, 223, 255); SUN = (255, 214, 130, 255); ORANGE = (240, 160, 75, 255)
RED = (217, 72, 59, 255); RED_D = (168, 51, 46, 255)
WOOD = (176, 122, 79, 255); WOOD_L = (208, 152, 100, 255); WOOD_D = (126, 80, 50, 255)
LEAF = (99, 180, 95, 255); LEAF_L = (150, 220, 120, 255); LEAF_D = (62, 137, 72, 255)

CELL = 24
class Glyph:
    def __init__(s): s.p = set()
    def r(s, x0, y0, x1, y1):            # 一笔横或竖（含两头）
        s.p |= {(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}; return s
    def cut(s, *pts): s.p -= set(pts); return s
    def d(s, x0, y0, x1, y1, w=3, h=1):  # 一笔斜的：每行（或每列）w 格宽
        n = max(abs(x1 - x0), abs(y1 - y0))
        for i in range(n + 1):
            x, y = round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n)
            for a in range(w):
                for b in range(h): s.p.add((x + a, y + b))
        return s

def zha():
    g = Glyph()
    g.r(5, 1, 7, 22).r(1, 6, 11, 8).r(2, 20, 6, 22).cut((2, 20), (7, 22), (5, 1), (1, 6))
    g.d(1, 16, 10, 12, 1, 3)
    g.r(14, 1, 16, 21).r(15, 20, 23, 22).r(21, 16, 23, 21).cut((14, 1), (14, 21), (23, 22), (21, 16))
    return g
def pi():
    g = Glyph()
    g.r(0, 6, 7, 17); g.p -= {(x, y) for x in range(2, 6) for y in range(8, 15)}; g.cut((0, 6), (0, 17), (7, 17))
    g.d(16, 0, 14, 3, 3)
    g.r(10, 4, 22, 14); g.p -= {(x, y) for x in list(range(12, 15)) + list(range(17, 21)) for y in (6, 7, 11, 12)}
    g.p -= {(x, y) for x in list(range(12, 15)) + list(range(17, 21)) for y in (8,)}
    g.cut((10, 4), (22, 4), (10, 14), (22, 14))
    g.d(14, 14, 11, 16, 2)
    g.r(9, 17, 23, 19).r(17, 15, 19, 23).cut((9, 17), (23, 19))
    return g
def xiao():
    g = Glyph()
    g.r(11, 1, 13, 22).r(7, 20, 12, 22).cut((7, 20), (13, 22), (11, 1))
    g.d(5, 7, 1, 16, 3).d(17, 7, 21, 16, 3)
    return g
def zhen():
    g = Glyph()
    g.d(3, 0, 0, 5, 2).r(3, 3, 9, 4).r(1, 8, 8, 9).r(0, 13, 9, 14).r(4, 8, 5, 22).d(5, 21, 9, 18, 1, 2)
    g.r(11, 3, 23, 4).r(16, 0, 18, 6)
    g.r(12, 6, 22, 18); g.p -= {(x, y) for x in range(14, 21) for y in (8, 9, 11, 12, 14, 15)}
    g.r(10, 17, 24, 18).cut((12, 6), (22, 6))
    g.d(14, 19, 11, 22, 3).d(18, 19, 21, 22, 3)
    return g

FONT = {'Z': '11111 00001 00010 00100 01000 10000 11111', 'H': '10001 10001 10001 11111 10001 10001 10001', 'A': '01110 10001 10001 11111 10001 10001 10001',
        'P': '11110 10001 10001 11110 10000 10000 10000', 'I': '111 010 010 010 010 010 111', 'V': '10001 10001 10001 10001 10001 01010 00100', 'L': '1000 1000 1000 1000 1000 1000 1111', 'E': '1111 1000 1000 1110 1000 1000 1111'}

def word():
    """四个字：奶油色到橙色的两段，上沿一条亮边，深色描边，底下是屋顶红的厚度"""
    GAP, PAD, DEEP = 3, 3, 3
    glyphs, dy = [zha(), pi(), xiao(), zhen()], [2, 0, 0, 2]
    W, H = CELL * 4 + 1 + GAP * 3 + PAD * 2, CELL + 2 + PAD * 2 + DEEP
    face = {}
    for i, g in enumerate(glyphs):
        for x, y in g.p: face[(PAD + i * (CELL + GAP) + x, PAD + dy[i] + y)] = y
    im = Image.new('RGBA', (W, H)); px = im.load()
    pts = set(face); body = {(x, y + k) for x, y in pts for k in range(DEEP + 1)}
    ring = [(a, b) for a in range(-2, 3) for b in range(-2, 3) if abs(a) + abs(b) <= 2 or False]
    for x, y in body:
        for a, b in ring:
            if 0 <= x + a < W and 0 <= y + b < H: px[x + a, y + b] = INK
    low = {}                                        # 每一列最低的一笔：只有它底下露出厚度，字里面的空隙留深色，笔画才分得清
    for x, y in pts: low[x] = max(low.get(x, 0), y)
    for x, y in body: px[x, y] = INK if y < low[x] else RED if y == low[x] + 1 else RED_D
    for (x, y), gy in face.items():
        c = CREAM if gy < 12 else SUN if gy < 18 else ORANGE
        if (gy == 12 and (x % 2)) or (gy == 11 and False): c = CREAM
        if gy == 18 and (x % 2): c = SUN
        if (x, y - 1) not in pts and gy < 18: c = HI
        px[x, y] = c
    return im

def sprout(im, x, y):
    rows = ['.oo...oo.', 'olloolLLo', 'oLlLoLLdo', '.ooLlLoo.', '...oLo...', '...odo...']
    pal = {'o': INK, 'l': LEAF_L, 'L': LEAF, 'd': LEAF_D}
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            if ch in pal: im.putpixel((x + c, y + r), pal[ch])

def plank(text):
    BOLD = lambda c: [''.join('1' if '1' in (r + '0')[max(0, k - 1):k + 1] else '0' for k in range(len(r) + 1)) for r in FONT[c].split()]
    w = sum(len(BOLD(c)[0]) for c in text) + (len(text) - 1) + 20; h = 15
    im = Image.new('RGBA', (w, h)); px = im.load()
    for y in range(h):
        for x in range(w):
            corner = (x in (0, w - 1)) and (y in (0, h - 1))
            if corner: continue
            edge = x in (0, w - 1) or y in (0, h - 1)
            px[x, y] = INK if edge else WOOD_L if y == 1 else WOOD_D if y >= h - 3 else WOOD
    for x in range(8, w - 8):                       # 木纹：只在上沿，不扰字
        if (x * 7 + 3) % 31 < 7: px[x, 2] = WOOD_L
    for x in (4, w - 5): px[x, h // 2] = INK; px[x, h // 2 - 1] = CREAM
    x = 10
    for c in text:
        rows = BOLD(c)
        for r, row in enumerate(rows):
            for k, v in enumerate(row):
                if v == '1': px[x + k, 4 + r + 1] = INK if px[x + k, 4 + r + 1] != CREAM else CREAM
        for r, row in enumerate(rows):
            for k, v in enumerate(row):
                if v == '1': px[x + k, 4 + r] = CREAM
        x += len(rows[0]) + 1
    return im

def house():
    f = json.loads((src / 'assets/props.json').read_text())['frames']['house_a']
    return Image.open(src / 'assets/props.png').convert('RGBA').crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))

def cut(sheet, k):
    f = json.loads((src / f'assets/{sheet}.json').read_text())['frames'][k]
    return Image.open(src / f'assets/{sheet}.png').convert('RGBA').crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))

def logo():
    w, b, h = word(), plank('ZHAPIVILLE'), house()
    ROOF = 27                                        # 房子露出来多少：屋顶整个露，墙被字挡住
    W, H = w.width, ROOF + w.height + b.height - 3
    im = Image.new('RGBA', (W, H))
    im.alpha_composite(h.crop((0, 0, h.width, 46)), ((W - h.width) // 2, 0))
    im.alpha_composite(b, ((W - b.width) // 2, H - b.height))
    im.alpha_composite(w, (0, ROOF))
    sprout(im, 65, ROOF - 3)                         # “小”字头上冒的芽
    return im

out.mkdir(parents=True, exist_ok=True)
w = word(); w.save(out / 'logo-word.png', optimize=True)
l = logo(); l.save(out / 'logo.png', optimize=True)
print('logo', l.size, 'word', w.size)
if (out / 'gate.png').exists():
    g = Image.open(out / 'gate.png').convert('RGBA')
    k = 4; big = g.resize((g.width * k, g.height * k), Image.NEAREST)
    s = Image.new('RGBA', (1200, 630)); s.paste(big, ((1200 - big.width) // 2, -110))
    m = l.resize((l.width * 6, l.height * 6), Image.NEAREST); s.alpha_composite(m, ((1200 - m.width) // 2, (630 - m.height) // 2))
    s.convert('RGB').save(out / 'share.png', optimize=True)
