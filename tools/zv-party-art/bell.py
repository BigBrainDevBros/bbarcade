"""镇中心的钟：石台、两根木柱、一道横梁、蓝瓦小顶，中间挂一口铜钟。架子和钟分开画，钟才摆得动。"""
from common import *
W, H = 44, 52; CX = 22; PIVOT = (22, 20)
def frame():
    p = Px(W, H)
    # 石台：上面一层窄一点，左边亮右边暗
    p.rect(8, 42, 28, 3, STONE[1]); p.rect(8, 42, 28, 1, STONE[0]); p.rect(31, 43, 5, 2, STONE[2])
    p.rect(5, 45, 34, 4, STONE[1]); p.rect(5, 45, 34, 1, STONE[0]); p.rect(33, 46, 6, 3, STONE[2]); p.rect(5, 48, 34, 1, STONE[3])
    for x in (13, 23, 31): p.rect(x, 46, 1, 2, STONE[3])
    for x in (18, 27): p.rect(x, 43, 1, 2, STONE[2])
    # 柱子：四格宽，亮、中、中、暗
    for x0 in (9, 31):
        for y in range(16, 42):
            for i, c in enumerate((WOOD[1], WOOD[2], WOOD[2], WOOD[3])): p.set(x0 + i, y, c)
        p.set(x0 + 1, 24, WOOD[3]); p.set(x0 + 2, 25, WOOD[3]); p.set(x0 + 1, 34, WOOD[3]); p.set(x0, 30, WOOD[0]); p.set(x0, 20, WOOD[0])
        # 铁箍
        p.rect(x0, 38, 4, 2, '#667085'); p.rect(x0, 38, 2, 1, '#C9D2DE'); p.rect(x0 + 3, 38, 1, 2, '#3A3F4B')
    # 斜撑
    for i in range(5):
        for k in range(2): p.set(13 + i + k * 0, 24 - i - k, WOOD[1] if k else WOOD[3]); p.set(30 - i, 24 - i - k, WOOD[2] if k else WOOD[4])
    # 横梁
    p.rect(6, 15, 32, 4, WOOD[2]); p.rect(6, 15, 32, 1, WOOD[0]); p.rect(6, 16, 32, 1, WOOD[1]); p.rect(6, 18, 32, 1, WOOD[3]); p.rect(35, 16, 3, 3, WOOD[3])
    p.set(12, 17, WOOD[3]); p.set(26, 17, WOOD[3]); p.set(27, 17, WOOD[3])
    # 吊环
    p.rect(20, 18, 4, 2, '#667085'); p.set(20, 18, '#C9D2DE')
    # 顶：两坡蓝瓦，檐角往外翘一格
    for y in range(4, 15):
        half = 3 + (y - 4) * 1.55
        for x in range(W):
            d = x + .5 - CX
            if abs(d) <= half:
                left = d < 0; row = (y - 4) % 4
                c = BLUE[2] if left else BLUE[3]
                if row == 3: c = BLUE[3] if left else BLUE[4]
                elif row == 0 and left: c = BLUE[1]
                elif row in (1, 2) and int(x + (y - 4) // 4 * 3) % 6 == 0: c = BLUE[3] if left else BLUE[4]
                p.set(x, y, c)
    p.rect(2, 13, 40, 2, BLUE[2]); p.rect(2, 13, 20, 1, BLUE[1]); p.rect(22, 13, 20, 2, BLUE[3]); p.rect(2, 14, 20, 1, BLUE[3])
    # 顶尖的金球
    p.rect(21, 0, 2, 1, GOLD[1]); p.rect(20, 1, 4, 2, GOLD[2]); p.set(20, 1, GOLD[0]); p.set(23, 2, GOLD[4]); p.rect(21, 3, 2, 1, GOLD[4])
    q = Px(W + 2, H + 3); q.paste(p, 1, 1); q.outline(INK)
    for x in range(5, 42): 
        if not q.on(x, H - 1): q.set(x, H - 1, SH[:3], 89)
    return q                       # 锚点：中间、台底
def bell(deg, clap):
    """钟绕吊环转 deg 度；钟舌慢半拍，转 clap 度"""
    P = 21; p = Px(43, 34); px0, py0 = P, 1
    a = math.radians(deg); ca, sa = math.cos(a), math.sin(a)
    def loc(x, y): dx = x - px0 - .0; dy = y - py0; return dx * ca + dy * sa, -dx * sa + dy * ca
    prof = [(0, 1.6), (1.6, 3.4), (3, 5.0), (5, 5.9), (9, 6.6), (12, 7.6), (14.5, 9.2), (16.6, 10.4), (18, 10.4)]
    def half(v):
        for (y0, w0), (y1, w1) in zip(prof, prof[1:]):
            if y0 <= v <= y1: return w0 + (w1 - w0) * (v - y0) / (y1 - y0)
        return 0
    # 钟舌先画（在后面）
    c = math.radians(clap); tx = px0 - math.sin(c) * 20.2; ty = py0 + math.cos(c) * 20.2
    p.ell(tx, ty, 2.7, 2.7, GOLD[4], lambda u, v: GOLD[3] if u + v < -.3 else GOLD[5])
    def col(x, y):
        u, v = loc(x, y); h = half(v)
        if v < 0 or v > 18 or abs(u) > h: return None
        k = u / max(h, 1)
        if v > 15.6: return [GOLD[1], GOLD[2], GOLD[3], GOLD[4], GOLD[5]][max(0, min(4, int((k + 1) * 2.5)))]
        if 13.6 < v <= 14.7: return GOLD[5] if k > .1 else GOLD[4]
        if 5.6 < v <= 6.5: return GOLD[4] if k < .3 else GOLD[5]
        if -.66 < k < -.36 and 2.5 < v < 13: return GOLD[0]
        return GOLD[2] if k < -.05 else GOLD[2] if k < .15 and v < 11 else GOLD[3] if k < .55 else GOLD[4]
    p.fill(col)
    q = Px(45, 36); q.paste(p, 1, 1); q.outline(INK)
    return q, dict(ax=px0 + 1, ay=py0 + 1)
def swings():
    """b0 静着，1 2 往右 3 4 往左"""
    out = {}
    for n, d, c in (('b0', 0, 0), ('b1', -13, 4), ('b2', -27, -12), ('b3', 13, -4), ('b4', 27, 12)):
        p, m = bell(d, c); q, t = trim(p, m['ax'], m['ay']); out['bell_' + n] = (q, t)
    return out
def snowcap():
    """圣诞那阵子顶上的雪（别的房子的雪是运行时盖的，这张图不走那条路）"""
    p = Px(W + 2, 20)
    for y in range(3, 12):
        half = 3 + (y - 4) * 1.55
        for x in range(W):
            d = x + .5 - CX
            if abs(d) > half or half < 1: continue
            edge = abs(d) > half - 3.2 - (x * 7 % 3)
            if (y < 7 + (x * 5 % 3)) or edge: p.set(x + 1, y + 1, '#FFFFFF' if d < 2 else '#D8E6F2')
    for x in range(2, 42):
        if (x * 5) % 7 < 5: p.set(x + 1, 13, '#FFFFFF' if x < 26 else '#D8E6F2')
        if (x * 5) % 7 in (1, 2): p.set(x + 1, 14, '#D8E6F2')
    for y in range(20):          # 金球露出来
        for x in range(19, 27):
            if y < 5: p.set(x, y, None)
    return p
