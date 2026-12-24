"""把 16 像素的小动物放大一倍，边角磨圆（Scale2x），再把眼睛和高光补细：破壳的画面用。"""
from px import Px, OUT, rgb
def scale2x(p):
    o = Px(p.w * 2, p.h * 2); g = p.get
    for y in range(p.h):
        for x in range(p.w):
            e = g(x, y); a, b, c, d = g(x, y - 1), g(x + 1, y), g(x - 1, y), g(x, y + 1)
            q = [e, e, e, e]
            if c == a and c != d and a != b: q[0] = a
            if a == b and a != c and b != d: q[1] = b
            if d == c and d != b and c != a: q[2] = c
            if b == d and b != a and d != c: q[3] = d
            for i, v in enumerate(q):
                if v[3]: o.set(x * 2 + i % 2, y * 2 + i // 2, v)
    return o
def big(p):
    """放大、描边减到一像素、眼睛里点一粒光"""
    o = scale2x(p); dark = rgb(OUT)
    drop = [(x, y) for y in range(o.h) for x in range(o.w) if o.get(x, y) == dark and any(not o.on(x + i, y + j) for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
    q = Px(o.w, o.h); q.paste(o, 0, 0)
    for x, y in drop: q.set(x, y, (0, 0, 0, 0))
    # 眼睛：四边都不是空的、2×4 的一块黑
    for y in range(1, q.h - 5):
        for x in range(1, q.w - 3):
            if all(q.get(x + i, y + j) == dark for i in (0, 1) for j in range(1, 3)) and all(q.get(x + i, y + j) != dark for i, j in ((-1, 1), (2, 1), (-1, 2), (2, 2), (0, -1), (1, -1), (0, 4), (1, 4))) and all(q.on(x + i, y + j) for i in (-1, 2) for j in range(4)):
                q.set(x, y, '#FFFFFF'); q.set(x + 1, y, dark); q.set(x, y + 1, dark)
    return q

def bignest(front=False, seed=7):
    """破壳时垫在底下的大窝：一根根稻草绕着编"""
    import random, math
    R = random.Random(seed); w, h = 62, 32; o = Px(w, h); cx, cy = 31, 17
    S = ['#FFF0C0', '#F0CF8A', '#DDB568', '#C4934A', '#9A6C35', '#7E5528']
    def ring(x, y): return ((x - cx) / 27) ** 2 + ((y - cy) / 12.5) ** 2, ((x - cx) / 19) ** 2 + ((y - cy + 3) / 6.4) ** 2
    for y in range(h):
        for x in range(w):
            r, ri = ring(x + .5, y + .5)
            if r > 1: continue
            if ri < 1: o.set(x, y, '#5B3A22' if y < cy - 3 else '#7A5230')
            else: o.set(x, y, S[4] if y > cy + 7 or x > cx + 22 else S[3])
    for k in range(260):
        a = R.random() * math.tau; d = R.random(); rx, ry = 19.5 + 7 * d, 7 + 5 * d; L = 5 + R.randrange(7); tilt = R.uniform(-.09, .09)
        lit = -math.cos(a) * .5 - math.sin(a) * .55 + (1 - abs(d - .45) * 1.6) * .7 + R.uniform(-.5, .5)
        c = S[max(0, min(5, int(round(3 - lit * 2))))]
        for i in range(L):
            t = a + i / rx; x = cx + math.cos(t) * (rx + i * tilt * 6); y = cy + math.sin(t) * (ry + i * tilt * 4) - 1.4 * (1 - d) * (1 if math.sin(t) > 0 else 0)
            r, ri = ring(x, y)
            if r < 1.03 and ri >= .96: o.set(x, y, c)
    if not front:
        for x, y, dx, dy, c in ((5, 13, -4, -4, S[1]), (57, 14, 3, -5, S[2]), (12, 9, -5, -3, S[2]), (49, 8, 5, -3, S[1]), (55, 20, 5, 1, S[3])):
            o.line(x, y, x + dx, y + dy, c)
    o.outline()
    if front:
        for y in range(h):
            for x in range(w):
                r, ri = ring(x + .5, y + .5)
                if y < cy - 2 or (ri < 1 and not any(ring(x + i + .5, y + j + .5)[1] >= 1 for i, j in ((0, 1),))): o.set(x, y, (0, 0, 0, 0))
    return o
