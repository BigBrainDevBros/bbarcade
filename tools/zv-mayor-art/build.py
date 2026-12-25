"""村长那一套图：python3 tools/zv-mayor-art/build.py [小样文件夹]
   → assets/mayor.png + .json
   地图上：绶带（照着 chars.png 里每一帧上衣的位置画，衣服怎么动它就怎么动）、头顶的奖章、家门口的旗子。
   界面里：讲台那一幕、告示牌、名牌的缎带、投票箱和选票、盖在自己那票上的红戳。"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-story-art'))
from common import *
V = 'v=my1'
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
RED = ['#FF8A6B', '#E5503F', '#C23A38', '#94283A', '#6B1D35']
GOLD = ['#FFF6C2', '#FFDD63', '#F5B02E', '#CC7F1E', '#8E5218']
STAR = ('....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.###.###.', '.#.....#.')
STAR7 = ('...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.')
STAR5 = ('..#..', '#####', '.###.', '.#.#.')

# ------------------------------------------------------------------ 绶带
raw = json.load(open(D + '/chars.json')); base = Image.open(D + '/chars.png').convert('RGBA')
SH = [rgb(c)[:3] for c in raw['swap']['shirt']]
def sash(f, d):
    """一帧的绶带。只画在上衣的像素上，头发、手挡着的地方自然就空着"""
    im = base.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])); q = im.load(); o = Px(f['w'], f['h']); dy = f['h'] - 32
    pts = [(x, y) for y in range(f['h']) for x in range(f['w']) if q[x, y][3] > 128 and q[x, y][:3] in SH]
    if not pts: return None
    body = [p for p in pts if 8 <= p[0] <= 15] or pts
    ys = [p[1] for p in body]; y0, y1 = min(ys), max(ys); cx = 11.5; cy = (y0 + y1) / 2; k = -1.25 if d == 'up' else 1.25
    if d == 'side': cx = sum(p[0] for p in body) / len(body); k = 1.0
    for x, y in pts:
        if not (6 <= x <= 17): continue
        u = (x - cx) - k * (y - cy); dark = q[x, y][:3] == SH[1]
        if abs(u) <= 1.05: o.set(x, y, RED[2] if dark else RED[1])
        elif abs(u) <= 2.1: o.set(x, y, GOLD[2] if dark or u > 0 else GOLD[1])
    return o if o.im.getbbox() else None

# ------------------------------------------------------------------ 奖章、旗子
def medal(k=0, big=False):
    """金奖章，两条红飘带。k = 1、2：一道光扫过去"""
    p = Px(15, 18)
    for s, x in ((-1, 5), (1, 9)):
        p.poly([(x - 1.5, 8), (x + 1.8, 8), (x + 1.8 + s * 1.5, 16), (x + s * 1.2, 14), (x - 1.8 + s * 1.5, 16)], RED[1] if s < 0 else RED[2])
    def f(x, y):
        a = math.atan2(y - 7, x - 7.5); r = math.hypot(x - 7.5, y - 7); R = 6.1 + .55 * math.cos(a * 10)
        if r > R: return None
        if r > 4.5: return GOLD[1] if x + y < 12 else GOLD[2] if x + y < 18 else GOLD[3]
        return RED[2] if r > 3.7 else '#D4453B'
    p.fill(f); p.paste(art(STAR5, {'#': GOLD[1]}), 5, 5); p.set(7, 5, GOLD[0]); p.set(6, 6, GOLD[0])
    if k:
        for y in range(14):
            for x in range(15):
                if p.on(x, y) and abs((x - y * .6) - (k * 6 - 5)) < 1.2 and math.hypot(x + .5 - 7.5, y + .5 - 7) < 6.6: p.set(x, y, GOLD[0])
    return p.outline(INK)
def pin(k=0):
    """地图上飘在头顶的小奖章"""
    p = Px(11, 14)
    for x, c in ((2, RED[1]), (6, RED[2])): p.rect(x, 7, 3, 5, c); p.set(x + 1, 11, None)
    def f(x, y):
        r = math.hypot(x - 5.5, y - 5)
        return None if r > 4.4 else (GOLD[1] if x + y < 9 else GOLD[2] if x + y < 14 else GOLD[3]) if r > 2.9 else RED[2]
    p.fill(f)
    for a, b in ((5, 3), (4, 4), (5, 4), (6, 4), (5, 5), (4, 6), (6, 6)): p.set(a, b, GOLD[1])
    if k:
        for y in range(10):
            for x in range(11):
                if p.on(x, y) and abs((x - y * .6) - (k * 5 - 4)) < 1 and math.hypot(x + .5 - 5.5, y + .5 - 5) < 4.4: p.set(x, y, GOLD[0])
    return p.outline(INK)
def flag(k):
    """家门口的旗：木旗杆、金杆头，红底金边一颗星，飘四格"""
    p = Px(26, 46)
    p.rect(3, 5, 2, 38, WOOD[1]); p.rect(4, 5, 1, 38, WOOD[3]); p.ell(4, 3.5, 2.2, 2.2, GOLD[1]); p.set(3, 2, GOLD[0]); p.set(5, 4, GOLD[3])
    p.ell(4, 43, 4, 1.8, STONE[1]); p.rect(2, 42, 4, 1, STONE[0]); p.rect(1, 44, 6, 1, STONE[3])
    for x in range(18):
        off = 1.7 * math.sin(x * .52 - k * math.pi / 2) * min(1, x / 5); slope = math.cos(x * .52 - k * math.pi / 2)
        h = 14 if x < 13 else 14
        for y in range(h):
            if x > 12 and abs(y - 6.5) < (x - 12) * 1.05: continue             # 燕尾
            c = RED[2] if slope > .55 else RED[1] if slope > -.45 else RED[0]
            if y in (1, 12): c = GOLD[2] if slope > .4 else GOLD[1]
            if y in (0, 13): c = RED[3] if slope > .4 else RED[2]
            p.set(5 + x, 6 + y + round(off), c)
    for j, r in enumerate(STAR7):
        for i, c in enumerate(r):
            if c == '#': x = 2 + i; p.set(5 + x, 6 + 3 + j + round(1.7 * math.sin(x * .52 - k * math.pi / 2) * min(1, x / 5)), GOLD[1] if j < 5 else GOLD[2])
    return p.outline(INK)

# ------------------------------------------------------------------ 讲台那一幕
SW, SH_ = 220, 96
def bunting(p, x0, x1, y, sag, seed=0):
    C = [('#E5503F', '#B9343B'), ('#F5B02E', '#CC7F1E'), ('#5B96CC', '#3F70A8'), ('#6FBF62', '#4A9450'), ('#FFF4DF', '#DBC08E')]
    fy = lambda x: y + sag * (1 - ((x - (x0 + x1) / 2) / ((x1 - x0) / 2)) ** 2)
    for x in range(x0, x1): p.set(x, fy(x), '#6B4A3A')
    n = 0; x = x0 + 3
    while x < x1 - 7:
        a, b = C[(n + seed) % 5]; top = fy(x + 3)
        for j in range(8):
            w = 7 - j * .95
            for i in range(7):
                if abs(i - 3) < w / 2: p.set(x + i, top + 1 + j, a if i < 4 else b)
        n += 1; x += 10
def stage():
    p = Px(SW, SH_); r = random.Random(4)
    sky = ['#7FC0E8', '#9FD3F0', '#C3E6F4', '#E8F4EC', '#FBEFD2']
    for y in range(66):
        for x in range(SW): p.set(x, y, ramp(sky, y / 66, x, y, .45))
    for cx, cy, s in ((30, 15, 1), (118, 9, .8), (204, 22, .9)):                 # 云
        for dx, dy, q in ((-9, 2, 5), (-2, 0, 7), (7, 1, 6), (14, 3, 4)):
            p.fill(lambda x, y: ('#FFFFFF' if y < cy + dy * s + 1 else '#E3F1FA') if ((x - cx - dx * s) / (q * s)) ** 2 + ((y - cy - dy * s) / (q * s * .6)) ** 2 < 1 and y < cy + 4 else None, (cx - 20, cy - 8, cx + 24, cy + 6))
    for x in range(SW):                                                       # 远处的山、近处的树梢
        a = 50 - 7 * math.sin(x * .031 + 1) - 3 * math.sin(x * .083)
        for y in range(int(a), 66): p.set(x, y, '#A9CFC0' if y < a + 2 else '#93BFAE')
        b = 58 - 3 * math.sin(x * .19 + 2) - 1.6 * abs(math.sin(x * .47))
        for y in range(int(b), 66): p.set(x, y, '#8CCB6E' if y < b + 2 else '#69AB57' if th(x, y) < .8 else '#5B9A50')
    for hx, hw, hh, c in ((8, 17, 11, '#C97B4A'), (29, 13, 9, '#5F86B8'), (196, 17, 12, '#B0584E')):    # 几间小房子
        y = 66 - hh; p.rect(hx, y, hw, hh, '#F4E3C1'); p.rect(hx + hw - 3, y, 3, hh, '#DBC08E')
        for j in range(8): p.rect(hx - 2 + j * .9, y - j, hw + 4 - j * 1.8, 1, c if j else mix(c, '#2B2228', .35))
        p.rect(hx + hw // 2 - 2, 66 - 6, 4, 6, '#7E5131'); p.rect(hx + 2, y + 3, 3, 3, '#7FB2DA')
    for y in range(66, SH_):                                                  # 广场的石板
        for x in range(SW):
            row = (y - 66) // 7; ox = (x + row * 9 + (y - 66) // 2) % 19; c = STONE[1] if (row * 7 + (x + row * 9) // 19 * 5) % 3 else '#C2BEC8'
            p.set(x, y, STONE[2] if ox == 0 or (y - 66) % 7 == 6 else mix(c, '#FFFFFF', .12) if (y - 66) % 7 == 0 else c)
    p.rect(0, 66, SW, 1, STONE[3])
    # 台子：木板，红毯从台上铺下来
    X0, X1, T = 122, 208, 70
    p.rect(X0 - 2, T + 16, X1 - X0 + 4, 3, '#6E6C84')
    for x in range(X0, X1):
        for y in range(T, T + 7): p.set(x, y, WOOD[0] if y == T else WOOD[1] if (y - T) % 3 else WOOD[2])
        for y in range(T + 7, T + 17): p.set(x, y, WOOD[4] if y == T + 7 or (x - X0) % 9 == 0 else WOOD[2] if y < T + 10 else WOOD[3])
    for y in range(T, T + 17): p.set(X0 - 1, y, INK); p.set(X1, y, INK)
    p.rect(X0 - 1, T - 1, X1 - X0 + 2, 1, INK); p.rect(X0 - 1, T + 17, X1 - X0 + 2, 1, INK)
    # 背板：蓝天前头一块红绒布，金穗子，上头一枚大星
    bx0, bx1, by = 131, 199, 13
    p.rect(bx0 - 4, by - 3, 3, T - by + 3, WOOD[2]); p.rect(bx0 - 2, by - 3, 1, T - by + 3, WOOD[3]); p.rect(bx1 + 1, by - 3, 3, T - by + 3, WOOD[2]); p.rect(bx1 + 3, by - 3, 1, T - by + 3, WOOD[4])
    for x in (bx0 - 5, bx0 - 1, bx1, bx1 + 4): p.rect(x, by - 4, 1, T - by + 3, INK)
    for cx in (bx0 - 2.5, bx1 + 2.5): p.ell(cx, by - 5, 3, 3, GOLD[2]); p.set(cx - 1.5, by - 7, GOLD[0]); p.set(cx - .5, by - 6, GOLD[1])
    for x in range(bx0, bx1):
        s = math.sin((x - bx0) * .62); f = RED[2] if s < -.25 else RED[1] if s < .75 else '#F0685A'
        for y in range(by, T - 1): p.set(x, y, RED[3] if s < -.85 else f)
        for y in range(by, by + 9 + int(2.4 * abs(math.sin((x - bx0) * math.pi / 17)))): p.set(x, y, RED[3] if s < -.4 else RED[2])
        e = by + 9 + int(2.4 * abs(math.sin((x - bx0) * math.pi / 17))); p.set(x, e, GOLD[1]); p.set(x, e + 1, GOLD[3] if x % 2 else GOLD[2])
    p.rect(bx0, by - 1, bx1 - bx0, 1, INK)
    # 红毯
    for y in range(T, SH_):
        w = 13 + (y - T) * .35 if y >= T + 7 else 13; 
        if T + 7 <= y < T + 17: w = 15
        for x in range(int(165 - w), int(165 + w)): p.set(x, y, GOLD[2] if x in (int(165 - w) + 1, int(165 + w) - 2) else RED[3] if y == T + 7 else RED[1] if y < T + 7 or y >= T + 17 else RED[2])
    bunting(p, 0, 126, 4, 9, 0); bunting(p, 203, 240, 6, 7, 2)
    for x in (X0 + 3, X1 - 11):                                                # 两盆花
        q = Px(12, 16); q.poly([(3, 9), (9, 9), (8, 14.5), (4, 14.5)], WOOD[1]); q.rect(2, 8, 8, 2, WOOD[0])
        for i, (a, b) in enumerate(((3, 5), (6, 2), (9, 5), (6, 6))): q.ell(a, b, 1.8, 1.8, ['#FFD85C', '#F29AB0', '#FFD85C', '#FFF4DF'][i]); q.set(a, b, '#D98235')
        for a, b in ((2, 7), (4, 7), (8, 7), (9, 7)): q.set(a, b, '#4A9450')
        q.outline(INK); p.paste(q, x, T - 13)
    return p
def podium():
    """讲台，盖在人前面"""
    p = Px(30, 24)
    p.poly([(3, 6), (27, 6), (25, 22.5), (5, 22.5)], lambda x, y: WOOD[1] if x < 9 else WOOD[2] if x < 21 else WOOD[3]); p.rect(1, 2, 28, 4, WOOD[0]); p.rect(1, 5, 28, 1, WOOD[2]); p.rect(2, 2, 26, 1, '#FFDDB0')
    p.rect(3, 6, 24, 1, WOOD[4]); p.ell(15, 14, 5.6, 5.6, GOLD[2]); p.ell(15, 14, 4.4, 4.4, RED[2]); p.paste(art(STAR7, {'#': GOLD[1]}), 11, 10)
    return p.outline(INK)
def board(w=112, h=66):
    """告示牌：木框、羊皮纸，四角的钉子。字由界面写上去"""
    p = Px(w, h + 20); r = random.Random(8)
    for x in (14, w - 18): p.rect(x, h - 4, 5, 22, WOOD[2]); p.rect(x + 3, h - 4, 2, 22, WOOD[3])
    p.rect(1, 1, w - 2, h - 2, WOOD[2])
    for x in range(1, w - 1):
        for y in range(1, h - 1):
            if x < 6 or x >= w - 6 or y < 6 or y >= h - 6:
                g = math.sin((x if (y < 6 or y >= h - 6) else y) * .23 + (y if (y < 6 or y >= h - 6) else x) * 1.9); p.set(x, y, WOOD[1] if g > .1 else WOOD[2] if g > -.8 else WOOD[3])
    p.rect(1, 1, w - 2, 1, WOOD[0]); p.rect(1, h - 2, w - 2, 1, WOOD[4]); p.rect(5, 5, w - 10, h - 10, WOOD[4])
    for y in range(7, h - 6):
        for x in range(7, w - 7):
            d = min(x - 6.5, w - 7 - x, y - 6, h - 6 - y); v = .12 + .08 * math.sin(x * .05 + y * .09) + max(0, 4 - d) / 14
            p.set(x, y, ramp(['#FFFDF4', '#FFF6E0', '#F7E8C6', '#EBD6AA'], v, x, y, .5))
    for x, y in ((9, 9), (w - 12, 9)): p.rect(x, y, 3, 3, GOLD[2]); p.set(x, y, GOLD[0]); p.set(x + 2, y + 2, GOLD[4]); p.rect(x, y + 3, 3, 1, '#DBC08E')
    return p.outline(INK)
def ribbon(w=84, h=17):
    """名牌：红缎带，两头往后折"""
    p = Px(w, h + 3)
    for s in (0, 1):
        for x in range(12):
            for y in range(4, h + 1):
                X = x if not s else w - 1 - x
                if x < 4 and abs(y - (h + 4) / 2) < (4 - x) * 1.3: continue
                p.set(X, y, RED[3] if y not in (5, h - 1) else GOLD[3])
        for j in range(4): p.rect(8 + j if not s else w - 12, h - 1 + j - 1, 4 - j, 1, RED[4])
    for x in range(8, w - 8):
        for y in range(1, h - 1): p.set(x, y, RED[1] if y < h * .55 else '#D4453B' if y < h - 4 else RED[2])
        p.set(x, 2, GOLD[1]); p.set(x, h - 3, GOLD[2]); p.set(x, 1, RED[0])
    return p.outline(INK)
# ------------------------------------------------------------------ 投票
def slip(w=20, h=15, name=True):
    p = Px(w, h); p.rect(1, 1, w - 2, h - 2, '#FFFDF4'); p.rect(1, h - 2, w - 2, 1, '#EBD6AA')
    p.ell(6, h / 2, 2.4, 2.4, RED[1]); p.set(5, h / 2 - 2, RED[0])
    for i in range(2): p.rect(10, 4 + i * 3, w - 13 - i * 2, 1, '#B4B0BC')
    return p.outline(INK)
def box_(op=0):
    """投票箱：木箱、铜角，正面一枚星；op = 1 有张票插了一半"""
    p = Px(48, 48); T = 16
    if op: q = slip(18, 17); p.paste(q, 15, 3)
    p.poly([(7, T - 4), (41, T - 4), (46, T + 3), (2, T + 3)], lambda x, y: WOOD[0] if y < T else WOOD[1]); p.rect(14, T - 1, 20, 2, INK)
    if op: q = slip(18, 17); p.im.paste(q.im.crop((0, 0, 18, 12)), (15, 3), q.im.crop((0, 0, 18, 12))); p.p = p.im.load()
    p.rect(2, T + 3, 44, 27, WOOD[2])
    for y in range(T + 3, T + 30):
        for x in range(2, 46):
            g = math.sin(y * 1.05) + .4 * math.sin(x * .3 + y); p.set(x, y, WOOD[4] if (y - T - 3) % 9 == 8 else WOOD[1] if g > .7 and x < 34 else WOOD[2] if x < 38 else WOOD[3])
    p.rect(2, T + 3, 44, 1, '#FFDDB0'); p.rect(2, T + 28, 44, 2, WOOD[4])
    for a in (2, 41):
        for b in (T + 4, T + 24): p.rect(a, b, 5, 6, GOLD[2]); p.rect(a, b, 5, 1, GOLD[1]); p.rect(a, b + 5, 5, 1, GOLD[4]); p.set(a + 2, b + 2, GOLD[4])
    p.ell(24, T + 16, 9, 9, GOLD[3]); p.ell(24, T + 15.6, 8.4, 8.4, GOLD[1]); p.ell(24, T + 16, 7, 7, RED[2]); p.paste(art(STAR, {'#': GOLD[1]}), 20, T + 11)
    return p.outline(INK)
def seal():
    """盖在自己选的那个人上的红戳：一个勾"""
    p = Px(19, 19); r = random.Random(2)
    p.fill(lambda x, y: RED[1] if 7 < math.hypot(x - 9.5, y - 9.5) < 9 else None)
    for a, b, c, d in ((5, 10, 8, 13), (5, 9, 8, 12), (8, 13, 14, 6), (8, 12, 14, 5), (6, 9, 8, 11)): p.line(a, b, c, d, RED[1])
    for y in range(19):
        for x in range(19):
            if p.on(x, y) and r.random() < .07: p.set(x, y, RED[1], 120)
    return p
def tally():
    """一摞票，写在票数前面"""
    p = Px(14, 12)
    for i in range(3): p.rect(1 + i % 2, 7 - i * 3 + 1, 11, 3, '#FFFDF4'); p.rect(1 + i % 2, 10 - i * 3, 11, 1, '#DBC08E')
    p.rect(5, 3, 3, 1, RED[1]); return p.outline(INK)
def ic_vote():
    p = Px(16, 16); p.rect(5, 1, 6, 6, '#FFFDF4'); p.rect(6, 3, 3, 1, RED[1]); p.rect(6, 5, 4, 1, '#B4B0BC'); p.rect(2, 6, 12, 2, WOOD[0]); p.rect(4, 6, 8, 1, INK); p.rect(5, 1, 6, 5, '#FFFDF4'); p.rect(6, 3, 3, 1, RED[1]); p.rect(6, 5, 4, 1, '#C2BEC8')
    p.rect(2, 8, 12, 6, WOOD[2]); p.rect(2, 13, 12, 1, WOOD[4]); p.rect(7, 9, 2, 3, GOLD[1]); p.rect(6, 10, 4, 1, GOLD[1]); return p.outline(INK)
def ic_medal():
    p = Px(16, 16); p.paste(medal(), 0, -1); return p

fr = []
for st in range(raw['styles']):
    for n, f in raw['frames'].items():
        pre = 'h%dtn/' % st
        if not n.startswith(pre): continue
        k = n[len(pre):]; s = sash(f, k.split('_')[1])
        if s: fr.append(('my_s%d/%s' % (st, k), s, dict(ax=f['ax'], ay=f['ay'])))
fr += [('my_medal_%d' % i, pin(i), dict(ax=5, ay=13)) for i in range(3)]
fr += [('medal_%d' % i, medal(i), {}) for i in range(3)]
fr += [('my_flag_%d' % i, flag(i), dict(ax=4, ay=44)) for i in range(4)]
fr += [('stage', stage(), {}), ('podium', podium(), {}), ('board', board(), {}), ('ribbon', ribbon(), {}), ('box', box_(0), {}), ('box_in', box_(1), {}), ('slip', slip(), {}), ('seal', seal(), {}), ('tally', tally(), {}), ('ic_vote', ic_vote(), {}), ('ic_medal', ic_medal(), {})]
# 一样的绶带只存一份
seen, uniq, same = {}, [], {}
for n, p, m in fr:
    k = (p.w, p.h, p.im.tobytes())
    if k in seen: same[n] = (seen[k], m)
    else: seen[k] = n; uniq.append((n, p, m))
im, js = pack(uniq, 260)
for n, (o, m) in same.items(): js[n] = {**{q: js[o][q] for q in 'xywh'}, **m}
im.save(D + '/mayor.png', optimize=True)
json.dump({'image': 'mayor.png?' + V, 'size': [im.width, im.height], 'frames': js, 'anims': {'my_medal': {'frames': ['my_medal_0'] * 9 + ['my_medal_1', 'my_medal_2'], 'fps': 7}, 'my_flag': {'frames': ['my_flag_%d' % i for i in range(4)], 'fps': 5}}}, open(D + '/mayor.json', 'w'), separators=(',', ':'))
print('mayor', im.size, len(js), len(uniq), os.path.getsize(D + '/mayor.png'))
if len(sys.argv) > 1:
    o = sys.argv[1]; bg = Image.new('RGBA', im.size, (110, 150, 110, 255)); bg.alpha_composite(im); bg.resize((im.width * 4, im.height * 4), 0).save(o + '/mayor-4x.png')
    ks = ['idle_down_0', 'walk_down_0', 'walk_down_2', 'idle_up_0', 'walk_up_0', 'idle_side_0', 'walk_side_0', 'use_down_0', 'use_side_1', 'hold_up_0', 'hold_side_0']; w = Image.new('RGBA', (26 * len(ks), 34 * 4), (120, 170, 110, 255)); fd = {n: p for n, p, _ in fr}
    for st in range(4):
        for i, k in enumerate(ks):
            f = raw['frames']['h%dtn/%s' % (st, k)]; w.alpha_composite(base.crop((f['x'], f['y'], f['x'] + 24, f['y'] + f['h'])), (i * 26 + 1, st * 34 + 1)); s = fd.get('my_s%d/%s' % (st, k))
            if s: w.alpha_composite(s.im, (i * 26 + 1, st * 34 + 1))
    w.resize((w.width * 5, w.height * 5), 0).save(o + '/sash.png')
    s = stage(); s.paste(board(), 7, 10); s.paste(podium(), 150, 60); s.paste(ribbon(), 123, 77); s.scale(5).save(o + '/scene.png')
