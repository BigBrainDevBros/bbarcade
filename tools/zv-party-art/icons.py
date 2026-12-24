"""界面用的：16×16 图标、敲钟以后那张小画、领奖台。"""
from common import *
import stars, slime, bell as B
def item_star():
    p = Px(16, 16); p.paste(stars.small()[0], 0, 1); return p
def item_slime():
    rows = [
        '................', '................', '......####......', '....##CCcc##....', '...#CCcccccc#...', '..#Cwwccccccg#..', '..#Cwccccccccg#.'[:16], '.#cwccccccccccg#',
        '.#cccc#ccc#cccg#', '.#cccc#ccc#ccgg#', '.#ccpcccccccpgg#', '.#cccc#ccc#ccgG#', '.#gcccc###cccgG#', '..#ggccccccggG#.', '...##########...', '................']
    rows[6] = '..#Cwcccccccccg#'
    return art([r[:16] for r in rows], {'#': INK, 'C': GREEN[2], 'c': GREEN[3], 'w': GREEN[1], 'g': GREEN[4], 'G': GREEN[5], 'p': '#F27C6E'})
def item_bell():
    return art([
        '.......##.......', '......#yy#......', '......#YY#......', '.....######.....', '....#lyyyYO#....', '....#lwyyYO#....', '...#lwyyyyYO#...', '...#lwyyyyYO#...',
        '...#lwyyyyYO#...', '..#lwyyyyyyYO#..', '..#OOOOOOOOOQ#..', '.#lwyyyyyyyyYO#.', '.#yyyyyyyyyYOQ#.', '..############..', '......#OO#......', '.......##.......'],
        {'#': INK, 'l': GOLD[1], 'w': GOLD[0], 'y': GOLD[2], 'Y': GOLD[3], 'O': GOLD[4], 'Q': GOLD[5]})
def sky(p, top, bot, hz):
    for y in range(hz):
        k = int(y / hz * 5) / 4
        for x in range(p.w): p.set(x, y, mix(top, bot, k))
def houses(p, hz, col, win):
    """远处一排房子的影子"""
    x = -3
    for w, h, r in ((13, 9, 5), (10, 13, 5), (15, 8, 6), (9, 11, 4), (14, 9, 6), (11, 14, 5), (13, 8, 5), (12, 11, 5)):
        p.rect(x, hz - h, w, h, col)
        for i in range(r): p.rect(x - 1 + i, hz - h - i, w + 2 - 2 * i, 1, col)
        if w > 9: p.rect(x + 3, hz - h + 3, 2, 3, win); p.rect(x + w - 5, hz - h + 3, 2, 3, win)
        x += w + 1
def paving(p, hz, c1, c2, c3):
    p.rect(0, hz, p.w, p.h - hz, c1)
    for j, y in enumerate(range(hz + 3, p.h, 5)):
        p.rect(0, y, p.w, 1, c2)
        for x in range((j * 7) % 11, p.w, 11): p.rect(x, y - 4, 1, 4, c2)
        for x in range((j * 13) % 17 + 2, p.w, 29): p.rect(x, y + 1, 7, 3, c3)
SW, SHH = 92, 54
def scene_star():
    p = Px(SW, SHH); hz = 34; sky(p, '#2B3A67', '#7A6FB0', hz)
    for x, y in ((6, 5), (17, 12), (31, 4), (44, 14), (58, 6), (71, 13), (84, 4), (77, 21), (25, 20), (51, 23)): p.set(x, y, '#FFF6C8')
    houses(p, hz, '#33335C', '#FFD85C'); paving(p, hz, '#8E86A8', '#7A7196', '#A19ABC')
    # 三颗带尾巴的，一颗大的已经落地
    for x, y, n in ((15, 20, 0), (39, 12, 2), (78, 25, 0)):
        t = stars.trail(8, 17, '#FFF6C8', '#FFD04A')
        for i in range(17):                      # 斜着掉
            for k in range(8):
                c = t.get(k, 16 - i)
                if c[3] and (0 <= x + k + i // 2 < SW) and 0 <= y - i < hz + 6: p.p[x + k + i // 2, y - i] = tuple(mix(p.get(x + k + i // 2, y - i)[:3], c[:3], c[3] / 255))
        p.paste(stars.small()[n], x - 4, y - 3)
    p.ell(58, 47, 16, 4, '#5F5880'); p.paste(stars.big()[0], 43, 20)
    for x, y in ((41, 32), (73, 40), (69, 28)): p.paste(stars.minis()[1], x, y)
    return p
def scene_slime():
    p = Px(SW, SHH); hz = 30; sky(p, '#8CCBEE', '#FFF4DF', hz); houses(p, hz, '#7FA7B8', '#BFD8DC'); paving(p, hz, '#DCD6CC', '#C4BAAD', '#E8D7B0')
    p.ell(46, 48, 38, 5, '#A89C8E')
    b, m = slime.frames()['boss_idle_0']; p.paste(b, 46 - m['ax'], 50 - m['ay'])
    for i, x, y in ((1, 0, 28), (2, 67, 26)): p.paste(slime.goo(i), x, y)
    return p
def rim(p):
    """小画四个角切掉一格，免得压在圆角的框上"""
    for x in (0, p.w - 1):
        for y in (0, p.h - 1): p.set(x, y, None)
    return p
def podium():
    """领奖台：中间最高。左 2 右 3"""
    p = Px(124, 34)
    def box(x, y, w, h, n, c):
        p.rect(x, y, w, h, c[1]); p.rect(x, y, w, 3, c[0]); p.rect(x + w - 5, y + 3, 5, h - 3, c[2]); p.rect(x, y + 3, w, 1, c[2])
        num = {1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['##.', '..#', '.#.', '#..', '###'], 3: ['##.', '..#', '.#.', '..#', '##.']}[n]
        for j, r in enumerate(num):
            for i, ch in enumerate(r):
                if ch == '#': p.rect(x + w // 2 - 4 + i * 2, y + (8 if n != 3 else 5) + j * 2, 2, 2, c[3])
    box(3, 13, 38, 20, 2, ('#F1F4F8', '#C9D2DE', '#8D97A8', '#66728A')); box(83, 17, 38, 16, 3, ('#FFD9B0', '#E0A06A', '#B0703E', '#8A5230')); box(41, 2, 42, 31, 1, ('#FFFBE0', '#FFD85C', '#D98A2B', '#A85F22'))
    q = Px(126, 36); q.paste(p, 1, 1); q.outline(INK)
    for y in range(6, 35):                       # 台子之间的缝
        if y > 13: q.set(41, y, INK)
        if y > 18: q.set(84, y, INK)
    return q
