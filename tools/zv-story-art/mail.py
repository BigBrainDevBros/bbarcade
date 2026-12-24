"""信纸、信封、信箱里的格子、信箱上的小旗。信里的画在 sketch.py。"""
from common import *
import sketch as K
from intro import star_pts, seal, nail
PW, PH = 304, 214
def paper():
    """一张旧信纸：毛边，折过三折，角上有一点水印"""
    p = Px(PW, PH); r = random.Random(2); e = [[r.random() for _ in range(80)] for _ in range(4)]
    def wob(k, t): i = t / 5; a = int(i); f = i - a; return (e[k][a % 80] * (1 - f) + e[k][(a + 1) % 80] * f) * 2.6 + .9 * math.sin(t * .09 + k)
    for y in range(PH):
        for x in range(PW):
            d = min(x - 2 - wob(0, y), PW - 3 - wob(1, y) - x, y - 2 - wob(2, x), PH - 3 - wob(3, x) - y)
            if d < 0: continue
            v = .14 + .10 * math.sin(x * .013 + y * .02) + .08 * math.sin(x * .05 - y * .031) + max(0, 9 - d) / 26
            for f0 in (72, 143): 
                q = y - f0 - .8 * math.sin(x * .05); v += .16 if 0 <= q < 1 else -.12 if -2 <= q < 0 else .05 if 1 <= q < 4 else 0
            q = math.hypot(x - 268, y - 180); v += .13 if 15 < q < 17 + math.sin(math.atan2(y - 180, x - 268) * 5) else .03 if q <= 15 else 0
            p.set(x, y, PAPER[4] if d < 1 else ramp(PAPER[0:5], v, x, y, .6))
    return p.outline('#6E4F30')
def base(w, h, c, line, light):
    p = Px(w, h)
    for y in range(h):
        for x in range(w): p.set(x, y, c[0] if y < 1 or x < 1 else c[2] if y > h - 3 else c[1])
    return p
