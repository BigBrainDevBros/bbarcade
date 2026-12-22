"""把圣诞礼物、鱼的大小用到的画全部画出来，拼成两张图集：
   assets/xmas.png/.json（图标、礼物、礼盒、鱼、木牌、小火车、拆礼物的背景）
   assets/chars_xmas.png/.json（人物图里只有“圣诞帽”这一种帽子，35 个动作 × 4 种发型）
   用法：python3 tools/zv-gift-art/build.py（需要 Pillow）。items.png、chars.png 一个像素都不动。"""
import json, os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from px import *
import gifts as G, extra as E, santa, scene as S
from fish import draw, SPECIES
ROOT=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); A=os.path.join(ROOT,'games/zhapiville/assets')
V=json.load(open(A+'/items.json'))['image'].split('?')[-1]
fr=[]; add=lambda n,p,**m: fr.append((n,p,m))
# 图标
add('item_hat_santa',G.ic_hat()); add('item_f_snowglobe',G.ic_globe()); add('item_f_train',G.ic_train())
for k,p in E.icons(A).items(): add('item_'+k,p)
# 礼物大图、礼盒
add('gift_hat',G.hat_big()); add('gift_globe',G.globe('big')); add('gift_train',G.loco_big())
for c in 'rbg':
    for part in('shut','body','lid'): add('box_%s_%s'%(c,part),G.box(c,part))
    add('mini_'+c,G.mini(c),ax=7,ay=14)
for i in range(3): add('xspark_%d'%i,G.spark(i),ax=3,ay=3); add('xpuff_%d'%i,G.puff(i),ax=3,ay=6)
# 家里
for i in range(4): add('f_snowglobe' if i==0 else 'f_snowglobe_%d'%i,G.globe('s',i),ax=9,ay=22,**({'foot':[12,6]} if i==0 else {}))
base=G.track('base'); add('f_train',base,ax=25,ay=33,foot=[46,26]); add('f_train_mid',G.track('mid').crop(),ax=0,ay=0)
mid=G.track('mid').im.getbbox()
for car in range(3):
    for d in range(8): add('train_%d_%d'%(car,d),G.loco(d*math.pi/4,car),ax=7,ay=9)
for sp in SPECIES: add('f_giant_'+sp,E.trophy(sp),ax=17,ay=28)
add('emote_crown',E.emote_crown(),ax=6,ay=11)
# 鱼：结果卡上用，三个大小都是单独画的
FL=(24,35,52)
for sp in SPECIES:
    for g,L in enumerate(FL): add('fish_%s_%d'%(sp,g),draw(sp,L).crop())
# 拆礼物的背景
bg,lights=S.scene(); add('xmas_scene',bg)
im,js=pack(fr,256)
im.save(A+'/xmas.png',optimize=True)
meta={'image':'xmas.png?'+V,'size':[im.width,im.height],'frames':js,
 'anims':{'xspark':{'frames':['xspark_0','xspark_1','xspark_2','xspark_1'],'fps':8},'xpuff':{'frames':['xpuff_0','xpuff_1','xpuff_2'],'fps':7}},
 'train':{**{k:G.TR[k] for k in('cx','cy','rx','ry')},'ax':25,'ay':33,'mid':[mid[0],mid[1]],'midFoot':22},'sceneLights':[list(l) for l in lights]}
json.dump(meta,open(A+'/xmas.json','w'),ensure_ascii=False,separators=(',',':'))
santa.build(A+'/',A+'/')
c=json.load(open(A+'/chars_xmas.json')); print(im.size,len(js),os.path.getsize(A+'/xmas.png'),os.path.getsize(A+'/chars_xmas.png'),{k:c[k] for k in c if k not in('frames',)})
