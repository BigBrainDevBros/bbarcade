"""三件礼品的大图、家里摆的样子、礼物盒、图标、漂浮的小礼物、小火车各方向"""
from px import *
R='#D9483B';RD='#A8352E';RH='#F0705C';RDD='#7A2622'
W='#FFFFFF';WC='#E6EEF5';WS='#B9CCDE'
G='#3E8948';GD='#2F6E3C';GH='#5BA85A';GL='#7CC576'
Y='#F5CB52';YD='#C98A2B';YH='#FFF1A8'
B='#57A0D3';BD='#3A73A0';BH='#8CCBEE';BL='#BFE9FF'
BR='#B07A4F';BRD='#7E5131';BRDD='#4A3020';BRH='#D29A68'
K='#3A3F4B';KH='#667085';KL='#8D97A8'
# ------------------------------------------------ 圣诞帽
def hat_big():
    """约 46×40：帽身往右倒，帽尖毛球垂下来"""
    o=Px(56,48)
    body=[(9,33),(10,25),(13,17),(18,10),(24,6),(31,5),(37,8),(42,13),(46,19),(48,25),(45,27),(42,22),(39,19),(37,19),(38,25),(39,33)]
    def c(x,y):
        u=(x-9)/30
        if x>40: return RD if y>18+(x-40)*.55 else R
        if u>.86 or (y>28 and u>.72): return RD
        if u<.12: return RD
        if .16<u<.42 and y>9 and (x-(12+ (33-y)*.28))<5 and x>12+(33-y)*.28: return RH
        return R
    o.poly(body,c)
    # 褶皱
    for a,b in(((35,17),(31,24)),((31,24),(33,30)),((28,8),(35,12)),((41,14),(44,21))): o.line(*a,*b,RD)
    for a,b in(((20,11),(26,8)),): o.line(*a,*b,RH)
    o.outline()
    # 毛边
    f=Px(56,48)
    for i,x in enumerate(range(6,43,4)): f.ell(x+.5,36+(i%2)*.6,4.2,4.6,W)
    f.rect(6,33,38,7,W)
    def shade(x,y):
        if not f.on(int(x),int(y)): return None
        k=(int(x)*1+(int(y)*2))%8
        if y>38.5: return WS if k<5 else WC
        if y>36.5 and k<4: return WC
        return None
    f.fill(shade)
    for x,y in((10,35),(17,34),(25,35),(33,34),(40,36),(13,37),(29,37)): f.set(x,y,WC); f.set(x+1,y+1,WC)
    f.outline(); o.paste(f,0,0)
    # 毛球
    p=Px(56,48); p.ell(46.5,30.5,5.2,5.2,W,lambda u,v:WS if u*.6+v>.62 else WC if u*.6+v>.25 else W)
    p.set(43,28,W); p.set(48,33,WS); p.outline(); o.paste(p,0,0)
    return o.crop()
