"""信里的小画：棕色的笔一笔一笔勾的，淡淡上一层水彩，颜色总有点画出线外。"""
from common import *
PEN, PEN2, PALE = '#5C3A26', '#8E6443', '#C9A878'
class Sk(Px):
    def __init__(s, w, h, seed=1): super().__init__(w, h); s.r = random.Random(seed)
    def curve(s, pts, closed=False, n=9):
        P = list(pts); out = []; m = len(P)
        for i in range(m if closed else m - 1):
            a, b, c, d = (P[(i + k) % m] if closed else P[max(0, min(m - 1, i + k))] for k in (-1, 0, 1, 2))
            for j in range(n):
                t = j / n; out.append(tuple(.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (-a[q] + 3 * b[q] - 3 * c[q] + d[q]) * t ** 3) for q in (0, 1)))
        out.append(P[0] if closed else P[-1]); return out
    def pen(s, pts, c=PEN, closed=False, smooth=True, skip=.05, thick=0):
        """一笔：转弯处会断一下，偶尔重一点"""
        L = s.curve(pts, closed) if smooth and len(pts) > 2 else list(pts) + ([pts[0]] if closed else []); last = None; gap = 0; k = 0
        for (x0, y0), (x1, y1) in zip(L, L[1:]):
            m = max(1, int(max(abs(x1 - x0), abs(y1 - y0)) + .5))
            for i in range(m):
                x = int(round(x0 + (x1 - x0) * i / m)); y = int(round(y0 + (y1 - y0) * i / m))
                if (x, y) == last: continue
                last = (x, y); k += 1
                if gap: gap -= 1; continue
                if s.r.random() < skip * .35 and k > 4: gap = 1; continue
                s.set(x, y, c)
                if thick and s.r.random() < thick: s.set(x, y + 1, c)
    def wash(s, shape, cols, box=None, k=1.0):
        """一层水彩：shape(x, y) 给 0..1（1 = 最浓），cols 从浓到淡；边上毛毛的，中间留一点纸色"""
        x0, y0, x1, y1 = box or (0, 0, s.w, s.h)
        for y in range(max(0, int(y0)), min(s.h, int(y1))):
            for x in range(max(0, int(x0)), min(s.w, int(x1))):
                v = shape(x + .5, y + .5)
                if v is None or v <= 0: continue
                v = v * k + .07 * math.sin(x * .9 + y * .5) + .06 * math.sin(y * 1.1 - x * .3)
                if v < .10 * (1 + th(x, y)): continue
                i = len(cols) - 1 - max(0, min(len(cols) - 1, int(v * len(cols) + (th(x, y) - .5) * .7))); s.set(x, y, cols[i])
    def ellw(s, cx, cy, rx, ry, cols, k=1.0, lx=-.35, ly=-.4):
        def f(x, y):
            u = (x - cx) / rx; v = (y - cy) / ry; d = math.hypot(u, v)
            return None if d > 1 else min(1, .30 + .62 * math.hypot(u - lx, v - ly) / 1.35)
        s.wash(f, cols, (cx - rx - 1, cy - ry - 1, cx + rx + 2, cy + ry + 2), k)
    def polyw(s, pts, cols, k=.7, grad=(0, 0)):
        from PIL import ImageDraw, Image as I
        m = I.new('L', s.im.size); ImageDraw.Draw(m).polygon([(int(x), int(y)) for x, y in pts], fill=1); q = m.load(); ys = [y for _, y in pts]; xs = [x for x, _ in pts]
        s.wash(lambda x, y: k + grad[0] * (x - xs[0]) / 40 + grad[1] * (y - min(ys)) / 40 if q[int(x), int(y)] else None, cols, (min(xs), min(ys), max(xs) + 1, max(ys) + 1))
    def hatch(s, x0, y0, x1, y1, step=3, c=PEN2, mask=None):
        for i in range(int(x0 + y0), int(x1 + y1), step):
            for x in range(int(x0), int(x1)):
                y = i - x
                if y0 <= y < y1 and (not mask or mask(x, y)) and s.r.random() < .85: s.set(x, y, c)
