"""八种小动物的画。正面写左半边再镜像，侧面整张写（朝右），背面从正面去掉脸得来。
   大写字母是一种料子（亮、本色、暗三档，暗边自动加在右边和底下），小写是同一种料子的暗色；
   E 眼睛 i 耳朵里 p 腮红 n 鼻子 N 黑鼻头 H 主色的高光 M 嘴 t 舌头。描边最后自动加。"""
from px import Px, OUT
W, H, GX, GY = 26, 28, 13, 25          # 画布大小；脚底中线在哪儿

FRONT = {
'cat': '''
.A.....
.AA....
.AiA...
.AiAAAX
AAAAAAX
AHHAAAA
AHAAAAA
AAEAAAA
AAEAAWn
ApAAWWW
.AAAAWW
...aaaa
..AAAWW
..AAAWW''',
'dog': '''
...AAAA
.BBAAAA
BBBHHAW
BBBHAAW
BBBAAAW
BBAEAAW
BBAEAWW
BBApWWN
.BAAWWW
...AWWt
...rrrr
..AAAWW
..AAAWW''',
'duck': '''
.....C.
...CCCC
..CHHCC
..CHCCC
.CCCCCC
.CCECCC
.CCECKK
.CpCKKK
..CCCkk
...cccc
.XAAAWW
XXAAAWW
XxAAWWW
..AAAWW''',
'rabbit': '''
..AA...
..AiA..
..AiA..
..AiA..
..AiAA.
..AAAAA
.AHHAAA
.AHAAAA
AAAAAAA
AAEAAAA
AAEAAAn
ApAAAWW
.AAAAWW
...aaaa
..AAAWW
..AAAWW''',
'slime': '''
.....AA
...AAAA
..AHHAA
.AHHAAA
.AHAAAA
AAAAAAA
AAEAAAA
AAEAAAM
ApAAAAA
AAAAAAA
.AAAAAA''',
'fox': '''
X......
XX.....
AiA....
AiiA...
AAAAAAA
AAHHAAA
AAHAAAA
AAAAAAA
AAEAAAA
WWEAAAW
WWWWAWW
.WWWWWN
...WWWW
...aaaa
..AAWWW
..AAAWW''',
'deer': '''
..T....
T.T....
.TT....
..TAAAA
...AAAA
BBAAHAA
BiiHHAA
.BBHAAA
..AAAAA
..AEAAA
.AAEAAA
.ApAAWN
..AAWWW
...WWWW
...aaaa
..YAAWW
..AAAWW
..AYAWW''',
'dragon': '''
.T.....
.TT....
..TAAAX
..AAAAX
.AHHAAA
.AHAAAA
AAAAAAA
AAEAAAA
AAEAAAA
ApAAWWW
.AAWWMW
...WWWW
V..aaaa
VVAAWWW
VVAAwww
.vAAWWW''',
}
SIDE = {
'cat': '''
...........A...A..
...........AA.AiA.
...........AAAAAA.
.T........AAXAAAAA
TT........AHHAAAAA
T.........AHAAAEAA
T.........AAAAAEAn
TT........AAAApAWW
.TTAAAAAAAaAAAAWW.
..AXAXAXAAAaaaaa..
..AXAXAXAAAAWW....
..AAAAAAAAAAWW....
...AAAWWWWAAA.....''',
'dog': '''
...........AAAA...
..........AAAAAA..
.T.......BBHHAAAA.
TT.......BBBAAAAA.
T........BBBAAEAA.
T........BBBAAEWWN
TT.......BBBApWWWW
.TAAAAAAABBAAWWWt.
..AAAAAAAAarrrr...
..AAAAAAAAAWWW....
..AAAAAAAAAAWW....
...AAAWWWWAAA.....''',
'duck': '''
.........C........
........CCCCC.....
.......CHHCCCC....
.......CHCCCCC....
.......CCCCECC....
.......CCCCECKKK..
.......CCCpCKKKKK.
.T.....CCCCCCkk...
TTT.....ccccc.....
TTAAAAAAAAAAA.....
.AAXXXXXXAAAWW....
..AXXXXXAAAAWW....
..AAxxxAAAAWWW....
...AAAAAAAWWW.....''',
'rabbit': '''
........AA........
.......AAiA.......
.......AAiA.......
.......AAAiA......
........AAAiAA....
.........AAAAAA...
.........AHHAAAA..
.........AHAAAAA..
.........AAAAEAA..
.........AAAAEAAA.
...AAAA..AAApAWn..
..AAAAAAAaAAAWW...
WWAAAAAAAAaaaa....
WWAAAAAAAAAWW.....
.WAAAaAAAAAWW.....
..AAAAaAAAAA......''',
'fox': '''
..........X...X...
..........XX.AXX..
..........AAAAiA..
..AAA.....AAAAAA..
.AAAAA...AAHHAAAA.
.AAAAA...AAHAAEAA.
.WAAAA...AAAAAEAAA
.WWAAAA..WWWWWWWWN
..WWAAAAAaWWWWWWW.
...WAAAAAAaWWWW...
.....AAAAAAWWW....
.....AAAAAAAWW....
......AAWWWAA.....''',
'deer': '''
...........T......
..........TT.T....
...........TTT....
........BB..AA....
........BBBAAAA...
.........BAAHHAA..
..........AAHAAA..
..........AAAAEAA.
..........AAAAEAAN
..........AAApWWW.
WW.........AAWWW..
WWAAAAAAAAaaaa....
.AAAYAAYAAAAW.....
.AAYAAYAAYAAW.....
..AAAYAAYAAAW.....
...AAWWWWAAA......''',
'dragon': '''
.........T.T......
.........TTTT.....
.........TAAAAA...
.........AAAAAAA..
........XAHHAAAA..
........XAHAAEAA..
....V....AAAAEAAAA
...VV...XAAApAWWMW
..VVVV..XAAAAWWWW.
..VVVVV...AAAAW...
T..vVVAAAAaaaa....
TT..vAAAAAAWWW....
.TTAAAAAAAAwww....
..TAAAAAAAAWWW....
...TAAAAAAAwww....''',
}
# 腿：正面 [左腿在第几列, 几列宽, 多长, 料子]；侧面 [后腿两条, 前腿两条, 宽, 长, 料子]
LEGS = {
'cat': ([3, 2, 2, 'A'], [3, 5, 9, 11, 2, 2, 'A']), 'dog': ([3, 2, 2, 'W'], [3, 5, 9, 11, 2, 2, 'W']),
'duck': ([3, 2, 1, 'K'], [6, None, 9, None, 2, 2, 'K']), 'rabbit': ([3, 2, 1, 'W'], [3, None, 9, 10, 2, 1, 'W']),
'slime': None, 'fox': ([3, 2, 2, 'X'], [5, 7, 10, 12, 2, 2, 'X']),
'deer': ([3, 2, 2, 'AB'], [3, 5, 9, 11, 1, 3, 'AAB']), 'dragon': ([3, 2, 1, 'A'], [5, 7, 10, 12, 2, 1, 'A']),
}
# 尾巴（正面坐着时从右边露出来、背面在中间）：从画布左上角算不方便，这里用 (相对中线的列, 从脚底往上的行, 料子)
TAIL_SIT = {
'cat': [(5, 0), (6, 0), (7, 0), (7, 1), (8, 1), (8, 2), (8, 3), (7, 4)], 'dog': [(5, 1), (6, 1), (6, 2), (7, 2), (7, 3), (7, 4), (6, 5)],
'fox': [(5, 0, 'A'), (6, 0, 'A'), (7, 0, 'A'), (5, 1, 'A'), (6, 1, 'A'), (7, 1, 'A'), (8, 1, 'A'), (6, 2, 'A'), (7, 2, 'A'), (8, 2, 'A'), (9, 2, 'A'), (7, 3, 'A'), (8, 3, 'A'), (9, 3, 'A'), (7, 4, 'A'), (8, 4, 'W'), (9, 4, 'W'), (8, 5, 'W'), (9, 5, 'W'), (8, 6, 'W')],
'dragon': [(5, 0), (6, 0), (7, 0), (8, 0), (8, 1), (9, 1), (9, 2, 'X')], 'deer': [], 'rabbit': [], 'duck': [], 'slime': [],
}
TAIL_BACK = {
'cat': [(-1, 2), (0, 2), (-1, 3), (0, 3), (-1, 4), (0, 4), (-1, 5), (0, 5), (-1, 6, 'X'), (0, 6, 'X'), (0, 7, 'X'), (1, 7, 'X')], 'dog': [(-1, 3, 'A'), (0, 3, 'A'), (-1, 4, 'A'), (0, 4, 'A'), (0, 5, 'A'), (1, 5, 'A'), (0, 6, 'W'), (1, 6, 'W')],
'duck': [(-1, 1), (0, 1), (-1, 2), (0, 2), (-1, 3), (0, 3), (-2, 2), (1, 2), (-2, 1), (1, 1)], 'rabbit': [(-1, 2, 'W'), (0, 2, 'W'), (-2, 2, 'W'), (1, 2, 'W'), (-1, 3, 'W'), (0, 3, 'W'), (-1, 1, 'W'), (0, 1, 'W')],
'fox': [(x, y, 'W' if y > 6 else 'A') for y, xs in enumerate([(), (), (-1, 0), (-2, -1, 0, 1), (-2, -1, 0, 1), (-2, -1, 0, 1, 2), (-1, 0, 1, 2), (0, 1, 2), (0, 1)]) for x in xs],
'deer': [(-1, 5, 'W'), (0, 5, 'W'), (-1, 6, 'W'), (0, 6, 'W'), (-1, 4, 'W'), (0, 4, 'W')], 'dragon': [(-1, 1), (0, 1), (-1, 2, 'X'), (0, 2, 'X'), (-1, 3), (0, 3), (-1, 4, 'X'), (0, 4, 'X'), (-2, 0), (-3, 0), (1, 0)], 'slime': [],
}

