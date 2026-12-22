"""拆礼物那一幕的背景：夜里、雪地、镇中心大圣诞树的下半截。240×128。灯的位置另外交出去，让游戏里闪。"""
from px import *
import random
G='#3E8948';GD='#2F6E3C';GDD='#1F4A2A';GH='#5BA85A';GL='#7CC576'
R='#D9483B';RD='#A8352E';RH='#F0705C';Y='#F5CB52';YD='#C98A2B';YH='#FFF1A8'
W='#FFFFFF';WC='#DCE8F4';WS='#A9C1DC';WD='#7F9CC4'
W0,H0=240,128
def h2(a,b): 
    n=(a*374761393+b*668265263)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; return n^(n>>16)
def scene():
    o=Px(W0,H0); rnd=random.Random(7)
    # 夜空：五档，抖动着过渡
    sky=['#16213F','#1D2C52','#263A67','#32507F','#456C99']
    B=[[0,2],[3,1]]
    for y in range(92):
        t=y/92*4.4
        for x in range(W0):
            k=int(t+(B[y%2][x%2]/4-.4)*.9); o.set(x,y,sky[max(0,min(4,k))])
    for i in range(46):
        x,y=rnd.randrange(W0),rnd.randrange(48); o.set(x,y,'#C9DDF5' if i%3 else W)
        if i%11==0:
            for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): o.set(x+dx,y+dy,'#6F8FBE')
    # 月亮
    m=Px(W0,H0); m.ell(212,17,8.5,8.5,'#FFF4DF',lambda u,v:'#FFE2A8' if u+v>.5 else '#FFF4DF'); 
    for x,y in((209,14),(214,19),(215,18),(210,20)): m.set(x,y,'#F1DDB9')
    o.fill(lambda x,y:'#32507F' if 9<math.hypot(x-212,y-17)<12.5 and (int(x)+int(y))%2==0 else None,(196,0,230,34)); o.paste(m,0,0)
    # 远山 + 近处松林
    for x in range(W0):
        h=int(70-7*math.sin(x*.021+.6)-4*math.sin(x*.057)-2*math.sin(x*.13))
        for y in range(h,94): o.set(x,y,'#5B7CA8' if y>h+7+2*math.sin(x*.3) else '#8FAFD2' if y>h+1 else '#C9DDF5')
    for i in range(34):
        x=i*7.3+rnd.random()*4; hh=rnd.randrange(12,22); b=92
        for j in range(hh):
            w=(j%6)*.55+j*.18
            for q in range(int(-w),int(w)+1): o.set(x+q,b-hh+j,'#2B4A5E' if q<w*.3 else '#213A4C')
            if j%6==5 : o.set(x-int(w),b-hh+j-1,'#C9DDF5'); o.set(x-int(w)+1,b-hh+j-1,'#C9DDF5')
    # 雪地
    for y in range(86,H0):
        for x in range(W0):
            e=89+2*math.sin(x*.05)+1.2*math.sin(x*.13+1)
            if y<e: continue
            d=math.hypot((x-120)/1.9,(y-104)*1.25)
            c=WS if d>66 else WC if d>46 else '#EEF5FC' if d>30 else W
            if y<e+1: c=W
            if d>78: c=WD
            if h2(x,y)%23==0 : c=W if c!=W else WC
            o.set(x,y,c)
    # 房子：左右各一间，窗里亮灯
    def house(x,y,w,hh,wall,wd,roof,rd):
        a=Px(W0,H0); a.rect(x,y,w,hh,wall); a.rect(x+w-4,y,4,hh,wd); a.rect(x,y,w,2,wd)
        for k in range(3,hh,4): a.rect(x,y+k,w,1,wd) if k%8==3 else None
        for wx in(x+5,x+w-13):
            a.rect(wx,y+6,8,8,'#4A3020'); a.rect(wx+1,y+7,6,6,'#FFD96B'); a.rect(wx+1,y+7,6,1,YH); a.rect(wx+4,y+7,1,6,'#B07A4F'); a.rect(wx+1,y+10,6,1,'#B07A4F'); a.rect(wx-1,y+14,10,1,W)
        dx=x+w//2-4; a.rect(dx,y+hh-13,8,13,'#7E5131'); a.rect(dx,y+hh-13,8,1,'#D29A68'); a.set(dx+6,y+hh-6,Y)
        a.ell(dx+4,y+hh-9.5,2.6,2.6,G); a.set(dx+3,y+hh-10,R); a.set(dx+5,y+hh-9,R)
        rf=Px(W0,H0); rf.poly([(x-5,y+2),(x+4,y-16),(x+w-4,y-16),(x+w+5,y+2)],lambda X,Y_:rd if (int(Y_)-y)%5==0 else roof)
        for X in range(x-5,x+w+5):
            yb=None
            for Y_ in range(y-18,y+3):
                if rf.on(X,Y_): yb=Y_; break
            if yb is not None:
                t=4+int(1.5*math.sin(X*.7))+(3 if y-16<=yb<=y-15 else 1)
                for q in range(t): rf.set(X,yb+q,W if q<t-1 else WS)
            if X%5<2: rf.set(X,y+2,W); rf.set(X,y+3,WC)
        ch=Px(W0,H0); ch.rect(x+w-14,y-24,7,14,'#A8352E'); ch.rect(x+w-9,y-24,2,14,'#7A2622'); ch.rect(x+w-15,y-25,9,3,W); ch.outline(); a.outline(); rf.outline(); o.paste(ch,0,0); o.paste(a,0,0); o.paste(rf,0,0)
        # 檐下一串彩灯
        for k,X in enumerate(range(x-3,x+w+4,4)): o.set(X,y+4+(k%2),[R,Y,'#8CCBEE',GL][k%4])
        for X in range(x-4,x+w+4): 
            if (X*7)%5<3: o.set(X,y+hh,W); o.set(X,y+hh+1,W)
    house(4,62,40,30,'#E8C08A','#C98F5C','#B9445C','#8E3048'); house(196,64,38,28,'#D9CBB4','#B09A80','#4C7FA8','#335C80')
    # 路灯
    for lx in(56,184):
        a=Px(W0,H0); a.rect(lx,70,2,26,'#3A3F4B'); a.rect(lx-2,94,6,2,'#3A3F4B'); a.rect(lx-2,62,6,8,'#FFD96B'); a.rect(lx-1,63,3,4,YH); a.rect(lx-3,60,8,2,'#3A3F4B'); a.rect(lx-3,59,8,1,W); a.outline(); 
        o.fill(lambda x,y:'#FFE9A8' if math.hypot(x-lx-1,(y-66))<11 and (int(x)+int(y))%2==0 and math.hypot(x-lx-1,(y-66))>5 else None,(lx-12,54,lx+14,80)); o.paste(a,0,0)
    # 大树的下半截：四层裙摆，中心 x=120
    t=Px(W0,H0); cx=120; lights=[]
    t.rect(cx-8,86,16,14,'#7E5131'); t.rect(cx-8,86,4,14,'#B07A4F'); t.rect(cx+3,86,5,14,'#4A3020')
    for x in(cx-3,cx+1): t.rect(x,88,1,11,'#4A3020')
    tiers=[(-46,4,10,26),(-14,30,20,40),(8,56,28,53),(32,88,36,66)]
    def hw(tr,y): f=max(0,min(1,(y-tr[0])/(tr[1]-tr[0]))); return tr[2]+(tr[3]-tr[2])*f**1.3
    for k in range(3,-1,-1):
        tr=tiers[k]; t0,b=tr[0],tr[1]
        for y in range(max(0,t0),b+6):
            for x in range(int(cx-tr[3])-1,int(cx+tr[3])+2):
                w=hw(tr,min(y,b)); r=(x+.5-cx)/w
                if abs(r)>1: continue
                # 底边：一根根垂下来的枝尖
                p=((x-cx)%11)-5; drop=5.2-abs(p)*1.05
                arch=(1-abs(r))*3.2
                if y>b-arch+drop-1: continue
                # 针叶：斜着的短划，左亮右暗
                s=(x+(1 if r<0 else -1)*y*2+h2(x//5,y//3)%3)%9; q=h2(x,y)%100
                base=G if r<.08 else GD
                if r>.62: base=GDD
                if s==0: base=GH if r<-.1 else G if r<.45 else GD
                elif s==4: base=GD if r<.2 else GDD
                if r<-.82 and q<55: base=GL
                if y>b-arch+drop-3.2: base=GD if r<.1 else GDD
                t.set(x,y,base)
        # 枝尖上的雪
        for x in range(int(cx-tr[3]),int(cx+tr[3])+1):
            r=(x+.5-cx)/tr[3]; p=((x-cx)%11)-5
            if abs(r)>.98: continue
            drop=5.2-abs(p)*1.05; arch=(1-abs(r))*3.2; yb=int(b-arch+drop-1)
            n=h2((x-cx)//11,k*7)%10
            if abs(p)<=3 and n<8:
                for q in range(3 if abs(p)<2 else 2): t.set(x,yb-4-q+(1 if abs(p)==3 else 0),(W if q else WC) if r<.15 else (WC if q else WS))
        # 彩带：金珠子，一层一条
        ya=t0+(b-t0)*.40; 
        for i in range(0,400):
            u=i/400; x=cx-tr[3]+2*tr[3]*u; y=ya+5*u+9*math.sin(math.pi*u); w=hw(tr,y)
            if abs(x-cx)>w-1 or y<0: continue
            xi,yi=int(x),int(y)
            t.set(xi,yi,YD); 
            if xi%4<2: t.set(xi,yi-1,YH if xi%4==0 else Y); t.set(xi,yi,Y if xi%4==0 else YD)
        # 彩球
        cols=[(R,RH,RD),(Y,YH,YD),('#57A0D3','#BFE9FF','#3A73A0'),(R,RH,RD),('#8A6FB0','#B9A0DA','#5E4A80'),('#E6EEF5',W,WS)]
        n=[2,4,6,7][k]
        for i in range(n):
            r=-.8+1.6*(i+.5*(k%2)+.25)/n; y=t0+(b-t0)*(.66 if i%2 else .80); w=hw(tr,y); x=cx+r*w
            if y<4: continue
            c,ch,cd=cols[(i*2+k)%6]; bl=Px(W0,H0); bl.ell(x,y,3.7,3.7,c,lambda u,v:cd if u+v>.62 else ch if u+v<-.6 else c); bl.set(x-2,y-2,W); bl.outline(); bl.set(x-.5,y-5,Y); t.paste(bl,0,0)
        # 小灯
        for i in range([3,6,8,10][k]):
            r=-.86+1.72*((i*.618+k*.23)%1); y=t0+(b-t0)*(.2+.68*((i*.37+k*.3)%1)); w=hw(tr,y); x=int(cx+r*w); y=int(y)
            if y<3 or not t.on(x,y) or t.get(x,y)[:3] not in [rgb(c)[:3] for c in(G,GD,GDD,GH,GL)]: continue
            lights.append((x,y,(i+k)%4)); 
    # 上一层压下一层的暗影
    for k in range(3):
        b=tiers[k][1]
        for x in range(int(cx-tiers[k][3])+3,int(cx+tiers[k][3])-2):
            p=((x-cx)%11)-5; r=(x+.5-cx)/tiers[k][3]; y0=int(b-(1-abs(r))*3.2+5.2-abs(p)*1.05-1)
            for q in range(1,4):
                c=t.get(x,y0+q)[:3]
                if c in [rgb(z)[:3] for z in(G,GH,GL)]: t.set(x,y0+q,GD)
                elif c==rgb(GD)[:3]: t.set(x,y0+q,GDD)
    t.outline(); 
    for x,y,k in lights: t.set(x,y,YH)
    # 树下的影子和暖光
    o.fill(lambda x,y:'#9DB6D6' if ((x-120)/74)**2+((y-98)/7)**2<1 and (((x-120)/74)**2+((y-98)/7)**2<.72 or (int(x)+int(y))%2) else None,(40,86,200,110))
    o.paste(t,0,0)
    # 前景雪堆
    for x in range(W0):
        e=121+3*math.sin(x*.035+2)+1.5*math.sin(x*.11); 
        for y in range(int(e),H0): o.set(x,y,W if y<e+2 else WC)
    return o,lights
