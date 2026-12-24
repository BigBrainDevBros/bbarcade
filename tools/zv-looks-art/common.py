"""十个镇的画共用的东西：颜色、树冠、树干、石头、水、影子。
   画法和 props.png 一套：左上打光，三四个色阶、边界利落，外头一圈 #2B2228 的描边，脚底一道半透明的扁影子。"""
import json, math, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..'); GAME = os.path.join(ROOT, 'games', 'zhapiville')
sys.path.insert(0, os.path.join(HERE, '..', 'zv-gift-art'))
from px import *
INK = OUT; SH = (43, 34, 40, 89)
WOOD = ['#E8B988', '#D29A68', '#B07A4F', '#7E5131', '#4A3020']
DARKWOOD = ['#B98A62', '#966747', '#74492F', '#543322', '#3A2418']
STONE = ['#F1ECE2', '#DCD6CC', '#C4BAAD', '#9C8F82', '#7A6E66']
SLATE = ['#E6ECF0', '#C9D2DA', '#A9B4C0', '#7F8C9B', '#5D6879']
CREAM = ['#FFF4DF', '#F1DDB9', '#E0C08E', '#C49A66']
REDS = ['#F27C6E', '#D9483B', '#A8352E', '#7C2A26']
TILE_B = ['#8D97A8', '#667085', '#4C5468', '#3A3F4B']
SNOW = ['#F7FBFF', '#D9E6F2', '#B9CCDE']
# 主题的数只写一份：从游戏的 data/looks.js 里读
LOOKS = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', "import('file://%s').then(m=>console.log(JSON.stringify(m.LOOKS)))" % os.path.abspath(os.path.join(GAME, 'src/data/looks.js'))]))
BASE = dict(water='#8CCBEE', sand='#E8D7B0', dirt='#D8B98A', grass='#7CC576', forest='#4D9070', paving='#DCD6CC')
lin = lambda v: (v / 255 / 12.92) if v <= 10.3 else ((v / 255 + .055) / 1.055) ** 2.4
srgb = lambda v: int(round(255 * (12.92 * v if v <= .0031308 else 1.055 * max(0, min(1, v)) ** (1 / 2.4) - .055)))
hx = lambda c: '#%02X%02X%02X' % tuple(c[:3])
def tone(k, kind):
    """这个镇的这种地面，每个颜色要乘多少（线性空间；和游戏里 looks.js 的 toneOf 一样算）"""
    a = rgb(BASE[kind]); b = rgb(LOOKS[k]['ground'].get(kind, BASE[kind])); return [lin(b[i]) / lin(a[i]) for i in range(3)]
def toned(c, k, kind='grass', f=1.0):
    t = tone(k, kind); q = rgb(c); return hx([srgb(min(1, lin(q[i]) * (1 + (t[i] - 1) * f))) for i in range(3)])
def ground(k):
    """草地的四个色（草尖亮、底、暗、边）：石坎、台地顶上那层草要和脚下的地接得上"""
    return [toned(c, k) for c in ('#8FD07A', '#7CC576', '#6DB868', '#3E8948')]
def mix(a, b, f): a = rgb(a); b = rgb(b); return hx([int(round(a[i] + (b[i] - a[i]) * f)) for i in range(3)])
def h2(x, y, s=0):
    h = (int(x) * 374761393 + int(y) * 668265263 + s * 1442695041) & 0xffffffff; h ^= h >> 13; h = (h * 1274126177) & 0xffffffff; h ^= h >> 16; return h / 4294967296

def framed(p, pad=1):
    """四周各留一格再描边：形状贴着画布边的时候描边才不会断"""
    q = Px(p.w + pad * 2, p.h + pad * 2); q.im.paste(p.im, (pad, pad)); q.p = q.im.load(); return q
def finish(p, ax, foot, shadow=None, cap=0, trim=True):
    """描边 → 垫影子 → 裁白边 → 锚点。ax 是锚点在 p 里的第几列；底边就是脚底。shadow 是影子的半宽。"""
    q = framed(p).outline(INK); ax += 1; b = q.im.getbbox(); base = b[3] - 1
    o = Px(q.w + 24, q.h + 4); ox = 12
    if shadow:
        for dy, f in ((-1, 1.0), (0, 1.0), (1, .82), (2, .45)):
            for x in range(int(ax - shadow * f), int(ax + shadow * f) + 1): o.set(ox + x + (1 if dy > 0 else 0), base + dy, SH)
    o.im.alpha_composite(q.im, (ox, 0)); o.p = o.im.load()
    b2 = o.im.getbbox(); r = Px(b2[2] - b2[0], b2[3] - b2[1]); r.im.paste(o.im.crop(b2), (0, 0)); r.p = r.im.load()
    m = dict(ax=ox + ax - b2[0], ay=base - b2[1])
    if foot: m['foot'] = foot
    if cap: m['cap'] = cap
    return r, m

