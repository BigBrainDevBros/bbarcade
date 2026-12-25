"""小动物的图集：python3 tools/zv-pet-art/build.py → games/zhapiville/assets/pets.png + pets.json
   nest / nest_front  窝，和盖在蛋前头的那一圈；egg_<蛋>_<帧> 窝里的蛋（0 不动、l r 左右歪、c1 c2 裂开）
   show_<蛋>_<帧>     破壳那一下的大蛋（0 l r c1 c2 c3，top bot 两半壳）
   pet_<动物>_<毛色>_<帧>  d 正面 u 背面 s 侧面（朝右，朝左就翻过来）：0 站着、1 2 迈步；sit 坐着，nap 闭眼，joy 高兴
   big_<动物>_<毛色>_<d0 joy sit>  大一倍的，破壳的画面和收藏册用；nest_big 大窝
   item_egg_* item_pet_<动物>_<毛色>  16×16 的图标
   glow_* 暖光；warm_on warm_off 暖度的小爱心；pat_* 摸一下冒的爱心；glint_* 闪亮毛色身上的光；pet_bubble 气泡"""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '../zv-gift-art')); sys.dont_write_bytecode = True
from px import *
from pets_art import *
from eggs_art import *
from big import big, bignest
V = 'v=bt1'      # 换过图就改这里（和 engine/gfx.js 的 ASSET_V 一样）
fr, anims = [], {}
def add(n, p, **m): fr.append((n, p, m))
def cut(p, gx, gy):
    """切掉空边，记住脚底在哪儿"""
    b = p.im.getbbox(); q = Px(b[2] - b[0], b[3] - b[1]); q.im.paste(p.im.crop(b), (0, 0)); q.p = q.im.load()
    return q, gx - b[0], gy - b[1]
def addc(n, p, gx, gy, **m): q, ax, ay = cut(p, gx, gy); add(n, q, ax=ax, ay=ay, **m)
def center(p, w=16, h=16):
    q, _, _ = cut(p, 0, 0); o = Px(w, h); o.paste(q, (w - q.w) // 2, (h - q.h) // 2); return o
def head(id, c):
    """图标：正面的头（史莱姆是整只）"""
    R = rows(FRONT[id]); n = next((i for i, r in enumerate(R) if 'aaa' in r or 'ccc' in r or 'rrr' in r), len(R))
    g = G(); g.duck = id == 'duck'; M = mirror(R[:n]); g.put(M, GX - 7, 6)
    for i, r in enumerate(M):
        for x in range(7, 14):
            if r[x] == 'H': g.c[(GX - 7 + x, 6 + i)] = 'C' if id == 'duck' else 'A'
    if id == 'slime': sprout(g, 6, 0)
    p = center(frame(id, c, g))
    if c == 2:
        for x, y in ((14, 0), (13, 1), (15, 1), (14, 2)): p.set(x, y, '#FFE28A')
        p.set(14, 1, '#FFFFFF')
    return p

add('nest', nest(), ax=13, ay=13, foot=[18, 6]); add('nest_front', nest(True), ax=13, ay=13)
add('nest_big', bignest(), ax=31, ay=28); add('nest_big_front', bignest(True), ax=31, ay=28)
for k in EGG:
    for n, o in (('0', {}), ('l', {'lean': -1}), ('r', {'lean': 1}), ('c1', {'crack': 1}), ('c2', {'crack': 2})): p = egg(11, 14, k, **o); addc('egg_%s_%s' % (k, n), p, 4 + 5, 3 + 14)
    for n, o in (('0', {}), ('l', {'lean': -1}), ('r', {'lean': 1}), ('c1', {'crack': 1}), ('c2', {'crack': 2}), ('c3', {'crack': 3}), ('top', {'part': 'top'}), ('bot', {'part': 'bot'})): p = egg(29, 36, k, **o); addc('show_%s_%s' % (k, n), p, 4 + 14, 3 + 36)
    add('item_egg_' + k, center(egg(11, 14, k)))
for id in ORDER:
    for c in range(3):
        fs = all_frames(id, c)
        for n, p in fs.items(): addc('pet_%s_%d_%s' % (id, c, n), p, GX, GY + 1)
        for n in ('d0', 'joy', 'sit'): addc('big_%s_%d_%s' % (id, c, n), big(fs[n]), GX * 2, GY * 2 + 2)
        add('item_pet_%s_%d' % (id, c), head(id, c))
for i, (rx, ry, a) in enumerate(((15, 10, 120), (19, 13, 160), (24, 17, 200))): add('glow_%d' % i, glow(rx, ry, '#FFD36B', a), ax=rx, ay=ry)
add('warm_on', heart()); add('warm_off', heart(False)); add('pet_bubble', bubble(), ax=12, ay=26)
for i, (p, ax, ay) in enumerate(rising()): add('pat_%d' % i, p, ax=ax, ay=ay)
for i, p in enumerate(glint()): add('glint_%d' % i, p, ax=2, ay=2)
anims['pet_heart'] = {'frames': ['pat_%d' % i for i in range(6)], 'fps': 8}; anims['pet_glint'] = {'frames': ['glint_0', 'glint_1', 'glint_0', 'glint_2'], 'fps': 8}
im, js = pack(fr, 512)
A = os.path.join(HERE, '../../games/zhapiville/assets'); im.save(A + '/pets.png', optimize=True)
json.dump({'image': 'pets.png?' + V, 'size': [im.width, im.height], 'frames': js, 'anims': anims}, open(A + '/pets.json', 'w'), separators=(',', ':'))
print(im.size, len(js), os.path.getsize(A + '/pets.png'), os.path.getsize(A + '/pets.json'))
if len(sys.argv) > 1:
    d = {n: p for n, p, _ in fr}
    sheet([p for n, p in d.items() if n.startswith(('nest', 'egg_', 'big_', 'show_', 'glow', 'warm', 'pet_bubble', 'pat', 'glint'))], sys.argv[1] + '_a.png', 5, 10, (120, 170, 110, 255), 3)
    sheet([p for n, p in d.items() if n.startswith('item_')], sys.argv[1] + '_i.png', 6, 9, (232, 215, 176, 255), 3)
