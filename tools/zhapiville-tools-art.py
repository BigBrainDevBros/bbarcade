"""画砍树、敲石头用的东西：assets/tools.png + tools.json。
拿在手上的斧头 held_axe_<角度>、镐 held_pick_<角度>（16 个角度，锚点在握把上，和 held.png 的剑一个画法，held.js 直接拿来用）；
斧头只有一边有刃，正面、背面挥的方向和侧面相反，另画一套反过来的 held_axeb_<角度>。
砍下去溅出来的：chip_wood 木屑、chip_stone 石屑、chip_leaf 树上抖下来的叶子、chip_snow 树上抖下来的雪。
颜色是背包里斧头图标和木头、石头那几套，描边和人物一样。
用法：python3 tools/zhapiville-tools-art.py games/zhapiville/assets
"""
import hashlib, json, math, sys
from PIL import Image

OUT = '#2B2228'
WOOD = ('#C9955A', '#A8743F', '#6E4527')      # 柄：亮、中、暗
IRON = ('#FFFFFF', '#C9D2DE', '#8D97A8', '#66728A')
R = 20


def rgb(s):
    return tuple(int(s[i:i + 2], 16) for i in (1, 3, 5)) + (255,)


def head(kind, t, s):
    """头上这一点是什么颜色；t 沿着柄往外，s 横着，正的那边是刃"""
    if kind == 'axe':
        if 8.4 <= t <= 12.2 and -2.0 <= s < 1.0:                       # 套在柄上的那一块
            return IRON[2] if s > -1.2 else IRON[3]
        w = 2.0 + (s - 1.0) * 0.62                                     # 越往刃越宽
        if 1.0 <= s <= 5.4 and abs(t - 10.3) <= w:
            return IRON[0] if s > 4.2 else IRON[1] if t > 10.0 else IRON[2]
    if kind == 'pick':
        c = 12.0 - s * s * 0.075                                       # 两头往下弯的一道弧
        w = 1.5 if abs(s) < 3 else 1.5 * max(0.0, (7.6 - abs(s)) / 4.6) + 0.35
        if abs(s) <= 7.2 and abs(t - c) <= w:
            return IRON[3] if abs(s) < 1.4 else IRON[0] if t - c > 0.4 else IRON[1] if t - c > -0.6 else IRON[2]
    return None


def tool(kind, a, side):
    th = a * math.pi / 8
    ux, uy = math.cos(th), math.sin(th)
    vx, vy = -uy * side, ux * side
    lit = 1 if (vx * -0.45 + vy * -1) > 0 else -1
    im = {}
    for y in range(-R, R + 1):
        for x in range(-R, R + 1):
            t, s = x * ux + y * uy, x * vx + y * vy
            c = head(kind, t, s)
            if c is None and -3 <= t <= (13.2 if kind == 'axe' else 12.6) and -0.7 <= s * lit <= 1.0:
                q = s * lit
                c = WOOD[0] if q > 0.35 else WOOD[1] if q > -0.45 else WOOD[2]
            if c:
                im[(x, y)] = rgb(c)
    edge = {}
    for (x, y) in im:
        for d in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = (x + d[0], y + d[1])
            if q not in im:
                edge[q] = rgb(OUT)
    im.update(edge)
    return im


# 碎屑：每一粒 [往哪边飞 x, y（一帧几个像素）, 大小, 颜色]，一帧一帧往下掉
CHIPS = {
    'chip_wood': dict(g=1.3, bits=[(-3.4, -3.4, 3, 0), (3.2, -3.8, 3, 1), (-1.6, -4.8, 2, 0), (1.4, -5.0, 3, 0), (4.6, -1.8, 2, 0), (-4.8, -1.4, 2, 1), (0.2, -3.0, 2, 1)], colors=('#F3D9A4', '#D9A866', '#A8743F'), edge='#5C3A24'),
    'chip_stone': dict(g=1.4, bits=[(-3.4, -3.4, 3, 0), (3.2, -3.4, 3, 1), (-1.4, -4.8, 2, 0), (1.6, -4.6, 3, 1), (4.8, -1.6, 2, 0), (-4.8, -1.6, 2, 1)], colors=('#F2F5F9', '#C2CBD8', '#8D97A8'), edge='#3E465A'),
}
FALL = {
    'chip_leaf': ('#8FCF6A', '#5FA84C', '#3E7F42'),
    'chip_snow': ('#FFFFFF', '#E6F1FB', '#C3D7EC'),
}


