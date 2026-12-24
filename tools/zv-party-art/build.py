"""敲钟玩一局的图集：python3 tools/zv-party-art/build.py [小样.png] → games/zhapiville/assets/party.png + party.json
   bell（架子，不含钟）bell_b0..4（钟，锚点是吊环）bell_snow；star_* 金星 big_* 大星；boss_* 大史莱姆；crown_* 皇冠；
   soft_ 开头的是半透明的，只能画在 soft 层；item_* 是界面图标，scene_* podium 是界面里的画。"""
import json, os, sys
from common import *
import bell, stars, slime, icons
V = 'v=xc5'      # 换过图就改这里（和 engine/gfx.js 的 ASSET_V 一样）
fr = []
def add(n, p, **m): fr.append((n, p, m))
def mid(n, p): add(n, p, ax=p.w // 2, ay=p.h // 2)
add('bell', bell.frame(), ax=23, ay=51, foot=[32, 7])
for n, (p, m) in bell.swings().items(): add(n, p, **m)
add('bell_snow', bell.snowcap(), ax=23, ay=51)
for i, p in enumerate(stars.small()): mid('star_%d' % i, p)
for i, p in enumerate(stars.big()): mid('big_%d' % i, p)
for i in range(5): mid('spop_%d' % i, stars.pop(i, ['#FFF0A8', '#FFE06E', '#FFD04A'])); mid('bpop_%d' % i, stars.pop(i, ['#D4F3FF', '#9FDDFA', '#6FC0EE']))
for i, p in enumerate(stars.minis()): mid('mini_%d' % i, p)
for i, p in enumerate(stars.crowns()): add('crown_%d' % i, p, ax=10, ay=11)
for i, p in enumerate(stars.coins()): mid('pcoin_%d' % i, p)
for n, (p, m) in slime.frames().items(): add(n, p, **m)
for i in range(4): add('goo_%d' % i, slime.goo(i), ax=12, ay=12)
def soft(n, p, **m): add('soft_' + n, p, **(m or dict(ax=p.w // 2, ay=p.h // 2)))
soft('trail', stars.trail(8, 30, '#FFFBE0', '#FFD04A'), ax=4, ay=30); soft('btrail', stars.trail(14, 44, '#FFFFFF', '#6FC0EE'), ax=7, ay=44)
for i in range(3): soft('mark_%d' % i, stars.mark(i, '#FFD04A')); soft('bmark_%d' % i, stars.mark(i, '#6FC0EE')); soft('halo_%d' % i, stars.halo(i))
soft('beam', stars.beam(), ax=28, ay=0)
soft('sh_s', soft_ellipse(6, 2.5, INK, 80)); soft('sh_b', soft_ellipse(10, 4, INK, 80))
for i, (a, b) in enumerate(((12, 5), (20, 8), (28, 10), (36, 12), (42, 13))): soft('bsh_%d' % i, slime.shadow(a, b))
for i in range(2): soft('tele_%d' % i, slime.tele(i))
for i in range(4): soft('wave_%d' % i, slime.wave(i))
add('item_party_star', icons.item_star()); add('item_party_slime', icons.item_slime()); add('item_bell', icons.item_bell())
add('scene_star', icons.rim(icons.scene_star())); add('scene_slime', icons.rim(icons.scene_slime())); add('podium', icons.podium())
im, js = pack(fr, 512)
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
im.save(A + '/party.png', optimize=True)
seq = lambda n, k: ['%s_%d' % (n, i) for i in range(k)]
json.dump({'image': 'party.png?' + V, 'size': [im.width, im.height], 'frames': js, 'anims': {
    'party_star': {'frames': ['star_0', 'star_1', 'star_0', 'star_2', 'star_3', 'star_4'], 'fps': 9}, 'party_big': {'frames': ['big_0', 'big_0', 'big_2', 'big_0', 'big_0', 'big_1'], 'fps': 5},
    'party_pop': {'frames': seq('spop', 5), 'fps': 14}, 'party_bpop': {'frames': seq('bpop', 5), 'fps': 14}, 'party_goo': {'frames': seq('goo', 4), 'fps': 13},
    'party_burst': {'frames': seq('boss_burst', 5), 'fps': 9}, 'party_crown': {'frames': ['crown_0'] * 5 + ['crown_1', 'crown_2', 'crown_3'], 'fps': 8}, 'party_coin': {'frames': seq('pcoin', 4), 'fps': 10}}},
    open(A + '/party.json', 'w'), separators=(',', ':'))
print(im.size, len(js), os.path.getsize(A + '/party.png'))
if len(sys.argv) > 1:
    d = os.path.splitext(sys.argv[1])[0]; pick = lambda *k: [p for n, p, _ in fr if n.startswith(k)]
    P = (214, 208, 198, 255)
    sheet(pick('boss_'), d + '-boss.png', 4, 6, P); sheet(pick('star_', 'big_', 'spop', 'bpop', 'mini', 'crown', 'pcoin', 'goo', 'item_'), d + '-small.png', 7, 9, P)
    sheet(pick('bell'), d + '-bell.png', 6, 4, P); sheet(pick('soft_'), d + '-soft.png', 3, 5, (124, 197, 118, 255)); sheet(pick('scene', 'podium'), d + '-ui.png', 5, 2, P)
