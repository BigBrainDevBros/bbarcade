"""自行车的画：停着的车、骑着的人（腿、手、车分层画，上半身到游戏里才从每个人自己的图上接过来）。
   坐标都以车底正中为原点：x 往右，y 往下，最底下那一行是 -1，跟人物的脚底对得上（人物图里 ax = 12、ay = 30）。
   骑着的人要换肤色、衣服、裤子、鞋、车身颜色，所以这几样用标记色画：前四样和 chars.json 的 swap、world/chars.js 的鞋色一样，车身是 F f L。"""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-gift-art')); sys.dont_write_bytecode = True
from px import *
W, H, OX, OY = 40, 46, 20, 42            # 一格多大，原点在格子里的哪儿（帽子最高的也装得下）
INK = OUT
F, FD, FL = '#FF00F0', '#C000B0', '#FF80F8'                    # 车身：本色、暗、亮（标记色）
SKIN, SKIND, SHIRT, SHIRTD, PANT, PANTD, SHOE, SHOED = '#FBD9B5', '#E7B48A', '#E5677D', '#B9445C', '#3A73A0', '#2C5880', '#7E5131', '#4A3020'
RIM, SPOKE, HUB, METAL, METALD = '#C3CEDB', '#8D97A8', '#FFFFFF', '#DCE6F0', '#667085'
SEAT, SEATL = '#5A3A34', '#8A5A48'
BSK, BSKL, BSKD = '#D29A5A', '#F0C383', '#9C6638'
GOLD, GOLDL = '#F0C04B', '#FFF1A8'
SNOW, SNOWD = '#FFFFFF', '#C9DDEE'
PAINT = {'red': ('#D9483B', '#A3302F', '#F58A72'), 'blue': ('#4C93CF', '#2F6AA0', '#9AD2F5'), 'green': ('#57A85C', '#357A48', '#9FDC8E'),
         'yellow': ('#F0B73C', '#C07E26', '#FFE79A'), 'violet': ('#8F74BE', '#654E8A', '#C6B0EA'), 'mint': ('#4DB6A6', '#2F837C', '#A6EBD8')}

class Cell(Px):
    def __init__(s): super().__init__(W, H)
    def s(s, x, y, c): s.set(OX + x, OY + y, c)
    def g(s, x, y): return s.get(OX + x, OY + y)
    def row(s, y, x0, x1, c):
        for x in range(x0, x1 + 1): s.s(x, y, c)
    def box(s, x0, y0, x1, y1, c):
        for y in range(y0, y1 + 1): s.row(y, x0, x1, c)
    def seg(s, x0, y0, x1, y1, c): s.line(OX + x0, OY + y0, OX + x1, OY + y1, c)
    def over(s, o): s.im.alpha_composite(o.im); s.p = s.im.load(); return s

def wheel(c, cx, a):
    """侧面的轮子：12×12，黑胎、亮圈、四根辐条转到 a。cx 是中线（两个像素之间）"""
    cy = -7
    for y in range(-13, -1):
        for x in range(cx - 6, cx + 6):
            d = math.hypot(x + .5 - cx, y + .5 - cy)
            if d < 6.15 and d >= 4.75: c.s(x, y, INK)
            elif d < 4.75 and d >= 3.7: c.s(x, y, RIM)
    if a is not None:
        for i in range(4):
            t = a + i * math.pi / 2
            for r in (1.6, 2.4, 3.2): c.s(math.floor(cx + math.cos(t) * r), math.floor(cy + math.sin(t) * r), SPOKE)
    c.box(cx - 1, cy - 1, cx, cy, METALD); c.s(cx - 1, cy - 1, HUB)

def tube(c, pts, col):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]): c.seg(x0, y0, x1, y1, col)