def ramp(l, m, d): return (l, m, d)
CREAM = ramp('#FFFFFF', '#FFF4DF', '#E3CDA8'); WHITE = ramp('#FFFFFF', '#FFFFFF', '#CFD6E4'); GOLD = ramp('#FFF1A8', '#F5CB52', '#C48E3C')
BEAK = ramp('#FFC46B', '#F0A04B', '#C46F2A'); LEAF = ramp('#A9E08A', '#7CC36A', '#4A9150')
PINK, NOSE = '#F2A0A0', '#E5677D'
def pal(A, W=CREAM, X=None, B=None, K=BEAK, T=None, V=None, C=None, Y=None, i='#F2A0A0', p=PINK, n=NOSE, r='#D9483B', E=OUT, M='#7A3B3B'):
    return dict(A=A, W=W, X=X or A, B=B or A, K=K, T=T or A, V=V or A, C=C or A, Y=Y or W, S=LEAF, i=i, p=p, n=n, r=r, E=E, M=M, t='#F2798A', N=OUT)
ORANGE = ramp('#FFC98A', '#F2A04E', '#C9712C'); GREY = ramp('#C9D1DC', '#A3AEBD', '#75808F'); NIGHT = ramp('#6C6A92', '#4A4870', '#34324F')
PALS = {
'cat': [pal(ORANGE, X=ramp('#D9803A', '#CE7430', '#A9561F')), pal(GREY, W=WHITE, X=ramp('#7B8797', '#75808F', '#5A6472')), pal(ramp('#8583B8', '#565488', '#3B395F'), W=ramp('#E6E0FA', '#C3BAE8', '#958BC2'), X=GOLD, i='#F5CB52', p='#D77FA8', n='#F2798A', E='#FFE28A')],
'dog': [pal(ramp('#FFE9C4', '#F6D49B', '#D0A263'), B=ramp('#B98352', '#9C6538', '#744525')), pal(ramp('#D29A68', '#B97D4B', '#8C5630'), W=WHITE, B=ramp('#6E4B36', '#573829', '#3F271D'), r='#57A0D3'), pal(ramp('#E6F5FF', '#BFE3F7', '#86B6D9'), W=WHITE, B=ramp('#7FB4E0', '#5C93C9', '#3F6FA3'), r='#F5CB52')],
'duck': [pal(ramp('#FFF1A8', '#FBD95B', '#DDA63A'), W=ramp('#FFF9DC', '#FFF1A8', '#E8C560'), X=ramp('#FBD95B', '#F0BE42', '#C98F2C')),
         pal(ramp('#C99C72', '#A97B52', '#7E5638'), W=ramp('#F6E7C6', '#E3CDA8', '#BFA67E'), X=ramp('#D8DEE8', '#B9C3D0', '#8793A3'), C=ramp('#5FBF86', '#3E9A68', '#2A6F4C'), T=WHITE, K=ramp('#FFE28A', '#F5CB52', '#C48E3C')),
         pal(ramp('#FFE3EA', '#F9B9C9', '#DE8AA3'), W=WHITE, X=ramp('#F9A0B8', '#EE86A2', '#C9627F'), K=GOLD, p='#F2798A')],
'rabbit': [pal(ramp('#FFFFFF', '#FFF8EC', '#DDCDBE'), W=ramp('#FFFFFF', '#FFFFFF', '#EADFD2')), pal(ramp('#D9A777', '#C08A58', '#93623A')), pal(ramp('#F3E6FF', '#D9C2F5', '#A98BD1'), W=WHITE, i='#F5CB52', n='#F5CB52', p='#EE9AC0')],
'slime': [pal(ramp('#E4F7FF', '#8ED3F0', '#58A3D1'), p='#F2A0B8'), pal(ramp('#FFE6EE', '#F7A8BF', '#D5748F'), p='#EE6E8C'), pal(ramp('#FFFBE0', '#F9D45F', '#D29A35'), p='#F2A04E')],
'fox': [pal(ramp('#FFB877', '#EE8A3C', '#BF5F22'), X=ramp('#7E5131', '#5B3826', '#40271D')), pal(ramp('#FFFFFF', '#F1F4FA', '#BFC9DA'), W=WHITE, X=ramp('#9FB0C8', '#7F90AA', '#5F6E87'), p='#F2B4B4'), pal(ramp('#8FE3E0', '#4FB9C4', '#2F8398'), W=ramp('#FFFFFF', '#E6FBF7', '#A9DDD9'), X=ramp('#5B5CA8', '#45468A', '#323263'), i='#F5CB52', p='#8FF0DC')],
'deer': [pal(ramp('#E3AD78', '#CB8B53', '#9C6235'), B=ramp('#A06A42', '#85522F', '#613A22'), T=ramp('#E8D7B0', '#D2B684', '#A58755')), pal(ramp('#B4A08E', '#94806F', '#6C5B4E'), W=ramp('#FFFFFF', '#EFE7DC', '#C7B9A8'), B=ramp('#6D5A4C', '#574639', '#3F3229'), T=ramp('#E8D7B0', '#D2B684', '#A58755')), pal(ramp('#FFFFFF', '#FFF3D6', '#E0C48C'), W=WHITE, B=GOLD, T=GOLD, Y=GOLD, i='#F5CB52')],
'dragon': [pal(ramp('#A9E08A', '#6DBB5E', '#40874A'), X=ramp('#F7A65A', '#F0A04B', '#C46F2A'), V=ramp('#FFC46B', '#F0A04B', '#C46F2A'), T=ramp('#FFF4DF', '#F6E7C6', '#BFA67E')), pal(ramp('#F58A72', '#DC5243', '#A33131'), X=ramp('#FFE28A', '#F5CB52', '#C48E3C'), V=ramp('#FFD36B', '#F0A04B', '#C46F2A'), T=ramp('#FFF4DF', '#F6E7C6', '#BFA67E')), pal(ramp('#C9A8F0', '#9A74CF', '#6A4B9C'), W=ramp('#FFFBE0', '#FFE79A', '#D9AE4A'), X=GOLD, V=ramp('#C9F0FF', '#8CCBEE', '#57A0D3'), T=GOLD)],
}
ORDER = ['cat', 'dog', 'duck', 'rabbit', 'slime', 'fox', 'deer', 'dragon']
FACE = 'EpnNMtkH'