# ------------------------------------------------ 雪花水晶球
def globe(size,phase=0,base=True):
    """size=big 40×46；small 摆在家里 16×22"""
    if size=='big':
        o=Px(48,54); cx,cy,r=24,21,18.5
        def g(x,y):
            u=(x-cx)/r; v=(y-cy)/r; q=u*u+v*v
            if q>1: return None
            if v>.52: return W if v<.62+.05*math.sin(x) else WC
            c='#3A73A0' if v<-.45 else '#4C8FC2' if v<-.05 else '#79BCE4' if v<.3 else '#BFE9FF'
            return c
        o.fill(g)
        # 远山
        for x in range(7,42):
            h=32-int(3+2.5*math.sin(x*.33)+1.6*math.sin(x*.9))
            for y in range(h,33):
                if (x+.5-cx)**2+(y+.5-cy)**2<r*r: o.set(x,y,'#A9D6EF')
        # 小屋
        hx,hy=11,24
        o.rect(hx,hy,9,8,BRH); o.rect(hx,hy,9,1,BR); o.rect(hx,hy,1,8,BR)
        o.rect(hx+2,hy+3,2,3,Y); o.rect(hx+6,hy+3,2,5,BRD); o.set(hx+2,hy+3,YH)
        o.poly([(hx-2,hy+1),(hx+4.5,hy-6),(hx+11,hy+1)],W); o.poly([(hx+1,hy+1),(hx+4.5,hy-2.6),(hx+8,hy+1)],R)
        for i in range(-1,11): 
            if i%3==0: o.set(hx+i,hy+1,WC)
        # 圣诞树
        tx=29
        for k,(y,w) in enumerate(((11,3),(15,5),(20,7))):
            for j in range(6 if k<2 else 8):
                ww=min(w,1+j*(w/5))
                for i in range(int(-ww),int(ww)+1):
                    o.set(tx+i,y+j,GD if i>ww*.35 else GH if i<-ww*.35 and j%2 else G)
        o.rect(tx-1,28,3,4,BRD)
        for x,y in((28,16),(31,19),(26,20),(29,23),(33,25),(25,26)): o.set(x,y,[R,Y,BL][(x+y)%3])
        o.rect(tx-1,8,3,3,Y); o.set(tx,7,Y); o.set(tx,9,YH)
        for x,y in((26,14),(27,14),(24,19),(25,19),(32,18),(22,26),(23,26),(35,24)): o.set(x,y,W)
        # 雪花
        for i in range(20):
            x=8+(i*37)%33; y=4+((i*23+phase*4)%26)
            if (x+.5-cx)**2+(y+.5-cy)**2<(r-2)**2 and o.get(x,y)[:3] not in(rgb(R)[:3],rgb(BRH)[:3]): o.set(x,y,W)
        # 玻璃：右下暗边、左上亮边
        def rim(x,y):
            u=(x-cx)/r; v=(y-cy)/r; q=u*u+v*v
            if .86<q<=1:
                if u+v<-.55: return '#E9F8FF'
                if u+v>.5: return '#5F9EC6'
            return None
        o.fill(rim)
        for x,y in((12,10),(13,9),(14,8),(11,12),(11,13),(12,11),(16,7),(17,7)): o.set(x,y,W)
        o.set(35,31,'#E9F8FF'); o.set(36,30,'#E9F8FF')
        b=Px(48,54)
        for y,(a,z,c) in enumerate([(12,36,BR),(11,37,BRH),(10,38,BR),(9,39,BRH),(9,39,BR),(9,39,BR),(8,40,BRD),(8,40,BRD)]):
            b.rect(a,39+y,z-a,1,c); b.rect(z-4,39+y,4,1,BRD if c!=BRD else BRDD); b.set(a+1,39+y,BRH if c!=BRD else BR)
        # 底座金牌：一片雪花
        b.rect(20,41,9,5,Y); b.rect(20,45,9,1,YD); b.rect(20,41,9,1,YH); 
        for x,y in((24,42),(24,43),(24,44),(23,43),(25,43),(22,42),(26,42),(22,44),(26,44)): b.set(x,y,YD)
        o.outline()
        
        q=Px(48,54); q.paste(b.outline(),0,0); t=Px(48,54); t.paste(q,0,0); t.paste(o,0,0)
        # 球坐在底座里：底座上沿压住球
        for x in range(12,36): t.set(x,39,BRH if x<32 else BR)
        for x in range(11,37): t.set(x,38,OUT) if not (12<=x<36) else t.set(x,38,'#F1DDB9' if x<20 else BRH)
        return t.crop()
    o=Px(18,24); cx,cy,r=9,9,7.2
    def g(x,y):
        u=(x-cx)/r; v=(y-cy)/r; q=u*u+v*v
        if q>1: return None
        if v>.45: return W
        return '#4C8FC2' if v<-.25 else '#79BCE4' if v<.15 else '#BFE9FF'
    o.fill(g)
    for x,y,c in((9,5,Y),(9,6,G),(8,7,GH),(9,7,G),(10,7,GD),(8,8,G),(9,8,G),(10,8,GD),(7,9,GH),(8,9,G),(9,9,R),(10,9,G),(11,9,GD),(7,10,G),(8,10,Y),(9,10,G),(10,10,G),(11,10,GD),(6,11,GH),(7,11,G),(8,11,G),(9,11,G),(10,11,R),(11,11,GD),(12,11,GD),(9,12,BRD),(5,10,RD),(5,11,BRH),(4,11,R),(6,10,R)): o.set(x,y,c)
    for i in range(9):
        x=3+(i*5)%12; y=3+((i*7+phase*2)%9)
        if (x+.5-cx)**2+(y+.5-cy)**2<(r-.6)**2: o.set(x,y,W)
    for x,y in((4,5),(5,4),(6,3)): o.set(x,y,'#E9F8FF')
    o.outline()
    b=Px(18,24); b.rect(4,16,10,1,BRH); b.rect(3,17,12,1,BR); b.rect(3,18,12,2,BR); b.rect(2,20,14,1,BRD); b.rect(11,17,4,3,BRD); b.rect(7,17,4,2,Y); b.set(8,18,YD); b.set(9,17,YH)
    b.outline(); t=Px(18,24); t.paste(b,0,0); t.paste(o,0,0)
    for x in range(5,13): t.set(x,16,BRH)
    return t