W_RED = ['#C9695A', '#DE9480', '#EDBBA2']; W_BLUE = ['#6F8FB8', '#97B2CE', '#C0D0D8']; W_GREEN = ['#6F9460', '#97B27E', '#C2CE9E']; W_YEL = ['#E0A640', '#EFC468', '#F6DC9A']
W_PUR = ['#9A78AE', '#B99CC4', '#D8C4D2']; W_BRN = ['#A87C52', '#C79E70', '#DEC094']; W_INK = ['#5A648E', '#8088A8', '#ABAFC0']; W_MINT = ['#6FB09A', '#99CBB2', '#C6E0C4']
def bell(s, cx, y0, h, cols, snow=False, tilt=0, light=False):
    """钟：吊环、肩、口沿、锤"""
    H = h; w = h * .46
    def P(u, v): x = u * w; y = v * H; c, q = math.cos(tilt), math.sin(tilt); return (cx + x * c - y * q, y0 + x * q + y * c)
    L = [P(-.30, .06), P(-.52, .14), P(-.60, .42), P(-.70, .66), P(-1, .84)]; Rr = [P(1, .84), P(.70, .66), P(.60, .42), P(.52, .14), P(.30, .06)]
    full = s.curve(L) + s.curve(Rr); s.polyw(full, cols, .62, (.5, .1)); s.pen(L); s.pen(Rr, skip=.02, thick=.5); s.pen([P(-.30, .06), P(0, .02), P(.30, .06)])
    s.pen([P(-1, .84), P(-.4, .92), P(.4, .92), P(1, .84)], thick=.4); s.pen([P(-.96, .82), P(-.3, .76), P(.4, .76), P(.96, .82)], PEN2); s.pen([P(-.56, .30), P(0, .34), P(.56, .30)], PEN2)
    s.pen([P(-.12, .02), P(-.14, -.08), P(0, -.12), P(.14, -.08), P(.12, .02)]); a = P(0, .97); s.ellw(a[0], a[1], h * .07 + .6, h * .07 + .6, W_BRN); s.pen([(a[0] - 2, a[1]), (a[0], a[1] + h * .06), (a[0] + 2, a[1])])
def star(s, cx, cy, r, cols=W_YEL, a=-90, face=None, pen=PEN):
    p = [(cx + math.cos(math.radians(a + i * 36)) * (r if i % 2 == 0 else r * .5), cy + math.sin(math.radians(a + i * 36)) * (r if i % 2 == 0 else r * .5)) for i in range(10)]
    s.polyw(p, cols, .72, (.3, .3)); s.pen(p, pen, True, False, .01)
    if face == 'zz':
        for q in (-1, 1): s.pen([(cx + q * r * .3 - 1, cy), (cx + q * r * .3, cy + 1), (cx + q * r * .3 + 1, cy)], pen, skip=0)
        s.set(cx, cy + r * .28, pen)
def flake(s, x, y, c='#97B2CE'):
    for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)): s.set(x + a, y + b, c)
# ------------------------------------------------ 第一封信的四张（各 60×46）
def s_house():
    s = Sk(60, 46, 3); s.wash(lambda x, y: .5 - abs(y - 41) / 9 if 4 < x < 56 else None, W_BLUE)
    s.polyw([(16, 22), (46, 22), (46, 40), (16, 40)], W_BRN, .3); s.polyw([(9, 23), (18, 8), (44, 8), (53, 23)], W_RED, .75, (.4, 0)); s.polyw([(27, 40), (27, 29), (31, 26), (35, 29), (35, 40)], W_BRN, 1)
    s.pen([(9, 23), (18, 8), (44, 8), (53, 23), (9, 23)], smooth=False); s.pen([(16, 23), (16, 40)], smooth=False); s.pen([(46, 23), (46, 40)], smooth=False); s.pen([(6, 41), (20, 40), (40, 41), (56, 40)])
    s.pen([(27, 40), (27, 29), (31, 26), (35, 29), (35, 40)]); s.set(33, 34, PEN); s.pen([(38, 28), (43, 28), (43, 33), (38, 33)], PEN2, True, False); s.pen([(19, 28), (24, 28), (24, 33), (19, 33)], PEN2, True, False); s.wash(lambda x, y: .9 if 19 < x < 24 and 28 < y < 33 else None, W_YEL)
    for y in (13, 18): s.pen([(15, y), (30, y + 1), (48, y)], '#A8503F', skip=.3)
    s.pen([(38, 8), (38, 3), (42, 3), (42, 8)], smooth=False); s.pen([(41, 1), (44, -1)], PEN2)
    s.pen([(10, 41), (10, 34)], smooth=False); s.wash(lambda x, y: .9 if 7 < x < 14 and 30 < y < 35 else None, W_RED); s.pen([(7, 30), (13, 30), (13, 34), (7, 34)], PEN, True, False)
    return s
