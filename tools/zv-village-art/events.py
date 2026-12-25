"""活动的画：v_ic_<活动> 16×16 小图标（左上角、公告牌）、v_ev_<活动> 112×60 一张画（点开的那张卡）、
   v_lv_<级> 村庄等级的牌子、v_star 流星、v_fly 萤火虫、v_fw_<色>_<拍> 修好工程那一下的烟花。画里的树、菜、矿、鱼都是从游戏自己的图里抠来的，不另画一套。"""
from common import *
import slimes
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
_s = {}
def stamp(sheet, name):
    if sheet not in _s: _s[sheet] = (Image.open(A + '/%s.png' % sheet).convert('RGBA'), json.load(open(A + '/%s.json' % sheet))['frames'])
    im, fr = _s[sheet]; f = fr[name]; return im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
W, H = 112, 60
BAY = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))
def sky(p, cols, y1=H):
    """一层一层的天，层和层之间用网点过渡（不是一条条硬边）"""
    n = len(cols)
    for y in range(y1):
        for x in range(p.w):
            t = y / y1 * (n - 1); i = int(t); p.set(x, y, cols[min(n - 1, i + (1 if (t - i) * 16 > BAY[y % 4][x % 4] + .5 else 0))])
def hill(p, y0, amp, ln, ph, c, cl=None):
    for x in range(p.w):
        y = round(y0 - amp * (.6 * math.sin((x + ph) / ln) + .4 * math.sin((x + ph * 2) / ln * 2.3)))
        for j in range(y, p.h): p.set(x, j, cl if cl and j == y else c)
