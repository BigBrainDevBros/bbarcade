"""每个镇都有一套的零件：路灯、石坎和台阶、小桥、篱笆、地上落的东西、空气里飘的东西。"""
from common import *
SOIL = ['#C9935F', '#A8734A', '#855538', '#5E3A2A']; ROCK = ['#D8CFC4', '#B3A698', '#8C7E74', '#655A56']; MOSSY = ['#C6D6CE', '#9DB4B0', '#748E90', '#4F666C']
BAMBOO = ['#DDEB9E', '#A9CC62', '#77A046', '#4A7038']
FACE = ['', 'rock', 'cut', 'cut', 'moss', 'log', 'cane', 'soil', 'cut', 'log']          # 每个镇的坎子是什么做的（柳溪不用）
# ---------------- 坎子：上头一层草，下头一面墙。16 宽，左右能接着排 ----------------
def ledge(k, v=0, end=''):
    W, H = 16, 30; p = Px(W, H); g = ground(k); st = FACE[k]; r = dict(rock=ROCK, cut=SLATE[1:] if k == 2 else STONE[1:], moss=MOSSY, log=DARKWOOD, cane=BAMBOO, soil=SOIL)[st]
    if k == 1: r = ['#CDB9A8', '#A98F80', '#836A62', '#5C4A4A']
    for y in range(6, H - 1):
        for x in range(W):
            X = x + v * 16; row = (y - 6)
            if st in ('rock', 'moss', 'soil'):                  # 一块一块咬着的石头 / 土坡里嵌着石子
                cw = 9 if st != 'soil' else 13; ry = row // 8; xx = X + ry * 5; cx_ = xx % cw; cell = xx // cw; e = row % 8
                l = h2(cell, ry, k * 7 + 1)
                if st == 'soil': c = r[1] if (h2(X // 3, row // 2, 3) > .16) else r[0] if row < 14 else r[2]; c = r[2] if row > 17 else c; 
                else:
                    c = r[1] if l < .6 else r[0]
                    if cx_ == 0 or e == 7: c = r[3]
                    elif cx_ == 1 and e < 6 or e == 0: c = r[0]
                    elif cx_ >= cw - 2 or e == 6: c = r[2]
                if st == 'soil' and l > .45 and 2 < cx_ < 9 and 1 < e < 7: c = STONE[1] if e < 4 and cx_ < 6 else STONE[3] if e == 6 or cx_ == 8 else STONE[2]
            elif st == 'cut':                                   # 方方正正的条石
                ry = row // 6; xx = X + (ry % 2) * 8; e = row % 6; c = r[1] if h2(xx // 16, ry, 5) < .7 else r[0]
                if e == 5 or xx % 16 == 0: c = r[3]
                elif e == 0 or xx % 16 == 1: c = r[0]
                elif e == 4: c = r[2]
            elif st == 'log':                                   # 一根根横木
                e = row % 6; c = r[[0, 1, 1, 2, 3, 4][e]]
                if e in (1, 2) and h2(X // 4, row // 6, 2) < .22: c = r[2]
            else:                                               # 竹排：一根根竖着
                e = X % 4; c = r[[0, 1, 2, 3][e]]; 
                if (row + (X // 4) * 5) % 9 == 0: c = r[3]
                elif (row + (X // 4) * 5) % 9 == 1 and e < 3: c = r[0]
            if row < 3 + (h2(X, 1, 4) > .5): c = mix(c, INK, .34)                             # 草檐底下的暗影
            if row > 19: c = mix(c, INK, .22)
            p.set(x, y, c)
    for x in range(W):
        X = x + v * 16; d = 4 + int(2.4 * h2(X // 2, 7, k) + 1.2 * math.sin(X * .8))
        for y in range(0, d + 1): p.set(x, y, g[1] if y > 0 else g[0])
        p.set(x, d + 1, g[2]); p.set(x, d + 2, g[3])
        if h2(X, 9, k) < .16: p.set(x, 2, g[0])
        p.set(x, H - 1, INK)
    if end:
        for y in range(3, H):
            q = 1 if y < 8 else 0
            xs = range(0, 2 + q) if end == 'l' else range(W - 2 - q, W)
            for x in xs: p.set(x, y, None if (x in (0, W - 1) and (y < 6 or y > H - 3)) else (INK if x in (0, W - 1) else mix(p_hex(p, x, y), INK, .3)))
    return p, dict(ax=8, ay=29, foot=[16, 12], cap=1)
def p_hex(p, x, y): return hx(p.get(x, y))
def steps(k):
    """路上的台阶：两格宽、两格高，平铺在路上，能走"""
    W, H = 32, 32; p = Px(W, H); st = FACE[k] or 'cut'; r = dict(rock=ROCK, cut=STONE[1:], moss=MOSSY, log=DARKWOOD[:4], cane=BAMBOO, soil=STONE[1:])[st]
    if k == 2: r = SLATE[:4]
    if k == 1: r = ['#DCCBBB', '#BBA494', '#94796F', '#5C4A4A']
    if k in (6,): r = ['#E0D6B8', '#C2B48E', '#978762', '#665A44']
    for i in range(5):
        y0 = 1 + i * 6
        for x in range(W):
            j = (x + i * 11) % 16
            for y in range(6): c = [r[0], r[1], r[1], r[1], r[2], r[3]][y]; c = r[2] if j == 0 and 0 < y < 4 else c; p.set(x, y0 + y, c)
    for y in range(1, 31): p.set(0, y, INK); p.set(31, y, INK); p.set(1, y, r[2]) ; p.set(30, y, r[2])
    for x in range(W): p.set(x, 31, INK) if 0 < x < 31 else None
    return p, dict(ax=16, ay=31)
# ---------------- 小桥：平铺，能走 ----------------
BRG = [dict(t='plank', d=WOOD), dict(t='plank', d=DARKWOOD, rail='#B13527'), dict(t='stone', d=SLATE), dict(t='plank', d=['#F6E3CC', '#E9C9A6', '#CFA27C', '#9C7055', '#5E4038'], rail='#FFF4DF'), dict(t='stone', d=['#E0EDE8', '#BCCFCB', '#94ACAC', '#6C868A', '#4A6066']),
       dict(t='plank', d=['#DDCDA8', '#BFA97E', '#9C8660', '#6E5D45', '#453A30']), dict(t='cane', d=BAMBOO + ['#33502E']), dict(t='plank', d=WOOD, rail='#D94F82'), dict(t='plank', d=['#E9D8B8', '#C9B08A', '#A48A68', '#74604C', '#473A34'], rail='#F7FBFF'), dict(t='log', d=WOOD)]
def bridge(k, n, way='ew'):
    """way = ew：人东西走，n 格长、两格宽；ns：人南北走，两格宽、n 格长。两边各伸出去 4 像素搭在岸上"""
    b = BRG[k]; d = b['d']; L = n * 16 + 8; B = 38; p = Px(L, B) if way == 'ew' else Px(B, L); s = (lambda a, t, c: p.set(a, t, c)) if way == 'ew' else (lambda a, t, c: p.set(t, a, c))
    for a in range(L):
        for t in range(3, B - 3):
            if b['t'] in ('plank', 'cane', 'log'):
                w = 5 if b['t'] != 'cane' else 4; e = a % w; q = a // w; c = d[1] if h2(q, 3, k) < .6 else d[2] if b['t'] != 'cane' else d[1]
                if e == w - 1: c = d[3]
                elif e == 0: c = d[0]
                if t in (8, B - 9) and e == 2: c = d[3]
                if b['t'] == 'cane' and (t + q * 7) % 13 == 0: c = d[2]
                elif b['t'] == 'log' and (t * 3 + q * 5) % 17 == 0: c = d[2]
            else:
                row = (t - 3) // 8; e = (t - 3) % 8; f = (a + row % 2 * 6) % 12; c = d[1] if h2((a + row % 2 * 6) // 12, row, k) < .7 else d[0]
                if e == 7 or f == 0: c = d[3]
                elif e == 0 or f == 1: c = d[0]
            s(a, t, c)
    rc = b.get('rail'); r1 = [mix(rc, '#FFFFFF', .35), rc, mix(rc, INK, .35)] if rc else [d[0], d[1], d[3]]
    for t0 in (0, B - 6):                                       # 两边的栏杆
        for a in range(L):
            s(a, t0, INK); s(a, t0 + 1, r1[0]); s(a, t0 + 2, r1[1]); s(a, t0 + 3, r1[2]); s(a, t0 + 4, INK); s(a, t0 + 5, INK if a % 8 == 4 else mix(d[3], INK, .4))
    step = 16 if L > 30 else L - 5
    for a0 in list(range(0, L - 4, step)) + [L - 5]:            # 柱头
        for t0 in (0, B - 6):
            for i in range(5):
                for j in range(-1, 6): s(a0 + i, t0 + j if t0 else t0 + max(0, j), INK if i in (0, 4) or j in (-1, 5) else r1[0] if i == 1 or j == 0 else r1[1] if i < 3 else r1[2])
    if way == 'ns': return p, dict(ax=B // 2, ay=L - 1)
    return p, dict(ax=L // 2, ay=B - 1)
def archbridge(k):
    """跨过大河的拱桥：桥面中间高、两头低，前面看得见三个桥洞。七格长"""
    b = BRG[k]; d = b['d']; L = 7 * 16 + 14; H = 62; p = Px(L, H); cx = L / 2; up = lambda x: int(round(9 * (1 - ((x + .5 - cx) / (L / 2)) ** 2)))
    for x in range(L):
        u = up(x); y0 = 14 - u + 4
        for y in range(y0 + 1, y0 + 33):
            row = (y - y0) // 7; f = (x + row % 2 * 6) % 12; e = (y - y0) % 7; c = d[1] if h2((x + row % 2 * 6) // 12, row, 3) < .65 else d[0]
            if e == 6 or f == 0: c = d[2]
            if abs(x + .5 - cx) < L * .5 and x % 12 == 0: c = d[2]
            p.set(x, y, c)
        for y in range(y0 + 33, 56):                            # 桥身
            row = (y - 30) // 5; f = (x + row % 2 * 5) % 10; c = d[2] if f and (y - 30) % 5 else d[3]; p.set(x, y, c)
    for i, (c0, rx, ry) in enumerate(((cx - 34, 12, 13), (cx, 15, 18), (cx + 34, 12, 13))):   # 桥洞
        def f(x, y):
            u = (x - c0) / rx; v = (56 - y) / ry
            if v < 0: return None
            q = u * u + v * v
            return None if q > 1.42 else d[0] if q > 1.0 and u < .2 else d[1] if q > 1.0 else '#3A6E92' if v > .28 else '#5FA3C8'
        p.fill(f, (c0 - rx - 4, 56 - ry - 6, c0 + rx + 4, 56))
    r = [d[0], d[1], d[3]]
    for x in range(L):
        u = up(x); 
        for y0 in (14 - u - 2, 14 - u + 31):                    # 前后两道石栏
            for j, c in enumerate((INK, r[0], r[1], r[2], d[3], d[2] if x % 6 < 2 else d[4], d[2] if x % 6 < 2 else d[4], INK)): p.set(x, y0 + j, c)
    for x0 in range(1, L - 5, 17):
        u = up(x0 + 2)
        for y0 in (14 - u - 6, 14 - u + 27):
            for i in range(6):
                for j in range(12): p.set(x0 + i, y0 + j, INK if i in (0, 5) or j in (0, 11) else r[0] if i == 1 or j == 1 else r[1] if i < 4 else r[2])
    return framed(p).outline(INK).crop(), dict(ax=L // 2 + 1, ay=52)
# ---------------- 路灯（脚下还是那么大） ----------------
def lamp(k):
    p = Px(16, 38); I = 8; glow = ['#FFFFFF', '#FFE2A8', '#E5B565']
    def pole(y0, y1, c, w=2): p.rect(I - w // 2, y0, w, y1 - y0, c[1]); p.rect(I - w // 2, y0, 1, y1 - y0, c[0]); p.rect(I + w - w // 2 - 1, y0, 1, y1 - y0, c[2]) if w > 2 else None
    def light(x, y, w, h): p.rect(x, y, w, h, glow[1]); p.rect(x, y, 1, h, glow[0]); p.rect(x + w - 1, y, 1, h, glow[2])
    if k in (0, 5, 8):                                          # 木柱挑一盏灯笼 / 渔灯
        wd = WOOD if k == 0 else DARKWOOD; pole(3, 36, wd[1:], 3); p.rect(I - 1, 4, 7, 2, wd[2]); p.rect(I - 1, 4, 7, 1, wd[1]); p.set(I + 5, 6, INK)
        c = {0: ['#D9F28A', '#97CB5C', '#5E9A44'], 5: glow, 8: ['#FFFFFF', '#CDE6F7', '#8DB9D8']}[k]; p.rect(I + 3, 7, 5, 6, c[1]); p.rect(I + 3, 8, 1, 4, c[0]); p.rect(I + 7, 8, 1, 4, c[2]); p.rect(I + 5, 9, 1, 2, '#FFFBE0'); p.rect(I + 4, 13, 3, 1, REDS[1] if k != 8 else '#3A73A0')
        p.rect(I - 3, 34, 7, 3, STONE[2]); p.rect(I - 3, 34, 7, 1, STONE[1])
    elif k in (2, 4, 6):                                        # 石灯笼
        s = {2: SLATE, 4: ['#E0EDE8', '#BCCFCB', '#94ACAC', '#6C868A'], 6: STONE}[k]
        p.poly([(I - 7, 13), (I, 5), (I + 7, 13)], lambda x, y: s[1] if x < I else s[2]); p.rect(I - 7, 13, 14, 2, s[2]); p.rect(I - 7, 13, 7, 1, s[0]); p.rect(I - 1, 3, 2, 3, s[1])
        p.rect(I - 5, 15, 10, 8, s[1]); light(I - 3, 16, 6, 6); p.rect(I + 4, 15, 1, 8, s[3]); p.rect(I - 1, 16, 1, 6, s[2]); p.rect(I - 6, 23, 12, 2, s[1]); p.rect(I - 6, 24, 12, 1, s[3])
        p.rect(I - 3, 25, 6, 9, s[1]); p.rect(I - 3, 25, 2, 9, s[0]); p.rect(I + 1, 25, 2, 9, s[2]); p.rect(I - 5, 33, 10, 4, s[2]); p.rect(I - 5, 33, 10, 1, s[0])
        if k != 2: 
            for x, y in ((3, 12), (4, 11), (5, 13), (2, 13), (10, 33), (11, 34)): p.set(x, y, '#7CBF7A' if k == 6 else '#7ACBAE')
    elif k in (3, 7):                                           # 红 / 粉灯笼，两只一串
        c = REDS if k == 3 else ['#FFC9DA', '#F77FA6', '#C2487A', '#8E2F5C']; pole(2, 36, DARKWOOD[1:], 3); p.rect(I - 6, 3, 13, 2, DARKWOOD[1])
        for x0 in (I - 7, I + 2): p.rect(x0, 7, 6, 7, c[1]); p.rect(x0, 8, 1, 5, c[0]); p.rect(x0 + 1, 7, 1, 7, c[0]); p.rect(x0 + 5, 8, 1, 5, c[2]); p.rect(x0 + 1, 6, 4, 1, '#F0C04B'); p.rect(x0 + 1, 14, 4, 1, '#F0C04B'); p.set(x0 + 3, 10, '#FFF0A8'); p.set(x0 + 3, 15, '#F0C04B'); p.set(x0 + 3, 16, c[2])
        p.rect(I - 3, 34, 7, 3, STONE[2]); p.rect(I - 3, 34, 7, 1, STONE[1])
    elif k == 1:                                                # 木头灯亭
        pole(16, 36, DARKWOOD[1:], 4); p.poly([(I - 7, 8), (I, 1), (I + 7, 8)], lambda x, y: '#C4552F' if x < I else '#8E3427'); p.rect(I - 7, 8, 14, 1, '#6B2A26'); p.rect(I - 4, 9, 8, 7, DARKWOOD[2]); light(I - 3, 9, 6, 6); p.rect(I - 1, 9, 1, 6, DARKWOOD[2]); p.rect(I - 5, 16, 10, 1, DARKWOOD[1]); p.rect(I - 4, 34, 8, 3, DARKWOOD[3])
    else:                                                       # 松风：铁架马灯
        pole(5, 36, TILE_B[1:], 2); p.rect(I - 5, 3, 7, 2, TILE_B[1]); p.rect(I - 5, 5, 1, 2, TILE_B[2]); p.rect(I - 8, 7, 7, 2, TILE_B[2]); light(I - 7, 9, 5, 6); p.rect(I - 8, 15, 7, 2, TILE_B[2]); p.rect(I - 3, 34, 6, 3, TILE_B[2]); p.rect(I - 3, 34, 6, 1, TILE_B[0])
    q = framed(p).outline(INK); return q, dict(ax=9, ay=38, foot=[4, 3], cap=1)
# ---------------- 栅栏：镇上十户的篱笆，位置和挡路的范围都不变，只换材料 ----------------
FEN = {0: None, 1: DARKWOOD, 2: SLATE, 3: ['#FFFFFF', '#FFF4DF', '#E8CFC0', '#C49A94', '#7E5560'], 4: ['#DCE8E2', '#B4C8C4', '#8CA4A6', '#5F7A80', '#3E555C'], 5: ['#D8C6A0', '#B59F78', '#927C5A', '#65553F', '#40352B'], 6: BAMBOO + ['#33502E'], 7: ['#F0B48C', '#D8875E', '#B0623F', '#7C4030', '#4A2A28'], 8: ['#F7FBFF', '#D6E4EE', '#A8BED0', '#7088A0', '#43566C'], 9: ['#D8A47A', '#B87C52', '#935A3A', '#683C2A', '#40261E']}
def fences(k):
    c = FEN[k]; out = {}
    if not c: return out
    if k in (2,):                                               # 石桥：矮石栏
        p = Px(16, 13); p.rect(0, 3, 16, 9, c[1]); p.rect(0, 2, 16, 2, c[0]); p.rect(0, 4, 16, 1, c[3]); p.rect(0, 10, 16, 2, c[2]); p.rect(2, 6, 4, 3, c[3]); p.rect(9, 6, 4, 3, c[3]); p.rect(2, 6, 4, 1, INK); p.rect(9, 6, 4, 1, INK); p.rect(0, 1, 16, 1, INK); p.rect(0, 12, 16, 1, INK); p.rect(7, 0, 1, 13, c[3])
        out['fence_h'] = (p, dict(ax=8, ay=12, cap=1)); q = Px(6, 20); q.rect(0, 1, 6, 19, INK); q.rect(1, 0, 4, 1, INK); q.rect(1, 1, 4, 18, c[1]); q.rect(1, 1, 1, 18, c[0]); q.rect(4, 1, 1, 18, c[3]); q.rect(1, 8, 4, 1, c[3]); q.rect(1, 16, 4, 1, c[3]); out['fence_v'] = (q, dict(ax=3, ay=19, cap=1)); return out
    src = {'#D29A68': c[1], '#B07A4F': c[2], '#7E5131': c[3]}
    for n in ('fence_h', 'fence_v'):
        p, m = PROPS.get(n); q = Px(p.w, p.h); q.im = recolor(p.im, src); q.p = q.im.load()
        if k == 6:                                              # 竹篱笆：看得见竹节
            for y in range(q.h):
                for x in range(q.w):
                    if hx(q.get(x, y)) == c[1] and (x + y * 2) % 7 == 0: q.set(x, y, c[0])
        m['cap'] = 1; out[n] = (q, m)
    return out
# ---------------- 房顶和牌坊：还是原来那间房子，屋顶往这个镇的颜色靠一点 ----------------
ROOF = {'a': ['#E5677D', '#D9483B', '#A8352E'], 'b': ['#8CCBEE', '#57A0D3', '#3A73A0'], 'c': ['#5BA85A', '#3E8948', '#2F6B3C'], 'd': ['#D29A68', '#B07A4F', '#7E5131'], 'e': ['#B9A3D6', '#8A6FB0', '#6B5190']}
TINT = [('#8FC65A', .30), ('#D9622B', .45), ('#7E8FA0', .62), ('#F2A0A8', .48), ('#5FB8A8', .48), ('#B49A58', .55), ('#8FA04A', .52), ('#E8718F', .46), ('#4F8FD0', .46), ('#9A6240', .50)]
def houses(k):
    out = {}; col, f = TINT[k]
    for h in 'abcde':
        p, m = PROPS.get('house_' + h); t = {}
        base = ROOF[h]; b0 = rgb(base[1]); 
        for i, c in enumerate(base): t[c] = mix(c, mix(col, '#FFFFFF' if i == 0 else INK, .25 if i == 0 else .0 if i == 1 else .28), f)
        q = Px(p.w, p.h); q.im = p.im.copy(); q.p = q.im.load(); r = recolor(p.im, t); d = r.load()
        for y in range(0, 27):                                  # 只染屋顶那一截，门窗不动
            for x in range(p.w): q.p[x, y] = d[x, y]
        out['house_' + h] = (q, m)
    p, m = PROPS.get('gate_wild'); g = GATE[k]; q = Px(p.w, p.h); q.im = recolor(p.im, {'#F0A04B': g[0], '#C46F2A': g[1], '#A8352E': g[2], '#8D97A8': g[3], '#667085': g[4], '#3A3F4B': g[5]}); q.p = q.im.load(); out['gate_wild'] = (q, m)
    return out
# ---------------- 两户连在一起的房子 ----------------
# 一栋长屋切成左右两半（house_a_l、house_a_r），每半和单户的 house_a 一样大、锚点一样，所以挡路、门牌、花环、彩灯全照旧：物件还叫 house_a，只是换上这张皮。
# 屋脊连成一条，正中间一根共用的大烟囱；门、窗、墙的颜色两家各是各的（左边 a 右边 c 这样岔开），一眼看得出是两户。
DUO_R = dict(a='b', b='d', c='e', d='a', e='c')
def duos(k):
    H = houses(k); out = {}
    for h in 'abcde':
        L = H['house_' + h][0]; R = H['house_' + DUO_R[h]][0]; m = H['house_' + h][1]; w, hh = L.w, L.h; full = Px(w * 2, hh); lp = L.p; rp = R.p; f = full.p
        for y in range(hh):
            for x in range(w * 2):
                if y < 5: c = lp[14 if x >= 14 else x, y] if x < 82 else ((0, 0, 0, 0) if y < 4 or x > w + 40 else lp[14, 4])        # 屋脊；原来右边那根烟囱不要
                elif y < 26: c = lp[x, y] if x < 14 else lp[x - w, y] if x >= w + 26 else lp[14 + (x - 14) % 4, y]                # 屋瓦四格一轮，接得上
                elif x < 41: c = lp[x, y]
                elif x >= w + 7: c = rp[x - w, y]
                elif y >= 51: c = lp[8, y]                                                                                          # 石头墙脚
                elif 46 <= x <= 49: c = lp[4 if x in (46, 49) else 5, y] if y > 26 else lp[10, y]                                   # 两家中间的木柱
                else: c = (lp if x < w else rp)[10 if y < 29 else 6, y]
                f[x, y] = c
        for y in range(7):                                       # 正中间一根共用的大烟囱（比单户的宽一倍）
            for x in range(17):
                c = lp[32 if x == 0 else 39 if x >= 15 else 33 + (x % 2 if x < 11 else 4), min(y, 4)] if y < 5 else None
                if y < 3: c = lp[31 if x == 0 else 40 if x == 16 else 34, y] if y else (lp[34, 0] if 0 < x < 16 else (0, 0, 0, 0))
                elif y < 7: c = lp[32, 3] if x in (1, 15) else (0, 0, 0, 0) if x in (0, 16) else lp[34 if x < 10 else 37, 3]
                if c and c[3]: f[40 + x, y] = c
        for i, n in enumerate('lr'):
            q = Px(w, hh); q.im = full.im.crop((i * w, 0, i * w + w, hh)); q.p = q.im.load(); out['house_%s_%s' % (h, n)] = (q, dict(m))
    return out
GATE = [('#C9E08A', '#7FB24C', '#4C7A38', '#B8C6A0', '#6E8C62', '#3E5A40'), ('#F08A4B', '#C4452A', '#8E2A26', '#C98A6A', '#8E4A3A', '#5A2C2C'), ('#E6ECF0', '#A9B4C0', '#7F8C9B', '#8D97A8', '#5D6879', '#3A4350'), ('#FFF4DF', '#F1CFC8', '#D89AA0', '#F29A9A', '#C9505A', '#8A303E'), ('#D8F0E8', '#8CC4B8', '#5A9490', '#9ADAC8', '#4E9C98', '#2C6068'),
        ('#D8C6A0', '#A98F66', '#7A6446', '#C8B27A', '#8C7644', '#564628'), ('#DDEB9E', '#93B850', '#5E8A3C', '#B8C48A', '#6E8048', '#3E5030'), ('#FFC9DA', '#E8718F', '#B0466C', '#DDA886', '#A8644A', '#6B3A34'), ('#FFFFFF', '#CFE0EE', '#93B0CC', '#8CC0EE', '#3E7CC0', '#24508A'), ('#E0A070', '#A8623E', '#74402C', '#8FA070', '#566A48', '#334430')]
# ---------------- 绿叶子的小东西：照着地面的颜色换 ----------------
def greens(k):
    f = 1.0; t = {c: toned(c, k, 'grass', .8) for c in ('#7CC576', '#5BA85A', '#8FD07A', '#3E8948', '#2F6B3C')}; out = {}
    for n in ('bush', 'deco_grass_a', 'deco_grass_b', 'reeds', 'lilypad', 'grass_tuft', 'grass_tuft_empty', 'bush_berry', 'deco_flower_a', 'deco_flower_b', 'deco_flower_c', 'rock_a', 'rock_b', 'flower_patch_a', 'flower_patch_b', 'fern'):
        p, m = PROPS.get(n); tt = dict(t)
        if n.startswith('deco_flower'): tt.update(FLOWER[k][n[-1]])
        if n.startswith('rock') and k in ROCKC: tt.update(ROCKC[k])
        elif n.startswith('rock'): continue
        q = Px(p.w, p.h); q.im = recolor(p.im, tt); q.p = q.im.load(); m['cap'] = 1 if n.startswith(('bush', 'rock')) else 0; out[n] = (q, m)
    return out
def fl(a, b, c): return {'a': {'#FFFFFF': a[0], '#FFF4DF': a[1]}, 'b': {'#F5B3BC': b[0], '#E5677D': b[1]}, 'c': {'#B9A3D6': c[0], '#8A6FB0': c[1]}}
W_ = ('#FFFFFF', '#FFF4DF'); FLOWER = [fl(W_, ('#FFF3A0', '#F2CE4A'), ('#A9C8F0', '#5B8FD0')), fl(('#FFD98A', '#F0A04B'), ('#FF9A6A', '#D9483B'), ('#E8A0B0', '#A8455E')), fl(W_, ('#D6E2F0', '#93A8C8'), ('#B9A3D6', '#7C6AA8')), fl(W_, ('#FFD6DC', '#F09AAE'), ('#FFE9A8', '#F0C04B')), fl(W_, ('#BFE0FF', '#5B9BE0'), ('#CDB8F4', '#8A78D8')),
    fl(W_, ('#FFF0A0', '#E0BC48'), ('#F0D0E0', '#C080A0')), fl(W_, ('#E0F0A0', '#A8C850'), ('#D8C8F0', '#9A80C0')), fl(('#FFE4EC', '#FFC2D2'), ('#FFA8C0', '#E05A86'), ('#FFF0A0', '#F0C04B')), fl(W_, ('#FFC6DC', '#F07AA8'), ('#A8D0FF', '#4F8FE0')), fl(('#FFF0B0', '#F0C860'), ('#F4C08A', '#D08040'), ('#C8B0E0', '#8060A8'))]
RK = lambda r: {'#DCD6CC': r[0], '#C4BAAD': r[1], '#9C8F82': r[2]}
ROCKC = {1: RK(['#DCCBBB', '#BBA494', '#94796F']), 2: RK(SLATE[1:4]), 4: RK(['#D2E2DC', '#A6BFBC', '#7A969A']), 6: RK(['#D0D8B4', '#A8B48C', '#7E8A68']), 8: RK(['#E4ECF2', '#BCCAD6', '#8E9FB0'])}
# ---------------- 地上落的东西（平铺，不挡路） ----------------
LIT = [(['#C6E67C', '#5F9A44'], 'leaf'), (['#E4572E', '#F09A35', '#F2C740', '#B13527'], 'leaf'), (['#A5BD5A', '#6FA67C'], 'leaf'), (['#FFFFFF', '#FFE3E6', '#F6B9C4'], 'petal'), (['#BFE0FF', '#FFFFFF', '#CDB8F4'], 'petal'), (['#D3D58A', '#8A9448'], 'leaf'), (['#DDEB9E', '#5C8F3C'], 'blade'), (['#FFC9DA', '#F77FA6', '#D94F82'], 'petal'), (['#FFFFFF', '#C2EDD8'], 'petal'), (['#94523A', '#C0744A', '#3E6C46'], 'needle')]
def litter(k, v):
    W, H = [(34, 20), (26, 16), (18, 12)][v]; p = Px(W, H); cs, kind = LIT[k]; n = [30, 19, 10][v]
    for i in range(n):
        a = h2(i, 1, k * 5 + v) * 6.283; d = math.sqrt(h2(i, 2, k * 5 + v)); x = int(W / 2 + math.cos(a) * d * (W / 2 - 2)); y = int(H / 2 + math.sin(a) * d * (H / 2 - 2)); c = cs[int(h2(i, 3, k) * len(cs))]; dk = mix(c, INK, .3)
        if kind == 'petal': p.set(x, y, c); p.set(x + 1, y, c) if i % 3 else None; p.set(x, y + 1, mix(c, INK, .18)) if i % 2 else None
        elif kind == 'leaf': p.set(x, y, c); p.set(x + 1, y, c); p.set(x + 1, y + 1, dk); p.set(x - 1, y + 1, c) if i % 2 else None
        elif kind == 'blade': p.line(x - 1, y, x + 2, y + (1 if i % 2 else -1), c)
        else: p.line(x - 1, y + 1, x + 1, y - (i % 2), c)
    return p, dict(ax=W // 2, ay=H - 1)
# ---------------- 空气里飘的（world/air.js 画） ----------------
def air(k):
    cs = LIT[k][0]; out = {}
    def tiny(rows, pal): return art(rows, pal), {}
    kind = ['willow', 'maple', 'mote', 'petal', 'mist', 'mote', 'blade', 'petal', 'mote', 'needle'][k]
    if kind == 'maple':
        for i, c in enumerate(cs[:3]): pal = dict(a=c, b=mix(c, INK, .3)); out['air_%d' % (i * 2)] = tiny(['.a.', 'aaa', '.b.'], pal); out['air_%d' % (i * 2 + 1)] = tiny(['aa', 'ab'], pal)
    elif kind == 'petal':
        for i, c in enumerate(cs[:3]): pal = dict(a=c, b=mix(c, INK, .16)); out['air_%d' % (i * 2)] = tiny(['.a', 'ab'], pal); out['air_%d' % (i * 2 + 1)] = tiny(['aab'], pal)
    elif kind == 'willow':
        out['air_0'] = tiny(['a.', 'ab'], dict(a='#FFFFFF', b='#E8F0DC')); out['air_1'] = tiny(['a'], dict(a='#FFFFFF')); out['air_2'] = tiny(['a.', '.b'], dict(a=cs[0], b=cs[1]))
    elif kind in ('blade', 'needle'):
        for i, c in enumerate(cs[:2]): out['air_%d' % (i * 2)] = tiny(['a..', '.ab'], dict(a=c, b=mix(c, INK, .2))); out['air_%d' % (i * 2 + 1)] = tiny(['..a', 'ab.'], dict(a=c, b=mix(c, INK, .2)))
    else: out['air_0'] = tiny(['a'], dict(a='#FFFFFF')); out['air_1'] = tiny(['a.', '.a'], dict(a='#F7FBFF'))
    return {n: (p, dict(ax=1, ay=1)) for n, (p, _) in out.items()}
def fog(v):
    """一条平平的雾：边上碎、里头匀，只画在半透明那一层"""
    W, H = [(150, 34), (110, 26)][v]; p = Px(W, H)
    for y in range(H):
        for x in range(W):
            d = 0
            for i in range(7):
                cx = W * (.12 + .126 * i); cy = H * (.5 + .16 * math.sin(i * 2.3 + v)); rx = W * (.10 + .06 * h2(i, 1, v)); ry = H * (.24 + .2 * h2(i, 2, v)); d = max(d, 1 - math.hypot((x - cx) / rx, (y - cy) / ry))
            if d > 0: p.set(x, y, '#F4FCFA', 120 if d > .42 else 84 if d > .2 else 46)
    return p, dict(ax=W // 2, ay=H // 2)
def glowdot():
    p = Px(7, 7)
    for y in range(7):
        for x in range(7):
            d = math.hypot(x - 3, y - 3)
            if d <= 3.2: p.set(x, y, '#F4FF9A' if d > 1 else '#FFFFE0', 255 if d <= 1 else 90 if d < 2.3 else 40)
    return p, dict(ax=3, ay=3)
if __name__ == '__main__':
    o = Image.new('RGBA', (330 * 2, 5 * 96), (0, 0, 0, 255))
    for k in range(10):
        X = (k % 2) * 330; Y = (k // 2) * 96; o.paste(rgb(ground(k)[1]), (X, Y, X + 330, Y + 96)); x = X + 3
        def at(im, x, y): o.alpha_composite(im, (int(x), int(y)))
        if FACE[k]:
            for i, (v, e) in enumerate(((0, 'l'), (1, ''), (0, ''), (1, 'r'))): at(ledge(k, v, e)[0].im, x + i * 16, Y + 3)
            at(steps(k)[0].im, x + 66, Y + 3)
        at(lamp(k)[0].im, X + 104, Y + 2); at(bridge(k, 2)[0].im, X + 3, Y + 50); at(bridge(k, 2, 'ns')[0].im, X + 48, Y + 50)
        F = fences(k) or {n: PROPS.get(n) for n in ('fence_h', 'fence_v')}
        for i in range(3): at(F['fence_h'][0].im, X + 126 + i * 16, Y + 28); 
        at(F['fence_v'][0].im, X + 122, Y + 10); at(F['fence_v'][0].im, X + 122, Y + 24)
        Hs = houses(k)
        for i, h in enumerate('ab'): at(Hs['house_' + h][0].im, X + 178 + i * 50, Y + 1)
        at(Hs['gate_wild'][0].im, X + 278, Y + 1); xx = X + 90
        G = greens(k)
        for n in ('bush', 'deco_flower_a', 'deco_flower_b', 'deco_flower_c', 'deco_grass_a', 'reeds', 'rock_a'): 
            if n in G: at(G[n][0].im, xx, Y + 60); xx += G[n][0].w + 2
        for v in range(3): at(litter(k, v)[0].im, xx, Y + 60); xx += 36
    o.resize((o.width * 2, o.height * 2), 0).save(sys.argv[1]); im = archbridge(2)[0].im; im.resize((im.width * 5, im.height * 5), 0).save(sys.argv[1].replace('.png', '-arch.png'))
