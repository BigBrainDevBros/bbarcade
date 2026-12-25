"""高几档的史莱姆：和 combat.png 里那只绿的一个画法（圆顶、左上高光、右下暗、底下一道更暗、红脸蛋），一档比一档大、换颜色、戴王冠。
   名字 t<档>_<怪>_<动作>，动作和 combat 图集里的一样。mini 是史莱姆雨里的小不点，gold 是金史莱姆。"""
from common import *
# 颜色从亮到暗：最亮的点、亮、正、暗、最暗、脸蛋
R = {
 ('slime', 1): ('#E3F6FF', '#A9DDF7', '#6FB9E6', '#4A93C9', '#2F6C9E', '#F27C6E'),
 ('slime', 2): ('#FFF6CF', '#FFD98A', '#F4B04E', '#D98A2E', '#A8621F', '#E8604A'),
 ('slime', 3): ('#FFD9D0', '#F79A8C', '#E4604F', '#BE3F38', '#8C2A30', '#FFC2A0'),
 ('slime', 4): ('#D9E2FF', '#7F92DE', '#4B5BB0', '#343F87', '#232A5E', '#F29BC0'),
 ('slimep', 1): ('#FFE6F2', '#F8B4D4', '#E582B4', '#C25C92', '#933F6E', '#E5503F'),
 ('slimep', 2): ('#DDFBEF', '#8FE6CB', '#4FC2A5', '#349880', '#22705F', '#F27C6E'),
 ('slimep', 3): ('#F3D9FF', '#C58BEA', '#9450C6', '#6E359C', '#4C2372', '#F29BC0'),
 ('slimep', 4): ('#FFD9A8', '#8A6A86', '#5A4060', '#412C49', '#2A1B32', '#FF8A3C'),
 ('puff', 1): ('#FFFFFF', '#EAF7FF', '#BFE4F7', '#93C6E4', '#6BA3C8', '#F2A0B4'),
 ('puff', 2): ('#FFFFFF', '#F1EBFF', '#D3C5F2', '#AF9CDB', '#8874B8', '#F2A0B4'),
 ('puff', 3): ('#FFFFFF', '#E6FFF4', '#B2ECD6', '#83CDB3', '#5BA38B', '#F2A0B4'),
 ('puff', 4): ('#FFFFFF', '#FFF7DC', '#F6DFA0', '#DDB968', '#B08C42', '#F2A0B4'),
 ('mini', 0): ('#F1FBFF', '#C4EBFA', '#8FD0EE', '#63AAD3', '#437FA8', '#F27C6E'),
 ('gold', 0): ('#FFFFFF', '#FFF1A8', '#F7CF52', '#DCA02E', '#A56C1E', '#F27C6E'),
}
SIZE = {1: (18, 12), 2: (20, 14), 3: (23, 16), 4: (26, 18), 'mini': (10, 7), 'gold': (30, 21)}
CROWN = {1: ('#E0A070', '#B5703E', '#7E4A28', None), 2: ('#FFFFFF', '#C9D3DE', '#8795A6', '#57A0D3'), 3: (GOLDL, GOLD, GOLDD, RED), 4: (GOLDL, GOLD, GOLDD, '#7FE3D0')}
POSE = [('idle_0', 1, 1, 0), ('idle_1', 1.06, .9, 0), ('hop_0', 1.12, .8, 0), ('hop_1', .86, 1.2, 0), ('hop_2', .94, 1.08, 6), ('hop_3', 1.12, .84, 0), ('hit', 1.08, .9, 0), ('flash', 1.08, .9, 0)]
def crown(p, cx, y, t, w):
    """王冠：y 是帽圈的底；档越高越宽、尖越多、镶宝石"""
    a, b, c, gem = CROWN[t]; w |= 1; x0 = cx - w // 2; tall = {1: 2, 2: 3, 3: 4, 4: 5}[t]; q = Px(p.w, p.h)
    n = {1: 3, 2: 3, 3: 3, 4: 5}[t]
    for x in range(w): q.set(x0 + x, y, c if x > w * .6 else b); q.set(x0 + x, y - 1, a if x < w * .5 else b)
    for i in range(n):
        x = x0 + round(i * (w - 1) / (n - 1)); h = tall if i in (0, n - 1, n // 2) else tall - 1
        for j in range(h):
            q.set(x, y - 2 - j, a if i <= n // 2 else b)
            if j < h - 1 and tall > 2: q.set(x + (1 if i == 0 else -1), y - 2 - j if j == 0 else y - 2, b)
    if gem:
        q.set(cx, y, gem)
        if t == 4:
            q.set(cx - 4, y, RED); q.set(cx + 4, y, RED); q.set(cx, y - 2 - tall, '#FFFFFF')
    q.outline(INK); p.paste(q, 0, 0)
def body(kind, t, pose, mw, mh, lift):
    r = R[(kind, t if kind not in ('mini', 'gold') else 0)]; key = kind if kind in ('mini', 'gold') else t; bw, bh = SIZE[key]
    w = round(bw * mw / 2) * 2; h = max(5, round(bh * mh)); W = 44; H = 46; p = Px(W, H); cx = W // 2; base = 40 - lift; fl = pose == 'flash'; fluffy = kind == 'puff'
    top = base - h
    def half(y):                                     # 圆顶：上头半个椭圆，底下两行收一点
        k = (y - top + .5) / (h * .72); hw = w / 2 * math.sqrt(max(0, 1 - (1 - k) ** 2)) if k < 1 else w / 2
        if y >= base - 1: hw -= 1.6 if h > 8 else .8
        if fluffy: hw += (1 if (y - top) % 4 in (1, 2) else -.4)
        return hw
    for y in range(top, base):
        hw = half(y)
        for x in range(int(round(cx - hw)), int(round(cx + hw))):
            u = (x + .5 - cx) / (w / 2); v = (y - top + .5) / h; s = u * .55 + v * .95
            c = r[4] if v > 1 - 1.4 / h else r[1] if s < .18 else r[2] if s < .86 + .12 * (1 - abs(u)) else r[3]
            if h > 11 and u > .8 and v > .3: c = r[3]
            p.set(x, y, '#FFFFFF' if fl else c)
    if not fl:
        gx = cx - w // 4 - (1 if w > 18 else 0); gy = top + max(1, h // 5)     # 高光
        p.rect(gx, gy, 3 if w > 18 else 2, 1, r[0]); p.rect(gx - 1, gy + 1, 2, 2 if h > 11 else 1, r[0])
        if t == 4 and kind != 'gold':                # 最高一档身上有星星点点
            for i, (dx, dy) in enumerate(((.55, .35), (-.72, .72), (.3, .82), (.75, .62), (-.35, .85), (.12, .22))): p.set(round(cx + dx * w / 2), top + round(dy * h), ('#FFFFFF', '#FFE58A', '#FFB070' if kind == 'slimep' else '#BFE9FF')[i % 3])
        if t == 3: 
            for dx, dy in ((.6, .4), (.44, .3), (-.7, .75)): p.set(round(cx + dx * w / 2), top + round(dy * h), r[1])
    p.outline(INK)
    # 脸：眼睛朝右一点（往右看的图，往左走游戏里会翻）
    e = max(2, round(w * .19)); ex = cx + max(1, w // 14); ey = top + round(h * .5); big = kind != 'mini' and t >= 2 or kind == 'gold'; eyec = '#FFE58A' if t == 4 and kind == 'slimep' else INK
    if pose in ('hit', 'flash'):
        for sx, d in ((ex - e - 1, 1), (ex + e, -1)):
            for i, o in enumerate((-1, 0, 1)): p.set(sx + (d if o == 0 else 0), ey + i, INK)
    else:
        for sx in (ex - e - (1 if big else 0), ex + e):
            p.rect(sx, ey, 2 if big else 1, 3 if big else 2, eyec)
            if big: p.set(sx, ey, '#FFFFFF' if eyec == INK else '#FFFFFF')
    my = ey + (3 if big else 2); p.rect(ex - (1 if not big else 1), my, 3 if big else 2, 1, INK)
    if t >= 3 and pose not in ('hit', 'flash') and kind != 'gold' and kind != 'mini': p.set(ex - 1, my + 1, '#FFFFFF')     # 小虎牙
    if not fl:
        bl = 2 if big else 1
        p.rect(ex - e - 2 - bl, ey + (3 if big else 2), bl, 1, r[5]); p.rect(ex + e + (3 if big else 2), ey + (3 if big else 2), bl, 1, r[5])
    # 头上
    if kind == 'puff': 
        if t < 3: p.set(cx - w // 3, top, '#FFFFFF')
    if kind == 'gold': crown(p, cx, top + 1, 4, 13)
    elif kind != 'mini': crown(p, cx, top + 1, t, {1: 7, 2: 7, 3: 9, 4: 11}[t])
    else: p.set(cx, top - 2, INK); p.set(cx, top - 1, r[2]); p.set(cx - 1, top - 1, INK); p.set(cx + 1, top - 1, INK)
    if fl:
        for y in range(p.h):
            for x in range(p.w):
                if p.on(x, y) and p.get(x, y)[:3] != rgb(INK)[:3]: p.set(x, y, '#FFFFFF')
    if kind == 'gold' and not fl:
        for x, y in {'idle_0': ((8, 20), (36, 28)), 'idle_1': ((9, 28), (35, 18))}.get(pose, ()):
            for i, j in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)): p.set(x + i, y + j, '#FFFFFF' if (i, j) == (0, 0) else GOLDL)
    sw = w / 2 - (1 if not lift else 3); shadow(p, cx - sw + 1, cx + sw - 1, 41)
    # 所有动作同一个框，换动作才不会晃
    m = {'mini': (14, 16)}.get(kind, (44, 44)); x0 = cx - m[0] // 2
    o = Px(*m); o.im.paste(p.im.crop((x0, 42 - m[1], x0 + m[0], 42)), (0, 0)); o.p = o.im.load(); return o, dict(ax=m[0] // 2, ay=m[1] - 2)
def tight(fs):
    """同一只怪的几张一起裁掉四周空的"""
    bb = [f[1].im.getbbox() for f in fs]; b = (min(x[0] for x in bb), min(x[1] for x in bb), max(x[2] for x in bb), max(x[3] for x in bb)); out = []
    for n, p, m in fs:
        o = Px(b[2] - b[0], b[3] - b[1]); o.im.paste(p.im.crop(b), (0, 0)); o.p = o.im.load(); out.append((n, o, dict(ax=m['ax'] - b[0], ay=m['ay'] - b[1])))
    return out
SETS = [(k, t) for k in ('slime', 'slimep', 'puff') for t in (1, 2, 3, 4)] + [('mini', 0), ('gold', 0)]
name = lambda k, t: k if k in ('mini', 'gold') else 't%d_%s' % (t, k)
def frames():
    out = []
    for k, t in SETS: out += tight([(name(k, t) + '_' + n, *body(k, t, n, a, b, l)) for n, a, b, l in POSE])
    return out
def anims():
    a = {}
    for k, t in SETS:
        n = name(k, t); a[n + '_idle'] = {'frames': [n + '_idle_0', n + '_idle_1'], 'fps': 2.5}; a[n + '_move'] = {'frames': [n + '_hop_%d' % i for i in range(4)], 'fps': 9}
    return a