def s_turnip():
    s = Sk(60, 46, 5)
    for a, b, m in ((-15, 3, 0), (-6, 1, 1), (6, 1, 0), (15, 5, 1)):
        x1 = 30 + a; c = W_GREEN; mx = 30 + a * .45; s.polyw(s.curve([(29, 20), (mx - 3, 11), (x1 - 3, b + 3), (x1, b), (x1 + 3, b + 5), (mx + 3, 13), (31, 20)]), c, .75, (.2, .2)); s.pen([(29, 20), (mx - 3, 11), (x1 - 3, b + 3), (x1, b), (x1 + 3, b + 5), (mx + 3, 13), (31, 20)]); s.pen([(30, 19), (mx, 11), (x1, b + 3)], '#4F7348')
    def f(x, y):
        u = (x - 30) / 15; v = (y - 29) / 11; return None if math.hypot(u, v) > 1 else max(.02, .95 - (y - 18) / 13 + .3 * max(0, u))
    s.wash(f, W_PUR, (14, 17, 46, 42)); s.pen([(30, 18), (18, 20), (15, 28), (20, 37), (28, 41), (30, 45)], thick=.3); s.pen([(30, 18), (42, 20), (45, 28), (40, 37), (32, 41), (30, 45)], thick=.5); s.pen([(20, 24), (22, 22)], '#FFF8E6', smooth=False)
    s.hatch(36, 28, 44, 37, 3, '#B99CC4', lambda x, y: math.hypot((x - 30) / 14, (y - 29) / 10) < 1); s.pen([(4, 40), (10, 39), (14, 41)], PEN2); s.pen([(46, 41), (51, 39), (57, 40)], PEN2); return s
def s_egg():
    s = Sk(60, 46, 7)
    s.ellw(30, 36, 23, 8, W_YEL, .8); s.wash(lambda x, y: None if math.hypot((x - 30) / 12.5, (y - 21) / (17 if y < 21 else 14)) > 1 else .25 + .5 * max(0, (x - 24) / 18) + .2 * max(0, (y - 20) / 14), ['#8FB6C8', '#BFD6D6', '#E6EBDA'], (16, 3, 44, 36))
    s.pen([(30, 4), (21, 11), (17.5, 22), (21, 32)], thick=.3); s.pen([(30, 4), (39, 11), (42.5, 22), (39, 32)], thick=.4)
    for x, y, r in ((25, 15, 2.2), (34, 21, 2.8), (26, 27, 1.8), (35, 11, 1.4)): s.ellw(x, y, r, r, W_BLUE, 1.3)
    s.pen([(7, 33), (14, 38), (30, 41), (46, 38), (53, 33)], thick=.5); s.pen([(9, 39), (20, 44), (40, 44), (51, 39)]); s.pen([(7, 33), (9, 39)], smooth=False); s.pen([(53, 33), (51, 39)], smooth=False)
    for i in range(13): x = 8 + i * 3.6; s.pen([(x, 34 + 6 * math.sin(i / 12 * math.pi)), (x + (4 if i % 2 else -2), 40 + 3 * math.sin(i / 12 * math.pi))], ('#A87C38', PEN2, '#C79E50')[i % 3], smooth=False)
    s.pen([(3, 31), (9, 35)], '#A87C38', smooth=False); s.pen([(57, 30), (50, 35)], '#A87C38', smooth=False)
    s.pen([(44, 17), (52, 12), (56, 14)], PEN2, skip=0); s.pen([(45, 20), (52, 17)], PEN2, skip=0); return s     # 一只手摸过来的意思：两道动线
