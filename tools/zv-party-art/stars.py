"""星星：普通的金星会转，大的那种是蓝的，有脸，值三颗；还有落下来的尾巴、地上的光圈、捡到的那一下、皇冠、铜板。"""
from common import *
def star_pts(cx, cy, R, r, rot=0, sx=1):
    pts = []
    for i in range(10):
        a = -math.pi / 2 + rot + i * math.pi / 5; q = R if i % 2 == 0 else r
        pts.append((cx + math.cos(a) * q * sx, cy + math.sin(a) * q))
    return pts
def star(size, R, r, pal, sx=1, glint=None, rot=0):
    p = Px(size, size); c = size / 2; cy = c + R * .06
    def col(x, y):
        dx = (x - c) / max(.2, sx); dy = y - cy
        k = (dx * .75 + dy * .85) / R          # 左上亮右下暗
        # 五个角各有一条棱：左半边亮，右半边暗
        a = (math.atan2(dy, dx) + math.pi / 2 - rot) % (math.pi * 2 / 5); half = a < math.pi / 5
        v = .43 + k * .42 + (.11 if half else -.09)
        return pal[max(0, min(len(pal) - 1, int(v * len(pal))))]
    p.poly(star_pts(c, cy, R, r, rot, sx), col)
    q = Px(size + 2, size + 2); q.paste(p, 1, 1); q.outline(INK)
    return q
STAR_PAL = ['#FFFBE0', '#FFF0A8', '#FFE06E', '#FFD04A', '#F5B23A', '#D98A2B']
BLUE_PAL = ['#FFFFFF', '#D4F3FF', '#9FDDFA', '#6FC0EE', '#4A97D2', '#3A73A0']
STAR = [
    '.......#.......',
    '......#w#......',
    '......#l#......',
    '.....#llyy#....'[:15],
    '.#####lyyy####.',
    '#wllllyyyyyyYO#',
    '.#llwllyyyyYO#.',
    '..#lwlyyyyYO#..',
    '...#lyyyyyY#...',
    '...#lyyyyyY#...',
    '..#llyyyyyYO#..',
    '..#lyyyYYYYO#..',
    '.#lyyYO#OYYOO#.',
    '.#yYO#...#OOQ#.',
    '..##.......##..']
STAR[3] = '.....#lly#.....'; STAR[4] = '.####llyyy####.'; STAR[5] = '#wlllllyyyyyYO#'
SPIN = [
    '....#....', '...#l#...', '...#l#...', '..#lyY#..', '###lyY###', '#lllyyYO#', '.#lyyYO#.', '..#lyY#..', '..#lyY#..', '..#lyY#..', '.#llyYO#.', '.#lyYYO#.', '.#yY#OO#.', '.#Y#.#O#.', '..#...#..']
EDGE = ['.#.', '#l#', '#l#', '#y#', '#y#', '#y#', '#y#', '#y#', '#Y#', '#Y#', '#Y#', '#Y#', '#O#', '#O#', '.#.']
SP = {'#': INK, 'w': '#FFFFFF', 'l': '#FFF0A8', 'y': '#FFD85C', 'Y': '#F5B93E', 'O': '#D98A2B', 'Q': '#A85F22'}
def small():
    g = art(STAR, SP); h = Px(g.w, g.h); h.paste(g, 0, 0)
    for x, y in ((5, 6), (6, 5), (6, 6), (5, 7), (6, 7), (7, 5), (7, 4), (4, 7)): h.set(x, y, '#FFFFFF')
    a = art(SPIN, SP); b = art(EDGE, SP); o = []
    for q in (g, h, a, b, a.flipx()):
        r = Px(15, 15); r.paste(q, (15 - q.w) // 2, 0); o.append(r)
    return o
def big():
    """三帧：平常、眨眼、头顶一闪"""
    out = []
    for i in range(3):
        p = star(28, 14, 7.5, BLUE_PAL); ey = 13                # 左右对称轴在 14.5/15.5 之间
        if i == 1:
            for x in (9, 17): p.set(x, ey + 1, INK); p.set(x + 1, ey + 2, INK); p.set(x + 2, ey + 2, INK); p.set(x + 3, ey + 1, INK)
        else:
            for x in (10, 18): p.rect(x, ey, 2, 3, INK); p.set(x, ey, '#FFFFFF')
        for x, y in ((13, 4), (14, 5), (15, 5), (16, 4)): p.set(x, ey + y, INK)
        for x in (8, 9, 20, 21): p.set(x, ey + 4, '#F58AA8')
        if i == 2:
            for x, y in ((15, 6), (13, 7), (14, 7), (15, 7), (16, 7), (17, 7), (15, 8), (15, 5), (15, 9)): p.set(x, y, '#FFFFFF')
        out.append(p)
    return out
def trail(w, h, core, edge):
    """落下来的尾巴：越往上越淡越细，四段"""
    p = Px(w, h); c = w / 2
    for y in range(h):
        k = (y + 1) / h; half = c * (.25 + .75 * k); a = [60, 110, 160, 210][min(3, int(k * 4))]
        for x in range(w):
            d = abs(x + .5 - c)
            if d > half: continue
            if y < h * .3 and (x * 3 + y) % 3 == 0: continue
            r, g, b, _ = rgb(core if d < half * .5 else edge); p.p[x, y] = (r, g, b, a)
    return p
def mark(i, col):
    """星星要落在这儿：地上一个扁圈，越来越小"""
    rx, ry = [(12, 6), (9, 4.5), (6, 3)][i]; p = Px(int(rx * 2 + 2), int(ry * 2 + 2)); r, g, b, _ = rgb(col)
    for y in range(p.h):
        for x in range(p.w):
            d = math.hypot((x + .5 - p.w / 2) / rx, (y + .5 - p.h / 2) / ry)
            if .74 < d <= 1.02: p.p[x, y] = (r, g, b, 230)
            elif d <= .74: p.p[x, y] = (r, g, b, 70)
    return p
def pop(i, pal):
    """捡到的那一下：小光点往外蹦"""
    p = Px(27, 27); c = 13
    R = [3, 6, 9, 11.5, 13][i]
    if i == 0:
        p.ell(c + .5, c + .5, 5.5, 5.5, pal[0]); p.ell(c + .5, c + .5, 3.2, 3.2, '#FFFFFF'); return p
    if i == 1:
        for k in range(8):
            a = k * math.pi / 4; L = 9 if k % 2 == 0 else 6
            for q in range(3, L): p.set(c + round(math.cos(a) * q), c + round(math.sin(a) * q), '#FFFFFF' if q < L - 2 else pal[1])
        p.rect(c - 1, c - 1, 3, 3, '#FFFFFF'); return p
    for k in range(8):
        a = k * math.pi / 4 + .2 * i; q = R if k % 2 == 0 else R * .72; x = c + round(math.cos(a) * q); y = c + round(math.sin(a) * q)
        if i == 2:
            for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)): p.set(x + dx, y + dy, '#FFFFFF' if dx == dy == 0 else pal[1])
        elif i == 3:
            p.set(x, y, pal[1]); p.set(x + 1, y, pal[1] if k % 2 else '#FFFFFF')
        elif k % 2 == 0: p.set(x, y, pal[2])
    return p
