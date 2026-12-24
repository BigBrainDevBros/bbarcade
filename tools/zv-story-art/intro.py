"""开头剧情：三个镜头的布景和电车。都按 1 像素 = 1 格画，界面里整数倍放大。"""
from common import *

# ============================================================ 镜头一：雪夜的山谷
def sky(w=720, h=210):
    p = Px(w, h)
    for y in range(h):
        for x in range(w): p.p[x, y] = rgb(ramp(SKY, (y / h) ** 1.25, x, y, .8))
    r = random.Random(7)
    for _ in range(150):
        x = r.randrange(w); y = int(r.random() ** 1.5 * h * .72); c = r.choice(('#FFFFFF', '#BFD3F5', '#8FA6D6', '#8FA6D6', '#FFF0C8'))
        p.set(x, y, c)
        if r.random() < .07:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)): p.set(x + dx, y + dy, '#5F78B4')
    return p
def moon(r=37):
    p = Px(r * 2 + 2, r * 2 + 2); c = r + 1
    def f(x, y):
        u = (x - c) / r; v = (y - c) / r; d = math.hypot(u, v)
        if d > 1: return None
        k = .5 + (u * .6 + v * .5) * .55 + (0.25 if d > .93 else 0)
        for a, b, q in ((-.35, -.3, .2), (.25, .15, .27), (-.15, .45, .15), (.5, -.35, .12), (-.6, .15, .1)):
            if math.hypot(u - a, v - b) < q: k += .22
        return ramp(['#FFFDF0', '#FFF3D0', '#F6E3B8', '#E2CDA8'], max(0, min(1, k)), x, y, .5)
    p.fill(f); return p
def ridge(w, h, base, amp, seed, f1, f2):
    r = random.Random(seed); ph = [r.random() * 9 for _ in range(4)]
    return [base - amp * (.55 * math.sin(x * f1 + ph[0]) + .3 * math.sin(x * f2 + ph[1]) + .15 * math.sin(x * f2 * 2.7 + ph[2])) for x in range(w)]
def far(w=760, h=84):
    """远山：蓝的，山尖有雪，山脚化进雾里"""
    p = Px(w, h)
    for seed, base, amp, f1, f2, pal in ((3, 34, 22, .021, .063, ('#5A6CA0', '#4A5C92', '#C2D0EA', '#94A8D2')), (11, 52, 17, .027, .071, ('#44568A', '#374879', '#A8BADF', '#7D92C2'))):
        top = ridge(w, h, base, amp, seed, f1, f2)
        for x in range(w):
            t = top[x]; slope = top[min(w - 1, x + 3)] - top[max(0, x - 3)]
            for y in range(max(0, int(t)), h):
                d = y - t; lit = slope < 0
                cap = d < 9 + 4 * math.sin(x * .5) + 2 * math.sin(x * 1.3) and t < base + 3
                c = (pal[2] if lit else pal[3]) if cap else pal[0] if (lit and th(x, y) > .4) else pal[1]
                v = (y - (h - 34)) / 34
                if v > 0 and v > th(x, y): c = '#7F8DBE' if seed == 3 else '#6C7DB2'
                p.set(x, y, c)
    return p
