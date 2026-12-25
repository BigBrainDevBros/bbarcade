"""自行车的图集：python3 tools/zv-bike-art/build.py → games/zhapiville/assets/bike.png + bike.json
   bike_<颜色>_<0 平常 | 1 座上有雪>  停着的车，车头朝右（朝左就翻过来），带脚撑
   ride_<side|down|up>_<几拍|s>_<a|b>  骑着的人除了上半身以外的部分：a 垫在上半身后头，b 盖在前头；s = 停下来脚撑着地。
                                       颜色是标记色，游戏里按每个人的样子换（world/bike-art.js）
   bike_shadow 影子；bike_ding 按铃；bike_dot 一个白点（雪地里的车印子一段一段拿它拼）"""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
from bike import *
V = 'v=bt1'      # 换过图就改这里（和 engine/gfx.js 的 ASSET_V 一样）
fr = []
def cut(n, c):
    """切掉空边，记住原点在哪儿"""
    b = c.im.getbbox()
    if not b: return
    q = Px(b[2] - b[0], b[3] - b[1]); q.im.paste(c.im.crop(b), (0, 0)); q.p = q.im.load(); fr.append((n, q, {'ax': OX - b[0], 'ay': OY - b[1]}))
for name in PAINT:
    for snow in (0, 1): cut('bike_%s_%d' % (name, snow), dye(side_bike(stand=True, snow=bool(snow)), name))
for d, k in POSES:
    for l, c in zip('ab', layers(d, k)): cut('ride_%s_%s_%s' % (d, k, l), c)
fr.append(('bike_shadow', shadow(), {'ax': 15, 'ay': 4}))
for i in range(3): fr.append(('ding_%d' % i, ding(i), {'ax': 3, 'ay': 3}))
dot = Px(1, 1); dot.set(0, 0, '#FFFFFF'); fr.append(('bike_dot', dot, {'ax': 0, 'ay': 0}))
im, js = pack(fr, 256)
A = os.path.join(HERE, '../../games/zhapiville/assets'); im.save(A + '/bike.png', optimize=True)
json.dump({'image': 'bike.png?' + V, 'size': [im.width, im.height], 'frames': js, 'anims': {'bike_ding': {'frames': ['ding_0', 'ding_1', 'ding_2'], 'fps': 9}},
           'colors': list(PAINT), 'dye': {'from': [F, FD, FL], 'to': [list(PAINT[n]) for n in PAINT]}, 'lift': LIFT}, open(A + '/bike.json', 'w'), separators=(',', ':'))
print(im.size, len(js), os.path.getsize(A + '/bike.png'), os.path.getsize(A + '/bike.json'))
if len(sys.argv) > 1:                                                    # 看样子：接上真的上半身（python3 build.py out.png）
    C = json.load(open(A + '/chars.json')); CI = Image.open(A + '/chars.png').convert('RGBA'); out = []
    def rider(d, k, h, name):
        f = C['frames'][h + '/hold_' + d + '_0']; a, b = layers(d, k); c = Cell(); c.over(a)
        c.im.alpha_composite(CI.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['ay'] - 8)), (OX - f['ax'], OY - f['ay'] - LIFT[d])); c.p = c.im.load(); c.over(b); return dye(c, name)
    out += [dye(side_bike(stand=True, snow=i % 2 == 1), n) for i, n in enumerate(PAINT)]
    for i, (d, k) in enumerate(POSES): out.append(rider(d, k, ('h0tn', 'h1t0', 'h2t1', 'h3t2')[i // 3 % 4], list(PAINT)[i // 3 % 6]))
    sheet(out, sys.argv[1], 6, 6, (120, 170, 110, 255))
