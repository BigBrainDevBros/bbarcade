"""六种院子栅栏（木的用 props 里原来那套，这里只补院门），一种一套：横 h、头 l、尾 r、竖 v、院门开 / 关。
   尺寸和原来的木栅栏一样：横的 16 宽、锚点在脚底往上 1；竖的一格一段，上下叠 4 像素，接起来是一整条。"""
from common import *
GR = ['#A9DE7C', '#74BE5E', '#4F9A4C', '#35763F', '#255836']
IRON = ['#7C8AA0', '#4D5A72', '#353F55', '#262C3D']
BAM = ['#E4E08A', '#B9C25C', '#8A9A43', '#5E7032']
WH = ['#FFFFFF', '#F4EFE6', '#D5CCC0', '#A89C92']
def _done(p, sh=None):
    """描边、脚下一道淡影"""
    p.outline(INK)
    if sh:
        for x in range(sh[0], sh[1]):
            if not p.on(x, p.h - 1): p.set(x, p.h - 1, SH + (89,))
    return p
def pole(p, x, y, h, c, w=3):
    p.rect(x, y, w, h, c[1]); p.rect(x, y, 1, h, c[0]); p.rect(x + w - 1, y, 1, h, c[2])

# ---------------- 白栅栏：尖头木条
def picket(kind):
    if kind == 'v':
        p = Px(8, 22)
        for y in (3, 11):                              # 侧着看：一根一根尖头柱子，中间两道横木
            p.rect(3, y + 1, 2, 9, WH[2]); p.rect(3, y + 1, 1, 9, WH[1])
        for y in (2, 10): pole(p, 2, y + 1, 9, WH, 4); p.rect(3, y, 2, 1, WH[0])
        return _done(p)
    w = 16; p = Px(w, 15); x0, x1 = (4 if kind == 'l' else 0), (12 if kind == 'r' else 16)
    p.rect(x0, 5, x1 - x0, 1, WH[1]); p.rect(x0, 6, x1 - x0, 1, WH[3]); p.rect(x0, 9, x1 - x0, 1, WH[1]); p.rect(x0, 10, x1 - x0, 1, WH[3])
    for x in range(x0 + (1 if kind == 'l' else 1), x1 - 1, 5 if False else 4):
        p.rect(x, 3, 2, 10, WH[1]); p.rect(x, 3, 1, 10, WH[0]); p.set(x, 2, WH[0]); p.rect(x + 1, 11, 1, 2, WH[2])
    return _done(p, (x0, x1))