def s_bell():
    s = Sk(60, 46, 9); s.wash(lambda x, y: .62 - math.hypot((x - 30) / 30, (y - 22) / 25) * .6, ['#8E96B4', '#B4B6C4', '#D8D0C0'])
    s.polyw([(8, 13), (30, 2), (52, 13)], W_INK, .8); s.pen([(6, 13), (30, 2), (54, 13)], smooth=False, thick=.3); s.pen([(6, 14), (54, 14)], smooth=False, thick=.4); s.wash(lambda x, y: .1 if abs(y - (13 - (24 - abs(x - 30)) * .46)) < 1.6 else None, ['#FFF8E6'] * 3)
    for x in (12, 47): s.pen([(x, 15), (x, 42)], smooth=False); s.pen([(x + 2, 15), (x + 2, 42)], smooth=False); s.polyw([(x, 15), (x + 2, 15), (x + 2, 42), (x, 42)], W_BRN, .8)
    bell(s, 30, 18, 22, ['#6C6E92', '#9294AE', '#B8B6C2']); s.pen([(4, 43), (20, 42), (42, 43), (56, 42)]); s.wash(lambda x, y: .1 if 42 < y < 45 and 3 < x < 57 else None, ['#FFF8E6'] * 3)
    s.pen([(38, 20), (36, 24), (39, 23), (37, 27)], '#FFF8E6', skip=0)
    for x, y in ((6, 22), (20, 30), (42, 34), (55, 24), (17, 19), (4, 34), (57, 36), (24, 40)): flake(s, x, y, '#FFFFFF')
    return s
# ------------------------------------------------ 后面几封的大画（132×84）
def L_hatched():
    s = Sk(132, 84, 11); s.wash(lambda x, y: .55 - math.hypot((x - 66) / 66, (y - 46) / 44) * .6, ['#E8C88A', '#F0DCB0', '#F4E6C4'])
    # 远处的钟亭
    s.polyw([(92, 24), (108, 12), (124, 24)], W_INK, .55); s.pen([(90, 25), (108, 12), (126, 25), (90, 25)], PEN2, smooth=False); 
    for x in (95, 120): s.pen([(x, 26), (x, 52)], PEN2, smooth=False)
    bell(s, 108, 28, 17, W_YEL); s.pen([(84, 53), (108, 52), (131, 53)], PEN2)
    for r, a in ((14, 0), (19, 1)): 
        for q in (-1, 1): s.pen([(108 + q * r, 32), (108 + q * (r + 2), 37), (108 + q * r, 42)], '#C79E50', skip=0)
    # 破开的蛋壳和小家伙
    s.ellw(42, 46, 20, 19, W_YEL, .85); s.pen([(24, 52), (22, 42), (28, 31), (42, 27), (56, 31), (62, 42), (60, 52)], thick=.4)
    s.polyw([(40, 28), (38, 21), (43, 24), (45, 17), (47, 28)], W_YEL, .8); s.pen([(40, 27), (37, 21), (42, 23), (45, 16), (47, 26)], smooth=False)
    for q in (-1, 1): s.p[42 + q * 7, 40] = rgb(PEN); s.rect(42 + q * 7 - 1, 39, 3, 4, PEN); s.set(42 + q * 7, 39, '#FFF8E6'); s.ellw(42 + q * 12, 45, 3, 2, W_RED, .9)
    s.polyw([(39, 43), (45, 43), (42, 47)], ['#D98235'] * 3, 1); s.pen([(39, 43), (42, 47), (45, 43)], skip=0); s.pen([(39, 43), (45, 43)], skip=0, smooth=False)
    def shell(x, y):
        z = 53 + (4 if int(x / 6) % 2 else -2) * (1 - abs((x % 6) - 3) / 3); return None if math.hypot((x - 42) / 24, (y - 52) / 21) > 1 or y < z else .25 + max(0, (x - 40) / 40)
    s.wash(shell, ['#8FB6C8', '#BFD6D6', '#E6EBDA'], (16, 48, 68, 76)); z = [(18 + i * 6, 56 if i % 2 else 50) for i in range(9)]; s.pen(z, smooth=False, skip=.02, thick=.3); s.pen([(18, 51), (22, 65), (34, 73), (50, 73), (62, 65), (66, 51)], thick=.5)
    for x, y, r in ((30, 63, 2.6), (44, 67, 3), (55, 60, 2.2)): s.ellw(x, y, r, r, W_BLUE, 1.3)
    s.pen([(6, 75), (30, 76), (70, 75), (96, 76)]); s.hatch(24, 76, 66, 80, 4)
    s.polyw([(70, 70), (76, 62), (82, 71)], ['#8FB6C8', '#BFD6D6', '#E6EBDA'], .5); s.pen([(70, 71), (73, 64), (76, 66), (79, 63), (82, 71), (70, 71)], smooth=False)
    for i, (x, y) in enumerate(((78, 58), (86, 62), (94, 57), (101, 61))): s.set(x, y, PEN2); s.set(x + 2, y, PEN2); s.set(x + 1, y + 2, PEN2)         # 去广场的小脚印
    return s
