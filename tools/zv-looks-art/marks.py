"""每个镇独有的地标和小摆设。marks(k) → { 名字: (Px, 参数) }；带 _0 _1 的是会动的几帧（build.py 自动连成动画）。"""
from common import *
from parts import SOIL, ROCK, MOSSY, BAMBOO, LIT, BRG
import trees
def roof(p, cx, y0, y1, w0, w1, c, lift=2, row=4, tile=5):
    """两坡瓦顶：c 亮、底、暗、边；檐角往上翘 lift"""
    for y in range(y0, y1):
        k = (y - y0) / max(1, y1 - 1 - y0); half = (w0 + (w1 - w0) * (k ** 1.25)) / 2
        for x in range(int(cx - half), int(cx + half)):
            d = x + .5 - cx; r = (y - y0) % row; left = d < 0; q = c[1] if left else c[2]
            if r == row - 1: q = c[2] if left else c[3]
            elif r == 0 and left: q = c[0]
            elif int(x + (y - y0) // row * 3) % tile == 0: q = c[2] if left else c[3]
            p.set(x, y, q)
    h = int(w1 / 2)
    for i in range(lift + 1): p.rect(cx - h - 1 + i, y1 - 1 - (lift - i), 3, 2, c[2]); p.rect(cx + h - 2 - i, y1 - 1 - (lift - i), 3, 2, c[3])
    p.rect(cx - h + 1, y1, h * 2 - 2, 2, c[2]); p.rect(cx - h + 1, y1, h - 1, 1, c[1]); p.rect(cx - h + 1, y1 + 1, h * 2 - 2, 1, c[3])
def post(p, x, y0, y1, c, w=3): p.rect(x, y0, w, y1 - y0, c[1]); p.rect(x, y0, 1, y1 - y0, c[0]); p.rect(x + w - 1, y0, 1, y1 - y0, c[3] if len(c) > 3 else c[2])
def blocks(p, x0, y0, w, h, c, bw=8, bh=5, seed=0):
    for y in range(h):
        for x in range(w):
            r = y // bh; X = x + (r % 2) * (bw // 2); e = y % bh; q = c[1] if h2(X // bw, r, seed) < .68 else c[0]
            if e == bh - 1 or X % bw == 0: q = c[2]
            if x > w * .72: q = mix(q, c[3], .35)
            p.set(x0 + x, y0 + y, q)
def crag(w, h, ramp, seed=0, top=None):
    """一座石山：几根竖着的石柱挤在一起，左亮右暗"""
    p = Px(w, h); cols = [(.5, 1.0, .34), (.24, .72, .26), (.78, .62, .26), (.38, .52, .26), (.64, .40, .3), (.14, .34, .2), (.88, .30, .2)]
    for i, (cx, hh, ww) in enumerate(cols):
        X = cx * w; Hh = hh * h - 1; W2 = ww * w / 2 + 1
        def f(x, y):
            v = (h - y) / Hh
            if v > 1 or v < 0: return None
            half = W2 * min(1.12, (1.12 - v * .32)) * (1 if v < .86 else math.sqrt(max(0, 1 - ((v - .86) / .14) ** 2)) * .5 + .5); u = (x - X + math.sin(v * 7 + seed + i) * 1.2) / half
            if abs(u) > 1: return None
            j = (h2(int(y) // 5, i, seed) - .5) * .34 + (h2(int(y) // 2, i, seed + 1) - .5) * .12      # 棱线一段一段地错开，像劈开的岩石
            if top and v > .87 + .05 * math.sin(x * .8): return top[0] if u < .1 else top[1]
            if u < -.58 + j * .5: return ramp[0]
            if u > .62 + j * .6: return ramp[3]
            if u > .10 + j: return ramp[2]
            c = (int(y) + i * 5 + seed) % 13; return ramp[2] if c == 0 and u > -.3 + j else ramp[0] if c == 1 and u > -.3 + j else ramp[1]
        p.fill(f)
        for y in range(int(h - Hh * .8), h - 2): 
            if h2(y, i, seed) < .10: p.set(X + (h2(i, y, 3) - .5) * W2, y, ramp[3])
    return p
def water_col(t, x, y, w):
    e = x / w; s = (y - t * 4 + int(x * 2.7) * 3) % 12
    return '#FFFFFF' if s < 3 and (int(x) % 3 != 1) else '#D4F1FF' if s < 6 else '#8CCBEE' if .12 < e < .88 else '#57A0D3'
# ---------------- 柳溪 ----------------
def duck(t):
    p = Px(16, 13); W = ['#FFFFFF', '#F1ECE2', '#C4BAAD']; y = t
    p.ell(9, 7 + y * .5, 5.4, 3.4, W[0], lambda u, v: W[2] if v > .35 else W[1] if u > .3 else W[0]); p.ell(4.4, 4 + y * .5, 2.5, 2.4, '#3E8948', lambda u, v: '#5BA85A' if u + v < -.2 else '#2F6B3C'); p.rect(0, 4 + (y > 0), 2, 1, '#F0A04B'); p.set(4, 3, INK); p.rect(13, 4, 2, 2, W[1]); p.rect(3, 6 + (y > 0), 3, 1, '#FFFFFF')
    q = framed(p).outline(INK)
    for x in range(1, 17): q.set(x, 11, '#D4F1FF') if (x + t * 2) % 4 < 2 else None
    return q, dict(ax=9, ay=11)
def lotus(v, col, w=30, h=20):
    """水面上一片一片的圆叶子，夹着花"""
    p = Px(w, h); L = ['#A5DC86', '#6DB868', '#3E8948']; spots = [(8, 13, 6.4, 3.8), (20, 15, 7, 3.8), (15, 7, 6, 3.4), (26, 8, 4, 2.6)] if v == 0 else [(7, 7, 5.6, 3.3), (18, 11, 6.6, 3.8), (9, 15, 4.6, 2.7)]
    for x, y, a, b in spots:
        p.ell(x, y + 1, a, b, L[2]); p.ell(x, y, a, b, L[1], lambda u, v2: L[0] if u + v2 < -.55 else L[1]); p.line(x, y, x + a, y - b * .6, None); p.set(x, y, L[2])
    for x, y in ([(13, 9), (24, 12)] if v == 0 else [(14, 6)]):
        for dx, dy, c in ((-3, -1, 1), (3, -1, 1), (-2, -3, 0), (2, -3, 0), (0, -4, 0), (-1, -1, 0), (1, -1, 1), (0, 0, 1), (0, -2, 2), (-3, -2, 0), (3, -2, 1), (-1, -3, 0), (1, -3, 0), (-2, -1, 0), (2, -1, 1), (0, -1, 1), (0, -3, 0), (-2, -2, 0), (2, -2, 1), (-1, -2, 0), (1, -2, 2)): p.set(x + dx, y + dy, col[c])
    return framed(p).outline(INK), dict(ax=w // 2 + 1, ay=h)
def washstone():
    p = Px(40, 18)
    for i, (x, y, w) in enumerate(((0, 9, 13), (12, 5, 15), (26, 9, 13))): boulder(p, x + w / 2, y + 8, w, 8, STONE, i)
    return framed(p).outline(INK), dict(ax=20, ay=18)
def bankstones(v, ramp):
    p = Px(16, 9); 
    for x, w, h in (((4, 8, 6), (12, 7, 5)) if v == 0 else ((3, 6, 4), (10, 9, 7))): boulder(p, x, 9, w, h, ramp, v)
    return framed(p).outline(INK), dict(ax=8, ay=9)
def rowboat(c=WOOD, rim='#97CB5C'):
    p = Px(44, 18)
    def f(x, y):
        u = (x - 22) / 21; top = 6 - 4.5 * u * u * u * u; bot = 16 - 7 * u * u
        if abs(u) > 1 or y < top or y > bot: return None
        if y < top + 1.6: return rim
        if y < top + 5 and abs(u) < .82: return c[3] if y < top + 3.4 else c[4]
        return c[1] if (y - top) % 4 < 2.6 else c[2]
    p.fill(f); p.rect(15, 5, 3, 5, c[1]); p.rect(27, 5, 3, 5, c[1]); p.line(8, 2, 33, 12, c[0]); p.line(8, 3, 33, 13, c[2]); return framed(p).outline(INK), dict(ax=23, ay=17)
# ---------------- 枫林 ----------------
MR = ['#D9C7B6', '#B09684', '#866A60', '#5C4648']
def fall(t):
    """山泉瀑布：石壁中间一道白水落下来，底下一汪潭"""
    W, H = 60, 96; p = crag(W, H - 8, MR, 3, ['#E4B25A', '#B8803C']); q = Px(W, H); q.paste(p, 0, 0); p = q
    for y in range(10, H - 12):
        hw = 6.5 + (y / H) * 3.5 + (1.5 if y > 44 else 0); cx = 30 + (2 if y > 44 else 0)
        for x in range(int(cx - hw), int(cx + hw)):
            p.set(x, y, water_col(t, x - (cx - hw), y + (0 if y < 44 else 5), hw * 2))
        p.set(cx - hw - 1, y, MR[3]); p.set(cx + hw, y, MR[3])
    for x in range(22, 42): p.set(x, 44, '#FFFFFF' if (x + t) % 3 else '#D4F1FF'); p.set(x, 45, '#FFFFFF')
    p.ell(30, H - 9, 27, 7.5, '#7FC0DA', lambda u, v: '#FFFFFF' if (abs(math.hypot(u, v * .9) - (.34 + t * .1)) < .07 or v < -.45 and abs(u) < .42) else '#D4F1FF' if v < -.2 and abs(u) < .5 else '#7FC0DA' if v < .55 else '#57A0C0')
    for i, (x, y, w, h) in enumerate(((5, H - 2, 12, 9), (15, H, 12, 7), (54, H - 2, 12, 9), (44, H, 11, 6), (30, H, 14, 5))): boulder(p, x, y, w, h, MR, i)
    r = framed(p).outline(INK); return r, dict(ax=31, ay=H, foot=[56, 34], cap=1)
def crags(v, ramp=MR, top=('#E4B25A', '#B8803C')):
    p = crag(*((46, 54) if v == 0 else (36, 42)), ramp, 5 + v * 4, top); return finish(p, p.w // 2, [p.w - 8, 14], p.w * .5, 1)
def leafpile(k):
    p = Px(26, 13); cs = LIT[k][0]; p.ell(13, 13, 12.5, 11, cs[0], lambda u, v: cs[int(h2((u + 2) * 9, (v + 2) * 8, k) * len(cs))] if v < .4 or h2(u * 20, v * 20) < .7 else mix(cs[0], INK, .35)); q = p.crop(); return finish(q, q.w // 2, [18, 6], 11, 1)
def ringseat():
    """大树底下一圈石凳"""
    p = Px(52, 16); p.ell(26, 8, 25.5, 7.6, STONE[1], lambda u, v: None if u * u * 1.35 + v * v * 1.9 < .62 else STONE[0] if v < -.4 or u < -.8 else STONE[1] if v < .45 else STONE[3])
    for x in (8, 19, 33, 44): p.set(x, 13, STONE[4]); p.set(x, 14, STONE[4])
    return framed(p).outline(INK), dict(ax=27, ay=16)
# ---------------- 石桥 ----------------
def pagoda():
    W, H = 50, 104; p = Px(W, H); cx = 25; s = SLATE
    p.rect(3, 97, 44, 6, s[1]); p.rect(3, 97, 44, 1, s[0]); p.rect(3, 101, 44, 2, s[3]); p.rect(7, 92, 36, 5, s[1]); p.rect(7, 92, 36, 1, s[0]); p.rect(35, 93, 8, 4, s[2])
    y = 92; ws = (28, 24, 20, 16)
    for i, w in enumerate(ws):
        h = 17 - i * 2; blocks(p, cx - w // 2, y - h, w, h, s[0:4], 7, 5, i); dw = 8 - i; p.rect(cx - dw // 2 - 1, y - h + 4, dw + 2, h - 4, s[3]); p.rect(cx - dw // 2, y - h + 5, dw, h - 5, '#4A3A44' if i else '#3A2E38')
        p.rect(cx - dw // 2, y - 5 if i else y - 7, dw, 4 if i else 5, '#FFE2A8'); p.rect(cx - dw // 2, y - 5 if i else y - 7, 2, 4 if i else 5, '#FFF7DC')
        y -= h; roof(p, cx, y - 6, y - 1, w - 2, w + 14, ['#9FB4C0', '#738896', '#546674', '#3A4854'], 2, 3, 4); y -= 5
    p.rect(cx - 3, y - 7, 6, 4, s[1]); p.rect(cx - 2, y - 11, 4, 4, s[2]); p.rect(cx - 1, y - 17, 2, 7, '#F0C04B'); p.set(cx - 1, y - 17, '#FFF1A8')
    for x, yy in ((8, 100), (12, 99), (40, 101), (15, 90), (34, 88)): p.set(x, yy, '#7DB48F'); p.set(x + 1, yy, '#5E9A78')
    return finish(p, cx, [44, 14], 24, 2)
def slantern():
    p = Px(24, 36); s = SLATE; cx = 12
    p.poly([(0, 14), (12, 5), (24, 14)], lambda x, y: s[1] if x < 11 else s[2]); p.rect(0, 13, 24, 3, s[2]); p.rect(0, 13, 12, 1, s[0]); p.rect(0, 15, 24, 1, s[3]); p.ell(12, 4, 2.6, 3, s[1])
    p.rect(4, 16, 16, 9, s[1]); p.rect(17, 16, 3, 9, s[2]); p.rect(7, 17, 9, 7, '#FFE2A8'); p.rect(7, 17, 2, 7, '#FFF7DC'); p.rect(11, 17, 1, 7, s[3]); p.rect(3, 25, 18, 2, s[2]); p.rect(3, 25, 18, 1, s[0]); p.rect(8, 27, 8, 6, s[1]); p.rect(8, 27, 2, 6, s[0]); p.rect(14, 27, 2, 6, s[3]); p.rect(4, 32, 16, 4, s[2]); p.rect(4, 32, 16, 1, s[0])
    return finish(p, cx, [18, 7], 10, 1)
def basin():
    p = Px(34, 22); s = SLATE; p.rect(3, 8, 28, 13, s[1]); p.rect(3, 18, 28, 3, s[3]); p.rect(24, 9, 7, 10, s[2])
    for x in (9, 16, 23): p.rect(x, 12, 3, 5, s[2])
    p.ell(17, 8, 16.5, 6.5, s[0]); p.ell(17, 8, 14, 4.6, '#5FA3C8', lambda u, v: '#7DBBD6' if v < .1 else '#5FA3C8'); lo, _ = lotus(1, ['#FFFFFF', '#FFC6DC', '#F0C04B'], 24, 17); p.paste(lo.im.crop((2, 2, 26, 14)), 6, 1); return finish(p, 17, [28, 9], 16, 1)
def balus(k=2):
    """一格石栏杆（或者矮墙），左右能接着排"""
    s = dict(d=SLATE)['d'] if k == 2 else STONE; p = Px(16, 16); p.rect(0, 5, 16, 3, s[1]); p.rect(0, 5, 16, 1, s[0]); p.rect(0, 7, 16, 1, s[3]); p.rect(0, 12, 16, 3, s[2]); p.rect(0, 12, 16, 1, s[1])
    for x in (4, 8, 12): p.rect(x, 8, 2, 4, s[1]); p.set(x + 1, 10, s[3])
    p.rect(0, 2, 3, 13, s[1]); p.rect(0, 2, 1, 13, s[0]); p.rect(2, 4, 1, 11, s[3]); p.rect(0, 1, 3, 2, s[0]); p.rect(0, 4, 16, 1, INK); p.rect(0, 15, 16, 1, INK); p.rect(0, 0, 3, 1, INK); p.rect(3, 1, 1, 4, INK); p.rect(15, 1, 1, 4, INK)
    return p, dict(ax=8, ay=15, foot=[16, 6], cap=1)
# ---------------- 杏花 ----------------
def pavilion(c, pil, seat=True, base=STONE):
    """六角小亭：能看穿过去，里头一张石桌"""
    W, H = 68, 72; p = Px(W, H); cx = 34
    p.rect(5, 63, 58, 8, base[1]); p.rect(5, 63, 58, 1, base[0]); p.rect(5, 68, 58, 3, base[3]); p.rect(46, 64, 17, 4, base[2]); p.rect(26, 66, 16, 5, base[0]); p.rect(26, 70, 16, 1, base[3])
    p.rect(12, 34, 44, 29, mix(pil[2], INK, .55)); p.rect(14, 36, 40, 27, '#6B5560')
    for x in range(15, 53, 5): p.rect(x, 54, 1, 6, pil[2])
    p.rect(13, 53, 42, 2, pil[1]); p.rect(13, 59, 42, 2, pil[2])
    for y in range(36, 53):
        for x in range(14, 54): p.set(x, y, None)
    if seat: p.rect(27, 55, 14, 3, base[0]); p.rect(27, 57, 14, 1, base[3]); p.rect(31, 58, 6, 5, base[2])
    for x in (11, 24, 40, 53): post(p, x, 30, 64, pil, 4)
    p.rect(10, 31, 48, 4, pil[1]); p.rect(10, 31, 48, 1, pil[0]); p.rect(10, 34, 48, 1, pil[3])
    for x in range(12, 56, 6): p.rect(x, 35, 3, 2, pil[2])
    roof(p, cx, 8, 28, 6, 60, c, 3, 4, 6); p.rect(cx - 2, 3, 4, 6, '#F0C04B'); p.rect(cx - 2, 3, 1, 6, '#FFF1A8'); p.rect(cx - 1, 0, 2, 3, '#F0C04B')
    return finish(p, cx, [60, 16], 32, 2)
def swing(t):
    p = Px(30, 40); pil = ['#FFF4DF', '#F1CFC8', '#D89AA0', '#9C6A74']; post(p, 1, 4, 40, pil, 3); post(p, 26, 4, 40, pil, 3); p.rect(0, 2, 30, 3, pil[1]); p.rect(0, 2, 30, 1, pil[0]); p.rect(0, 4, 30, 1, pil[3])
    d = (-3, 0, 3, 0)[t]; lift = 1 if d else 0
    for x in (9, 20): p.line(x, 5, x + d, 29 - lift, '#B07A4F')
    p.rect(7 + d, 29 - lift, 16, 3, WOOD[1]); p.rect(7 + d, 31 - lift, 16, 1, WOOD[3])
    for x, y in ((4, 1), (13, 1), (22, 1)): p.rect(x, y, 3, 2, '#F6B9C4'); p.set(x, y, '#FFFFFF')
    return framed(p).outline(INK), dict(ax=16, ay=41, cap=1)
def bed(k, v=0):
    """一垄花：砖边、满满的花"""
    cs = {3: [('#FFFFFF', '#FFD6DC'), ('#F09AAE', '#D9506E'), ('#FFE9A8', '#F0C04B')], 7: [('#FFC9DA', '#F77FA6'), ('#FFF0A0', '#F0C04B'), ('#FFFFFF', '#FFC2D2')], 1: [('#FFD98A', '#F09A35'), ('#FF9A6A', '#D9483B'), ('#F0D0A0', '#B87840')]}[k]
    p = Px(32, 17); g = [toned(c, k) for c in ('#8FD07A', '#5BA85A', '#3E8948')]
    for x in range(32):
        t = 4 + int(2 * math.sin(x * .9 + v)); 
        for y in range(t, 13): p.set(x, y, g[0] if y == t else g[1] if (x + y) % 3 else g[2])
    for i in range(13):
        x = 1 + (i * 5 + v * 2) % 29; y = 3 + int(h2(i, v, 6) * 6); c = cs[(i + v) % 3]; p.rect(x, y, 2, 2, c[0]); p.set(x + 1, y + 1, c[1]); p.set(x, y + 2, g[2])
    p.rect(0, 12, 32, 4, '#E7A08A' if k == 3 else STONE[2]); p.rect(0, 12, 32, 1, '#FFD2C0' if k == 3 else STONE[0])
    for x in range(0, 32, 8): p.rect(x, 12, 1, 4, '#B06A60' if k == 3 else STONE[3])
    p.rect(0, 16, 32, 1, INK); return p, dict(ax=16, ay=16, foot=[32, 8], cap=0)
def petals():
    """浮在水面上的一层花瓣：顺着水转成一弯"""
    p = Px(34, 24)
    for i in range(64):
        a = i * .098 + h2(i, 1) * .5; d = .5 + .46 * h2(i, 2); x = 17 + math.cos(a) * 16 * d; y = 12 + math.sin(a) * 11 * d; c = ['#FFFFFF', '#FFE3E6', '#F6B9C4', '#F09AAE'][int(h2(i, 3) * 4)]; p.set(x, y, c); p.set(x + 1, y, c) if i % 3 else None; p.set(x, y + 1, mix(c, '#5F9AC0', .35)) if i % 2 else None
    return p, dict(ax=17, ay=18)
def hedge(k):
    p = Px(16, 15); g = [toned(c, k, 'grass', .85) for c in ('#8FD07A', '#5BA85A', '#3E8948', '#2F6B3C')]
    for x in range(16):
        for y in range(1, 14):
            c = g[0] if y < 3 or (y < 6 and (x * 3 + y * 5) % 7 == 0) else g[1] if y < 9 else g[2]; c = g[2] if (x * 5 + y * 3) % 11 == 0 else c; p.set(x, y, c if y < 12 else g[3])
        p.set(x, 0, INK); p.set(x, 14, INK)
        if k in (3, 7) and h2(x, 2, k) < .25: p.set(x, 4 + x % 5, '#FFFFFF' if k == 3 else '#FFC9DA')
    return p, dict(ax=8, ay=14, foot=[16, 7], cap=1)
# ---------------- 青岚 ----------------
MS = ['#E2EFEA', '#AFC6C6', '#7E9CA4', '#55717E']
def spires():
    p = crag(62, 100, MS, 1, ['#A8E6C8', '#5FB49A']); q = Px(62, 100); q.paste(p, 0, 0)
    for i, (x, y, w, h) in enumerate(((8, 100, 16, 10), (54, 100, 16, 9), (30, 100, 20, 7))): boulder(q, x, y, w, h, MS, i, ['#A8E6C8', '#5FB49A'])
    # 山腰上小小一棵松、一缕细泉
    q.line(43, 48, 49, 44, DARKWOOD[2]); q.ell(50, 42, 6, 2.6, trees.MISTF[1], lambda u, v: trees.MISTF[0] if v < -.1 else trees.MISTF[2]); q.ell(46, 37, 4, 2, trees.MISTF[1], lambda u, v: trees.MISTF[0] if v < -.1 else trees.MISTF[2])
    return finish(q, 31, [54, 18], 30, 1)
def menhir(v):
    w, h = ((18, 38), (14, 28), (30, 20))[v]; p = Px(w, h); boulder(p, w / 2, h, w, h, MS, v * 3, ['#A8E6C8', '#5FB49A'])
    if v < 2:
        for y in range(12, h - 8, 7): p.rect(w // 2 - 3, y, 5, 1, MS[3]); p.set(w // 2 - 3, y + 1, MS[3]); p.set(w // 2 + 1, y + 2, MS[3])
    return finish(p, w // 2, [w - 4, 7], w * .5, 1)
def cairn():
    p = Px(22, 28)
    for i, (w, y) in enumerate(((21, 28), (17, 21), (13, 15), (9, 10), (6, 5))): p.ell(11 + (-1) ** i * .8, y - 3.4, w / 2, 3.7, MS[1], lambda u, v: MS[0] if u + v < -.6 else MS[3] if v > .5 else MS[2] if u > .4 else MS[1])
    return finish(p, 11, [16, 6], 10, 1)
def pennants(t):
    p = Px(64, 34); post(p, 0, 2, 34, WOOD, 3); post(p, 61, 2, 34, WOOD, 3)
    for x in range(3, 61):
        y = 4 + int(9 * (1 - ((x - 32) / 29) ** 2)); p.set(x, y, '#FFF4DF')
    for i in range(7):
        x = 6 + i * 8; y = 5 + int(9 * (1 - ((x + 2 - 32) / 29) ** 2)); c = ['#5FC2E0', '#FFFFFF', '#F58A6E', '#7ACBAE', '#F5CF5A', '#B9A3E6', '#5FC2E0'][i]; s = (t + i) % 2
        for j in range(7): w = 6 - (j if j > 4 else 0); p.rect(x + (s if j > 3 else 0), y + j, w, 1, c if j < 5 else mix(c, INK, .2)); p.set(x, y + j, mix(c, '#FFFFFF', .4))
    return framed(p).outline(INK), dict(ax=33, ay=35, cap=1)
def steam(t):
    p = Px(30, 26)
    for i in range(5):
        k = ((t + i * 1.2) % 4) / 4; x = 5 + i * 5 + math.sin(k * 5 + i) * 2; y = 23 - k * 19; r = 2 + k * 3; p.ell(x, y, r, r * .8, '#FFFFFF', lambda u, v: '#FFFFFF' if u + v < .3 else '#DDF2EE')
    return p, dict(ax=15, ay=25)
# ---------------- 白鹭 ----------------
EG = ['#FFFFFF', '#E6EEF2', '#B4C4CE']
def egret(t, v=0):
    p = Px(18, 26)
    if v == 0: p.ell(10, 13, 6, 4, EG[0], lambda u, q: EG[2] if q > .45 else EG[1] if u > .3 else EG[0]); p.poly([(13, 11), (18, 14), (13, 17)], EG[1]); pts = [(5, 12), (4, 9), (6, 6), (5, 3)] if t == 0 else [(5, 12), (3, 10), (4, 7), (3, 4)]
    else: p.ell(10, 13, 6, 4, EG[0], lambda u, q: EG[2] if q > .45 else EG[1] if u > .3 else EG[0]); p.poly([(13, 10), (18, 12), (13, 16)], EG[1]); pts = [(5, 12), (3, 13), (2, 16), (3, 18)] if t == 0 else [(5, 12), (3, 13), (2, 15), (2, 16)]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]): p.line(x0, y0, x1, y1, EG[0]); p.line(x0 + 1, y0, x1 + 1, y1, EG[1])
    hx_, hy = pts[-1]; p.rect(hx_, hy - 1, 3, 2, EG[0]); p.set(hx_ + 1, hy - 1, INK); p.line(hx_ - 1, hy, hx_ - 3, hy + (0 if v == 0 else 2), '#F0B03C'); p.line(hx_ + 3, hy, hx_ + 5, hy + 1, EG[1]) if v == 0 else None
    q = framed(p).outline(INK)
    for x in (9, 12): q.line(x, 17, x, 25, '#4A3A34'); q.set(x - 1, 25, '#4A3A34')
    q.set(9, 21, '#4A3A34'); return q, dict(ax=11, ay=26)
def flyer(t):
    p = Px(26, 16); y = 8; p.ell(14, y, 5, 2.2, EG[0], lambda u, v: EG[1] if v > .2 else EG[0]); p.rect(6, y - 1, 5, 2, EG[0]); p.line(5, y - 1, 2, y, '#F0B03C'); p.line(19, y, 25, y + 1, '#4A3A34'); p.set(7, y - 1, INK)
    d = (-7, -3, 5, 0)[t]; p.poly([(10, y), (17, y), (18, y + d), (14, y + d * 1.05)], EG[0] if d < 0 else EG[1]); return framed(p).outline(INK), dict(ax=14, ay=9)
def nesttree():
    W, H = 66, 96; p = Px(W, H); c = ['#D8CCBC', '#B4A694', '#8C7E70', '#5E544E']; trunk(p, 33, 34, 96, 10, [c[0]] + c, 4)
    br = [((33, 60), (14, 40)), ((14, 40), (8, 26)), ((34, 54), (52, 36)), ((52, 36), (60, 22)), ((33, 40), (30, 18)), ((30, 18), (24, 8)), ((34, 40), (42, 20)), ((42, 20), (47, 10)), ((14, 40), (22, 28)), ((52, 36), (44, 30))]
    for i, ((x0, y0), (x1, y1)) in enumerate(br):
        w = 5 if i in (0, 2, 4, 6) else 3
        for j in range(w): p.line(x0 + j - w // 2, y0, x1 + (j * (w - 1) // w) - w // 2, y1, c[1] if j < 2 else c[2] if j < w - 1 else c[3])
    for x, y in ((9, 25), (30, 17), (52, 34)):                  # 窝
        p.ell(x, y, 8, 4, WOOD[2], lambda u, v: WOOD[1] if (int((u + 2) * 9) + int((v + 2) * 6)) % 3 == 0 and v < .3 else WOOD[3] if v > .2 or int((u + 2) * 7) % 3 == 0 else WOOD[2])
    for x, y, t in ((9, 25, 0), (31, 17, 1), (52, 34, 0)):
        e, _ = egret(t); p.paste(e.im.crop((0, 0, 19, 17)), x - 11, y - 18)
    return finish(p, 33, [16, 8], 15, 1)
def hut(c, wall, legs, W=58, H=76, lite='#FFE2A8', stair=True):
    """架在桩子上的小木屋"""
    p = Px(W, H); cx = W // 2; fl = H - 22
    for x in (6, 17, W - 21, W - 10): post(p, x, fl, H, legs, 4)
    p.line(10, H - 4, W - 12, fl + 5, legs[2]); p.line(10, H - 3, W - 12, fl + 6, legs[3])
    p.rect(1, fl - 2, W - 2, 5, legs[1]); p.rect(1, fl - 2, W - 2, 1, legs[0]); p.rect(1, fl + 2, W - 2, 1, legs[3])
    y0 = 24; p.rect(8, y0, W - 16, fl - 2 - y0, wall[1]); 
    for x in range(8, W - 8, 4): p.rect(x, y0, 1, fl - 2 - y0, wall[2])
    p.rect(W - 18, y0, 10, fl - 2 - y0, wall[2]); p.rect(W - 9, y0, 1, fl - 2 - y0, wall[3]); p.rect(8, y0, 1, fl - 2 - y0, wall[0]); p.rect(8, y0, W - 16, 2, wall[3])
    p.rect(12, y0 + 7, 11, 10, wall[3]); p.rect(13, y0 + 8, 9, 8, lite); p.rect(13, y0 + 8, 3, 8, '#FFF7DC'); p.rect(17, y0 + 8, 1, 8, wall[3]); p.rect(13, y0 + 11, 9, 1, wall[3])
    p.rect(cx + 1, y0 + 5, 11, fl - 7 - y0, wall[3]); p.rect(cx + 2, y0 + 6, 9, fl - 8 - y0, legs[2]); p.rect(cx + 2, y0 + 6, 2, fl - 8 - y0, legs[1]); p.set(cx + 9, y0 + 14, '#F0C04B')
    for x in range(2, W - 2, 6): 
        if not cx - 1 < x < cx + 13: p.rect(x, fl - 9, 1, 7, legs[1])
    p.rect(1, fl - 10, cx - 2, 2, legs[1]); p.rect(cx + 14, fl - 10, W - cx - 15, 2, legs[1])
    roof(p, cx, 3, 25, 16, W - 2, c, 2, 4, 5); p.rect(cx - 9, 1, 18, 3, c[1]); p.rect(cx - 9, 1, 18, 1, c[0])
    if stair:
        for i in range(5): p.rect(cx + 1, fl + 2 + i * 4, 11, 3, legs[0] if i % 2 else legs[1]); p.rect(cx + 1, fl + 4 + i * 4, 11, 1, legs[3])
    return finish(p, cx, [W - 8, 18], W * .5, 2)
THATCH = ['#E8CF8A', '#C9A85E', '#9C7C42', '#6B5430']
def reedbig(v):
    """一人高的芦苇丛：叶子从根上散开，中间夹着蒲棒和白花穗。只在整丛外头描边，里头用深浅分开"""
    w, h = ((32, 38), (24, 32))[v]; p = Px(w, h); n = (17, 12)[v]; cs = ['#DDE08C', '#B4BE62', '#8A9A48', '#66783A']
    for i in range(n):
        k = i / (n - 1); x0 = w * (.28 + .44 * k); x1 = w * (.04 + .92 * k) + (h2(i, 4, v) - .5) * 3; t = h * (.08 + .42 * h2(i, 1, v) + .18 * abs(k - .5))
        for y in range(int(t), h):
            q = (h - y) / (h - t); x = x0 + (x1 - x0) * q ** 1.6; wd = 3 if q < .35 else 2; c = cs[(i * 2 + 1) % 3] if q > .3 else cs[2 + (i & 1)]
            for j in range(wd): p.set(x + j, y, c if j < wd - 1 else mix(c, '#4E5E30', .45))
        if i % 3 == 1: p.rect(x1 - 1, t - 4, 3, 9, '#A86E44'); p.rect(x1 - 1, t - 4, 1, 9, '#D8A070'); p.rect(x1, t - 6, 1, 2, '#DDE08C')
        elif i % 3 == 0: p.rect(x1, t - 3, 2, 7, '#F4ECD0'); p.set(x1 + 1, t + 1, '#D8C8A0'); p.set(x1 - 1, t, '#F4ECD0'); p.set(x1 + 2, t - 2, '#E4D6B0')
    return finish(p, w // 2, [w - 8, 6], None, 1)
def reeds():
    p, m = reedbig(1); q = Px(20, 20)
    for i in range(8):
        x0 = 6 + i * 1.1; x1 = 1 + i * 2.5; t = 3 + 8 * h2(i, 3)
        for y in range(int(t), 20): k = (20 - y) / (20 - t); x = x0 + (x1 - x0) * k ** 1.5; c = ['#DDE08C', '#B4BE62', '#8A9A48'][i % 3] if k > .25 else '#66783A'; q.set(x, y, c); q.set(x + 1, y, mix(c, '#4E5E30', .4))
        if i in (2, 5): q.rect(x1 - 1, t - 2, 2, 6, '#A86E44'); q.rect(x1 - 1, t - 2, 1, 6, '#D8A070')
    return finish(q, 10, None, None, 0)
def boards(way):
    """一格栈道，平铺，能走"""
    p = Px(16, 16); d = BRG[5]['d']
    for a in range(16):
        for t in range(16):
            e = a % 4; c = d[1] if h2(a // 4, 5, 2) < .6 else d[2]; c = d[3] if e == 3 else d[0] if e == 0 else c; c = INK if t in (0, 15) else d[2] if t == 14 else c; (p.set(a, t, c) if way == 'h' else p.set(t, a, c))
    return p, dict(ax=8, ay=15)
# ---------------- 竹山 ----------------
def spout(t):
    """惊鹿：一截竹筒接水，满了一低头敲在石头上"""
    p = Px(44, 34); s = STONE; boulder(p, 32, 34, 22, 13, s, 2, ['#8FC76A', '#5C8F3C']); p.ell(32, 22, 8, 3, '#7CC8B4', lambda u, v: '#D4F1FF' if v < -.2 else '#7CC8B4')
    post(p, 9, 12, 34, BAMBOO, 3); a = (-.42, -.42, -.30, .34)[t]
    for i in range(-10, 22):
        x = 11 + math.cos(a) * i; y = 16 - math.sin(-a) * i
        for j in range(5): p.set(x, y - 2 + j, BAMBOO[3] if i % 9 == 0 else [BAMBOO[0], BAMBOO[1], BAMBOO[1], BAMBOO[2], BAMBOO[3]][j])
    post(p, 0, 0, 34, BAMBOO, 3); 
    for x in range(0, 9): 
        for j in range(3): p.set(x, 2 + j + x // 5, BAMBOO[j])
    if t < 3: p.rect(8, 6, 2, 6, '#D4F1FF'); p.set(8, 8 + t, '#FFFFFF')
    else: p.line(30, 23, 31, 26, '#D4F1FF'); p.set(29, 20, '#FFFFFF'); p.set(35, 19, '#FFFFFF')
    boulder(p, 6, 34, 9, 6, s, 1); return framed(p).outline(INK), dict(ax=22, ay=34, cap=0)
def canefence():
    p = Px(16, 24); 
    for i, x in enumerate((0, 4, 8, 12)): post(p, x, 2 + (i * 7) % 3, 24, BAMBOO, 4); [p.rect(x, y, 4, 1, BAMBOO[3]) for y in (8 + i * 2 % 5, 17 - i % 3)]
    for y in (7, 17): p.rect(0, y, 16, 2, '#8A5E3C'); p.rect(0, y, 16, 1, '#B98A5A')
    q = Px(16, 26); q.paste(p, 0, 1)
    for x in range(16):
        ys = [y for y in range(26) if q.on(x, y)]; q.set(x, ys[0] - 1, INK); q.set(x, 25, INK)
    return q, dict(ax=8, ay=25, foot=[16, 6], cap=1)
def shoots():
    p = Px(26, 16)
    for x, h in ((5, 11), (13, 15), (21, 9)):
        for y in range(h): w = 1 + y * 3.4 / h; p.rect(x - w / 2, 16 - h + y, w + 1, 1, '#C79A62' if (y // 3) % 2 else '#8A5E3C'); p.set(x - w / 2, 16 - h + y, '#E8C48A')
        p.set(x, 16 - h, '#A9D860')
    return finish(p, 13, [18, 5], 11, 0)
# ---------------- 桃源 ----------------
def grotto():
    """山脚一个洞口，里头透着光：“初极狭，才通人”"""
    p = crag(70, 72, ROCK, 8, ['#CFE07A', '#8FA348']); cx, by = 35, 72
    def f(x, y):
        u = (x - cx) / 15; v = (by - y) / 34
        d = u * u + (max(0, v - .42) / .58) ** 2 if v > .42 else u * u
        if v < 0 or v > 1 or d > 1: return None
        return ROCK[3] if d > .80 else '#FFFBE0' if d < .16 and v < .75 else '#FFE9A0' if d < .36 else '#F6C46E' if d < .56 else '#A8734A'
    p.fill(f, (cx - 17, by - 36, cx + 17, by))
    for i in range(3): p.rect(cx - 10 + i, by - 3 * (i + 1), 20 - 2 * i, 3, STONE[1 + (i % 2)]); p.rect(cx - 10 + i, by - 3 * (i + 1), 20 - 2 * i, 1, STONE[0])
    for x, y, r in ((10, 30, 8), (60, 28, 8), (22, 12, 8), (49, 10, 8), (35, 34 - 4, 0)):
        if r: canopy(p, [(x, y, r, r * .72), (x + r * .6, y + 3, r * .6, r * .45)], trees.PEA, int(x), .16, .4, .1)
    return finish(p, cx, [60, 20], 34, 1)
def wheel(t):
    """水车：一个大木轮，水从斗里洒下来"""
    W, H = 58, 60; p = Px(W, H); cx, cy, R = 27, 30, 25
    for x in (22, 31): post(p, x, 30, 60, WOOD[1:] + [WOOD[4]], 4)
    a0 = t * math.pi / 12
    for y in range(H):
        for x in range(W):
            d = math.hypot(x + .5 - cx, y + .5 - cy)
            if R - 4 < d < R - .3: p.set(x, y, WOOD[1] if d > R - 1.6 else WOOD[2] if d > R - 2.8 else WOOD[3])
            elif 10.4 < d < 12.4: p.set(x, y, WOOD[2])
    for i in range(12):
        a = a0 + i * math.pi / 6; 
        if i % 2 == 0:
            for r in range(3, R - 2): x = cx + math.cos(a) * r; y = cy + math.sin(a) * r; p.set(x, y, WOOD[1]); p.set(x + 1, y, WOOD[3])
        x = cx + math.cos(a) * (R - .5); y = cy + math.sin(a) * (R - .5); p.rect(x - 2, y - 2, 5, 4, WOOD[2]); p.rect(x - 2, y - 2, 5, 1, WOOD[0]); p.rect(x - 1, y - 1, 3, 1, '#8CCBEE')
    p.ell(cx + .5, cy + .5, 3.6, 3.6, WOOD[3], lambda u, v: WOOD[0] if u + v < -.5 else WOOD[2])
    q = framed(p).outline(INK)
    for i in range(9): q.set(cx + 19 + i % 4 * 2, 26 + (i * 5 + t * 4) % 30, '#D4F1FF'); q.set(cx + 19 + i % 4 * 2, 27 + (i * 5 + t * 4) % 30, '#8CCBEE')
    for x in range(4, 54): q.set(x, 60, '#FFFFFF' if (x + t) % 5 < 2 else '#D4F1FF') if (x * 3 + t) % 7 < 4 else None
    return q, dict(ax=28, ay=60, cap=0)
def crop_rice():
    p = Px(16, 14)
    for x0, y0 in ((3, 8), (11, 6), (7, 13)):
        for dx, h in ((-2, 4), (0, 6), (2, 4), (1, 5)): p.line(x0, y0, x0 + dx, y0 - h, '#8FC24A' if dx < 1 else '#5E9640')
        p.set(x0 - 1, y0 - 4, '#E8E07A'); p.line(x0 - 2, y0, x0 + 2, y0, '#5FA8A8')
    return p, dict(ax=8, ay=13)
def basket(c=('#FFE2A8', '#FFAF6E', '#E5677D')):
    p = Px(20, 17); p.rect(2, 8, 16, 8, WOOD[2]); 
    for x in range(2, 18): 
        for y in range(8, 16): p.set(x, y, WOOD[1] if (x // 2 + y // 2) % 2 else WOOD[2] if x < 13 else WOOD[3])
    p.rect(1, 7, 18, 2, WOOD[1]); p.rect(1, 7, 18, 1, WOOD[0])
    for x, y in ((4, 4), (9, 3), (14, 4), (7, 6), (12, 6)): p.ell(x + .5, y, 2.7, 2.7, c[1], lambda u, v: c[0] if u + v < -.4 else c[2] if u + v > .5 else c[1])
    p.set(9, 1, '#5BA85A'); return finish(p, 10, [14, 6], 9, 0)
# ---------------- 云水 ----------------
def sailboat(t):
    W, H = 54, 62; p = Px(W, H); y = 0
    post(p, 25, 3, 46, WOOD, 3); s = ['#FFFFFF', '#E4EEF6', '#B9CCDE', '#8DA6C0']
    p.poly([(29, 5), (29 + 20, 38), (29, 38)], lambda x, y: s[0] if (y // 7) % 2 else s[1]); p.poly([(24, 9), (24, 38), (9, 38)], lambda x, y: s[1] if (y // 7) % 2 else s[2])
    for yy in (16, 23, 30, 37): p.line(29, yy, 29 + (yy - 5) * .6, yy, s[2]); p.line(24 - (yy - 9) * .5, yy, 24, yy, s[3])
    p.rect(27, 0, 7, 4, '#4F8FE0'); p.rect(27, 0, 7, 1, '#8CC0F0')
    def f(x, y):
        u = (x - 27) / 26; top = 45 - 5 * u * u; bot = 58 - 9 * u * u * u * u - (3 if u < -.8 else 0)
        if abs(u) > 1 or y < top or y > bot: return None
        return '#4F8FE0' if y < top + 2.4 else WOOD[0] if y < top + 4 else WOOD[1] if (y - top) % 4 < 2.4 else WOOD[2]
    p.fill(f); q = framed(p).outline(INK)
    for x in range(3, 54): q.set(x, 59 + (x // 9) % 2, '#FFFFFF') if (x + t * 3) % 6 < 3 else None
    return q, dict(ax=28, ay=60)
def mooring():
    p = Px(12, 22); post(p, 3, 2, 22, WOOD[1:] + [WOOD[4]], 6); p.rect(2, 0, 8, 3, WOOD[1]); p.rect(2, 0, 8, 1, WOOD[0]); p.rect(2, 9, 8, 2, '#F7FBFF'); p.rect(2, 11, 8, 1, '#8DA6C0'); return framed(p).outline(INK), dict(ax=7, ay=22, foot=[8, 5], cap=1)
# ---------------- 松风 ----------------
def mill():
    W, H = 52, 84; p = Px(W, H); cx = 26; s = STONE
    for y in range(26, 82):
        k = (y - 26) / 56; half = 11 + k * 7
        for x in range(int(cx - half), int(cx + half)):
            u = (x + .5 - cx) / half; r = (y - 26) // 6; f = (x + r % 2 * 5) % 10; c = CREAM[0] if u < -.45 else CREAM[1] if u < .4 else CREAM[2]
            if y > 62: c = s[1] if (y % 6 and f) else s[3]; c = mix(c, INK, .15) if u > .4 else c
            elif h2((x + r % 2 * 5) // 10, r, 2) < .16 and y % 6 not in (0, 5) and f: c = mix(c, s[2], .5)
            p.set(x, y, c)
    p.rect(cx - 6, 62, 12, 20, WOOD[3]); p.rect(cx - 5, 63, 10, 19, WOOD[2]); p.rect(cx - 5, 63, 3, 19, WOOD[1]); p.rect(cx - 6, 61, 12, 2, WOOD[4]); p.set(cx + 3, 73, '#F0C04B')
    p.rect(cx - 4, 44, 8, 9, WOOD[3]); p.rect(cx - 3, 45, 6, 7, '#BFE9FF'); p.rect(cx - 3, 45, 2, 7, '#FFFFFF'); p.rect(cx, 45, 1, 7, WOOD[3])
    p.rect(cx - 19, 56, 38, 3, WOOD[1]); p.rect(cx - 19, 56, 38, 1, WOOD[0]); p.rect(cx - 19, 58, 38, 1, WOOD[3])
    for x in range(cx - 18, cx + 19, 6): p.rect(x, 50, 1, 6, WOOD[2])
    p.rect(cx - 19, 49, 38, 1, WOOD[1]); p.rect(6, 80, 40, 4, s[2]); p.rect(6, 80, 40, 1, s[0])
    c = ['#D98A5A', '#B0623F', '#8A4632', '#5E2E26']
    for y in range(8, 27):
        k = (y - 8) / 18; half = 13.5 * math.sin(min(1, .18 + k * .82) * math.pi / 2)
        for x in range(int(cx - half), int(cx + half)): d = x + .5 - cx; p.set(x, y, (c[0] if d < -half * .5 else c[1] if d < half * .3 else c[2]) if y % 4 else c[3 if d > 0 else 2])
    p.rect(cx - 1, 4, 2, 5, '#F0C04B'); return finish(p, cx, [38, 14], 22, 2)
def sails(t):
    """风车的四片帆，转一圈四分之一分成六步"""
    S = 74; p = Px(S, S); c = S / 2; a0 = t * math.pi / 12
    for i in range(4):
        a = a0 + i * math.pi / 2; ca, sa = math.cos(a), math.sin(a)
        for y in range(S):
            for x in range(S):
                dx = x + .5 - c; dy = y + .5 - c; r = dx * ca + dy * sa; s = -dx * sa + dy * ca
                if 1 < r < 35 and abs(s) < 1.2: p.set(x, y, WOOD[2] if s < 0 else WOOD[3])
                if 9 < r < 34 and 1.2 <= s < 9: p.set(x, y, WOOD[3] if (int(r) - 9) % 8 == 0 or s > 8 else '#FFF4DF' if (r + s) % 13 > 3 else '#F1DDB9')
    p.ell(c, c, 4, 4, WOOD[1], lambda u, v: '#F0C04B' if math.hypot(u, v) < .5 else WOOD[1] if u + v < 0 else WOOD[3]); return framed(p).outline(INK), dict(ax=int(c) + 1, ay=int(c) + 1)
def chimes(t):
    p = Px(46, 46); post(p, 3, 6, 46, WOOD[1:] + [WOOD[4]], 4); post(p, 39, 6, 46, WOOD[1:] + [WOOD[4]], 4); p.rect(0, 3, 46, 4, WOOD[1]); p.rect(0, 3, 46, 1, WOOD[0]); p.rect(0, 6, 46, 1, WOOD[3]); p.rect(2, 10, 42, 2, WOOD[2])
    cs = ['#8CCBEE', '#F5CF5A', '#9BE08F', '#F58A6E', '#B9A3E6']
    for i, c in enumerate(cs):
        x = 10 + i * 6; d = ((t + i) % 3) - 1; y = 14 + (i % 2) * 4; p.line(x + 1, 12, x + 1, y, '#FFF4DF'); p.ell(x + 1.5, y + 3, 3, 3, c, lambda u, v: '#FFFFFF' if u + v < -.6 else c if u + v < .5 else mix(c, INK, .3)); p.line(x + 1, y + 6, x + 1 + d, y + 10, '#FFF4DF'); p.rect(x + d, y + 10, 3, 5, '#FFF4DF'); p.rect(x + d, y + 13, 3, 2, c)
    return framed(p).outline(INK), dict(ax=23, ay=46, cap=1)
def cones():
    p = Px(24, 12)
    for x, y in ((5, 6), (13, 8), (19, 5)):
        p.ell(x, y, 3.4, 3.6, '#94523A', lambda u, v: '#D29A68' if (int((u + 2) * 5) + int((v + 2) * 5)) % 3 == 0 else '#94523A' if u < .3 else '#6B382E')
    return framed(p).outline(INK), dict(ax=12, ay=12)
def woodpile():
    p = Px(34, 20); 
    for x, y in ((5, 15), (13, 15), (21, 15), (29, 15), (9, 9), (17, 9), (25, 9), (13, 4), (21, 4)): p.ell(x, y, 4.2, 4, WOOD[0], lambda u, v: WOOD[3] if math.hypot(u, v) > .78 else WOOD[1] if .3 < math.hypot(u, v) < .5 else WOOD[0])
    return finish(p, 17, [30, 8], 16, 1)
def pick(v): return v
def frames(name, fn, n): return {'%s_%d' % (name, i): fn(i) for i in range(n)}
def marks(k):
    r = {}
    if k == 0: r = {**frames('duck', duck, 2), 'lotus_0': lotus(0, ['#FFFFFF', '#FFE3A0', '#F0C04B']), 'lotus_1': lotus(1, ['#FFFFFF', '#FFE3A0', '#F0C04B']), 'wash': washstone(), 'bank_0': bankstones(0, STONE), 'bank_1': bankstones(1, STONE), 'rowboat': rowboat(), 'reedbig_0': reedbig(0), 'reedbig_1': reedbig(1)}
    if k == 1: r = {**frames('fall', fall, 4), 'crag_0': crags(0), 'crag_1': crags(1), 'leafpile': leafpile(1), 'ring': ringseat(), 'bank_0': bankstones(0, MR), 'bank_1': bankstones(1, MR), 'woodpile': woodpile()}
    if k == 2: r = {'pagoda': pagoda(), 'slantern': slantern(), 'basin': basin(), 'balus': balus(), 'lotus_0': lotus(0, ['#FFFFFF', '#FFC6DC', '#F0C04B']), 'lotus_1': lotus(1, ['#FFFFFF', '#FFC6DC', '#F0C04B']), 'hedge': hedge(2)}
    if k == 3: r = {'pavilion': pavilion(['#F7A8A8', '#E0606A', '#B03E50', '#7E2A3E'], ['#FFF4DF', '#F1CFC8', '#D89AA0', '#9C6A74']), **frames('swing', swing, 4), 'bed_0': bed(3, 0), 'bed_1': bed(3, 1), 'hedge': hedge(3), 'petals': petals(), 'ring': ringseat(), 'basket': basket(('#FFF0B0', '#F5B93E', '#D98A2B'))}
    if k == 4: r = {'spires': spires(), 'menhir_0': menhir(0), 'menhir_1': menhir(1), 'menhir_2': menhir(2), 'cairn': cairn(), **frames('pennants', pennants, 2), **frames('steam', steam, 4), 'crag_0': crags(0, MS, ('#A8E6C8', '#5FB49A')), 'crag_1': crags(1, MS, ('#A8E6C8', '#5FB49A')), 'bank_0': bankstones(0, MS), 'bank_1': bankstones(1, MS)}
    if k == 5: r = {**frames('egreta', lambda t: egret(t, 0), 2), **frames('egretb', lambda t: egret(t, 1), 2), **{'air_fly_%d' % i: flyer(i) for i in range(4)}, 'nesttree': nesttree(), 'hut': hut(THATCH, ['#E0CFA6', '#C4AE82', '#9C8660', '#6E5D45'], ['#D8C6A0', '#A98F66', '#7A6446', '#564628']), 'reedbig_0': reedbig(0), 'reedbig_1': reedbig(1), 'boards_h': boards('h'), 'boards_v': boards('v'), 'lotus_1': lotus(1, ['#FFFFFF', '#FFFFFF', '#F0C04B'])}
    if k == 6: r = {'teahouse': hut(['#C8D08A', '#94A256', '#6A7A3E', '#47542E'], ['#E6E0B0', '#C8BC82', '#A09358', '#6E6440'], BAMBOO, 62, 78), **frames('spout', spout, 4), 'canefence': canefence(), 'shoots': shoots(), 'bank_0': bankstones(0, ['#D0D8B4', '#A8B48C', '#7E8A68', '#5A664C']), 'bank_1': bankstones(1, ['#D0D8B4', '#A8B48C', '#7E8A68', '#5A664C'])}
    if k == 7: r = {'grotto': grotto(), **frames('wheel', wheel, 4), 'rice': crop_rice(), 'basket': basket(), 'bed_0': bed(7, 0), 'bed_1': bed(7, 1), 'hedge': hedge(7), 'bank_0': bankstones(0, STONE), 'bank_1': bankstones(1, STONE), 'ring': ringseat()}
    if k == 8: r = {'kiosk': pavilion(['#9FD0F6', '#4F8FE0', '#3568B0', '#234880'], ['#FFFFFF', '#D6E4EE', '#A8BED0', '#7088A0'], True, ['#E9D8B8', '#C9B08A', '#A48A68', '#74604C']), **frames('sailboat', sailboat, 2), 'rowboat': rowboat(WOOD, '#4F8FE0'), 'mooring': mooring(), 'lotus_0': lotus(0, ['#FFFFFF', '#FF9CC4', '#F0C04B']), 'lotus_1': lotus(1, ['#FFFFFF', '#FF9CC4', '#F0C04B']), 'reedbig_1': reedbig(1), 'bank_0': bankstones(0, ['#E4ECF2', '#BCCAD6', '#8E9FB0', '#66788A']), 'bank_1': bankstones(1, ['#E4ECF2', '#BCCAD6', '#8E9FB0', '#66788A'])}
    if k == 9: r = {'mill': mill(), **frames('sails', sails, 6), **frames('chimes', chimes, 3), 'cones': cones(), 'woodpile': woodpile(), 'leafpile': leafpile(9), 'bank_0': bankstones(0, STONE), 'bank_1': bankstones(1, STONE)}
    r.update(trees.giants(k))
    if k in (0, 5, 8): r['reeds'] = reeds()
    return r
if __name__ == '__main__':
    W = 560; rows = []
    for k in range(10): rows.append([p for n, (p, m) in marks(k).items() if not n[-2:] in ('_2', '_3', '_4', '_5') or n.startswith(('sails', 'wheel', 'menhir'))])
    o = Image.new('RGBA', (W, 10 * 108), (0, 0, 0, 255))
    for k, r in enumerate(rows):
        Y = k * 108; o.paste(rgb(ground(k)[1]), (0, Y, W, Y + 108)); x = 3
        for p in r: o.alpha_composite(p.im.crop((0, 0, min(p.w, W - x), p.h)), (x, Y + 106 - p.h)) if x < W - 4 else None; x += p.w + 4
        print(k, x)
    o.crop((0, 0, W, 540)).resize((W * 3, 1620), 0).save(sys.argv[1]); o.crop((0, 540, W, 1080)).resize((W * 3, 1620), 0).save(sys.argv[1].replace('.png', 'b.png'))