def grass(p, y0, pal):
    for y in range(y0, p.h):
        for x in range(p.w):
            n = h2(x // 2, y); p.set(x, y, pal[0] if y == y0 else pal[2] if n % 23 == 0 else pal[0] if n % 31 == 0 else pal[1])
def put(p, im, cx, foot, flip=False, dark=None):
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    if dark:
        im = im.copy(); q = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = q[x, y]; q[x, y] = (int(r * dark[0]), int(g * dark[1]), int(b * dark[2]), a)
    x0 = cx - im.width // 2; y0 = foot - im.height; t = Image.new('RGBA', p.im.size, (0, 0, 0, 0)); t.paste(im, (x0, y0)); p.im = Image.alpha_composite(p.im, t); p.p = p.im.load()
def cut(p):
    b = p.im.getbbox(); return p.im.crop(b)
def sl(kind, t, pose):
    n, a, b, l = [x for x in slimes.POSE if x[0] == pose][0]; return cut(slimes.body(kind, t, n, a, b, l)[0])
def glow(p, cx, cy, r, c, k=.5):
    c = rgb(c)
    for y in range(-r, r + 1):
        for x in range(-r, r + 1):
            d = math.hypot(x, y) / r
            if d > 1 or not (0 <= cx + x < p.w and 0 <= cy + y < p.h): continue
            a = k * (1 if d < .34 else .55 if d < .67 else .25); o = p.p[cx + x, cy + y]; p.set(cx + x, cy + y, tuple(int(o[i] + (c[i] - o[i]) * a) for i in range(3)) + (255,))
def spark(p, x, y, c='#FFFFFF', c2='#FFF1A8', r=2):
    p.set(x, y, c)
    for i in range(1, r + 1):
        for d in ((i, 0), (-i, 0), (0, i), (0, -i)): p.set(x + d[0], y + d[1], c if i == 1 and r > 2 else c2)
NIGHT = ('#141B3C', '#1B2650', '#243466', '#33497F', '#4A6298'); DUSK = ('#4C4B82', '#7C74AE', '#C98AA0', '#F0AE84', '#FAD59A'); DAY = ('#6DB7E4', '#86C5EA', '#A6D8F2', '#CBEAF6', '#F2F7EA')
NG = ('#3E6B62', '#2F5852', '#274B4A'); DKG = ('#8FA268', '#74904F', '#668246'); DG = ('#9BE08F', '#7CC576', '#6BB568'); ND = (.45, .55, .85)
def stars(p, n, y1, seed=1):
    for i in range(n): p.set(h2(i, seed) % p.w, h2(i, seed + 9) % y1, '#FFF4DF' if i % 3 else '#9DB6EA')
def moon(p, x, y, r=6):
    glow(p, x, y, r + 6, '#BFD4FF', .3); p.ell(x, y, r, r, '#FFF1C8', lambda u, v: '#E5D29C' if (u - .1) ** 2 + (v + .2) ** 2 < .06 or (u + .4) ** 2 + (v - .4) ** 2 < .04 else '#FFFBEA' if u + v < -.6 else '#FFF1C8')
def meteor(p, x, y, n):
    """从右上往左下划：头亮、尾巴淡"""
    for i in range(n, -1, -1):
        c = '#FFFFFF' if i < 2 else '#FFF1A8' if i < n * .3 else '#8FC3FF' if i < n * .65 else '#5673B8'
        p.set(x + i, y - i // 2, c); (i < n * .5) and p.set(x + i, y - i // 2 - 1, c if i > 2 else '#FFF1A8')
    spark(p, x, y, '#FFFFFF', '#FFF1A8', 2)
def rain():
    p = Px(W, H); sky(p, DUSK, 44); hill(p, 38, 5, 15, 6, '#8C6F92'); hill(p, 43, 3, 10, 30, '#6E7D6B'); grass(p, 46, DKG)
    for x, n, f in ((10, 'tree_oak_a', 50), (101, 'tree_pine', 51)): put(p, stamp('props', n), x, f, dark=(.86, .78, .82))
    for i, (x, y) in enumerate(((28, 13), (48, 8), (68, 17), (84, 10), (38, 28), (60, 31), (79, 29))):
        for j in range(3, 11): (j % 3) and p.set(x + (i % 2), y - 9 - j + 2, '#CFE9FF' if j < 7 else '#A9B9E0')
        put(p, sl('mini', 0, ('hop_1', 'hop_2')[i % 2]).crop((0, 0, 40, 11)) if False else sl('mini', 0, 'hop_1'), x, y, i % 2 == 0)
    for x, y, f in ((30, 52, 0), (47, 56, 1), (66, 51, 0), (84, 56, 1)): put(p, sl('mini', 0, 'idle_0' if f else 'hop_0'), x, y, bool(f))
    put(p, sl('slime', 1, 'idle_0'), 56, 59)
    return p
def harvest():
    p = Px(W, H); sky(p, DAY, 40); glow(p, 88, 13, 19, '#FFE58A', .7); p.ell(88, 13, 8, 8, '#FFD45C', lambda u, v: '#FFF4C8' if u + v < -.3 else '#F7B93E' if u + v > .9 else '#FFD45C')
    hill(p, 31, 4, 14, 40, '#9CCFB4'); hill(p, 35, 3, 11, 5, '#7DBE8C'); grass(p, 37, DG)
    put(p, stamp('props', 'house_a'), 21, 41)
    for y0, x0, n in ((41, 44, 4), (51, 6, 6)):
        for y in range(y0, y0 + 8):
            for x in range(x0, 108): p.set(x, y, '#8A6440' if y in (y0, y0 + 7) else '#A67C50' if h2(x, y) % 6 else '#B88C5B')
        for i in range(n): put(p, stamp('crops', 'crop_%s_4' % (('wheat', 'corn', 'wheat', 'corn') if n == 4 else ('pumpkin', 'cabbage', 'pumpkin', 'tomato', 'pumpkin', 'cabbage'))[i]), x0 + (9 if n == 6 else 8) + i * (17 if n == 6 else 16), y0 + 6)
    for x, y in ((62, 40), (30, 47), (88, 50)): spark(p, x, y)
    return p
def tide():
    p = Px(W, H); sky(p, DAY, 26); hill(p, 22, 3, 12, 9, '#7DBE8C'); hill(p, 25, 2, 8, 30, '#5BA85A')
    for y in range(25, H):
        for x in range(W):
            w = math.sin(x / 5 + y * .9) + math.sin(x / 11 - y * .5); c = '#CBEAF6' if y == 25 else '#A6D8F2' if w > 1.45 else ('#5DB0E0' if y < 38 else '#4A97CE' if y < 50 else '#3A7FB8'); p.set(x, y, c)
    for x, y, n, f in ((24, 23, 'item_trout', 0), (56, 18, 'item_goldfish', 1), (88, 24, 'item_eel', 0)):
        im = stamp('items', n); put(p, im, x, y, bool(f))
        for k in range(-7, 8, 2): p.set(x + k, 27 - abs(k) % 3, '#FFFFFF'); p.set(x + k, 29, '#CBEAF6')
        for dx, dy in ((-9, 3), (9, 2), (-6, 6), (7, 7)): p.set(x + dx, y + dy, '#E3F6FF')
    for x, y, n, f in ((15, 46, 'item_catfish', 1), (42, 55, 'item_crucian', 0), (70, 45, 'item_trout', 1), (97, 56, 'item_carp', 0), (52, 42, 'item_shrimp', 0)): put(p, stamp('items', n), x, y, bool(f), (.62, .82, .98))
    return p
def firefly():
    p = Px(W, H); sky(p, NIGHT, 50); stars(p, 20, 24); moon(p, 18, 12, 5); hill(p, 34, 4, 13, 60, '#22395A'); grass(p, 44, NG)
    for x, n, f in ((4, 'tree_oak_b', 58), (92, 'tree_pine', 50), (108, 'tree_oak_a', 60), (30, 'bush_berry', 53), (74, 'bush_berry', 57)): put(p, stamp('props', n), x, f, dark=ND)
    for i in range(17):
        x = 14 + h2(i, 77) % 84; y = 17 + h2(i, 31) % 37; glow(p, x, y, 5 if i % 3 else 7, '#D9F56A', .6); p.set(x, y, '#FBFFD0'); p.set(x + 1, y, '#E9FF8C')
    return p
def ore():
    p = Px(W, H); sky(p, ('#2A2338', '#35293F', '#44334A', '#573F52'), H)
    for i in range(26):                                  # 岩壁上的石块
        x = h2(i, 5) % W; y = h2(i, 6) % 40; w = 7 + h2(i, 7) % 9; p.rect(x, y, w, 1, '#6B5162'); p.rect(x, y + 1, w, 4, '#4E3A4E'); p.rect(x, y + 5, w, 1, '#2F2638')
    for x in range(0, W): 
        d = 5 + h2(x // 5, 3) % 9 - abs(x % 5 - 2); p.rect(x, 0, 1, d, '#1F1A2B'); p.set(x, d, '#3C2F47')
    glow(p, 56, 40, 30, '#FFB84D', .32)
    for y in range(47, H):
        for x in range(W): p.set(x, y, '#8A6A62' if y == 47 else '#5B4550' if h2(x // 3, y // 2) % 5 else '#6B5260')
    for x, n, f in ((20, 'ore_copper', 54), (43, 'ore_iron', 58), (66, 'ore_gold', 54), (90, 'ore_copper', 59), (104, 'ore_iron', 53)): glow(p, x, f - 6, 11, {'ore_copper': '#F09A5A', 'ore_iron': '#BFD4E8', 'ore_gold': '#FFE27A'}[n], .45); put(p, stamp('combat', n), x, f)
    for x, y in ((14, 41), (27, 46), (43, 43), (60, 40), (72, 45), (92, 44), (104, 40)): spark(p, x, y, '#FFFFFF', '#FFF1A8', 2 + x % 2)
    return p
def meteors():
    p = Px(W, H); sky(p, NIGHT, 52); stars(p, 46, 40, 4)
    for x, y, n in ((24, 20, 22), (50, 12, 16), (66, 30, 22), (8, 34, 14), (92, 16, 15)): meteor(p, x, y, n)
    hill(p, 46, 4, 15, 20, '#1E3350'); hill(p, 51, 3, 9, 3, '#1A2B42')
    import buildings as B
    r = B.observatory(); q, _ = finish(*r); put(p, q.im.crop(q.im.getbbox()).resize((q.w // 2, q.h // 2), 0) if False else q.im, 84, 95, dark=(.5, .56, .82))
    put(p, stamp('props', 'house_b'), 22, 91, dark=(.42, .46, .72)); put(p, stamp('props', 'tree_pine'), 50, 83, dark=(.4, .5, .72))
    return p
def gold():
    p = Px(W, H); sky(p, ('#5C3F78', '#8A548A', '#D0787A', '#F5B36B', '#FFE08E'), 48)
    for a in range(0, 360, 20):                          # 身后一道道光
        for r in range(12, 70):
            for w in range(-1 - r // 16, 2 + r // 16):
                x = 56 + r * math.cos(math.radians(a)) - w * math.sin(math.radians(a)); y = 34 + r * math.sin(math.radians(a)) + w * math.cos(math.radians(a))
                if 0 <= x < W and 0 <= y < 48:
                    o = p.p[int(x), int(y)]
                    if (int(x) + int(y)) % 2 == 0: p.set(x, y, tuple(min(255, int(o[i] + (c - o[i]) * .35)) for i, c in enumerate((255, 241, 168))) + (255,))
    hill(p, 47, 4, 17, 20, '#8FA268', '#B9C47E'); glow(p, 56, 38, 26, '#FFE58A', .4); put(p, sl('gold', 0, 'idle_0'), 56, 57)
    put(p, stamp('props', 'tree_oak_a'), 6, 61, dark=(.92, .8, .74)); put(p, stamp('props', 'tree_pine'), 106, 60, dark=(.92, .8, .74)); put(p, sl('slime', 2, 'idle_0'), 26, 58); put(p, sl('slime', 3, 'idle_0'), 86, 58, True)
    for x, y in ((36, 24), (78, 20), (30, 36), (82, 38), (56, 8)): spark(p, x, y, '#FFFFFF', '#FFF1A8', 3)
    return p
# ------------------------------------------------------------------ 小图标
def icon(fn):
    p = Px(16, 16); fn(p); p.im = p.im; p.outline(INK); return p
def i_rain(p):
    s = sl('mini', 0, 'idle_0'); q = Px(16, 16); put(q, s.crop((0, 0, s.width, s.height - 1)), 8, 14); p.im = q.im; p.p = p.im.load()
    for x, y in ((3, 2), (8, 1), (13, 2)): p.set(x, y, '#A9DDF7'); p.set(x, y + 1, '#6FB9E6'); p.set(x, y + 2, '#6FB9E6')
def i_harvest(p):
    for i, x in enumerate((5, 8, 11)):
        for y in range(3 + (i != 1) * 1, 14): p.set(8 + round((x - 8) * (14 - y) / 9), y, '#D98A2E')
        for y in range(2 + (i != 1), 8): 
            X = 8 + round((x - 8) * (14 - y) / 9); p.set(X, y, '#FFD45C'); p.set(X - 1, y, '#FFE9A0' if y % 2 else '#F4B04E'); p.set(X + 1, y, '#E59A35' if y % 2 else '#F4B04E')
    p.rect(6, 10, 5, 2, RED); p.set(6, 10, REDL)
def i_tide(p):
    for x in range(2, 14):
        y = 11 + (x // 2) % 2; p.rect(x, y, 1, 14 - y, '#57A0D3'); p.set(x, y, '#BFE9FF')
    p.ell(8.5, 6, 4.2, 3, '#F4B04E', lambda u, v: '#FFE2A0' if v < -.3 else '#D98A2E' if v > .5 else '#F4B04E'); p.poly([(5, 6), (2, 3), (2, 9)], '#E0803A'); p.set(11, 5, INK); p.rect(8, 2, 2, 1, '#E0803A')
def i_firefly(p):
    p.ell(8, 10, 4, 4, '#D9F56A', lambda u, v: '#FBFFD0' if u * u + v * v < .3 else '#D9F56A' if u + v < .7 else '#A9CC45'); p.rect(6, 4, 4, 3, '#5A4060'); p.set(7, 4, '#8A6A86')
    for s in (-1, 1): p.ell(8 + s * 4, 6, 2, 2, '#CFE9FF'); p.set(8 + s * 2, 2, INK)
def i_ore(p):
    p.poly([(8, 1), (14, 6), (11, 14), (5, 14), (2, 6)], lambda x, y: '#FFF1A8' if x < 6 and y < 8 else '#E0873E' if x > 10 else '#F7C04B'); p.line(5, 6, 8, 13, '#FFF9DC'); p.line(11, 6, 8, 13, '#B5622A'); p.line(3, 6, 13, 6, '#FFF9DC')
def i_meteor(p):
    for i in range(9): p.set(5 + i, 10 - i, '#8FC3FF'); p.set(6 + i, 10 - i, '#BFE9FF' if i < 6 else '#8FC3FF'); (i < 6) and p.set(5 + i, 8 - i, '#FFF1A8')
    for y, a, b in ((7, 4, 5), (8, 4, 6), (9, 1, 8), (10, 2, 7), (11, 2, 7), (12, 2, 3), (12, 6, 7)): p.rect(a, y, b - a + 1, 1, GOLD if y > 9 else GOLDL)
def i_gold(p):
    p.ell(8, 11, 6, 4.5, '#F7CF52', lambda u, v: '#FFF1A8' if u + v < -.5 else '#DCA02E' if u + v > .7 else '#F7CF52'); p.rect(3, 13, 10, 1, '#A56C1E')
    for x in (5, 8, 11): p.rect(x, 2, 1, 3, GOLDL)
    p.rect(5, 4, 7, 2, GOLD); p.set(8, 5, RED); p.set(7, 10, INK); p.set(7, 11, INK); p.set(11, 10, INK); p.set(11, 11, INK)
EV = (('rain', rain, i_rain), ('harvest', harvest, i_harvest), ('tide', tide, i_tide), ('firefly', firefly, i_firefly), ('ore', ore, i_ore), ('meteor', meteors, i_meteor), ('gold', gold, i_gold))
# ------------------------------------------------------------------ 村庄等级的牌子：一面小盾，越高越华丽（木 → 银 → 金 → 蓝金）
DIG = {'0': ('###', '#.#', '#.#', '#.#', '###'), '1': ('.#.', '##.', '.#.', '.#.', '###'), '2': ('###', '..#', '###', '#..', '###'), '3': ('###', '..#', '###', '..#', '###'), '4': ('#.#', '#.#', '###', '..#', '..#'), '5': ('###', '#..', '###', '..#', '###'), '6': ('###', '#..', '###', '#.#', '###'), '7': ('###', '..#', '..#', '.#.', '.#.'), '8': ('###', '#.#', '###', '#.#', '###'), '9': ('###', '#.#', '###', '..#', '###')}
def badge(n):
    p = Px(21, 23); t = 0 if n < 4 else 1 if n < 7 else 2 if n < 10 else 3
    rimc = (('#D29A68', '#A06A40'), ('#F1F6FA', '#A3B1BE'), (GOLDL, '#D99A2E'), (GOLDL, '#D99A2E'))[t]; face = (('#8FCB84', '#5BA85A'), ('#7FBCE6', '#4A8CC2'), ('#EE7D6B', '#C2453A'), ('#6C82D8', '#3F51A8'))[t]
    prof = lambda y: 8 if y < 12 else 8 - (y - 11) * .95
    for y in range(3, 21):
        w = prof(y)
        for x in range(21):
            u = x - 10
            if abs(u) <= w: p.set(x, y, (rimc[0] if u + (y - 11) < 0 else rimc[1]) if abs(u) > w - 1.6 or y < 5 or y > 18 else face[0] if y < 11 else face[1])
    if t >= 2:
        for x in (4, 10, 16): p.rect(x, 1, 1, 3, GOLDL); p.set(x, 0 if x == 10 else 1, '#FFFFFF')
        p.rect(4, 3, 13, 1, GOLD)
    s = str(n); x0 = 10 - (len(s) * 4 - 2) // 2; q = Px(21, 23)
    for i, ch in enumerate(s):
        for y, row in enumerate(DIG[ch]):
            for x, c in enumerate(row): c == '#' and q.set(x0 + i * 4 + x, 7 + y, '#FFFFFF')
    d = Px(21, 23)
    for y in range(23):
        for x in range(21):
            if not q.on(x, y) and any(q.on(x + i, y + j) for i in (-1, 0, 1) for j in (-1, 0, 1)): d.set(x, y, INK)
    p.outline(INK); p.paste(d, 0, 0); p.paste(q, 0, 0); return p
def fw(cols, k):
    """烟花的一拍：一圈圈亮点往外散，越散越淡、往下掉一点"""
    p = Px(47, 47); c = 23; a, b, d = cols
    if k == 0: spark(p, c, c, '#FFFFFF', a, 3); return p
    for ring, m in ((1, 12), (.62, 8), (.3, 5)):
        for i in range(m):
            an = i * math.tau / m + ring * 2; r = ring * (7, 14, 19, 22)[k - 1]; x = c + math.cos(an) * r; y = c + math.sin(an) * r + (0, 0, 1, 3)[k - 1]
            if k == 4 and i % 2: continue
            col = '#FFFFFF' if k == 1 else a if k == 2 else b if k == 3 else d; p.set(round(x), round(y), col); (k < 4) and p.set(round(x) + 1, round(y), col)
            if k < 4: p.set(round(x - math.cos(an) * 1.4), round(y - math.sin(an) * 1.4), b if k < 3 else d)
            if k in (2, 3) and ring == 1:
                for t in range(2, 5): p.set(round(x - math.cos(an) * t), round(y - math.sin(an) * t), d)
                p.set(round(x) + 1, round(y), a); 
    return p
FW = {'r': ('#FFB0A0', '#F0604E', '#A8352E'), 'y': ('#FFF1A8', '#F7C948', '#C98A2B'), 'b': ('#CFE9FF', '#6FB9E6', '#3A73A0'), 'g': ('#D6FFC8', '#7CC576', '#3E8948')}
def star():
    p = Px(40, 22)
    for i in range(36, -1, -1):
        c = '#FFFFFF' if i < 4 else '#FFF1A8' if i < 12 else '#9CCBFF' if i < 24 else '#6F8FD0'
        if i < 26 or i % 2 == 0: p.set(3 + i, 18 - i // 2, c)
        if i < 16: p.set(3 + i, 17 - i // 2, c)
    spark(p, 3, 18, '#FFFFFF', '#FFF1A8', 3); return p
def fly(k):
    p = Px(3, 3); p.set(1, 1, '#FBFFD0')
    if k: [p.set(1 + a, 1 + b, '#D9F56A') for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))]
    return p
def frames():
    o = []
    for n, f, i in EV: o.append(('v_ic_' + n, icon(i), dict(ax=8, ay=15))); o.append(('v_ev_' + n, f(), dict(ax=0, ay=0)))
    for n in range(1, 14): o.append(('v_lv_%d' % n, badge(n), dict(ax=10, ay=22)))
    for c in FW:
        for k in range(5): o.append(('v_fw_%s_%d' % (c, k), fw(FW[c], k), dict(ax=23, ay=23)))
    o.append(('v_star', star(), dict(ax=3, ay=18)))
    for k in (0, 1): o.append(('v_fly_%d' % k, fly(k), dict(ax=1, ay=1)))
    return o
def anims(): return {}