def flap(p, w, d, line, light, y0=0):
    for i in range(w // 2):
        y = y0 + int(i * d / (w / 2)); p.set(i, y, line); p.set(w - 1 - i, y, line); p.set(i, y + 1, light); p.set(w - 1 - i, y + 1, light)
def wax(r, a, b, c, o): 
    p = Px(r * 2 + 3, r * 2 + 3); q = r + 1.5; p.fill(lambda x, y: None if math.hypot(x - q, y - q) > r * (1 + .07 * math.sin(math.atan2(y - q, x - q) * 5)) else a if x + y < 2 * q - r * .7 else b if x + y < 2 * q + r * .6 else c); return p.outline(o)
def env(k, w=48, h=33):
    """k：star 牛皮纸 + 蓝火漆星星（上一个住户）；mayor 白信封 + 红火漆 + 花边（镇长）；open 拆开的，露出信纸；ghost 还没到"""
    T = 18 if k == 'open' else 2; p = Px(w + 2, h + T + 2)
    if k == 'ghost':
        q = Px(w, h)
        for x in range(2, w - 2):
            if x % 5 < 3: q.set(x, 0, '#B48E60'); q.set(x, h - 1, '#B48E60')
        for y in range(2, h - 2):
            if y % 5 < 3: q.set(0, y, '#B48E60'); q.set(w - 1, y, '#B48E60')
        p.paste(q, 1, T); return p
    may = k == 'mayor'; c = ('#FFFFFF', '#F6F1E4', '#D8D2C4') if may else (PAPER[1], PAPER[2], PAPER[4]); ln = '#B8B0A0' if may else PAPER[4]
    b = base(w, h, c, ln, c[0])
    if not may:
        for y in range(h):
            for x in range(w):
                if th(x, y) < y / h * .8: b.set(x, y, PAPER[3] if y > 1 and x else b.p[x, y])
    for i in range(int(w * .42)): b.set(i, h - 1 - int(i * .74), ln); b.set(w - 1 - i, h - 1 - int(i * .74), ln)
    if may:
        for x in range(w):
            for y in range(h):
                if (x < 3 or x > w - 4 or y < 3 or y > h - 4): b.set(x, y, ('#D9483B', '#D9483B', '#D9483B', '#FFFFFF', '#FFFFFF', '#5B96CC', '#5B96CC', '#5B96CC', '#FFFFFF', '#FFFFFF')[(x + y) % 10])
    if k == 'open':
        f = Px(w, 18)                                 # 掀起来的封口
        for y in range(18):
            half = w / 2 * (y + 1) / 18
            for x in range(int(w / 2 - half), int(w / 2 + half)): f.set(x, y, PAPER[4] if y < 17 and (x < w / 2 - half + 1.5 or x > w / 2 + half - 2.5) else PAPER[3])
        p.paste(f, 1, 1); s = Px(w - 8, 24); s.rect(0, 0, w - 8, 24, PAPER[0]); s.rect(0, 0, w - 8, 1, '#FFFFFF')
        for i, l in enumerate((22, 28)): s.rect(6, 6 + i * 5, l, 1, '#B89870')
        p.paste(s, 5, 8); q = Px(w, h)
        for y in range(h):
            for x in range(w):
                t = (abs(x - w / 2) / (w / 2)); z = 13 - t * 13
                if y >= z: q.set(x, y, ln if y < z + 1 else b.p[x, y] if b.on(x, y) else c[1])
        p.paste(q, 1, T + 1); return p.outline(INK)
    flap(b, w, h * .58, ln, c[0]); p.paste(b, 1, T)
    for x, y in ((1, T), (w, T), (1, T + h - 1), (w, T + h - 1)): p.set(x, y, None)
    p.outline(INK); s = seal(7) if not may else wax(7, '#F08A7A', '#D9483B', '#A8352E', '#6E1F24'); 
    if may: s.rect(6, 5, 5, 1, '#FFD0C0'); s.rect(6, 7, 5, 1, '#FFD0C0'); s.rect(6, 9, 5, 1, '#FFD0C0'); s.rect(8, 5, 1, 6, '#FFD0C0')
    p.paste(s, 1 + w // 2 - s.w // 2, T + int(h * .58) - s.h // 2 + 1); return p
def env_s():
    """徽章上、头顶泡泡里的小信封"""
    q = Px(16, 12)
    for y in range(12):
        for x in range(16): q.set(x, y, PAPER[1] if y < 2 else PAPER[2] if x < 11 else PAPER[3])
    for i in range(8):
        y = int(i * .85); q.set(i, y, PAPER[5]); q.set(15 - i, y, PAPER[5]); q.set(i, y + 1, PAPER[0]) if i < 7 else None; q.set(15 - i, y + 1, PAPER[0]) if i < 7 else None
    q.rect(0, 11, 16, 1, PAPER[4]); r = Px(18, 14); r.paste(q, 1, 1); r.outline(INK); s = Px(7, 7); s.ell(3.5, 3.5, 3, 3, '#5566B4', lambda u, v: '#8E9BE0' if u + v < -.6 else '#5566B4' if u + v < .7 else '#3C4A8E'); s.rect(3, 2, 1, 3, '#FFE28A'); s.rect(2, 3, 3, 1, '#FFE28A'); s.outline('#1F2748'); r.paste(s, 6, 4); return r
def rack():
    """信箱里面：一块旧木格子，上面一长格（镇长的），下面五格（上一个住户的），格子里暗"""
    w, h = 304, 158; p = Px(w, h); r = random.Random(4)
    def plank(x0, y0, x1, y1, k=1):
        for y in range(y0, y1):
            for x in range(x0, x1):
                v = math.sin((y if k else x) * .7 + 1.6 * math.sin((x if k else y) * .03) + x0); c = WOOD[1] if v > .7 else WOOD[2] if v > -.8 else WOOD[3]
                if y == y0 or x == x0: c = WOOD[0]
                if y == y1 - 1 or x == x1 - 1: c = WOOD[4]
                p.set(x, y, c)
    plank(1, 1, w - 1, h - 1)
    def hole(x, y, a, b):
        p.rect(x - 1, y - 1, a + 2, b + 2, INK)
        for j in range(b):
            for i in range(a): p.set(x + i, y + j, ramp(['#2E2130', '#3E2A32', '#523634', '#6A4638'], (j / b) * .85 + .2 * (i / a) ** 2, x + i, y + j, .7))
        p.rect(x, y, a, 3, '#1E1624'); p.rect(x, y, 2, b, '#241A28'); p.rect(x, y + b - 4, a, 4, WOOD[3]); p.rect(x, y + b - 4, a, 1, WOOD[1]); p.rect(x - 1, y + b, a + 2, 1, WOOD[0])
    hole(10, 11, w - 20, 54)
    for i in range(5): hole(10 + i * 58, 80, 52, 62)
    for x, y in ((5, 5), (w - 6, 5), (5, h - 6), (w - 6, h - 6)): p.ell(x + .5, y + .5, 2, 2, '#8D8CA2'); p.set(x, y, '#DCD6CC')
    return p.outline(INK)
def quill():
    """格子里的墨水瓶和羽毛笔"""
    p = Px(44, 46)
    p.poly([(22, 20), (22, 13), (27, 6), (34, 1), (41, 0), (40, 8), (35, 15), (28, 20)], '#FFFFFF'); p.poly([(41, 0), (40, 8), (35, 15), (28, 20), (24, 20)], '#C9D6EE')     # 羽毛
    for a in ((37, 12, 34, 10), (32, 17, 30, 15), (25, 8, 28, 11)): p.line(*a, '#8FA6D6')
    p.line(19, 27, 39, 2, '#8FA6D6')
    p.rect(12, 28, 14, 16, '#3C4A8E'); p.rect(12, 28, 4, 16, '#6C7CC8'); p.rect(22, 28, 4, 16, '#2A3568'); p.rect(14, 24, 10, 5, '#2A3568'); p.rect(13, 22, 12, 3, '#C9D2EE'); p.rect(16, 33, 7, 6, PAPER[1]); p.rect(18, 35, 3, 1, PAPER[5])
    return p.outline(INK)
def candle():
    p = Px(20, 40); p.rect(3, 34, 14, 4, '#D29A68'); p.rect(3, 34, 14, 1, '#F0C890'); p.rect(6, 14, 8, 20, '#FFF8E6'); p.rect(11, 14, 3, 20, '#E8D7B0'); p.rect(6, 14, 2, 7, '#FFFFFF'); p.rect(9, 11, 2, 3, INK)
    p.ell(10, 7, 2.6, 5, '#FFC94A', lambda u, v: '#FFFBE0' if math.hypot(u, v - .3) < .5 else '#FFC94A'); return p.outline(INK)
def books():
    p = Px(50, 24)
    for i, (x, y, w, c, d) in enumerate(((2, 16, 45, '#5B96CC', '#3F70A8'), (5, 9, 38, '#C9483F', '#93303A'), (3, 2, 40, '#5FAE57', '#3E8948'))): p.rect(x, y, w, 7, c); p.rect(x, y + 5, w, 2, d); p.rect(x + w - 6, y + 1, 6, 4, PAPER[0]); p.rect(x + 4, y, 2, 7, '#FFE28A')
    return p.outline(INK)
def flag(k):
    """信箱侧面竖起来的小红旗：两帧，飘"""
    p = Px(12, 15); p.rect(2, 1, 2, 13, '#DCD6CC'); p.rect(3, 1, 1, 13, '#8D8CA2')
    for x in range(7):
        y = 2 + ([0, 0, 1, 1, 1, 0, 0] if k else [0, 0, 0, 1, 1, 1, 1])[x]
        for j in range(5): p.set(4 + x, y + j, '#F08A7A' if j == 0 else '#A8352E' if j == 4 or x == (3 if k else 5) else '#E5503F')
    return p.outline(INK)
def bubble():
    p = Px(26, 24)
    def f(x, y):
        if y < 19: qx = max(4 - x + 1, 0, x - 21); qy = max(5 - y, 0, y - 14); return '#FFF8E6' if math.hypot(qx, qy) < 4.2 and 1 < x < 25 else None
        return '#FFF8E6' if abs(x - 13) < 22.5 - y else None
    p.fill(f)
    for x in range(26):
        for y in (17, 18):
            if p.on(x, y): p.set(x, y, '#EBD6AA')
    p.outline(INK); p.paste(env_s(), 4, 3); return p
def sign():
    """落款：没有名字，只画了一颗星"""
    s = K.Sk(20, 20, 3); K.star(s, 10, 10.5, 8); return s
ANIMS = {'flag': {'frames': ['flag_0', 'flag_1'], 'fps': 4}}
def frames():
    f = [('paper', paper(), {})]
    f += [('s_house', K.s_house(), {}), ('s_turnip', K.s_turnip(), {}), ('s_egg', K.s_egg(), {}), ('s_bell', K.s_bell(), {}), ('L_hatched', K.L_hatched(), {}), ('L_stars', K.L_stars(), {}), ('L_slime', K.L_slime(), {}), ('L_awake', K.L_awake(), dict(plate=[78, 40, 47, 17]))]
    f += [('hint_' + k, K.hint(k), {}) for k in ('egg', 'bell', 'slime', 'paw')]
    f += [('env_' + k, env(k), {}) for k in ('star', 'mayor', 'open', 'ghost')] + [('env_s', env_s(), {}), ('quill', quill(), {}), ('candle', candle(), {}), ('books', books(), {}), ('rack', rack(), {}), ('flag_0', flag(0), {}), ('flag_1', flag(1), {}), ('bubble', bubble(), {}), ('sign', sign(), {}), ('pin', nail(), {})]
    return f
