"""大史莱姆：和野外那种绿史莱姆是一家的，大了好几圈；肚子里吞着铜板、萝卜、一只鞋，打散了会掉出来。"""
from common import *
W, H = 96, 72; BX, BY = 48, 66       # 底边中点
G = GREEN
def shape(a, h):
    def f(x, y):
        v = (BY - y) / h
        if v < 0 or v > 1: return None
        w = a * (1 - ((v - .3) / .7) ** 2.25) ** .5 if v > .3 else a * (1 - .13 * ((.3 - v) / .3) ** 2.6)
        u = (x - BX) / max(w, .01)
        return (u, v) if abs(u) <= 1 else None
    return f
# 肚子里的东西：(横, 竖 相对身子, 画)
def swallowed(p, a, h, wob):
    items = [
        (-.50, .30, ['.oo.', 'oyyo', 'oyyo', '.oo.'], {'o': '#4C8F4A', 'y': '#C9D86A'}),
        (.44, .22, ['.oo.', 'oyyo', 'oyyo', '.oo.'], {'o': '#4C8F4A', 'y': '#C9D86A'}),
        (.66, .46, ['.oo', 'oyo', 'oo.'], {'o': '#4C8F4A', 'y': '#C9D86A'}),
        (-.10, .13, ['.gg..', 'oggo.', 'owwwo', 'owppo', '.opo.'], {'g': '#4FA35A', 'o': '#4C8F4A', 'w': '#D9EFC4', 'p': '#B7A6C8'}),
        (-.74, .16, ['oo...', 'oboo.', 'obbbo', 'ooooo'], {'o': '#4C8F4A', 'b': '#A99A6A'}),
    ]
    for i, (u, v, rows, pal) in enumerate(items):
        x0 = round(BX + u * a - 2); y0 = round(BY - v * h - 4 + (wob if i % 2 else -wob))
        for y, r in enumerate(rows):
            for x, ch in enumerate(r):
                if ch in pal and p.on(x0 + x, y0 + y): p.set(x0 + x, y0 + y, pal[ch])
def body(a, h, wob=0, tint=None):
    p = Px(W, H); f = shape(a, h)
    def col(x, y):
        q = f(x, y)
        if not q: return None
        u, v = q
        if tint: return tint
        # 当成一个球打光：左上来的光，明暗的边是弯的
        ny = max(-1, min(1, (v - .36) / .64)); n2 = min(1, u * u * .96 + ny * ny * .96); nz = (1 - n2) ** .5
        L = -.50 * u + .52 * ny + .69 * nz
        if v < .07: return G[5]
        if L < .10 or (v < .13 and u > .2): return G[5]
        if L < .42 or v < .12: return G[4]
        if L > .93: return G[2]
        return G[3]
    p.fill(col)
    if not tint: swallowed(p, a, h, wob)
    if not tint:
        # 左上一大块高光、一小点，右下一道反光
        cx, cy = BX - a * .46, BY - h * .73
        def hi(u, v): return G[0] if u + v < .2 else G[1]
        q = Px(W, H); q.ell(cx, cy, a * .20, h * .115, G[1], hi)
        for y in range(H):
            for x in range(W):
                if q.on(x, y) and p.on(x, y): p.set(x, y, q.get(x, y)[:3])
        for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
            X, Y = round(BX - a * .68) + dx, round(BY - h * .53) + dy
            if p.on(X, Y): p.set(X, Y, G[1])
        for i in range(6):
            X, Y = round(BX + a * (.80 - i * .035)), round(BY - h * (.26 - i * .028))
            if p.on(X, Y): p.set(X, Y, G[2])
    p.outline(INK)
    return p
