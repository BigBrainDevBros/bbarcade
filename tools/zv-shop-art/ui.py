"""界面里的：图标、展示台、大门票。"""
from common import *
from store import WINE, crown, gem, SNOW, IVORY
import toll
def ic_ticket():
    p = Px(16, 16); toll.ticket(p, 1, 3, 14, 9); toll.leaf(p, 3, 5); return p.outline(INK)
def ic_crown():
    p = Px(16, 16); crown(p, 2, 5); 
    for x in (2, 7, 12): p.set(x, 4, '#FF8FB0')
    return p.outline(INK)
def ic_down():
    """价钱掉下来了：一枚铜板，一个朝下的箭头"""
    p = Px(9, 9)
    for j, r in enumerate(('..rrR..', '..rrR..', '..rrR..', 'rrrrrRR', '.rrrRR.', '..rRR..', '...R...')):
        for i, ch in enumerate(r):
            if ch != '.': p.set(i + 1, j + 1, RED[0] if ch == 'r' else RED[1])
    return p.outline(INK)
def stage():
    """丝绒帘子前一座小展台，顶上一束光。东西的大图放在台子上"""
    W, H = 112, 84; p = Px(W, H)
    for x in range(W):
        f = math.sin(x * .62) + .5 * math.sin(x * 1.37 + 1)
        c = WINE[1] if f > .75 else WINE[2] if f > -.2 else WINE[3]
        for y in range(H): p.set(x, y, c)
    for y in range(0, 70):                                          # 光
        half = 9 + y * .42
        for x in range(W):
            d = abs(x + .5 - W / 2)
            if d < half and not (d > half - 3 and (x + y) & 1): c = p.get(x, y); p.p[x, y] = tuple(mix(c, '#FFE7A0', .30 if d < half * .6 else .17)[:3]) + (255,)
    for i in range(8):                                              # 上头一排垂帘，金流苏
        a = i * W / 8; b = a + W / 8
        for x in range(int(a), int(b)):
            u = (x + .5 - a) / (b - a); low = int(round(7 + 5 * math.sin(math.pi * u)))
            for j in range(low): p.set(x, j, WINE[0] if u < .2 else WINE[1] if u < .6 else WINE[2])
            p.set(x, low, GOLD[1] if x & 1 else GOLD[3]); 
            if x & 1: p.set(x, low + 1, GOLD[3])
    p.rect(0, 0, W, 2, GOLD[3]); p.rect(0, 0, W, 1, GOLD[1])
    for y in range(70, H):                                          # 地
        for x in range(W): p.set(x, y, WINE[4] if (y - 70) % 5 else WINE[3])
    p.rect(0, 70, W, 1, GOLD[4])
    def disc(cy, rx, ry, h, top, side, edge):
        for x in range(int(56 - rx), int(56 + rx)):
            u = (x + .5 - 56) / rx; d = ry * math.sqrt(max(0, 1 - u * u))
            for y in range(int(round(cy)), int(round(cy + d + h))): p.set(x, y, side[0] if u < -.35 else side[1] if u < .4 else side[2])
            for y in range(int(round(cy - d)), int(round(cy + d))): p.set(x, y, top)
            p.set(x, round(cy + d), edge)
    disc(70, 30, 6, 6, IVORY[1], IVORY[1:], GOLD[2]); disc(64, 22, 4.6, 5, WINE[0], (WINE[1], WINE[2], WINE[3]), GOLD[2])
    return p
def frame():
    """展台外头的金框（九宫格用，角上有花）"""
    p = Px(24, 24)
    p.rect(0, 0, 24, 24, INK); p.rect(1, 1, 22, 22, GOLD[3]); p.rect(1, 1, 22, 1, GOLD[0]); p.rect(1, 1, 1, 22, GOLD[1]); p.rect(1, 22, 22, 1, GOLD[5]); p.rect(22, 1, 1, 22, GOLD[4]); p.rect(3, 3, 18, 18, GOLD[5]); p.rect(4, 4, 16, 16, None)
    for x in (1, 19):
        for y in (1, 19): p.rect(x, y, 4, 4, GOLD[2]); p.set(x, y, GOLD[0]); p.set(x + 1, y + 1, GOLD[0]); p.set(x + 2, y + 2, GOLD[5]); p.set(x + 3, y + 3, GOLD[5])
    for x in (0, 23):
        for y in (0, 23): p.set(x, y, None)
    return p