# ---------------- 树篱：平顶，顶上亮、正面暗，叶子一簇一簇
def hedge(kind):
    lf = lambda x, y, base: GR[min(4, max(0, base + (-1 if h2(x // 2, y // 2 + 3) % 5 == 0 else 1 if h2(x // 2 + 9, y // 2) % 6 == 0 else 0)))]
    if kind == 'v':
        p = Px(12, 22)
        for y in range(1, 22):
            for x in range(1, 11):
                if y > 17: c = lf(x, y, 3)
                else: c = lf(x, y, 0 if x < 3 else 1 if x < 8 else 2)
                p.set(x, y, c)
        for y in range(22):
            if y < 18 or True: p.set(0, y, INK); p.set(11, y, INK)
        for x in range(1, 11): p.set(x, 21, INK); 
        return p
    p = Px(16, 16); x0, x1 = 0, 16
    for y in range(1, 15):
        for x in range(x0, x1):
            if y == 1 and h2(x, 5) % 4 == 0: continue
            p.set(x, y, lf(x, y, 0 if y < 5 else 1 if y < 6 else 2 if y < 11 else 3))
    for x, y, c in ((5, 8, '#FF9FB6'), (11, 10, '#FFF1F1')): 
        if x0 < x < x1 - 1: p.set(x, y, c)
    q = Px(16, 16); q.paste(p, 0, 0)
    for x in range(16):                                # 左右接着的两边不描
        for y in range(16):
            if p.on(x, y): continue
            if any(p.on(x + i, y + j) for i, j in ((0, 1), (0, -1), (1, 0), (-1, 0))): q.set(x, y, INK)
    return q

# ---------------- 矮石墙：两层石头，上面一排盖石
def stone(kind):
    if kind == 'v':
        p = Px(9, 22)
        for y in range(1, 22):
            for x in range(1, 8):
                j = (y % 8 == 7); c = ST3 if j else ST0 if x < 3 else ST1 if x < 6 else ST2
                if y > 17: c = ST3 if (x + y) % 5 == 0 else ST2
                p.set(x, y, c)
        for y in range(22): p.set(0, y, INK); p.set(8, y, INK)
        for x in range(1, 8): p.set(x, 21, INK)
        return p
    p = Px(16, 14); x0, x1 = 0, 16
    for x in range(x0, x1):
        p.set(x, 1, ST0); p.set(x, 2, ST0 if x % 8 != 7 else ST2); p.set(x, 3, ST1 if x % 8 != 7 else ST3); p.set(x, 4, ST3)
        for y in range(5, 13):
            r = (y - 5) // 4; seam = (y - 5) % 4 == 3 or (x + r * 4) % 8 == 7
            p.set(x, y, ST3 if seam else ST1 if (y - 5) % 4 == 0 else ST2 if h2((x + r * 4) // 8, r) % 3 else ST1)
    q = Px(16, 14); q.paste(p, 0, 0)
    for x in range(16):
        for y in range(14):
            if not p.on(x, y) and any(p.on(x + i, y + j) for i, j in ((0, 1), (0, -1), (1, 0), (-1, 0))): q.set(x, y, INK)
    return q

# ---------------- 竹篱：细竹竿扎两道绳
def bamboo(kind):
    if kind == 'v':
        p = Px(7, 22)
        for y in (3, 7, 11, 15): pole(p, 2, y, 5 if y < 15 else 6, BAM, 3); p.rect(2, y + 1, 3, 1, BAM[3])
        return _done(p)
    p = Px(16, 16); x0, x1 = (4 if kind == 'l' else 0), (12 if kind == 'r' else 16)
    for i, x in enumerate(range(x0, x1, 2)):
        t = 2 + (h2(x, 4) % 3); c = BAM[0] if i % 3 == 0 else BAM[1] if i % 3 == 1 else BAM[2]
        p.rect(x, t, 2, 14 - t, c); p.rect(x + 1, t, 1, 14 - t, BAM[2] if c != BAM[2] else BAM[3]); p.set(x, t + 4, BAM[3])
    for y in (5, 10): p.rect(x0, y, x1 - x0, 1, CREAM); p.rect(x0, y + 1, x1 - x0, 1, WOODD)
    return _done(p, (x0, x1))

# ---------------- 铁艺：细栏杆，尖头，石头底座
def iron(kind):
    if kind == 'v':
        p = Px(7, 22); p.rect(2, 4, 3, 16, IRON[2]); p.rect(2, 4, 1, 16, IRON[1]); p.rect(2, 18, 3, 2, ST3)
        for y in (3, 11): p.set(3, y, GOLD); p.rect(2, y + 1, 3, 1, IRON[0])
        return _done(p)
    p = Px(16, 17); x0, x1 = (4 if kind == 'l' else 0), (12 if kind == 'r' else 16)
    p.rect(x0, 13, x1 - x0, 2, ST1); p.rect(x0, 14, x1 - x0, 1, ST3)
    p.rect(x0, 5, x1 - x0, 1, IRON[1]); p.rect(x0, 11, x1 - x0, 1, IRON[2])
    for x in range(x0 + 1, x1, 4): p.rect(x, 2, 1, 11, IRON[1]); p.set(x, 1, GOLDL if x % 8 == 1 else GOLD); p.rect(x + 1, 3, 1, 10, IRON[3])
    q = Px(16, 17); q.paste(p, 0, 0)
    for x in range(x0, x1):
        if not p.on(x, 15): q.set(x, 15, INK)
        for y in range(1, 13):
            if not p.on(x, y) and any(p.on(x + i, y + j) and p.get(x + i, y + j)[:3] != rgb(IRON[3])[:3] for i, j in ((1, 0), (0, 1), (0, -1))): q.set(x, y, INK if (y in (4, 6, 10, 12)) else (0, 0, 0, 0)) if y in (4, 6, 10, 12) else None
    return q
KIND = dict(picket=picket, hedge=hedge, stone=stone, bamboo=bamboo, iron=iron)

# ---------------- 院门：两格宽。两根门柱，两扇门。开着：门扇往里折、贴在柱子边上，中间空着
LEAFC = dict(wood=(WOODL, WOOD, WOODD), picket=(WH[0], WH[1], WH[2]), hedge=(WOODL, WOOD, WOODD), stone=(WOODL, WOOD, WOODD), bamboo=(BAM[0], BAM[1], BAM[2]), iron=(IRON[0], IRON[1], IRON[2]))
def gate(style, shut):
    W, H = 40, 24; p = Px(W, H); c = LEAFC[style]; pc = dict(stone=(ST0, ST1, ST3), hedge=(WOODL, WOOD, WOODD)).get(style, c)
    pw = 5 if style in ('stone', 'hedge') else 4; L, R = 2, W - 2 - pw
    def leaf(x, w, flip):
        if style == 'iron':
            for i in range(0, w, 3): p.rect(x + i, 8 + (abs(i - (0 if flip else w - 1)) < 4 and -1 or 0), 1, 13, c[1])
            p.rect(x, 10, w, 1, c[1]); p.rect(x, 18, w, 1, c[2]); return
        if style == 'picket':
            for i in range(0, w, 3): p.rect(x + i, 9, 2, 12, c[1]); p.rect(x + i, 9, 1, 12, c[0]); p.set(x + i, 8, c[0])
            p.rect(x, 12, w, 1, c[2]); p.rect(x, 18, w, 1, c[2]); return
        for i in range(w):
            k = i % 4; top = 8 + (0 if style != 'hedge' else 0)
            p.rect(x + i, top, 1, 13, c[2] if k == 3 else c[0] if k == 0 else c[1])
        p.rect(x, 10, w, 2, c[1]); p.rect(x, 10, w, 1, c[0]); p.rect(x, 12, w, 1, c[2]); p.rect(x, 17, w, 2, c[1]); p.rect(x, 17, w, 1, c[0]); p.rect(x, 19, w, 1, c[2])
    if shut:
        half = (R - L - pw) // 2; leaf(L + pw, half, False); leaf(L + pw + half, R - L - pw - half, True)
        p.outline(INK); m = L + pw + half; p.rect(m - 1, 8, 1, 13, INK); p.rect(m - 3, 14, 1, 2, GOLD); p.rect(m + 1, 14, 1, 2, GOLD)
    else:                                               # 折进去的门扇：窄窄一条，往上（往院子里）斜
        for x, d in ((L + pw, 1), (R - 4, -1)):
            for i in range(4):
                xx = x + i; up = i if d > 0 else 3 - i; p.rect(xx, 5 - up, 1, 13, c[2] if i % 2 else c[1]); p.set(xx, 5 - up, c[0])
        p.outline(INK)
    q = Px(W, H)
    for x in (L, R):
        q.rect(x, 5, pw, 17, pc[1]); q.rect(x, 5, 1, 17, pc[0]); q.rect(x + pw - 1, 5, 1, 17, pc[2])
        if style == 'stone':
            for y in (9, 14, 19): q.rect(x, y, pw, 1, ST3)
            q.rect(x - 1, 3, pw + 2, 2, ST0); q.rect(x - 1, 4, pw + 2, 1, ST2)
        elif style == 'hedge': q.rect(x - 1, 3, pw + 2, 2, WOODL); q.rect(x - 1, 4, pw + 2, 1, WOODD)
        elif style == 'iron': q.rect(x + 1, 2, 2, 2, GOLD); q.set(x + 1, 2, GOLDL)
        elif style == 'bamboo': q.rect(x, 8, pw, 1, BAM[3]); q.rect(x, 14, pw, 1, BAM[3])
        else: q.rect(x + 1, 3, pw - 2, 2, pc[0])
    q.outline(INK); p.paste(q, 0, 0)
    for x in list(range(L - 1, L + pw + 2)) + list(range(R - 1, R + pw + 2)):
        if not p.on(x, H - 1): p.set(x, H - 1, SH + (89,))
    return p