def L_stars():
    s = Sk(132, 84, 13); s.wash(lambda x, y: 1.02 - (abs(x - 66) / 66) ** 2.2 * .95 - max(0, y - 34) / 52, ['#5C6CA4', '#8898BE', '#B8C0CE', '#DAD6CC'])
    s.polyw([(46, 32), (66, 14), (86, 32)], W_BRN, .9); s.pen([(42, 33), (66, 13), (90, 33)], smooth=False, thick=.4); s.pen([(42, 33), (90, 33)], smooth=False, thick=.4)
    for x in (48, 82): s.polyw([(x, 34), (x + 3, 34), (x + 3, 68), (x, 68)], W_BRN, .8); s.pen([(x, 34), (x, 68)], smooth=False); s.pen([(x + 3, 34), (x + 3, 68)], smooth=False)
    bell(s, 67, 37, 25, W_YEL, tilt=.22); s.pen([(38, 69), (66, 68), (94, 69)], thick=.5); s.polyw([(38, 69), (94, 69), (98, 75), (34, 75)], W_BRN, .4); s.pen([(34, 75), (98, 75)], smooth=False)
    for q in (-1, 1):
        for r in (19, 24): s.pen([(66 + q * r, 42), (66 + q * (r + 3), 48), (66 + q * r, 54)], '#FFE28A', skip=0)
    for x, y, r in ((14, 20, 6), (30, 44, 5), (112, 16, 6.5), (104, 46, 5), (122, 60, 4.5), (12, 60, 5), (36, 10, 4), (92, 9, 4)):
        for k in range(4, 13): 
            if k % 2: s.set(x - (k * .55 if x < 66 else -k * .55), y - k - r * .3, '#FFF0B8')
        star(s, x, y, r)
    # 地上的篮子：接星星
    s.polyw([(106, 70), (126, 70), (123, 81), (109, 81)], W_BRN, .8); s.pen([(106, 70), (126, 70), (123, 81), (109, 81)], PEN, True, False); s.pen([(108, 70), (116, 61), (124, 70)]); s.pen([(107, 75), (125, 75)], PEN2, smooth=False); star(s, 113, 69, 3.5); star(s, 120, 68, 3.2)
    s.pen([(3, 81), (30, 80), (70, 81), (104, 80)]); return s
def L_slime():
    s = Sk(132, 84, 17); s.wash(lambda x, y: .5 - math.hypot((x - 66) / 70, (y - 50) / 44) * .5, ['#C8D8B8', '#DCE2C4', '#EFE6C8'])
    def f(x, y):
        v = (y - 50) / 36; u = (x - 62) / 43; return None if y > 75 or (math.hypot(u, v) > 1 if y < 50 else abs(u) > .99) else .22 + .62 * math.hypot(u + .35, v * .8 + .45) / 1.3
    s.wash(f, W_MINT, (16, 10, 110, 77)); s.pen([(20, 73), (18, 56), (26, 32), (44, 17), (62, 14), (82, 18), (98, 32), (106, 56), (104, 73)], thick=.4); s.pen([(20, 73), (34, 76), (48, 73), (64, 76), (82, 74), (96, 76), (104, 73)], thick=.4)
    s.pen([(30, 36), (36, 27), (45, 22)], '#FFFBE8', skip=0, thick=1); s.pen([(28, 42), (28, 40)], '#FFFBE8', skip=0)
    for x, y, r, a in ((50, 58, 7, -80), (68, 63, 6, -100), (84, 57, 6.5, -70), (60, 48, 4.5, -95), (76, 48, 4, -85)): star(s, x, y, r, W_YEL, a, None, '#A87C38')
    for q in (-1, 1): s.pen([(62 + q * 13 - 4, 33 - q), (62 + q * 13, 36), (62 + q * 13 + 4, 33 + q)], skip=0, thick=1); s.ellw(62 + q * 21, 40, 4, 2.4, W_RED, .9)
    s.pen([(57, 42), (60, 40), (64, 42), (67, 40)], skip=0); s.ellw(94, 26, 2, 3.4, W_BLUE, 1.4); s.pen([(94, 21), (92, 27), (94, 30), (96, 27), (94, 21)], PEN2, skip=0)
    # 拍一拍：小手掌和动线
    s.polyw(s.curve([(130, 30), (120, 30), (112, 33), (110, 37), (116, 38), (112, 42), (118, 45), (131, 44)]), ['#D9A078', '#EBC09A', '#F4D8B8'], .5); s.pen([(131, 30), (120, 30), (112, 33), (110, 37), (117, 37)], skip=0); s.pen([(114, 38), (111, 41), (118, 42)], skip=0); s.pen([(116, 43), (120, 45), (131, 44)], skip=0)
    s.polyw([(124, 27), (131, 27), (131, 47), (124, 47)], W_RED, .7); s.pen([(124, 27), (131, 27), (131, 47), (124, 47)], PEN, True, False)
    for a in ((105, 26, 101, 22), (109, 23, 107, 18)): s.pen([(a[0], a[1]), (a[2], a[3])], PEN2, smooth=False)
    star(s, 10, 66, 5); s.pen([(20, 60), (15, 57), (11, 59)], PEN2); s.pen([(2, 78), (30, 79), (70, 78), (128, 79)]); s.hatch(24, 78, 102, 82, 5); return s
