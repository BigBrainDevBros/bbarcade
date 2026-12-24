"""村庄工程的建筑共用的小东西。画法和 props.png 里的房子一样：正面平视，左上来光、右边一条暗，屋顶一排排瓦，1 像素深色描边。"""
import os, sys, math, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-gift-art'))
from px import *
INK = OUT; SH = (43, 34, 40)
WOODL, WOOD, WOODD, WOODDD = '#D29A68', '#B07A4F', '#7E5131', '#5C3A26'
ST0, ST1, ST2, ST3 = '#F1ECE2', '#DCD6CC', '#C4BAAD', '#9C8F82'
W0, W1, W2 = '#FFF4DF', '#F1DDB9', '#E5CFA4'
GL0, GL1, GL2, GL3 = '#E3F6FF', '#BFE9FF', '#8CCBEE', '#57A0D3'
RED, REDD, REDL = '#D9483B', '#A8352E', '#E5677D'
ORG, ORGD, ORGL, ORGDD = '#E08A3E', '#B5622A', '#F4B269', '#8A4520'
BLU, BLUD, BLUL, BLUDD = '#57A0D3', '#3A73A0', '#8CCBEE', '#2C5478'
GRN, GRND, GRNL, GRNLL, GRNDD = '#5BA85A', '#3E8948', '#7CC576', '#9BE08F', '#2F6B40'
GOLD, GOLDL, GOLDD, GOLDDD = '#F0C04B', '#FFF1A8', '#C98A2B', '#8F5A1E'
CREAM, CREAMD = '#FFE2A8', '#E5B565'
def h2(x, y):
    h = (int(x) * 374761393 + int(y) * 668265263) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; return (h ^ (h >> 16)) & 0xffffffff
def shadow(p, x0, x1, y):
    """脚下那一道影子（半透明，和 props 一样）"""
    for x in range(int(x0), int(x1)):
        if not p.on(x, y): p.set(x, y, SH + (89,))