EYE = {'#': INK, 'w': '#FFFFFF'}
def blit(p, rows, x, y, pal):
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            if ch in pal: p.set(x + i, y + j, pal[ch])
def face(p, a, h, kind, dx=0, dy=0, flash=False):
    y = round(BY - h * .50) + dy; x = BX + 2 + dx; ex = 12
    P = {'#': INK, 'w': INK if flash else '#FFFFFF', 'p': '#F27C6E', 'r': '#D9483B', 'm': '#7C2A26', 'b': '#8CCBEE'}
    def eyes(l, r=None): blit(p, l, x - ex - 2, y, P); blit(p, r or l, x + ex - 2, y, P)
    if kind == 'calm':
        eyes(['.###.', 'ww###', 'ww###', '#####', '#####', '.###.']); blit(p, ['#....#', '#....#', '.####.'], x - 3, y + 5, P)
    elif kind == 'blink':
        eyes(['.....', '.....', '.....', '#...#', '.###.']); blit(p, ['#....#', '#....#', '.####.'], x - 3, y + 5, P)
    elif kind == 'grr':        # 憋着劲要跳
        eyes(['##...', '.###.', 'ww###', 'w####', '#####', '.###.'], ['...##', '.###.', 'ww###', 'w####', '#####', '.###.']); blit(p, ['.######.', '#wwwwww#', '.######.'], x - 4, y + 6, P)
    elif kind == 'yay':        # 飞在天上
        eyes(['.###.', 'ww###', 'ww###', '#####', '#####', '#####', '.###.']); blit(p, ['.######.', '#mmmmmm#', '#mrrrrm#', '.#rrrr#.', '..####..'], x - 4, y + 5, P)
    elif kind == 'ouch':
        eyes(['##...', '..##.', '....#', '..##.', '##...'], ['...##', '.##..', '#....', '.##..', '...##']); blit(p, ['.####.', '#mrrm#', '#mrrm#', '.####.'], x - 3, y + 5, P)
    elif kind == 'tired':      # 快没力气了
        eyes(['..###', '##...', 'ww##.', 'w###.', '####.', '.##..'], ['###..', '...##', '.ww##', '.w###', '.####', '..##.']); blit(p, ['.####.', '#....#'], x - 3, y + 6, P)
        blit(p, ['..#..', '.#b#.', '.#bb#', '#bbb#', '.###.'], round(BX + a * .62), round(BY - h * .84), P)
    elif kind == 'land':
        eyes(['.....', '.###.', '#...#', '.....']); blit(p, ['.######.', '##....##'], x - 4, y + 4, P)
    if kind != 'none' and not flash:
        for s in (-1, 1): blit(p, ['ppp.', '.ppp'] if s < 0 else ['.ppp', 'ppp.'], x + s * (ex + 6) - 2, y + 6, P)
def pose(a, h, kind, wob=0, dx=0, dy=0, flash=False):
    p = body(a, h, wob, '#FFFFFF' if flash else None); face(p, a, h, kind, dx, dy, flash)
    return trim(p, BX, BY)
def frames():
    o = {}
    for i, (a, h, w) in enumerate(((32, 43, 0), (33, 41, 1), (34, 39, 1), (33, 41, 0))):
        o['boss_idle_%d' % i] = pose(a, h, 'calm', w); o['boss_low_%d' % i] = pose(a, h - 2, 'tired', w)
    o['boss_blink'] = pose(33, 41, 'blink')
    o['boss_squash_0'] = pose(36, 34, 'grr', 0, 0, -1); o['boss_squash_1'] = pose(39, 29, 'grr', 1, 0, -2); o['boss_squash_2'] = pose(38, 30, 'grr', 1, 1, -2)
    o['boss_jump'] = pose(27, 50, 'yay', 1, 0, -4); o['boss_air'] = pose(30, 44, 'yay', 0, 0, 0); o['boss_fall'] = pose(28, 48, 'yay', 1, 0, 8)
    o['boss_land_0'] = pose(42, 25, 'land', 0, 0, -2); o['boss_land_1'] = pose(37, 33, 'land', 1); o['boss_land_2'] = pose(30, 46, 'calm', 1)
    o['boss_hit'] = pose(34, 38, 'ouch', 1); o['boss_flash'] = pose(34, 38, 'ouch', 0, 0, 0, True)
    o['boss_swell'] = pose(40, 52, 'ouch', 1, 0, -2)
    for i in range(5): o['boss_burst_%d' % i] = burst(i)
    return o
