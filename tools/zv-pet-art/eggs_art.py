"""窝、蛋、破壳用的大蛋和蛋壳、暖光、爱心、气泡。"""
import math
from px import Px, art, OUT
EGG = {  # 亮、本色、暗、最暗，花纹两色
'plain': ('#FFFFFF', '#FFF1D6', '#E8CDA0', '#C9A878', '#E2B98A', '#CF9A68'),
'star':  ('#B9B4F0', '#7F7BC8', '#5B57A3', '#41407C', '#FFE28A', '#FFFFFF'),
'gold':  ('#FFFBE0', '#FBD457', '#DDA03A', '#B0752A', '#FFF1A8', '#FFFFFF'),
}
def shape(w, h):
    """每一行的左右边（不含描边）"""
    out = []
    for y in range(h):
        v = (y + .5) / h; c = .6
        r = math.sqrt(max(0, 1 - ((v - c) / (c if v < c else 1 - c)) ** 2)); r = r ** (1.12 if v < c else .96)
        k = max(1, int(round(r * w / 2 + .12))); out.append((w // 2 - k + (w & 1), w // 2 + k) if False else (w / 2 - k, w / 2 + k))
    return [(int(math.floor(a)), int(math.ceil(b))) for a, b in out]
STAR5 = [(0, -1), (-1, 0), (0, 0), (1, 0), (0, 1)]
def egg(w, h, kind, lean=0, crack=0, part=None, squash=0):
    L, M, D, X, a, b = EGG[kind]; o = Px(w + 8, h + 6); ox, oy = 4, 3; sp = shape(w, h); big = w > 14
    for y, (x0, x1) in enumerate(sp):
        for x in range(x0, x1):
            u = (x + .5 - w / 2) / (w / 2); v = (y + .5 - h * .5) / (h / 2)
            t = u * .75 + v * .62
            c = X if t > (.93 if big else 1.02) else D if t > (.52 if big else .6) else M
            if big and (.46 < t <= .52) and (x + y) % 2: c = D
            if ((u + .36) / .25) ** 2 + ((v + .4) / .3) ** 2 < 1: c = L
            o.set(ox + x, oy + y, c)
    ins = lambda x, y: 0 <= y < h and sp[y][0] <= x < sp[y][1]
    def dot(x, y, c):
        if ins(x, y): o.set(ox + x, oy + y, c)
    if kind == 'plain':
        pts = [(.62, .28, 3), (.26, .55, 2), (.7, .6, 2), (.42, .8, 3), (.48, .13, 1), (.14, .72, 1), (.84, .45, 1), (.5, .46, 1), (.3, .68, 1)] if big else [(.62, .3, 1), (.3, .62, 1), (.72, .62, 1), (.5, .82, 1)]
        for fx, fy, r in pts:
            x, y = int(fx * w), int(fy * h)
            for i in range(r + (1 if big else 1)):
                for j in range(r if big else 1): dot(x + i, y + j, a if j == 0 else b)
    elif kind == 'star':
        pts = [(.66, .3), (.3, .56), (.72, .68), (.46, .84)] if big else [(.62, .36), (.32, .68)]
        for fx, fy in pts:
            x, y = int(fx * w), int(fy * h)
            for i, j in STAR5: dot(x + i, y + j, a)
            if big: dot(x, y, b); [dot(x + i, y + j, a) for i, j in ((0, -2), (-2, 0), (2, 0))]
        for fx, fy in ([(.45, .4), (.18, .42), (.58, .55), (.84, .5), (.28, .8), (.5, .16)] if big else [(.75, .58), (.5, .16)]): dot(int(fx * w), int(fy * h), b)
    else:
        y0 = int(h * .52); n = 5 if big else 3
        for x in range(-1, w + 1):
            z = abs((x % (2 * (n - 1))) - (n - 1))
            dot(x, y0 + z, a if x < w * .7 else M); dot(x, y0 + z + 1, X if big else D)
            if big: dot(x, y0 + 9, X); dot(x, y0 + 10, a if x < w * .5 else M); dot(x, y0 - 4, a if x < w * .6 else M)
    if part or crack:
        zig = (lambda x: int(h * .47) + [-2, -1, 0, 1, 2, 3, 2, 1, 0, -1][x % 10]) if big else (lambda x: int(h * .5) + [0, 1, 0, -1][x % 4])
        if crack:
            lim = {1: (.34, .66), 2: (.12, .88), 3: (-1, 2)}[crack]
            for x in range(w):
                if lim[0] * w <= x <= lim[1] * w:
                    y = zig(x); dot(x, y, OUT)
                    if crack > 1: dot(x, y + 1, '#FFF6C8')
                    if crack > 2: dot(x, y + 2, '#FFE28A'); dot(x, y - 1, OUT)
            if big and crack > 1:
                for i, j in ((0, 3), (1, 4), (1, 5), (0, 6)): dot(int(w * .6) + i, zig(int(w * .6)) + j, OUT)
                for i, j in ((0, -2), (-1, -3), (-1, -4)): dot(int(w * .32) + i, zig(int(w * .32)) + j, OUT)
        if part:
            for x in range(-1, w + 1):
                for y in range(h):
                    y1 = zig(x) if part == 'bot' or 3 < x < w - 4 else int(h * .47) - 2
                    if (part == 'top' and y > y1) or (part == 'bot' and y <= y1): o.set(ox + x, oy + y, (0, 0, 0, 0))
            if part == 'bot':      # 壳里头
                for x in range(-1, w + 1):
                    for y in range(int(h * .36), h):
                        if ins(x, y) and y <= zig(x) and y >= int(h * .44): o.set(ox + x, oy + y, D if y < zig(x) else L)
    if lean:                       # 歪一下：越往上偏得越多
        q = Px(o.w, o.h)
        for y in range(h):
            k = int(round(lean * (1 - (y / (h - 1))) ** 1 * (1.6 if not big else 2)))
            for x in range(o.w):
                c = o.get(x, oy + y)
                if c[3]: q.set(x + k, oy + y, c)
        o = q
    return o.outline()

S1, S2, S3, S4 = '#F6DDA0', '#DDB568', '#B5843F', '#7E5528'
def nest(front=False):
    """一圈稻草。front = 只要前沿（盖在蛋的前头）"""
    w, h = 24, 14; o = Px(w, h); cx, cy = 12, 7.2
    for y in range(h):
        for x in range(w):
            u = (x + .5 - cx) / 11; v = (y + .5 - cy) / 5.6; r = u * u + v * v
            ui = (x + .5 - cx) / 7.6; vi = (y + .5 - cy + 1.5) / 2.6; ri = ui * ui + vi * vi
            if r > 1: continue
            if ri < 1:
                if not front: o.set(x, y, '#5B3A22' if vi < 0 else '#7E5528')
                continue
            if front and y < cy - 1.2: continue
            k = (x * 3 + y * 5) % 7                            # 编起来的草
            c = S2
            if (x + y * 2) % 5 == 0: c = S3
            if (x * 2 - y * 3) % 7 == 0: c = S1
            if v > .55 or u > .82: c = S3 if c != S1 else S2
            if v > .8: c = S4 if (x + y) % 3 else S3
            if v < -.55 and not front: c = S1 if (x % 3) else S2
            o.set(x, y, c)
    if not front:
        for x, y, c in ((1, 4, S1), (23, 6, S2), (4, 1, S2), (19, 1, S1), (20, 0, S2)): o.set(x, y, c)
    q = Px(w + 2, h + 2); q.paste(o, 1, 1)
    if front:
        a = nest(False); # 前沿的描边：只在外圈和里口
        q.outline()
        for y in range(q.h):
            for x in range(q.w):
                if q.get(x, y)[:3] == (0x2B, 0x22, 0x28) and not a.on(x, y): q.set(x, y, (0, 0, 0, 0))
        for y in range(int(cy) - 1): 
            for x in range(q.w): q.set(x, y, (0, 0, 0, 0))
        return q
    return q.outline()

def glow(rx, ry, col, a):
    """暖光：几圈透明度，边上用网点过渡"""
    o = Px(rx * 2, ry * 2)
    for y in range(o.h):
        for x in range(o.w):
            r = math.hypot((x + .5 - rx) / rx, (y + .5 - ry) / ry)
            if r > 1: continue
            k = 1 - r; lv = k * 5; b = int(lv); fr = lv - b
            if fr > (.25 + .5 * ((x + y) % 2)): b += 1
            o.set(x, y, col, int(a * min(5, b) / 5))
    return o
HEART = ['.pp.pp.', 'phpppPp', 'phppppd', 'pppppdd', '.pppdd.', '..pdd..', '...d...']
def heart(on=True):
    rows = ['.aa.bb.', 'ahabbbc', 'aabbbbc', '.bbbbc.', '..bbc..', '...c...']
    P = {'a': '#FF9FB0', 'h': '#FFFFFF', 'b': '#EE5F78', 'c': '#B93E58'} if on else {'a': '#FFF4DC', 'h': '#FFF9EC', 'b': '#F2DFB9', 'c': '#D9BF90'}
    p = Px(9, 8); p.paste(art(rows, P), 1, 1); return p.outline()
def bubble():
    w, h = 24, 27; o = Px(w, h)
    for y in range(1, 22):
        for x in range(1, w - 1):
            if (x in (1, w - 2) and y in (1, 2, 20, 21)) or (x in (2, w - 3) and y in (1, 21)): continue
            o.set(x, y, '#FFF9EC' if y < 19 and x < w - 3 else '#EBD9B4')
    for i, y in enumerate((22, 23, 24)):
        for x in range(9 + i, 14 - i + 1 - 0): o.set(x, y, '#EBD9B4')
    return o.outline()
def rising():
    """摸一下冒的小爱心，往上飘着变小"""
    big = ['.a.a.', 'aabac', 'abbbc', '.abc.', '..c..']; mid = ['a.a', 'abc', '.c.']; P = {'a': '#FFB3C0', 'b': '#EE5F78', 'c': '#C94863'}
    out = []
    for k, (r, up) in enumerate(((mid, 0), (big, 4), (big, 8), (big, 11), (mid, 15), (['a'], 18))):
        w = len(r[0]); p = Px(w, len(r)); p.paste(art(r, P), 0, 0); out.append((p.outline() if False else p, w // 2, len(r) - 1 + up))
    return out
def glint():
    A = [['.', ], ]
    rs = [['..a..', '..a..', 'aabaa', '..a..', '..a..'], ['.....', '..a..', '.aba.', '..a..', '.....'], ['a...a', '.....', '..b..', '.....', 'a...a']]
    return [art(r, {'a': '#FFE28A', 'b': '#FFFFFF'}, 5) for r in (rs[1], rs[0], rs[2])]
