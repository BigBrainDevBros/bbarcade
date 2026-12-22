"""画“拿在手上的剑”：assets/held.png + held.json。
每一档（木棍、木剑、铜剑、铁剑、金剑）画 16 个角度（每 22.5 度一张），锚点在握把上，
颜色和背包里的剑图标（items.png 的 item_sword_*）是同一套，描边和人物一样。
角度按屏幕算：0 = 朝右，4 = 朝下，8 = 朝左，12 = 朝上。帧名 held_<档>_<角度>。
用法：python3 tools/zhapiville-held-art.py games/zhapiville/assets
"""
import hashlib, json, math, sys
from PIL import Image

OUT = '#2B2228'
# 刃：亮边、中间、暗边；护手亮/暗；握把；尾珠
TIERS = {
    'stick':  dict(kind='stick', light='#C9955A', mid='#A8743F', dark='#6E4527', leaf='#7DB24A', leafd='#4F8238'),
    'wood':   dict(kind='sword', light='#EBCB92', mid='#C9955A', dark='#A8743F', guard='#8E5F35', guardd='#6E4527', grip='#5C3A24', pommel='#8E5F35', length=14),
    'copper': dict(kind='sword', light='#FFCBA0', mid='#E5743D', dark='#A2452A', guard='#C9955A', guardd='#8E5F35', grip='#5C3A24', pommel='#E5743D', length=14.5),
    'iron':   dict(kind='sword', light='#FFFFFF', mid='#C9D2DE', dark='#8D97A8', guard='#8D97A8', guardd='#66728A', grip='#7E5131', pommel='#A9B5C6', length=15),
    'gold':   dict(kind='sword', light='#FFF8D0', mid='#F5CB52', dark='#C98A2B', guard='#F0C04B', guardd='#C98A2B', grip='#7A2622', pommel='#F5CB52', gem='#D9483B', length=15.5),
}
R = 21  # 画布半径


def rgb(s):
    return tuple(int(s[i:i + 2], 16) for i in (1, 3, 5)) + (255,)


def draw(p, a):
    """在一张 (2R+1) 见方的画布上画一把朝角度 a 的剑，握把在正中"""
    th = a * math.pi / 8
    ux, uy = math.cos(th), math.sin(th)
    vx, vy = -uy, ux                      # 横着的方向
    lit = 1 if (vx * -0.45 + vy * -1) > 0 else -1   # 光从左上来：哪一边是亮边
    im = {}
    for y in range(-R, R + 1):
        for x in range(-R, R + 1):
            t = x * ux + y * uy
            s = (x * vx + y * vy) * lit
            c = None
            if p['kind'] == 'stick':
                bend = 0.8 * math.sin(t * 0.55)
                q = s - bend
                if -2.6 <= t <= 13 and abs(q) <= (1.0 if t < 9 else 0.75):
                    c = p['light'] if q > 0.35 else p['mid'] if q > -0.45 else p['dark']
                # 一根小枝杈带片叶子
                tt, ss = t - 7.0, s - 1.2
                if 0 <= tt <= 2.6 and abs(ss - tt * 0.9) <= 0.75:
                    c = p['leaf'] if tt > 0.9 else p['mid']
                if c is None and 1.6 <= tt <= 3.4 and abs(ss - 2.4) <= 0.7:
                    c = p['leafd']
            else:
                L = p['length']
                hw = 1.45 if t < L - 3.4 else 1.45 * max(0.0, (L + 0.6 - t) / 4.0)
                if 2.6 <= t <= L and abs(s) <= hw:
                    c = p['light'] if s > 0.45 else p['mid'] if s > -0.55 else p['dark']
                    if t > L - 1.4:
                        c = p['light']
                elif 1.4 <= t < 2.75 and abs(s) <= 3.1:
                    c = p['guard'] if s > -0.6 else p['guardd']
                    if p.get('gem') and abs(s) < 0.6:
                        c = p['gem']
                elif -1.9 <= t < 1.4 and abs(s) <= 0.75:
                    c = p['grip']
                elif -3.2 <= t < -1.9 and abs(s) <= 0.95:
                    c = p['pommel']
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


def main(out):
    tiles = []
    for name, p in TIERS.items():
        for a in range(16):
            px = draw(p, a)
            x0, x1 = min(x for x, _ in px), max(x for x, _ in px)
            y0, y1 = min(y for _, y in px), max(y for _, y in px)
            t = Image.new('RGBA', (x1 - x0 + 1, y1 - y0 + 1))
            for (x, y), c in px.items():
                t.putpixel((x - x0, y - y0), c)
            tiles.append(('held_%s_%d' % (name, a), t, -x0, -y0))
    W, x, y, row, frames = 256, 1, 1, 0, {}
    pos = []
    for n, t, ax, ay in sorted(tiles, key=lambda q: -q[1].height):
        if x + t.width + 1 > W:
            x, y, row = 1, y + row + 1, 0
        pos.append((t, x, y)); frames[n] = dict(x=x, y=y, w=t.width, h=t.height, ax=ax, ay=ay)
        x += t.width + 1; row = max(row, t.height)
    H = y + row + 1
    sheet = Image.new('RGBA', (W, H))
    for t, px, py in pos:
        sheet.paste(t, (px, py))
    sheet.save(out + '/held.png', optimize=True)
    v = hashlib.md5(open(out + '/held.png', 'rb').read()).hexdigest()[:6]   # 图变了地址跟着变，浏览器不会拿旧图
    json.dump(dict(image='held.png?' + v, size=[W, H], frames={n: frames[n] for n, *_ in tiles}), open(out + '/held.json', 'w'), separators=(',', ':'))
    print('held', W, H, len(frames))


if __name__ == '__main__':
    main(sys.argv[1])
