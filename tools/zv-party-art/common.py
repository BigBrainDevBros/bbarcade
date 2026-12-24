"""敲钟玩一局的图共用的小东西：调色板和“一段一段的明暗”。画法和 zv-gift-art/px.py 一样：左上打光，深色描边。"""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-gift-art'))
from px import *
INK = OUT
SH = (43, 34, 40, 89)          # 物件自带的影子，和 props 一样
# 从亮到暗
GOLD = ['#FFFBE0', '#FFF0A8', '#FFD85C', '#F5B93E', '#D98A2B', '#A85F22']
WOOD = ['#E8B988', '#D29A68', '#B07A4F', '#7E5131', '#5C3A26']
STONE = ['#F1ECE2', '#DCD6CC', '#C4BAAD', '#9C8F82', '#7A6E66']
BLUE = ['#BFE9FF', '#8CCBEE', '#57A0D3', '#3A73A0', '#2C5478']
RED = ['#F58A6E', '#D9483B', '#A8352E', '#7C2A26']
GREEN = ['#E6FBD6', '#C8F0B0', '#9BE08F', '#7CC576', '#5BA85A', '#3E8948', '#2F6B40']
def mix(a, b, k):
    a = rgb(a); b = rgb(b); return tuple(int(round(a[i] + (b[i] - a[i]) * k)) for i in range(3)) + (255,)
def band(pal, v):
    """v 0..1，0 最亮"""
    return pal[max(0, min(len(pal) - 1, int(v * len(pal))))]
def trim(p, ax, ay, pad=0):
    """裁掉四周的空白，锚点跟着挪 → (Px, {ax, ay})"""
    b = p.im.getbbox(); q = Px(b[2] - b[0], b[3] - b[1]); q.im.paste(p.im.crop(b), (0, 0)); q.p = q.im.load()
    return q, dict(ax=ax - b[0], ay=ay - b[1])
def soft_ellipse(rx, ry, col, a, a2=None):
    """半透明的扁圆（影子、光圈用，画在 soft 层）"""
    p = Px(int(rx * 2 + 2), int(ry * 2 + 2)); cx = p.w / 2; cy = p.h / 2; r, g, b, _ = rgb(col)
    for y in range(p.h):
        for x in range(p.w):
            d = math.hypot((x + .5 - cx) / rx, (y + .5 - cy) / ry)
            if d <= 1: p.p[x, y] = (r, g, b, a if d > .72 or a2 is None else a2)
    return p