def burst(i):
    """散开：白光 → 一圈绿浆 → 往外飞的小滴"""
    S = 112; p = Px(S, 84); cx, cy = 56, 50
    if i == 0:
        # 胀破的那一瞬：带尖角的白光，外面一圈绿
        def spike(R, r): return [(cx + math.cos(k * math.pi / 14) * (R if k % 2 == 0 else r), cy - 2 + math.sin(k * math.pi / 14) * (R if k % 2 == 0 else r) * .76) for k in range(28)]
        p.poly(spike(47, 34), G[3]); p.poly(spike(42, 30), G[1]); p.poly(spike(36, 25), '#FFFFFF')
        p.outline(INK)
    else:
        n = 16; R = [0, 34, 43, 49, 53][i]; r = [0, 6.2, 4.6, 3.1, 1.6][i]
        if i == 1:
            p.fill(lambda x, y: (G[3] if y < cy else G[4]) if .62 < math.hypot((x - cx) / 38, (y - cy) / 28) + .09 * math.sin(math.atan2(y - cy, x - cx) * 9) < 1 else None)
        for k in range(n):
            a = k * math.pi * 2 / n + .12 * (k % 3); q = R * (1 if k % 2 else .78); X = cx + math.cos(a) * q; Y = cy + math.sin(a) * q * .72 - [0, 4, 7, 5, 0][i]
            rr = r * (1.15 if k % 3 == 0 else .85)
            p.ell(X, Y, rr, rr, G[3], lambda u, v: G[1] if u + v < -.75 else G[3] if u + v < .55 else G[5])
        p.outline(INK)
    q, m = trim(p, cx, 74); return q, m
def goo(i):
    """挨打溅出来的一小撮"""
    p = Px(25, 19); cx, cy = 12, 12
    pts = [[(-3, -2, 2), (3, -3, 2), (0, -5, 1.6)], [(-6, -5, 1.9), (6, -6, 1.9), (0, -8, 1.6), (-3, -1, 1.3), (4, 0, 1.2)], [(-8, -4, 1.4), (8, -5, 1.4), (1, -9, 1.1), (-5, 1, 1), (6, 2, 1)], [(-9, 0, .9), (9, -1, .9), (2, -5, .8)]][i]
    for x, y, r in pts: p.ell(cx + x + .5, cy + y + .5, r, r, G[2], lambda u, v: G[1] if u + v < -.4 else G[3])
    if i < 3: p.outline(INK)
    return p
def shadow(rx, ry): return soft_ellipse(rx, ry, INK, 92)
def tele(i):
    """要砸下来的地方：一圈一明一暗的橙红色"""
    rx, ry = 46, 25; p = Px(rx * 2 + 4, ry * 2 + 4); cx, cy = p.w / 2, p.h / 2
    for y in range(p.h):
        for x in range(p.w):
            dx, dy = (x + .5 - cx) / rx, (y + .5 - cy) / ry; d = math.hypot(dx, dy)
            if d > 1.02: continue
            seg = int((math.atan2(dy, dx) / (math.pi * 2) + .5) * 24 + i * .5) % 2
            if d > .92:
                c, a = ('#FFF0A8', 240) if seg else ('#D9483B', 235)
            elif d > .86: c, a = '#D9483B', 130
            else: c, a = '#F0704B', [58, 84][i % 2]
            r, g, b, _ = rgb(c); p.p[x, y] = (r, g, b, a)
    return p
def wave(i):
    """落地荡开的一圈尘土"""
    rx, ry = [(36, 17), (44, 22), (51, 26), (56, 29)][i]; p = Px(rx * 2 + 4, ry * 2 + 6); cx, cy = p.w / 2, p.h / 2 + 1; a0 = [235, 210, 160, 90][i]
    n = 22
    for k in range(n):
        a = k * math.pi * 2 / n; X = cx + math.cos(a) * (rx - 3); Y = cy + math.sin(a) * (ry - 3); r0 = [4.4, 4, 3, 2][i] * (1.15 if k % 2 else .85)
        for y in range(p.h):
            for x in range(p.w):
                d = math.hypot(x + .5 - X, (y + .5 - Y) * 1.15)
                if d <= r0:
                    r, g, b, _ = rgb('#FFF6E4' if (x - X) + (y - Y) < 0 else '#E3D3B2'); p.p[x, y] = (r, g, b, a0)
    return p
