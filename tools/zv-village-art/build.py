"""村庄工程的图集：python3 tools/zv-village-art/build.py [小样.png] → games/zhapiville/assets/village.png + village.json
   每项工程三张：v_<名>_0 刚开工、v_<名>_1 修到一半、v_<名> 修好；喷泉、帆船有水的动画，钟楼有夜里亮灯的一张。
   雪是运行时盖上去的（world/deco.js 的 snowCaps）。史莱姆那几档在 slimes.py，活动的小图在 events.py。"""
from common import *
import buildings as B, slimes, events
V = 'v=xc9'
fr = []
def add(n, p, **m): fr.append((n, p, m))
def done(n, r):
    p, ax, ay, foot, sh = r; q, m = finish(p, ax, ay, foot, sh); add(n, q, **m)
def copy(p): q = Px(p.w, p.h); q.im.paste(p.im, (0, 0)); q.p = q.im.load(); return q
def half(n, r, cut, sc, pad=8):
    """修到一半：下半截砌好了，上头是木架子"""
    p, ax, ay, foot, sh = r; q = Px(p.w + 2 * pad, p.h); c = copy(p); cut_top(c, cut); rim(c); q.paste(c, pad, 0)
    x0, x1, top = sc; scaffold(q, x0 + pad, x1 + pad, top, ay)
    o, m = finish(q, ax + pad, ay, foot, sh and (sh[0] + pad - 2, sh[1] + pad + 2)); add(n, o, **m)
for n, fn, cut, sc in (('bakery', B.bakery, 34, (0, 61, 10)), ('market', B.market, 26, (0, 82, 6)), ('greenhouse', B.greenhouse, 34, (0, 82, 8)), ('lighthouse', B.lighthouse, 56, (0, 41, 28)), ('observatory', B.observatory, 54, (3, 66, 24))):
    r = fn(); done('v_' + n, r); half('v_' + n + '_1', r, cut, sc)
    p, ax, ay = foundation(max(34, r[3][0] + 2), 16 if n != 'lighthouse' else 15); q, m = finish(p, ax, ay, r[3]); add('v_' + n + '_0', q, **m)
# 花园：开工时翻好的土，一半时树篱种上了、花还没开
r = B.garden(); done('v_garden', r)
def garden_stage(k):
    p, ax, ay, foot, sh = B.garden(); q = Px(p.w, p.h)
    for y in range(20, 40):
        for x in range(5, 129): q.set(x, y, p.p[x, y] if 57 <= x < 76 and k else '#8A6440' if h2(x, y) % 7 else '#A67C50')
    for y in (25, 31, 37 if not k else 34):
        for x in range(8, 126):
            if k and 56 <= x < 77: continue
            q.set(x, y, '#6E4C30')
            if k and x % 5 == 0: q.set(x, y - 1, GRNL); q.set(x - 1, y - 2, GRNLL); q.set(x + 1, y - 2, GRNL)
    if k:
        for y in range(0, p.h):
            for x in range(p.w):
                if (x < 8 or x > 125 or 12 <= y < 21 and not 54 <= x < 79 or (y >= 33 and (x < 55 or x > 78))) and p.on(x, y): q.set(x, y, p.p[x, y])
        s = Px(p.w, p.h)
        for x in (56, 73): post(s, x, 12, 30, 4)
        beam(s, 53, 10, 27, 3); s.outline(INK); q.paste(s, 0, 0)
    else:
        s = Px(p.w, p.h); pile(s, 60, 36)
        for x in (4, 34, 97, 127):
            for y in (19, 40): post(s, x, y - 9, 10)
        s.outline(INK); q.paste(s, 0, 0)
        for yy in (13, 34):
            for x in range(7, 127):
                z = yy + round(2 * abs(math.sin(math.pi * (x - 4) / 31)))
                if not q.p[x, z][:3] == rgb(WOOD)[:3] and not s.on(x, z): q.set(x, z, CREAM)
    # 独轮车
    s = Px(p.w, p.h); s.poly([(84, 28), (100, 28), (97, 36), (88, 36)], lambda x, y: GRN if y > 30 else GRNL); s.rect(86, 25, 12, 3, '#A67C50'); s.line(84, 28, 76, 25, WOOD); s.line(84, 29, 76, 26, WOODD); s.ell(99, 38, 3, 3, ST3); s.rect(88, 36, 2, 4, WOODD); s.outline(INK); q.paste(s, 0, 0)
    o, m = finish(q, ax, ay, foot, sh); add('v_garden_%d' % k, o, **m)