# ------------------------------------------------ 玩具小火车
def loco_big():
    """车头 + 一节装礼物的车厢，开在一段木轨上。约 64×40"""
    o=Px(76,48)
    a=Px(76,48)
    # 车头（朝左）
    a.rect(10,17,20,11,R); a.rect(10,17,20,2,RH); a.rect(10,25,20,3,RD); a.rect(10,17,2,11,RDD); a.rect(12,17,2,11,Y); a.rect(13,17,1,11,YD)
    a.rect(22,17,2,11,Y); a.rect(23,17,1,11,YD)
    a.rect(6,20,4,6,K); a.rect(6,20,4,1,KH); a.rect(5,21,1,4,Y)     # 车灯
    a.rect(14,9,6,8,G); a.rect(14,9,2,8,GH); a.rect(18,9,2,8,GD); a.rect(12,6,10,4,G); a.rect(12,6,10,1,GL); a.rect(19,7,3,3,GD)   # 烟囱
    a.rect(24,13,4,4,Y); a.rect(24,13,4,1,YH); a.rect(27,14,1,3,YD)   # 铃铛
    a.rect(30,8,12,20,G); a.rect(30,8,2,20,GH); a.rect(39,8,3,20,GD); a.rect(33,12,6,7,YH); a.rect(33,12,6,1,W); a.rect(33,18,6,1,Y); a.rect(38,12,1,7,Y)
    a.rect(28,4,16,4,R); a.rect(28,4,16,1,RH); a.rect(28,7,16,1,RD)
    a.rect(33,21,6,5,GD); a.rect(34,22,4,3,G)
    for x in range(28,44,1): a.set(x,3,W); 
    for x in(29,33,34,38,42): a.set(x,4,W)
    a.rect(8,28,35,3,K); a.rect(8,28,35,1,KH)
    a.poly([(3,34),(9,28),(9,34)],KL)
    # 车厢
    a.rect(49,18,20,10,B); a.rect(49,18,20,2,BH); a.rect(49,25,20,3,BD); a.rect(66,18,3,10,BD)
    for x in(54,60): a.rect(x,18,1,10,BD)
    a.rect(48,28,22,3,K); a.rect(48,28,22,1,KH); a.rect(43,29,5,2,KH)
    a.outline()
    # 礼物堆在车厢里（在车厢后面一层）
    g=Px(76,48)
    g.rect(50,10,7,9,Y); g.rect(53,10,2,9,R); g.rect(50,10,7,1,YH); g.rect(56,11,1,8,YD); g.set(52,9,R); g.set(53,8,R); g.set(55,9,R); g.set(54,8,R)
    g.rect(58,12,9,7,R); g.rect(61,12,2,7,W); g.rect(58,12,9,1,RH); g.rect(66,13,1,6,RD); g.set(60,11,W); g.set(61,10,W); g.set(63,10,W); g.set(64,11,W)
    g.outline(); o.paste(g,0,0); o.paste(a,0,0)
    # 轮子
    def wheel(cx,cy,r):
        w=Px(76,48); w.ell(cx,cy,r,r,K); w.ell(cx,cy,r-1,r-1,Y,lambda u,v:YH if u+v<-.5 else YD if u+v>.6 else Y); w.ell(cx,cy,r-2.6,r-2.6,R) if r>4.5 else w.set(cx-.5,cy-.5,R)
        w.outline(); o.paste(w,0,0)
    wheel(15,34,4); wheel(24,34,4); wheel(36,32.5,5.6); wheel(54,34,4); wheel(64,34,4)
    o.rect(15,34,21,1,KL)
    # 轨道
    t=Px(76,48)
    for x in range(2,74,6): t.rect(x,41,4,4,BR); t.rect(x,41,4,1,BRH); t.rect(x+3,42,1,3,BRD)
    t.rect(1,39,74,2,KL); t.rect(1,39,74,1,'#C9D2DE'); t.outline(); 
    q=Px(76,48); q.paste(t,0,0); q.paste(o,0,0)
    # 烟：三团雪白的
    s=Px(76,48)
    for cx,cy,r in((19,2.6,2.6),(25,.8,1.8)): s.ell(cx,cy,r,r,W,lambda u,v:WC if v>.3 else W)
    s.outline(); f=Px(76,48); f.paste(s,0,0); f.paste(q,0,0)
    return f.crop()
