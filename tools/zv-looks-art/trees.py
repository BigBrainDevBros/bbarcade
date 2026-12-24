"""每个镇自己的树。三种一组，顶替 tree_oak_a / tree_oak_b / tree_pine（脚下挡路的范围不变，所以只是换了件衣服）。"""
from common import *
WILL = ['#C6E67C', '#93C653', '#5F9A44', '#3E7038']
def willow(w=42, h=52, seed=0, ramp=WILL, top=.27, trunkw=6, foot=(10, 6), cap=2):
    """垂柳：上面一顶圆冠，四周一绺一绺垂到快挨着地，中间撩开看得见树干"""
    p = Px(w, h); cx = w / 2; trunk(p, cx, h * .34, h, trunkw, WOOD, 3)
    for s in (-1, 1): p.line(cx, h * .58, cx + s * w * .2, h * .34, WOOD[3]); p.line(cx + s, h * .58, cx + s * w * .2 + s, h * .34, WOOD[2])
    cy = h * top; rx = w / 2 - 2; ry = h * top - 1.5; S = 4 if w < 50 else 5
    def L(x, back):                                             # 这一列垂到哪儿：每绺中间长、两边短，越靠外越长
        i = int(x // S); m = 1 - abs((x % S) - S / 2 + .5) / (S / 2); u = abs(x + .5 - cx) / rx
        return h * (.60 + .26 * min(1, u * 1.15) + (.04 if back else 0)) + (h2(i, 1 + back, seed) - .5) * h * .13 + m * 3.2 - 2
    for back in (1, 0):
        for x in range(1, w - 1):
            u = (x + .5 - cx) / rx
            if abs(u) >= 1 or (not back and abs(u) < .30) or (back and abs(u) < .16): continue
            y0 = cy - ry * math.sqrt(1 - u * u) * .4; m = x % S; i = x // S
            for y in range(int(y0), int(L(x, back))):
                r = ramp[1:] + ramp[3:] if back else ramp
                c = r[0] if m == 0 and u < .45 else r[2] if m == S - 1 else r[1]
                if m not in (0, S - 1) and (y + i * 3 + m) % 6 == 0: c = r[2] if u > 0 else r[0]
                if u > .55: c = r[1] if m == 0 else ramp[3] if m == S - 1 else r[2] if (y + i * 3 + m) % 7 else r[1]      # 背光那边也一绺一绺分得开
                t = (y - cy) / (h - cy); p.set(round(cx + (x + .5 - cx) * (1 + .05 * math.sin(max(0, t) * 3.1) - .13 * max(0, t) ** 2) - .5), y, c)
    canopy(p, [(cx, cy, rx * .98, ry), (cx - w * .17, cy - ry * .2, rx * .56, ry * .70), (cx + w * .2, cy + ry * .1, rx * .45, ry * .6)], ramp, seed, .06, .62)
    return finish(p, w // 2, list(foot), w * .3, cap)
def broad(w, h, blobs, ramp, seed=0, tw=5, tramp=WOOD, foot=(10, 6), rough=.1, cap=2, tt=.5, branch=True, marks=.03, after=None, sh=.3):
    """一般的阔叶树：blobs 是 0..1 的比例"""
    p = Px(w, h); cx = w / 2; trunk(p, cx, h * tt, h, tw, tramp, 2)
    if branch:
        p.line(cx, h * .72, cx - w * .2, h * .52, tramp[3]); p.line(cx - 1, h * .72, cx - w * .2 - 1, h * .52, tramp[2]); p.line(cx + 1, h * .68, cx + w * .2, h * .5, tramp[3])
    canopy(p, [(a * w, b * h, c * w, d * h) for a, b, c, d in blobs], ramp, seed, rough, .62, marks)
    if after: after(p)
    return finish(p, w // 2, list(foot), w * sh, cap)
RED = ['#FF9A5A', '#E4572E', '#B13527', '#7C2430']; ORA = ['#FFD36B', '#F09A35', '#C9682A', '#8E4326']; YEL = ['#FFF09A', '#F2C740', '#CF9430', '#94602A']
def maple(ramp, seed, w=38, h=50, foot=(10, 6)):
    """枫树：五团叶子像手掌一样撑开，边上刺刺的"""
    B = [(.5, .20, .27, .19), (.22, .40, .22, .17), (.79, .39, .21, .17), (.36, .33, .25, .19), (.62, .46, .26, .16)]
    def spikes(p):
        for i in range(26):                                     # 边上冒几个尖
            x = h2(i, 3, seed) * w; y = h2(i, 5, seed) * h * .62
            if p.on(x, y) and p.get(x, y)[:3] in [rgb(c)[:3] for c in ramp]:
                for dx, dy in ((-1, 0), (1, 0), (0, -1)):
                    if not p.on(x + dx * 2, y + dy * 2): p.set(x + dx, y + dy, ramp[1]); p.set(x + dx * 2, y + dy * 2, ramp[0] if dx < 0 or dy < 0 else ramp[2])
            elif i % 3 == 0 and p.on(x, y): p.set(x, y, ramp[0])
    return broad(w, h, B, ramp, seed, 5, DARKWOOD, foot, .16, 2, .45, True, .06, spikes)
def firtree(w, h, ramp, layers=5, seed=0, tramp=WOOD, foot=(8, 6), slim=1.0, cap=2, tw=4):
    """尖塔一样的针叶树：一层一层的裙边"""
    p = Px(w, h); cx = w / 2; trunk(p, cx, h * .8, h, tw, tramp, 1); H = h * .87
    for i in range(layers - 1, -1, -1):
        y0 = H * i / layers * .92; y1 = y0 + H / layers * 1.55 if i < layers - 1 else H; half = (w / 2 - 1) * (.32 + .68 * (i + 1) / layers) * slim
        def f(x, y):
            k = (y - y0) / (y1 - y0)
            if k < 0 or k > 1: return None
            hw = half * (.12 + .88 * k); u = (x - cx) / max(hw, .6); saw = (abs(int(x - cx)) % 4 < 2) * 1.6
            if abs(u) > 1 or y > y1 - saw * k: return None
            if k > .86: return ramp[2] if u < .2 else ramp[3]
            if u < -.35 and k > .25: return ramp[0] if (int(x) + int(y)) % 3 else ramp[1]
            return ramp[1] if u < .28 else ramp[2]
        p.fill(f)
    return finish(p, w // 2, list(foot), w * .3, cap)
CYP = ['#7FB58C', '#4F8D72', '#346B5C', '#234C48']
def column(w=18, h=50, ramp=CYP, seed=0):
    """柏树：瘦瘦一根火苗"""
    p = Px(w, h); cx = w / 2; trunk(p, cx, h * .8, h, 4, DARKWOOD, 1)
    def f(x, y):
        k = y / (h * .88)
        if k > 1: return None
        half = (w / 2 - 1) * min(1, math.sin(min(1, k * .62 + .08) * math.pi) * 1.05) * (1 + .1 * math.sin(y * 1.3)); u = (x - cx) / max(.6, half)
        if abs(u) > 1: return None
        s = (int(y + abs(x - cx) * 1.5) % 6)
        if u < -.3: return ramp[0] if s < 3 else ramp[1]
        return ramp[3] if u > .62 else (ramp[2] if s == 0 or u > .3 else ramp[1])
    p.fill(f); return finish(p, w // 2, [8, 6], w * .38, 2)
def blossom(ramp, seed, w=38, h=48, fruit=None, foot=(10, 6), bare=True, tramp=DARKWOOD, blobs=None):
    """开花的树：几团花云，中间露出弯弯的黑枝子"""
    p = Px(w, h); cx = w / 2; trunk(p, cx, h * .56, h, 5, tramp, 3, (1 if seed % 2 else -1) * 1.2)
    B = blobs or [(.52, .19, .25, .17), (.20, .36, .20, .15), (.80, .33, .20, .16), (.36, .27, .21, .15), (.62, .44, .24, .14), (.27, .50, .15, .10)]
    for a, b, c, d in B: p.line(cx, h * .64, a * w, b * h + d * h * .5, tramp[3]); p.line(cx - 1, h * .64, a * w - 1, b * h + d * h * .5, tramp[2])
    canopy(p, [(a * w, b * h, c * w, d * h) for a, b, c, d in B], ramp, seed, .13, .52, .05)
    leaf = {rgb(c)[:3] for c in ramp}
    for y in range(h):                                              # 花是一朵一朵的：撒亮点、小暗窝
        for x in range(w):
            if p.get(x, y)[:3] not in leaf: continue
            q = h2(x // 2, y // 2, seed + 40)
            if q < .10: p.set(x, y, ramp[0] if (x + y) % 3 else '#FFFFFF')
            elif q > .955: p.set(x, y, ramp[2])
    if bare:                                                        # 从花里透出来的枝子
        for a, b, c, d in B[1:4]: p.line(a * w + 1, (b + d * .55) * h, a * w + (1 if a < .5 else -1) * 3, (b + d * .2) * h, tramp[3])
    if fruit:
        for i in range(5):
            x = int(w * (.2 + .6 * h2(i, 1, seed))); y = int(h * (.22 + .3 * h2(i, 2, seed)))
            if p.on(x, y) and p.on(x + 1, y + 1): p.rect(x, y, 2, 2, fruit[1]); p.set(x, y, fruit[0]); p.set(x + 1, y + 1, fruit[2])
    return finish(p, w // 2, list(foot), w * .3, 1)
BAMB = ['#C5E08A', '#8DBB4E', '#5C8F3C', '#3B6636']; LEAFB = ['#A9D860', '#6DAF44', '#437F38', '#2C5A35']
def bamboo(n=6, w=30, h=54, seed=0, foot=(10, 6)):
    """一丛竹子：一节一节的竿子，顶上一蓬一蓬尖尖的细叶子"""
    p = Px(w, h); xs = [w * (.5 + (i - (n - 1) / 2) * .66 / max(1, n - 1)) + (h2(i, 1, seed) - .5) * 2 for i in range(n)]
    def leaves(cx, cy, r, L):                                   # 一蓬：中间实、边上是一片片尖叶
        for ring in (1, 0):
            for a in range(9):
                an = a / 9 * 6.28 + ring * .35 + seed; ln = L * (1.05 if ring else .68) * (.8 + .4 * h2(a, ring, seed + int(cx)))
                for t in range(int(ln) + 1):
                    x = cx + math.cos(an) * t; y = cy + math.sin(an) * t * .62 + t * t * .03; c = r[0] if math.sin(an) < -.1 and math.cos(an) < .5 else r[2] if math.sin(an) > .45 else r[1]
                    p.set(x, y, c)
                    if t < ln * .8: p.set(x, y + 1, r[2] if c != r[2] else r[3])
                    if t < ln * .45: p.set(x + 1, y, c)
    order = sorted(range(n), key=lambda i: h2(i, 9, seed))
    for j, i in enumerate(order):
        x = xs[i]; back = j < n // 2; top = h * ((.12 if back else .20) + .12 * h2(i, 2, seed)); lean = (x - w / 2) * .10; r = BAMB[1:] + BAMB[3:] if back else BAMB; bot = h - (3 if back else 0)
        for y in range(int(top), int(bot)):
            k = 1 - (y - top) / (bot - top); xx = round(x + lean * k); node = (int(bot) - y + i * 3) % 9
            for d, c in enumerate((r[0], r[1], r[2])): p.set(xx + d - 1, y, r[3] if node == 0 else r[0] if node == 1 else c)
        if back: leaves(x + lean, top + 5, LEAFB[1:] + LEAFB[3:], w * .27)
    for j, i in enumerate(order):
        if j < n // 2: continue
        x = xs[i]; top = h * (.20 + .12 * h2(i, 2, seed)); leaves(x, top + 1, LEAFB, w * .25)
        if j % 2: leaves(x + (3 if x < w / 2 else -3), top + h * .24, LEAFB, w * .17)
    return finish(p, w // 2, list(foot), w * .34, 1)
MISTF = ['#A6E2CF', '#58AE9C', '#347C7C', '#22565E']
CYPR = ['#C8C27A', '#98A050', '#6C7A3E', '#485632']; CYPO = ['#E0B070', '#B98548', '#8C5E36', '#5E3E2A']
def swampcy(ramp, seed=0, w=26, h=52):
    """水杉：瘦高、羽毛一样，树根露在外头站在水边"""
    p = Px(w, h); cx = w / 2; trunk(p, cx, h * .55, h, 4, DARKWOOD, 1)
    for s in (-1, 1):
        p.line(cx + s * 2, h - 7, cx + s * 6, h - 1, DARKWOOD[2]); p.line(cx + s * 3, h - 6, cx + s * 7, h - 1, DARKWOOD[3])
    H = h * .84
    def f(x, y):
        k = y / H
        if k > 1: return None
        half = (w / 2 - 2) * (k ** .8) * (1 if k < .72 else (1 - (k - .72) * 1.3)); d = x - cx; row = int(y + abs(d) * .55) % 5
        if abs(d) > half + (1.4 if row < 2 else -1.2): return None
        if row == 4: return ramp[3] if d > 0 else ramp[2]
        return (ramp[0] if row < 2 else ramp[1]) if d < -half * .25 else ramp[1] if d < half * .35 else ramp[2]
    p.fill(f); return finish(p, w // 2, [8, 6], w * .32, 1)
LAKEF = ['#A4E2A8', '#5DB884', '#3A8A74', '#28615C']
PINEF = ['#A3BF6A', '#5F9150', '#3E6C46', '#294C3A']; PTR = ['#E0A070', '#C0744A', '#94523A', '#6B382E']
def cloudpine(w=42, h=60, seed=0, foot=(10, 6), plates=None, tw=5):
    """黄山松那样的：红褐色的弯树干，一层一层平平的松针云"""
    p = Px(w, h); cx = w / 2; pts = [(cx, h), (cx - 1, h * .78), (cx + 3, h * .56), (cx - 1, h * .34), (cx + 1, h * .16)]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = int(y0 - y1) + 1
        for i in range(n):
            k = i / n; x = x0 + (x1 - x0) * k; y = y0 - i; wd = max(2, tw * (.45 + .55 * y / h)); 
            if y > h - 3: wd += 3
            for j in range(int(wd)): t = j / wd; p.set(x - wd / 2 + j, y - 1, PTR[0] if t < .2 else PTR[3] if t > .7 else PTR[1] if (int(y) // 3 + j) % 3 else PTR[2])
    P = plates or [(.50, .11, .26, .075), (.26, .27, .24, .075), (.74, .33, .24, .075), (.36, .45, .26, .07), (.72, .54, .20, .06)]
    for a, b, c, d in P: p.line(cx, h * (b + .12), a * w, h * (b + d * .4), PTR[2]); p.line(cx, h * (b + .12) + 1, a * w, h * (b + d * .4) + 1, PTR[3])
    for i, (a, b, c, d) in enumerate(P):
        def f(x, y):
            u = (x - a * w) / (c * w); v = (y - b * h) / (d * h)
            if v > 0: v *= 1.5
            wob = 1 + .10 * math.sin(x * 1.9 + seed + i)
            if u * u + v * v > wob: return None
            if v > .30: return PINEF[3] if (int(x) + i) % 3 else PINEF[2]
            if v < -.30 and u < .55: return PINEF[0] if (int(x) + int(y)) % 4 else PINEF[1]
            return PINEF[1] if u < .4 else PINEF[2]
        p.fill(f)
    return finish(p, w // 2, list(foot), w * .3, 1)
APR = ['#FFFFFF', '#FFE3E6', '#F6B9C4', '#D98A9E']; APR2 = ['#FFF6F0', '#FBCBD2', '#EE9DB0', '#C76F8A']
PEA = ['#FFC9DA', '#F77FA6', '#D94F82', '#9E3463']; PEA2 = ['#FFDDE4', '#FA9DB6', '#E2668F', '#A83F6B']
SAGE = ['#A8CFA0', '#6FA67C', '#47796A', '#2F5652']; GINK = ['#DDE58C', '#A5BD5A', '#74904A', '#4E6A3E']
O2 = [(.5, .24, .34, .22), (.28, .38, .26, .17), (.72, .38, .26, .17), (.5, .42, .30, .15)]
O3 = [(.46, .20, .28, .17), (.70, .32, .27, .18), (.28, .36, .27, .18), (.52, .42, .32, .15)]
def trio(k):
    return [
        lambda: (willow(42, 50, 1), willow(38, 48, 5, ['#D4EA86', '#A5CE58', '#6EA548', '#48793A']), broad(28, 50, [(.5, .18, .30, .16), (.5, .34, .42, .18), (.5, .48, .36, .12)], WILL[:1] + ['#7DB84E', '#4F8C40', '#356234'], 3, 4, WOOD, (8, 6))),
        lambda: (maple(RED, 2), maple(ORA, 5, 36, 48), maple(YEL, 9, 32, 48, (8, 6))),
        lambda: (broad(36, 48, O2, SAGE, 4, 5, DARKWOOD), broad(34, 50, O3, GINK, 8, 5, WOOD), column()),
        lambda: (blossom(APR, 2), blossom(APR2, 5, 36, 46), broad(28, 46, [(.5, .22, .34, .2), (.5, .40, .42, .17)], ['#C4E58E', '#8FC75E', '#5E9C4C', '#40743E'], 6, 4, WOOD, (8, 6))),
        lambda: (firtree(30, 54, MISTF, 5, 1, foot=(10, 6)), firtree(34, 50, ['#C2EDD8', '#7CC4AC', '#4A9489', '#2E686A'], 4, 2, foot=(10, 6)), firtree(22, 50, MISTF, 6, 3)),
        lambda: (swampcy(CYPR, 1, 30, 52), swampcy(CYPO, 2, 28, 50), broad(28, 46, [(.5, .22, .34, .18), (.36, .38, .3, .15), (.66, .40, .3, .15)], ['#D3D58A', '#A3AD58', '#747F42', '#4F5A34'], 6, 4, DARKWOOD, (8, 6))),
        lambda: (bamboo(6, 32, 56, 1), bamboo(5, 28, 52, 7), bamboo(4, 24, 50, 13, (8, 6))),
        lambda: (blossom(PEA, 3, 40, 48), blossom(PEA2, 8, 36, 46, ['#FFE2A8', '#FFAF6E', '#E5677D']), broad(28, 46, [(.5, .22, .34, .2), (.5, .40, .42, .17)], ['#DDE977', '#AAC64C', '#76983E', '#516F38'], 4, 4, WOOD, (8, 6))),
        lambda: (broad(44, 48, [(.5, .26, .30, .20), (.22, .36, .22, .16), (.78, .36, .22, .16), (.5, .40, .40, .13)], LAKEF, 2, 6, WOOD), broad(36, 48, O3, ['#C2EDB0', '#7FCB8E', '#4E9F7E', '#347468'], 6, 5, WOOD), firtree(24, 50, LAKEF, 5, 4, foot=(8, 6))),
        lambda: (cloudpine(42, 60, 1), cloudpine(38, 56, 4, plates=[(.48, .12, .28, .08), (.76, .28, .22, .075), (.24, .36, .24, .075), (.64, .48, .28, .07)]), firtree(24, 58, PINEF, 6, 5, PTR, (8, 6))),
    ][k]()
def giants(k):
    """镇里最大的那一棵（有的镇没有）"""
    if k == 0: return {'giant': willow(74, 92, 3, WILL, .27, 12, (24, 9))}
    if k == 1: return {'giant': maple(RED, 7, 66, 82, (22, 9))}
    if k == 3: return {'giant': blossom(APR2, 3, 70, 82, None, (22, 9), True, DARKWOOD, [(.50, .15, .22, .13), (.19, .32, .16, .13), (.81, .30, .15, .13), (.30, .21, .20, .13), (.70, .20, .20, .13), (.38, .36, .20, .12), (.66, .40, .22, .12), (.18, .48, .13, .08), (.83, .46, .12, .08)])}
    if k == 7: return {'giant': blossom(PEA, 6, 70, 80, ['#FFE2A8', '#FFAF6E', '#E5677D'], (22, 9), True, DARKWOOD, [(.50, .15, .22, .13), (.19, .32, .16, .13), (.81, .30, .15, .13), (.31, .21, .19, .13), (.69, .20, .19, .13), (.38, .36, .20, .12), (.64, .40, .20, .12)])}
    if k == 9: return {'giant': cloudpine(66, 96, 2, (18, 8), [(.52, .08, .22, .055), (.28, .19, .24, .06), (.76, .24, .22, .06), (.40, .33, .24, .055), (.16, .42, .15, .05), (.74, .43, .24, .055), (.36, .54, .2, .045)], 9)}
    return {}
if __name__ == '__main__':
    out = sys.argv[1]; rows = []
    for k in range(10): t = trio(k); rows.append([PROPS.get('tree_oak_a')[0]] + [a for a, _ in t] + [a for a, _ in giants(k).values()])
    W = 270; o = Image.new('RGBA', (W * 2, 98 * 5), (0, 0, 0, 255))
    for k, r in enumerate(rows):
        X = (k % 2) * W; Y = (k // 2) * 98; o.paste(rgb(ground(k)[1]), (X, Y, X + W, Y + 98)); x = X + 4
        for p in r: o.alpha_composite(p.im, (x, Y + 96 - p.h)); x += p.w + 5
    o.resize((o.width * 3, o.height * 3), 0).save(out)
