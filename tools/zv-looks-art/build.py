"""十个镇的图集：python3 tools/zv-looks-art/build.py → games/zhapiville/assets/looks/<k>.png + <k>.json（k = 0..9，就是 data/looks.js 里第几种样子）
   帧名后头都带 ~k。和 props.png 里同名的（tree_oak_a~3、lamp~3、house_a~3…）是“换皮”：在这个镇里画它，撞不撞、点不点得着还按原来那个；
   其余的是这个镇自己的东西（坎子 ledge、台阶 steps、小桥 bridge、地标……），只有 world/looks.js 会摆。
   cap：下雪时顶上盖几层雪（0 不盖）。air_ 开头的在空气里飘。"""
import json, os
from common import *
import trees, parts, marks
V = 'v=xc5'      # 换过图就改这里（和 engine/gfx.js 的 ASSET_V 一样）
A = os.path.join(GAME, 'assets', 'looks'); os.makedirs(A, exist_ok=True)
FPS = dict(duck=1.4, fall=9, swing=2.2, pennants=2.4, steam=3, egreta=.8, egretb=.9, air_fly=7, spout=1.6, wheel=5, sailboat=1.6, sails=9, chimes=2.6)
SEQ = dict(swing=[0, 1, 2, 1], spout=[0, 1, 0, 1, 0, 1, 2, 3])
def frames(k):
    out = {}
    for n, (p, m) in zip(('tree_oak_a', 'tree_oak_b', 'tree_pine'), trees.trio(k)): out[n] = (p, m)
    out.update(parts.greens(k)); out['lamp'] = parts.lamp(k); out.update(parts.fences(k)); out.update(parts.houses(k)); out.update(parts.duos(k))
    if parts.FACE[k]:
        for n, a in (('0', (0,)), ('1', (1,)), ('l', (0, 'l')), ('r', (1, 'r'))): out['ledge_' + n] = parts.ledge(k, *a)
        out['steps'] = parts.steps(k)
    for n in (2, 3): out['bridge_ew%d' % n] = parts.bridge(k, n); out['bridge_ns%d' % n] = parts.bridge(k, n, 'ns')
    if k == 2: out['arch'] = parts.archbridge(k)
    for v in range(3): out['litter_%d' % v] = parts.litter(k, v)
    out.update(parts.air(k))
    if k in (0, 5): out['air_dot'] = parts.glowdot()
    if k in (4, 5, 8): out['air_fog0'] = parts.fog(0); out['air_fog1'] = parts.fog(1)
    out.update(marks.marks(k)); return out
total = 0
for k in range(10):
    f = frames(k); fr = []; an = {}
    for n, (p, m) in f.items():
        m = {a: b for a, b in m.items() if a in ('ax', 'ay', 'foot', 'cap') and b not in (None, 0) or a in ('ax', 'ay')}; fr.append((n + '~%d' % k, p, m)); b = n.rsplit('_', 1)
        if len(b) == 2 and b[0] in FPS: an.setdefault(b[0], []).append(n + '~%d' % k)
    anims = {b + '~%d' % k: dict(frames=[l[i] for i in SEQ.get(b, range(len(l)))], fps=FPS[b]) for b, l in an.items()}
    im, js = pack(fr, 512)
    im.save('%s/%d.png' % (A, k), optimize=True)
    json.dump(dict(image='%d.png?%s' % (k, V), size=[im.width, im.height], frames=js, anims=anims), open('%s/%d.json' % (A, k), 'w'), separators=(',', ':'))
    s = os.path.getsize('%s/%d.png' % (A, k)); total += s; print(k, im.size, len(js), s, sorted(anims))
print(total)
