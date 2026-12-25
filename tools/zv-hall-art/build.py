"""小镇管理那一套图：python3 tools/zv-hall-art/build.py [小样文件夹] → assets/hall.png + hall.json
   大图上用的（一格 = 2 像素）：每种样子的小房子 h<样子><皮>、两户连着的 d<样子><皮>、小树 t<样子>_0..2、铺子、摆件的小样 m_<摆件>、图钉。
   卡片里用的：街景 look_<样子>、三种排法 lay_<排法>、栅栏和门 yard_<栅栏>_<open|shut>（front_ 是没有底的一整排）、摆件 deco_<摆件>、页签和小图标 ic_*、数房子的 pip_*。
   房顶的颜色和 zv-looks-art/parts.py 的 ROOF、TINT 同一套，所以图上的房子和街上那间认得出是同一间。左上来光、1 像素墨线。"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-story-art'))
from common import *
V = 'v=ha2'
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
GOLD = ['#FFF6C2', '#FFDD63', '#F5B02E', '#CC7F1E', '#8E5218']
RED = ['#F27C6E', '#D9483B', '#A8352E', '#7C2A26']
LEAF = ['#A6DB6E', '#6FB653', '#48914A', '#2F6B40']
ST = ['#F1ECE2', '#DCD6CC', '#C4BAAD', '#9C8F82', '#7A6E66']
BLU = ['#E3F6FF', '#A9DDF5', '#6FB8E4', '#3F86BE']
CR = ['#FFF4DF', '#F1DDB9', '#E0C08E', '#C49A66']
IDS = ['willow', 'maple', 'stone', 'apricot', 'mist', 'egret', 'bamboo', 'peach', 'lake', 'pine']
GROUND = [('#97CB5C', '#D9BE8C', '#84D3DC'), ('#CDB05A', '#CF9F78', '#7FC0DA'), ('#7DB48F', '#CDBBA0', '#7DBBD6'), ('#AFD27E', '#E6C3A4', '#9AD6EE'), ('#7ACBAE', '#C4BEA4', '#90DADA'), ('#B0BC6C', '#D6BE8E', '#86C2C0'), ('#74B34E', '#C6AC74', '#7CC8B4'), ('#BECB5E', '#DDA886', '#86D2D0'), ('#72C6A0', '#E2D3AE', '#6CB2E8'), ('#9CB062', '#C4A06C', '#7FB8D8')]
ROOF = {'a': ['#E5677D', '#D9483B', '#A8352E'], 'b': ['#8CCBEE', '#57A0D3', '#3A73A0'], 'c': ['#7CC576', '#3E8948', '#2F6B3C'], 'd': ['#D29A68', '#B07A4F', '#7E5131'], 'e': ['#B9A3D6', '#8A6FB0', '#6B5190']}
TINT = [('#8FC65A', .30), ('#D9622B', .45), ('#7E8FA0', .62), ('#F2A0A8', .48), ('#5FB8A8', .48), ('#B49A58', .55), ('#8FA04A', .52), ('#E8718F', .46), ('#4F8FD0', .46), ('#9A6240', .50)]
DUO_R = dict(a='b', b='d', c='e', d='a', e='c')
DOOR = dict(a='#8A5A36', b='#3F86BE', c='#8A5A36', d='#C46F2A', e='#6B4E9A')
def roofc(k, h):
    col, f = TINT[k]; b = ROOF[h]; l, m, d = mix(b[0], mix(col, '#FFFFFF', .25), f * .8), mix(b[1], col, f * .8), mix(b[2], mix(col, INK, .28), f * .8)
    return mix(l, '#FFFFFF', .12), m, d
# 每个镇三种树：亮、底、暗；形状 r 圆 f 尖 b 竹 w 垂柳
TREES = [('w', ['#C6E67C', '#93C653', '#5F9A44'], ['#BCE070', '#86BA4C', '#558E40'], 'f', ['#8FD07A', '#5BA85A', '#3E8948']),
    ('r', ['#FF9A5A', '#E4572E', '#B13527'], ['#FFD36B', '#F09A35', '#C9682A'], 'r', ['#FFF09A', '#F2C740', '#CF9430']),
    ('r', ['#9FD0B0', '#66A887', '#3F7C6C'], ['#8FC2A8', '#5A987E', '#386E62'], 'f', ['#7FB58C', '#4F8D72', '#346B5C']),
    ('r', ['#FFFFFF', '#FFD9DE', '#EFA6B4'], ['#FFF4F2', '#FBC6CF', '#DE8FA2'], 'r', ['#C8E68A', '#8FC05E', '#5F9248']),
    ('f', ['#8FDCC4', '#4FA593', '#2F7672'], ['#A5E2CC', '#5FB39E', '#38807A'], 'r', ['#A5E2CC', '#62B8A0', '#3C8A80']),
    ('r', ['#D3D58A', '#9CA452', '#6C7A3A'], ['#C8CE80', '#8C9A4A', '#5E7036'], 'w', ['#D8D690', '#A4A656', '#74783A']),
    ('b', ['#C8E878', '#86BE46', '#4F8A32'], ['#B8DE6C', '#76AE3E', '#457E2E'], 'b', ['#DDEB9E', '#93B850', '#5E8A3C']),
    ('r', ['#FFC9DA', '#F77FA6', '#C9507C'], ['#FFB6CC', '#EE6C98', '#B94470'], 'r', ['#E6EC8A', '#B4C450', '#7E9238']),
    ('r', ['#9FE4C4', '#52B08C', '#2F7C6E'], ['#8CD8B8', '#46A282', '#2A7064'], 'f', ['#7CCFB0', '#3F9C84', '#276C64']),
    ('f', ['#A8C46E', '#6A8E4A', '#456636'], ['#98B862', '#5E8242', '#3C5C32'], 'f', ['#B8CC7C', '#7A9A52', '#50703C'])]

def ell_shadow(p, cx, cy, rx, ry=1.6, a=70):
    c = rgb(INK)[:3]
    for y in range(int(cy - ry - 1), int(cy + ry + 2)):
        for x in range(int(cx - rx - 1), int(cx + rx + 2)):
            if ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1 and not p.on(x, y): p.set(x, y, c + (a,))
def done(p, cx=None, cy=None, rx=0, ry=1.6):
    p.outline(INK)
    if rx: ell_shadow(p, cx, cy, rx, ry)
    return p
G = {'#': INK, 'w': '#FFFFFF', 'c': CR[0], 'C': CR[1], 'n': CR[2], 'N': CR[3], 'r': RED[1], 'R': RED[2], 'h': RED[0], 'y': GOLD[1], 'Y': GOLD[2], 'o': GOLD[3], 'l': GOLD[0], 'g': LEAF[1], 'G': LEAF[2], 'e': LEAF[0], 'E': LEAF[3],
     's': ST[1], 'S': ST[2], 'd': ST[3], 'D': ST[4], 't': ST[0], 'b': BLU[1], 'B': BLU[2], 'u': BLU[3], 'U': BLU[0], 'k': WOOD[1], 'K': WOOD[2], 'x': WOOD[3], 'X': WOOD[4], 'p': '#F29AB0', 'P': '#D8648A', 'v': '#B9A3D6', 'V': '#8A6FB0', 'a': '#F0A04B', 'A': '#C46F2A', 'q': WOOD[0]}
def A(s): return art([r for r in s.strip('\n').split('\n')], G)

# ------------------------------------------------------------------ 大图上的小东西
def house(k, h):
    """15×14：屋顶、烟囱、一扇窗一扇门"""
    L, M, S = roofc(k, h); p = Px(15, 14)
    p.rect(10, 0, 2, 3, ST[2]); p.set(10, 0, ST[0])
    for i, y in enumerate(range(1, 7)):
        a = 3 - i // 2 if i < 5 else 1; b = 15 - a
        for x in range(a, b): p.set(x, y, L if i == 0 or x == a else S if x >= b - 2 - i // 3 else S if i == 3 and (x + i) % 3 == 0 else M)
    p.rect(10, 0, 2, 2, ST[2]); p.set(10, 0, ST[0]); p.set(10, 1, ST[1])
    p.rect(2, 7, 11, 5, CR[0]); p.rect(11, 7, 2, 5, CR[1]); p.rect(2, 7, 11, 1, CR[2])
    p.rect(4, 8, 2, 2, BLU[2]); p.set(4, 8, BLU[0]); p.rect(8, 8, 3, 4, DOOR[h]); p.set(8, 8, mix(DOOR[h], '#FFFFFF', .35)); p.rect(2, 12, 11, 1, ST[3])
    return p.outline(INK)
def duo(k, h):
    """25×14：一条长屋脊，中间一根烟囱，两扇门颜色不一样"""
    L, M, S = roofc(k, h); p = Px(25, 14); r = DUO_R[h]
    for i, y in enumerate(range(1, 7)):
        a = 3 - i // 2 if i < 5 else 1; b = 25 - a
        for x in range(a, b): p.set(x, y, L if i == 0 or x == a else S if x >= b - 2 - i // 3 else S if i == 3 and x % 3 == 0 else M)
    p.rect(11, 0, 3, 2, ST[2]); p.set(11, 0, ST[0]); p.set(11, 1, ST[1])
    p.rect(2, 7, 21, 5, CR[0]); p.rect(13, 7, 10, 5, CR[1]); p.rect(2, 7, 21, 1, CR[2]); p.rect(12, 7, 1, 5, WOOD[2])
    for x, dc in ((3, DOOR[h]), (14, DOOR[r])): pass
    p.rect(4, 8, 2, 2, BLU[2]); p.set(4, 8, BLU[0]); p.rect(7, 8, 3, 4, DOOR[h]); p.set(7, 8, mix(DOOR[h], '#FFFFFF', .35))
    dr = DOOR[r] if DOOR[r] != DOOR[h] else '#3F86BE'
    p.rect(15, 8, 3, 4, dr); p.set(15, 8, mix(dr, '#FFFFFF', .35)); p.rect(19, 8, 2, 2, BLU[2]); p.set(19, 8, BLU[0]); p.rect(2, 12, 21, 1, ST[3])
    return p.outline(INK)
def tree(kind, r):
    if kind == 'r':
        p = Px(10, 11); p.rect(4, 7, 2, 3, WOOD[3]); p.set(4, 8, WOOD[2])
        p.fill(lambda x, y: None if ((x - 5) / 3.9) ** 2 + ((y - 4.6) / 3.7) ** 2 > 1 else r[0] if (x - 5) * .7 + (y - 4.6) < -1.9 else r[2] if (x - 5) * .7 + (y - 4.6) > 1.9 else r[1]); p.set(5, 4, r[0]); p.set(3, 6, r[2])
    elif kind == 'w':
        p = Px(11, 11); p.rect(5, 6, 1, 4, WOOD[3])
        for x, y0, y1 in ((1, 4, 8), (2, 2, 9), (3, 1, 7), (4, 1, 6), (5, 1, 5), (6, 1, 6), (7, 1, 8), (8, 2, 9), (9, 4, 8)):
            for y in range(y0, y1): p.set(x, y, r[0] if y == y0 or (x in (2, 4) and y < 5) else r[2] if x in (6, 9) or y == y1 - 1 else r[1])
    elif kind == 'f':
        p = Px(9, 12); p.rect(4, 9, 1, 2, WOOD[3])
        for y, h in ((1, 0), (2, 1), (3, 1), (4, 2), (5, 1), (6, 2), (7, 3), (8, 3)):
            for x in range(4 - h, 5 + h): p.set(x, y, r[0] if x < 4 and x == 4 - h else r[2] if x > 4 or y in (4, 8) else r[1])
    else:
        p = Px(9, 12)
        for x, y0 in ((2, 3), (4, 1), (6, 2)): p.rect(x, y0, 1, 11 - y0, r[2] if x == 6 else '#A9CC5A'); p.set(x, 7, r[2])
        for x, y in ((1, 3), (3, 1), (5, 1), (3, 4), (5, 4), (7, 3), (1, 6), (7, 6), (5, 7)): p.set(x, y, r[0]); p.set(x, y + 1, r[1])
    return p.outline(mix(r[2], INK, .55))
def shop(roof, dark, sign):
    """铺子：条纹雨棚"""
    p = Px(14, 13); p.rect(2, 7, 10, 4, CR[0]); p.rect(10, 7, 2, 4, CR[1]); p.rect(3, 8, 4, 2, '#5C3A26'); p.rect(3, 10, 4, 1, WOOD[1]); p.rect(8, 8, 2, 3, WOOD[2])
    for x in range(1, 13):
        for y in range(3, 7):
            if y == 6 and x % 4 == 0: continue
            a = (x // 2) % 2; p.set(x, y, (roof if a else CR[0]) if x < 11 else (dark if a else CR[1]))
    p.rect(1, 3, 12, 1, mix(roof, '#FFFFFF', .3)); p.rect(4, 1, 6, 2, WOOD[1]); p.rect(6, 1, 2, 1, sign); return p.outline(INK)
MINI = dict(
 hall=A('''
.......##........
.......#rr#......
.......#rrr#.....
.......#r##......
......####.......
.....#BBuu#......
....#BBBBuu#.....
.###############.
.#BBBBBBBBBBuuu#.
#BBBBBBBBBBBBuuu#
#################
.#ccc#cyyc#cCCC#.
.#cbc#cyyc#cCbC#.
.#cbc#c##c#cCbC#.
.#ccc#KKxK#cCCC#.
.#sssssssssssdd#.
.###############.
'''),
 bell=A('''
....#....
...#a#...
..#aaA#..
.#aaaAA#.
#########
.#k...x#.
.#k#y#x#.
.#kyYox#.
.#k###x#.
.#k...x#.
.#######.
'''),
 well=A('''
...###...
..#aaA#..
.#aaaAA#.
#########
.#k...x#.
.#k#K#x#.
#########
#tsssSSd#
#ssdssSd#
.#######.
'''),
 board=A('''
.###########.
#aaaaaaaaAAA#
#############
.#ccrccbcCC#.
.#cccccccCC#.
.#cbccyccCC#.
.###########.
..#k#...#k#..
..#x#...#x#..
..###...###..
'''),
 tram=A('''
..#####....
.#uBUBu#...
.#BwwwB#...
.#uBwBu#...
..#####....
...#s#.....
...#s######
...#sKKKKx#
...#s######
...#s#..#x#
...###..###
'''),
 bench=A('''
.#######.
#kkkkkkx#
#########
.#x#.#x#.
'''),
 bridge=A('''
########
#kKkKkKx
#kKkKkKx
########
'''),
)
MINI['station'] = shop('#F0A04B', '#C46F2A', GOLD[1]); MINI['seed'] = shop('#5FAE57', '#3E8948', LEAF[0])
# 摆件的小样：站在大图上，也钉在图钉里。宽都在 13 以内
MD = dict(
 flowers=A('''
...........
...r...y...
..rlr.yay..
...rgp.yg..
.w.gplpgwg.
wywg.pg.wyw
.wggggggwg.
#kkkkkkkKx#
.#########.
'''),
 topiary=A('''
...###...
..#egG#..
..#ggG#..
...###...
..#egG#..
.#eggGG#.
.#ggGGE#.
..#####..
..#aaA#..
..#aAA#..
...###...
'''),
 fountain=A('''
.....U.....
...U.U.U...
..U.UbU.U..
....#b#....
.U..#s#..U.
.####s####.
#tBBBBBBBS#
#sbUbBBbBd#
.#sssSSdd#.
..#######..
'''),
 statue=A('''
..#...#..
.#t#.#s#.
.#tsssS#.
.#s#s#S#.
.#tsssS#.
..#ssS#..
.#tssSS#.
.#tssSd#.
.#######.
.#ssSSd#.
#ssssSSd#
#########
'''),
 arbor=A('''
...#######...
.##pgpgegG##.
#pgeGgpGgpGG#
#k#pg...gp#x#
#k#g.....g#x#
#k#.......#x#
#k#########x#
#k#kkkkkKx#x#
#k#########x#
#k##x#.#x##x#
####.....####
'''),
 picnic=A('''
...#######...
..#rcrcrcR#..
.#crcrcrcRC#.
.###########.
...#k#.#x#...
#####k#x#####
#kkk#####kKx#
#############
.#x#.....#x#.
'''),
 swing=A('''
.###########.
#kkkkkkkkKKx#
###########.#
#k#.n...n.#x#
#k#.n...n.#x#
#k#.n...n.#x#
#k#.n...n.#x#
#k#.#####.#x#
#k#.#rrR#.#x#
#k#.#####.#x#
###.......###
'''),
 lantern=A('''
..###..
.#xxX#.
#######
#ylyYo#
#yllYo#
#######
..#x#..
..#x#..
..#x#..
..#x#..
.#xxX#.
.#####.
'''),
 windmill=A('''
.##.....##.
#cc#...#cC#
.#cc#.#cC#.
..#cc#cC#..
...##Y##...
..#cC#cc#..
.#cC#r#cc#.
#cC##R##cC#
.##kKKx##..
..#kK#x#...
..#kK#x#...
..######...
'''),
 chess=A('''
...#######...
..#c#c#c#C#..
..##c#c#c##..
...#######...
.##..#S#..##.
#kx#.#S#.#kx#
####.#S#.####
.##.#sSd#.##.
....#####....
'''),
 birdbath=A('''
...##......
..#hr#.....
.#rhr###...
###r####...
#tUBBBBS#..
.#sssSd#...
..##s##....
...#s#.....
...#S#.....
..#sSd#....
..#####....
'''),
 empty=A('''
.........
..e...e..
.e.g.g.e.
..gwggg..
.gwywgGe.
.g.wgG.g.
..G.G.G..
'''))
def pin_free():
    """空着的家：小木牌上一把金钥匙"""
    return A('''
.#########.
#ccccccccC#
#cyyycccCC#
#cy#yyyyyC#
#cyyycYcYC#
#nnnnnnnnN#
.#########.
....#k#....
....#x#....
....###....
''')
def pin_me():
    """我的家：红旗上一颗心"""
    return A('''
.##........
#yy#######.
.#k#rrrrrR#
.#k#rwrwrR#
.#k#rwwwrR#
.#k#rrwrrR#
.#k#######.
.#k#.......
.#k#.......
.#x#.......
.###.......
''')
def pad(on):
    """公共地上能换的位置：一枚圆牌子，摆件站在上头"""
    p = Px(19, 19); p.ell(9.5, 9.5, 8.5, 8.5, '#FFF4DF' if on == 0 else '#FFE2A8'); p.fill(lambda x, y: '#E8D7B0' if p.on(x, y) and math.hypot(x - 9, y - 8) > 7.4 and y > 9 else p.get(x, y) if p.on(x, y) else None); return p.outline(INK)
def pip(kind):
    if kind == 'free': return A('''
...###...
..#CCC#..
.#CCCCC#.
#CCCCCCC#
.#CCCCC#.
.#CCCCC#.
.#######.
''')
    c = dict(full='hrR', me='lyY', next='UBu')[kind]; p = Px(9, 7); m = {'#': INK, 'a': G[c[0]], 'b': G[c[1]], 'c': G[c[2]], 'w': CR[0], 'W': CR[1], 'd': WOOD[3]}
    return art(['...###...', '..#abb#..', '.#abbbc#.', '#abbbbcc#', '.#wwdWW#.', '.#wwdWW#.', '.#######.'], m)
# ------------------------------------------------------------------ 卡片里的摆件 24×24
def deco_flowers():
    p = Px(24, 24); r = random.Random(5)
    p.fill(lambda x, y: None if ((x - 12) / 10) ** 2 + ((y - 17) / 4.6) ** 2 > 1 or y < 16 else ST[1] if x < 9 else ST[2] if x < 17 else ST[3])
    p.ell(12, 16, 10, 4, ST[0]); p.ell(12, 16, 8.6, 3, WOOD[3])
    for x in (6, 11, 16): p.rect(x, 19, 1, 2, ST[4])
    p.ell(12, 13.6, 8.4, 4.4, LEAF[2], lambda u, v: LEAF[1] if u * .6 + v < -.1 else LEAF[2] if u + v < .8 else LEAF[3])
    for x, y, a, b in ((6, 12, RED[1], GOLD[1]), (10, 10, GOLD[1], GOLD[3]), (14, 12, '#FFFFFF', GOLD[2]), (18, 11, RED[1], GOLD[1]), (9, 14, '#F29AB0', '#FFF4DF'), (16, 15, GOLD[1], GOLD[3]), (12, 15, RED[1], GOLD[1]), (5, 15, '#FFFFFF', GOLD[2]), (14, 8, '#F29AB0', '#FFF4DF'), (19, 14, '#F29AB0', '#FFF4DF')):
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)): p.set(x + dx, y + dy, a)
        p.set(x, y, b); p.set(x, y + 2, LEAF[3]) if p.on(x, y + 2) and p.get(x, y + 2)[:3] in (rgb(LEAF[1])[:3], rgb(LEAF[2])[:3]) else None
    return done(p, 12, 21.5, 11)
def deco_topiary():
    p = Px(24, 24); p.rect(11, 9, 2, 8, WOOD[3]); p.rect(11, 9, 1, 8, WOOD[2])
    sh = lambda u, v: LEAF[0] if u * .7 + v < -.75 else LEAF[1] if u * .7 + v < .15 else LEAF[2] if u * .7 + v < .85 else LEAF[3]
    p.ell(12, 13.2, 5.4, 3.7, LEAF[1], sh); p.ell(12, 5.4, 3.9, 3.9, LEAF[1], sh)
    for x, y in ((10, 6), (13, 4), (9, 13), (14, 12), (12, 15)): p.set(x, y, LEAF[2]); p.set(x - 1, y - 1, LEAF[0])
    p.poly([(7, 17), (17, 17), (15.6, 22), (8.4, 22)], lambda x, y: '#F0A04B' if x < 10 else '#D98235' if x < 14 else '#B5622A'); p.rect(6, 16, 12, 2, '#F0A04B'); p.rect(6, 16, 11, 1, '#FFC98A'); p.rect(15, 17, 3, 1, '#B5622A')
    q = Px(24, 24)                                                   # 两个球各自一圈线，叠着也分得开
    q.ell(12, 13.2, 5.4, 3.7, 1 and LEAF[1], sh); return done(p, 12, 22.5, 8)
def deco_fountain():
    p = Px(24, 24)
    p.fill(lambda x, y: None if ((x - 12) / 10.4) ** 2 + ((y - 17.4) / 4.4) ** 2 > 1 or y < 16.5 else ST[1] if x < 8 else ST[2] if x < 17 else ST[3])
    p.ell(12, 16, 10.4, 3.8, ST[0]); p.ell(12, 16.2, 8.8, 2.8, BLU[2], lambda u, v: BLU[3] if v < -.55 else BLU[1] if (u * 9 + v * 6) % 5 < 1 else BLU[2])
    p.rect(11, 9, 2, 8, ST[1]); p.rect(12, 9, 1, 8, ST[3]); p.ell(12, 9.6, 4.6, 1.8, ST[1]); p.ell(12, 9, 3.8, 1.2, BLU[2]); p.rect(9, 11, 7, 1, ST[3])
    done(p, 12, 21.6, 11)
    for pts in ([(12, 8), (12, 3)], ): p.line(12, 8, 12, 3, BLU[0])
    for s in (-1, 1):
        for x, y in ((1, 3), (2, 3), (3, 4), (4, 6), (4, 7), (1, 5), (2, 6)): p.set(12 + s * x - (s < 0) * 0, y, BLU[0] if x > 1 else BLU[1])
        for x, y in ((6, 11), (6, 12), (7, 14)): p.set(12 + s * x, y, BLU[0])
    p.set(12, 2, '#FFFFFF'); return p
def deco_statue():
    """蹲着的石猫"""
    p = A('''
.......#....#...........
......#t#..#s#..........
......#tt##sS#..........
......#ttssssS#.........
.....#tttssssSS#........
.....#t#sss#sSS#........
.....#t#sss#sSS#........
.....#ttsdssSSd#........
......#ttsssSd#.........
.......#ttsSd#..........
......#tttssSd#...##....
.....#ttttssSSd#.#sd#...
.....#tttsssSSdd#.#d#...
.....#tttsssSSSd##Sd#...
.....#ttsssdsSSdSSd#....
.....#ttssSdsSSddd#.....
.....#ts##sS##Sd##......
....###############.....
....#ttssssssSSSdd#.....
....#sssssssSSSSdd#.....
...#################....
...#ttsssssssSSSSdd#....
...#sSdssSdssSdSSdd#....
...#################....
''')
    ell_shadow(p, 12, 23, 10.5, 1.4); return p
def deco_arbor():
    p = Px(24, 24)
    for x in (3, 18): p.rect(x, 8, 3, 14, WOOD[2]); p.rect(x, 8, 1, 14, WOOD[1]); p.rect(x + 2, 8, 1, 14, WOOD[3])
    q = Px(24, 24)
    q.rect(6, 17, 12, 2, WOOD[1]); q.rect(6, 18, 12, 1, WOOD[2]); q.rect(6, 13, 12, 2, WOOD[1]); q.rect(6, 14, 12, 1, WOOD[2])
    for x in (7, 15): q.rect(x, 19, 2, 3, WOOD[3]); q.rect(x, 15, 1, 2, WOOD[3])
    q.outline(INK); done(p); p2 = Px(24, 24); p2.paste(q, 0, 0); p2.paste(p, 0, 0); p = p2
    f = Px(24, 24); f.fill(lambda x, y: None if not (1.0 >= ((x - 12) / 10.6) ** 2 + ((y - 9) / 7.6) ** 2 >= .30 and y < 9) else LEAF[1] if (x - 12) * .3 + y < 4.4 else LEAF[2] if x < 19 else LEAF[3])
    f.rect(1, 8, 5, 3, LEAF[2]); f.rect(18, 8, 5, 3, LEAF[2]); f.rect(1, 8, 2, 2, LEAF[1]); f.rect(21, 9, 2, 2, LEAF[3]); f.set(2, 11, LEAF[2]); f.set(20, 11, LEAF[3]); f.set(21, 12, LEAF[3])
    for x, y in ((4, 6), (8, 3), (13, 2), (18, 4), (21, 8), (3, 10), (11, 5), (16, 6)):
        for dx, dy in ((0, 0), (1, 0), (0, 1)): f.set(x + dx, y + dy, '#F7A8BE')
        f.set(x, y, '#FFE4EA'); f.set(x + 1, y + 1, '#D8648A')
    f.outline(INK); p.paste(f, 0, 0); ell_shadow(p, 12, 22, 10.5, 1.5); return p
def deco_picnic():
    p = Px(24, 24)
    for x in (2, 17): p.rect(x, 17, 5, 2, WOOD[1]); p.rect(x, 18, 5, 1, WOOD[2]); p.rect(x + 1, 19, 1, 2, WOOD[3]); p.rect(x + 3, 19, 1, 2, WOOD[3])
    p.rect(9, 15, 2, 7, WOOD[2]); p.rect(14, 15, 2, 7, WOOD[3]); done(p)
    q = Px(24, 24)
    for y in range(9, 16):
        a = 6 - (y - 9) * .35 if y < 13 else 4.6
        for x in range(int(a), int(24 - a)):
            c = ((x // 2) + (y // 2)) % 2; q.set(x, y, (RED[1] if c else '#FFFFFF') if y < 13 else (RED[2] if c else CR[1]))
    q.outline(INK); p.paste(q, 0, 0)
    b = A('''
...###....
..#kKx#...
.#kqkKx#..
.#######..
''') ; p.paste(b, 6, 6); j = A('''
.##.
#ll#
#yY#
#yo#
.##.
'''); p.paste(j, 14, 6); ell_shadow(p, 12, 22, 10.5, 1.4); return p
def deco_swing():
    p = Px(24, 24)
    for s, x0 in ((1, 4), (-1, 19)):
        for y in range(4, 22):
            x = x0 - s * (y - 4) * .12; p.rect(round(x), y, 2, 1, WOOD[1] if s > 0 else WOOD[2]); p.set(round(x) + 1, y, WOOD[3])
    p.rect(2, 2, 20, 3, WOOD[2]); p.rect(2, 2, 20, 1, WOOD[0]); p.rect(2, 4, 20, 1, WOOD[3]); done(p, 12, 22, 9.5)
    for x in (8, 15):
        for y in range(5, 15): p.set(x, y, CR[2] if y % 3 else CR[3]); 
    q = Px(24, 24); q.rect(7, 15, 10, 2, RED[1]); q.rect(7, 15, 10, 1, RED[0]); q.rect(14, 16, 3, 1, RED[2]); q.outline(INK); p.paste(q, 0, 0); ell_shadow(p, 12, 21.5, 5, 1); return p
def deco_lantern():
    p = Px(24, 24); p.rect(11, 11, 2, 9, WOOD[3]); p.rect(11, 11, 1, 9, WOOD[2]); p.rect(9, 20, 6, 2, ST[2]); p.rect(9, 20, 3, 1, ST[0]); p.rect(14, 20, 1, 2, ST[3])
    p.poly([(12, 0.5), (17.5, 4), (6.5, 4)], WOOD[3]); p.set(11, 2, WOOD[2]); p.set(10, 3, WOOD[1]); p.set(9, 3, WOOD[2]); p.rect(8, 4, 8, 6, GOLD[1]); p.rect(9, 5, 3, 3, GOLD[0]); p.rect(14, 4, 2, 6, GOLD[2]); p.rect(12, 4, 1, 6, WOOD[2]); p.rect(8, 9, 8, 1, GOLD[3]); p.rect(9, 10, 6, 1, WOOD[3]); done(p, 12, 22, 5.5, 1.3)
    for x, y in ((4, 5), (3, 8), (5, 11), (19, 5), (20, 8), (18, 11)): p.set(x, y, GOLD[1])
    for x, y in ((3, 5), (2, 8), (4, 12), (20, 5), (21, 8), (19, 12)): p.set(x, y, GOLD[1], 150)
    return p
def deco_windmill():
    p = Px(24, 24); p.poly([(9, 9), (15, 9), (17, 22), (7, 22)], lambda x, y: CR[0] if x < 11 else CR[1] if x < 14 else CR[2]); p.poly([(12, 4), (16.5, 9.5), (7.5, 9.5)], lambda x, y: RED[1] if x < 13 else RED[2]); p.rect(11, 17, 3, 5, WOOD[2]); p.rect(11, 17, 1, 5, WOOD[1]); p.rect(8, 21, 2, 1, ST[2]); p.rect(15, 21, 2, 1, ST[3]); p.rect(11, 13, 2, 2, BLU[2]); done(p, 12, 22, 7.5, 1.4)
    q = Px(24, 24)                                                   # 四片帆：一根木梁，一边一块布
    for a in range(4):
        t = a * math.pi / 2 + .62; c, s = math.cos(t), math.sin(t)
        q.fill(lambda x, y: (lambda u, v: WOOD[2] if 0 <= u <= 9.6 and -.6 <= v < .6 else (CR[0] if u < 6.4 else CR[1]) if 3 <= u <= 9.6 and .6 <= v < 3.2 else None)((x + .5 - 12) * c + (y + .5 - 9) * s, -(x + .5 - 12) * s + (y + .5 - 9) * c) or (q.get(x, y) if q.on(x, y) else None))
    q.outline(INK); p.paste(q, 0, 0); p.rect(11, 8, 2, 2, GOLD[2]); p.set(11, 8, GOLD[0]); return p
def deco_chess():
    p = Px(24, 24)
    for x in (1, 18):
        p.rect(x, 14, 5, 2, WOOD[1]); p.rect(x, 15, 5, 1, WOOD[2]); p.rect(x + 1, 16, 1, 4, WOOD[3]); p.rect(x + 3, 16, 1, 4, WOOD[3])
    p.rect(10, 14, 4, 6, ST[1]); p.rect(12, 14, 2, 6, ST[3]); p.rect(8, 20, 8, 2, ST[2]); p.rect(8, 20, 4, 1, ST[0]); done(p, 12, 22, 10, 1.4)
    q = Px(24, 24); q.rect(4, 7, 16, 6, WOOD[0]); q.rect(4, 13, 16, 1, WOOD[3])
    for y in range(3):
        for x in range(7): q.rect(5 + x * 2, 7 + y * 2, 2, 2, '#FFF4DF' if (x + y) % 2 else '#7E5131')
    q.outline(INK); p.paste(q, 0, 0)
    p.paste(A('''
.#.
#w#
#C#
###
'''), 7, 4); p.paste(A('''
###
#x#
#X#
###
'''), 14, 5); return p
def deco_birdbath():
    p = Px(24, 24); p.rect(10, 12, 4, 8, ST[1]); p.rect(10, 12, 1, 8, ST[0]); p.rect(13, 12, 1, 8, ST[3]); p.rect(8, 19, 8, 3, ST[2]); p.rect(8, 19, 5, 1, ST[0]); p.rect(14, 20, 2, 2, ST[3])
    p.fill(lambda x, y: None if ((x - 12) / 8) ** 2 + ((y - 9.4) / 4) ** 2 > 1 or y < 9 else ST[1] if x < 10 else ST[2] if x < 16 else ST[3]); p.ell(12, 9, 8, 2.6, ST[0]); p.ell(12, 9.2, 6.6, 1.7, BLU[2], lambda u, v: BLU[3] if v < -.4 else BLU[1] if u < -.2 and v > .1 else BLU[2]); done(p, 12, 22, 6, 1.3)
    b = A('''
...###..
..#Bu##.
.#Bu#uya
#BuuuB#.
#uBhhc#.
.#####..
'''); p.paste(b, 11, 2); 
    for x, y in ((5, 5), (7, 4), (8, 6)): p.set(x, y, BLU[0])
    return p
def deco_empty():
    """草地：什么也不摆，几丛草和小花"""
    p = Px(24, 24)
    p.fill(lambda x, y: None if ((x - 12) / 10.4) ** 2 + ((y - 15) / 5.6) ** 2 > 1 + .12 * math.sin(x * 1.3) else '#A6DB6E' if y < 11.5 + math.sin(x) * .6 else '#8CCB6E' if y < 17 else '#6FB653')
    for x, y in ((6, 13), (11, 16), (17, 13), (15, 18), (7, 18), (12, 12)): p.set(x, y, LEAF[2]); p.set(x - 1, y - 1, LEAF[1]); p.set(x + 1, y - 1, LEAF[1]); p.set(x, y - 1, LEAF[2])
    for x, y, c in ((9, 14, '#FFFFFF'), (14, 14, '#F7A8BE'), (18, 16, '#FFFFFF'), (5, 16, '#FFDD63')): p.set(x - 1, y, c); p.set(x + 1, y, c); p.set(x, y - 1, c); p.set(x, y + 1, c); p.set(x, y, GOLD[2])
    return p.outline(mix(LEAF[3], INK, .4))
# ------------------------------------------------------------------ 街景 34×22：一眼看出是哪种风景
LW, LH = 34, 22
def bigtree(p, cx, by, r, w=13, h=11, trunk=5, seed=0):
    p.rect(cx - 1, by - trunk, 2, trunk, WOOD[3]); p.set(cx - 1, by - 2, WOOD[2]); cy = by - trunk - h / 2 + 1.5; q = Px(p.w, p.h); rr = random.Random(seed)
    for dx, dy, s in ((0, 0, 1), (-w * .28, h * .16, .62), (w * .28, h * .14, .62), (0, -h * .18, .7)): q.ell(cx + dx, cy + dy, w / 2 * s, h / 2 * s, r[1])
    for y in range(p.h):
        for x in range(p.w):
            if q.on(x, y):
                l = (x + .5 - cx) / w * 1.3 + (y + .5 - cy) / h * 1.6 + (rr.random() - .5) * .42; q.set(x, y, r[0] if l < -.42 else r[2] if l > .42 else r[1])
    q.outline(mix(r[2], INK, .6)); p.paste(q, 0, 0)
def minihouse(p, k, h, x, y): p.paste(house(k, h), x, y)
def vignette(k):
    p = Px(LW, LH); g, dirt, water = GROUND[k]; r = random.Random(k + 3); gl = mix(g, '#FFFFFF', .22); gd = mix(g, INK, .16)
    sky = [('#8FD0F2', '#DDF3F6'), ('#A9D6EE', '#FCEBCB'), ('#A6C6DC', '#E2ECF0'), ('#AEDDF6', '#FFEFEF'), ('#A8D8DC', '#EAF6F0'), ('#BFDCE0', '#F8F0D2'), ('#A8DDE6', '#EEF8DC'), ('#B5DDF2', '#FFE9E4'), ('#7CC2F0', '#DDF2FA'), ('#9CCBEA', '#F0F0DC')][k]; H = 11
    for y in range(LH):
        for x in range(LW):
            p.set(x, y, ramp([sky[0], mix(sky[0], sky[1], .5), sky[1]], y / H, x, y, .5) if y < H else gl if y == H else g)
    for i in range(16): x, y = r.randrange(LW), r.randrange(H + 1, LH); p.set(x, y, gd if i % 2 else gl)
    T = TREES[k]; path = lambda xs: [p.rect(x, y, w, 1, dirt) for x, y, w in xs]
    def hills(c1, c2, seed, a=4, base=H):
        for x in range(LW):
            t = base - a * (.6 + .4 * math.sin(x * .33 + seed)) - 1.2 * math.sin(x * .8 + seed)
            for y in range(int(t), base): p.set(x, y, c1 if y < t + 1.6 else c2)
    if k == 0:
        p.rect(18, 14, 16, 8, water); p.rect(17, 15, 1, 6, water); p.rect(18, 14, 16, 1, mix(water, INK, .25)); [p.rect(x, y, 4, 1, BLU[0]) for x, y in ((21, 17), (28, 19), (26, 15))]
        q = Px(LW, LH); q.rect(8, 9, 3, 9, WOOD[3]); q.rect(8, 9, 1, 9, WOOD[2])
        for x in range(0, 19):
            u = (x - 9.3) / 9.4; y0 = 6.4 - 6.0 * math.sqrt(max(0, 1 - u * u)); e = 9 + 5.5 * abs(u) + (x % 3) * 1.1
            for y in range(int(y0), int(e)): 
                if abs(u) < .3 and y > 8: continue
                q.set(x, y, T[1][0] if x % 3 == 0 and u < .4 else T[1][2] if x % 3 == 2 and y > 4 or u > .7 else T[1][1])
        q.outline(mix(T[1][2], INK, .6)); p.paste(q, 0, 0); minihouse(p, 0, 'a', 19, 0)
    elif k == 1:
        hills('#D9A070', '#C08660', 1, 5); path([(14, 13, 4), (13, 14, 6), (12, 15, 7), (11, 16, 9), (10, 17, 11), (9, 18, 13), (8, 19, 15), (7, 20, 17), (6, 21, 19)])
        bigtree(p, 25, 18, T[1], 15, 13, 6, 1); bigtree(p, 7, 16, T[2], 12, 11, 5, 2)
        for x, y in ((21, 19), (27, 20), (30, 18), (6, 18), (10, 19), (17, 17)): p.set(x, y, '#E4572E'); p.set(x + 1, y, '#F2C740')
    elif k == 2:
        hills('#B8CCD4', '#A2BAC4', 2, 6); p.rect(0, 15, LW, 6, water); p.rect(0, 15, LW, 1, mix(water, INK, .3)); [p.rect(x, y, 3, 1, BLU[0]) for x, y in ((2, 18), (28, 17), (14, 20))]
        q = Px(LW, LH)
        for x in range(4, 30):
            t = 11 - 4.6 * math.sqrt(max(0, 1 - ((x - 16.5) / 13.5) ** 2)); a = 19 - 6 * math.sqrt(max(0, 1 - ((x - 16.5) / 6.5) ** 2)) if abs(x - 16.5) < 6.5 else 20
            for y in range(int(t), int(min(20, a))): q.set(x, y, '#E6ECF0' if y < t + 1.5 else '#A9B4C0' if (y - int(t)) % 3 == 2 or (x + (y // 3) * 2) % 5 == 0 else '#C9D2DA')
        q.outline(INK); p.paste(q, 0, 0); p.paste(tree('f', T[4]), 0, 3); p.paste(tree('f', T[4]), 25, 2)
    elif k == 3:
        hills('#D6E8B8', '#C0DAA0', 4, 4); path([(16, 13, 3), (15, 14, 5), (14, 15, 6), (13, 16, 7), (12, 17, 8), (11, 18, 9), (10, 19, 10), (9, 20, 12), (8, 21, 13)]); minihouse(p, 3, 'a', 10, 1)
        bigtree(p, 27, 18, T[1], 14, 12, 6, 3); bigtree(p, 5, 18, T[2], 12, 11, 6, 4)
        for x, y in ((21, 17), (24, 20), (29, 19), (3, 19), (8, 20), (18, 12)): p.set(x, y, '#FFFFFF'); p.set(x + 1, y, '#FBC6CF')
    elif k == 4:
        for a, b, s, h in (('#8CC4BE', '#7CB6B2', 0, 8), ('#5FA79E', '#509A92', 3, 5)): hills(a, b, s, h)
        for y, w in ((8, .9), (11, .75), (13, .5)):
            for x in range(LW):
                if math.sin(x * .28 + y) > -.35: p.set(x, y, '#F4FBF8', int(200 * w)) if False else p.set(x, y, mix(p.get(x, y), '#FFFFFF', .62 * w))
        p.paste(tree('f', T[1]), 3, 8); p.paste(tree('f', T[2]), 10, 10); p.paste(tree('f', T[1]), 24, 8); p.paste(tree('r', T[4]), 17, 11)
    elif k == 5:
        p.rect(0, 13, LW, 9, water); p.rect(0, 13, LW, 1, mix(water, INK, .25)); [p.rect(x, y, 4, 1, BLU[0]) for x, y in ((12, 15), (20, 20), (9, 19))]
        for x, h in ((1, 9), (3, 11), (5, 8), (7, 10), (26, 9), (28, 12), (30, 9), (32, 11)):
            p.rect(x, 20 - h, 1, h, '#6C7A3A'); p.rect(x, 19 - h, 1, 3, '#8A5A36'); p.set(x + 1, 21 - h + 3, '#9CA452'); p.set(x - 1, 21 - h + 5, '#9CA452')
        e = A('''
..##....
.#wwaa..
.#w#....
.#ww#...
..#ww##.
.#wwwtt#
#wwwtts#
.##ts##.
...x.x..
...x.x..
'''); p.paste(e, 14, 8)
    elif k == 6:
        for i, (x, c) in enumerate(((2, 1), (5, 2), (8, 1), (12, 2), (22, 1), (25, 2), (28, 1), (31, 2))):
            for y in range(0, 17 + (i * 5) % 4): p.set(x, y, '#5E8A3C' if (y + i * 2) % 5 == 0 else T[c][0]); p.set(x + 1, y, '#4F8A32' if (y + i * 2) % 5 else '#3E6A2A')
        for x, y in ((0, 2), (4, 5), (7, 1), (10, 4), (14, 2), (20, 3), (24, 1), (27, 5), (30, 2), (10, 9), (23, 8)):
            for i in range(3): p.set(x + i, y + i // 2, '#B8DE6C'); p.set(x + i, y + 1 + i // 2, '#5E9A3A')
        path([(15, 12, 5), (15, 13, 5), (14, 14, 7), (14, 15, 7), (13, 16, 9), (13, 17, 9), (12, 18, 11), (12, 19, 11), (11, 20, 13), (11, 21, 13)])
    elif k == 7:
        hills('#F2C0C8', '#E8A8B6', 5, 5); p.rect(0, 17, LW, 3, water); p.rect(0, 17, LW, 1, mix(water, INK, .22)); [p.rect(x, 19, 3, 1, BLU[0]) for x in (3, 15, 27)]
        minihouse(p, 7, 'd', 17, 2); bigtree(p, 9, 18, T[1], 17, 13, 6, 5)
        for x, y in ((3, 18), (13, 18), (20, 18), (25, 17), (17, 20)): p.set(x, y, '#FFC9DA'); p.set(x + 1, y, '#F77FA6')
    elif k == 8:
        hills('#8CC8D8', '#7AB8CC', 6, 4); p.rect(0, 11, LW, 11, water); p.rect(0, 11, LW, 1, BLU[0])
        for y in range(13, 22):
            for x in range(LW):
                if (x * 3 + y * 11) % 23 < 3: p.set(x, y, '#A8D4F6')
        p.paste(A('''
......#.....
.....#w#....
....#ww#c#..
...#www#cc#.
..#wwww#ccc#
.#wwwww#ccc#
.#######K###
.....#k#....
###########.
#rrrrrrRRR#.
.#wwwwwCC#..
..#######...
'''), 11, 4); p.rect(0, 19, 8, 3, '#F0E6C8'); p.rect(0, 20, 11, 2, '#F0E6C8'); p.rect(0, 21, 13, 1, '#E2D3AE'); p.paste(tree('r', T[1]), 0, 10)
    else:
        hills('#A8BCA0', '#94AC90', 7, 6)
        for x, y, i in ((13, 1, 1), (24, 0, 2), (2, 3, 1), (7, 6, 2), (18, 5, 4), (28, 6, 1)):
            w = 13 if i != 4 else 11; q = Px(LW, LH); cx = x + 3; r = T[i] if i != 4 else T[4]
            for L in range(4):
                for yy in range(4):
                    hw = 1 + L * .9 + yy * .75
                    for xx in range(int(-hw), int(hw) + 1): q.set(cx + xx, y + L * 3 + yy, r[0] if xx < -hw * .4 else r[2] if xx > hw * .35 or yy == 3 else r[1])
            q.rect(cx, y + 13, 1, 3, WOOD[3]); q.outline(mix(r[2], INK, .6)); p.paste(q, 0, 0)
    q = Px(LW + 2, LH + 2); q.rect(0, 0, LW + 2, LH + 2, INK); q.im.paste(p.im, (1, 1)); q.p = q.im.load()
    for x, y in ((0, 0), (LW + 1, 0), (0, LH + 1), (LW + 1, LH + 1)): q.set(x, y, None)
    return q
# ------------------------------------------------------------------ 三种排法 34×24：从天上往下看
def layout(kind):
    p = Px(34, 24); g, dg, rd = '#A6D46E', '#8CBE58', '#E8CF9E'
    for y in range(24):
        for x in range(34): p.set(x, y, g if (x * 7 + y * 13) % 11 else dg)
    for y in (7, 15, 23): p.rect(0, y, 34, 2, rd); p.rect(0, y + 1, 34, 1, '#D9BE8C')
    def h(x, y, c=(RED[0], RED[1], RED[2])): p.rect(x - 1, y - 1, 6, 6, INK); p.rect(x, y, 4, 2, c[1]); p.rect(x, y, 4, 1, c[0]); p.rect(x, y + 2, 4, 2, CR[0]); p.set(x + 2, y + 3, WOOD[3]); p.set(x + 3, y + 1, c[2])
    def d(x, y, c=(BLU[1], BLU[2], BLU[3])): p.rect(x - 1, y - 1, 10, 6, INK); p.rect(x, y, 8, 2, c[1]); p.rect(x, y, 8, 1, c[0]); p.rect(x, y + 2, 8, 2, CR[0]); p.rect(x + 4, y + 2, 4, 2, CR[1]); p.set(x + 1, y + 3, WOOD[3]); p.set(x + 6, y + 3, WOOD[3]); p.set(x + 7, y + 1, c[2])
    if kind == 'one':
        for y in (2, 10, 18):
            for x in (2, 8, 15, 22, 28): h(x, y)
    elif kind == 'duo':
        for y in (2, 10, 18):
            for x in (2, 13, 24): d(x, y)
    else:
        for y in (2, 18): d(2, y); h(15, y); d(24, y)
        h(2, 10); h(28, 10); p.rect(10, 9, 5, 5, '#6FB653'); p.ell(12.5, 11.5, 2.5, 2.5, LEAF[2]); p.set(11, 10, LEAF[0]); p.set(12, 10, LEAF[0]); p.set(11, 11, LEAF[0]); p.rect(16, 9, 3, 6, ST[1]); p.rect(16, 9, 1, 6, ST[0]); p.ell(22.5, 11.6, 2.8, 2.5, BLU[3]); p.ell(22.5, 11.9, 2.2, 1.8, BLU[1])
    q = Px(36, 26); q.rect(0, 0, 36, 26, INK); q.im.paste(p.im, (1, 1)); q.p = q.im.load()
    for x, y in ((0, 0), (35, 0), (0, 25), (35, 25)): q.set(x, y, None)
    return q
# ------------------------------------------------------------------ 栅栏和院门 44×22
YW, YH = 44, 22
def fence(f, shut, W=YW, H=YH, T=6, B=18):
    """只有栅栏、门柱、门，底是透明的。门开在正中间"""
    mid = W // 2; q = Px(W, H); L = [(0, mid - 7), (mid + 7, W)]
    post = dict(wood=(WOOD[1], WOOD[2], WOOD[3]), picket=('#FFFFFF', '#F1ECE2', '#C4BAAD'), hedge=(LEAF[0], LEAF[1], LEAF[2]), stone=(ST[0], ST[1], ST[3]), bamboo=('#DDEB9E', '#A9CC5A', '#6E8A3A'), iron=('#56627A', '#38425A', '#2A3246'))[f]
    def bars(x0, x1):
        for x in range(x0, x1):
            if f == 'wood':
                for y in (T + 3, T + 8): q.set(x, y, post[0]); q.set(x, y + 1, post[1])
                if (x - x0) % 7 in (3, 4): 
                    for y in range(T, B): q.set(x, y, post[0] if (x - x0) % 7 == 3 else post[2])
            elif f == 'picket':
                for y in (T + 4, T + 8): q.set(x, y, post[2])
                m = (x - x0) % 4
                if m < 3:
                    for y in range(T + (m != 1), B): q.set(x, y, post[0] if m < 2 else post[2])
            elif f == 'hedge':
                for y in range(T + (1 if (x // 3) % 2 else 0), B):
                    s = (x * 5 + y * 7) % 11; q.set(x, y, post[0] if y < T + 3 and s < 7 else post[2] if y > B - 4 or s == 3 else post[0] if s == 0 else post[1])
                if (x * 7) % 13 == 0: q.set(x, T + 5, '#FFFFFF')
            elif f == 'stone':
                for y in range(T + 4, B):
                    row = (y - T - 4) // 4; j = (x + row * 3) % 7; q.set(x, y, post[2] if j == 6 or (y - T - 4) % 4 == 3 else post[0] if (y - T - 4) % 4 == 0 else post[1])
                q.set(x, T + 3, ST[0]); q.set(x, T + 4, ST[2])
            elif f == 'bamboo':
                m = (x - x0) % 3
                if m < 2:
                    for y in range(T + ((x // 3) % 2), B): q.set(x, y, post[2] if (y + (x // 3) * 2) % 5 == 0 else post[0] if m == 0 else post[1])
                for y in (T + 3, T + 9): q.set(x, y, WOOD[2])
            else:
                for y in (T + 2, B - 3): q.set(x, y, post[1])
                m = (x - x0) % 4
                if m == 1:
                    for y in range(T, B): q.set(x, y, post[0])
                    q.set(x, T - 1, GOLD[1])
                elif m == 3: q.set(x, T + 6, post[0]); q.set(x, T + 5, post[1])
    for a, b in L: bars(a, b)
    if f != 'iron': q.outline(INK)                                       # 铁艺是细杆子，描边会把缝糊死
    gp = Px(W, H)                                                     # 门柱
    for x in (mid - 8, mid + 5):
        c = post if f not in ('hedge',) else (WOOD[1], WOOD[2], WOOD[3]); gp.rect(x, T - 2, 3, B - T + 3, c[1]); gp.rect(x, T - 2, 1, B - T + 3, c[0]); gp.rect(x + 2, T - 2, 1, B - T + 3, c[2]); gp.set(x + 1, T - 3, c[0])
    gp.outline(INK)
    gt = Px(W, H); w = (WOOD[1], WOOD[2], WOOD[3]) if f in ('hedge', 'stone') else post
    if shut:
        for x in range(mid - 4, mid + 4):
            m = x - mid + 4
            for y in range(T + 1 + abs(m - 3.5).__int__() // 2, B):
                if f == 'iron' and m % 2 and y not in (T + 4, B - 3): continue
                gt.set(x, y, w[2] if m in (3, 7) else w[0] if m % 4 == 0 else w[1])
            if f != 'iron': gt.set(x, T + 5, w[2]); gt.set(x, B - 3, w[2])
        gt.outline(INK); gt.rect(mid - 1, T + 6, 2, 3, GOLD[2]); gt.set(mid - 1, T + 6, GOLD[0]); gt.set(mid - 1, T + 8, INK)
    else:                                                               # 开着：两扇门往里折，露出一条缝
        for x0, s in ((mid - 4, 1), (mid + 3, -1)):
            for i in range(2):
                x = x0 + s * i
                for y in range(T + 1 - i, B - 1 - i): gt.set(x, y, w[1] if i == 0 else w[2])
        gt.outline(INK)
    p = Px(W, H); p.paste(q, 0, 0); p.paste(gt, 0, 0); p.paste(gp, 0, 0); return p
def yard(f, shut):
    p = Px(YW, YH); g = '#A6D46E'
    for y in range(9, YH):
        for x in range(YW): p.set(x, y, '#C3E68A' if y == 9 else g if (x * 7 + y * 13) % 17 else '#8CBE58')
    for y in range(9, YH):
        for x in range(17, 27): p.set(x, y, '#E8CF9E' if (x * 5 + y * 3) % 13 else '#D9BE8C')
    for y in range(0, 9):
        for x in range(YW): p.set(x, y, '#CDEBF4' if y < 5 else '#E4F5EE')
    p.paste(fence(f, shut), 0, 0)
    z = Px(YW + 2, YH + 2); z.rect(0, 0, YW + 2, YH + 2, INK); z.im.paste(p.im, (1, 1)); z.p = z.im.load()
    for x, y in ((0, 0), (YW + 1, 0), (0, YH + 1), (YW + 1, YH + 1)): z.set(x, y, None)
    return z
# ------------------------------------------------------------------ 图标 16×16
IC = dict(
 ic_house='''
................
.......##.......
......#rR#.##...
.....#hrrR#sd#..
....#hrrrrR#d#..
...#hrrrrrrR##..
..#hrrrrrrrrR#..
.#hrrrrrrrrrrR#.
################
..#ccccccccCC#..
..#cBBc##ccCC#..
..#cUBc#k#cCC#..
..#cccc#k#cCC#..
..#cccc#x#cCC#..
..############..
................
''',
 ic_street='''
................
.#####....#####.
#hrrrR#..#UBBBu#
#rrrrR#..#BBBBu#
#######..#######
.#cxC#.nn.#cxC#.
.#####.nn.#####.
......#nn#......
nnnnnnnnnnnnnnnn
NNNNNNNNNNNNNNNN
.#####.nn.#####.
#eggGG#nN#lyyYo#
#gggGG#nn#yyyYo#
#######nN#######
.#cxC#.nn.#cxC#.
.#####.nN.#####.
''',
 ic_park='''
................
.....#####......
....#eeggG#.....
...#eegggGG#....
..#eeggggGGG#...
..#egggegGGG#...
..#gggggGGGE#...
...#ggGGGGE#....
....##kx###.....
......#x#.......
..#####x#######.
.#kkkkkkkkkkKKx#
.###############
...#x#.....#x#..
...#x#.....#x#..
....#.......#...
''',
 ic_build='''
................
..##########....
.#yyyyyyyyyY###.
.#y#y#y#y#yY#dd#
.##########Y#dd#
...#w#...#yY###.
...#w#...#yY#...
...#w#...#yY#...
..#rR#...#yY#...
.#hrrR#..#yY#...
#hrrrrR#.#yY#...
#########oY##...
.#cxxC#.#yYYo#..
.#cxxC#.#yYYo#..
.######.######..
................
''',
 ic_stamp='''
......####......
.....#hrrR#.....
.....#hrrR#.....
.....#rrrR#.....
......#rR#......
......#rR#......
.....#hrrR#.....
..############..
.#hrrrrrrrrrrR#.
.#rrrrrrrrrrRR#.
.##############.
..#ooooooooooo#.
...############.
................
..aaaa.aaaa.aa..
................
''')
def seal():
    """定下来盖的红印：一座小房子"""
    p = Px(23, 23); r = random.Random(7); C = '#D9483B'
    p.fill(lambda x, y: C if 9 < math.hypot(x - 11.5, y - 11.5) < 11 or math.hypot(x - 11.5, y - 11.5) < 8 and False else None)
    for y, a, b in ((5, 11, 12), (6, 10, 13), (7, 9, 14), (8, 8, 15), (9, 7, 16), (10, 6, 17)): p.rect(a, y, b - a, 1, C)
    p.rect(8, 11, 7, 6, C); p.rect(10, 13, 3, 4, None)
    for y in range(23):
        for x in range(23):
            if p.on(x, y) and r.random() < .06: p.set(x, y, C, 110)
    return p
fr = []
def add(n, p): fr.append((n, p, {}))
for k in range(10):
    for h in 'abcde': add('h%d%s' % (k, h), house(k, h)); add('d%d%s' % (k, h), duo(k, h))
    a, r0, r1, b, r2 = TREES[k]; add('t%d_0' % k, tree(a, r0)); add('t%d_1' % k, tree(a, r1)); add('t%d_2' % k, tree(b, r2))
    add('look_%d' % k, vignette(k))
for n, p in MINI.items(): add('b_' + n, p)
DECO = 'flowers topiary fountain statue arbor picnic swing lantern windmill chess birdbath empty'.split()
for n in DECO: add('m_' + n, MD[n]); add('deco_' + n, globals()['deco_' + n]())
for n in ('mix', 'one', 'duo'): add('lay_' + n, layout(n))
for f in ('wood', 'picket', 'hedge', 'stone', 'bamboo', 'iron'):
    for s in (0, 1): n = '%s_%s' % (f, 'shut' if s else 'open'); add('yard_' + n, yard(f, s)); add('front_' + n, fence(f, s, 84, 17, 4, 16))   # front：卡片上那座房子门前的一整排
for n, s in IC.items(): add(n, A(s))
for n in ('full', 'me', 'next', 'free'): add('pip_' + n, pip(n))
add('pad', pad(0)); add('pad_on', pad(1)); add('pin_free', pin_free()); add('pin_me', pin_me()); add('seal', seal())
im, js = pack(fr, 256)
im.save(D + '/hall.png', optimize=True)
json.dump({'image': 'hall.png?' + V, 'size': [im.width, im.height], 'frames': js}, open(D + '/hall.json', 'w'), separators=(',', ':'))
print('hall', im.size, len(js), os.path.getsize(D + '/hall.png'))
if len(sys.argv) > 1:
    o = sys.argv[1]; f = {n: p for n, p, _ in fr}; paper = (241, 221, 185, 255)
    sheet([f['deco_' + n] for n in DECO] + [f[n] for n in IC] + [f['seal']], o + '/a-deco.png', 8, 6, paper)
    sheet([f['look_%d' % k] for k in range(10)], o + '/a-look.png', 8, 5, paper)
    sheet([f['yard_%s_%s' % (n, s)] for s in ('open', 'shut') for n in ('wood', 'picket', 'hedge', 'stone', 'bamboo', 'iron')] + [f['lay_' + n] for n in ('mix', 'one', 'duo')], o + '/a-yard.png', 6, 6, paper)
    sheet([f['m_' + n] for n in DECO] + [f['b_' + n] for n in MINI] + [f['pip_' + n] for n in ('full', 'me', 'next', 'free')] + [f['pin_free'], f['pin_me']], o + '/a-mini.png', 8, 10, (151, 203, 92, 255))
    sheet([f[('h%d' if j else 'd%d') % k + h] for j in (0, 1) for k in range(10) for h in 'ab'] + [f['t%d_%d' % (k, i)] for k in range(10) for i in range(3)], o + '/a-map.png', 6, 10, (151, 203, 92, 255))
