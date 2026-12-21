#!/usr/bin/env python3
"""把《小城》自己的像素图拼成两幅小画，给首页的游戏机屏幕和登录页用。
用法：python3 -I tools/cozyville-art.py <小城文件夹> <输出文件夹>
要装 Pillow。画全部来自游戏的 assets/，这里只是摆位置；游戏换了图就重跑一次。
输出：screen.png（游戏机屏幕 134×107）、gate.png（登录页背景 320×200）、
      walker.png（走路的小人 4 帧，每帧 24×32）、item-*.png（三样东西，16×16）、logo-house.png。"""
import json, random, sys
from pathlib import Path
from PIL import Image

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
sheets = {}
def sheet(n):
    if n not in sheets:
        sheets[n] = (Image.open(src / 'assets' / f'{n}.png').convert('RGBA'), json.loads((src / 'assets' / f'{n}.json').read_text())['frames'])
    return sheets[n]
def cut(n, k):
    im, fr = sheet(n); f = fr[k]
    return im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])), f
def put(cv, n, k, x, y, flip=False):
    """按图自己的落脚点（ax, ay）放到 (x, y)；没有落脚点的按左上角放"""
    im, f = cut(n, k)
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    cv.alpha_composite(im, (x - f.get('ax', 0), y - f.get('ay', 0)))
def ground(w, h, seed):
    rnd = random.Random(seed)
    cv = Image.new('RGBA', (w, h))
    for ty in range(0, h, 16):
        for tx in range(0, w, 16):
            k = rnd.choice(['grass_15_a', 'grass_15_a', 'grass_15_b', 'grass_15_c', 'grass_15_d'])
            cv.alpha_composite(cut('terrain', k)[0], (tx, ty))
    return cv
def shadow(cv, x, y):
    put(cv, 'fx', 'shadow', x, y)
def field(cv, x0, y0, rows):
    """一块地：rows 是每格的 (干湿, 作物) """
    for r, row in enumerate(rows):
        for c, (wet, crop) in enumerate(row):
            cv.alpha_composite(cut('terrain', 'soil_wet' if wet else 'soil_dry')[0], (x0 + c * 16, y0 + r * 16))
    for r, row in enumerate(rows):
        for c, (wet, crop) in enumerate(row):
            if crop: put(cv, 'crops', crop, x0 + c * 16 + 8, y0 + r * 16 + 14)

# ---------- 游戏机屏幕：自家门口，一小块地 ----------
W, H = 144, 112
cv = ground(W, H, 7)
for k, x, y in [('deco_flower_a', 12, 88), ('deco_flower_b', 132, 22), ('deco_flower_c', 60, 104), ('deco_grass_a', 100, 14), ('deco_grass_b', 20, 104), ('deco_pebble', 122, 100)]:
    put(cv, 'props', k, x, y)
put(cv, 'props', 'tree_pine', 92, 44)
put(cv, 'props', 'tree_oak_a', 122, 52)
put(cv, 'props', 'house_a', 34, 62)
put(cv, 'props', 'mailbox', 66, 62)
put(cv, 'props', 'bush', 82, 58)
for i in range(4): put(cv, 'props', 'fence_h', 64 + 8 + i * 16, 66)
field(cv, 64, 68, [
    [(1, 'crop_turnip_4'), (1, 'crop_tomato_4'), (1, 'crop_corn_4'), (0, 'crop_cabbage_2')],
    [(1, 'crop_pumpkin_4'), (0, 'crop_wheat_3'), (0, 'crop_potato_1'), (0, None)],
])
put(cv, 'props', 'flower_patch_a', 14, 78)
put(cv, 'props', 'flower_patch_b', 44, 100)
cv.crop((5, 2, 139, 109)).save(out / 'screen.png', optimize=True)

# ---------- 登录页背景：小城一角，宽一些 ----------
W, H = 320, 208
cv = ground(W, H, 21)
rnd = random.Random(5)
for i in range(26):
    put(cv, 'props', rnd.choice(['deco_flower_a', 'deco_flower_b', 'deco_flower_c', 'deco_grass_a', 'deco_grass_b', 'deco_pebble']), rnd.randrange(6, W - 6), rnd.randrange(10, H - 4))
# 后排：树
for x, y, k in [(14, 38, 'tree_pine'), (40, 30, 'tree_oak_a'), (300, 34, 'tree_oak_b'), (274, 28, 'tree_pine'), (160, 26, 'tree_oak_a'), (132, 30, 'tree_pine'), (190, 30, 'tree_pine')]:
    put(cv, 'props', k, x, y)
# 一排房子
for x, k in [(84, 'house_a'), (236, 'house_b')]:
    put(cv, 'props', k, x, 70)
put(cv, 'props', 'mailbox', 116, 70); put(cv, 'props', 'mailbox', 204, 70)
put(cv, 'props', 'lamp', 160, 78)
put(cv, 'props', 'well', 24, 96)
put(cv, 'props', 'bench', 296, 92)
put(cv, 'props', 'bush_berry', 54, 74); put(cv, 'props', 'bush', 268, 74)
# 前排两块地
for i in range(3): put(cv, 'props', 'fence_h', 24 + i * 16, 150)
field(cv, 16, 152, [[(1, 'crop_turnip_4'), (1, 'crop_cabbage_4'), (0, 'crop_wheat_4')], [(1, 'crop_tomato_3'), (0, 'crop_potato_2'), (0, 'crop_turnip_1')]])
for i in range(3): put(cv, 'props', 'fence_h', 264 + i * 16, 150)
field(cv, 256, 152, [[(0, 'crop_corn_4'), (1, 'crop_pumpkin_4'), (1, 'crop_tomato_4')], [(0, 'crop_cotton_3'), (1, 'crop_corn_2'), (1, 'crop_pumpkin_2')]])
put(cv, 'props', 'scarecrow', 74, 176)
put(cv, 'props', 'flower_patch_a', 244, 182); put(cv, 'props', 'flower_patch_b', 86, 196); put(cv, 'props', 'herb_patch', 232, 132); put(cv, 'props', 'mushroom_patch', 96, 136)
put(cv, 'props', 'tree_oak_b', 306, 136); put(cv, 'props', 'tree_oak_a', 8, 140)
# 两个邻居（站在两边，中间留给登录的面板）
for style, frame, x, y, flip in [('h1t2', 'idle_down_0', 66, 126, False), ('h2tn', 'idle_side_0', 258, 122, True)]:
    shadow(cv, x, y - 1); put(cv, 'chars', f'{style}/{frame}', x, y, flip)
cv.crop((0, 4, 320, 204)).save(out / 'gate.png', optimize=True)

# ---------- 走路的小人：戴草帽，往右走 4 帧 ----------
strip = Image.new('RGBA', (24 * 4, 32))
for i in range(4):
    strip.alpha_composite(cut('chars', f'h0t0/walk_side_{i}')[0], (i * 24, 0))
strip.save(out / 'walker.png', optimize=True)
# ---------- 三样东西 ----------
for k in ['turnip', 'carp', 'pumpkin_pie']:
    cut('items', 'item_' + k)[0].save(out / f'item-{k}.png', optimize=True)
cut('props', 'house_a')[0].save(out / 'logo-house.png', optimize=True)
print('画好了：', ', '.join(sorted(p.name for p in out.iterdir())))