garden_stage(0); garden_stage(1)
# 升级：在原来的样子上搭架子
for f in (0, 1): done('v_fountain2_f%d' % f, B.fountain2(f)); done('v_clock2_f%d' % f, B.clock2(f)); done('v_boat2_f%d' % f, B.boat2(f))
PR = Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets/props.png')).convert('RGBA')
PF = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets/props.json')))['frames']
def old(n): f = PF[n]; q = Px(f['w'], f['h']); q.im.paste(PR.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])), (0, 0)); q.p = q.im.load(); return q, f
def upgrade(n, base, w, h, top, foot):
    q, f = old(base); c = Px(w, h); ax = w // 2; ay = h - 2; c.paste(q, ax - f['ax'], ay - f['ay']); scaffold(c, 3, w - 5, top, ay); o, m = finish(c, ax, ay, foot); add(n, o, **m)
upgrade('v_clock2_0', 'clock_tower', 66, 92, 44, [42, 22]); r = B.clock2(0); half('v_clock2_1', r, 58, (4, 61, 36), 4)
upgrade('v_fountain2_0', 'fountain_0', 62, 42, 14, [50, 16]); r = B.fountain2(0); half('v_fountain2_1', r, 22, (1, 60, 6), 4)
def ship(k):
    """船厂里的大船：先是龙骨和肋骨，再是有了船身、没挂帆"""
    p, ax, ay, foot, sh = B.boat2(0); q = Px(p.w, p.h)
    if k:
        for y in range(p.h):
            for x in range(p.w):
                if y >= 44 and p.on(x, y): q.set(x, y, p.p[x, y])
        s = Px(p.w, p.h)
        for x, t in ((33, 14), (60, 22)): post(s, x, t, 50 - t, 3)
        s.outline(INK); q.paste(s, 0, 0); scaffold(q, 10, 52, 30, 56, 14, True, False)
    else:
        s = Px(p.w, p.h)
        for x in range(8, 86): s.rect(x, 67 - int(max(0, (x - 66) / 20) ** 2 * 14), 1, 3, WOOD if x % 9 else WOODD)
        for i, x in enumerate(range(12, 80, 8)): post(s, x, 52 - (2 if x > 60 else 0), 16 - max(0, (x - 62) // 3), 3)
        beam(s, 8, 54, 76, 3); s.outline(INK); q.paste(s, 0, 0)
    o, m = finish(q, ax, ay, foot); add('v_boat2_%d' % k, o, **m)
ship(0); ship(1)
for n, p, m in slimes.frames() + events.frames(): add(n, p, **m)
im, js = pack(fr, 512)
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
im.save(A + '/village.png', optimize=True)
an = {'v_fountain2': {'frames': ['v_fountain2_f0', 'v_fountain2_f1'], 'fps': 4}, 'v_boat2': {'frames': ['v_boat2_f0', 'v_boat2_f1'], 'fps': 2}}
an.update(slimes.anims()); an.update(events.anims())
json.dump({'image': 'village.png?' + V, 'size': [im.width, im.height], 'frames': js, 'anims': an}, open(A + '/village.json', 'w'), separators=(',', ':'))
print(im.size, len(js), os.path.getsize(A + '/village.png'))
if len(sys.argv) > 1:
    G = (124, 197, 118, 255); d = os.path.splitext(sys.argv[1])[0]
    pick = lambda t: [p for n, p, _ in fr if t(n)] or [Px(1, 1)]
    sheet(pick(lambda n: n.startswith('v_') and not n[-2:] in ('_0', '_1') and not n.startswith(('v_ic', 'v_ev', 'v_lv', 'v_fw', 'v_star', 'v_fly'))), d + '-done.png', 3, 5, G); sheet(pick(lambda n: n.startswith('v_') and n[-2:] in ('_0', '_1') and not n.startswith(('v_fw', 'v_fly', 'v_lv'))), d + '-half.png', 3, 5, G)
    sheet(pick(lambda n: 'slime' in n or n.startswith(('t1', 't2', 't3', 't4', 'mini', 'gold'))), d + '-slimes.png', 4, 16, G); sheet(pick(lambda n: n.startswith(('v_ev', 'v_ic', 'v_lv', 'v_fw', 'v_star'))), d + '-ev.png', 4, 6, G)
