"""拿到钥匙那一刻的图集：python3 tools/zv-key-art/build.py [小样.png]  → assets/keys.png + .json
   钥匙（界面上一段一段变金的小钥匙、仪式里的大钥匙）、挂在门上的锁、亮了灯的窗、开着的门、雪地里的门牌。
   房子本身用开头剧情的 intro.png（zv-story-art），这里只画叠上去的，颜色和小工具也用那一份。"""
import json, math, os, sys, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-story-art'))
from common import *
GOLD = ['#FFFBE0', '#FFE98A', '#F7C948', '#E09A2B', '#A85F22', '#6E3B1C']
OFF = ['#F1E3C4', '#E0CCA2', '#CDB487', '#B79A6C', '#957A52', '#7A6242']
IRON = ['#EEF4FF', '#BFCBE6', '#8E9CC4', '#63709C', '#434C74', '#2E3454']

def key(L, R, t, pal, teeth, heart=True):
    """横着的钥匙，圆环在左、齿在右。L 总长，R 圆环半径，t 杆子粗细"""
    H = R * 2 + 3; p = Px(L + 2, H); c = R + 1; cy = R + 1
    p.rect(c + R - 2, cy - t / 2, L - c - R + 1, t, pal[2])
    p.rect(c + R - 2, cy - t / 2, L - c - R + 1, 1, pal[1]); p.rect(c + R - 2, cy + t / 2 - 1, L - c - R + 1, 1, pal[3])
    for x, w, h in teeth:
        p.rect(x, cy + t / 2 - 1, w, h, pal[2]); p.rect(x, cy + t / 2 - 1, 1, h, pal[1]); p.rect(x + w - 1, cy + t / 2, 1, h - 1, pal[3]); p.rect(x, cy + t / 2 + h - 2, w, 1, pal[3])
    # 杆子和圆环接头的一圈
    p.rect(c + R - 1, cy - t / 2 - 1, max(2, t // 2), t + 2, pal[2]); p.rect(c + R - 1, cy - t / 2 - 1, max(2, t // 2), 1, pal[0]); p.rect(c + R - 1, cy + t / 2, max(2, t // 2), 1, pal[3])
    def ring(u, v):
        d = math.hypot(u, v)
        if heart:                                       # 环里镂空的是一颗心
            X = u * 1.95; Y = -v * 1.95 + .12
            if (X * X + Y * Y - .62) ** 3 - X * X * Y ** 3 * 1.6 < 0: return None
        elif d < .46: return None
        k = (u + v) * .5 + (d - .72) * .5
        return pal[0] if k < -.44 else pal[1] if k < -.14 else pal[2] if k < .3 else pal[3]
    p.ell(c, cy, R, R, pal[2])
    for y in range(p.h):
        for x in range(int(c + R + 1)):
            u = (x + .5 - c) / R; v = (y + .5 - cy) / R
            if u * u + v * v <= 1:
                q = ring(u, v); p.p[x, y] = rgb(q) if q else (0, 0, 0, 0)
    q = Px(p.w + 2, p.h + 2); q.paste(p, 1, 1); q.outline(INK); return q

def lock(w, h, pal, open_=False, hole=True):
    """挂锁：w、h 是锁身"""
    s = max(5, int(w * .5)); up = 5 if open_ and w > 12 else 2 if open_ else 0; T = s + up + 1
    p = Px(w + 4, h + T + 3); x0 = 2; cx = x0 + w / 2; r = w * .34; th_ = max(1, round(w * .13))
    for y in range(T + 3):
        for x in range(p.w):
            u = x + .5 - cx; v = y + .5 - (r + 1)
            d = math.hypot(u, v) if v < 0 else abs(u)
            if r - th_ < d <= r and not (open_ and u > 0 and v > s * .35): p.set(x, y, IRON[1] if u < -r + th_ * .6 or (v < -r * .5 and u < 0) else IRON[2] if u < 0 or v < 0 else IRON[3])
    for y in range(h):
        for x in range(w):
            if (x in (0, w - 1)) and (y in (0, h - 1)): continue
            k = x / w * .6 + y / h * .5
            p.set(x0 + x, T + y, pal[1] if y == 0 or x == 0 else pal[3] if y >= h - 2 or x == w - 1 else ramp([pal[1], pal[2], pal[2], pal[3]], k, x, y, .6))
    if hole:
        cy = T + h * .42; q = max(1, w * .11)
        p.ell(cx, cy, q + .4, q + .4, pal[5]); p.rect(cx - max(.5, q * .5), cy, max(1, round(q)), h * .36, pal[5])
    o = Px(p.w + 2, p.h + 2); o.paste(p, 1, 1); o.outline(INK); return o.crop()

def window(w, h, seed):
    """亮着灯的窗：和 intro.house 里那扇一样大，正好盖住；里头看得见一盆小花、半截帘子"""
    p = Px(w, h)
    for y in range(h):
        for x in range(w): p.set(x, y, ramp(['#FFFBE0', '#FFF0A8', '#FFD85C', '#F5B048'], math.hypot((x - w * .5) / w, (y - h * .35) / h) * 1.15, x, y, .7))
    for y in range(h - 1):                              # 帘子
        e = 4 - (y > h * .4) - (y > h * .7)
        for x in range(e): p.set(x, y, '#D9715A' if x % 2 else '#B9503F'); p.set(w - 1 - x, y, '#D9715A' if x % 2 else '#B9503F')
    if seed: 
        p.rect(5, h - 6, 5, 5, '#A85F22'); p.rect(5, h - 6, 5, 1, '#D98235'); p.set(7, h - 7, '#3E8948'); p.set(6, h - 9, '#5BA85A'); p.set(8, h - 9, '#5BA85A'); p.set(7, h - 8, '#5BA85A'); p.rect(6, h - 11, 3, 2, '#F27C6E'); p.set(7, h - 11, '#FFF0A8')
    p.rect(w // 2 - 1, 0, 2, h, WOOD[3]); p.rect(0, h // 2 - 1, w, 2, WOOD[3]); p.rect(w // 2 - 1, 0, 1, h, WOOD[2])
    snow_edge(p, range(0, w), h - 1, 26 if seed else 120, 1); return p

def attic():
    """屋顶上的小圆窗，亮的"""
    p = Px(20, 20); p.ell(10, 10, 9, 9, '#FFF0A8', lambda u, v: '#FFFBE0' if math.hypot(u, v) < .4 else '#FFE48A' if math.hypot(u, v) < .78 else '#F5B048')
    p.rect(9, 1, 2, 18, WOOD[3]); p.rect(1, 9, 18, 2, WOOD[3]); return p

def doorway():
    """门开了：门洞里一屋子暖光，看得见地板、小地毯、壁炉的火；右边是推进去的半扇门（灰的，按门的颜色染）"""
    dw, dh = 36, 56; p = Px(dw + 6, dh + 3); R = dw / 2
    leaf = Px(dw + 6, dh + 3)
    for y in range(p.h):
        for x in range(p.w):
            u = x + .5 - 3; v = y + .5 - 3
            ins = 0 <= u <= dw and (v >= R or math.hypot(u - R, v - R) <= R)
            if not ins: continue
            fl = dh - 15
            if v < fl: c = ramp(['#FFFBE0', '#FFF0A8', '#FFDC74', '#F5B048', '#D98235'], math.hypot((u - 15) / 30, (v - 26) / 38), x, y, .8)
            else: c = '#C98A4E' if int(v - fl) % 5 else '#9A6236'
            if fl - 2 <= v < fl: c = '#A85F22'
            p.set(x, y, c)
            if u > dw - 9 + (v - 20) * -.02 and v > 3: leaf.set(x, y, GREY[1] if u < dw - 8 else GREY[4] if u > dw - 2 or 20 < v < 22 or 40 < v < 42 else GREY[3])
    # 壁炉
    p.rect(9, 27, 16, 17, '#8D8CA2'); p.rect(7, 25, 20, 3, '#B07A4F'); p.rect(7, 25, 20, 1, '#E8B988'); p.rect(11, 31, 12, 13, '#3A2430')
    p.poly([(12, 44), (13, 37), (15, 40), (17, 33), (19, 39), (21, 36), (22, 44)], '#F5842E'); p.poly([(14, 44), (15, 40), (17, 37), (19, 41), (20, 44)], '#FFD85C'); p.rect(12, 43, 10, 1, '#7E5131')
    for x in range(8, 26): p.set(x, 24 - (x % 5 == 0), '#5BA85A' if x % 3 else '#D9483B')     # 炉台上一条松枝
    p.poly([(6, 57), (11, 49), (27, 49), (31, 57)], '#D9483B'); p.line(12, 50, 26, 50, '#FFF0A8'); p.line(8, 55, 29, 55, '#FFF0A8')
    return p, leaf

def board():
    """雪地里立着的门牌：一块厚木板，两根腿插在雪堆里；上沿压着雪，左上角钉一枚小金钥匙的影子留给界面画"""
    w, h = 168, 84; p = Px(w, h + 34); r = random.Random(9); T = 6
    for x in (30, w - 40):
        p.rect(x, T + h - 10, 9, 36, WOOD[3]); p.rect(x, T + h - 10, 2, 36, WOOD[2]); p.rect(x + 7, T + h - 10, 2, 36, WOOD[4])
    def f(x, y):
        yy = y - T; e = 1.4 * math.sin(x * .08) + .9 * math.sin(x * .21)
        if yy < 2 + e or yy > h - 5 + e * .6: return None
        l = 4 + 1.6 * math.sin(yy * .16); rr = w - 5 + 1.6 * math.sin(yy * .2 + 2)
        if x < l or x > rr: return None
        if yy > h - 10 + e * .6 or x > rr - 4: return WOOD[3]
        if yy < 5 + e or x < l + 2: return WOOD[0]
        seam = abs(yy - 28) < .9 or abs(yy - 55) < .9
        v = math.sin(yy * .5 + 1.4 * math.sin(x * .024) + .6 * math.sin(x * .07))
        return WOOD[3] if seam else WOOD[1] if v > -.6 else WOOD[2]
    p.fill(f)
    for kx, ky in ((22, T + 66), (w - 24, T + 18)): p.ell(kx, ky, 4, 3, WOOD[3], lambda u, v: WOOD[4] if math.hypot(u, v) < .5 else WOOD[3])
    q = Px(w, h + 34); q.paste(p, 0, 0); q.outline(INK)
    for x in (33, w - 36):
        for y in (T + 12, T + h - 14): q.rect(x, y, 3, 3, INK); q.rect(x, y, 2, 2, IRON[1])
    d = 5
    for x in range(5, w - 6):
        if r.random() < .35: d = max(3, min(8, d + r.choice((-1, 1))))
        y0 = T - 3 + int(1.4 * math.sin(x * .08) + .9 * math.sin(x * .21))
        for k in range(d + 1): q.set(x, y0 + k, SNOW[0] if k < d - 1 else SNOW[2] if k < d else SNOW[4])
    for cx, rx in ((34, 22), (w - 35, 20)):             # 腿底下的雪堆
        q.fill(lambda x, y: None if ((x - cx) / rx) ** 2 + ((y - (h + 33)) / 9) ** 2 > 1 else SNOW[0] if y < h + 28 else SNOW[1] if x < cx + 5 else SNOW[2], (0, h + 22, w, h + 34))
    return q

def smoke(i):
    n = [5, 7, 10, 13][i]; p = Px(n + 2, n + 2); c = (n + 2) / 2
    p.ell(c, c, n / 2, n / 2, SNOW[1], lambda u, v: SNOW[0] if u + v < -.3 else SNOW[1] if u + v < .5 else SNOW[2])
    for y in range(p.h):
        for x in range(p.w):
            if p.on(x, y): a = [230, 190, 140, 80][i]; c_ = p.p[x, y]; p.p[x, y] = c_[:3] + (a,)
    return p

def spark(i):
    p = Px(11, 11); k = [1, 3, 5, 3][i]
    for d in range(k + 1): 
        for x, y in ((d, 0), (-d, 0), (0, d), (0, -d)): p.set(5 + x, 5 + y, '#FFFFFF' if d < 2 else '#FFF0A8' if d < 4 else '#F7C948')
    if k > 2:
        for x, y in ((1, 1), (-1, 1), (1, -1), (-1, -1)): p.set(5 + x, 5 + y, '#FFF0A8')
    return p

UI = dict(L=50, R=8, t=4, teeth=[(33, 4, 6), (39, 3, 4), (44, 5, 7)])
on, off = key(pal=GOLD, **UI), key(pal=OFF, **UI)
big = key(96, 19, 8, GOLD, [(66, 8, 13), (77, 6, 8), (86, 9, 15)])
dw, leaf = doorway()
fr = [('key_on', on, dict(cut=[0, 20, 32, 42, on.w])), ('key_off', off, {}), ('key_big', big, {}),
      ('lock_s', lock(9, 7, GOLD), dict(ax=6, ay=13)), ('lock_big', lock(24, 20, GOLD), {}), ('lock_big_open', lock(24, 20, GOLD, True), {}),
      ('win_l', window(22, 24, 0), dict(at=[26, 98])), ('win_r', window(24, 24, 1), dict(at=[120, 98])), ('attic', attic(), dict(at=[76, 50])),
      ('doorway', dw, dict(at=[59, 93])), ('doorleaf', leaf, dict(at=[59, 93])), ('board', board(), {})]
fr += [('smoke_%d' % i, smoke(i), {}) for i in range(4)] + [('kspark_%d' % i, spark(i), dict(ax=5, ay=5)) for i in range(4)]
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
im, js = pack(fr, 256); im.save(D + '/keys.png', optimize=True)
json.dump({'image': 'keys.png?v=xc5', 'size': [im.width, im.height], 'frames': js, 'anims': {'kspark': {'frames': ['kspark_0', 'kspark_1', 'kspark_2', 'kspark_3'], 'fps': 9}}}, open(D + '/keys.json', 'w'), separators=(',', ':'))
print(im.size, len(js), os.path.getsize(D + '/keys.png'))
if len(sys.argv) > 1:
    bg = Image.new('RGBA', im.size, (70, 84, 130, 255)); bg.alpha_composite(im); bg.resize((im.width * 4, im.height * 4), 0).save(sys.argv[1])