def canopy(p, blobs, ramp, seed=0, rough=.10, hl=.62, marks=.03):
    """一团团叶子叠起来的树冠。blobs 从后到前：(cx, cy, rx, ry)。ramp：亮、底、暗、最暗。
       每一团自己有亮面（左上）和暗面（右下），边上不圆不方，看得出是叶子"""
    for i, (cx, cy, rx, ry) in enumerate(blobs):
        def f(x, y):
            u = (x - cx) / rx; v = (y - cy) / ry; a = math.atan2(v, u)
            wob = 1 + rough * (math.sin(a * 5 + seed + i) * .5 + math.sin(a * 9 + seed * 2 + i * 3) * .5); d = math.hypot(u, v) / wob
            if d > 1: return None
            l = -(u * .62 + v * .78); g = h2(int(x) // 2, int(y) // 2, seed + 7) * .22 - .11
            if l + g > hl and d > .34: return ramp[0]
            if l + g < -.36: return ramp[3] if l + g < -.80 and d > .5 else ramp[2]
            if h2(x, y, seed) < marks: return ramp[2] if l < .2 else ramp[0]
            return ramp[1]
        p.fill(f, (cx - rx * 1.2 - 1, cy - ry * 1.2 - 1, cx + rx * 1.2 + 1, cy + ry * 1.2 + 1))
def trunk(p, x, y0, y1, w, ramp=WOOD, flare=2, lean=0):
    """树干：左亮右暗，底下往外撇一点。x 是中线"""
    for y in range(int(y0), int(y1)):
        k = (y - y0) / max(1, y1 - y0); e = max(0, flare - (y1 - 1 - y)) ; cx = x + lean * (1 - k)
        for i in range(-e, w + e):
            t = i / max(1, w - 1); p.set(round(cx - w / 2 + i), y, ramp[1] if t < .2 else ramp[3] if t > .62 else ramp[2])
    for y in range(int(y0) + 3, int(y1) - 1, 5): p.set(round(x - w / 2 + 1), y, ramp[3])
def boulder(p, cx, by, w, h, ramp=STONE, seed=0, moss=None):
    """一块石头：平底、圆顶，左上亮；moss 顶上长一层青苔"""
    def f(x, y):
        v = (by - y) / h; 
        if v < 0 or v > 1: return None
        half = w / 2 * (1 - max(0, v - .35) ** 2 * 1.9) * (1 + .05 * math.sin(y * 1.7 + seed)); u = (x - cx) / half
        if abs(u) > 1: return None
        l = -u * .7 + v * .9
        if moss and v > .74 + .1 * math.sin(x * .9 + seed): return moss[0] if u < 0 else moss[1]
        return ramp[0] if l > 1.12 else ramp[1] if l > .62 else ramp[2] if l > .12 else ramp[3]
    p.fill(f, (cx - w / 2 - 2, by - h, cx + w / 2 + 2, by))
    p.set(cx + w * .1, by - h * .45, ramp[3]); p.set(cx + w * .1 + 1, by - h * .45 + 1, ramp[3])
def recolor(im, table):
    q = im.copy(); d = q.load(); t = {rgb(a)[:3]: rgb(b)[:3] for a, b in table.items()}
    for y in range(q.height):
        for x in range(q.width):
            c = d[x, y]
            if c[3] and c[:3] in t: d[x, y] = t[c[:3]] + (c[3],)
    return q
class Sheet:
    def __init__(s, name): s.im = Image.open(os.path.join(GAME, 'assets', name + '.png')).convert('RGBA'); s.f = json.load(open(os.path.join(GAME, 'assets', name + '.json')))['frames']
    def get(s, n):
        f = s.f[n]; p = Px(f['w'], f['h']); p.im.paste(s.im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])), (0, 0)); p.p = p.im.load()
        return p, {k: v for k, v in f.items() if k not in 'xywh'}
PROPS = Sheet('props')
