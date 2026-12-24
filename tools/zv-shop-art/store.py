"""无人小店的门面：深酒红的墙、金边、丝绒雨棚、两扇橱窗，中间是投币的柜台。没有人看店。
   画法和 zv-party-art 一样：左上打光，深色描边。"""
from common import *
WINE = ['#A8455A', '#8A2F48', '#6E2239', '#551A2E', '#3E1324']        # 墙、丝绒
PLUM = ['#7C5A8C', '#5E4270', '#493257', '#372543', '#291B33']        # 屋顶
LIT = ['#FFF6CF', '#FFE7A0', '#FFD27A', '#F0AE5A']                    # 橱窗里的灯
IVORY = ['#FFFDF4', '#F6EBD6', '#DECBAF', '#B79E84']
SNOW = ['#FFFFFF', '#E3EEFF', '#B9CDEE']
W, H = 74, 84; CX = 37; BASE = 79

def arch(p, x, y, w, h, c, r=4):
    """上头是圆的框"""
    for j in range(h):
        k = 0 if j >= r else int(round(r - math.sqrt(max(0, r * r - (r - j - .5) ** 2))))
        p.rect(x + k, y + j, w - 2 * k, 1, c)
def window(p, x, y, w, h):
    arch(p, x, y, w, h, GOLD[4], 6); arch(p, x + 1, y + 1, w - 2, h - 2, GOLD[2], 5); arch(p, x + 2, y + 2, w - 4, h - 4, INK, 4)
    for j in range(h - 6):
        r = 3; k = 0 if j >= r else r - j - (j > 0)
        p.rect(x + 3 + k, y + 3 + j, w - 6 - 2 * k, 1, PLUM[min(4, 2 + j * 3 // (h - 6))])
    # 顶上一盏小灯照下来，两边挂着丝绒帘子
    for j in range(h - 9):
        k = min(3, 1 + j // 4)
        for i in range(-k, k + 1): p.set(x + w // 2 + i, y + 3 + j, mix(LIT[2], PLUM[1], .35 + .4 * abs(i) / 3))
    for j in range(h - 8):
        n = 3 if j < 3 else 2 if j < 6 else 1
        for i in range(n):
            p.set(x + 3 + i, y + 5 + j, WINE[1 + (i & 1)]); p.set(x + w - 4 - i, y + 5 + j, WINE[2 + (i & 1)])
    p.rect(x + 3, y + h - 6, w - 6, 3, WINE[1]); p.rect(x + 3, y + h - 6, w - 6, 1, WINE[0]); p.rect(x + 3, y + h - 4, w - 6, 1, WINE[3])
    p.set(x + 1, y + 6, GOLD[0]); p.set(x + 1, y + 7, GOLD[1])
def sword(p, x, y):
    for i in range(8): p.set(x, y + i, '#FFFFFF' if i < 5 else '#DCE8F4'); p.set(x + 1, y + i, '#9FB4C8')
    p.set(x, y - 1, '#FFFFFF'); p.rect(x - 1, y + 8, 4, 1, GOLD[3]); p.rect(x, y + 9, 2, 1, WINE[2])
def gem(p, x, y, c=('#E8FFFF', '#8FE3F0', '#4FB0D0', '#2F7FA8')):
    for j, r in enumerate(('.wccd.', 'wwccdd', '.wccd.', '..cd..')):
        for i, ch in enumerate(r):
            if ch != '.': p.set(x + i, y + j, {'w': c[0], 'c': c[1], 'd': c[2]}[ch])
def crown(p, x, y, w=11):
    rows = ('y....y....y', 'yy..yyy..yo', 'yyyyyyyyyoo', 'ywyrywyryyo', 'ooooooooooo')
    m = {'y': GOLD[2], 'w': GOLD[0], 'o': GOLD[4], 'r': '#D9483B'}
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            if ch in m: p.set(x + i, y + j, m[ch])
def shop(snow=False):
    p = Px(W, H)
    # 台阶：白石、金边
    p.rect(5, BASE - 4, 64, 4, IVORY[1]); p.rect(5, BASE - 4, 64, 1, IVORY[0]); p.rect(5, BASE - 1, 64, 1, IVORY[3]); p.rect(58, BASE - 3, 11, 2, IVORY[2])
    # 墙
    top = 36
    p.rect(8, top, 58, BASE - 4 - top, WINE[2]); p.rect(8, top, 2, BASE - 4 - top, WINE[1]); p.rect(63, top, 3, BASE - 4 - top, WINE[3])
    p.rect(8, BASE - 11, 58, 7, WINE[3]); p.rect(8, BASE - 11, 58, 1, GOLD[3]); p.rect(8, BASE - 5, 58, 1, WINE[4])
    for x in (12, 20, 49, 57): p.rect(x, BASE - 9, 6, 3, WINE[2]); p.rect(x, BASE - 9, 6, 1, WINE[1])
    # 金柱子
    for x in (8, 26, 45, 63):
        p.rect(x, top + 6, 3, BASE - 4 - top - 6, GOLD[3]); p.rect(x, top + 6, 1, BASE - 4 - top - 6, GOLD[1]); p.rect(x + 2, top + 6, 1, BASE - 4 - top - 6, GOLD[5])
        p.rect(x - 1, BASE - 6, 5, 2, GOLD[4]); p.rect(x - 1, BASE - 6, 4, 1, GOLD[2])
    # 橱窗
    window(p, 11, 45, 15, 24); window(p, 48, 45, 15, 24)
    sword(p, 18, 51)
    gem(p, 53, 57); p.set(54, 55, '#FFFFFF'); p.set(59, 53, '#FFFFFF'); p.rect(54, 61, 3, 1, GOLD[4]); p.rect(52, 62, 7, 1, GOLD[2])
    # 中间：投币柜台。上头一块黑屏亮着金币，一道投币口，底下一个出货的小斗
    p.rect(29, 44, 16, 31, GOLD[4]); p.rect(29, 44, 15, 1, GOLD[0]); p.rect(29, 44, 1, 31, GOLD[1]); p.rect(30, 45, 14, 29, GOLD[2]); p.rect(43, 45, 1, 29, GOLD[3])
    p.rect(32, 47, 10, 9, INK); p.rect(33, 48, 8, 7, '#3B2A4A'); p.ell(37, 51.5, 3, 3, GOLD[2], lambda u, v: GOLD[1] if u + v < -.4 else GOLD[2] if u + v < .7 else GOLD[4]); p.rect(36, 50, 1, 3, GOLD[5])
    p.rect(33, 59, 8, 3, GOLD[4]); p.rect(33, 59, 8, 1, GOLD[0]); p.rect(34, 60, 6, 1, INK)                    # 投币口
    p.set(42, 59, '#E6FBD6'); p.set(42, 60, '#7CC576'); p.set(42, 62, '#F58A6E')
    p.rect(32, 65, 10, 7, INK); p.rect(33, 66, 8, 5, WINE[4]); p.rect(33, 66, 8, 2, WINE[2]); p.rect(33, 70, 8, 1, WINE[1])
    # 丝绒雨棚：一瓣一瓣往下垂，金流苏
    n = 8; x0, wd = 3, 68
    for i in range(n):
        a = x0 + i * wd / n; b = a + wd / n
        for x in range(int(a), int(b)):
            u = (x + .5 - a) / (b - a); low = int(round(10 + 3.2 * math.sin(math.pi * u)))
            for j in range(low):
                pal = WINE if i % 2 == 0 else ['#FFF4DC', '#F3DDB6', '#DDBB8C', '#B98F63', '#9A7350']
                c = pal[1] if u < .3 else pal[2] if u > .72 else pal[1 if i % 2 else 1]
                if u < .16: c = pal[0]
                if j < 2: c = pal[2]
                p.set(x, 34 + j, c)
            p.set(x, 34 + low, GOLD[2] if x & 1 else GOLD[4]); 
            if x & 1: p.set(x, 35 + low, GOLD[3])
    p.rect(3, 32, 68, 3, GOLD[3]); p.rect(3, 32, 68, 1, GOLD[0]); p.rect(3, 34, 68, 1, GOLD[5])
    # 屋顶：往里收的一圈紫瓦，两道金线
    for y in range(17, 32):
        k = (31 - y) * .42 + (1.5 if y < 20 else 0); a, b = int(round(5 + k)), int(round(69 - k)); row = (y - 17) % 4
        for x in range(a, b):
            c = PLUM[1] if x < CX else PLUM[2]
            if row == 3: c = PLUM[3]
            elif (x + (y - 17) // 4 * 3) % 7 == 0: c = PLUM[2] if x < CX else PLUM[3]
            elif row == 0: c = PLUM[0] if x < CX else PLUM[1]
            p.set(x, y, c)
    p.rect(11, 15, 52, 3, GOLD[3]); p.rect(11, 15, 52, 1, GOLD[1]); p.rect(11, 17, 52, 1, GOLD[5])
    for x in (11, 61): p.rect(x, 11, 2, 4, GOLD[3]); p.set(x, 11, GOLD[0]); p.set(x, 12, GOLD[1])
    # 正中一块圆顶大牌子：象牙白底，皇冠
    arch(p, 23, 9, 28, 23, GOLD[4], 9); arch(p, 24, 10, 26, 22, GOLD[2], 8); arch(p, 26, 12, 22, 20, IVORY[2], 6); arch(p, 26, 12, 21, 19, IVORY[1], 6)
    p.rect(24, 17, 1, 13, GOLD[0]); p.rect(49, 18, 1, 13, GOLD[4])
    crown(p, 31, 16)
    for i, x in enumerate((31, 35, 39)): p.ell(x + 1.5, 26, 2, 2, GOLD[2], lambda u, v: GOLD[1] if u + v < -.3 else GOLD[3] if u + v < .6 else GOLD[5])
    # 尖上一颗宝石
    p.rect(35, 6, 4, 3, GOLD[3]); p.rect(35, 6, 4, 1, GOLD[1]); gem(p, 34, 2, ('#FFE3EC', '#FF8FB0', '#D9486E', '#8A2F48'))
    if snow:                                       # 雪积在朝上的边上：牌子顶、屋脊、雨棚上沿、台阶
        def cap(xs, y, seed=0):
            for x in xs:
                d = 1 + ((x * 7 + seed) % 5 < 2) + ((x * 3 + seed) % 11 == 0)
                for j in range(d): p.set(x, y + j, SNOW[0] if j < d - 1 or d == 1 else SNOW[1])
                p.set(x, y - 1, SNOW[0])
        cap(range(11, 23), 15, 1); cap(range(51, 63), 15, 4); cap(range(3, 71), 32, 2)
        for x in range(23, 51):
            y = next(j for j in range(8, 30) if p.on(x, j)) if not 35 <= x <= 38 else None
            if y: p.set(x, y, SNOW[0]); p.set(x, y - 1, SNOW[0]); p.set(x, y + 1, SNOW[1] if x < CX else SNOW[2])
        cap(range(5, 12), BASE - 4, 3); cap(range(61, 69), BASE - 4, 5)
    q = Px(W + 2, H + 2); q.paste(p, 1, 1); q.outline(INK)
    for x in range(6, 70):
        for j in (0, 1):
            if not q.on(x, BASE + 2 + j): q.set(x, BASE + 2 + j, SH if j == 0 else (43, 34, 40, 40))
    return q
def carpet(snow=False):
    """门口的红地毯，金边，前头一排流苏（贴地）"""
    p = Px(24, 27)
    p.rect(1, 0, 22, 25, GOLD[4]); p.rect(1, 0, 21, 25, GOLD[2]); p.rect(3, 0, 18, 23, '#A8263A'); p.rect(3, 0, 18, 1, '#6E1A2C')
    for y in range(1, 23):
        for x in range(3, 21):
            if (x + y) % 6 == 0 and (x - y) % 6 == 0: p.set(x, y, '#D9483B')
            elif x in (3, 20): p.set(x, y, '#7C1D30')
    for x in range(1, 23, 2): p.set(x, 25, GOLD[1]); p.set(x, 26, GOLD[4])
    if snow:
        for x, y, w in ((1, 24, 5), (16, 24, 7), (3, 8, 3), (18, 15, 4), (6, 23, 3)): p.rect(x, y, w, 1, SNOW[1]); p.rect(x + 1, y - 1, max(1, w - 2), 1, SNOW[0])
    q = Px(26, 29); q.paste(p, 1, 0)
    return q
def rope(snow=False):
    """两根金柱子，中间垂一条丝绒绳"""
    p = Px(22, 19)
    def post(x):
        p.rect(x, 4, 2, 11, GOLD[3]); p.rect(x, 4, 1, 11, GOLD[1]); p.rect(x - 1, 14, 4, 2, GOLD[4]); p.rect(x - 1, 14, 4, 1, GOLD[2]); p.ell(x + 1, 2.4, 2, 2, GOLD[2], lambda u, v: GOLD[0] if u + v < -.4 else GOLD[2] if u + v < .6 else GOLD[4])
        if snow: p.rect(x - 1, 0, 4, 1, SNOW[0]); p.set(x, 1, SNOW[1])
    for x in range(5, 17):
        y = 6 + 4 * math.sin(math.pi * (x - 4) / 13); p.set(x, y, WINE[0]); p.set(x, y + 1, WINE[2])
    post(3); post(17)
    q = Px(24, 21); q.paste(p, 1, 1); q.outline(INK); return q