def pine(h, k=0, snow=True, pal=PINE):
    """一棵松树，雪压在枝上；k 换个样子"""
    w = int(h * .56) | 1; p = Px(w + 2, h + 1); c = w // 2 + 1; r = random.Random(h * 7 + k)
    p.rect(c - max(1, h // 26), h - h // 9, max(1, h // 13), h // 9 + 1, '#2B2030')
    n = max(3, h // 12); y0 = 0
    for i in range(n):
        y1 = int((h - h // 10) * (i + 1.0) / n); yy0 = max(0, int(y0 - h * .035 * i)); half1 = w / 2 * (.34 + .66 * (i + 1) / n)
        for y in range(yy0, y1 + 1):
            half = half1 * ((y - yy0 + 1) / (y1 - yy0 + 1)) ** .85
            for x in range(int(c - half), int(c + half) + 1):
                u = (x - c) / max(1, half); j = 1 if u < -.25 else 2 if u < .3 else 3
                if (x * 5 + y * 3 + k) % 7 == 0: j = min(4, j + 1)
                if y > y1 - 2 and (x + i) % 3 == 0: continue
                p.set(x, y, pal[j])
            if snow:
                s = (y - yy0) / max(1, y1 - yy0)
                for x in range(int(c - half), int(c + half * .5) + 1):
                    if s < .5 - abs(x - c) / (half1 * 2.6) + (x * 7 % 5) * .03: p.set(x, y, SNOW[1] if x < c else SNOW[3])
        y0 = y1
    return p
def little_house(w, h, lit, k):
    """山谷里的小房子：屋顶一层雪，亮着灯的没几家"""
    p = Px(w + 6, h + 12); wall = ['#3B4A7C', '#2E3B68'][k % 2]; X = 3; Y = p.h - h
    p.rect(X, Y, w, h, wall); p.rect(X + w - 3, Y, 3, h, '#232E56')
    rh = 8
    for i in range(rh):
        a = X - 2 + i * .55; b = X + w + 2 - i * .55
        for x in range(int(a), int(b)): p.set(x, Y - i, SNOW[2] if x < X + w * .62 else SNOW[4])
    p.rect(X - 2, Y, w + 4, 1, SNOW[3]); p.rect(X - 1, Y + 1, w + 2, 1, '#1C2648')
    if k % 3 == 0: p.rect(X + w - 7, Y - rh - 2, 3, 5, '#2E3B68'); p.rect(X + w - 7, Y - rh - 3, 3, 1, SNOW[1])
    for x in range(X + 3, X + w - 4, 7):
        on = lit and x == X + 3
        p.rect(x, Y + 4, 3, 4, WARM[2] if on else '#222C54')
        if on: p.set(x, Y + 4, WARM[0]); p.rect(x, Y + 8, 3, 1, WARM[4])
    return p
def pavilion():
    """广场上的钟：黑黑的一座小亭子，钟一动不动，落满了雪。背后是月亮"""
    w, h = 62, 74; p = Px(w, h); c = 31; d1, d2, d3 = '#1A2145', '#121734', '#2C3868'
    p.rect(6, 66, 50, 8, d2); p.rect(10, 60, 42, 6, d1); p.rect(6, 66, 50, 1, SNOW[2]); p.rect(10, 60, 42, 1, SNOW[3])
    for x in (13, 44):
        p.rect(x, 26, 5, 34, d2); p.rect(x, 26, 1, 34, d3)
    for i in range(6):
        p.rect(18 + i, 31 - i, 2, 2, d2); p.rect(42 - i, 31 - i, 2, 2, d2)
    p.rect(8, 23, 46, 4, d2); p.rect(8, 23, 46, 1, d3)
    for y in range(4, 24):
        half = 2.5 + ((y - 4) / 19) ** 1.18 * 27
        for x in range(int(c - half), int(c + half) + 1):
            u = (x + .5 - c) / half; e = half - abs(x + .5 - c)
            snow = y < 17 + 3 * math.sin(x * .7) or e < 2
            p.set(x, y, (SNOW[1] if u < -.15 else SNOW[2] if u < .35 else SNOW[4]) if snow else (d1 if u < .2 else d2))
    p.rect(3, 23, 56, 1, SNOW[2]); 
    for x in range(4, 58):
        if (x * 7) % 11 < 4: p.set(x, 24, SNOW[2]); 
        if (x * 7) % 11 == 1: p.set(x, 25, SNOW[3])
    p.rect(c - 1, 0, 2, 4, d2); p.set(c - 1, 0, SNOW[1])
    # 钟：吊着，暗的
    p.rect(c - 1, 27, 2, 4, d2)
    for y in range(30, 51):
        t = (y - 30) / 20; half = 4 + 5 * t ** .8 + (3.5 * max(0, t - .72) / .28)
        for x in range(int(c - half), int(c + half) + 1):
            u = (x + .5 - c) / half; p.set(x, y, '#3E4C80' if -.75 < u < -.45 and y > 32 else '#232C58' if u < .3 else '#161C3E')
    p.rect(c - 12, 50, 24, 1, '#3E4C80'); p.rect(c - 1, 52, 3, 3, '#161C3E')
    for x in range(c - 5, c + 5): p.set(x, 30, SNOW[2]); 
    for x in range(c - 6, c + 3): p.set(x, 31, SNOW[3])
    return p
def town(w=760, h=166):
    """山谷里的镇子：两边是雪坡，中间一块高地上立着钟"""
    p = Px(w, h); C = w // 2
    top = [104 - 26 * math.exp(-((x - C) / 88) ** 2) + 8 * math.sin(x * .017 + 1) * (1 - math.exp(-((x - C) / 120) ** 2)) - 30 * max(0, abs(x - C) / C - .5) for x in range(w)]
    for x in range(w):
        for y in range(int(top[x]), h):
            d = y - top[x]; v = min(1, d / 58 + .10 * math.sin(x * .05 + y * .09))
            p.set(x, y, SNOW[1] if d < 1 else ramp(SNOW[2:7], v, x, y, .7))
    r = random.Random(5); hs = []
    for i, dx in enumerate((-196, -171, -142, -118, -92, -66, 58, 82, 109, 133, 160, 188, 216, -224)):
        x = C + dx; w1 = r.choice((15, 18, 21)); hh = r.choice((11, 12, 14)); hs.append((int(top[x + 9]) + 6 + (i % 3) * 5, x, w1, hh, i in (2, 5, 8, 11), i))
    for x in range(8, w, 1):
        if r.random() < .12 and abs(x - C) > 44 and not any(q[3] and q[1] - 12 < x < q[1] + q[2] + 12 for q in hs): t = pine(r.choice((14, 17, 21, 24)), x, True); hs.append((int(top[x]) + r.randrange(2, 24), x, t, 0, 0, 0))
    for y, x, a, hh, lit, k in sorted(hs, key=lambda q: q[0]):
        if isinstance(a, Px): p.paste(a, x - a.w // 2, y - a.h + 1); continue
        q = little_house(a, hh, lit, k); p.paste(q, x - 3, y - q.h + hh // 2)
        if lit:
            for i in range(26):
                for j in range(5):
                    if (1 - math.hypot((i - 13) / 13, (j - 2) / 3)) > th(i, j): p.set(x - 6 + i, y + hh // 2 + j, '#C9B48E' if j < 2 else '#A394A8')
    q = pavilion(); p.paste(q, C - 31, int(top[C]) - q.h + 5)
    return p, C, int(top[C])
def track(w=760, h=110):
    """近处的坡：铁轨从坡上过，雪面发蓝，铁轨边一排枕木露出头"""
    p = Px(w, h); r = random.Random(21); P = 2 * math.pi / w
    for x in range(w):
        t = 8 + 3 * math.sin(x * P * 4) + 1.5 * math.sin(x * P * 13)
        for y in range(int(t), h):
            d = y - t; v = .16 + d / 84 + .07 * math.sin(x * P * 4 + d * .12)
            if 28 < y < 41: v += .10
            p.set(x, y, SNOW[0] if d < 1.5 else ramp(SNOW[1:8], v, x, y, .7))
    for x in range(0, w, 10): p.rect(x, 33, 6, 3, '#3A3350'); p.rect(x, 33, 6, 1, SNOW[2]); p.rect(x, 36, 6, 1, SNOW[6])
    for y, a, b in ((32, '#D8E2F4', '#3C4468'), (36, '#EAF1FF', '#30375A')): p.rect(0, y, w, 1, a); p.rect(0, y + 1, w, 1, b)
    for _ in range(260):
        x = r.randrange(w); y = r.randrange(44, h); p.set(x, y, SNOW[1]); p.set(x + 1, y, SNOW[2])
    return p
def pole():
    """电线杆：横臂上挂着线"""
    p = Px(26, 118)
    p.rect(11, 6, 4, 112, '#2B2A44'); p.rect(11, 6, 1, 112, '#5F6A96'); p.rect(2, 14, 22, 3, '#2B2A44'); p.rect(2, 14, 22, 1, SNOW[1]); p.rect(2, 13, 22, 1, SNOW[0])
    for i in range(7): p.rect(14 + i, 24 - i, 2, 2, '#2B2A44')
    p.rect(3, 17, 2, 4, '#8FA6D6'); p.rect(21, 17, 2, 4, '#8FA6D6'); p.rect(11, 4, 4, 2, SNOW[0]); p.rect(9, 114, 9, 4, SNOW[1]); p.rect(9, 117, 9, 1, SNOW[3])
    return p
def bank(w=760, h=60):
    """最前面黑黑的一道雪坎和松树尖，走得最快"""
    p = Px(w, h); r = random.Random(9); P = 2 * math.pi / w
    for x in range(w):
        t = 38 + 6 * math.sin(x * P * 3 + 2) + 2 * math.sin(x * P * 11)
        for y in range(int(t), h): d = y - t; p.set(x, y, SNOW[4] if d < 1 else SNOW[5] if d < 3 else ramp(['#2C3C66', '#1D2A4E', '#141C38'], d / 22, x, y))
    for x in range(20, w - 60, 95):
        n = 40 + r.randrange(16); t = pine(n, x, True, ['#2A4756', '#1D3644', '#152836', '#0F1D2A', '#0B1520']); p.paste(t, x + r.randrange(24), 52 - n + 8)
    return p

# ============================================================ 电车（镜头一、三都用它；车头朝右）
TW, TH = 214, 78; WINS = [(14, 21), (40, 21), (96, 21), (122, 21), (148, 21)]; WY, WH = 25, 22; DOOR = (67, 23, 24, 42)
CR = ['#F3E8D2', '#DDCDBB', '#B7A7AC', '#8C82A0', '#5F5C84']; BL = ['#8FC4E8', '#5B96CC', '#3F70A8', '#2C5080', '#1F3860']
def tram():
    """车身：车窗是空的（透明），里头另外画，人坐在中间那扇"""
    p = Px(TW, TH); x0, x1 = 3, 205; y0, y1 = 14, 66
    def body(x, y):
        # 车头往前倾一点，四角圆的
        r = x1 - max(0, (34 - y)) * .28 if y < 34 else x1
        if x < x0 or x > r or y < y0 or y > y1: return None
        for cx, cy, sx, sy in ((x0 + 6, y0 + 6, -1, -1), (r - 9, y0 + 7, 1, -1), (r - 4, y1 - 4, 1, 1), (x0 + 3, y1 - 3, -1, 1)):
            q = 6 if sx < 0 and sy < 0 else 9 if sy < 0 else 4 if sx > 0 else 3
            if (x - cx) * sx > 0 and (y - cy) * sy > 0 and math.hypot(x - cx, y - cy) > q: return None
        if y < 18: return BL[2] if y > 15.5 else BL[1]
        if y < 21: return BL[1]
        if y < 50: return BL[1] if y < 22 else BL[2] if x > r - 6 else BL[1] if th(x, y) > .9 else '#4C84BC'
        if y < 52: return '#F5B93E' if y < 51 else '#C47C2E'
        v = (y - 52) / 14
        return CR[0] if v < .18 else CR[1] if v < .62 else CR[2] if v < .85 else CR[3]
    p.fill(body)
    for x in range(12, 200, 26): p.rect(x, 53, 1, 12, CR[2])
    # 底盘和轮子
    p.rect(8, 66, 192, 4, '#2B2F4C'); p.rect(8, 66, 192, 1, '#4B5378')
    for cx in (30, 50, 158, 178):
        p.ell(cx, 70, 6.5, 6.5, '#39405F', lambda u, v: '#7E8AB0' if math.hypot(u, v) > .72 and u + v < -.2 else '#1C2038' if .55 < math.hypot(u, v) < .72 else '#586388' if math.hypot(u, v) < .3 else '#39405F')
    p.rect(22, 62, 36, 3, '#1C2038'); p.rect(150, 62, 36, 3, '#1C2038')
    # 窗洞
    for wx, ww in WINS:
        p.rect(wx - 2, WY - 2, ww + 4, WH + 4, BL[3]); p.rect(wx - 2, WY + WH + 1, ww + 4, 1, BL[0]); p.rect(wx - 1, WY - 1, ww + 2, WH + 2, INK)
        for y in range(WY, WY + WH):
            for x in range(wx, wx + ww): p.set(x, y, None)
        for a, b in ((wx, WY), (wx + ww - 1, WY), (wx, WY + WH - 1), (wx + ww - 1, WY + WH - 1)): p.set(a, b, INK)
    # 车头的窗：大一块，斜着
    for y in range(WY, WY + WH):
        r = 198 - max(0, (34 - y)) * .28
        for x in range(176, 204):
            if x < r - 1: p.set(x, y, None)
            elif x < r + 1: p.set(x, y, INK)
        p.set(175, y, INK); p.set(174, y, BL[3])
    p.rect(175, WY - 1, 20, 1, INK); p.rect(175, WY + WH, 24, 1, INK)
    # 门洞
    dx, dy, dw, dh = DOOR
    p.rect(dx - 2, dy - 2, dw + 4, dh + 3, BL[3]); p.rect(dx - 1, dy - 1, dw + 2, dh + 2, INK)
    for y in range(dy, dy + dh):
        for x in range(dx, dx + dw): p.set(x, y, None)
    # 车灯、尾灯、线路牌
    p.ell(200, 57, 4.4, 4.4, WARM[1], lambda u, v: INK if math.hypot(u, v) > .82 else WARM[0] if u + v < .2 else WARM[2]); p.rect(3, 55, 3, 5, '#E5503F'); p.set(3, 55, '#FFB09A')
    p.rect(110, 54, 34, 9, INK); p.rect(111, 55, 32, 7, '#FFF4DF')
    for i, c in enumerate('#5B96CC #5B96CC #F5B93E #5B96CC #5B96CC'.split()): p.rect(115 + i * 6, 57, 3, 3, c)
    # 门底下的踏板
    p.rect(dx - 3, 66, dw + 6, 3, '#8C93B4'); p.rect(dx - 3, 66, dw + 6, 1, '#D8E2F4')
    q = Px(TW + 2, TH + 2); q.paste(p, 1, 1)
    mask = [(x, y) for wx, ww in WINS for x in range(wx - 1, wx + ww + 1) for y in range(WY - 1, WY + WH + 1)]
    holes = {(x + 1, y + 1) for x, y in mask} | {(x + 1, y + 1) for x in range(dx, dx + dw) for y in range(dy, dy + dh)} | {(x + 1, y + 1) for x in range(175, 204) for y in range(WY, WY + WH)}
    add = [(x, y) for y in range(q.h) for x in range(q.w) if not q.on(x, y) and (x, y) not in holes and any(q.on(x + i, y + j) for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
    for x, y in add: q.set(x, y, INK)
    # 车顶的雪和受电弓的座
    r = random.Random(4); d = 2
    for x in range(8, 196):
        if r.random() < .4: d = max(1, min(5, d + r.choice((-1, 1))))
        base = 14
        for k in range(-3 if 14 < x < 186 else -1, d): q.set(x, base + k, SNOW[0] if k < d - 1 else SNOW[2])
    for x in range(14, 186): q.set(x, 10, INK) if x % 1 == 0 and not q.on(x, 10) else None
    p.rect(0, 0, 1, 1, None)
    q.rect(92, 7, 22, 4, INK); q.rect(93, 8, 20, 2, '#586388')
    return q
def panto():
    """受电弓"""
    p = Px(34, 26)
    for a, b, c, d in ((8, 24, 20, 13), (20, 13, 11, 3), (26, 24, 16, 13)): p.line(a, b, c, d, INK); p.line(a + 1, b, c + 1, d, '#6C789E')
    p.rect(3, 1, 18, 2, INK); p.rect(3, 1, 18, 1, '#AEB9D8'); return p
def interior():
    """车厢里：暖黄的灯，椅背，吊环。没有别人"""
    p = Px(TW, TH)
    for y in range(20, 67):
        for x in range(8, 203): p.set(x, y, ramp(['#FFF3B8', '#FFDF82', '#F7BE5C', '#E39A48', '#B8713C'], (y - 20) / 44, x, y, .8))
    p.rect(8, 22, 196, 1, '#FFFBE0')
    for x in range(18, 170, 13):
        if not 64 < x < 92: p.rect(x, 22, 1, 5, '#B8713C'); p.rect(x - 1, 27, 3, 3, '#A85F22'); p.set(x, 28, '#FFDF82')
    for wx, ww in WINS:
        cx = wx + ww // 2; p.rect(cx - 8, WY + 12, 16, 14, '#3F70A8'); p.rect(cx - 8, WY + 12, 16, 1, '#8FC4E8'); p.rect(cx + 6, WY + 13, 2, 12, '#2C5080')
    p.rect(172, 20, 1, 47, '#B8713C'); p.rect(186, WY + 14, 12, 12, '#7E5131'); p.rect(186, WY + 14, 12, 1, '#D29A68')
    dx, dy, dw, dh = DOOR; p.rect(dx, dy + dh - 5, dw, 5, '#A85F22'); p.rect(dx, dy + dh - 5, dw, 1, '#F5B048'); p.rect(dx + 11, dy, 1, dh - 5, '#D98235')
    return p
def glass():
    """玻璃上的反光和窗角的霜，盖在人前面"""
    p = Px(TW, TH)
    for wx, ww in WINS + [(176, 20)]:
        for i in range(ww):
            for y in range(WH):
                s = i + y
                if s in (9, 10, 11, 14): p.p[wx + i, WY + y] = (255, 255, 255, 84)
        for x, y in ((0, 21), (1, 21), (2, 21), (0, 20), (1, 20), (0, 19), (3, 21), (ww - 1, 21), (ww - 2, 21), (ww - 1, 20), (ww - 3, 21), (ww - 1, 19)): p.set(wx + x, WY + y, SNOW[1])
    return p
def tdoor(k):
    """车门：0 关着，1 开一半，2 开着"""
    dx, dy, dw, dh = DOOR; p = Px(dw, dh); half = dw // 2; cut = [half, half // 2, 2][k]
    for s in (0, 1):
        for i in range(cut):
            x = i if s == 0 else dw - 1 - i
            for y in range(dh):
                c = BL[2] if i == 0 else BL[1]
                if 2 <= i < half - 1 and 3 <= y < 24: c = '#FFE79A' if y < 14 else '#F7BE5C'; c = '#FFFBE0' if (i + y) in (10, 11) else c
                elif y > 26: c = CR[1] if i > 0 else CR[2]
                if i == cut - 1: c = INK
                p.set(x, y, c)
    return p

# ============================================================ 镜头二：车窗外面，看见自己
BW, BH = 720, 420; HX, HY, HW, HH = 236, 104, 248, 166          # 窗洞
def closeup():
    p = Px(BW, BH)
    for y in range(BH):
        for x in range(BW):
            if y < 40: c = ramp([BL[2], BL[3], BL[4]], 1 - y / 40, x, y)
            elif y < 304: c = ramp(['#5B96CC', '#4C84BC', '#3F70A8'], (y - 40) / 264, x, y, .5)
            elif y < 316: c = '#FFD98A' if y < 307 else '#F5B93E' if y < 313 else '#C47C2E'
            else: c = ramp([CR[0], CR[1], CR[2], CR[3]], (y - 316) / 104, x, y, .6)
            p.p[x, y] = rgb(c)
    for x in range(20, BW, 170):                              # 接缝和铆钉
        p.rect(x, 316, 2, 104, CR[3]); p.rect(x + 2, 316, 1, 104, CR[0])
    for x in range(10, BW, 26):
        for y in (46, 296): p.rect(x, y, 3, 3, BL[3]); p.set(x, y, BL[0]); p.set(x + 1, y, BL[0])
    def frame(x0, y0, w, h):
        def rr(x, y, a, r):
            qx = max(x0 - a + r - x, 0, x - (x0 + w + a - r)); qy = max(y0 - a + r - y, 0, y - (y0 + h + a - r)); return math.hypot(qx, qy) <= r and x0 - a <= x <= x0 + w + a and y0 - a <= y <= y0 + h + a
        def f(x, y):
            if rr(x, y, 0, 14): return (0, 0, 0, 0)
            if rr(x, y, 2, 16): return INK
            if rr(x, y, 9, 22): return BL[0] if y > y0 + h - 2 or x > x0 + w + 3 else BL[3] if y < y0 else BL[2]
            if rr(x, y, 11, 24): return INK
            return None
        for y in range(int(y0 - 12), int(y0 + h + 13)):
            for x in range(int(x0 - 12), int(x0 + w + 13)):
                if 0 <= x < BW and 0 <= y < BH:
                    c = f(x + .5, y + .5)
                    if c is not None: p.p[x, y] = rgb(c) if not isinstance(c, tuple) else c
    for x0 in (HX - 300, HX, HX + 300): frame(x0, HY, HW, HH)
    # 窗台上积的雪
    r = random.Random(3)
    for x0 in (HX - 300, HX, HX + 300):
        for x in range(max(0, x0 - 6), min(BW, x0 + HW + 6)):
            u = (x - x0) / HW; top = HY + HH + 1 - int(8 + 5 * math.sin(u * 7 + x0) + 4 * math.sin(u * 17) + (18 * max(0, .16 - u) / .16 if u < .16 else 0) + (26 * max(0, u - .8) / .2 if u > .8 else 0))
            for y in range(top, HY + HH + 7 + (x * 7 % 5 < 2)):
                qx = max(x0 + 12 - x, 0, x - (x0 + HW - 13)); qy = max(y - (HY + HH - 10), 0)
                if math.hypot(qx, qy) > 17 or x < x0 - 1 or x > x0 + HW: continue
                p.set(x, y, SNOW[0] if y < top + 3 else ramp(SNOW[0:4], (y - top) / 26, x, y))
    return p
def seat():
    """车厢里面：暖光、椅背、吊环；对面的窗外是夜"""
    w, h = HW, HH; p = Px(w, h)
    for y in range(h):
        for x in range(w):
            d = math.hypot((x - w / 2) / (w * .62), (y - 6) / (h * 1.02)); p.p[x, y] = rgb(ramp(['#FFF6C6', '#FFE79A', '#FBCB6C', '#EDA850', '#CF8240', '#A9633A'], d, x, y, .8))
    # 对面的窗
    for x0 in (18, 138): 
        p.rect(x0, 40, 92, 62, '#8A4F30'); p.rect(x0 + 3, 43, 86, 56, '#1D2850')
        for y in range(43, 99):
            for x in range(x0 + 3, x0 + 89): p.set(x, y, ramp(['#1D2850', '#263563', '#334678', '#465A8F'], (y - 43) / 56, x, y))
        for x in range(x0 + 3, x0 + 89): 
            t = 82 + 6 * math.sin(x * .06 + x0); p.rect(x, t, 1, 99 - t, '#6A83B6'); p.set(x, t, SNOW[1])
        p.rect(x0, 40, 92, 2, '#FFDF82'); p.rect(x0 + 44, 43, 3, 56, '#8A4F30')
    # 灯
    p.rect(w // 2 - 34, 0, 68, 6, '#A85F22'); p.rect(w // 2 - 32, 0, 64, 5, '#FFFBE0'); p.rect(w // 2 - 32, 5, 64, 1, '#FFD85C')
    # 吊环杆
    p.rect(0, 14, w, 3, '#A85F22'); p.rect(0, 14, w, 1, '#FFD85C')
    # 椅背：蓝绒布，三张，中间那张是自己的
    for cx in (w // 2 - 92, w // 2, w // 2 + 92):
        def f(x, y, cx=cx):
            qx = max(abs(x - cx) - 30, 0); qy = max(112 - y, 0); 
            if y < 100 or math.hypot(qx, qy) > 12: return None
            e = math.hypot(qx, qy) > 9
            if e: return '#7E5131' if x > cx else '#B07A4F'
            k = (x - cx + 42) / 84
            return ['#6FA8D8', '#4C84BC', '#3F70A8', '#2C5080'][min(3, int(k * 3 + (th(x, y) - .5) * .8 + .5))] if not (int(x - cx) % 21 == 0) else '#2C5080'
        p.fill(f, (cx - 44, 98, cx + 45, h))
    return p
def ring():
    """吊环：摆来摆去"""
    p = Px(20, 40); p.rect(8, 0, 4, 16, '#8A4F30'); p.rect(8, 0, 1, 16, '#D98235')
    def f(x, y):
        d = math.hypot((x - 10) / 9, (y - 27) / 11); return None if d > 1 or d < .62 else '#FFF4DF' if x + y < 34 else '#D9C49A'
    p.fill(f); return p.outline('#7A4526')

# ============================================================ 镜头三：自己家门口
HWD, HHT = 172, 168; HDOOR = (62, 96, 36, 56)          # 房子图里门在哪（左上、宽高）
def house():
    """房子：墙、门、窗；屋顶另画（按哪一户染色）。只有门口一盏灯亮着"""
    p = Px(HWD, HHT); x0, x1 = 14, 158; top, bot = 76, 156
    for y in range(top, bot):
        for x in range(x0, x1):
            d = math.hypot((x - 112) / 74, (y - 112) / 58); p.set(x, y, ramp(['#F6DFA8', '#DDBE94', '#AE9A98', '#7E7E9E', '#5F6690'], d * .95, x, y, .9))
    for y in range(top, top + 8): p.rect(x0, y, x1 - x0, 1, '#4E5480' if y < top + 5 else '#6C6E94')
    for x in (x0, x1 - 8, 54, 100):
        w = 8 if x in (x0, x1 - 8) else 5
        for y in range(top, bot): p.rect(x, y, w, 1, WOOD[3]); p.set(x, y, WOOD[2]); p.set(x + w - 1, y, WOOD[4])
        for y in range(top + 5, bot, 13): p.rect(x + 2, y, 2, 1, WOOD[4])
    # 石脚
    for y in range(bot - 9, bot):
        for x in range(x0 - 3, x1 + 3): p.set(x, y, STONE[1] if y == bot - 9 else STONE[2] if x < 112 else STONE[2] if th(x, y) > .4 else STONE[3])
    for x in range(x0 + 6, x1, 17): p.rect(x, bot - 7, 1, 7, STONE[4])
    # 窗：里头没点灯，窗台上一层雪
    def window(x, y, w, h):
        p.rect(x - 3, y - 3, w + 6, h + 6, INK); p.rect(x - 2, y - 2, w + 4, h + 4, WOOD[2]); p.rect(x - 2, y - 2, w + 4, 1, WOOD[1])
        for j in range(h):
            for i in range(w): p.set(x + i, y + j, '#3D5288' if (i + j) % 26 in (8, 9, 10, 14) else ramp(['#2B3A6A', '#1D2850'], j / h, i, j))
        p.rect(x + w // 2 - 1, y, 2, h, WOOD[3]); p.rect(x, y + h // 2 - 1, w, 2, WOOD[3])
        p.rect(x - 5, y + h + 2, w + 10, 5, WOOD[3]); p.rect(x - 5, y + h + 2, w + 10, 1, INK); snow_edge(p, range(x - 5, x + w + 5), y + h - 1, x, 4)
    window(26, 98, 22, 24); window(120, 98, 24, 24)
    # 门：拱形，按哪一户染色（灰的在 house_door 里），这里只画门框和台阶
    dx, dy, dw, dh = HDOOR
    p.rect(dx - 8, bot - 3, dw + 16, 6, STONE[1]); p.rect(dx - 8, bot + 2, dw + 16, 2, STONE[3]); p.rect(dx - 8, bot - 3, dw + 16, 1, STONE[0]); p.rect(dx - 13, bot + 4, dw + 26, 6, STONE[2]); p.rect(dx - 13, bot + 4, dw + 26, 1, STONE[0]); p.rect(dx - 13, bot + 9, dw + 26, 1, STONE[4])
    q = Px(HWD, HHT); q.paste(p, 0, 0); q.outline(INK)
    snow_edge(q, range(dx - 13, dx - 1), bot + 2, 3, 3); snow_edge(q, range(dx + dw + 1, dx + dw + 13), bot + 2, 6, 3)
    return q
def arch(x, y, w, h, r):
    cx = w / 2; return y >= r or math.hypot(x - cx, y - r) <= r if y < r else True
def house_door():
    dx, dy, dw, dh = HDOOR; p = Px(dw + 6, dh + 3); R = dw / 2
    for y in range(p.h):
        for x in range(p.w):
            u = x + .5 - 3; v = y + .5 - 3
            def inside(e): return (v >= R and -e <= u <= dw + e) or (v < R and math.hypot(u - R, v - R) <= R + e)
            if inside(0):
                c = GREY[1] if u < 3 else GREY[4] if u > dw - 3 else GREY[2] if (int(u) % 9) else GREY[4]
                if 20 < v < 22 or 40 < v < 42: c = GREY[4]
                p.set(x, y, c)
            elif inside(3): p.set(x, y, INK if inside(3) and not inside(2) else GREY[4])
    return p
def house_trim():
    """门上不染色的：小圆窗、把手、门牌的钉子、一小圈花环"""
    dx, dy, dw, dh = HDOOR; p = Px(dw + 6, dh + 3)
    p.ell(21, 17, 6, 6, '#2B3A6A', lambda u, v: INK if math.hypot(u, v) > .84 else '#5B76B4' if u + v < -.35 else '#2B3A6A'); p.rect(33, 32, 3, 4, WARM[3]); p.set(33, 32, WARM[1]); p.rect(33, 36, 3, 1, WARM[5]); return p
def house_letter():
    p = Px(14, 11); p.rect(1, 1, 12, 9, PAPER[1]); p.rect(1, 9, 12, 1, PAPER[3]); p.line(1, 1, 7, 6, PAPER[4]); p.line(12, 1, 7, 6, PAPER[4]); p.rect(6, 5, 2, 2, '#D9483B'); p.outline(INK); return p
def house_roof():
    """屋顶：灰的，按哪一户染色；雪盖在上面另画"""
    p = Px(HWD, 86)
    for y in range(14, 80):
        t = (y - 14) / 66; a = 32 - 28 * t; b = HWD - 32 + 28 * t
        for x in range(int(a), int(b)):
            row = (y - 14) // 9; e = (y - 14) % 9; right = x > b - 30 - 8 * t
            c = GREY[2] if e < 6 else GREY[3] if e < 8 else GREY[4]
            if e in (6, 7) and (x + row * 5) % 11 == 0: c = GREY[4]
            if e == 0: c = GREY[1]
            if right: c = GREY[3] if e < 6 else GREY[4]
            p.set(x, y, c)
    p.ell(HWD / 2, 60, 11, 11, INK); p.ell(HWD / 2, 60, 9.6, 9.6, GREY[1]); p.ell(HWD / 2, 60, 7, 7, INK, lambda u, v: GREY[4] if math.hypot(u, v) > .86 else '#8A8A8A' if -.5 < u + v < -.2 else '#4A4A4A'); p.rect(HWD // 2 - 1, 53, 2, 14, GREY[2]); p.rect(HWD // 2 - 7, 59, 14, 2, GREY[2])
    p.outline(INK); return p
def house_snow():
    p = Px(HWD, 86); r = random.Random(12)
    prev = 24
    for x in range(4, HWD - 3):
        t0 = 14 + max(0, (32 - x) / 28 * 66, (x - (HWD - 32)) / 28 * 66)
        if t0 > 80: continue
        prev = max(16, min(34, prev + r.choice((-3, -1, 0, 1, 3)) * (r.random() < .5)))
        end = t0 + prev if 26 < x < HWD - 26 else t0 + 12
        for y in range(int(t0) - 3, int(end)): p.set(x, y, ramp(SNOW[0:4], min(1, .12 + (y - t0) / prev * .4 + (.34 if x > HWD * .66 + (y - 14) * .12 else 0) + .13 * math.sin(x * .11 + y * .1)), x, y, .6) if y < end - 3 else SNOW[3] if y > end - 2 else SNOW[2])
        p.set(x, int(t0) - 3, SNOW[0])
        if y > 0 and r.random() < .5: p.set(x, int(end) + 1, SNOW[3])
    for x in range(3, HWD - 3):                      # 屋檐的雪和冰挂
        d = 3 + (x * 7 % 5 < 2)
        for k in range(d): p.set(x, 78 + k, SNOW[0] if k < 2 else SNOW[2])
        if x % 13 == 4:
            for k in range(4 + x % 4): p.set(x, min(85, 81 + k), '#D8ECFF')
    p.rect(124, 1, 18, 6, SNOW[0]); p.rect(124, 6, 18, 1, SNOW[2])
    return p
def chimney():
    p = Px(20, 26); p.rect(1, 1, 18, 5, STONE[1]); p.rect(3, 6, 14, 20, STONE[2]); p.rect(12, 6, 5, 20, STONE[3]); p.rect(1, 1, 18, 1, STONE[0])
    for y in (11, 17, 23): p.rect(3, y, 14, 1, STONE[4])
    return p.outline(INK)
def yard(w=760, h=150):
    """院子里的雪地，前面一条铁轨"""
    p = Px(w, h)
    for y in range(h):
        for x in range(w): p.p[x, y] = rgb(SNOW[0] if y < 1 else ramp(SNOW[1:7], .12 + y / 170 + .05 * math.sin(x * .02 + y * .06), x, y, .7))
    r = random.Random(31)
    for _ in range(170): 
        x = r.randrange(w); y = r.randrange(4, h); p.set(x, y, SNOW[0]); p.set(x + 1, y, SNOW[1]); p.set(x, y + 1, SNOW[4])
    Y = 58
    for x in range(0, w, 11): p.rect(x, Y + 1, 7, 7, '#4A4263'); p.rect(x, Y + 1, 7, 1, SNOW[2]); p.rect(x, Y + 8, 7, 1, SNOW[6])
    for y, a, b in ((Y, '#D8E2F4', '#3C4468'), (Y + 6, '#EAF1FF', '#30375A')): p.rect(0, y, w, 1, a); p.rect(0, y + 1, w, 2, b)
    return p
def hedge(w=760, h=70):
    """屋后的松林"""
    p = Px(w, h); r = random.Random(17); L = [(r.randrange(38, 62), x) for x in range(0, w, 13)]
    for n, x in sorted(L): t = pine(n, x, True, ['#2C5260', '#20404F', '#193342', '#122735', '#0D1C28']); p.paste(t, x - t.w // 2 + r.randrange(-4, 5), h - n - 1)
    return p
def lamp():
    p = Px(26, 84); c = 13
    p.rect(c - 2, 28, 4, 52, '#343A5C'); p.rect(c - 2, 28, 1, 52, '#7E8AB0'); p.rect(c - 5, 77, 10, 6, '#343A5C'); p.rect(c - 5, 77, 10, 1, '#7E8AB0'); p.rect(c - 6, 26, 12, 3, '#343A5C')
    for y in range(9, 26):
        half = 5 + (25 - y) * .16
        for x in range(int(c - half), int(c + half)): p.set(x, y, '#343A5C' if x in (int(c - half), int(c + half) - 1, c) and x != c else WARM[0] if y < 17 else WARM[1] if y < 22 else WARM[2])
    p.rect(c - 9, 6, 18, 3, '#343A5C'); p.rect(c - 6, 4, 12, 2, '#343A5C'); q = p.outline(INK); snow_edge(q, range(c - 9, c + 9), 2, 2, 3); q.rect(c - 6, 1, 12, 2, SNOW[0]); q.rect(c - 7, 81, 14, 2, SNOW[1]); return q
def postbox():
    p = Px(26, 50)
    p.rect(11, 22, 5, 27, WOOD[3]); p.rect(11, 22, 1, 27, WOOD[1]); p.rect(15, 22, 1, 27, WOOD[4])
    def f(x, y):
        if y < 13: 
            if math.hypot((x - 13) / 11, (y - 13) / 9) > 1: return None
        elif not (2 <= x <= 24 and y <= 24): return None
        return '#F08A7A' if x < 5 and y > 7 else '#C9483F' if x < 15 else '#93303A'
    p.fill(f); p.rect(6, 13, 11, 2, INK); p.rect(4, 23, 20, 1, '#7C2A36'); q = p.outline(INK); snow_edge(q, range(5, 22), 3, 5, 3); q.rect(8, 1, 11, 3, SNOW[0]); q.rect(8, 47, 11, 2, SNOW[1]); return q
def fence(n=5):
    p = Px(n * 18 + 4, 30)
    for y in (9, 18): p.rect(0, y, p.w, 5, WOOD[3]); p.rect(0, y, p.w, 1, WOOD[1]); p.rect(0, y + 4, p.w, 1, WOOD[4])
    for i in range(n): x = 6 + i * 18; p.rect(x, 3, 7, 26, WOOD[3]); p.rect(x, 3, 2, 26, WOOD[2]); p.rect(x + 6, 3, 1, 26, WOOD[4]); 
    q = p.outline(INK)
    for i in range(n): x = 6 + i * 18; q.rect(x - 1, 1, 9, 3, SNOW[0]); q.rect(x, 4, 7, 1, SNOW[2])
    for y in (7, 16):
        for x in range(p.w):
            if not any(6 + i * 18 <= x <= 13 + i * 18 for i in range(n)): q.set(x, y + 1, SNOW[0]); q.set(x, y + 2, SNOW[2])
    return q
def sprouts():
    """田里熟了的萝卜：一垄翻过的土，紫皮从土里拱出半截，叶子上挂着雪"""
    p = Px(92, 30); G1 = ['#8CC48E', '#5B9A70', '#3A6F5C', '#26504A']; r = random.Random(3)
    for x in range(2, 90):
        t = 21 + (1.4 * math.sin(x * .5)); e = 27 - (2 if x < 5 or x > 86 else 0)
        for y in range(int(t), e): p.set(x, y, '#6A4A4A' if y < t + 1.5 else '#523847' if (x * 3 + y * 5) % 7 else '#3E2A3A')
    for i in range(4):
        x = 13 + i * 22
        for a0, b0, c in ((-8, 6, 2), (8, 7, 3), (-5, 2, 1), (5, 2, 2), (0, 0, 0)):
            p.poly([(x - 1, 16), (x + a0 * .5 - 2, 9 + b0 * .4), (x + a0 - 2, b0 + 3), (x + a0, b0), (x + a0 + 2, b0 + 4), (x + a0 * .5 + 2, 10 + b0 * .4), (x + 1, 16)], G1[c]); p.line(x, 15, x + a0, b0 + 2, G1[min(3, c + 1)])
        p.fill(lambda u, v: None if math.hypot((u - x) / 7, (v - 20) / 5) > 1 or v > 23 else '#C99AD8' if u < x - 2 else '#A878BE' if u < x + 3 else '#7E589C')
        p.rect(x - 4, 22, 8, 1, '#EFE3F2')
        for dx, dy in ((-8, 6), (5, 2), (0, 0)): p.rect(x + dx - 1, dy + 1, 3, 1, SNOW[0])
    q = p.outline(INK)
    for x in range(1, q.w - 1):
        if not any(abs(x - (14 + i * 22)) < 8 for i in range(4)): q.set(x, 21 + (x % 3 == 0), SNOW[1])
    q.rect(1, q.h - 3, q.w - 2, 1, SNOW[2]); return q
# ============================================================ 镜头四：门板（信钉在上面，后来挂门牌）
def door(w=720, h=420):
    """一扇大门的近处：灰的木板，用时按哪一户染色；灯光和影子另外叠"""
    p = Px(w, h); r = random.Random(8); P = 72
    grain = [[r.random() for _ in range(6)] for _ in range(w // P + 2)]
    for x in range(w):
        i = x // P; u = x % P; g = grain[i]
        for y in range(h):
            v = math.sin(u * .33 + 2.2 * math.sin(y * .017 + g[0] * 9) + g[1] * 9) + .5 * math.sin(u * .9 + y * .012 + g[2] * 7)
            c = GREY[2] if v > -.9 else GREY[3]
            if v > 1.22: c = GREY[1]
            if u < 2: c = GREY[5]
            elif u < 4: c = GREY[1]
            elif u > P - 4: c = GREY[4]
            p.p[x, y] = rgb(c)
        for kx, ky in ((22 + g[3] * 24, 60 + g[4] * 260),):
            if u == 0:
                pass
    for i in range(w // P + 1):                                     # 木节
        kx = i * P + 20 + grain[i][3] * 30; ky = 50 + grain[i][4] * 300
        def f(x, y):
            d = math.hypot((x - kx) / 5, (y - ky) / 9); return GREY[5] if d < .4 else GREY[3] if d < .7 else GREY[4] if d < 1 else None
        p.fill(f, (kx - 7, ky - 11, kx + 8, ky + 12))
    return p
def strap(w=300, h=26):
    """门上的铁箍"""
    p = Px(w, h)
    for x in range(w - 1):
        t = 0 if x < w - 26 else (x - (w - 26)) / 26; half = 9 - 7 * t + (4 * math.sin(max(0, (x - (w - 40)) / 14) * math.pi) if w - 40 < x < w - 26 else 0)
        for y in range(int(13 - half), int(13 + half)): p.set(x, y, '#8B93B8' if y < 13 - half + 1.5 else '#4C5478' if y < 13 + half - 2.5 else '#333A5C')
    for x in range(20, w - 40, 46): p.ell(x, 13, 3.4, 3.4, '#9AA6CC', lambda u, v: '#C9D2EE' if u + v < -.3 else '#6C789E' if u + v < .7 else '#333A5C')
    return p.outline(INK)
def lantern():
    """门边挂的灯"""
    p = Px(48, 82); c = 24
    p.rect(c - 1, 0, 3, 14, INK)
    for y in range(12, 20): p.rect(c - 4 - (y - 12) * 1.6, y, 9 + (y - 12) * 3.2, 1, '#4C5478' if y < 15 else '#333A5C')
    p.rect(c - 18, 20, 37, 3, '#6C789E'); p.rect(c - 18, 22, 37, 2, '#333A5C')
    for y in range(24, 64):
        for x in range(c - 15, c + 16): d = math.hypot((x - c) / 15, (y - 46) / 24); p.set(x, y, ramp(['#FFFFFF', '#FFFBE0', '#FFF0A8', '#FFD85C', '#F5B048'], d, x, y, .8))
    for x in (c - 15, c - 5, c + 5, c + 15): p.rect(x, 24, 1 if abs(x - c) < 9 else 2, 40, '#4C5478')
    def fl(x, y):
        d = math.hypot((x - c) / (5 - (52 - y) * .12 if y < 52 else 5), (y - 50) / 11); return '#FFFFFF' if d < .5 else '#FFE48A' if d < 1 else None
    p.fill(fl, (c - 7, 36, c + 8, 62))
    p.rect(c - 18, 64, 37, 4, '#4C5478'); p.rect(c - 18, 64, 37, 1, '#8B93B8'); p.rect(c - 12, 68, 25, 4, '#333A5C'); q = p.outline(INK); snow_edge(q, range(c - 17, c + 18), 17, 4, 4); q.rect(c - 9, 13, 19, 3, SNOW[0]); return q
def nail():
    p = Px(9, 9); p.ell(4.5, 4.5, 3.6, 3.6, '#8B93B8', lambda u, v: '#E6ECFB' if u + v < -.5 else '#8B93B8' if u + v < .6 else '#4C5478'); return p.outline(INK)
def folded():
    """叠着的信：牛皮纸信封，封口一颗星星"""
    p = Px(96, 66)
    for y in range(66):
        for x in range(96): p.set(x, y, ramp([PAPER[1], PAPER[2], PAPER[3]], .15 + y / 110 + x / 400, x, y, .5))
    for i in range(48):
        y = int(i * .72); p.rect(i, y, 1, 2, PAPER[4]); p.rect(95 - i, y, 1, 2, PAPER[4]); p.set(i, y + 2, PAPER[0]); p.set(95 - i, y + 2, PAPER[0])
    for i in range(38): p.set(i, 65 - int(i * .75), PAPER[3]); p.set(95 - i, 65 - int(i * .75), PAPER[3])
    p.rect(0, 64, 96, 2, PAPER[4]); q = Px(98, 68); q.paste(p, 1, 1)
    for x, y in ((1, 1), (96, 1), (1, 66), (96, 66)): q.set(x, y, None)
    q.outline(INK); s = seal(12); q.paste(s, 49 - s.w // 2, 24); return q
def star_pts(cx, cy, r, k=.45, a0=-90): return [(cx + math.cos(math.radians(a0 + i * 36)) * (r if i % 2 == 0 else r * k), cy + math.sin(math.radians(a0 + i * 36)) * (r if i % 2 == 0 else r * k)) for i in range(10)]
def seal(r):
    """火漆：暗蓝，压着一颗星"""
    p = Px(r * 2 + 3, r * 2 + 3); c = r + 1.5
    def f(x, y):
        a = math.atan2(y - c, x - c); d = math.hypot(x - c, y - c) / (r * (1 + .06 * math.sin(a * 5 + 1) + .04 * math.sin(a * 9)))
        if d > 1: return None
        if .74 < d < .84: return '#2F3E78'
        return '#8E9BE0' if (x - c + y - c) < -r * .75 else '#5566B4' if (x - c + y - c) < r * .6 else '#3C4A8E'
    p.fill(f); p.poly(star_pts(c, c + .5, r * .62), '#FFE28A'); p.poly(star_pts(c - .5, c, r * .34), '#FFFBE0'); return p.outline('#1F2748')
def plate():
    """空木牌：两根绳子吊着，上头压一层雪"""
    w, h = 250, 104; p = Px(w, h + 40); T = 40; r = random.Random(6)
    for x0 in (44, 202):
        for y in range(0, 50):
            p.rect(x0 + (y // 3 % 2), y, 4, 1, '#D9C49A' if y % 3 else '#A8703F'); p.set(x0 + 4, y, '#7E5131')
    def f(x, y):
        yy = y - T; e = 2.2 * math.sin(x * .07) + 1.2 * math.sin(x * .19)
        if yy < 3 + e or yy > h - 4 + e * .7: return None
        l = 4 + 2.4 * math.sin(yy * .13); rr = w - 5 + 2 * math.sin(yy * .17 + 2)
        if x < l or x > rr: return None
        v = math.sin(yy * .42 + 1.5 * math.sin(x * .021) + .6 * math.sin(x * .06)); c = WOOD[1] if v > -.55 else WOOD[2]
        if v > .93: c = WOOD[0]
        if yy < 7 + e: c = WOOD[0]
        if yy > h - 10 + e * .7: c = WOOD[3]
        if x < l + 3: c = WOOD[0]
        if x > rr - 5: c = WOOD[3]
        return c
    p.fill(f)
    for kx, ky in ((26, T + 30), (226, T + 72)): p.ell(kx, ky, 6, 4, WOOD[3], lambda u, v: WOOD[4] if math.hypot(u, v) < .45 else WOOD[2] if math.hypot(u, v) < .7 else WOOD[3])
    q = Px(w, h + 40); q.paste(p, 0, 0); q.outline(INK)
    for x0 in (44, 202): q.ell(x0 + 2.5, T + 14, 5, 5, INK, lambda u, v: INK if math.hypot(u, v) > .7 else '#D9C49A')
    d = 5
    for x in range(8, w - 9):
        if r.random() < .35: d = max(3, min(9, d + r.choice((-1, 1))))
        y0 = T + 1 + int(2.2 * math.sin(x * .07) + 1.2 * math.sin(x * .19))
        for k in range(-4, d): q.set(x, y0 + k, SNOW[0] if k < d - 2 else SNOW[1] if k < d - 1 else SNOW[3])
    return q
def brush():
    """漆刷：蘸着白漆，跟着字走"""
    p = Px(40, 44)
    for i in range(26):
        for k in range(5): p.set(12 + i, 30 - i + k, ['#F08A7A', '#D9483B', '#D9483B', '#A8352E', '#7C2A26'][k])
    p.poly([(8, 28), (17, 36), (12, 41), (3, 33)], '#9AA6CC'); p.poly([(9, 28), (12, 31), (7, 36), (4, 33)], '#D8E2F4')
    p.poly([(3, 32), (12, 41), (2, 43), (0, 40)], '#FFF8E6'); return p.outline(INK)
def pot():
    p = Px(40, 34); p.rect(4, 8, 32, 25, '#6C789E'); p.rect(4, 8, 6, 25, '#AEB9D8'); p.rect(28, 8, 8, 25, '#4C5478'); p.rect(4, 17, 32, 9, '#5B96CC'); p.rect(4, 17, 6, 9, '#8FC4E8'); p.rect(28, 17, 8, 9, '#3F70A8')
    p.ell(20, 8, 16, 5, '#FFF8E6', lambda u, v: '#AEB9D8' if math.hypot(u, v) > .86 else '#FFF8E6' if u + v < .5 else '#E8D7B0')
    for x, l in ((9, 9), (15, 5), (16, 6), (26, 12), (27, 8)): p.rect(x, 11, 2, l, '#FFF8E6')
    return p.outline(INK)