# 轨道：3×2 格（48×32），椭圆木轨，中间一棵小圣诞树和小房子
TR=dict(cx=24,cy=17.5,rx=19,ry=10.5)
def track(part='all'):
    o=Px(50,36); cx,cy,rx,ry=TR['cx'],TR['cy'],TR['rx'],TR['ry']
    # 雪地毯
    def carpet(x,y):
        u=(x-cx)/(rx+4.2); v=(y-cy)/(ry+4.2); q=abs(u)**2.6+abs(v)**2.6
        if q>1: return None
        if q>.86: return WS if v>.2 else WC
        return W if (int(x)*5+int(y)*3)%11 else WC
    o.fill(carpet); o.outline('#8FA9BF')
    n=26
    for i in range(n):   # 枕木
        a=i/n*2*math.pi; x=cx+math.cos(a)*rx; y=cy+math.sin(a)*ry; nx,ny=math.cos(a)*ry,math.sin(a)*rx; q=math.hypot(nx,ny); nx/=q; ny/=q
        for k in range(-3,4): o.set(x+nx*k,y+ny*k,BR if k<2 else BRD)
    for d,c in((-1.7,KH),(1.7,KH)):
        for i in range(400):
            a=i/400*2*math.pi; o.set(cx+math.cos(a)*(rx+d),cy+math.sin(a)*(ry+d),c)
    # 中间：小树、小屋、小礼物
    t=Px(50,36); tx=20
    for k,(y,w) in enumerate(((5,2),(8,3.4),(12,4.6))):
        for j in range(5):
            ww=min(w,.6+j*(w/3.6))
            for i in range(int(-ww),int(ww)+1): t.set(tx+i,y+j,GD if i>ww*.3 else GH if i<-ww*.4 else G)
    t.rect(tx,17,1,3,BRD); t.rect(tx-1,17,1,2,BRD)
    for x,y in((19,8),(21,10),(18,12),(22,14),(19,15)): t.set(x,y,[R,Y,BL][(x*2+y)%3])
    t.set(tx,3,Y); t.set(tx,4,YH); t.set(tx-1,4,Y); t.set(tx+1,4,Y)
    t.rect(27,14,7,6,BRH); t.rect(33,15,1,5,BR); t.rect(28,16,2,2,Y); t.rect(31,16,2,4,BRD)
    t.poly([(25,15),(30.5,8.6),(36,15)],W); t.poly([(27.6,15),(30.5,11.6),(33.4,15)],R)
    t.rect(23,17,3,3,R); t.set(24,17,Y); t.set(24,18,Y); t.set(24,19,Y)
    t.outline()
    if part=='mid': return t
    if part=='all': o.paste(t,0,0)
    return o
