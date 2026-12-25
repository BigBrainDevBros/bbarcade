"""屋里的图集：python3 tools/zv-house-art/build.py [预览图] → games/zhapiville/assets/house.png + house.json
   house_room      整间屋子一整张：墙、木地板、壁炉的烟囱、小动物的角落、门厅。尺寸和 world/maps.js 的 buildHome 对着（21×15 格）
   win_<天色>[_s]   窗外：day dusk night，_s 是下雪天；flake_0..2 窗外飘的雪
   fire_0..3       壁炉里的火；beam 白天窗子照进来的光；warm 炉火映在地上的一圈暖光
   bowl_0 bowl_1   饭盆：空的、有吃的；kennel 小动物的木头小屋；stand 门口的伞架
   door_sign       外头自家门上冒的泡泡（屋里有东西等着）；fp_ok fp_no 摆家具时脚下的格子"""
import sys, os, json, math, random
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '../zv-gift-art')); sys.dont_write_bytecode = True
from px import *
T = 16; GW, GH = 21, 15; OX, OY = 2, 3; FW, FH = 17, 9; DOOR = 8
INK = '#2B2228'; W1 = '#D29A68'; W2 = '#B07A4F'; W3 = '#7E5131'; W4 = '#5A3826'; W5 = '#4A3020'; CR = '#FFF4DF'; CR2 = '#F1DDB9'; GL = '#FFE2A8'
R = random.Random(20261225)
FX0, FY0, FX1, FY1 = OX * T, OY * T, (OX + FW) * T, (OY + FH) * T
SPLIT = FX0 + 9 * T + 6      # 左边睡觉、右边起居，墙上一根柱子隔开（柱子整个在第 9 列里，老地方挂的画压不着它）
HX = FX0 + 12 * T; HEARTH = (HX - 6, HX + 38)

def mix(a, b, k):
    a, b = rgb(a), rgb(b); return tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3)) + (255,)

def planks(p, x0, y0, x1, y1, tones, seam, lite, L=(44, 72)):
    """一条条长木板：8 像素宽，接头错开，深浅每条差一点点"""
    for n, y in enumerate(range(y0, y1, 8)):
        x = x0 - R.randrange(6, 40); h = min(8, y1 - y)
        while x < x1:
            w = R.randrange(*L); c = R.choice(tones)
            for i in range(max(x, x0), min(x + w, x1)):
                for j in range(h): p.set(i, y + j, c)
                p.set(i, y, mix(c, lite, .45)); p.set(i, y + h - 1, seam)
            if x0 <= x < x1:
                for j in range(h): p.set(x, y + j, seam)
            for _ in range(R.randrange(1, 3)):                      # 木纹：短短的一道
                gx = x + R.randrange(5, max(6, w - 12)); gy = y + R.randrange(3, 6)
                for i in range(R.randrange(4, 11)):
                    if x0 <= gx + i < min(x + w - 2, x1): p.set(gx + i, gy, mix(c, seam, .38))
            if R.random() < .16:                                    # 一个节疤
                kx = x + R.randrange(8, max(9, w - 6))
                if x0 + 1 < kx < x1 - 3: p.set(kx, y + 3, seam); p.set(kx + 1, y + 3, seam); p.set(kx, y + 4, mix(c, seam, .5)); p.set(kx + 1, y + 4, seam)
            x += w

