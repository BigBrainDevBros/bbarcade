"""鞋子的图集：python3 tools/zv-shoes-art/build.py → games/zhapiville/assets/shoes.png + shoes.json
   item_shoe_*  四双鞋的图标；rd_ 尘土、rs_ 雪沫、rc_ 铜火星、ri_ 铁火星、rg_ 金光、rf_ 小羽毛：跑起来脚后跟冒的。"""
import sys, os, json
from shoes import *
V = 'v=xc5'      # 换过图就改这里（和 engine/gfx.js 的 ASSET_V 一样）
fr = []
def add(n, p, **m): fr.append((n, p, m))
for k, p in ICONS.items(): add('item_' + k, p)
# 尘土：先一小团，再散成两团，往上飘着变小，最后剩几粒
PUFF = [
    ['.........', '.........', '...ab....', '..abbc...', '..bbcc...'],
    ['...ab....', '..aabb.a.', '.aabbcabb', '.abbccbbc', '..bcc.cc.'],
    ['.a....a..', 'aab..abb.', '.bc.abbc.', '..abbc...', '...cc..b.'],
    ['.a.....b.', '......b..', '..b......', '.....a..c', '.b.......'],
]
for n, pal in (('rd', {'a': '#FFF4DF', 'b': '#E8D7B0', 'c': '#C9B58C'}), ('rs', {'a': '#FFFFFF', 'b': '#E6EEF5', 'c': '#B9CCDE'})):
    for i, rows in enumerate(PUFF): add('%s_%d' % (n, i), art(rows, pal), ax=4, ay=4)
# 火星：鞋掌擦出来的，往后上方蹦
SPARK = [
    ['.......', '.......', '..a.b..', '.abab..'],
    ['..a....', 'b...a..', '.a.....', '...b..b'],
    ['b....a.', '.......', '......b', '.b.....'],
]
for n, pal in (('rc', {'a': '#FFE2A8', 'b': '#F0A04B'}), ('ri', {'a': '#FFFFFF', 'b': '#A9CBE6'})):
    for i, rows in enumerate(SPARK): add('%s_%d' % (n, i), art(rows, pal), ax=3, ay=4)
# 金光：一颗小十字星亮起来又灭
GOLDS = [['.....', '..b..', '.bab.', '..b..', '.....'], ['..b..', '..a..', 'baaab', '..a..', '..b..'], ['..b..', '.....', 'b.a.b', '.....', '..b..'], ['.....', '..b..', '.....', '.b...', '.....']]
for i, rows in enumerate(GOLDS): add('rg_%d' % i, art(rows, {'a': '#FFFFFF', 'b': '#FFD45C'}), ax=2, ay=4)
# 一根小羽毛，左右晃着落下来
FEATH = [['..aa.', '.aab.', 'aab..', 'c....'], ['.aa..', '.aab.', '..ab.', '...c.'], ['aa...', 'aaab.', '.abbc', '.....'], ['.....', '..aa.', 'cabb.', '.....']]
for i, rows in enumerate(FEATH): add('rf_%d' % i, art(rows, {'a': '#FFFFFF', 'b': '#A9CBE6', 'c': '#8D97A8'}), ax=2, ay=5)
im, js = pack(fr, 128)
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
im.save(A + '/shoes.png', optimize=True)
seq = lambda n, k: ['%s_%d' % (n, i) for i in range(k)]
json.dump({'image': 'shoes.png?' + V, 'size': [im.width, im.height], 'frames': js, 'anims': {
    'run_dust': {'frames': seq('rd', 4), 'fps': 11}, 'run_snow': {'frames': seq('rs', 4), 'fps': 11},
    'run_copper': {'frames': seq('rc', 3), 'fps': 12}, 'run_iron': {'frames': seq('ri', 3), 'fps': 12},
    'run_gold': {'frames': seq('rg', 4), 'fps': 9}, 'run_feather': {'frames': seq('rf', 4), 'fps': 5}}},
    open(A + '/shoes.json', 'w'), separators=(',', ':'))
print(im.size, len(js), os.path.getsize(A + '/shoes.png'))
if len(sys.argv) > 1: sheet([p for _, p, _ in fr], sys.argv[1], 8, 10, (120, 170, 110, 255))