def side_bike(a=0.4, stand=False, snow=False):
    """侧面的车，车头朝右：弯梁的买菜车，前头一只篮子"""
    base = Cell(); wheel(base, -9, a); wheel(base, 9, a)
    # 后叉：细的，不描边，压在轮子上
    tube(base, [(-9, -8), (-2, -6)], FD); tube(base, [(-9, -8), (-5, -13)], FD)
    # 挡泥板
    mg = Cell(); mg.row(-14, -12, -6, F); mg.s(-13, -13, F); mg.s(-14, -12, FD); mg.s(-5, -13, FD); mg.row(-14, -11, -9, FL)
    # 弯梁、座管、车头管和前叉：粗的，描一圈边
    fr = Cell()
    tube(fr, [(-1, -6), (-4, -13)], FD); tube(fr, [(-2, -6), (-5, -13)], F)
    tube(fr, [(-1, -6), (2, -7), (5, -11), (5, -14)], FD); tube(fr, [(-1, -7), (1, -8), (4, -11), (4, -14)], F)
    tube(fr, [(5, -16), (6, -13), (8, -8)], F); tube(fr, [(6, -16), (7, -13), (9, -8)], FD); fr.s(5, -15, FL); fr.s(5, -14, FL); fr.s(4, -12, FL)
    fr.outline(); mg.outline()
    base.over(mg); base.over(fr); tube(base, [(-9, -8), (-3, -6)], FD); base.box(-10, -8, -9, -7, METALD); base.s(-10, -8, HUB); base.box(8, -8, 9, -7, METALD); base.s(8, -8, HUB)
    bk = Cell(); basket(bk, 7, -18); base.over(bk)
    # 车把：立管、往后弯的把、黑把套；篮子后头一颗金铃铛
    hb = Cell(); hb.box(5, -19, 5, -17, METAL); hb.row(-19, 3, 5, METAL); hb.row(-18, 1, 3, SEATL); hb.outline(); base.over(hb)
    # 座子
    st = Cell(); st.row(-14, -5, -4, METALD); st.row(-15, -8, -2, SEAT); st.row(-16, -8, -3, SEATL); st.outline(); base.over(st)
    base.s(6, -20, GOLD); base.s(5, -20, GOLDL); base.s(5, -21, INK); base.s(6, -21, INK); base.s(4, -20, INK); base.s(7, -20, INK)
    if snow: snow_seat(base)
    if stand: tube(base, [(-3, -5), (-5, -2)], METALD); tube(base, [(-4, -5), (-6, -2)], INK); tube(base, [(-2, -5), (-4, -2)], INK); base.row(-1, -7, -4, INK)
    # 牙盘
    base.box(-2, -7, 0, -5, METALD); base.s(-1, -6, HUB)
    return base
def basket(c, x, y):
    """侧面的藤篮：左上角 (x, y)，7 宽 6 高，上宽下窄"""
    c.row(y, x, x + 6, BSKL)
    for j in range(1, 6):
        inset = 1 if j > 3 else 0
        for i in range(inset, 7 - inset): c.s(x + i, y + j, BSKL if (i + j) % 2 == 0 and j < 5 else BSKD if (i + j) % 2 and j % 2 == 0 else BSK)
    c.row(y + 5, x + 1, x + 5, BSKD); c.outline()
def snow_seat(c):
    c.row(-18, -7, -4, INK); c.s(-8, -17, INK); c.s(-3, -17, INK); c.row(-17, -7, -4, SNOW); c.row(-16, -8, -3, SNOW); c.s(-8, -16, SNOWD); c.s(-3, -16, SNOWD)
    c.row(-19, 8, 12, SNOW); c.s(7, -18, SNOWD); c.row(-18, 8, 11, SNOW); c.row(-18, 12, 13, SNOWD); c.row(-20, 8, 12, INK); c.s(13, -19, INK); c.s(14, -18, INK)
# ---------------------------------------------------------------- 侧面的腿
def foot(k):
    """第 k 拍，近的那只脚踩在哪儿（8 拍一圈，顺时针：车往右走）"""
    t = k * math.pi / 4 - math.pi / 2
    return -0.5 + math.cos(t) * 2.7, -4.9 + math.sin(t) * 2.5
def capsule(c, x0, y0, x1, y1, r, col, dark=None):
    for y in range(int(min(y0, y1) - r - 2), int(max(y0, y1) + r + 2)):
        for x in range(int(min(x0, x1) - r - 2), int(max(x0, x1) + r + 2)):
            px, py = x + .5, y + .5; dx, dy = x1 - x0, y1 - y0; L = dx * dx + dy * dy or 1
            t = max(0, min(1, ((px - x0) * dx + (py - y0) * dy) / L)); d = math.hypot(px - x0 - t * dx, py - y0 - t * dy)
            if d <= r: c.s(x, y, col)