def parquet(p, x0, y0, x1, y1, a, b, seam, lite):
    """起居那半边：两格宽的方块拼花，横一块竖一块"""
    for by in range(y0, y1, 16):
        for bx in range(x0, x1, 16):
            hor = ((bx - x0) // 16 + (by - y0) // 16) % 2
            for s in range(4):
                c = R.choice(a if hor else b)
                for u in range(16):
                    for v in range(4):
                        x, y = (bx + u, by + s * 4 + v) if hor else (bx + s * 4 + v, by + u)
                        if x < x1 and y < y1: p.set(x, y, '#9A6840' if (x - x0) % 16 == 15 or (y - y0) % 16 == 15 else seam if v == 3 else mix(c, lite, .35) if v == 0 else c)

WIN, WALLFIX = (2, 6, 10, 15), []
def room():
    p = Px(GW * T, GH * T)
    # 外框：墙头是一圈深木头，从上往下看得见厚度
    L, RR, B = FX0 - 7, FX1 + 7, FY1 + 7
    p.rect(L, 2, RR - L, B - 2, W4); p.rect(L + 1, 3, RR - L - 2, B - 4, W3)
    hx0, hx1, hy1 = (OX + DOOR - 1) * T, (OX + DOOR + 2) * T, FY1 + T
    p.rect(hx0 - 7, FY1, hx1 - hx0 + 14, T + 7, W4); p.rect(hx0 - 6, FY1, hx1 - hx0 + 12, T + 6, W3)
    # 墙头的木纹和亮边
    for y in range(4, B - 1):
        if y % 23 == 0: p.rect(L + 1, y, 6, 1, W4); p.rect(FX1, y, 6, 1, W4)
        p.set(FX0 - 2, y, W2); p.set(FX1 + 1, y, W2)
    for x in range(L + 1, RR - 1):
        if not hx0 - 1 <= x <= hx1: p.set(x, FY1 + 1, W2)
        if x % 29 == 0 and not hx0 - 2 <= x <= hx1 + 1: p.rect(x, FY1, 1, 6, W4)
    for y in range(FY1 + 1, FY1 + T + 1): p.set(hx0 - 2, y, W2); p.set(hx1 + 1, y, W2)
    for x in range(hx0 - 2, hx1 + 2): p.set(x, hy1 + 1, W2)
    p.rect(FX0 - 1, 9, 1, FY1 - 9 + 1, INK); p.rect(FX1, 9, 1, FY1 - 9 + 1, INK)
    p.rect(FX0 - 1, FY1, hx0 - FX0 + 1, 1, INK); p.rect(hx1, FY1, FX1 - hx1 + 1, 1, INK)
    p.rect(hx0 - 1, FY1, 1, T + 1, INK); p.rect(hx1, FY1, 1, T + 1, INK); p.rect(hx0 - 1, hy1, hx1 - hx0 + 2, 1, INK)
    # 墙：左边奶油色竖条，右边浅鼠尾草色小碎花；底下都是一截木墙裙
    p.rect(FX0, 3, FX1 - FX0, 45, CR)
    for x in range(FX0, SPLIT):
        k = (x - FX0) % 8
        if k in (0, 1): p.rect(x, 8, 1, 28, CR2)
        elif k == 5: p.rect(x, 8, 1, 28, '#FBEBCF')
    p.rect(SPLIT, 8, FX1 - SPLIT, 28, '#E4E8CB')
    for y in range(8, 36):
        for x in range(SPLIT, FX1):
            u, v = (x - SPLIT) % 10, (y - 9) % 7; o = 5 if ((y - 9) // 7) % 2 else 0; u = (x - SPLIT + o) % 10
            if (u, v) in ((5, 2), (4, 3), (6, 3), (5, 4)): p.set(x, y, '#F8F5E4')
            elif (u, v) == (5, 3): p.set(x, y, '#E5B565')
            elif (u, v) in ((5, 5), (4, 5)): p.set(x, y, '#C9D3A8')
    p.rect(FX0, 3, FX1 - FX0, 1, W4); p.rect(FX0, 4, FX1 - FX0, 2, W1); p.rect(FX0, 6, FX1 - FX0, 1, W2); p.rect(FX0, 7, FX1 - FX0, 1, W3)
    for x in range(FX0, FX1):
        p.set(x, 8, mix(p.get(x, 8), W3, .32)); p.set(x, 9, mix(p.get(x, 9), W3, .14))
    # 墙裙：一格一块凹板
    p.rect(FX0, 35, FX1 - FX0, 1, W3); p.rect(FX0, 36, FX1 - FX0, 1, GL); p.rect(FX0, 37, FX1 - FX0, 8, W1)
    for c in range(FW):
        x = FX0 + c * T; p.rect(x + 2, 38, 12, 1, W2); p.rect(x + 2, 38, 1, 6, W2); p.rect(x + 3, 43, 11, 1, GL); p.rect(x + 13, 39, 1, 5, GL); p.set(x + 15, 40, W2); p.rect(x + 15, 37, 1, 8, W2)
    p.rect(FX0, 45, FX1 - FX0, 2, W2); p.rect(FX0, 47, FX1 - FX0, 1, W5)
    # 地板
    parquet(p, FX0 + 9 * T, FY0, FX1, FY1, ['#C08957', '#BD8554', '#C38D5B'], ['#B78050', '#B47C4D', '#BA8353'], '#A97248', '#CF9B6C')
    planks(p, FX0, FY0, SPLIT, FY1, ['#C48B5B', '#BE8556', '#C99161', '#B98051'], '#9A6840', '#E0AD7C')
    p.rect(SPLIT - 2, FY0, 4, FY1 - FY0, W3); p.rect(SPLIT - 1, FY0, 1, FY1 - FY0, W1); p.rect(SPLIT, FY0, 1, FY1 - FY0, W2)
    for y in range(FY0 + 10, FY1, 24): p.set(SPLIT - 1, y, W4)
    # 墙根和左右两边的影子
    for x in range(FX0, FX1):
        for j, a in enumerate((.42, .32, .22, .13, .06)): p.set(x, FY0 + j, mix(p.get(x, FY0 + j), W5, a))
    for y in range(FY0, FY1):
        for j, a in enumerate((.24, .13, .06)): p.set(FX0 + j, y, mix(p.get(FX0 + j, y), W5, a)); p.set(FX1 - 1 - j, y, mix(p.get(FX1 - 1 - j, y), W5, a * .7))
    # 墙上的木柱
    x = SPLIT - 4; p.rect(x - 1, 3, 10, 45, INK); p.rect(x, 3, 8, 44, W2); p.rect(x + 1, 3, 2, 44, W1); p.rect(x + 7, 3, 1, 44, W3); p.rect(x - 2, 4, 12, 4, INK); p.rect(x - 1, 5, 10, 2, W1); p.rect(x - 2, 42, 12, 6, INK); p.rect(x - 1, 43, 10, 4, W2); p.rect(x - 1, 43, 10, 1, W1)
    for y in (16, 27): p.set(x + 4, y, W3); p.set(x + 4, y + 1, W3)
    # 窗框（窗外是另外的图，按天色换）
    # 先留一份没开窗的墙：大鱼牌子挂在窗上的时候用它把窗糊上
    for wx in WIN: WALLFIX.append(p.im.crop((FX0 + wx * T - 3, 11, FX0 + wx * T + 19, 36)))
    for wx in WIN: window(p, FX0 + wx * T + 8)
    hearth(p); corner(p); hall(p, hx0, hx1, hy1)
    return p

def window(p, cx):
    x = cx - 9; p.rect(x, 12, 18, 21, INK); p.rect(x + 1, 13, 16, 19, W2); p.rect(x + 1, 13, 16, 1, W1); p.rect(x + 1, 13, 1, 19, W1)
    p.rect(x + 2, 14, 14, 16, '#8CCBEE')
    p.rect(x - 2, 31, 22, 4, INK); p.rect(x - 1, 31, 20, 2, W1); p.rect(x - 1, 33, 20, 1, W3)

STONE = ['#B9AFA4', '#AAA096', '#C6BDB1', '#9E948B']
def stones(p, x0, y0, x1, y1, h=6):
    for n, y in enumerate(range(y0, y1, h)):
        x = x0 - (4 if n % 2 else 0)
        while x < x1:
            w = R.choice((8, 9, 10, 11)); c = R.choice(STONE)
            for j in range(h):
                for i in range(w):
                    X, Y = x + i, y + j
                    if x0 <= X < x1 and Y < y1: p.set(X, Y, '#7C736C' if j == h - 1 or i == w - 1 else mix(c, '#FFFFFF', .28) if j == 0 else c)
            x += w

def hearth(p):
    a, b = HEARTH; cx = (a + b) // 2
    p.rect(a - 1, 20, b - a + 2, 29, INK); p.rect(a + 2, 3, b - a - 4, 18, INK); stones(p, a + 3, 3, b - 3, 20)
    for y in range(3, 20): p.set(b - 4, y, '#7C736C'); p.set(b - 5, y, mix(p.get(b - 5, y), '#7C736C', .5))
    stones(p, a, 24, b, 48)
    # 壁炉台：一块厚木头，上头摆蜡烛、小木雕、相框
    p.rect(a - 4, 18, b - a + 8, 7, INK); p.rect(a - 3, 19, b - a + 6, 2, GL); p.rect(a - 3, 21, b - a + 6, 2, W1); p.rect(a - 3, 23, b - a + 6, 1, W3)
    def candle(x, h): p.rect(x - 1, 18 - h - 1, 4, h + 1, INK); p.rect(x, 18 - h, 2, h, CR); p.set(x + 1, 18 - h + 1, CR2); p.set(x, 18 - h - 2, '#F09A3A'); p.set(x, 18 - h - 3, GL); p.set(x + 1, 18 - h - 2, '#FFD36B')
    candle(a + 2, 6); candle(a + 6, 4)
    p.rect(cx - 7, 6, 14, 12, INK); p.rect(cx - 6, 7, 12, 10, W1); p.rect(cx - 5, 8, 10, 8, '#BFE9FF'); p.rect(cx - 5, 13, 10, 3, '#5BA85A'); p.ell(cx - 1, 13.5, 4, 2.6, '#7CC576'); p.rect(cx + 2, 9, 2, 2, GL)
    p.ell(b - 6, 14.5, 4, 3.6, INK); p.ell(b - 6, 14.5, 3, 2.7, '#D9483B'); p.set(b - 8, 13, '#F5B3BC'); p.rect(b - 7, 9, 3, 3, INK); p.set(b - 6, 9, '#5BA85A'); p.set(b - 5, 8, '#7CC576')
    # 炉膛
    p.rect(cx - 13, 28, 26, 20, INK); p.rect(cx - 12, 27, 24, 1, INK); p.rect(cx - 12, 29, 24, 19, '#3A2A2C'); p.rect(cx - 12, 29, 24, 3, '#241B20')
    for x in range(cx - 14, cx + 14, 5): p.rect(x, 25, 5, 3, '#C6BDB1'); p.rect(x + 4, 25, 1, 3, '#7C736C'); p.rect(x, 25, 5, 1, '#DDD5CB')
    # 伸到地上的石台：和墙边那一排空地一样深，不占能摆家具的格子
    p.rect(a - 3, 47, b - a + 6, 13, INK); stones(p, a - 2, 48, b + 2, 58, 5); p.rect(a - 2, 58, b - a + 4, 1, '#6B625C')
    p.rect(cx - 10, 45, 20, 5, INK); p.rect(cx - 9, 46, 18, 3, W4)
    for x, c in ((cx - 9, W2), (cx - 3, W3), (cx + 3, W2)): p.rect(x, 46, 6, 2, c); p.rect(x, 46, 6, 1, W1); p.set(x, 47, GL)
    # 柴火筐：露出三根木头的断面
    x = b + 5; p.rect(x, 50, 13, 9, INK)
    for lx, ly in ((x + 1, 47), (x + 7, 47), (x + 4, 44)): p.ell(lx + 2.5, ly + 2.5, 3.4, 3.4, INK); p.ell(lx + 2.5, ly + 2.5, 2.4, 2.4, GL); p.set(lx + 2, ly + 2, W1); p.set(lx + 3, ly + 3, W2)
    for i in range(x + 1, x + 12):
        for j in range(51, 58): p.set(i, j, '#8A5A34' if (i + j) % 4 == 0 else '#E0B878' if (i - j) % 4 == 0 else '#C1905A')
    p.rect(x, 50, 13, 1, INK); p.rect(x + 1, 51, 11, 1, '#E8C78E')

PET = (FX0 + 13 * T, FY0 + 6 * T, FX1, FY1)       # 小动物的角落 4×3 格
def corner(p):
    """右下角：一圈圈编出来的圆垫子"""
    x0, y0, x1, y1 = PET; cx, cy = (x0 + x1) / 2 - 1, (y0 + y1) / 2 + 1; rx, ry = 31, 22
    rings = ['#4F7F8C', '#8FC1BE', '#F1DDB9', '#8FC1BE', '#5E95A0', '#8FC1BE', '#F1DDB9', '#5E95A0', '#8FC1BE', '#F1DDB9', '#8FC1BE']
    def sh(u, v): return None
    for y in range(int(cy - ry) - 1, int(cy + ry) + 3):
        for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
            u, v = (x + .5 - cx) / rx, (y + .5 - cy) / ry; d = math.hypot(u, v)
            du, dv = (x + .5 - cx) / rx, (y - 1.5 - cy) / ry
            if d > 1:
                if math.hypot(du, dv) <= 1: p.set(x, y, mix(p.get(x, y), W5, .45))
                continue
            k = d * 11; n = min(10, int(k)); c = rings[10 - n]; t = math.atan2(v * 1.0, u)
            if k - int(k) > .78: c = mix(c, '#2F5662', .5)
            elif int((t + math.pi) * (4 + n * 2.2)) % 2: c = mix(c, '#FFFFFF', .16)
            if d > .955: c = '#2F5662'
            p.set(x, y, c)

def hall(p, x0, x1, y1):
    """门厅：石板地，和木地板分开"""
    for y in range(FY1, y1):
        for x in range(x0, x1): p.set(x, y, W4)
    for r in range(2):
        x = x0 - (5 if r else 0)
        while x < x1:
            w = 11; c = R.choice(['#C9BFB2', '#BEB3A6', '#D3CABD'])
            for j in range(8):
                for i in range(w):
                    X = x + i
                    if x0 <= X < x1: p.set(X, FY1 + r * 8 + j, '#8E8378' if i == w - 1 or j == 7 else mix(c, '#FFFFFF', .3) if j == 0 else c)
            x += w
    p.rect(x0, FY1 - 2, x1 - x0, 3, W3); p.rect(x0, FY1 - 2, x1 - x0, 1, W1); p.rect(x0, FY1 + 1, x1 - x0, 1, W5)
    for x in range(x0, x1): p.set(x, FY1 + 2, mix(p.get(x, FY1 + 2), W5, .3))

def pane(sky, snow):
    p = Px(14, 16)
    top, mid, low, sil, sil2 = {'day': ('#8CCBEE', '#BFE9FF', '#E6F7FF', '#5BA85A', '#7CC576'), 'dusk': ('#8C86C9', '#F0A58A', '#FFD79A', '#5C6B6E', '#74827A'), 'night': ('#2C3765', '#3B4A80', '#55659A', '#24304F', '#2E3D5E')}[sky]
    for y in range(16):
        for x in range(14): p.set(x, y, top if y < 5 else mid if y < 9 else low)
    for x in range(14):
        h = 11 + round(math.sin(x * .7 + 1) * 1.2); p.rect(x, h, 1, 16 - h, sil2)
        if snow: p.rect(x, h, 1, 16 - h, {'day': '#F4FAFF', 'dusk': '#E9CFD6', 'night': '#8FA0CC'}[sky]); p.set(x, 15, {'day': '#CFE4F2', 'dusk': '#C7A9BC', 'night': '#6F81B3'}[sky])
    for cx, hh in ((3, 6), (11, 5)):                      # 远处两棵小松树
        for j in range(hh):
            w = 1 + (j // 2) * 2; p.rect(cx - w // 2, 12 - hh + j, w, 1, sil if not (snow and j % 2 == 0) else {'day': '#FFFFFF', 'dusk': '#F3DDE2', 'night': '#B4C2E4'}[sky])
    if sky == 'day': p.rect(6, 2, 4, 1, '#FFFFFF'); p.rect(5, 3, 6, 1, '#FFFFFF')
    if sky == 'night': 
        for x, y in ((2, 2), (9, 1), (12, 4), (5, 4)): p.set(x, y, '#FFF4DF')
        p.rect(7, 2, 2, 2, GL)
    p.rect(6, 0, 2, 16, W2); p.rect(6, 0, 1, 16, W1); p.rect(0, 7, 14, 2, W2); p.rect(0, 7, 14, 1, W1)
    if sky == 'day':                                       # 玻璃上一道反光
        for i in range(4): p.set(4 - i, 1 + i, '#FFFFFF')
    return p

def flake(k):
    p = Px(14, 16)
    for i, (x, s) in enumerate(((1, 0), (4, 7), (9, 3), (12, 10), (10, 13), (3, 12))):
        y = (s + k * 4) % 16
        if x not in (6, 7) and y not in (7, 8): p.set(x, y, '#FFFFFF')
    return p

def fire(k):
    p = Px(20, 17); r = random.Random(k * 7 + 3); cx = 10; H = [13, 15, 12, 14][k]
    def tongue(cx, w, h, c, lean):
        for j in range(h):
            t = j / h; ww = w * (1 - t) ** .75 * (1 + .18 * math.sin(j * .9 + k * 1.7)); o = lean * t * t * 3 + math.sin(j * .55 + k * 1.57) * t * 1.6
            for i in range(20):
                if abs(i + .5 - cx - o) <= ww: p.set(i, 16 - j, c)
    l = [1, -1, 1.4, -.6][k]
    for c, s, d in (('#D9483B', 1, 0), ('#F09A3A', .74, 1), ('#FFD36B', .5, 2), ('#FFF4DF', .24, 2)):
        tongue(cx, 6.6 * s, max(2, int(H * (s * .8 + .2))), c, l); 
        if s > .4: tongue(cx - 5, 3.6 * s, max(2, int((H - 5 + k % 2 * 2) * s)), c, -l); tongue(cx + 5.4, 3.4 * s, max(2, int((H - 4 - k % 2 * 2) * s)), c, l)
    return p

def beam():
    """窗子照在地上的一块光：斜斜的四格"""
    p = Px(44, 60)
    for y in range(60):
        o = y * .36; a = int(70 * (1 - y / 60) ** .8)
        for x in range(44):
            u = x - o - 2
            if 0 <= u < 17 and not 7.5 <= u < 9.5 and not (26 <= y < 30): p.set(x, y, '#FFF1C4', a)
    return p

def warm(rx=56, ry=34):
    p = Px(rx * 2, ry * 2)
    for y in range(ry * 2):
        for x in range(rx * 2):
            d = math.hypot((x + .5 - rx) / rx, (y + .5 - ry) / ry)
            if d < 1: p.set(x, y, '#FFB65C', int(16 * round((1 - d) * 5)))
    return p

def bowl(full):
    p = Px(16, 11); p.ell(8, 6, 7, 4.2, '#B8433B'); p.rect(1, 6, 14, 2, '#D9483B'); p.ell(8, 7.4, 6.4, 2.8, '#D9483B'); p.ell(8, 4.4, 6, 2.6, '#8A2F2B')
    if full:
        p.ell(8, 4, 5.4, 2.6, '#A8713F')
        for x, y, c in ((4, 4, '#D29A68'), (6, 3, '#C98A4F'), (8, 2, '#E5B565'), (10, 3, '#D29A68'), (12, 4, '#C98A4F'), (7, 4, '#E5B565'), (9, 5, '#C98A4F'), (5, 5, '#C98A4F'), (11, 5, '#E5B565'), (8, 3, '#D29A68')): p.set(x, y, c)
    else: p.ell(8, 5, 4.6, 1.5, '#A33A34')
    p.rect(3, 8, 3, 1, '#F5B3BC'); p.set(8, 8, CR); p.set(7, 7, CR); p.set(9, 7, CR); p.set(8, 7, CR)
    return p.outline(INK)

def kennel():
    p = Px(30, 32)
    p.rect(4, 13, 22, 16, W1)
    for y in range(13, 29, 4): p.rect(4, y + 3, 22, 1, W2)
    p.rect(4, 13, 1, 16, GL); p.rect(24, 13, 2, 16, W2)
    p.ell(15, 22, 6, 6, W3); p.rect(9, 22, 12, 7, W3); p.ell(15, 22.4, 5, 5, '#3A2A2C'); p.rect(10, 22, 10, 7, '#3A2A2C'); p.rect(10, 27, 10, 2, '#8FC1BE'); p.rect(11, 26, 8, 1, '#B9DEDA')
    p.poly([(15, 1), (29, 13), (29, 17), (15, 6), (1, 17), (1, 13)], '#5E95A0')
    p.poly([(15, 6), (25, 14), (5, 14)], W2)
    for i in range(14):
        p.set(15 - i, 2 + int(i * .86), '#8FC1BE'); p.set(15 + i, 2 + int(i * .86), '#8FC1BE')
    for i in range(3, 13, 3): p.set(15 - i, 5 + int(i * .86), '#4F7F8C'); p.set(15 + i, 5 + int(i * .86), '#4F7F8C')
    p.rect(13, 9, 5, 4, CR); p.set(14, 10, '#E5677D'); p.set(16, 10, '#E5677D'); p.rect(14, 11, 3, 1, '#E5677D'); p.set(15, 12, '#E5677D')
    return p.outline(INK)

def stand():
    p = Px(14, 24)
    p.rect(3, 13, 8, 9, W2); p.rect(3, 13, 8, 1, GL); p.rect(3, 17, 8, 1, W3); p.rect(4, 14, 1, 8, W1); p.rect(10, 13, 1, 9, W3)
    p.rect(4, 5, 2, 8, '#D9483B'); p.set(5, 6, '#F5B3BC'); p.rect(4, 3, 1, 2, W3); p.set(3, 2, W3); p.set(2, 3, W3)
    p.rect(8, 3, 2, 10, '#5E95A0'); p.set(8, 4, '#8FC1BE'); p.rect(9, 1, 1, 2, W3); p.set(10, 0, W3) ; p.set(11, 1, W3)
    return p.outline(INK)

def door_sign():
    """和小动物头顶的泡泡一个样子，小一号，尖角朝下指着门"""
    p = Px(24, 27); p.rect(3, 1, 18, 20, CR); p.rect(1, 3, 22, 16, CR); p.rect(2, 2, 20, 18, CR); p.rect(2, 18, 20, 2, CR2); p.rect(10, 20, 4, 2, CR); p.rect(11, 22, 2, 2, CR)
    return p.outline(INK)

def foot(ok):
    p = Px(16, 16); c = '#7CC576' if ok else '#D9483B'
    for y in range(16):
        for x in range(16):
            e = x in (0, 15) or y in (0, 15)
            p.set(x, y, c, 210 if e and (x + y) % 4 < 3 else 78 if not e else 60)
    return p

fr = []
def add(n, p, **m): fr.append((n, p, m))
ROOM = room()
add('house_room', ROOM, ax=0, ay=0)
for s in ('day', 'dusk', 'night'): add('win_' + s, pane(s, False), ax=7, ay=0); add('win_' + s + '_s', pane(s, True), ax=7, ay=0)
for k in range(4): add('flake_%d' % k, flake(k), ax=7, ay=0)
for k in range(4): add('fire_%d' % k, fire(k), ax=10, ay=16)
add('beam', beam(), ax=0, ay=0); add('warm', warm(), ax=56, ay=34)
add('bowl_0', bowl(False), ax=8, ay=9); add('bowl_1', bowl(True), ax=8, ay=9)
add('kennel', kennel(), ax=15, ay=30, foot=[24, 8]); add('stand', stand(), ax=7, ay=22, foot=[8, 4])
for i, wx in enumerate(WIN): q = Px(22, 25); q.im.paste(WALLFIX[i], (0, 0)); add('wallfix_%d' % wx, q, ax=11, ay=0)
add('door_sign', door_sign(), ax=12, ay=25); add('fp_ok', foot(True), ax=0, ay=0); add('fp_no', foot(False), ax=0, ay=0)
if __name__ == '__main__':
    im, js = pack(fr, 512)
    A = os.path.join(HERE, '../../games/zhapiville/assets'); im = im.convert('RGBA'); im.save(A + '/house.png', optimize=True)
    json.dump({'image': 'house.png?v=bt1', 'size': [im.width, im.height], 'frames': js, 'anims': {'hearth_fire': {'frames': ['fire_0', 'fire_1', 'fire_2', 'fire_3'], 'fps': 7}, 'win_flake': {'frames': ['flake_0', 'flake_1', 'flake_2', 'flake_3'], 'fps': 4}}}, open(A + '/house.json', 'w'), separators=(',', ':'))
    print(im.size, len(js), os.path.getsize(A + '/house.png'))
    if len(sys.argv) > 1:
        o = Image.new('RGBA', (GW * T, GH * T), rgb(INK)); d = {n: p for n, p, _ in fr}; m = {n: e for n, _, e in fr}
        def put(n, x, y): o.alpha_composite(d[n].im, (int(x - m[n]['ax']), int(y - m[n]['ay'])))
        o.alpha_composite(ROOM.im)
        for i, wx in enumerate((2, 6, 10, 15)): put(['win_day_s', 'win_dusk_s', 'win_night_s', 'win_day'][i], FX0 + wx * T + 8, 14)
        for wx in (2, 6): put('beam', FX0 + wx * T, 50)
        put('warm', (HEARTH[0] + HEARTH[1]) // 2, 62); put('fire_1', (HEARTH[0] + HEARTH[1]) // 2, 46)
        put('kennel', FX1 - 17, FY1 - 20); put('bowl_1', FX1 - 40, FY1 - 6); put('stand', (OX + DOOR - 1) * T + 7, FY1 + 13); put('fp_ok', 60, 90); put('fp_no', 76, 90); put('door_sign', 100, 120); put('bowl_0', 130, 120)
        o.resize((o.width * 4, o.height * 4), 0).save(sys.argv[1])
