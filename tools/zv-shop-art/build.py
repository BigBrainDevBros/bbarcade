"""无人小店、野外售票亭的图集：python3 tools/zv-shop-art/build.py [小样.png] → games/zhapiville/assets/lux.png + lux.json
   名字后面带 _w 的是冬天有雪的那张（world/toll.js 的 winterArt 在冬天把它换上去）。"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-party-art'))
from common import *
import store, toll, ui
V = 'v=bt1'      # 换过图就改这里（和 engine/gfx.js 的 ASSET_V 一样）
fr = []
def add(n, p, **m): fr.append((n, p, m))
def two(n, fn, **m): add(n, fn(False), **m); add(n + '_w', fn(True), **m)
two('lux_shop', store.shop, ax=38, ay=80, foot=[62, 22]); two('lux_carpet', store.carpet, ax=13, ay=0); two('lux_rope', store.rope, ax=11, ay=17, foot=[18, 4])
two('toll_booth', lambda s: toll.booth(True, s), ax=16, ay=50, foot=[22, 8]); two('toll_booth_off', lambda s: toll.booth(False, s), ax=16, ay=50, foot=[22, 8])
two('toll_shut', lambda s: toll.gate(True, s), ax=7, ay=84, foot=[6, 4]); two('toll_open', toll.raised, ax=5, ay=44, foot=[6, 4]); two('toll_post', toll.post, ax=5, ay=16, foot=[6, 4])
add('item_ticket', ui.ic_ticket()); add('ic_crown', ui.ic_crown()); add('ic_down', ui.ic_down()); add('lux_stage', ui.stage()); add('lux_frame', ui.frame()); add('ticket_big', ui.big_ticket()); add('ticket_stamp', ui.stamp())
im, js = pack(fr, 256)
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
im.save(A + '/lux.png', optimize=True)
json.dump({'image': 'lux.png?' + V, 'size': [im.width, im.height], 'frames': js}, open(A + '/lux.json', 'w'), separators=(',', ':'))
print(im.size, len(js), os.path.getsize(A + '/lux.png'))
if len(sys.argv) > 1: sheet([p for n, p, _ in fr], sys.argv[1], 5, 5, (150, 150, 178, 255))