def loco(a,car=0):
    """俯视的小车头 / 车厢，按行进方向画 8 个方向，约 11×10"""
    o=Px(15,14); c0,c1,c2=(R,RH,RD) if not car else ((B,BH,BD) if car==1 else (Y,YH,YD))
    dx,dy=math.cos(a),math.sin(a)*.8; cx,cy=7.5,8
    L=4.2 if not car else 3.2; Wd=2.3
    q=math.hypot(dx,dy); ux,uy=dx/q,dy/q
    # 底盘（低 1 像素），再叠上车身
    def slab(oy,l,w,c):
        def f(x,y):
            X=x-cx; Y=(y-cy-oy); p=X*ux+Y*uy; r=-X*uy+Y*ux
            return c(p,r) if abs(p)<=l and abs(r)<=w else None
        o.fill(f)
    slab(1,L,Wd,lambda p,r:K); slab(0,L,Wd,lambda p,r:c2); slab(-1,L,Wd-.1,lambda p,r:c0); slab(-2,L-.3,Wd-.4,lambda p,r:c1 if abs(r)<1 else c0)
    if not car:
        # 驾驶室在后，烟囱在前
        X,Y0=cx-ux*2.2,cy-uy*2.2-3; o.rect(round(X-1.5),round(Y0-1.5),3,3,G); o.rect(round(X-1.5),round(Y0-1.5),3,1,GL)
        X,Y0=cx+ux*2.2,cy+uy*2.2-3; o.rect(round(X-1),round(Y0-2),2,3,K); o.rect(round(X-1),round(Y0-2),2,1,Y)
    else:
        X,Y0=cx,cy-3; o.rect(round(X-1.5),round(Y0-1),3,2,W if car==1 else R); o.set(round(X-.5),round(Y0-1),R if car==1 else W)
    return o.outline()
def puff(k):
    o=Px(7,7); r=[1.2,2.0,2.6][k]; o.ell(3.5,3.5,r,r,W,lambda u,v:WC if v>.25 else W); return o
# ------------------------------------------------ 礼物盒（大）三种颜色
BOX={'r':((R,RH,RD),(Y,YH,YD)),'b':((B,BH,BD),(W,W,WS)),'g':((G,GL,GD),(R,RH,RD))}
def box(col,part='shut'):
    (c,ch,cd),(b,bh,bd)=BOX[col]; o=Px(46,48)
    y0=20
    body=Px(46,48); body.rect(6,y0+6,34,20,c); body.rect(6,y0+6,2,20,ch); body.rect(33,y0+6,7,20,cd); body.rect(6,y0+24,34,2,cd)
    # 花纹
    for x,y in((11,31),(15,37),(11,43),(29,31),(31,38),(28,43)): 
        if y<y0+25: body.set(x,y,bh); body.set(x-1,y,ch if col!='b' else BH); body.set(x+1,y,ch); body.set(x,y-1,ch); body.set(x,y+1,ch)
    body.rect(19,y0+6,8,20,b); body.rect(19,y0+6,2,20,bh); body.rect(25,y0+6,2,20,bd); body.rect(6,y0+6,34,2,cd); body.rect(19,y0+6,8,2,bd)
    lid=Px(46,48); lid.rect(4,y0,38,6,c); lid.rect(4,y0,38,2,ch); lid.rect(35,y0,7,6,cd); lid.rect(4,y0+5,38,1,cd); lid.rect(18,y0,10,6,b); lid.rect(18,y0,10,1,bh); lid.rect(25,y0,3,6,bd)
    bow=Px(46,48)
    for s in(-1,1):
        pts=[(23,y0-1),(23+s*5,y0-9),(23+s*12,y0-12),(23+s*15,y0-7),(23+s*11,y0-1)]
        bow.poly(pts,lambda x,y,s=s:bh if (y<y0-8 and s<0) else bd if (y>y0-4 or (s>0 and abs(x-23)>11)) else b)
        bow.poly([(23+s*4,y0-3),(23+s*7,y0-7),(23+s*11,y0-7),(23+s*10,y0-3)],bd)
    bow.outline(); bow.rect(20,y0-5,6,6,b); bow.rect(20,y0-5,6,1,bh); bow.rect(24,y0-4,2,5,bd)
    for x,y in((19,y0-5),(19,y0-4),(19,y0-3),(19,y0-2),(19,y0-1),(26,y0-5),(26,y0-4),(26,y0-3),(26,y0-2),(26,y0-1)): bow.set(x,y,OUT)
    for x in range(20,26): bow.set(x,y0-6,OUT)
    if part=='body':
        body.rect(8,y0+4,30,3,RDD if col=='r' else GD if col=='g' else BD); inner={'r':'#5E1D1A','b':'#24506F','g':'#1F4A2A'}[col]
        body.rect(6,y0+3,34,4,inner); body.rect(6,y0+3,34,1,cd); body.outline(); return body
    if part=='lid': lid.outline(); lid.paste(bow,0,0); return lid
    body.outline(); lid.outline(); o.paste(body,0,0); o.paste(lid,0,0); o.paste(bow,0,0); return o
