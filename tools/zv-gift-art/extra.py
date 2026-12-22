"""鱼的大小标记（银星 / 金冠）、巨型鱼挂墙的木牌、头顶的金冠表情"""
import json
from px import *
from fish import draw, SPECIES
Y='#F5CB52';YD='#C98A2B';YH='#FFF1A8';R='#D9483B'
def crown_px(o,x,y):
    rows=['.#...#...#.','#Y#.#Y#.#Y#','#YY#YYY#YY#','#hYYYRYYYd#','#hYYYYYYYd#','.#########.']
    pal={'#':OUT,'Y':Y,'h':YH,'d':YD,'R':R}
    for j,r in enumerate(rows):
        for i,c in enumerate(r):
            if c in pal: o.set(x+i,y+j,pal[c])
def mini_crown(o,x,y):
    rows=['.#.#.#.','#Y#Y#Y#','#hYRYd#','#hYYYd#','.#####.']
    pal={'#':OUT,'Y':Y,'h':YH,'d':YD,'R':R}
    for j,r in enumerate(rows):
        for i,c in enumerate(r):
            if c in pal: o.set(x+i,y+j,pal[c])
def star(o,x,y):
    rows=['...#...','..#W#..','###W###','#WWWwc#','.#Wwc#.','#Wc#cc#','##...##']
    pal={'#':OUT,'W':'#FFFFFF','w':'#DCE8F4','c':'#A9B5C6'}
    for j,r in enumerate(rows):
        for i,c in enumerate(r):
            if c in pal: o.set(x+i,y+j,pal[c])
def icons(assets):
    im=Image.open(assets+'/items.png').convert('RGBA'); fr=json.load(open(assets+'/items.json'))['frames']; out={}
    ol=rgb(OUT)
    for sp in SPECIES:
        f=fr['item_'+sp]; src=im.crop((f['x'],f['y'],f['x']+16,f['y']+16)); b=src.getbbox()
        def base(dx,dy):
            o=Px(16,16); o.im.paste(src,(dx,dy)); o.p=o.im.load(); return o
        # 大：鱼往上挪，右下一颗银星
        o=base(-b[0],-b[1]+(1 if sp=='shrimp' else 1)); o=base(0,-(b[1]-1) if sp!='shrimp' else 0); star(o,9,9); out[sp+'_l']=o
        # 巨型：鱼往下坐，整圈金边，头上一顶金冠
        o=base(0,16-b[3]); 
        q=Px(16,16)
        for y in range(16):
            for x in range(16):
                c=o.get(x,y)
                if c[3] and c[:3]==ol[:3] and any(not o.on(x+i,y+j) for i,j in((1,0),(-1,0),(0,1),(0,-1))): q.set(x,y,YD if (x+y)>13 else '#E8B23E')
                elif c[3]: q.set(x,y,c)
        cx=9 if sp=='shrimp' else 5 if sp=='eel' else 3
        top=min(y for y in range(16) for x in range(cx+1,cx+6) if q.on(x,y))
        mini_crown(q,cx,max(0,top-4)); out[sp+'_xl']=q
    return out
def trophy(sp):
    """挂墙木牌 32×26：盾形木板、金边牌子、鱼"""
    o=Px(34,28)
    def board(x,y):
        u=(x-17)/13.8; v=(y-12.5)/11.6; q=abs(u)**3.2+abs(v)**2.6
        if q>1: return None
        if q>.80: return '#D29A68' if u+v<0 else '#7E5131'
        k=int(y)%4
        return '#A0693F' if k==0 else '#B07A4F'
    o.fill(board); 
    for L in range(30,12,-1):     # 能放进木牌的最大一条
        f=draw(sp,L).crop()
        if f.w<=24 and f.h<=17: break
    # 鱼的影子
    sh=Px(34,28); X=int(17-f.w/2); Y0=int(11.5-f.h/2)
    for y in range(f.h):
        for x in range(f.w):
            if f.on(x,y) and board(X+x+1.5,Y0+y+2.5): sh.set(X+x+1,Y0+y+2,'#6B4426')
    o.paste(sh,0,0); o.outline(); o.paste(f,X,Y0)
    p=Px(34,28); p.rect(12,21,10,4,Y); p.rect(12,21,10,1,YH); p.rect(12,24,10,1,YD); p.rect(15,22,1,1,YD); p.rect(17,22,1,1,YD); p.rect(19,22,1,1,YD); p.outline(); o.paste(p,0,0)
    return o
def emote_crown():
    """头顶的泡泡里一顶金冠，和别的表情一样大"""
    o=Px(12,12); W='#FFFFFF'
    o.rect(1,1,10,7,W); o.rect(2,8,8,1,W); o.rect(4,9,3,1,W); o.set(5,10,W); o.outline(); o.set(1,1,OUT); o.set(10,1,OUT)
    for j,r in enumerate(['h..Y..Y','hY.Y.YY','hYYYYYd','YYYRYYd','ddddddd']):
        for i,c in enumerate(r):
            if c!='.': o.set(2+i,2+j,{'h':YH,'Y':Y,'d':YD,'R':R}[c])
    return o

def flake(k):
    """帽子上飘下来的、屋里下的雪：一个点、两个点、小十字"""
    o=Px(k+1,k+1)
    if k<2: o.rect(0,0,k+1,k+1,'#FFFFFF')
    else:
        o.rect(1,0,1,3,'#FFFFFF'); o.rect(0,1,3,1,'#FFFFFF')
    if k==1: o.set(1,1,'#D5E4F4')
    return o
def pointer(d):
    """屏幕边上指路的小箭头，d = 朝向 / 45 度（0 朝右，顺时针）"""
    import math
    o=Px(15,15); a=d*math.pi/4; c,s=math.cos(a),math.sin(a)
    def f(x,y):
        u=(x-7.5)*c+(y-7.5)*s; v=-(x-7.5)*s+(y-7.5)*c
        if not (-3.4<=u<=4.6): return None
        w=(4.6-u)*0.68+0.15
        if abs(v)>w: return None
        return '#FFE28A' if v<-w*0.25 and d not in (4,) or (d==4 and v>w*.25) else '#F0A04B'
    o.fill(f); return o.outline()
