"""开头剧情和旧信的图集：python3 tools/zv-story-art/build.py [小样文件夹]
   → assets/intro.png + .json（开头那几个镜头，只有放的时候才取）
   → assets/story.png + .json（信纸、信里的画、信箱里的信封和格子、信箱上的小旗；平时就用得着）"""
import json
from common import *
import intro as A
try: import mail as M
except ImportError: M = None
V = 'v=xc5'      # 换过图就改这里（和 engine/gfx.js 的 ASSET_V 一样）
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/zhapiville/assets')
def save(name, fr, width, colors):
    im, js = pack(fr, width); solid = all(px[3] in (0, 255) for px in im.getdata())
    im.save(D + '/%s.png' % name, optimize=True)
    json.dump({'image': name + '.png?' + V, 'size': [im.width, im.height], 'frames': js, 'anims': getattr(M, 'ANIMS', {}) if name == 'story' else {}}, open(D + '/%s.json' % name, 'w'), separators=(',', ':'))
    print(name, im.size, len(js), os.path.getsize(D + '/%s.png' % name)); return dict((n, p) for n, p, _ in fr)
t, tc, ty = A.town()
fr = [('sky', A.sky(), {}), ('moon', A.moon(), {}), ('far', A.far(), {}), ('town', t, dict(cx=tc, top=ty)), ('track', A.track(), {}), ('pole', A.pole(), {}), ('bank', A.bank(), {}),
      ('tram', A.tram(), {}), ('panto', A.panto(), {}), ('tram_in', A.interior(), {}), ('tram_glass', A.glass(), {})] + [('tdoor_%d' % i, A.tdoor(i), {}) for i in range(3)] + [
      ('closeup', A.closeup(), dict(hole=[A.HX, A.HY, A.HW, A.HH])), ('seat', A.seat(), {}), ('ring', A.ring(), {}),
      ('house', A.house(), dict(door=list(A.HDOOR))), ('house_door', A.house_door(), {}), ('house_trim', A.house_trim(), {}), ('house_roof', A.house_roof(), {}), ('house_snow', A.house_snow(), {}), ('house_letter', A.house_letter(), {}), ('chimney', A.chimney(), {}),
      ('yard', A.yard(), {}), ('hedge', A.hedge(), {}), ('lamp', A.lamp(), {}), ('postbox', A.postbox(), {}), ('fence', A.fence(), {}), ('sprouts', A.sprouts(), {}),
      ('door', A.door(), {}), ('strap', A.strap(), {}), ('lantern', A.lantern(), {}), ('nail', A.nail(), {}), ('folded', A.folded(), {}), ('plate', A.plate(), {}), ('brush', A.brush(), {}), ('pot', A.pot(), {}),
      ('glow_s', glow(24, '#FFD070', 150, 4), {}), ('glow_m', glow(60, '#FFC060', 120, 5), {}), ('glow_l', glow(130, '#FFB050', 110, 6), {}), ('glow_flat', glow(90, '#FFD890', 130, 5, 16), {}), ('moonglow', glow(80, '#C9D4FF', 90, 5), {})]
got = save('intro', fr, 1024, 256)
if M: got.update(save('story', M.frames(), 512, 256))
if len(sys.argv) > 1:
    for n, p in got.items(): p.im.save(os.path.join(sys.argv[1], n + '.png'))
