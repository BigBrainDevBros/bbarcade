"""野外门口的售票亭和拦路杆。木头是现成那座牌坊的红木色，杆子红白相间。"""
from common import *
from store import SNOW, IVORY
POST = ['#D98A5E', '#B5613F', '#8F4530', '#6B3226']; ROOF = ['#6FA2C9', '#4A7BA6', '#365E85', '#274767']
def leaf(p, x, y, c=GREEN[4], d=GREEN[6]):
    for i, r in enumerate(('..c..', '.ccd.', 'cccdd', '..d..')):
        for k, ch in enumerate(r):
            if ch != '.': p.set(x + k, y + i, c if ch == 'c' else d)
def ticket(p, x, y, w=14, h=9, c=('#FFF6CF', '#FFD85C', '#D98A2B')):
    """一张票：两头各缺一个半圆，中间一道虚线"""
    p.rect(x, y, w, h, c[1]); p.rect(x, y, w, 1, c[0]); p.rect(x, y + h - 1, w, 1, c[2])
    for j in range(-1, 2): p.set(x, y + h // 2 + j, None); p.set(x + w - 1, y + h // 2 + j, None)
    for j in range(1, h - 1, 2): p.set(x + w - 5, y + j, c[2])
def booth(on=True, snow=False):
    W, H = 30, 48; p = Px(W, H); b = 45
    p.rect(4, 17, 22, b - 17, POST[1]); p.rect(4, 17, 2, b - 17, POST[0]); p.rect(24, 17, 2, b - 17, POST[3])
    for x in (9, 14, 19): p.rect(x, 34, 1, b - 34, POST[2])
    # 窗口：亮着灯、有票；没开的时候拉下卷帘
    p.rect(7, 20, 16, 12, INK)
    if on:
        p.rect(8, 21, 14, 10, '#FFE7A0'); p.rect(8, 21, 14, 2, '#FFF6CF'); p.rect(8, 28, 14, 3, '#F0AE5A')
        for i, c in enumerate((('#C8F0B0', '#7CC576', '#3E8948'), ('#FFF6CF', '#FFD85C', '#D98A2B'), ('#BFE9FF', '#57A0D3', '#2C5478'))): p.rect(9 + i * 4, 24, 3, 6, c[1]); p.rect(9 + i * 4, 24, 3, 1, c[0]); p.rect(9 + i * 4, 29, 3, 1, c[2])
    else:
        for j in range(10): p.rect(8, 21 + j, 14, 1, ('#A7B0BF', '#7E8899', '#667085')[j % 3])
        p.rect(13, 29, 4, 2, '#3A3F4B')
    p.rect(5, 32, 20, 3, WOOD[1]); p.rect(5, 32, 20, 1, WOOD[0]); p.rect(5, 34, 20, 1, WOOD[3])         # 台面
    if on: p.ell(20, 31, 2, 1.6, GOLD[2], lambda u, v: GOLD[0] if v < -.2 else GOLD[4])
    # 顶：蓝瓦小坡，和牌坊一样
    for y in range(8, 18):
        k = (17 - y) * .55; a, z = int(round(1 + k)), int(round(29 - k)); r = (y - 8) % 3
        for x in range(a, z): p.set(x, y, ROOF[3] if r == 2 else ROOF[0] if r == 0 and x < 15 else ROOF[1] if x < 17 else ROOF[2])
    p.rect(1, 17, 28, 1, ROOF[3]); p.rect(6, 7, 18, 2, ROOF[1]); p.rect(6, 7, 11, 1, ROOF[0])
    # 顶上竖一张大票当招牌
    p.rect(9, 5, 1, 3, WOOD[3]); p.rect(20, 5, 1, 3, WOOD[3])
    q = Px(18, 11); ticket(q, 1, 1, 16, 9, ('#FFF6CF', '#FFD85C', '#D98A2B') if on else ('#E8ECF2', '#B9C2D0', '#7E8899')); leaf(q, 4, 3, *((GREEN[4], GREEN[6]) if on else ('#8D97A8', '#66728A'))); q.outline(INK)
    if snow:
        for x in range(1, 29):
            y = next((j for j in range(4, 20) if p.on(x, j)), None)
            if y is not None and y > 6: p.set(x, y, SNOW[0]); p.set(x, y - 1, SNOW[0]); (x * 5) % 7 < 3 and p.set(x, y + 1, SNOW[1])
        p.rect(5, 31, 4, 1, SNOW[0])
    o = Px(W + 2, H + 6); o.paste(p, 1, 5); o.outline(INK); o.paste(q, 7, 0)
    if snow: o.rect(9, 0, 12, 1, SNOW[0]); o.rect(8, 1, 5, 1, SNOW[1])
    for x in range(5, 28): 
        if not o.on(x, b + 6): o.set(x, b + 6, SH)
    return o                       # 锚点 (16, 50)
def cone(p, x, y, snow):
    p.rect(x, y, 5, 11, POST[1]); p.rect(x, y, 1, 11, POST[0]); p.rect(x + 4, y, 1, 11, POST[3]); p.rect(x - 1, y + 10, 7, 3, STONE[2]); p.rect(x - 1, y + 10, 7, 1, STONE[0]); p.rect(x - 1, y - 1, 7, 2, GOLD[3]); p.rect(x - 1, y - 1, 6, 1, GOLD[1])
    if snow: p.rect(x - 1, y - 2, 7, 1, SNOW[0]); p.rect(x, y - 1, 4, 1, SNOW[0])
def bar(p, x, y0, y1, snow):
    """竖着拦在路上的杆子（路是横的，从上往下看过去就是一根竖的）"""
    for y in range(y0, y1):
        red = ((y - y0) // 7) % 2 == 0; c = RED if red else ['#FFFFFF', '#F1ECE2', '#C4BAAD']
        p.set(x, y, c[0]); p.set(x + 1, y, c[1]); p.set(x + 2, y, c[2])
def gate(shut=True, snow=False):
    """锚点在下面那根柱子脚下：北柱、南柱、横在中间的杆子"""
    p = Px(13, 86)
    cone(p, 4, 6, snow); cone(p, 4, 70, snow)
    if shut: bar(p, 5, 7, 72, snow)
    else: bar(p, 5, 0, 9, snow)
    q = Px(15, 88); q.paste(p, 1, 1); q.outline(INK); return q
def post(snow=False):
    p = Px(9, 16); cone(p, 2, 2, snow); q = Px(11, 18); q.paste(p, 1, 1); q.outline(INK); return q
def raised(snow=False):
    """开着的时候：杆子竖起来了"""
    p = Px(9, 44); bar(p, 3, 0, 33, snow); cone(p, 2, 30, snow); q = Px(11, 46); q.paste(p, 1, 1); q.outline(INK); return q