def chips(p, k):
    """一粒一粒带深色边的小片，越飞越小"""
    im, t = {}, k + 0.6
    for vx, vy, size, c in p['bits']:
        n = size - (k >= 2) - (k >= 4)
        if n < 1:
            continue
        x, y = round(vx * t), round(vy * t + p['g'] * t * t / 2)
        w, h = (n, max(1, n - 1)) if (k + c) % 2 else (max(1, n - 1), n)      # 翻着跟头飞
        for i in range(-1, w + 1):
            for j in range(-1, h + 1):
                if (i in (-1, w)) != (j in (-1, h)):
                    im.setdefault((x + i, y + j), rgb(p['edge']))
        for i in range(w):
            for j in range(h):
                im[(x + i, y + j)] = rgb(p['colors'][c] if j < h - 1 or h == 1 else p['colors'][c + 1])
    return im


def fall(cs, k):
    """从树冠上掉下来的几片：左右晃着往下飘"""
    im = {}
    for i, (x0, y0) in enumerate(((-10, -4), (-5, 1), (0, -5), (5, 0), (9, -3), (-8, 4), (8, 5))):
        if (k == 0 and i > 3) or (k == 5 and i < 3):
            continue
        x, y = x0 + round(1.4 * math.sin(k * 1.3 + i * 2)), y0 + round(k * (3.1 + (i % 3) * 0.5))
        im[(x, y)] = rgb(cs[i % 2]); im[(x + 1, y)] = rgb(cs[1])
        if i % 2 == 0:
            im[(x + (k & 1), y + 1)] = rgb(cs[2])
    return im


def main(out):
    tiles, anims = [], {}

    def put(name, px):
        x0, x1 = min(x for x, _ in px), max(x for x, _ in px)
        y0, y1 = min(y for _, y in px), max(y for _, y in px)
        t = Image.new('RGBA', (x1 - x0 + 1, y1 - y0 + 1))
        for (x, y), c in px.items():
            t.putpixel((x - x0, y - y0), c)
        tiles.append((name, t, -x0, -y0))
    for a in range(16):
        put('held_axe_%d' % a, tool('axe', a, 1))
        put('held_axeb_%d' % a, tool('axe', a, -1))
        put('held_pick_%d' % a, tool('pick', a, 1))
    for n, p in CHIPS.items():
        for k in range(5):
            put('%s_%d' % (n, k), chips(p, k))
        anims[n] = dict(frames=['%s_%d' % (n, k) for k in range(5)], fps=15)
    for n, cs in FALL.items():
        for k in range(6):
            put('%s_%d' % (n, k), fall(cs, k))
        anims[n] = dict(frames=['%s_%d' % (n, k) for k in range(6)], fps=10)
    W, x, y, row, frames, pos = 256, 1, 1, 0, {}, []
    for n, t, ax, ay in sorted(tiles, key=lambda q: -q[1].height):
        if x + t.width + 1 > W:
            x, y, row = 1, y + row + 1, 0
        pos.append((t, x, y)); frames[n] = dict(x=x, y=y, w=t.width, h=t.height, ax=ax, ay=ay)
        x += t.width + 1; row = max(row, t.height)
    H = y + row + 1
    sheet = Image.new('RGBA', (W, H))
    for t, px, py in pos:
        sheet.paste(t, (px, py))
    sheet.save(out + '/tools.png', optimize=True)
    v = hashlib.md5(open(out + '/tools.png', 'rb').read()).hexdigest()[:6]   # 图变了地址跟着变，浏览器不会拿旧图
    json.dump(dict(image='tools.png?' + v, size=[W, H], frames={n: frames[n] for n, *_ in tiles}, anims=anims), open(out + '/tools.json', 'w'), separators=(',', ':'))
    print('tools', W, H, len(frames))


if __name__ == '__main__':
    main(sys.argv[1])