def mini(col='r'):
    """树下漂着的小礼物 12×13"""
    (c,ch,cd),(b,bh,bd)=BOX[col]; o=Px(14,15); o.rect(2,7,10,6,c); o.rect(10,7,2,6,cd); o.rect(1,5,12,2,ch); o.rect(11,5,2,2,cd); o.rect(6,5,2,8,b); o.set(7,9,bd)
    for x,y in((5,4),(4,3),(5,2),(6,3),(8,4),(9,3),(8,2),(7,3)): o.set(x,y,b)
    return o.outline()
def spark(k):
    o=Px(7,7); 
    for i in range(k+1): 
        for dx,dy in((i,0),(-i,0),(0,i),(0,-i)): o.set(3+dx,3+dy,W if i<2 else YH)
    return o
# ------------------------------------------------ 16×16 图标
def ic_hat():
    return art([
'................','......aaaaa.....','.....arrrrraa...','....ahrrrrrrda..','...ahrrrrrrrdda.','...arrrrrrrdaada','...arrrrrrrda.a.','..arrrrrrrrdaaa.','..arrrrrrrrdawwa','..arrrrrrrddawca','.awwwwwwwwwwaaa.','awwwwwwwwwwwca..','awcwwcwwwcwcca..','.accaccaccacca..','..aa.aa.aa.aa...','................'],
     {'a':OUT,'r':R,'h':RH,'d':RD,'w':W,'c':WS})
def ic_globe():
    o=Px(16,16); g=globe('small').crop(); 
    q=Px(16,16); cx,cy,r=8,6.5,5.4
    def f(x,y):
        u=(x-cx)/r; v=(y-cy)/r
        if u*u+v*v>1: return None
        return W if v>.5 else '#4C8FC2' if v<-.2 else '#79BCE4' if v<.2 else '#BFE9FF'
    q.fill(f)
    for x,y,c in((8,3,Y),(8,4,G),(7,5,GH),(8,5,G),(9,5,GD),(7,6,G),(8,6,R),(9,6,GD),(6,7,GH),(7,7,G),(8,7,G),(9,7,Y),(10,7,GD),(6,8,G),(7,8,Y),(8,8,G),(9,8,G),(10,8,GD),(5,4,W),(11,5,W),(11,8,W),(5,7,W),(6,3,W),(10,3,W)): q.set(x,y,c)
    q.outline(); b=Px(16,16); b.rect(4,12,8,1,BRH); b.rect(3,13,10,1,BR); b.rect(3,14,10,1,BRD); b.rect(7,13,2,1,Y); b.outline(); b.paste(q,0,0); 
    return b
def ic_train():
    return art([
'................','....aa....aaaaa.','...aGGa..aRRRRRa','...agga..arrrrra','....ga...agyyga.','.aaagaaaaagyyga.','arhhhhyhhagyyga.','arrrrryrraggGga.','YrrrrryrragggGa.','addddddddagggGa.','akkkkkkkkkkkkka.','aaokaokaaakooka.','.ayyayyaaayyyya.','.ayyayyaaayyyya.','..aa.aa...aaaa..','................'],
     {'a':OUT,'r':R,'h':RH,'d':RD,'g':G,'G':GL,'y':Y,'Y':YH,'k':KH,'o':OUT,'R':R})