def bricks(p, x, y, w, h, bw=8, bh=5, dark=0.76):
    """石墙：一层一层错缝，右边一条暗"""
    for j in range(h):
        row = j // bh; seam = j % bh == bh - 1
        for i in range(w):
            joint = (i + (bw // 2 if row % 2 else 0)) % bw == bw - 1; d = i >= w * dark
            hi = j % bh == 0 and not joint
            c = (ST3 if d else ST2) if seam or joint else ST2 if d else (ST0 if hi and h2(i // bw, row) % 3 == 0 else ST1)
            p.set(x + i, y + j, c)
def roof(p, cx, y0, y1, half0, half1, pal, course=5):
    """梯形的坡屋顶：一排排瓦，右边一条暗面"""
    L, M, D = pal
    for y in range(y0, y1):
        k = (y - y0) / max(1, y1 - y0 - 1); hw = half0 + (half1 - half0) * k
        for x in range(int(round(cx - hw)), int(round(cx + hw))):
            r = (x + .5 - cx) / hw; row = (y - y0) // course; e = (y - y0) % course
            dark = r > .62
            c = D if dark else M
            if not dark:
                if y - y0 < 2 and r < .3: c = L
                elif e == course - 1: c = D if (x + row * 3) % 6 < 5 else M
                elif e == 0 and r < -.2 and row > 0 and (x + row * 3) % 6 == 0: c = L
            p.set(x, y, c)
def frame_rect(p, x, y, w, h, fill, ink=INK):
    p.rect(x, y, w, h, ink); p.rect(x + 1, y + 1, w - 2, h - 2, fill)
def window(p, x, y, w, h, frame=WOOD, lit=False):
    """格子窗：玻璃左上亮，十字窗棂"""
    p.rect(x, y, w, h, INK); g0, g1 = ('#FFF1A8', '#F5C65B') if lit else (GL1, GL2)
    for j in range(1, h - 1):
        for i in range(1, w - 1): p.set(x + i, y + j, g0 if i + j < (w + h) * .42 else g1)
    p.rect(x + w // 2, y + 1, 1, h - 2, frame); p.rect(x + 1, y + h // 2, w - 2, 1, frame); p.set(x + 1, y + 1, '#FFFFFF')
def arch_door(p, x, y, w, h, l=WOODL, m=WOOD, d=WOODD):
    """拱门：左边受光，一个小把手"""
    for j in range(h):
        cut = [3, 2, 1, 1][j] if j < 4 and w > 8 else [2, 1][j] if j < 2 else 0
        for i in range(cut, w - cut):
            edge = i in (cut, w - cut - 1) or j == 0 or (j < 4 and (i < cut + 1 or i >= w - cut - 1))
            p.set(x + i, y + j, INK if edge else l if i <= cut + 1 else d if i > w * .66 else m)
    for j in (h // 3, h * 2 // 3): p.rect(x + 1, y + j, w - 2, 1, d)
    p.set(x + w - 4, y + h // 2 + 1, GOLD)
def awning(p, x, y, w, h, a, b, ad, bd, n=4):
    """条纹雨棚：下沿一瓣一瓣"""
    for j in range(h):
        for i in range(w):
            s = (i // n) % 2; k = i % n
            if j == h - 1 and k in (0, n - 1): continue
            c = (a, ad) if s else (b, bd); p.set(x + i, y + j, c[1] if j >= h - 2 or (i > w * .85) else c[0])
def post(p, x, y, h, w=3):
    for j in range(h):
        for i in range(w): p.set(x + i, y + j, WOODL if i == 0 else WOODD if i == w - 1 else WOOD)
def beam(p, x, y, w, h=3):
    for i in range(w):
        for j in range(h): p.set(x + i, y + j, WOODL if j == 0 else WOODD if j == h - 1 else WOOD)
def leaf_ball(p, cx, cy, rx, ry, seed=0, pal=(GRNLL, GRNL, GRN, GRND)):
    """一丛叶子：左上亮，面上撒点深浅"""
    def f(u, v):
        s = u * .6 + v * .8; n = h2((u + 2) * 7 + seed, (v + 2) * 7) % 9
        return pal[0] if s < -.75 else pal[1] if s < -.25 or (n == 0 and s < .3) else pal[2] if s < .45 else pal[3]
    p.ell(cx, cy, rx, ry, pal[2], f)
def flower(p, x, y, c, c2=GOLDL):
    for dx, dy in ((0, -1), (-1, 0), (1, 0), (0, 1)): p.set(x + dx, y + dy, c)
    p.set(x, y, c2)
def rim(p):
    """只给还没描过边的地方描（里头的零件各自描过了，再描就成两像素粗）"""
    ink = rgb(INK); add = [(x, y) for y in range(p.h) for x in range(p.w) if p.p[x, y][3] == 0 and any(p.get(x + i, y + j)[3] == 255 and p.get(x + i, y + j) != ink for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
    for x, y in add: p.set(x, y, INK)
def finish(p, ax, ay, foot, shx=None, pad=1):
    """描边、裁边、脚下影子 → (Px, meta)。ax、ay 是锚点（脚底中间）在画布里的位置"""
    q = Px(p.w + 2 * pad, p.h + 2 * pad + 1); q.paste(p, pad, pad); rim(q)
    ax += pad; ay += pad
    if shx: shadow(q, shx[0] + pad, shx[1] + pad, max(y for y in range(q.h) if any(q.on(x, y) for x in range(q.w))))
    b = q.im.getbbox(); o = Px(b[2] - b[0], b[3] - b[1]); o.im.paste(q.im.crop(b), (0, 0)); o.p = o.im.load()
    return o, dict(ax=ax - b[0], ay=ay - b[1], foot=foot)
# ------------------------------------------------------------------ 脚手架、地基
def scaffold(p, x0, x1, top, base, step=17, planks=True, ladder=True):
    """外面搭的一圈架子：竖杆、横板、斜撑、一把梯子。直接画在成品上面"""
    n = max(2, round((x1 - x0) / 20) + 1); xs = [round(x0 + (x1 - x0 - 3) * i / (n - 1)) for i in range(n)]
    ys = list(range(base - step, top, -step))
    o = Px(p.w, p.h)
    for y in ys:                                    # 斜撑在最后面
        for a, b in zip(xs[::2], xs[1::2]):
            o.line(a + 2, y + step - 2, b, y + 3, WOODD)
    for x in xs: post(o, x, top, base - top)
    if planks:
        for y in ys: beam(o, x0 - 2, y, x1 - x0 + 4, 3)
    if ladder:
        lx = x1 - 9; ly = ys[0] if ys else top
        for y in range(ly - 3, base): o.set(lx, y, WOODDD); o.set(lx + 5, y, WOODDD)
        for y in range(ly, base, 4): o.rect(lx + 1, y, 4, 1, CREAMD)
    o.outline(INK); p.paste(o, 0, 0)
def cut_top(p, y, seed=3, tooth=6):
    """只留 y 以下的部分，断口一阶一阶的，像砌到一半"""
    for x in range(p.w):
        lim = y + [0, 3, 6, 2, 8, 4][h2(x // tooth, seed) % 6]
        for j in range(0, min(p.h, lim)): p.set(x, j, None)
def pile(p, x, y):
    """一小堆木料"""
    for i, (dx, dy) in enumerate(((0, 0), (5, 0), (10, 0), (2, -4), (7, -4), (5, -8))):
        frame_rect(p, x + dx, y + dy - 5, 6, 6, WOODL); p.rect(x + dx + 2, y + dy - 3, 2, 2, WOODD)
def foundation(w, d=16):
    """刚开工：挖平的地、一圈石头地基、四角木桩拉着绳，边上一堆木料、一堆石头"""
    W = w + 14; H = d + 26; p = Px(W, H); x0 = 7; y0 = H - d - 4
    for y in range(d):                               # 土
        for x in range(w):
            if (y in (0, d - 1)) and (x < 3 or x > w - 4): continue
            n = h2(x, y * 3) % 17; p.set(x0 + x, y0 + y, '#A67C50' if n < 2 else '#C39A69' if n < 4 else '#B88C5B')
    q = Px(W, H)
    for (x, y, ww, hh) in ((x0 + 3, y0 + 1, w - 6, 5), (x0 + 3, y0 + 5, 6, d - 9), (x0 + w - 9, y0 + 5, 6, d - 9), (x0 + 3, y0 + d - 6, w - 6, 6)): bricks(q, x, y, ww, hh, 7, 5, .9)
    for x in range(x0 + w // 2 - 5, x0 + w // 2 + 5):
        for y in range(y0 + d - 6, y0 + d): q.set(x, y, None)     # 留门口
    q.outline(INK); p.paste(q, 0, 0)
    q = Px(W, H); pile(q, x0 + 10, y0 + d - 5); q.outline(INK); p.paste(q, 0, 0)
    q = Px(W, H)
    for i, (dx, dy) in enumerate(((0, 0), (6, 1), (3, -4))): q.ell(x0 + w - 20 + dx, y0 + d - 8 + dy, 4, 3, ST1, lambda u, v: ST0 if u + v < -.5 else ST2 if u + v > .5 else ST1)
    q.outline(INK); p.paste(q, 0, 0)
    q = Px(W, H)
    for x in (x0 - 2, x0 + w - 1):
        for y in (y0 - 1, y0 + d - 1): post(q, x, y - 9, 10)
    q.outline(INK)
    for y in (y0 - 6, y0 + d - 6):                   # 绳子，挂几面小红旗
        for x in range(x0 + 2, x0 + w - 2):
            k = (x - x0) / w; yy = y + round(3 * math.sin(math.pi * k))
            if not q.on(x, yy): q.set(x, yy, CREAM)
            if (x - x0) % 12 == 6: q.rect(x, yy + 1, 3, 2, RED); q.set(x + 1, yy + 3, REDD)
    p.paste(q, 0, 0)
    return p, x0 + w // 2, y0 + d - 1
