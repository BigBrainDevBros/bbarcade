"""戴圣诞帽的人：在“不戴帽子”的每一帧上盖一顶帽子，头动帽子跟着动，帽尖的毛球走路时颠一下。"""
import json,sys
from px import *
P={'a':OUT,'r':'#D9483B','h':'#F0705C','d':'#A8352E','w':'#FFFFFF','c':'#D6E2EC','s':'#B9CCDE'}
# 行从 y=-6 开始；x 和人物帧一样 24 宽
DOWN=[
'........................',
'........aaaaaa..........',
'.......arrrrrraa........',
'......arhhrrrrrraa......',
'.....arhhrrrrrrrrdaa....',
'.....arhrrrrrrrrrrdda...',
'....arhrrrrrrrrrddadda..',
'....arrrrrrrrrrrddaada..',
'....arrrrrrrrrrrrdda....',
'....arrrrrrrrrrrrdda....',
'....arrrrrrrrrrrddda....',
'...aawwwwwwwwwwwwwwaa...',
'..awwwwwwwwwwwwwwwwwca..',
'..awwwwwwwwwwwwwwwwcca..',
'..acwwcccwwwcccwwwccsa..',
'...aaccaaacccaaacccaa...',
]
POM_D=[
'.aaa.',
'awwwa',
'awwca',
'acccA',
'.aaa.',
]
SIDE=[
'........................',
'...........aaaaa........',
'........aaarrrrraa......',
'......aarrrrrrrrrra.....',
'....aaddrrrrrrrhhrra....',
'...adddrrrrrrrrrhhra....',
'..addadrrrrrrrrrrhrra...',
'..adaadrrrrrrrrrrrrra...',
'....addrrrrrrrrrrrrra...',
'....addrrrrrrrrrrrrra...',
'....adddrrrrrrrrrrrra...',
'...aawwwwwwwwwwwwwwwaa..',
'..awwwwwwwwwwwwwwwwwwca.',
'..awwwwwwwwwwwwwwwwwcca.',
'..acwwcccwwwcccwwwwccsa.',
'...aaccaaacccaaacccaaa..',
]
def hat(rows): return art(rows,P)
POM=art([r.replace('A','a') for r in POM_D],P)
def capbox(c):
    ys=[];xs=[]
    for y in range(20):
        for x in range(24):
            if c.getpixel((x,y))[:3] in ((0xD9,0x48,0x3B),(0xA8,0x35,0x2E)) and c.getpixel((x,y))[3]>0: ys.append(y); xs.append(x)
    return min(xs),min(ys)
def build(A,outdir):
    j=json.load(open(A+'chars.json')); im=Image.open(A+'chars.png').convert('RGBA')
    crop=lambda n:(lambda f:im.crop((f['x'],f['y'],f['x']+f['w'],f['y']+f['h'])))(j['frames'][n])
    names=[k[5:] for k in j['frames'] if k.startswith('h0tn/')]
    EX=6; W,H=24,32+EX
    base={d:capbox(crop('h0t1/idle_%s_0'%d)) for d in('down','up','side')}
    down=hat(DOWN); up=down.flipx(); side=hat(SIDE)
    cols=len(names); O=Image.new('RGBA',((W+1)*cols,(H+1)*j['styles']),(0,0,0,0)); fr={}
    for st in range(j['styles']):
        for i,n in enumerate(names):
            anim,d,k=n.split('_'); k=int(k)
            bx,by=capbox(crop('h0t1/'+n)); dx=bx-base[d][0]; dy=by-base[d][1]
            f=Px(W,H); f.im.paste(crop('h%dtn/%s'%(st,n)),(0,EX)); f.p=f.im.load()
            # 帽檐以上的头发全收进帽子里
            for y in range(0,EX+8+dy):
                for x in range(W): f.set(x,y,None)
            # 压在毛边两侧、露出来的黑边修掉
            bob=1 if (anim=='walk' and k%2==1) or (anim=='idle' and k in(2,3)) else 0
            h=Px(W,H); src={'down':down,'up':up,'side':side}[d]
            h.paste(src,dx,dy)
            pom={'down':(18,7),'up':(1,7),'side':(0,7)}[d]
            h.paste(POM if d!='up' else POM.flipx(),pom[0]+dx,pom[1]+dy+bob-0)
            f.paste(h,0,0)
            X,Y=i*(W+1),st*(H+1); O.paste(f.im,(X,Y)); fr['h%dt4/%s'%(st,n)]=dict(x=X,y=Y,w=W,h=H,ax=12,ay=30+EX)
    O.save(outdir+'chars_xmas.png',optimize=True)
    json.dump({'image':'chars_xmas.png','size':[O.width,O.height],'hat':4,'frames':fr},open(outdir+'chars_xmas.json','w'),separators=(',',':'))
    return O,fr
