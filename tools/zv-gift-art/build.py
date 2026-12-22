"""把圣诞礼物、鱼的大小用到的画全部画出来，拼成两张图集：
   assets/xmas.png/.json（图标、礼物、礼盒、木牌、小火车、拆礼物的背景）
   assets/fish.png/.json（钓上来量长度时用的鱼：每种鱼 17 个长度，每个长度都是单独画的，不是放大缩小；钓鱼时才加载）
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
for i in range(3): add('xflake_%d'%i,E.flake(i),ax=i>>1,ay=i>>1)
for d in range(8): add('xptr_%d'%d,E.pointer(d),ax=7,ay=7)
# 家里
for i in range(4): add('f_snowglobe' if i==0 else 'f_snowglobe_%d'%i,G.globe('s',i),ax=9,ay=22,**({'foot':[12,6]} if i==0 else {}))
base=G.track('base'); add('f_train',base,ax=25,ay=33,foot=[46,26]); add('f_train_mid',G.track('mid').crop(),ax=0,ay=0)
mid=G.track('mid').im.getbbox()
for car in range(3):
    for d in range(8): add('train_%d_%d'%(car,d),G.loco(d*math.pi/4,car),ax=7,ay=9)
for sp in SPECIES: add('f_giant_'+sp,E.trophy(sp),ax=17,ay=28)
add('emote_crown',E.emote_crown(),ax=6,ay=11)
# 尺子上的两个记号
for n,fn,w,h_ in(('mk_big',E.star,7,7),('mk_giant',E.mini_crown,7,5)):
    o=Px(w,h_); fn(o,0,0); add(n,o)
# 拆礼物的背景
bg,lights=S.scene(); add('xmas_scene',bg)
im,js=pack(fr,256)
im.save(A+'/xmas.png',optimize=True)
meta={'image':'xmas.png?'+V,'size':[im.width,im.height],'frames':js,
 'anims':{'xspark':{'frames':['xspark_0','xspark_1','xspark_2','xspark_1'],'fps':8},'xpuff':{'frames':['xpuff_0','xpuff_1','xpuff_2'],'fps':7}},
 'train':{**{k:G.TR[k] for k in('cx','cy','rx','ry')},'ax':25,'ay':33,'mid':[mid[0],mid[1]],'midFoot':22},'sceneLights':[list(l) for l in lights]}
json.dump(meta,open(A+'/xmas.json','w'),ensure_ascii=False,separators=(',',':'))
if '--xmas' in sys.argv: print(im.size,len(js),os.path.getsize(A+'/xmas.png')); sys.exit()   # 只改了礼物那张图时，后面两张不用重画
# 量长度用的鱼：宽度从 16 到 82，每隔 4 像素左右一张（名字里的数字就是这张图的宽度）
ff=[]
for sp in SPECIES:
    seen=0
    for L in range(12,110):
        p=draw(sp,L).crop()
        if p.w>=max(16,seen+4) and p.w<=83: ff.append(('%s_%d'%(sp,p.w),p,{'ax':0,'ay':0})); seen=p.w
fim,fjs=pack(ff,512); fim.save(A+'/fish.png',optimize=True)
json.dump({'image':'fish.png?'+V,'size':[fim.width,fim.height],'frames':fjs},open(A+'/fish.json','w'),separators=(',',':'))
print('fish',fim.size,len(fjs),os.path.getsize(A+'/fish.png'))
santa.build(A+'/',A+'/')
c=json.load(open(A+'/chars_xmas.json')); print(im.size,len(js),os.path.getsize(A+'/xmas.png'),os.path.getsize(A+'/chars_xmas.png'),{k:c[k] for k in c if k not in('frames',)})