def leg_side(k, near=True, ground=False):
    """一条腿：胯、膝、脚。ground = 停下来，脚撑在地上"""
    c = Cell(); hx, hy = -1.2, -14.0; fx, fy = foot(k)
    if ground: fx, fy = 1.0, -2.5
    A, B = 5.8, 5.6; ax, ay = fx - 0.6, fy - 1.4                       # 脚踝
    d = max(1, min(A + B - 0.05, math.hypot(ax - hx, ay - hy))); base = math.atan2(ay - hy, ax - hx)
    q = math.acos(max(-1, min(1, (A * A + d * d - B * B) / (2 * A * d)))); t = base - q
    kx, ky = hx + math.cos(t) * A, hy + math.sin(t) * A
    col, dk = (PANT, PANTD) if near else (PANTD, PANTD)
    capsule(c, kx, ky, ax, ay, 1.45, dk if near else dk); capsule(c, hx, hy, kx, ky, 1.95, col)
    if near: capsule(c, kx, ky, ax, ay, 1.3, col)
    x, y = int(round(fx)), int(round(fy))
    s1, s2 = (SHOE, SHOED) if near else (SHOED, SHOED)
    c.row(y - 1, x - 2, x + 1, s1); c.row(y, x - 2, x + 2, s2)
    if near:                                                            # 裤腿底下一道暗边
        low = [(i, j) for j in range(-22, 0) for i in range(-9, 9) if c.g(i, j)[:3] == rgb(PANT)[:3] and not c.g(i, j + 1)[3]]
        for i, j in low: c.s(i, j, PANTD)
    c.outline()
    return c

# ---------------------------------------------------------------- 正面、背面：左右对称，中线在 -1 和 0 之间
PEDAL = {0: (-2, 2), 1: (0, 0), 2: (2, -2), 3: (0, 0), 's': (3, 3)}      # 第几拍：左脚、右脚比踏板中间低几像素（s = 停着，都踩在地上）
def mir(c, x, y, col): c.s(x, y, col); c.s(-1 - x, y, col)
def tyre(c, y0, y1, k):
    """正对着看的轮子：4 宽，中间一道亮，胎纹会动"""
    for y in range(y0, y1 + 1):
        e = y in (y0, y1); mir(c, 0, y, '#4A4450' if (y + k) % 3 else '#6E6876')
        if not e: mir(c, 1, y, INK)
    mir(c, 0, y1 + 1, INK); mir(c, 1, y1, INK); mir(c, 1, y0, INK)
def leg_front(side, k, up):
    """正面 / 背面的一条腿：大腿往前伸，看到的是膝盖和小腿。side -1 左 1 右"""
    c = Cell(); d = PEDAL[k][0 if side < 0 else 1]; fy = -4 + d if k != 's' else -2
    X = (lambda x: x) if side > 0 else (lambda x: -1 - x)
    def row(y, a, b, col):
        for x in range(a, b + 1): c.s(X(x), y, col)
    top = -13; knee = max(-11, min(-9, fy - 6))
    if up: row(top, 1, 5, PANT); row(top + 1, 2, 6, PANT)
    else: row(top, 2, 5, PANT); row(top + 1, 3, 6, PANT)
    for y in range(top + 2, fy - 1): row(y, 4 if not up else 3, 6, PANT)
    row(knee, 3, 6, PANT); c.s(X(3 if up else 4), fy - 2, PANTD)
    if not up:
        for y in range(top + 1, knee + 1): c.s(X(6), y, PANTD if side > 0 else PANT)
    for y in range(knee + 1, fy - 1): c.s(X(6 if side > 0 else (4 if not up else 3)), y, PANTD)
    row(fy - 1, 4, 6, SHOE if not up else SHOED); row(fy, 4, 7 if not up else 6, SHOED)
    c.outline(); return c
def front_bike(k, rider=True, snow=False):
    """车头正对着看：轮子、叉、篮子、车把、铃铛、车灯"""
    c = Cell(); t = Cell(); tyre(t, -9, -2, k if isinstance(k, int) else 0); c.over(t)
    fk = Cell()
    for y in range(-11, -4): mir(fk, 2, y, F if y > -10 else FD)
    fk.row(-11, -3, 2, F); fk.row(-12, -2, 1, FL); fk.outline(); c.over(fk)
    c.box(-1, -10, 0, -3, '#4A4450'); 
    for y in range(-10, -2):
        if (y + (k if isinstance(k, int) else 0)) % 3 == 0: c.row(y, -1, 0, '#6E6876')
    b = Cell(); b.row(-15, -5, 4, BSKL)
    for y in range(-14, -9):
        ins = 5 if y < -11 else 4
        for x in range(-ins, ins): b.s(x, y, BSKL if (x + y) % 2 == 0 and y < -10 else BSKD if y % 2 == 0 else BSK)
    b.row(-10, -4, 3, BSKD); b.outline()
    h = Cell()                                                          # 把只露两头，中间让篮子挡住，好看得见衣服
    for x in (-9, -8, 7, 8): h.s(x, -15, SEATL)
    h.s(-8, -16, SEATL); h.s(7, -16, SEATL); h.s(-7, -15, METAL); h.s(6, -15, METAL); h.outline()
    c.over(h); c.over(b)
    if rider:
        for X in ((lambda x: x), (lambda x: -1 - x)): c.s(X(5), -17, SHIRT); c.s(X(6), -17, SHIRTD); c.s(X(5), -16, SHIRTD); c.s(X(7), -17, INK)
    # 篮子前头的车灯、把上的金铃铛
    c.box(-1, -13, 0, -12, GOLDL); c.s(0, -12, GOLD)
    for x, y in ((-1, -14), (0, -14), (-1, -11), (0, -11), (-2, -13), (-2, -12), (1, -13), (1, -12)): c.s(x, y, INK)
    c.s(3, -16, GOLDL); c.s(4, -16, GOLD); c.s(3, -17, INK); c.s(4, -17, INK); c.s(2, -16, INK)
    if rider:                                                           # 手握在把上
        for X in ((lambda x: x), (lambda x: -1 - x)):
            c.s(X(6), -16, SKIN); c.s(X(7), -16, SKIN); c.s(X(6), -15, SKIND); c.s(X(7), -15, SKIND)
            for x, y in ((8, -16), (8, -15), (6, -14), (7, -14)): c.s(X(x), y, INK)
    return c