class G:
    """一格一个字母的草稿"""
    def __init__(s): s.c = {}
    def put(s, rows, x0, y0):
        for y, r in enumerate(rows):
            for x, ch in enumerate(r):
                if ch != '.': s.c[(x0 + x, y0 + y)] = ch
    def bake(s, P):
        o = Px(W, H); c = s.c
        for (x, y), ch in c.items():
            if ch == 'H': col = P['A'][0] if not s.duck else P['C'][0]
            elif ch.isupper() and isinstance(P.get(ch), tuple):
                edge = (x + 1, y) not in c or ((x, y + 1) not in c and (x + 1, y + 1) not in c)
                col = P[ch][2 if edge else 1]
            elif ch.islower() and ch.upper() in P and isinstance(P[ch.upper()], tuple) and ch not in 'inprt': col = P[ch.upper()][2]
            else: col = P[ch]
            o.set(x, y, col)
        return o
rows = lambda s: s.strip('\n').split('\n')
mirror = lambda rs: [r + r[::-1] for r in rs]

def front(id, back=False, phase=0, sit=False, shut=False):
    g = G(); g.duck = id == 'duck'; R = rows(FRONT[id]); L = LEGS[id]; n = len(R)
    if id == 'slime' and phase: R = R[:4] + R[5:] if phase == 1 else R[:4] + [R[4]] + R[4:]
    n = len(R); legs = 0 if sit or not L else L[0][2]; top = GY - legs - n + 1
    if L and not sit:
        x, w, ln, m = L[0]
        for k, X in enumerate((x, 14 - x - w)):
            l = ln - (1 if (phase == 1 and k == 0) or (phase == 2 and k == 1) else 0)
            for yy in range(l):
                for xx in range(w): g.c[(GX - 7 + X + xx, GY - ln + 1 + yy)] = m[min(yy + ln - l, len(m) - 1)]
    if sit and not back:
        for t in TAIL_SIT[id]: g.c[(GX + t[0] - 1, GY - t[1])] = t[2] if len(t) > 2 else 'T'
    M = mirror(R)
    if back:
        neck = next((i for i, r in enumerate(R) if 'aaa' in r or 'ccc' in r or 'rrr' in r), n)
        base = 'C' if id == 'duck' else 'A'
        out = []
        for i, r in enumerate(M):
            q = ''
            for ch in r:
                if ch == 'i': ch = base
                elif i < neck and ch in 'EpnNMtkKW': ch = base
                elif i > neck and ch in 'Ww': ch = 'A'
                q += ch
            out.append(q)
        M = out
        if id in ('fox', 'dog'): pass
    g.put(M, GX - 7, top)
    if True:   # 高光只留左边（光从左上来），右边的还原
        for i, r in enumerate(M):
            for x in range(7, 14):
                if r[x] == 'H': g.c[(GX - 7 + x, top + i)] = 'C' if id == 'duck' else 'A'
        if shut:
            es = [k for k, ch in g.c.items() if ch == 'E']; base = 'C' if id == 'duck' else 'A'
            for k in es: g.c[k] = base
            for (x, y) in es:
                if (x, y + 1) in es:
                    for q in (((x - 1, y), (x, y + 1), (x + 1, y)) if shut == 'nap' else ((x - 1, y + 1), (x, y), (x + 1, y + 1))): g.c[q] = 'E'
        if sit and L and not back:
            m = L[0][3][-1]
            for X in (4, 8):
                for xx in range(2): g.c[(GX - 7 + X + xx, GY)] = m
    if back:
        cells = {(GX + t[0], GY - t[1] - (1 if id == 'duck' else 0)): t[2] if len(t) > 2 else 'T' for t in TAIL_BACK[id]}
        for (x, y) in cells:
            for q in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if q not in cells and q in g.c: g.c[q] = 'a'
        g.c.update(cells)
    if id == 'slime': sprout(g, top, 0)
    return g