def L_awake():
    """钟里睡着一颗大星星；右边挂着门牌，上面写你的名字（名字由界面写上去）"""
    s = Sk(132, 84, 19); s.wash(lambda x, y: .95 - math.hypot((x - 42) / 44, (y - 40) / 44) * .9, ['#E8B860', '#F0CC88', '#F5DEB0', '#F6E8C6'])
    bell(s, 40, 10, 58, ['#D9A050', '#E8BC74', '#F2D8A0'], tilt=0); 
    s.wash(lambda x, y: None if math.hypot((x - 40) / 17, (y - 42) / 15) > 1 else .75, ['#5C6CA4', '#7484B0', '#98A4C0'], (20, 26, 60, 60)); s.pen([(23, 42), (28, 30), (40, 27), (52, 30), (57, 42), (52, 54), (40, 57), (28, 54)], PEN2, True)
    star(s, 40, 43, 13, W_YEL, -84, 'zz')
    for i, (x, y, n) in enumerate(((60, 26, 3), (66, 17, 4), (74, 7, 5))): s.pen([(x, y), (x + n, y), (x, y + n), (x + n, y + n)], PEN, smooth=False, skip=0)
    # 门牌
    s.pen([(82, 38), (102, 26), (122, 38)], PEN2, smooth=False); s.set(102, 25, PEN); s.set(101, 25, PEN); s.polyw([(75, 38), (128, 38), (127, 60), (76, 60)], ['#D6B084', '#E4C69C', '#EFD8B4'], .45, (.1, .3)); s.pen([(75, 38), (128, 37), (127, 60), (76, 61)], PEN, True, False, thick=.3)
    s.pen([(78, 57), (100, 58), (124, 57)], '#B98A5C'); s.ellw(84, 72, 4, 3, W_GREEN); s.pen([(80, 73), (84, 69), (89, 72)], '#4F7348'); s.ellw(118, 71, 3, 2.4, W_RED); s.pen([(76, 77), (100, 76), (128, 77)]); s.pen([(6, 78), (30, 79), (62, 78)]); return s
# ------------------------------------------------ 空位上的小提示（22×20，一种淡颜色的笔）
def hint(k):
    s = Sk(22, 20, 23); c = '#D8B27C'
    if k == 'egg': s.pen([(11, 2), (6, 8), (5, 13), (8, 18), (14, 18), (17, 13), (16, 8), (11, 2)], c, skip=0); s.pen([(6, 11), (9, 13), (11, 10), (13, 13), (16, 11)], c, smooth=False, skip=0)
    if k == 'bell': s.pen([(9, 5), (7, 8), (6, 13), (3, 16)], c, skip=0); s.pen([(13, 5), (15, 8), (16, 13), (19, 16)], c, skip=0); s.pen([(3, 16), (19, 16)], c, smooth=False, skip=0); s.pen([(9, 5), (11, 4), (13, 5)], c, skip=0); s.rect(10, 1, 2, 3, c); s.rect(10, 17, 2, 2, c)
    if k == 'slime': s.pen([(2, 17), (2, 11), (6, 5), (11, 3), (16, 5), (20, 11), (20, 17)], c, skip=0); s.pen([(2, 17), (20, 17)], c, smooth=False, skip=0); s.rect(7, 9, 2, 3, c); s.rect(13, 9, 2, 3, c); s.pen([(9, 14), (11, 15), (13, 14)], c, skip=0)
    if k == 'paw':
        s.ell(11, 13.5, 4.6, 3.8, c)
        for x, y in ((4, 9), (8, 5), (14, 5), (18, 9)): s.ell(x, y, 1.8, 2.2, c)
    return s