def back_low(k):
    """背面：后轮、挡泥板、红反光片、车座"""
    c = Cell(); t = Cell(); tyre(t, -10, -2, -k if isinstance(k, int) else 0); c.over(t)
    m = Cell(); m.box(-2, -10, 1, -7, F); m.row(-9, -2, 1, FL); m.s(1, -8, FD); m.s(1, -7, FD); m.outline(); c.over(m)
    c.row(-6, -1, 0, '#FF7A5C'); c.row(-5, -1, 0, '#A3302F')
    s = Cell(); s.row(-12, -4, 3, SEATL); s.row(-11, -3, 2, SEAT); s.outline(); s.row(-14, -5, 4, PANT); s.row(-13, -5, 4, PANTD); s.s(-6, -14, INK); s.s(5, -14, INK); s.s(-6, -13, INK); s.s(5, -13, INK); c.over(s); return c
def back_bar():
    """背面看过去，身子后头露出来的车把两头"""
    h = Cell(); h.row(-17, -8, 7, METAL)
    for X in ((lambda x: x), (lambda x: -1 - x)): h.s(X(7), -16, SEATL); h.s(X(8), -16, SEATL); h.s(X(7), -17, SEATL)
    h.outline(); return h
def back_hands():
    c = Cell()
    for X in ((lambda x: x), (lambda x: -1 - x)):
        c.s(X(6), -16, SKIN); c.s(X(7), -16, SKIN); c.s(X(6), -15, SKIND); c.s(X(7), -15, SKIND)
    c.outline(); return c

# ---------------------------------------------------------------- 分层：a 在上半身后头，b 在上半身前头；LIFT 上半身抬高多少
LIFT = {'side': 7, 'down': 6, 'up': 6}
POSES = [('side', k) for k in range(8)] + [('side', 's')] + [('down', k) for k in (0, 1, 2, 3, 's')] + [('up', k) for k in (0, 1, 2, 3, 's')]
def layers(d, k):
    a, b = Cell(), Cell()
    if d == 'side':
        n = 4 if k == 's' else k
        a.over(leg_side((n + 4) % 8, False)); a.over(side_bike(0.4 if k == 's' else k * math.pi / 8)); b.over(leg_side(n, True, k == 's'))
    elif d == 'down': b.over(leg_front(-1, k, False)); b.over(leg_front(1, k, False)); b.over(front_bike(k))
    else: a.over(back_bar()); a.over(leg_front(-1, k, True)); a.over(leg_front(1, k, True)); a.over(back_low(k)); b.over(back_hands())
    return a, b
def dye(c, name):
    m = {rgb(a)[:3]: rgb(b) for a, b in zip((F, FD, FL), PAINT[name])}
    for y in range(c.h):
        for x in range(c.w):
            q = c.p[x, y]
            if q[3] and q[:3] in m: c.p[x, y] = m[q[:3]]
    return c
# 停在地上的影子，和人物脚下那块一个颜色
def shadow():
    p = Px(30, 6)
    for y, i in enumerate((3, 1, 0, 0, 1, 3)): p.rect(i, y, 30 - 2 * i, 1, '#2B2228', 89)
    return p
# 按铃：铃铛上头两道弯弯，一下一下往外散
DING = [['.......', '..aaa..', '.......'], ['.aaaaa.', 'a.....a', '..aaa..'], ['b.bbb.b', '.......', '.......']]
def ding(i): return art(DING[i], {'a': '#FFF1A8', 'b': '#F0C04B'})