def sprout(g, top, dx):
    """头顶一根小芽，两片叶子"""
    for x, y, ch in ((0, -1, 's'), (0, -2, 's'), (1, -3, 'S'), (2, -3, 'S'), (3, -3, 'S'), (2, -2, 's'), (-1, -3, 'S'), (-2, -3, 'S'), (-3, -3, 'S'), (-2, -2, 's'), (1, -2, 's'), (-1, -2, 's')): g.c[(GX + dx + x - 1, top + y)] = ch

def side(id, phase=0):
    if id == 'slime':
        g = front(id, phase=phase); c = {}
        for (x, y), ch in g.c.items(): c[(x, y)] = 'A' if ch in 'EpM' else ch
        for (x, y), ch in g.c.items():
            if ch in 'EpM': c[(x + 3 if x < GX - 1 else x + (2 if ch == 'M' else 0), y)] = ch
        g.c = c; return g
    g = G(); g.duck = id == 'duck'; R = rows(SIDE[id]); b1, b2, f1, f2, w, ln, m = LEGS[id][1]; n = len(R); top = GY - ln - n + 1
    x0 = GX - 9; d = {0: (0, 0), 1: (-1, 1), 2: (1, -1)}[phase]
    def leg(x, dx, dark, up):
        if x is None: return
        for yy in range(ln - up):
            sx = dx if yy >= ln // 2 else 0
            q = m[min(yy + up, len(m) - 1)]
            for xx in range(w): g.c[(x0 + x + xx + sx, GY - ln + 1 + yy)] = q.lower() if dark else q
    solo = b2 is None
    leg(b2 if not solo else None, d[1], True, 1 if phase == 2 else 0); leg(f2, d[0], True, 1 if phase == 1 else 0)
    leg(b1, d[0], False, 1 if phase == 1 else 0); leg(f1, d[1], solo, 1 if phase == 2 else 0)
    g.put(R, x0, top - (0))
    return g

def frame(id, c, g):
    o = g.bake(PALS[id][c]); o.outline(); return o
def all_frames(id, c):
    f = lambda g: frame(id, c, g)
    return {'d0': f(front(id)), 'd1': f(front(id, phase=1)), 'd2': f(front(id, phase=2)), 'u0': f(front(id, True)), 'u1': f(front(id, True, 1)), 'u2': f(front(id, True, 2)),
            's0': f(side(id)), 's1': f(side(id, 1)), 's2': f(side(id, 2)), 'sit': f(front(id, sit=True)), 'nap': f(front(id, sit=True, shut='nap')), 'joy': f(front(id, shut='joy'))}
