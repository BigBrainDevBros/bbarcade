"""新工程盖好的样子。每个函数 → (画布, 锚点x, 锚点y, 挡路的 [宽, 深])；还没描边，finish 里统一描。"""
from common import *
def bakery():
    """面包房：橘色屋顶、砖烟囱、一扇看得见炉火的圆窗、门口一筐面包，招牌是一条大面包"""
    W, H = 62, 62; p = Px(W, H); cx = 30; b = 58
    # 烟囱（在屋顶后面）
    for j in range(14):
        for i in range(10): p.set(42 + i, 2 + j, ('#8A4520' if (j % 4 == 3 or (i + (3 if j // 4 % 2 else 0)) % 6 == 5) else '#C26A44' if i < 7 else '#A5502F'))
    p.rect(41, 1, 12, 3, ST1); p.rect(50, 1, 3, 3, ST2)
    # 墙
    p.rect(6, 31, 49, 24, W0); p.rect(6, 31, 49, 3, W1); p.rect(48, 31, 7, 24, W1)
    for x in (6, 52): post(p, x, 31, 24)
    p.rect(5, 54, 51, 4, ST1); p.rect(44, 54, 12, 4, ST2)
    for x in (12, 26, 40): p.set(x, 56, ST3)
    # 屋顶
    q = Px(W, H); roof(q, cx, 8, 31, 20, 29, (ORGL, ORG, ORGD)); q.rect(1, 30, 58, 1, ORGD); q.outline(INK); p.paste(q, 0, 0)
    # 招牌：奶油色的板，上面一条面包
    q = Px(W, H); q.rect(16, 12, 28, 15, CREAM); q.rect(16, 12, 28, 1, W0); q.rect(16, 26, 28, 1, CREAMD)
    for x, y in ((16, 12), (43, 12), (16, 26), (43, 26)): q.set(x, y, None)
    q.outline(INK)
    r = Px(W, H); r.ell(30, 20, 11, 4.6, '#D98A3E', lambda u, v: '#F6C27A' if v < -.35 and u < .5 else '#B5622A' if v > .5 else '#DE9446')
    for x in (23, 28, 33): r.line(x, 21, x + 3, 17, '#FCE3B4')
    r.outline('#7E3F1C'); q.paste(r, 0, 0); p.paste(q, 0, 0)
    # 炉窗：半圆的砖拱，里面是火
    q = Px(W, H); q.ell(18, 46, 9, 9, '#C26A44', lambda u, v: '#A5502F' if int((math.atan2(v, u) + 4) * 4.4) % 2 else '#C97750')
    for y in range(47, 55):
        for x in range(9, 27): q.set(x, y, '#C97750' if y % 4 else '#A5502F')
    q.ell(18, 47, 6, 6, '#3B1E18')
    for x in range(12, 24): 
        hgt = [2, 3, 5, 4, 6, 7, 5, 6, 4, 5, 3, 2][x - 12]
        for k in range(hgt): q.set(x, 52 - k, '#FFF1A8' if k < hgt * .35 else '#F7B53C' if k < hgt * .7 else '#E8662F')
    q.rect(11, 53, 14, 2, ST2); q.rect(11, 53, 14, 1, ST0); q.outline(INK); p.paste(q, 0, 0)
    # 门 + 小雨棚
    arch_door(p, 33, 38, 13, 18, '#E0A868', '#C07C44', '#8A5128'); p.rect(37, 42, 5, 5, INK); p.rect(38, 43, 3, 3, '#FFE08A')
    q = Px(W, H); awning(q, 30, 33, 19, 6, W0, ORG, W1, ORGD, 4); q.outline(INK); p.paste(q, 0, 0)
    # 门边一筐面包
    q = Px(W, H); q.rect(48, 52, 10, 6, CREAMD); 
    for x in range(48, 58): q.set(x, 53 + (x % 2) * 2, GOLDD); q.set(x, 57, GOLDDD)
    for x in (49, 52, 55): q.rect(x, 45 + (x % 2), 2, 8, '#DE9446'); q.set(x, 45 + (x % 2), '#F6C27A'); q.set(x, 48, '#FCE3B4'); q.set(x + 1, 50, '#B5622A')
    q.outline(INK); p.paste(q, 0, 0)
    p.rect(32, 57, 15, 2, ST1)
    return p, cx + 1, b, [48, 22], (3, 58)
def market():
    """集市棚：三开间的木棚，红白、绿白、黄白三色棚顶，底下摆满菜和鱼，顶上一串小旗"""
    W, H = 82, 56; p = Px(W, H); b = 51
    for x in (3, 27, 52, 76): post(p, x, 16, 35, 4)
    p.rect(7, 24, 69, 16, '#6A4530'); p.rect(7, 24, 69, 3, '#4E3222')
    beam(p, 2, 14, 79, 4)
    # 三个摊台
    cols = [(7, 20, 'veg'), (31, 21, 'fish'), (56, 20, 'fruit')]
    for x, w, k in cols:
        q = Px(W, H)
        for j in range(12):
            for i in range(w): q.set(x + i, 39 + j, WOODL if j == 0 else WOODD if j == 11 or i % 5 == 4 else WOOD if i < w * .75 else '#9A6843')
        q.rect(x - 1, 37, w + 2, 3, '#E0B07C'); q.rect(x - 1, 39, w + 2, 1, WOODD); q.outline(INK); p.paste(q, 0, 0)
        q = Px(W, H)
        if k == 'veg':
            for i, xx in enumerate((x + 2, x + 6, x + 10)): q.rect(xx, 32, 3, 5, '#F08A3C'); q.set(xx, 32, '#FBB97A'); q.rect(xx, 29, 3, 3, GRNL); q.set(xx + 2, 30, GRND)
            leaf_ball(q, x + 16, 34, 3.6, 3.4, 2)
        elif k == 'fish':
            for i, (xx, yy) in enumerate(((x + 1, 34), (x + 8, 34), (x + 14, 34), (x + 5, 31), (x + 11, 31))):
                c = (BLUL, BLU) if i % 2 else ('#D7DEE8', '#9FB0C4'); q.rect(xx, yy, 5, 3, c[1]); q.rect(xx, yy, 5, 1, c[0]); q.set(xx + 5, yy, c[1]); q.set(xx + 5, yy + 2, c[1]); q.set(xx + 1, yy + 1, INK)
        else:
            for i, (xx, yy) in enumerate(((x + 2, 34), (x + 6, 34), (x + 10, 34), (x + 4, 31), (x + 8, 31))): q.rect(xx, yy, 3, 3, RED); q.set(xx, yy, REDL); q.set(xx + 2, yy + 2, REDD)
            q.rect(x + 14, 32, 5, 5, GOLD); q.rect(x + 14, 32, 2, 2, GOLDL); q.rect(x + 17, 35, 2, 2, GOLDD)
        q.outline(INK); p.paste(q, 0, 0)
    # 棚顶：三段条纹，中间那段高一点
    for x, w, top, c, d in ((0, 29, 8, RED, REDD), (53, 29, 8, GOLD, GOLDD), (24, 34, 4, GRN, GRND)):
        q = Px(W, H)
        for j in range(16):
            ins = max(0, 5 - j // 2)
            for i in range(ins, w - ins):
                s = ((i - w // 2 + 60) // 5) % 2; k = (i - w // 2 + 60) % 5
                if j == 15 and k in (0, 4): continue
                col = (c, d) if s else ('#FFF9EC', W1); q.set(x + i, top + j, col[1] if j > 12 or i > w * .86 else col[0])
        q.rect(x + 5, top, w - 10, 1, '#FFFFFF'); q.outline(INK); p.paste(q, 0, 0)
    # 中间那块牌：一只秤
    q = Px(W, H); q.rect(33, 7, 16, 9, CREAM); q.rect(33, 7, 16, 1, W0); q.rect(33, 15, 16, 1, CREAMD); q.outline(INK)
    q.rect(40, 9, 1, 5, WOODD); q.rect(37, 10, 8, 1, WOODD); q.rect(36, 12, 3, 1, GOLDD); q.rect(43, 12, 3, 1, GOLDD); q.rect(39, 14, 4, 1, WOODD); p.paste(q, 0, 0)
    # 小旗
    cs = [RED, GOLD, BLU, GRN]
    for i, (a, bb) in enumerate(((12, 40), (41, 69))):
        for x in range(a, bb):
            y = round(1 + 4 * abs((x - a) / (bb - a) - (0 if i else 1)) + 1.5 * math.sin(math.pi * (x - a) / (bb - a))); p.set(x, y, INK)
            if (x - a) % 6 == 3: p.rect(x - 1, y + 1, 3, 2, cs[(x // 6) % 4]); p.set(x, y + 3, cs[(x // 6) % 4])
    # 外面一只木箱、一只桶
    return p, 41, b, [76, 18], (2, 80)
def greenhouse():
    """温室：石头矮墙、白铁框玻璃，圆拱顶，里头长满了菜"""
    W, H = 82, 58; p = Px(W, H); b = 53; cx = 41
    def top(x):                                      # 拱顶
        u = (x + .5 - cx) / 37; return None if abs(u) > 1 else 30 - 22 * (1 - abs(u) ** 2.4) ** .55
    for x in range(W):
        t = top(x)
        if t is None: continue
        for y in range(int(round(t)), 46):
            s = (x - 6) * .8 + y; c = GL1 if (s % 38) < 9 else GL0 if (s % 38) < 12 else '#A9DCF2'
            if x > 66: c = GL2
            p.set(x, y, c)
    # 里头的植物（隔着玻璃，颜色淡一点）
    q = Px(W, H)
    for i, (x, h, k) in enumerate(((12, 14, 0), (21, 18, 1), (31, 12, 2), (51, 12, 2), (60, 18, 1), (69, 13, 0))):
        for y in range(46 - h, 46): q.set(x, y, '#4F9A58'); 
        if k == 0: leaf_ball(q, x, 43 - h * .5, 5, 7, i)
        if k == 1:
            leaf_ball(q, x, 40 - h * .45, 5, 9, i)
            for dx, dy in ((-3, -10), (2, -7), (-2, -2), (3, 0)): q.rect(x + dx, 36 + dy + 2, 2, 2, RED); q.set(x + dx, 36 + dy + 2, '#F58A6E')
        if k == 2:
            for s in (-1, 1): q.line(x, 38, x + 4 * s, 34, GRNL); q.line(x, 42, x + 4 * s, 38, GRN)
            q.rect(x - 1, 30, 3, 6, GOLD); q.rect(x - 1, 30, 1, 5, GOLDL)
    for y in range(H):
        for x in range(W):
            if q.on(x, y) and p.on(x, y):
                a = rgb(q.p[x, y]); g = rgb('#BFE9FF'); p.set(x, y, tuple(int(a[i] * .78 + g[i] * .22) for i in range(3)) + (255,))
    # 白铁框：竖的、横的、拱
    def bar(x, y, d=False): p.set(x, y, '#C9D6DD' if d else '#FFFFFF')
    for x in (4, 15, 26, 36, 45, 55, 66, 77):
        t = top(x) or 30
        for y in range(int(round(t)), 46): bar(x, y, x > 60)
    for x in range(4, 78):
        bar(x, 30, x > 60); t = top(x)
        if t is not None:
            for k in range(2): bar(x, int(round(t)) + k, x > 60 or k)
    for x in range(12, 70):
        t = top(x) + 9
        if t < 30: bar(x, int(round(t)), x > 56)
    # 玻璃上斜着的反光
    for x0, y0, n in ((8, 41, 7), (47, 43, 8), (29, 24, 6)):
        for i in range(n):
            if p.on(x0 + i, y0 - i): p.set(x0 + i, y0 - i, '#FFFFFF')
    # 矮墙
    q = Px(W, H); bricks(q, 3, 45, 76, 8, 9, 4, .84); q.rect(2, 44, 78, 2, ST0); q.rect(66, 44, 14, 2, ST2); q.outline(INK); p.paste(q, 0, 0)
    # 门
    q = Px(W, H); q.rect(34, 27, 14, 26, '#FFFFFF'); q.rect(46, 27, 2, 26, '#C9D6DD'); q.rect(36, 29, 4, 22, GL1); q.rect(42, 29, 4, 22, GL2); q.rect(36, 40, 10, 2, '#E8EEF2'); q.set(37, 30, '#FFFFFF'); q.set(37, 31, '#FFFFFF'); q.set(43, 42, GOLD); q.outline(INK); p.paste(q, 0, 0)
    # 门楣上一片叶子牌
    q = Px(W, H); q.ell(41, 22, 6, 5, CREAM, lambda u, v: W0 if u + v < -.6 else CREAMD if u + v > .8 else CREAM); q.outline(INK)
    for x, y, c in ((41, 25, GRND), (41, 24, GRND), (41, 23, GRN), (40, 22, GRN), (39, 21, GRNL), (38, 20, GRNL), (39, 20, GRN), (42, 22, GRN), (43, 21, GRN), (44, 20, GRNL), (43, 20, GRNL), (40, 21, GRN), (42, 21, GRND)): q.set(x, y, c)
    p.paste(q, 0, 0)
    # 门两边的花盆
    q = Px(W, H)
    for x in (27, 50): q.rect(x, 50, 6, 4, '#C97750'); q.rect(x, 50, 6, 1, '#E59A72'); q.rect(x + 4, 51, 2, 3, '#A5502F'); leaf_ball(q, x + 3, 47, 3.6, 3, x); q.set(x + 1, 46, '#F7A6C0'); q.set(x + 4, 47, '#F7A6C0')
    q.outline(INK); p.paste(q, 0, 0)
    p.rect(39, 6, 4, 3, '#FFFFFF')
    return p, cx, b, [74, 18], (2, 80)
def lighthouse():
    """灯塔：石头底座，红白一圈圈，上面一圈栏杆、一间玻璃灯房、小红顶"""
    W, H = 42, 104; p = Px(W, H); cx = 20; b = 99
    def col(x, y):                                   # 塔身：上窄下宽
        k = (y - 30) / 60; hw = 8.2 + 3.6 * k; u = (x - cx) / hw
        if abs(u) > 1: return None
        band = int((y - 30 + 2.6 * (1 - u * u)) // 12) % 2          # 环带跟着圆弧弯
        a = ('#FFF9EC', W1, W2) if not band else (RED, REDD, '#8C2A25')
        if band and u < -.72: return '#EE7A62'
        return a[0] if u < .28 else a[1] if u < .72 else a[2]
    p.fill(col, (0, 30, W, 90))
    # 小窗
    for y in (44, 62):
        q = Px(W, H); q.rect(cx - 3, y, 6, 8, INK); q.rect(cx - 2, y + 1, 4, 6, GL2); q.rect(cx - 2, y + 1, 2, 3, GL1); q.rect(cx - 4, y + 8, 8, 1, ST2); p.paste(q, 0, 0)
    # 底座
    q = Px(W, H); bricks(q, 5, 86, 30, 9, 8, 5); bricks(q, 2, 93, 36, 6, 9, 6); q.rect(5, 86, 30, 1, ST0); q.rect(2, 93, 36, 1, ST0); q.outline(INK); p.paste(q, 0, 0)
    arch_door(p, cx - 6, 80, 12, 19)
    # 平台 + 栏杆
    q = Px(W, H); q.rect(7, 27, 26, 4, ST1); q.rect(7, 27, 26, 1, ST0); q.rect(27, 28, 6, 3, ST2); q.rect(9, 31, 22, 2, ST3); q.outline(INK); p.paste(q, 0, 0)
    # 灯房
    q = Px(W, H); q.rect(12, 13, 16, 14, '#FFE27A'); q.rect(12, 13, 4, 14, '#FFF6C0'); q.rect(25, 13, 3, 14, '#F2B53A'); q.ell(20, 20, 4, 5, '#FFFBE4', lambda u, v: '#FFFFFF' if u * u + v * v < .5 else '#FFF6C0')
    for x in (12, 17, 22, 27): q.rect(x, 13, 1, 14, '#5A6072')
    q.outline(INK); p.paste(q, 0, 0)
    q = Px(W, H)
    for x in range(6, 35, 4): q.rect(x, 20, 1, 7, '#5A6072')
    q.rect(6, 20, 29, 1, '#8D94A6'); q.rect(6, 23, 29, 1, '#5A6072')
    for x in range(W):
        if q.on(x, 20): q.set(x, 19, INK)
    p.paste(q, 0, 0)
    # 小红顶
    q = Px(W, H)
    for y in range(4, 13):
        hw = 2 + (y - 4) * 1.05
        for x in range(int(cx - hw), int(cx + hw)): u = (x + .5 - cx) / hw; q.set(x, y, '#EE7A62' if u < -.55 else RED if u < .3 else REDD)
    q.rect(9, 12, 22, 2, REDD); q.rect(9, 12, 12, 1, RED); q.outline(INK); p.paste(q, 0, 0)
    q = Px(W, H); q.rect(19, 1, 2, 3, GOLD); q.set(19, 1, GOLDL); q.outline(INK); p.paste(q, 0, 0)
    return p, cx, b, [32, 14], (1, 40)
def garden():
    """花园：修剪过的树篱围一圈，中间一道爬满花的拱门，两边花床一垄一种颜色，还有一只小石鸟盆"""
    W, H = 134, 46; p = Px(W, H); b = 42; cx = 66
    # 地：花床的土
    q = Px(W, H); q.rect(5, 20, 124, 20, '#8A6440')
    for x in range(5, 129):
        for y in range(20, 40):
            if h2(x, y) % 7 == 0: q.set(x, y, '#A67C50')
    # 中间石板小路
    for y in range(20, 42):
        for x in range(57, 76): q.set(x, y, ST2 if (x + (y // 5) * 4) % 9 == 0 or y % 5 == 0 else ST1)
    p.paste(q, 0, 0)
    # 花：一垄一垄，前面的压着后面的
    beds = [((7, 55), ['#F7A6C0', '#FFFFFF', '#F2707E']), ((78, 127), ['#FFD85C', '#C2A8E6', '#8CCBEE'])]
    for (a, bb), cols in beds:
        for r, y in enumerate((23, 29, 35)):
            q = Px(W, H)
            for x in range(a, bb): 
                t = h2(x, r) % 3; q.set(x, y + 1 - t % 2, GRNL if h2(x, y) % 3 else GRN); q.rect(x, y + 2, 1, 3, GRN if x % 3 else GRND)
            for x in range(a + 2, bb - 1, 5): flower(q, x + (r % 2) * 2, y - 1 + (x // 5) % 2, cols[r], GOLD if cols[r] != '#FFD85C' else '#F08A3C')
            p.paste(q, 0, 0)
    # 树篱：后排、两边、前排（中间留路）
    def hedge(x, y, w, h):
        q = Px(W, H)
        for j in range(h):
            for i in range(w):
                n = h2((x + i) // 2 * 3 + 1, (y + j) // 2) % 8; c = GRNLL if j == 0 and n < 5 else GRNL if j < 2 else GRNL if n == 0 else GRND if j > h - 3 or n == 1 or i > w - 2 else GRN
                q.set(x + i, y + j, c)
        for k in range(0, w, 6):
            if h2(x + k, y) % 2: q.set(x + k + 1, y - 1, GRNL); q.set(x + k + 2, y - 1, GRNL)
        q.outline(INK); p.paste(q, 0, 0)
    hedge(2, 13, 54, 7); hedge(77, 13, 54, 7); hedge(2, 18, 5, 18); hedge(126, 18, 5, 18); hedge(2, 34, 52, 8); hedge(79, 34, 52, 8)
    # 四角圆球树
    for x in (6, 52, 81, 127):
        q = Px(W, H); q.rect(x - 1, 34, 3, 6, WOODD); leaf_ball(q, x + .5, 29, 6, 6, x); q.outline(INK); p.paste(q, 0, 0)
    # 花拱门
    q = Px(W, H)
    for x in (56, 73): post(q, x, 12, 30, 4)
    for y in range(3, 14):
        for x in range(54, 79):
            d = math.hypot((x + .5 - 66.5) / 12.5, (y + .5 - 14) / 11)
            if .7 < d <= 1: q.set(x, y, GRNL if x + y < 74 else GRN if x + y < 86 else GRND)
    for x, y, c in ((56, 11, 0), (58, 6, 1), (63, 4, 0), (68, 4, 1), (73, 6, 0), (76, 11, 1), (57, 18, 1), (74, 20, 0), (58, 25, 0), (74, 28, 1)): 
        if y > 13: q.rect(x - 2, y - 2, 4, 5, GRN)
        flower(q, x, y, ['#F7A6C0', '#FFFFFF'][c], GOLD)
    q.outline(INK); p.paste(q, 0, 0)
    # 鸟盆
    q = Px(W, H); q.rect(102, 30, 3, 9, ST1); q.rect(104, 30, 1, 9, ST2); q.rect(99, 38, 9, 2, ST2); q.ell(103.5, 29, 6.5, 2.6, ST1); q.ell(103.5, 28.4, 4.6, 1.3, BLUL); q.outline(INK)
    q.rect(105, 23, 3, 3, BLU); q.set(108, 24, GOLD); q.set(104, 25, BLUD); q.set(106, 23, INK); p.paste(q, 0, 0)
    return p, cx, b, [128, 24], (1, 132)
def observatory():
    """观星台：圆石楼、铜绿圆顶，开了一条缝，一支黄铜望远镜探出来；墙上嵌着星星"""
    W, H = 74, 92; p = Px(W, H); cx = 34; b = 87
    # 石楼
    bricks(p, 9, 46, 50, 36, 10, 6, .74)
    for y in range(46, 82):
        for x in (9, 10): p.set(x, y, ST0 if y % 6 != 5 else ST2)
        for x in (57, 58): p.set(x, y, ST3)
    q = Px(W, H); bricks(q, 6, 80, 56, 7, 10, 7, .78); q.rect(6, 80, 56, 1, ST0); q.outline(INK); p.paste(q, 0, 0)
    # 圆顶
    def dome(x, y):
        u = (x - cx) / 29; v = (y - 42) / 31
        if y > 42 or u * u + v * v > 1: return None
        s = u * .75 + v * .6; rib = abs(((x - cx) / max(.2, (1 - v * v) ** .5)) % 10) < 1
        c = '#A9E3D2' if s < -.78 else '#6FC2AE' if s < -.15 else '#4C9E8F' if s < .35 else '#357A72'
        return {'#A9E3D2': '#8ED3C0', '#6FC2AE': '#58AE9C', '#4C9E8F': '#3F8B7E', '#357A72': '#2B665F'}[c] if rib else c
    q = Px(W, H); q.fill(dome); q.outline(INK); p.paste(q, 0, 0)
    # 顶上那条缝和里头的夜空
    q = Px(W, H); q.poly([(33, 11), (43, 13), (47, 40), (33, 40)], '#26304F')
    for x, y in ((36, 18), (40, 24), (37, 31), (43, 34)): q.set(x, y, GOLDL)
    q.outline(INK); p.paste(q, 0, 0)
    # 望远镜：黄铜，三节，斜着往右上
    q = Px(W, H)
    def tube(x0, y0, x1, y1, r, pal):
        L = math.hypot(x1 - x0, y1 - y0); ux, uy = (x1 - x0) / L, (y1 - y0) / L
        def f(x, y):
            t = (x - x0) * ux + (y - y0) * uy; d = -(x - x0) * uy + (y - y0) * ux
            if 0 <= t <= L and abs(d) <= r: return pal[0] if d < -r * .35 else pal[1] if d < r * .4 else pal[2]
        q.fill(f)
    br = (GOLDL, GOLD, GOLDD)
    tube(36, 34, 50, 21, 3.4, br); tube(49, 22, 60, 12, 4.4, br); tube(59, 13, 63, 9.4, 5.6, ('#FFF9D0', GOLDL, GOLD)); q.outline(INK)
    r = Px(W, H); r.poly([(61, 5), (67, 11), (65, 13), (59, 7)], GL1); q.paste(r, 0, 0); p.paste(q, 0, 0)
    # 檐口一圈
    q = Px(W, H); q.rect(4, 41, 60, 5, W0); q.rect(4, 41, 60, 1, '#FFFFFF'); q.rect(48, 42, 16, 4, W1); q.rect(4, 45, 60, 1, CREAMD)
    for x in range(8, 62, 9): q.rect(x, 43, 3, 1, GOLDD); q.set(x + 1, 42, GOLD); q.set(x + 1, 44, GOLD)
    q.outline(INK); p.paste(q, 0, 0)
    # 门、两扇圆窗
    q = Px(W, H); q.rect(24, 58, 20, 24, W0); q.rect(40, 58, 4, 24, W1); q.rect(23, 56, 22, 3, ST0); q.outline(INK); p.paste(q, 0, 0)
    arch_door(p, 27, 61, 14, 25, '#6E86C8', '#4C62A6', '#364780')
    for x, y in ((33, 68), (34, 67), (34, 68), (35, 68), (34, 69)): p.set(x, y, GOLD)
    for x in (16, 52):
        q = Px(W, H); q.ell(x, 62, 4, 4, GL2, lambda u, v: '#FFFFFF' if u + v < -1 else GL1 if u + v < .1 else GL2); q.outline(INK); q.rect(x - 1 + (x > 30) * 0, 58, 1, 8, INK); p.paste(q, 0, 0)
    p.rect(26, 86, 16, 2, ST1)
    return p, cx, b, [54, 18], (3, 65)
# ------------------------------------------------------------------ 升级过的老三样
def fountain2(f):
    """大喷泉：三层石盆，顶上一颗金星，水从两层沿上挂下来。f 是第几帧"""
    W, H = 62, 60; p = Px(W, H); cx = 30; b = 55
    def basin(cy, rx, ry, lip, wall):
        q = Px(W, H); q.ell(cx, cy + wall, rx, ry, ST2, lambda u, v: ST1 if u < .2 else ST2 if u < .7 else ST3)
        for y in range(int(cy), int(cy + wall) + 1):
            for x in range(int(cx - rx), int(cx + rx) + 1):
                u = (x + .5 - cx) / rx
                if abs(u) <= 1: q.set(x, y, ST1 if u < .2 else ST2 if u < .7 else ST3)
        q.ell(cx, cy, rx, ry, ST0, lambda u, v: ST0 if u + v < .5 else ST1)
        q.ell(cx, cy + .6, rx - lip, ry - lip * .55, GL2, lambda u, v: GL3 if v < -.55 else BLUL); q.outline(INK); return q
    big = basin(41, 27, 9, 3, 6); p.paste(big, 0, 0)
    for x in (12, 21, 39, 48): p.rect(x, 48 - (1 if x in (12, 48) else 0), 2, 4, ST3); p.set(x, 48, GOLD)
    # 水面波纹
    for i, (x, y) in enumerate(((12, 40), (20, 44), (40, 43), (46, 39), (33, 46), (25, 38))): p.rect(x + (f * 2 if i % 2 else -f), y, 4, 1, '#E8F8FF')
    q = Px(W, H); q.rect(27, 26, 7, 17, ST1); q.rect(27, 26, 2, 17, ST0); q.rect(32, 26, 2, 17, ST2); q.outline(INK); p.paste(q, 0, 0)
    p.paste(basin(25, 15, 5, 2, 3), 0, 0)
    q = Px(W, H); q.rect(28, 13, 5, 12, ST1); q.rect(31, 13, 2, 12, ST2); q.outline(INK); p.paste(q, 0, 0)
    p.paste(basin(13, 8, 3, 1.6, 2), 0, 0)
    # 金星
    q = Px(W, H)
    for y, r in enumerate(('...YY...', '...YY...', 'YYYyyyyy', '.Yyyyyd.', '..yyyd..', '.yyddyd.', '.yd..dd.')):
        for x, c in enumerate(r):
            if c != '.': q.set(26 + x + .5, 3 + y, {'Y': GOLDL, 'y': GOLD, 'd': GOLDD}[c])
    q.outline(INK); p.paste(q, 0, 0)
    # 挂下来的水
    def fall(x, y0, y1, s):
        for y in range(y0, y1): p.set(x, y, '#FFFFFF' if (y + s + f * 2) % 5 == 0 else GL1); p.set(x + 1, y, GL1 if (y + s + f * 2) % 5 == 2 else GL2)
    for x, s in ((22, 0), (37, 2)): fall(x, 14, 25, s)
    for x, s in ((14, 0), (19, 3), (40, 1), (45, 4)): fall(x, 26 + (1 if x in (19, 40) else 0), 42, s)
    for x in (13, 19, 40, 46): p.rect(x - 1 + f, 42, 3, 1, '#FFFFFF')
    return p, cx, b, [50, 16], (4, 57)
def clock2(f):
    """大钟楼：比原来高一截，金边蓝瓦，三面大钟面，塔腰一圈小窗，最上头挂着一口金钟。f=1 是晚上亮灯"""
    W, H = 66, 124; p = Px(W, H); cx = 32; b = 119
    bricks(p, 15, 62, 35, 50, 9, 6, .72); 
    for y in range(62, 112):
        if y % 6 != 1: p.set(15, y, ST0); p.set(16, y, ST0)
    for x in (13, 47): 
        for y in range(66, 112): p.rect(x, y, 5, 1, W0 if x < 30 else W1); p.set(x + 4, y, W1 if x < 30 else W2)
    q = Px(W, H); bricks(q, 9, 110, 47, 9, 9, 5, .78); q.rect(9, 110, 47, 1, ST0); q.outline(INK); p.paste(q, 0, 0)
    arch_door(p, 25, 97, 15, 22)
    for x in (22, 38): 
        q = Px(W, H); q.rect(x, 78, 6, 9, INK); q.rect(x + 1, 79, 4, 7, '#FFD96B' if f else GL2); q.rect(x + 1, 79, 2, 3, '#FFF6C0' if f else GL1); q.rect(x - 1, 87, 8, 1, ST3); p.paste(q, 0, 0)
    # 钟面那一层
    q = Px(W, H); q.rect(9, 40, 47, 24, W0); q.rect(44, 40, 12, 24, W1); q.rect(7, 38, 51, 3, GOLD); q.rect(7, 38, 51, 1, GOLDL); q.rect(7, 40, 51, 1, GOLDD); q.rect(7, 63, 51, 3, GOLD); q.rect(7, 63, 51, 1, GOLDL); q.rect(7, 65, 51, 1, GOLDD); q.outline(INK); p.paste(q, 0, 0)
    q = Px(W, H); q.ell(32.5, 52, 11.5, 11.5, GOLD, lambda u, v: GOLDL if u + v < -.6 else GOLDD if u + v > .7 else GOLD); q.outline(INK)
    q.ell(32.5, 52, 9, 9, '#FFF3B8' if f else '#FFFFFF', lambda u, v: ('#FFFBE0' if u + v < 0 else '#FFE68A') if f else ('#FFFFFF' if u + v < .5 else '#EDE7DA'))
    for k in range(12):
        a = k * math.pi / 6; q.set(32.5 + math.sin(a) * 7.6, 52 - math.cos(a) * 7.6, WOODDD if k % 3 else RED)
    q.rect(32, 46, 1, 7, INK); q.rect(32, 52, 5, 1, INK); q.set(32, 52, RED); p.paste(q, 0, 0)
    for x in (13, 49):
        q = Px(W, H); q.rect(x, 47, 4, 10, '#FFD96B' if f else GL2); q.rect(x, 47, 2, 4, '#FFF6C0' if f else GL1); q.outline(INK); p.paste(q, 0, 0)
    # 钟亭：四根白柱、一口金钟
    q = Px(W, H); q.rect(16, 25, 33, 13, '#3A2C3E' if not f else '#6A4A34'); q.ell(32.5, 33, 5, 5, GOLD, lambda u, v: GOLDL if u < -.35 else GOLDD if u > .4 else GOLD); q.rect(26, 35, 13, 2, GOLD); q.rect(26, 35, 4, 1, GOLDL); q.rect(35, 35, 4, 2, GOLDD); q.rect(31, 37, 3, 1, GOLDDD); q.rect(32, 26, 1, 3, GOLDD)
    for x in (16, 45): q.rect(x, 25, 4, 13, W0); q.rect(x + 3, 25, 1, 13, W2)
    q.outline(INK); p.paste(q, 0, 0)
    # 尖顶
    q = Px(W, H)
    for y in range(6, 26):
        hw = 1.5 + (y - 6) * 1.02
        for x in range(int(round(32.5 - hw)), int(round(32.5 + hw))):
            u = (x + .5 - 32.5) / hw; e = (y - 6) % 5; q.set(x, y, (BLUD if e == 4 else BLUL if u < -.7 and e == 0 else BLU) if u < .15 else (BLUDD if e == 4 else BLUD))
    q.rect(10, 23, 45, 3, BLU); q.rect(32, 23, 23, 3, BLUD); q.rect(10, 25, 45, 1, GOLD); q.rect(40, 25, 15, 1, GOLDD); q.outline(INK); p.paste(q, 0, 0)
    q = Px(W, H); q.rect(32, 1, 1, 6, GOLD); q.rect(28, 2, 9, 1, GOLD); q.set(28, 1, GOLDL); q.set(27, 2, GOLDL); q.set(28, 3, GOLDL); q.rect(36, 1, 2, 3, GOLDD); q.outline(INK); p.paste(q, 0, 0)
    p.rect(24, 118, 17, 2, ST1)
    # 塔身抽掉 16 行（檐下 10 行、小窗下面整一皮砖 6 行）：不然尖顶会挡住后面种子铺的招牌
    r = Px(W, H); keep = [y for y in range(H) if not (66 <= y < 76 or 89 <= y < 95)]
    for i, y in enumerate(keep): r.im.paste(p.im.crop((0, y, W, y + 1)), (0, H - len(keep) + i))
    r.p = r.im.load()
    return r, 32, b, [42, 22], (7, 58)
def boat2(f):
    """大帆船：深色船身、两根桅杆、三面奶油色的帆，船头一只金星灯，船尾一间小舱。f 是水花的帧"""
    W, H = 92, 78; p = Px(W, H); b = 72; cx = 45
    # 桅杆、桁
    for x, t in ((33, 4), (60, 12)): post(p, x, t, 52 - t, 3)
    def sail(x0, x1, y0, y1, belly, stripe=None):
        q = Px(W, H)
        for y in range(y0, y1):
            k = (y - y0) / (y1 - y0); bulge = belly * math.sin(math.pi * k); a = x0 - k * 2; c = x1 + bulge
            for x in range(int(a), int(c)):
                u = (x - a) / max(1, c - a); col = '#FFF9EC' if u < .55 else W0 if u < .8 else W1
                if stripe and .38 < k < .62: col = RED if u < .6 else REDD
                if y == y1 - 1: col = W1
                q.set(x, y, col)
        q.outline(INK); p.paste(q, 0, 0)
    sail(21, 45, 12, 30, 5); sail(19, 47, 32, 48, 5, True); sail(52, 72, 20, 46, 5)
    for x, y, w in ((19, 10, 29), (17, 30, 32), (50, 18, 24)): beam(p, x, y, w, 2)
    # 船头三角帆
    q = Px(W, H); q.poly([(74, 26), (90, 50), (74, 48)], lambda x, y: '#FFF9EC' if x < 80 else W1); q.outline(INK); p.paste(q, 0, 0)
    # 小旗
    q = Px(W, H); q.rect(36, 3, 9, 5, ORG); q.rect(36, 3, 9, 1, ORGL); q.set(44, 5, None); q.rect(42, 7, 3, 1, ORGD); q.outline(INK); p.paste(q, 0, 0)
    # 尾舱
    q = Px(W, H); q.rect(5, 42, 18, 12, WOOD); q.rect(5, 42, 18, 1, WOODL); q.rect(3, 39, 22, 3, RED); q.rect(3, 39, 22, 1, '#EE7A62'); q.rect(8, 46, 5, 5, '#FFD96B'); q.rect(15, 46, 5, 5, '#FFD96B'); q.set(8, 46, '#FFFBE0'); q.set(15, 46, '#FFFBE0'); q.rect(10, 46, 1, 5, WOODDD); q.rect(17, 46, 1, 5, WOODDD); q.outline(INK); p.paste(q, 0, 0)
    # 船身
    def top(x): u = (x - 45) / 42; return 53 - (7 * max(0, u) ** 2.2 + 3 * max(0, -u) ** 2)
    q = Px(W, H)
    for x in range(3, 90):
        t = int(round(top(x))); bot = 70 - max(0, int(((x - 70) / 20) ** 2 * 15)) if x > 70 else 70 - max(0, int(((10 - x) / 8) ** 2 * 9)) if x < 10 else 70
        for y in range(t, bot):
            d = y - t; c = CREAM if d == 0 else CREAMD if d == 1 else GOLDD if d == 2 else WOOD if d < 7 else WOODD if d < 13 else WOODDD
            if d in (6, 10) : c = WOODDD if d == 10 else WOODD
            if 3 <= d < 6: c = RED if x < 60 else REDD
            q.set(x, y, c)
    q.outline(INK); p.paste(q, 0, 0)
    for x in (28, 40, 52, 64): q = Px(W, H); q.ell(x + .5, 62, 2.4, 2.4, '#FFD96B', lambda u, v: '#FFFBE0' if u + v < -.3 else '#FFD96B'); q.outline(INK); p.paste(q, 0, 0)
    # 栏杆
    for x in range(26, 74, 5): p.rect(x, int(top(x)) - 4, 1, 4, WOODD)
    for x in range(25, 76): p.set(x, int(round(top(x))) - 5, WOODL)
    # 船头金星
    q = Px(W, H); q.ell(87, 41, 2.6, 2.6, GOLD, lambda u, v: GOLDL if u + v < 0 else GOLD); q.outline(INK); p.paste(q, 0, 0)
    return p, cx, b, [80, 10], None