MINI = ['...a...', '...b...', '.abbba.', '..bbb..', '.ab.ba.']
def minis():
    a = Px(7, 7)
    for x, y, c in ((3, 0, 0), (3, 1, 1), (3, 2, 0), (0, 3, 1), (1, 3, 1), (2, 3, 0), (3, 3, 0), (4, 3, 0), (5, 3, 1), (6, 3, 1), (3, 4, 0), (3, 5, 1), (3, 6, 1)): a.set(x, y, ['#FFFFFF', '#FFE06E'][c])
    b = Px(5, 5)
    for x, y, c in ((2, 0, 1), (2, 1, 0), (0, 2, 1), (1, 2, 0), (2, 2, 0), (3, 2, 0), (4, 2, 1), (2, 3, 0), (2, 4, 1)): b.set(x, y, ['#FFFFFF', '#FFD04A'][c])
    d = Px(3, 3); d.set(1, 0, '#FFE06E'); d.set(0, 1, '#FFE06E'); d.set(1, 1, '#FFFFFF'); d.set(2, 1, '#FFE06E'); d.set(1, 2, '#FFE06E')
    return [a, b, d]
def beam():
    """光柱的一小截（竖着拉长用），中间白两边金"""
    p = Px(56, 1)
    for x in range(56):
        d = abs(x + .5 - 28) / 28
        c, a = ('#FFFFFF', 225) if d < .2 else ('#FFEFA0', 205) if d < .42 else ('#FFCF45', 170) if d < .7 else ('#F2932E', 120)
        r, g, b, _ = rgb(c); p.p[x, 0] = (r, g, b, a)
    return p
def halo(i):
    """光柱落在地上的圈"""
    rx, ry = [(30, 15), (36, 18), (42, 21)][i]; p = Px(rx * 2 + 2, ry * 2 + 2)
    for y in range(p.h):
        for x in range(p.w):
            d = math.hypot((x + .5 - p.w / 2) / rx, (y + .5 - p.h / 2) / ry)
            if d > 1.01: continue
            c, a = ('#FFE28A', 200) if d > .92 else ('#FFF6C8', 95) if d > .55 else ('#FFFFFF', 130)
            r, g, b, _ = rgb(c); p.p[x, y] = (r, g, b, a)
    return p
CROWN = [
    '....#.....#.....#....',
    '...#w#...#w#...#w#...',
    '....#...#lyy#...#....',
    '.#.#l#..#lyY#..#y#.#.',
    '#w##ly#.#lyY#.#yY##w#',
    '.#l#lyy##lyY##yyY#Y#.',
    '.#lyyyyyyyyyyyyyyyY#.',
    '.#lyyyyyyyyyyyyyyYY#.',
    '.#lyrRyyybBbyyygGYY#.',
    '.#lyRRyyybBByyyGGYY#.',
    '.#YYYYYYYYYYYYYYYOO#.',
    '..#################..']
def crowns():
    pal = {'#': INK, 'w': '#FFFFFF', 'l': GOLD[1], 'y': GOLD[2], 'Y': GOLD[3], 'O': GOLD[4], 'r': '#F58A6E', 'R': '#D9483B', 'b': '#BFE9FF', 'B': '#57A0D3', 'g': '#9BE08F', 'G': '#3E8948'}
    a = art(CROWN, pal); out = [a]
    for k in range(3):
        b = Px(a.w, a.h); b.paste(a, 0, 0)
        for y in range(5, 11):
            for d in range(2):
                x = 4 + k * 5 + (9 - y) + d
                if b.get(x, y)[:3] not in (rgb(INK)[:3], (0, 0, 0)) and b.on(x, y): b.set(x, y, '#FFFBE0')
        out.append(b)
    return out
def coins():
    out = []
    for w in (8, 6, 2, 6):
        p = Px(10, 10)
        def sh(u, v, w=w): return GOLD[1] if u + v < -.7 else GOLD[2] if u + v < .5 else GOLD[4]
        p.ell(5, 5, w / 2, 4, GOLD[2], sh)
        if w == 8: p.rect(4, 4, 2, 2, GOLD[4]); p.set(4, 4, GOLD[5])
        elif w == 6: p.rect(4, 4, 1, 2, GOLD[4])
        p.outline(INK); out.append(p)
    return out
