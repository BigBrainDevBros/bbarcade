"""镇上三种区的画：python3 tools/zv-district-art/build.py [小样.png]  → assets/district.png + .json
   帧名：院子栅栏 fence_h@picket 这样（原来的名字 @ 款式），院门 ygate@wood / ygate_shut@wood，公共地上的摆件 deco_<id>（画和小镇管理面板里的一样）。
   cap：下雪的时候顶上盖几层（world/looks-art.js 那一套）。"""
import json, os, sys, ast
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fences, town
from common import *
V = 'v=ds1'; HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, '../../games/zhapiville/assets')
fr = []
def add(n, p, m, cap=0):
    m = dict(m); 
    if cap: m['cap'] = cap
    fr.append((n, p, m))
for s, f in fences.KIND.items():
    h, l, r, v = f('h'), f('l'), f('r'), f('v'); c = 0 if s == 'iron' else 1
    add('fence_h@' + s, h, dict(ax=8, ay=h.h - 1), c); add('fence_h_l@' + s, l, dict(ax=8, ay=l.h - 1), c); add('fence_h_r@' + s, r, dict(ax=8, ay=r.h - 1), c); add('fence_v@' + s, v, dict(ax=v.w // 2, ay=v.h - 2), c)
for s in ['wood'] + list(fences.KIND):
    for n, sh in (('ygate', 0), ('ygate_shut', 1)): g = fences.gate(s, sh); add(n + '@' + s, g, dict(ax=20, ay=22), 1)
p, m = town.hall(); add('town_hall', p, m, 3)
for k in ('market', 'park'):
    for s, (p, m) in zip('lr', town.arch(k)): add('arch_%s_%s' % (k, s), p, m, 2)
def put(n, r, cap=0): add(n, r[0], r[1], cap)
put('pillar', town.pillar(), 2)
for k in 'hlr': put('planter_' + k, town.planter(k), 1)
put('tub', town.tub(), 2); [put('banner_%d' % k, town.banner(k), 1) for k in range(3)]; put('bunting', town.bunting()); put('crates', town.crates(), 1)
put('prail_h', town.rail('h')); put('prail_v', town.rail('v')); [put('bed_f%d' % k, town.bed(k)) for k in range(3)]
put('wall_h', town.wall('h'), 1); put('wall_v', town.wall('v'), 1); put('wall_post', town.wallpost(), 2); [put('tree_r%d' % k, town.tree_round(k), 3) for k in range(3)]
[put('tree_r%d~%d' % (k, l), town.tree_round(k, g), 3) for l, g in town.LEAF.items() for k in range(3)]
# 公共地上的摆件：直接用面板那边画好的，挑的时候看见什么，地上就是什么
hall = json.load(open(D + '/hall.json'))['frames']; him = Image.open(D + '/hall.png').convert('RGBA')
FOOT = dict(flowers=[20, 7], topiary=[12, 6], fountain=[22, 9], statue=[18, 8], arbor=[22, 7], picnic=[22, 9], swing=[22, 5], lantern=[6, 4], windmill=[12, 6], chess=[22, 8], birdbath=[10, 5], empty=None)
for n, foot in FOOT.items():
    f = hall['deco_' + n]; q = Px(24, 24); q.im.paste(him.crop((f['x'], f['y'], f['x'] + 24, f['y'] + 24)), (0, 0)); q.p = q.im.load(); b = q.im.getbbox(); m = dict(ax=12 - b[0], ay=b[3] - b[1] - 1); o = Px(b[2] - b[0], b[3] - b[1]); o.im.paste(q.im.crop(b), (0, 0)); o.p = o.im.load()
    if foot: m['foot'] = foot
    if n == 'lantern': m['light'] = 1
    add('deco_' + n, o, m, 0 if n in ('fountain', 'empty', 'birdbath') else 1)
im, js = pack(fr, 256); im.save(D + '/district.png', optimize=True)
json.dump({'image': 'district.png?' + V, 'size': [im.width, im.height], 'frames': js}, open(D + '/district.json', 'w'), separators=(',', ':'))
print('district', im.size, len(js), os.path.getsize(D + '/district.png'))
if len(sys.argv) > 1: sheet([p for n, p, _ in fr if '@' not in n], sys.argv[1], 4, 7, (151, 203, 92, 255))
