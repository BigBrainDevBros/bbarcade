"""镇公所，和三种区各自的边界、小摆设。
   商业区：暖砖、条纹、金灯；公共区：石头、绿篱、蓝屋顶；住宅区：矮石墙、花。三种都用同一套描边、同一道左上光。"""
from common import *
from fences import GR, IRON, WH
BRK = ['#E9A37C', '#CF7F5B', '#AF6147', '#84473A']
NAVY = ['#8FB6E8', '#5C8AC9', '#3F67A3', '#2C4A7A']
FL = ['#FF7D8E', '#FFD75E', '#FFFFFF', '#C79BF2', '#FF9F57']

def _ink(p):
    p.outline(INK); return p
def _shade(p, x0, x1, y=None):
    y = p.h - 1 if y is None else y
    for x in range(x0, x1):
        if not p.on(x, y): p.set(x, y, SH + (89,))
    return p
def blooms(p, x0, x1, y0, y1, seed=0, dens=3, pal=FL):
    for y in range(y0, y1, 3):
        for x in range(x0 + (y // 3 % 2) * 2, x1, 4):
            if h2(x + seed, y) % dens: flower(p, x, y, pal[h2(x, y + seed) % len(pal)], GOLDL if h2(x, y) % 2 else '#FFFFFF')

# ------------------------------------------------ 镇公所：灰石基座、奶白墙、蓝瓦，正中一座小钟楼尖，两根柱子的门廊
def hall():
    W, H = 118, 116; p = Px(W, H); cx = 59; base = 108
    # 两翼
    p.rect(8, 60, 102, 42, W0); p.rect(8, 60, 102, 2, W2)
    for x in range(8, 110):
        if x > 88:
            for y in range(60, 102): p.set(x, y, W1)
    for x in (8, 40, 76, 107): p.rect(x, 62, 3, 40, WOOD); p.rect(x, 62, 1, 40, WOODL); p.rect(x + 2, 62, 1, 40, WOODD)
    bricks(p, 6, 100, 106, 8, 10, 4)
    for x in (15, 27, 82, 94):
        window(p, x, 70, 10, 15, CREAM, lit=x in (27, 82))
        p.rect(x - 1, 85, 12, 3, WOOD); p.rect(x - 1, 85, 12, 1, WOODL)
        for i in range(0, 12, 2): p.set(x - 1 + i, 84, FL[(i + x) % 3]); p.set(x + i, 84, GRN)
    # 两翼的屋顶
    r = Px(W, H); roof(r, cx, 34, 60, 42, 56, (NAVY[0], NAVY[1], NAVY[2])); r.rect(3, 59, 112, 2, NAVY[3]); r.rect(18, 33, 82, 2, NAVY[0]); _ink(r); p.outline(INK); p.paste(r, 0, 0)
    # 老虎窗
    for x in (22, 84):
        d = Px(W, H); d.poly([(x + 6, 40), (x + 13.5, 47), (x - 1.5, 47)], NAVY[2]); d.rect(x, 47, 12, 9, W0); window(d, x + 2, 47, 8, 8, CREAM, True); _ink(d); p.paste(d, 0, 0)
    # 门廊：三角楣、两对柱子
    g = Px(W, H); g.rect(41, 58, 36, 44, W1); g.rect(41, 58, 36, 1, W2)
    g.poly([(cx, 36), (82, 58), (36, 58)], lambda x, y: W0 if x < cx + 8 else W1); 
    for k in range(3):
        for x in range(34 + k, 84 - k):
            pass
    g.line(cx, 35, 36, 57, NAVY[1]); g.line(cx, 34, 34, 57, NAVY[0]); g.line(cx, 35, 82, 57, NAVY[2]); g.line(cx, 34, 84, 57, NAVY[3]); g.rect(35, 57, 49, 3, ST1); g.rect(35, 57, 49, 1, ST0); g.rect(35, 59, 49, 1, ST3)
    g.outline(INK)
    # 门上的徽：一座小房子
    e = Px(W, H); e.ell(cx, 49, 6.4, 6.4, GOLD, lambda u, v: GOLDL if u + v < -.6 else GOLDD if u + v > .7 else GOLD); e.ell(cx, 49, 4.4, 4.4, NAVY[2]); e.outline(INK); p.paste(g, 0, 0); p.paste(e, 0, 0)
    for y, a, b in ((46, 58, 60), (47, 57, 61), (48, 56, 62), (49, 57, 61), (50, 57, 61), (51, 57, 61)): p.rect(a, y, b - a, 1, GOLDL)
    p.rect(58, 50, 2, 2, NAVY[2])
    # 双开门
    d = Px(W, H); arch_door(d, 49, 72, 10, 30, '#C98A5C', '#9C6240', '#6E422C'); arch_door(d, 59, 72, 10, 30, '#C98A5C', '#9C6240', '#6E422C')
    d.rect(51, 77, 5, 7, INK); d.rect(52, 78, 3, 5, '#FFF1A8'); d.rect(62, 77, 5, 7, INK); d.rect(63, 78, 3, 5, '#FFF1A8'); d.set(57, 90, GOLD); d.set(60, 90, GOLD); d.set(66, 90, None) if False else None
    p.paste(d, 0, 0)
    for x in (40, 73):
        c = Px(W, H); c.rect(x, 62, 5, 40, ST1); c.rect(x, 62, 2, 40, ST0); c.rect(x + 4, 62, 1, 40, ST3); c.rect(x - 1, 60, 7, 3, ST0); c.rect(x - 1, 62, 7, 1, ST3); c.rect(x - 1, 99, 7, 3, ST1); c.rect(x - 1, 101, 7, 1, ST3); c.outline(INK); p.paste(c, 0, 0)
    for x, s in ((44, 1), (72, -1)):                       # 门灯
        q = Px(W, H); q.rect(x, 74, 3, 5, GOLDL); q.rect(x, 73, 3, 1, IRON[2]); q.outline(INK); p.paste(q, 0, 0)
    # 台阶
    s = Px(W, H)
    for i, (a, w) in enumerate(((44, 30), (41, 36), (38, 42))): s.rect(a, 102 + i * 3, w, 3, ST1); s.rect(a, 102 + i * 3, w, 1, ST0); s.rect(a, 104 + i * 3, w, 1, ST3)
    s.outline(INK); p.paste(s, 0, 0)
    # 正中的小塔：窗、尖顶、旗
    t = Px(W, H); t.rect(50, 18, 18, 18, W0); t.rect(63, 18, 5, 18, W1); t.rect(50, 34, 18, 2, W2); t.outline(INK)
    window(t, 55, 21, 8, 11, CREAM, True)
    k = Px(W, H); roof(k, cx, 6, 19, 1.5, 12, (NAVY[0], NAVY[1], NAVY[2]), 4); k.outline(INK); t.paste(k, 0, 0)
    f = Px(W, H); f.rect(cx - 1, 0, 1, 7, WOODD); f.rect(cx, 0, 9, 4, RED); f.rect(cx, 3, 7, 1, REDD); f.rect(cx, 0, 9, 1, REDL); f.set(cx + 8, 2, None); f.outline(INK)
    back = Px(W, H); back.paste(f, 0, 0); back.paste(t, 0, 0); back.paste(p, 0, 0)
    # 塔要压在屋脊前面、门廊后面：重画一遍楣尖
    back.paste(t.im.crop((0, 0, W, 34)), 0, 0); back.paste(f.im.crop((0, 0, W, 6)), 0, 0)
    # 门两边两只花缸
    for x in (32, 78):
        b = Px(W, H); b.rect(x, 101, 8, 6, BRK[1]); b.rect(x, 101, 2, 6, BRK[0]); b.rect(x + 7, 101, 1, 6, BRK[2]); b.rect(x - 1, 100, 10, 2, BRK[0]); leaf_ball(b, x + 4, 95.5, 5, 5, x); b.outline(INK); back.paste(b, 0, 0)
        for i, (dx, dy) in enumerate(((2, 93), (6, 95), (3, 97))): back.set(x + dx, dy, FL[i]); back.set(x + dx, dy - 1, FL[i])
    b = back.im.getbbox(); o = Px(b[2] - b[0], b[3] - b[1] + 1); o.im.paste(back.im.crop(b), (0, 0)); o.p = o.im.load(); _shade(o, 4, o.w - 4)
    return o, dict(ax=cx - b[0], ay=112 - b[1], foot=[100, 26])

# ------------------------------------------------ 牌坊：横跨一条竖着的路。分左右两半，各挡各的脚
def arch(kind):
    W, H = 72, 62; p = Px(W, H); cx = W // 2; L, R = 6, W - 13
    if kind == 'market':
        for x in (L, R): bricks(p, x, 20, 7, 38, 5, 4); 
        for x in (L, R):
            for y in range(20, 58):
                for i in range(7):
                    c = p.get(x + i, y)[:3]; k = {rgb(ST0)[:3]: BRK[0], rgb(ST1)[:3]: BRK[1], rgb(ST2)[:3]: BRK[2], rgb(ST3)[:3]: BRK[3]}.get(c); p.set(x + i, y, k or BRK[1])
            p.rect(x - 1, 17, 9, 3, CREAM); p.rect(x - 1, 19, 9, 1, CREAMD); p.rect(x - 1, 55, 9, 4, ST1); p.rect(x - 1, 58, 9, 1, ST3)
        p.rect(L, 12, R + 7 - L, 9, WOOD); p.rect(L, 12, R + 7 - L, 1, WOODL); p.rect(L, 20, R + 7 - L, 1, WOODD); p.outline(INK)
        a = Px(W, H); awning(a, 2, 4, W - 4, 11, '#FFF4DF', RED, '#E5CFA4', REDD, 6); a.outline(INK); p.paste(a, 0, 0)
        for x in (L + 1, R + 1):                          # 金灯笼
            q = Px(W, H); q.ell(x + 2.5, 28, 3.6, 4, ORG, lambda u, v: GOLDL if u < -.3 else GOLD if u < .4 else ORG); q.rect(x + 1, 23, 3, 1, GOLDD); q.rect(x + 1, 32, 3, 1, GOLDD); q.rect(x + 2, 33, 1, 3, RED); q.outline(INK); p.paste(q, 0, 0)
        s = Px(W, H); s.rect(cx - 15, 1, 30, 15, WOODL); s.rect(cx - 13, 3, 26, 11, CREAM); s.rect(cx - 15, 15, 30, 1, WOODD); s.outline(INK); p.paste(s, 0, 0)
        # 牌子上：面包、胡萝卜、金币，不写字
        b = Px(W, H); b.ell(cx - 8, 8.5, 3.8, 2.8, ORG, lambda u, v: ORGL if v < -.2 else ORGD if v > .5 else ORG); b.ell(cx + 8, 8.5, 3, 3, GOLD, lambda u, v: GOLDL if u + v < -.3 else GOLDD if u + v > .7 else GOLD)
        for i in range(5): b.rect(cx - 2 + i // 2, 6 + i, 4 - i + i // 2, 1, ORG)
        b.rect(cx - 1, 4, 1, 2, GRN); b.set(cx + 1, 4, GRNL); b.set(cx + 1, 5, GRN); p.paste(b, 0, 0)
    else:                                                 # 公园：石墩、花藤拱
        for x in (L, R): bricks(p, x, 30, 7, 28, 7, 5); p.rect(x - 1, 27, 9, 3, ST0); p.rect(x - 1, 29, 9, 1, ST3); p.rect(x - 1, 55, 9, 4, ST1); p.rect(x - 1, 58, 9, 1, ST3)
        p.outline(INK); a = Px(W, H)
        def f(x, y):
            u = (x - cx) / 29; v = (y - 28) / 24; r = math.hypot(u, v)
            if y > 28 or r > 1.02 + .05 * math.sin(x * 1.7) or r < .74 + .03 * math.sin(x * 2.3): return None
            n = h2(x // 2, y // 2) % 7; s = u * .5 + v + (1 - r) * 1.2
            return GR[0] if s < -.85 or n == 0 else GR[1] if s < -.45 else GR[2] if s < .1 or n == 1 else GR[3]
        a.fill(f)
        for t in range(9):
            an = math.pi * (1 + (t + .5) / 9); flower(a, round(cx + math.cos(an) * 25.5), round(28 + math.sin(an) * 21), FL[(t * 2) % 5])
        a.outline(INK); p.paste(a, 0, 0)
    _shade(p, L - 1, L + 8); _shade(p, R - 1, R + 8)
    out = []
    for s in (0, 1):
        b = (0, 0, cx, H) if s == 0 else (cx, 0, W, H); im = p.im.crop(b); bb = im.getbbox(); o = Px(bb[2] - bb[0], bb[3] - bb[1]); o.im.paste(im.crop(bb), (0, 0)); o.p = o.im.load()
        c = (L if s == 0 else R) + 3; out.append((o, dict(ax=c - b[0] - bb[0], ay=H - 3 - bb[1], foot=[9, 6])))
    return out     # 两根柱子的脚相距 R-L = 53 像素

# ------------------------------------------------ 街口的石柱：一条横路两边各立一根，顶上一盏灯
def pillar():
    p = Px(18, 44); bricks(p, 4, 16, 10, 25, 7, 5); p.rect(3, 13, 12, 3, ST0); p.rect(3, 15, 12, 1, ST3); p.rect(3, 38, 12, 4, ST1); p.rect(3, 41, 12, 1, ST3); p.rect(5, 22, 8, 8, WOOD); p.rect(6, 23, 6, 6, CREAM); p.outline(INK)
    leaf_ball(p, 9, 26, 2.6, 2.4, 1); p.rect(9, 27, 1, 2, WOODD)
    q = Px(18, 44); q.rect(6, 5, 6, 7, GOLDL); q.rect(10, 5, 2, 7, GOLD); q.rect(5, 12, 8, 1, IRON[2]); q.rect(5, 3, 8, 2, IRON[2]); q.rect(7, 1, 4, 2, IRON[1]); q.outline(INK); p.paste(q, 0, 0); return _shade(p, 3, 15), dict(ax=9, ay=42, foot=[10, 6], light=1)

# ------------------------------------------------ 商业区
def planter(kind):
    """砖砌的矮花槽：一段一格，l / r 是两头"""
    p = Px(16, 20); x0, x1 = 0, 16
    for x in range(16):
        for y in range(10, 18):
            r = (y - 11) // 3; joint = (y - 11) % 3 == 2 or (x + r * 4) % 8 == 7
            p.set(x, y, CREAM if y == 10 else CREAMD if y == 11 and x % 8 == 7 else BRK[3] if joint else BRK[0] if (y - 11) % 3 == 0 else BRK[1])
    q = Px(16, 20); q.paste(p, 0, 0)
    for x in range(16): q.set(x, 18, INK); q.set(x, 9, INK)
    if kind == 'l': q.rect(0, 9, 1, 10, INK)
    if kind == 'r': q.rect(15, 9, 1, 10, INK)
    b = Px(16, 20)
    for x in range(1 if kind == 'l' else 0, 15 if kind == 'r' else 16):
        t = 4 + (h2(x // 3, 7 + ord(kind[0])) % 3)
        for y in range(t, 10): b.set(x, y, GR[1] if y < t + 2 else GR[2] if h2(x, y) % 4 else GR[3])
    for x in range(16):
        t = next((y for y in range(20) if b.on(x, y)), None)
        if t is not None: q.set(x, t - 1, INK)
    q.paste(b, 0, 0)
    for i, x in enumerate(range(2, 15, 4)): flower(q, x, 6 + (i + ord(kind[0])) % 2 * 2, ['#FF7D8E', '#FFD75E', '#FFFFFF', '#FF9F57'][(i + ord(kind[0])) % 4], GOLDL if i % 2 else GOLD)
    for x in range(16): q.set(x, 19, SH + (89,))
    return q, dict(ax=8, ay=18)
def tub():
    """木桶里的小圆树"""
    p = Px(24, 40); p.rect(11, 18, 2, 13, WOODD); p.rect(11, 18, 1, 13, WOOD); p.rect(6, 30, 12, 8, BRK[1]); p.rect(6, 30, 3, 8, BRK[0]); p.rect(15, 30, 3, 8, BRK[2]); p.rect(5, 29, 14, 2, CREAM); p.rect(5, 30, 14, 1, CREAMD); p.outline(INK)
    b = Px(24, 40); leaf_ball(b, 12, 11, 9.4, 9.4, 4, GR[:4]); b.outline(INK); p.paste(b, 0, 0)
    for x, y in ((7, 7), (13, 5), (16, 11), (9, 14), (13, 16)): p.set(x, y, ORG); p.set(x + 1, y, ORGL); p.set(x, y + 1, ORGD); p.set(x + 1, y + 1, ORG)
    return _shade(p, 5, 19), dict(ax=12, ay=38, foot=[12, 6])
def banner(k):
    """商业街的灯柱：金灯，挂一面小旗"""
    p = Px(24, 50); p.rect(10, 14, 3, 30, IRON[2]); p.rect(10, 14, 1, 30, IRON[1]); p.rect(8, 43, 7, 4, IRON[1]); p.rect(8, 46, 7, 1, IRON[3]); p.outline(INK)
    q = Px(24, 50); q.rect(8, 5, 7, 8, GOLDL); q.rect(12, 5, 3, 8, GOLD); q.rect(7, 3, 9, 2, RED); q.rect(9, 1, 5, 2, RED); q.rect(7, 13, 9, 1, GOLDD); q.outline(INK); p.paste(q, 0, 0)
    a, d = ((RED, REDD), (ORG, ORGD), (BLU, BLUD))[k]; f = Px(24, 50); f.rect(13, 17, 9, 1, IRON[1]); f.rect(14, 18, 7, 12, a); f.rect(19, 18, 2, 12, d); f.set(17, 29, None); f.rect(16, 21, 3, 3, GOLDL); f.outline(INK); p.paste(f, 0, 0)
    for x in range(8, 16):
        if not p.on(x, 48): p.set(x, 48, SH + (89,))
    return p, dict(ax=11, ay=47, foot=[6, 4], light=1)
def bunting():
    """两根杆子中间拉的小彩旗，4 格宽"""
    W = 66; p = Px(W, 40)
    for x in (1, W - 5): post(p, x, 4, 34, 3)
    p.outline(INK); q = Px(W, 40)
    for x in range(4, W - 5):
        k = (x - 4) / (W - 9); y = 7 + round(7 * math.sin(math.pi * k)); q.set(x, y, CREAM)
        if (x - 4) % 9 < 6 and x < W - 8:
            i = (x - 4) % 9; n = (x - 4) // 9; c, d = ((RED, REDD), (GOLD, GOLDD), (BLU, BLUD), (GRNL, GRN))[n % 4]
            for j in range(1, 7 - abs(i - 2.5).__ceil__() * 1 if False else int(7 - abs(i - 2.5) * 2)): q.set(x, y + j, d if i > 3 else c)
    b = Px(W, 40); b.paste(q, 0, 0); b.outline(INK); p.paste(b, 0, 0); return p, dict(ax=W // 2, ay=38)
def crates():
    """叠着的菜筐"""
    p = Px(30, 26)
    for x, y, c in ((2, 13, RED), (15, 13, ORG), (8, 3, GRNL)):
        q = Px(30, 26)
        for i in range(4): q.ell(x + 2.5 + i * 2.4, y + 1.6, 1.8, 1.8, c, lambda u, v, c=c: GOLDL if u + v < -.9 else c)
        q.outline(INK); q.rect(x, y + 2, 12, 9, WOOD); q.rect(x, y + 2, 12, 1, WOODL); q.rect(x, y + 5, 12, 1, WOODD); q.rect(x, y + 8, 12, 1, WOODD); q.rect(x, y + 2, 1, 9, WOODL); q.outline(INK); p.paste(q, 0, 0)
    return _shade(p, 1, 28), dict(ax=15, ay=24, foot=[26, 8])

# ------------------------------------------------ 公共区
def rail(kind):
    """公园的矮铁栏：横的一格一段，圆头"""
    if kind == 'v':
        p = Px(6, 20); p.rect(2, 3, 2, 15, '#4E8C66'); p.rect(2, 3, 1, 15, '#7CC08F'); p.set(2, 2, '#A7E0B5'); p.set(3, 2, '#7CC08F'); p.outline(INK); return p, dict(ax=3, ay=18, foot=[4, 16])
    p = Px(16, 14); a, b, c = '#7CC08F', '#4E8C66', '#356B50'
    p.rect(0, 4, 16, 1, a); p.rect(0, 9, 16, 1, b)
    for x in (3, 11): p.rect(x, 2, 2, 10, b); p.rect(x, 2, 1, 10, a); p.set(x, 1, '#A7E0B5'); p.set(x + 1, 1, a)
    for x in (7, 15): p.rect(x, 5, 1, 4, c)
    q = Px(16, 14); q.paste(p, 0, 0); q.outline(INK)
    for x in (0, 15):
        for y in range(14):
            if q.get(x, y)[:3] == rgb(INK)[:3] and y not in (3, 5, 8, 10): q.set(x, y, None)
    for x in range(16): 
        if not q.on(x, 13): q.set(x, 13, SH + (60,))
    return q, dict(ax=8, ay=12, foot=[16, 4])
def bed(k):
    """石头镶边的长花坛"""
    p = Px(34, 24); p.fill(lambda x, y: None if abs(x - 17) > 16 or y < 6 or y > 22 else ST0 if y < 8 else ST1 if y < 19 else ST2 if (int(x) % 8) != 7 else ST3); p.rect(3, 8, 28, 10, '#7A5237'); p.outline(INK)
    for x in range(3, 31):
        for y in range(5 + h2(x // 2, k) % 2, 17): p.set(x, y, GR[1] if h2(x // 2, y // 2 + k) % 3 == 0 else GR[2] if y < 14 else GR[3])
    pal = (['#FF7D8E', '#FFC2CC', '#FFFFFF'], ['#FFD75E', '#FF9F57', '#FFF6C2'], ['#C79BF2', '#8FB6E8', '#FFFFFF'])[k]
    for j, y in enumerate((7, 11, 15)):
        for x in range(5 + (j % 2) * 2, 30, 4): flower(p, x, y, pal[(x // 4 + j) % 3], GOLDL if pal[(x // 4 + j) % 3] != '#FFD75E' else '#FFFFFF')
    return _shade(p, 1, 33), dict(ax=17, ay=22, foot=[32, 12])

# ------------------------------------------------ 镇子外沿：石头矮墙，墙头一溜花草
def wall(kind):
    if kind == 'v':
        p = Px(12, 22)
        for y in range(1, 22):
            for x in range(1, 11):
                g = 3 <= x <= 8; n = h2(x // 2, y // 2)
                c = (GR[1] if n % 3 == 0 else GR[2]) if g else (ST3 if y % 7 == 6 else ST0 if x < 3 else ST2)
                p.set(x, y, c)
        for y in range(2, 22, 7): p.set(5, y, FL[y % 5]); p.set(6, y, FL[y % 5])
        for y in range(22): p.set(0, y, INK); p.set(11, y, INK)
        return p, dict(ax=6, ay=20, foot=[10, 16])
    p = Px(32, 24)
    for x in range(32):
        t = 3 + h2(x // 3, 11) % 3
        for y in range(t, 10): p.set(x, y, GR[1] if y < t + 2 else GR[2] if h2(x // 2, y) % 4 else GR[3])
        p.set(x, t - 1, INK); p.rect(x, 10, 1, 2, ST0 if x % 11 != 10 else ST2); p.set(x, 12, ST3)
        for y in range(13, 22):
            r = (y - 13) // 3; joint = (y - 13) % 3 == 2 or (x + r * 5) % 10 == 9
            p.set(x, y, ST3 if joint else ST1 if h2((x + r * 5) // 10, r + 3) % 3 else ST2 if h2((x + r * 5) // 10, r) % 2 else ST0)
        p.set(x, 9, INK) if False else None; p.set(x, 22, INK); p.set(x, 23, SH + (89,))
    for x in range(3, 32, 7): flower(p, x, 6 + x % 2, FL[(x // 7) % 5])
    return p, dict(ax=16, ay=22, foot=[32, 7])
def wallpost():
    p = Px(16, 34); bricks(p, 3, 10, 10, 21, 7, 4); p.rect(2, 7, 12, 3, ST0); p.rect(2, 9, 12, 1, ST3); p.outline(INK); q = Px(16, 34); q.ell(8, 4.5, 3.4, 3.4, ST1, lambda u, v: ST0 if u + v < 0 else ST2); q.outline(INK); p.paste(q, 0, 0); return _shade(p, 2, 14), dict(ax=8, ay=32, foot=[12, 8])
# 换季的叶子：枫林红、杏花粉、桃源桃红。街的样子是第几种就叫 tree_r0~几，游戏自己会挑
LEAF = {1: ['#FFC46B', '#F08A3C', '#D9602B', '#A53E22'], 3: ['#FFF3F4', '#FBD3DA', '#EDA9B8', '#C97F95'], 7: ['#FFE0DC', '#FBB4B8', '#EE8597', '#C25E78']}

def tree_round(k, GR=GR):
    """镇里的行道树：修得圆圆的，比林子里的树小一圈，底下一圈砖"""
    p = Px(36, 50); p.ell(18, 45, 9, 3.4, ST2, lambda u, v: ST0 if v < -.2 else ST2); p.ell(18, 45, 6.6, 2, '#7A5237'); p.outline(INK); p.rect(16, 30, 4, 15, WOODD); p.rect(16, 30, 2, 15, WOOD); p.rect(15, 30, 1, 14, INK); p.rect(20, 30, 1, 14, INK)
    b = Px(36, 50); leaf_ball(b, 18, 18, 14, 13.6, 4 + k, GR[:4]); b.ell(13, 12, 5.5, 4.4, GR[0], lambda u, v: GR[0] if h2(u * 9, v * 9) % 4 else GR[1]); b.ell(24, 25, 5, 3.6, GR[2]); b.outline(INK); p.paste(b, 0, 0)
    if k:
        for i in range(9): x = 7 + h2(i, 3) % 22; y = 9 + h2(i, 8) % 18; b.on(x, y) and flower(p, x, y, '#F7A8BE' if k == 1 else '#FFF6C2')
    return _shade(p, 9, 27, 49), dict(ax=18, ay=47, foot=[10, 6])
