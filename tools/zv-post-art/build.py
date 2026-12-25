"""信箱里的字条那一套图：python3 tools/zv-post-art/build.py [小样文件夹]
   → assets/post.png + .json：信纸、邮票、邮戳、信封、大信箱（小旗升起来的几格）、废纸篓；地图上信箱旁边的小蓝旗和泡泡。
   和旧信（zv-story-art）分得清：旧信是牛皮纸背面 + 火漆，邻居的是彩色信封正面 + 贴着他头像的邮票；旧信竖红旗，邻居的竖蓝旗。"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-story-art'))
from common import *
V = 'v=bt1'
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
EDGE = '#6E4F30'
INKB = '#5468A6'                                    # 邮戳的油墨
# 四种信封纸：亮、底、暗、线
TINT = {'a': ('#FFF3EE', '#FBD5CC', '#EFB4AA', '#D08E86'), 'b': ('#F1FBEA', '#CFEBC2', '#A9D49E', '#7FAF7C'), 'c': ('#EEF7FF', '#C4DFF5', '#9BC2E6', '#7099C6'), 'd': ('#FFFBE0', '#FBE7A6', '#EBCB74', '#C9A24A')}
SKYS = {'a': ('#8FC9EE', '#BFE3F7'), 'b': ('#F7B98C', '#FCDDB4'), 'c': ('#F2A9B8', '#F9D2D6'), 'd': ('#9CD3B8', '#CBEBD2')}

CW, CH = 240, 138
def card():
    """写字条的信纸：新的，比旧信白；左边六行横线，右边贴邮票、画信箱"""
    p = Px(CW, CH); r = random.Random(9); e = [[r.random() for _ in range(90)] for _ in range(4)]
    def wob(k, t): i = t / 6; a = int(i); f = i - a; return (e[k][a % 90] * (1 - f) + e[k][(a + 1) % 90] * f) * 1.1
    P = ['#FFFDF4', '#FFF8E6', '#F9EDD0', '#F0DFB8', '#DCC493']
    for y in range(CH):
        for x in range(CW):
            d = min(x - 1 - wob(0, y), CW - 2 - wob(1, y) - x, y - 1 - wob(2, x), CH - 2 - wob(3, x) - y)
            if d < 0: continue
            v = .16 + .07 * math.sin(x * .021 + y * .03) + .05 * math.sin(x * .06 - y * .04) + max(0, 6 - d) / 26 + (.10 if y > CH - 8 else 0)
            q = y - 69 - .5 * math.sin(x * .05); v += .10 if 0 <= q < 1 else -.12 if -1 <= q < 0 else 0       # 对折过一道
            p.set(x, y, P[4] if d < 1 else ramp(P[0:4], v, x, y, .5))
    for i in range(6):                                                                                        # 横线：手画的，偶尔断一格
        for x in range(12, 154):
            if r.random() > .03: p.set(x, 45 + i * 10 + (1 if math.sin(x * .035 + i * 2) > .93 else 0), '#C7D3E8' if i % 2 else '#BFCDE4')
    for y in range(10, CH - 10):                                                                              # 中间一道缝线
        if y % 5 < 3: p.set(162, y, '#E2B9A6')
    return p.outline(EDGE)
def blank():
    """该贴邮票的地方：一圈虚线"""
    p = Px(26, 28)
    for x in range(26):
        for y in range(28):
            if (x in (1, 24) and 1 <= y <= 26 and y % 4 < 2) or (y in (1, 26) and 1 <= x <= 24 and x % 4 < 2): p.set(x, y, '#D9BE92')
    return p
def stamp(k, w=26, h=28):
    """邮票：一圈齿孔，里面留着天和雪地，人头由界面画上去"""
    p = Px(w + 2, h + 2); a, b = SKYS[k]
    p.rect(1, 1, w, h, '#FFFDF4')
    for x in range(1, w + 1, 3):
        for y in (1, h): p.set(x + 1, y, None)
    for y in range(1, h + 1, 3):
        for x in (1, w): p.set(x, y + 1, None)
    m = 3 if w > 20 else 2; x0, y0, x1, y1 = 1 + m, 1 + m, w + 1 - m, h + 1 - m
    for y in range(y0, y1):
        for x in range(x0, x1):
            v = (y - y0) / (y1 - y0); p.set(x, y, a if v < .55 - .2 * th(x, y) else b)
            if v > .74 + .05 * math.sin(x * .7): p.set(x, y, '#F4F9FF' if v < .86 else '#D6E4F6')
    for x in range(x0, x1): p.set(x, y0, mix(a, '#FFFFFF', .35)); 
    p.rect(1, h, w, 1, '#E9DCC0')
    for x in range(2, w + 1, 3): p.set(x, h, None)
    return p.outline(EDGE)
def mark():
    """邮戳：两圈，右边拖着三道波浪；中间空着，日子由界面拿小数字填"""
    p = Px(60, 32); r = random.Random(5)
    for y in range(32):
        for x in range(60):
            d = math.hypot(x + .5 - 16, y + .5 - 16)
            if 13.6 <= d < 15.6 or 10.6 <= d < 11.5: p.set(x, y, INKB)
            if 11.5 <= d < 13.6:                                      # 两圈之间一粒一粒的点
                a = math.atan2(y - 15.5, x - 15.5) * 180 / math.pi % 24
                if a < 9 and 12 <= d < 13.2: p.set(x, y, INKB)
    for k in range(4):
        for x in range(33, 58): p.set(x, 6 + k * 6 + int(round(1.6 * math.sin(x * .55))), INKB, 255 if x < 36 or x > 55 else 150)
    for y in range(32):                                             # 油墨没沾匀
        for x in range(60):
            if p.on(x, y) and (math.sin(x * .31 + 2) + math.sin(y * .43 + x * .11) < -1.25 or r.random() < .05): p.set(x, y, INKB, 90)
    return p
GL = {'0': ('###', '#.#', '#.#', '#.#', '###'), '1': ('.#.', '##.', '.#.', '.#.', '###'), '2': ('###', '..#', '###', '#..', '###'), '3': ('###', '..#', '.##', '..#', '###'), '4': ('#.#', '#.#', '###', '..#', '..#'),
      '5': ('###', '#..', '###', '..#', '###'), '6': ('###', '#..', '###', '#.#', '###'), '7': ('###', '..#', '.#.', '.#.', '.#.'), '8': ('###', '#.#', '###', '#.#', '###'), '9': ('###', '#.#', '###', '..#', '###'), 'p': ('...', '...', '...', '...', '.#.')}
def glyph(c):
    return art(GL[c], {'#': INKB}, 3)

EW, EH = 42, 28
def env(k, op=False):
    """信封正面：没拆的平放，右边空着贴邮票；拆过的封口掀着，露出信纸，颜色收一点"""
    a, b, c, ln = TINT[k]; T = 13 if op else 0; p = Px(EW + 2, EH + 2 + T); q = Px(EW, EH)
    for y in range(EH):
        for x in range(EW): q.set(x, y, a if y < 1 or x < 1 else c if y > EH - 3 or x > EW - 2 else c if th(x, y) < (y / EH - .55) * .5 else b)
    for i, l in enumerate((13, 17, 10)): q.rect(4, 9 + i * 5, l, 1, ln)
    for x in range(EW):                                             # 上下一道花边
        if x % 6 < 3: q.set(x, EH - 1, ln)
    if op:
        f = Px(EW, T)
        for y in range(T):
            half = EW / 2 * (y + 2) / (T + 1)
            for x in range(int(EW / 2 - half), int(EW / 2 + half)): f.set(x, y, c if x > EW / 2 - half + 1.5 and x < EW / 2 + half - 2.5 else ln)
        p.paste(f, 1, 1); s = Px(EW - 8, 12); s.rect(0, 0, EW - 8, 12, '#FFFDF4'); s.rect(0, 0, EW - 8, 1, '#FFFFFF'); s.rect(4, 4, 18, 1, '#BFCDE4'); s.rect(4, 8, 22, 1, '#BFCDE4'); s.rect(EW - 9, 0, 1, 12, '#EBD6AA'); p.paste(s, 5, 6)
    p.paste(q, 1, 1 + T)
    if not op:
        for x, y in ((1, 1), (EW, 1), (1, EH), (EW, EH)): p.set(x, y, None)
    return p.outline(INK)
def stack(k):
    """后面还压着几封"""
    a, b, c, ln = TINT[k]; p = Px(12, 30); 
    for i in range(3): p.rect(1 + i * 3, 3 + i * 3, 3, 26 - i * 5, (b, c, ln)[i])
    return p.outline(INK)

def fold(k):
    """塞进去之前：0 信纸对折了一半，1 塞进信封、封口掀着，2 封好的背面，贴着一颗小爱心"""
    a, b, c, ln = TINT['a']; W, H = 60, 40
    if k == 0:
        p = Px(W + 2, H + 14)
        for y in range(H + 12):
            for x in range(W): p.set(1 + x, 1 + y, '#FFFFFF' if y < 1 else '#F0DFB8' if y in (18, 34) else '#F9EDD0' if 19 <= y < 34 or y > H + 9 else '#FFFDF4')
        for i in range(3): p.rect(7, 6 + i * 4, 40 - i * 7, 1, '#BFCDE4')
        for i in range(2): p.rect(7, 39 + i * 5, 36 - i * 9, 1, '#BFCDE4')
        return p.outline(EDGE)
    T = 20 if k == 1 else 0; p = Px(W + 2, H + 2 + T); q = Px(W, H)
    for y in range(H):
        for x in range(W): q.set(x, y, a if y < 1 or x < 1 else c if y > H - 3 else c if th(x, y) < (y / H - .6) * .5 else b)
    for i in range(int(W * .46)): q.set(i, H - 1 - int(i * .72), ln); q.set(W - 1 - i, H - 1 - int(i * .72), ln)
    if k == 1:
        f = Px(W, T)
        for y in range(T):
            half = W / 2 * (y + 1) / T
            for x in range(int(W / 2 - half), int(W / 2 + half)): f.set(x, y, c if x > W / 2 - half + 1.5 and x < W / 2 + half - 2.5 else ln)
        p.paste(f, 1, 1); p.rect(6, 12, W - 10, 16, '#FFFDF4'); p.rect(6, 12, W - 10, 1, '#FFFFFF'); p.rect(12, 16, 30, 1, '#BFCDE4'); p.paste(q, 1, T + 1)
        for x in range(W):                                          # 开口往下凹
            z = int(8 - abs(x - W / 2) / (W / 2) * 8)
            for y in range(z): p.set(1 + x, T + 1 + y, '#FFFDF4' if 5 <= x < W - 5 else c)
            p.set(1 + x, T + 1 + z, ln)
        return p.outline(INK)
    for i in range(W // 2):
        y = int(i * 24 / (W / 2)); q.set(i, y, ln); q.set(W - 1 - i, y, ln); q.set(i, y + 1, a); q.set(W - 1 - i, y + 1, a)
    p.paste(q, 1, 1); s = heart(); p.paste(s, 1 + W // 2 - s.w // 2, 19); return p.outline(INK)
def heart():
    return art(('.##.##.', '#hr#rr#', '#hrrrd#', '#rrrrd#', '.#rrd#.', '..#d#..', '...#...'), {'#': '#6E1F24', 'h': '#F8A8A0', 'r': '#E5503F', 'd': '#A8352E'})

# 大信箱：和地图上那只是同一只（红的拱顶、棕木桩、黄旗杆），放大重画
BW, BH = 60, 80
RED = ['#F8A8A0', '#E5503F', '#D9483B', '#B53C33', '#8E2A2C']
def arch(x, y, x0, w, top, bot):
    """拱门形：上半圆、下方块"""
    cx = x0 + w / 2; r = w / 2
    if y >= top + r: return x0 <= x < x0 + w and y < bot
    return math.hypot(x + .5 - cx, y + .5 - (top + r)) < r
def box(open_):
    p = Px(BW, BH)
    for x in range(24, 34):                                         # 木桩
        for y in range(46, 78): p.set(x, y, WOOD[1] if x < 26 else WOOD[4] if x > 31 else WOOD[2] if (y + x) % 9 else WOOD[3])
    p.rect(20, 44, 20, 4, WOOD[1]); p.rect(20, 47, 20, 1, WOOD[4])
    for x in range(12, 46):                                         # 桩脚一小堆雪由 snow 那张盖上；这里是影子
        for y in range(76, 80):
            if ((x - 29) / 17) ** 2 + ((y - 78) / 2.4) ** 2 < 1 and not p.on(x, y): p.set(x, y, '#2B2228', 70)
    X0, W, T, B = 6, 26, 8, 44; DX = 20
    for y in range(BH):                                             # 筒身：往右边伸出去
        for x in range(BW):
            hit = [i for i in range(DX + 1) if arch(x - i, y, X0, W, T, B)]
            if not hit: continue
            v = (y - T) / (B - T); i = hit[0]
            c = RED[0] if v < .07 else RED[1] if v < .3 - .06 * th(x, y) else RED[2] if v < .62 - .08 * th(x, y) else RED[3] if v < .93 else RED[4]
            if x > X0 + W + DX - 3: c = RED[3] if v < .7 else RED[4]
            p.set(x, y, c)
    for y in range(BH):
        for x in range(BW):
            if arch(x, y, X0, W, T, B):
                e = not arch(x - 2, y - 2, X0, W - 4, T, B - 4) or False
                inn = arch(x - 2, y - 2, X0, W - 4, T, B - 4)
                if open_: p.set(x, y, ramp(['#1E1624', '#2E2130', '#3E2A32', '#523634'], max(0, (y - 14) / 34), x, y, .8) if inn else RED[4])
                else:
                    u = (x - X0) / W; v = (y - T) / (B - T)
                    p.set(x, y, RED[4] if not inn else RED[0] if u + v < .42 and u < .3 else RED[1] if u + v < 1.0 + .1 * th(x, y) else RED[2])
    if open_:                                                       # 门放下来，朝我们躺着
        for y in range(44, 58):
            k = (y - 44) / 14
            for x in range(BW):
                if abs(x + .5 - (X0 + W / 2 - 1)) < (W / 2) * math.sqrt(max(0, 1 - (max(0, k - .35) / .66) ** 2)): p.set(x, y, RED[0] if y == 44 else RED[1] if k < .5 else RED[2])
    else:
        p.rect(X0 + 6, 22, W - 12, 3, INK); p.rect(X0 + 6, 25, W - 12, 1, RED[0]); p.rect(X0 + 11, 33, 4, 4, '#FFD85C'); p.rect(X0 + 13, 35, 2, 2, '#D98235'); p.rect(X0 + 11, 33, 1, 1, '#FFFBE0')
    return p.outline(INK)
def box_snow():
    """冬天：顶上一层雪，桩脚一小堆"""
    p = Px(BW, BH); r = random.Random(3); b = box(False)
    for x in range(BW):
        ys = [y for y in range(40) if b.on(x, y)]
        if not ys or x > 52: continue
        t = ys[0]; d = 4 + (2 if math.sin(x * .55) > .3 else 0) + (1 if math.sin(x * 1.3) > .6 else 0); d = d if 12 < x < 48 else max(2, d - 2)
        for k in range(-2, d): p.set(x, t + k, SNOW[0] if k < d - 3 else SNOW[1] if k < d - 1 else SNOW[2])
    p.fill(lambda x, y: None if ((x - 29) / 15) ** 2 + ((y - 79) / 6) ** 2 > 1 else SNOW[0] if y < 76 else SNOW[1] if y < 78 else SNOW[2])
    return p.outline(INK)
def bflag(k):
    """大信箱侧面的旗：0 平放，1 2 往上转，3 竖直，4 5 竖着飘。转轴在左下 (3, 27)"""
    p = Px(32, 42); ax, ay = 4, 27; ang = (4, 38, 68, 90, 90, 90)[k] * math.pi / 180; dx, dy = math.cos(ang), -math.sin(ang)
    for i in range(23):
        for w in (0, 1): 
            x = ax + dx * i - dy * w * .9; y = ay + dy * i + dx * w * .9; p.set(round(x), round(y), '#FFE28A' if w else '#D98235')
    wave = (0, 1, -1)[(k - 3) if k > 3 else 0]
    for i in range(110):                                            # 旗面：沿着杆的上半截，往杆的右下方展开
        a = i % 10; b = i // 10
        lx = 12 + a; ly = 2 + b + (0 if k < 4 else 0)
        x = ax + dx * lx - dy * ly; y = ay + dy * lx + dx * ly + (0 if k < 4 else round(1.1 * math.sin(b * .8 + (0 if k == 4 else 2))))
        c = '#9CD4F4' if a == 9 else '#3F70A8' if a == 0 or b == 10 else '#5B96CC' if (b < 7 if k != 5 else b > 3) else '#4A83BC'
        p.set(round(x), round(y), c); p.set(math.floor(x), math.floor(y), c) if k in (1, 2) else None
    p.ell(ax + .5, ay + .5, 2, 2, '#C9D2EE'); return p.outline(INK)

def bin_(op):
    """废纸篓：编的，掀着边"""
    p = Px(20, 22); t = 6
    for y in range(t, 20):
        k = (y - t) / 14; l = 3 + k * 2.4; r = 17 - k * 2.4
        for x in range(20):
            if l <= x + .5 <= r: p.set(x, y, WOOD[3] if (x + y) % 4 == 0 else WOOD[0] if (x - y) % 4 == 0 else WOOD[1] if x < 9 else WOOD[2])
    p.ell(10, t, 8, 2.6, WOOD[1]); p.ell(10, t, 6, 1.5, '#3E2A32')
    if op: p.poly([(7, 6), (6, 2), (10, 0), (14, 2), (13, 6)], '#FFFDF4'); p.line(8, 3, 11, 5, '#DBC08E'); p.line(11, 2, 12, 5, '#DBC08E')
    return p.outline(INK)
def ball():
    p = Px(18, 17); p.poly([(3, 5), (7, 1), (13, 2), (16, 7), (15, 13), (9, 16), (3, 13), (1, 9)], lambda x, y: '#FFFDF4' if x + y < 14 else '#F0DFB8' if x + y < 21 else '#DBC08E')
    for a in ((4, 6, 9, 8), (9, 8, 13, 4), (9, 8, 7, 14), (9, 8, 14, 11), (4, 11, 7, 9)): p.line(*a, '#C3A26E')
    return p.outline(INK)

def env_w():
    """徽章、泡泡里的小信封：正面，右上一枚爱心邮票"""
    a, b, c, ln = TINT['c']; q = Px(16, 12)
    for y in range(12):
        for x in range(16): q.set(x, y, '#FFFFFF' if y < 1 or x < 1 else c if y > 10 else '#EEF7FF')
    q.rect(2, 4, 5, 1, ln); q.rect(2, 6, 6, 1, ln); q.rect(2, 8, 4, 1, ln); q.rect(9, 2, 6, 6, '#F9D2D6'); 
    for x, y in ((10, 3), (13, 3), (10, 4), (11, 4), (12, 4), (13, 4), (11, 5), (12, 5), (10, 3)): q.set(x, y, '#E5503F')
    r = Px(18, 14); r.paste(q, 1, 1); return r.outline(INK)
def wbubble():
    p = Px(26, 24)
    def f(x, y):
        if y < 19: qx = max(4 - x + 1, 0, x - 21); qy = max(5 - y, 0, y - 14); return '#FFF8E6' if math.hypot(qx, qy) < 4.2 and 1 < x < 25 else None
        return '#FFF8E6' if abs(x - 13) < 22.5 - y else None
    p.fill(f)
    for x in range(26):
        for y in (17, 18):
            if p.on(x, y): p.set(x, y, '#EBD6AA')
    p.outline(INK); p.paste(env_w(), 4, 3); return p
def wflag(k):
    """地图上的小蓝旗：r0 r1 往上升，f0 f1 竖着飘。大小、旗杆位置和旧信那面红旗一样"""
    p = Px(12, 15)
    if k in ('r0', 'r1'):
        if k == 'r0': p.rect(2, 12, 9, 2, '#DCD6CC'); p.rect(2, 13, 9, 1, '#8D8CA2'); p.rect(6, 7, 5, 5, '#5B96CC'); p.rect(10, 7, 1, 5, '#9CD4F4'); p.rect(6, 7, 1, 5, '#3F70A8')
        else:
            for i in range(9): p.set(2 + i * .75, 13 - i, '#DCD6CC'); p.set(3 + i * .75, 13 - i, '#8D8CA2')
            p.poly([(6, 5), (9, 3), (12, 8), (8, 10)], '#5B96CC'); p.line(6, 5, 9, 3, '#9CD4F4')
        return p.outline(INK)
    w = k == 'f1'; p.rect(2, 1, 2, 13, '#DCD6CC'); p.rect(3, 1, 1, 13, '#8D8CA2')
    for x in range(7):
        y = 2 + ([0, 0, 1, 1, 1, 0, 0] if w else [0, 0, 0, 1, 1, 1, 1])[x]
        for j in range(5): p.set(4 + x, y + j, '#9CD4F4' if j == 0 else '#3F70A8' if j == 4 or x == (3 if w else 5) else '#5B96CC')
    return p.outline(INK)

ANIMS = {'post_flag': {'frames': ['pw_f0', 'pw_f1'], 'fps': 4}}
def frames():
    f = [('card', card(), {}), ('blank', blank(), {}), ('mark', mark(), {})] + [('stamp_' + k, stamp(k), {}) for k in 'abcd'] + [('pmini_' + k, stamp(k, 18, 19), {}) for k in 'abcd']
    f += [('env_' + k, env(k), {}) for k in 'abcd'] + [('open_' + k, env(k, True), {}) for k in 'abcd'] + [('stack', stack('c'), {})]
    f += [('fold_%d' % i, fold(i), {}) for i in range(3)] + [('box', box(False), {}), ('box_open', box(True), {}), ('box_snow', box_snow(), {})] + [('bflag_%d' % i, bflag(i), {}) for i in range(6)]
    f += [('bin', bin_(False), {}), ('bin_open', bin_(True), {}), ('ball', ball(), {}), ('env_w', env_w(), {})] + [('d' + c, glyph(c), {}) for c in GL]
    # 地图上用的，名字不和别的图集撞（地图按名字在所有图集里找）
    f += [('pw_bubble', wbubble(), {})] + [('pw_' + k, wflag(k), {}) for k in ('r0', 'r1', 'f0', 'f1')]
    return f
fr = frames(); im, js = pack(fr, 320)
im.save(D + '/post.png', optimize=True)
json.dump({'image': 'post.png?' + V, 'size': [im.width, im.height], 'frames': js, 'anims': ANIMS}, open(D + '/post.json', 'w'), separators=(',', ':'))
print('post', im.size, len(js), os.path.getsize(D + '/post.png'))
if len(sys.argv) > 1: im.resize((im.width * 4, im.height * 4), 0).save(os.path.join(sys.argv[1], 'post-4x.png')); o = Image.new('RGBA', im.size, (96, 120, 96, 255)); o.alpha_composite(im); o.resize((im.width * 4, im.height * 4), 0).save(os.path.join(sys.argv[1], 'post-bg.png'))