def big_ticket():
    """大门票：左边画着野外的牌坊和树，右边是撕下来的副券"""
    W, H = 120, 58; p = Px(W, H)
    p.rect(0, 0, W, H, '#F6E3B4'); p.rect(2, 2, W - 4, H - 4, GOLD[4]); p.rect(3, 3, W - 6, H - 6, '#FFF4D6')
    # 小画
    sx, sy, sw, sh = 6, 6, 74, H - 12
    p.rect(sx, sy, sw, sh, '#8CCBEE'); p.rect(sx, sy + 12, sw, 10, '#BFE3F4')
    for i, (x, h, c) in enumerate(((6, 16, '#8FB6D8'), (26, 22, '#7FA6CC'), (48, 18, '#8FB6D8'), (66, 13, '#7FA6CC'))):
        for j in range(h): p.rect(max(sx, sx + x - j), sy + 26 - h + j, min(sx + sw, sx + x + j + 1) - max(sx, sx + x - j), 1, '#FFFFFF' if j < h * .3 else c)
    p.rect(sx, sy + 24, sw, sh - 24, GREEN[4]); p.rect(sx, sy + 24, sw, 2, GREEN[3])
    for j in range(sh - 26): k = 5 + j * .9; p.rect(sx + 37 - k, sy + 26 + j, 2 * k, 1, '#C9A06E' if j % 5 else '#B58B5C')
    def pine(x, y, k):
        for t in range(3):
            for j in range(k): p.rect(x - j * .8, y - (3 - t) * k * .8 + j, max(1, j * 1.6), 1, GREEN[5] if j < k - 1 else GREEN[6])
        p.rect(x - 1, y, 2, 3, WOOD[3])
    for x, y, k in ((10, 27, 6), (20, 30, 8), (56, 30, 8), (67, 27, 6), (5, 40, 10), (71, 41, 10)): pine(sx + x, sy + y, k)
    for x in (26, 46): p.rect(sx + x, sy + 11, 4, 25, toll.POST[1]); p.rect(sx + x, sy + 11, 1, 25, toll.POST[0]); p.rect(sx + x + 3, sy + 11, 1, 25, toll.POST[3])
    p.rect(sx + 22, sy + 14, 32, 3, toll.POST[2]); p.rect(sx + 22, sy + 14, 32, 1, toll.POST[0])
    for j in range(5): p.rect(sx + 21 - j // 2, sy + 6 + j, 34 + j // 2 * 2, 1, toll.ROOF[(0, 1, 2, 1, 3)[j]])
    for y in range(H):                                              # 画出格子的树枝擦掉
        for x in range(W):
            if not (sx <= x < sx + sw and sy <= y < sy + sh) and x < 84: p.set(x, y, '#F6E3B4' if x < 2 or y < 2 or y >= H - 2 else GOLD[4] if x < 3 or y < 3 or y >= H - 3 else '#FFF4D6')
    p.rect(sx - 1, sy - 1, sw + 2, 1, GOLD[5]); p.rect(sx - 1, sy + sh, sw + 2, 1, GOLD[2]); p.rect(sx - 1, sy, 1, sh, GOLD[5]); p.rect(sx + sw, sy, 1, sh, GOLD[2])
    # 虚线、缺口
    for y in range(4, H - 4, 4): p.rect(85, y, 1, 2, GOLD[4])
    for cy in (0, H):
        for y in range(H):
            for x in range(78, 94):
                if math.hypot(x + .5 - 85.5, y + .5 - cy) < 5: p.set(x, y, None)
    for x in (0, W):
        for y in range(H):
            for i in range(-6, 6):
                if 0 <= x + i < W and math.hypot(i + .5, y + .5 - H / 2) < 4.5: p.set(x + i, y, None)
    q = Px(W + 2, H + 2); q.paste(p, 1, 1); q.outline(INK); return q
def stamp():
    """盖在票上的红章：一个对勾"""
    p = Px(30, 30)
    for y in range(30):
        for x in range(30):
            d = math.hypot(x + .5 - 15, y + .5 - 15)
            if 11.6 < d < 14.2 or 9.2 < d < 10.2: p.set(x, y, '#D9483B', 235)
    for i in range(4): p.rect(9 + i, 15 + i, 2, 3, '#D9483B')
    for i in range(8): p.rect(13 + i, 18 - i, 2, 3, '#D9483B')
    return p
