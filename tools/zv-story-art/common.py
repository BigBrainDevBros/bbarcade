"""开头剧情和旧信的图共用的：夜里的调色板、抖动、灰底再染色。像素画的小工具和 zv-party-art 用的是同一份。"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-gift-art'))
from px import *
INK = OUT; NK = '#141626'                 # 夜里的描边：近处用墨色，远处用这个
SKY = ['#10152F', '#161D3F', '#1D2850', '#263563', '#334678', '#465A8F', '#5F70A5', '#7F87B8', '#A39DC6']
SNOW = ['#F4F9FF', '#D6E4F6', '#B2C6E6', '#8CA4D0', '#6A83B6', '#4D6498', '#384B7A', '#28375E']
PINE = ['#3F6E74', '#2D5561', '#20404F', '#172F3F', '#10222F']
WARM = ['#FFFBE0', '#FFF0A8', '#FFD85C', '#F5B048', '#D98235', '#A85F22']
WOOD = ['#E8B988', '#D29A68', '#B07A4F', '#7E5131', '#5C3A26', '#432A20']
STONE = ['#DCD6CC', '#B4B0BC', '#8D8CA2', '#676A88', '#474C6C']
PAPER = ['#FFF8E6', '#F7E8C6', '#EBD6AA', '#DBC08E', '#C3A26E', '#9A7A50']
GREY = ['#FFFFFF', '#E2E2E2', '#C2C2C2', '#9C9C9C', '#747474', '#505050']
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
def th(x, y): return (BAYER[int(y) & 3][int(x) & 3] + .5) / 16
def ramp(pal, v, x, y, k=1.0):
    """v 0..1 沿着调色板走，两色之间用抖动过渡（k = 过渡带占多宽）"""
    f = max(0, min(.9999, v)) * (len(pal) - 1); i = int(f); r = f - i
    r = (r - .5) / k + .5
    return pal[i + 1] if r > th(x, y) else pal[i]
def mix(a, b, k):
    a = rgb(a); b = rgb(b); return tuple(int(round(a[i] + (b[i] - a[i]) * k)) for i in range(3)) + (255,)
def glow(r, col, a0, steps=4, ry=None, dither=True):
    """一团光：一圈一圈的，圈和圈之间抖着过渡。半透明，叠加着画"""
    ry = ry or r; p = Px(int(r * 2), int(ry * 2)); c = rgb(col)
    for y in range(p.h):
        for x in range(p.w):
            d = math.hypot((x + .5 - r) / r, (y + .5 - ry) / ry)
            if d >= 1: continue
            f = (1 - d) * steps; i = int(f); i += 1 if dither and f - i > th(x, y) else 0
            if i: p.p[x, y] = c[:3] + (int(a0 * i / steps),)
    return p
def outline_soft(p, c): return p.outline(c)
def snow_edge(p, xs, y, seed=1, deep=3, pal=SNOW):
    """一条压着东西的雪：上沿平，下沿一坨一坨往下垂"""
    r = random.Random(seed); d = deep
    for x in xs:
        if r.random() < .45: d = max(1, min(deep + 2, d + r.choice((-1, 1))))
        for k in range(d): p.set(x, y + k, pal[0] if k < d - 1 else pal[2])
