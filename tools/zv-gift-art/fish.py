"""七种鱼，各画三个大小（普通 / 大 / 巨型），都是直接按像素画，不是放大。头朝左。"""
from px import *
def spline(pts,t):
    """pts: [(t,v)]，单调三次插值"""
    n=len(pts)
    if t<=pts[0][0]: return pts[0][1]
    if t>=pts[-1][0]: return pts[-1][1]
    for i in range(n-1):
        if pts[i][0]<=t<=pts[i+1][0]: break
    x0,y0=pts[i]; x1,y1=pts[i+1]; h=x1-x0; d=(y1-y0)/h
    def m(k):
        if k<=0 or k>=n-1: return None
        a=(pts[k][1]-pts[k-1][1])/(pts[k][0]-pts[k-1][0]); b=(pts[k+1][1]-pts[k][1])/(pts[k+1][0]-pts[k][0])
        return 0 if a*b<=0 else 2*a*b/(a+b)
    m0=m(i); m1=m(i+1); m0=d*1.5 if m0 is None else m0; m1=d*1.2 if m1 is None else m1
    s=(t-x0)/h
    return (2*s**3-3*s*s+1)*y0+(s**3-2*s*s+s)*h*m0+(-2*s**3+3*s*s)*y1+(s**3-s*s)*h*m1
SP={
 'crucian': dict(ramp=['#667085','#8D97A8','#B9C3CF','#E6EEF5','#FFFFFF'],fin=['#667085','#A9B5C6'],
   up=[(0,.02),(.12,.15),(.3,.27),(.45,.29),(.7,.17),(.88,.075),(1,.07)],dn=[(0,.03),(.15,.13),(.35,.22),(.5,.22),(.75,.13),(.9,.07),(1,.07)],
   tail=.24,dorsal=(.28,.72,.13),anal=(.6,.78,.10),pelvic=(.36,.12),scale=1),
 'carp': dict(ramp=['#8E4A20','#C46F2A','#E0933F','#F5B85C','#FFE2A8'],fin=['#A8452A','#E5743D'],
   up=[(0,.03),(.12,.12),(.3,.2),(.45,.21),(.7,.14),(.88,.07),(1,.065)],dn=[(0,.04),(.15,.10),(.35,.155),(.5,.155),(.75,.10),(.9,.06),(1,.06)],
   tail=.22,dorsal=(.28,.74,.10),anal=(.64,.78,.09),pelvic=(.38,.10),scale=1,barbel=1),
 'catfish': dict(ramp=['#2F3440','#3F4757','#566074','#8D97A8','#DCD6CC'],fin=['#2F3440','#566074'],
   up=[(0,.05),(.08,.11),(.2,.145),(.4,.13),(.7,.08),(.9,.05),(1,.045)],dn=[(0,.05),(.1,.10),(.25,.13),(.45,.12),(.7,.075),(.9,.045),(1,.045)],
   tail=.15,dorsal=(.27,.4,.13),anal=(.46,.9,.07),pelvic=(.3,.09),whisk=1),
 'trout': dict(ramp=['#2F6E3C','#3E8948','#7CC576','#E8E3C8','#FFF9EA'],fin=['#2F6E3C','#7CC576'],
   up=[(0,.02),(.1,.09),(.3,.145),(.45,.15),(.7,.10),(.88,.055),(1,.055)],dn=[(0,.035),(.12,.09),(.35,.135),(.5,.13),(.75,.085),(.9,.05),(1,.05)],
   tail=.19,dorsal=(.4,.58,.12),anal=(.66,.78,.08),pelvic=(.5,.08),band='#E5677D',spots='#23402B',adipose=1),
 'goldfish': dict(ramp=['#C4452A','#E5743D','#F7A03C','#FFCF62','#FFF1A8'],fin=['#D9483B','#FF9A7A'],
   up=[(0,.04),(.12,.17),(.3,.27),(.45,.27),(.65,.17),(.85,.08),(1,.07)],dn=[(0,.05),(.15,.17),(.35,.27),(.5,.26),(.7,.15),(.87,.08),(1,.07)],
   tail=.5,fancy=1,dorsal=(.25,.62,.2),anal=(.62,.76,.13),pelvic=(.36,.15),scale=1),
}
def fish(sp,L):
    d=SP[sp]; tl=d['tail']; body=L/(1+tl*.86); bl=body
    H=int(L*1.0)+16; o=Px(int(L)+22,H); cx0=10; cy=H//2
    r=d['ramp']; f0,f1=d['fin']
    up=lambda t:spline(d['up'],t)*bl; dn=lambda t:spline(d['dn'],t)*bl
    big=L>=40; mid=L>=28
    # ---- 鳍（画在身子后面）
    fin=Px(o.w,o.h)
    def finray(x,y,a,b,step):  # 鳍上的条纹
        return f1 if (int(x*1.0+y*.5)%step)<step-1 else f0
    st=3 if big else 3 if mid else 99
    X=lambda t:cx0+t*bl
    # 背鳍
    a,b,h=d['dorsal']; h*=bl
    n=12; top=[(X(a+(b-a)*i/n), cy-up(a+(b-a)*i/n)-h*(math.sin(math.pi*min(1,(i/n)*.62+.12))**1.2)*(1-.45*i/n)) for i in range(n+1)]
    fin.poly([(X(a),cy)]+top+[(X(b),cy)],lambda x,y:finray(x,y,a,b,st))
    # 臀鳍
    a,b,h=d['anal']; h*=bl
    fin.poly([(X(a),cy),(X(a)+h*.2,cy+dn(a)+h),(X(b),cy+dn(b)+h*(.75 if d.get('whisk') else .35)),(X(b),cy)],lambda x,y:finray(x,y,a,b,st))
    # 腹鳍
    a,h=d['pelvic']; h*=bl
    fin.poly([(X(a),cy),(X(a)+h*.25,cy+dn(a)+h),(X(a)+h*1.1,cy+dn(a)+h*.55),(X(a)+h*1.1,cy)],lambda x,y:finray(x,y,a,b,st))
    if d.get('adipose'): fin.poly([(X(.74),cy),(X(.76),cy-up(.75)-bl*.05),(X(.82),cy-up(.8)-bl*.02),(X(.84),cy)],f0)
    # 尾巴
    T=tl*bl; e=X(1)-1; hh=bl*{'crucian':.17,'carp':.17,'catfish':.115,'trout':.135,'goldfish':.30}[sp]
    root=up(1)
    if d.get('fancy'):   # 金鱼：两片飘着的大尾巴
        fin.poly([(e-2,cy-root),(e+T*.35,cy-hh*.95),(e+T*.75,cy-hh*1.15),(e+T,cy-hh*.75),(e+T*.82,cy-hh*.25),(e+T*.45,cy+1),(e-2,cy+root)],lambda x,y:finray(x,y,0,0,st))
        fin.poly([(e-2,cy-root),(e+T*.4,cy-1),(e+T*.8,cy+hh*.35),(e+T*.95,cy+hh*.95),(e+T*.62,cy+hh*1.25),(e+T*.28,cy+hh*.8),(e-2,cy+root)],lambda x,y:finray(x,y,0,0,st))
    else:
        nt=.55 if sp!='catfish' else .85
        fin.poly([(e-2,cy-root),(e+T*.55,cy-hh*.8),(e+T,cy-hh),(e+T*.92,cy-hh*.45),(e+T*nt,cy),(e+T*.92,cy+hh*.45),(e+T,cy+hh),(e+T*.55,cy+hh*.8),(e-2,cy+root)],lambda x,y:finray(x,y,0,0,st))
    o.paste(fin,0,0)
    # ---- 身子
    def bodyc(x,y):
        t=(x-cx0)/bl
        if t<0 or t>1: return None
        u=up(t); w=dn(t); v=(y-cy)
        if v<-u or v>w: return None
        k=-1+2*(v+u)/(u+w)   # -1 背 … 1 肚子
        head=t<.24
        c=r[2]
        if k<-.62: c=r[0]
        elif k<-.2: c=r[1]
        elif k<.28: c=r[2]
        elif k<.66: c=r[3]
        else: c=r[4]
        if d.get('band') and .08<t<.97 and -.14<k<.2 and not head: c=d['band']
        # 高光：背上靠前一条
        if -.56<k<-.36 and .3<t<.56 and not d.get('band') and not d.get('whisk'): c=r[2]
        if d.get('scale') and .27<t<.9 and -.6<k<.55:   # 鳞片：错开的小弧
            s=4 if big else 3
            if mid and (int(x)+ (int(y)//2%2)*(s//2))%s==0 and int(y)%2==0: c=r[max(0,r.index(c)-1)]
        if d.get('spots') and .14<t<.9 and k<-.18:
            q=(int(x)*7+int(y)*13)%(17 if big else 13)
            if (int(x)+int(y)*3)%5==0 and int(y)%2==0: c=d['spots']
        return c
    o.fill(bodyc)
    # 鳃盖
    g=.24
    for y in range(int(cy-up(g)*.62),int(cy+dn(g)*.72)+1):
        q=(y-cy)/(bl*.13); x=X(g)+bl*.028*(1-q*q)
        o.set(x,y,r[0] if sp!='catfish' else r[0])
        if big: o.set(x-1,y,r[min(4,3)] if y<cy+2 else r[4]) if sp not in('catfish','trout') else None
    # 胸鳍
    pw=bl*.12; px=X(.30); py=cy+dn(.3)*.35
    o.poly([(px,py-1),(px+pw,py+pw*.15),(px+pw*.9,py+pw*.75),(px+pw*.3,py+pw*.5)],lambda x,y:f1 if (int(x+y)%3 or not big) else f0)
    if mid: o.line(px,py-1,px+pw*.9,py+pw*.1,f0)
    # 眼睛
    ex=X(.12 if sp!='catfish' else .1); ey=cy-up(.12)*(.32 if sp!='catfish' else .28)
    if big:
        o.rect(ex-2,ey-2,4,4,'#FFFFFF'); o.set(ex-2,ey-2,r[1]); o.set(ex+1,ey-2,r[1]); o.set(ex-2,ey+1,r[2]); o.set(ex+1,ey+1,r[2]); o.rect(ex-1,ey-1,2,2,OUT); o.set(ex-1,ey-1,'#FFFFFF')
    elif mid: o.rect(ex-1,ey-1,3,3,'#FFFFFF'); o.rect(ex,ey-1,2,2,OUT); 
    else: o.set(ex,ey,OUT); o.set(ex+1,ey,OUT) if L>22 else None; o.set(ex,ey-1,'#FFFFFF') if L>22 else None
    # 嘴
    o.set(X(0)+1,cy+1,OUT); o.set(X(0)+2,cy+1,OUT) if mid else None
    if big: o.set(X(0)+3,cy+2,r[0])
    o.outline(OUT)
    if d.get('whisk'):   # 鲶鱼的长胡子
        k=bl*.17
        for sgn,ln in((1,1.0),(-1,.8)):
            pts=[(X(.03)-k*ln*s, cy+2+sgn*(k*.75*s*s if sgn>0 else k*1.0*s)) for s in [i/8 for i in range(9)]]
            for p,q in zip(pts,pts[1:]): o.line(*p,*q,OUT)
        if mid:
            pts=[(X(.09)+k*.1*s, cy+dn(.1)+k*.55*s) for s in(0,.5,1)]
            for p,q in zip(pts,pts[1:]): o.line(*p,*q,OUT)
    if d.get('barbel') and mid: o.set(X(.02),cy+dn(.05)+2,OUT); o.set(X(.02)-1,cy+dn(.05)+3,OUT)
    return o.crop()
def eel(L):
    """鳗鱼：细长，扭两个弯，背上一条长鳍连到尾巴"""
    big=L>=40; mid=L>=28
    th=L*.066; H=int(L*.62)+12; o=Px(int(L)+12,H); cy=H/2
    n=int(L*7); C=[]
    for i in range(n+1):
        t=i/n; x=5+t*L*.98; y=cy+math.sin(t*math.pi*2.7+2.7)*L*.115*(.55+.6*min(1,t*2))
        w=th*(1.12 if t<.1 else 1.12-.12*min(1,(t-.1)*8))*(1-(max(0,t-.5)/.5)**1.8*.88)*(min(1,.6+t*7))
        C.append((x,y,w,t))
    R=['#23272F','#3A3F4B','#59647A','#8D97A8','#F0DDB0']; FN='#4F8C96'
    def nrm(i):
        x2,y2=C[min(n,i+2)][:2]; x1,y1=C[max(0,i-2)][:2]; dx,dy=x2-x1,y2-y1; q=math.hypot(dx,dy) or 1
        return -dy/q,dx/q
    fh=2.4 if big else 1.7 if mid else 1.1
    for i,(x,y,w,t) in enumerate(C):
        if t>.22:
            nx,ny=nrm(i); k=min(1,(t-.22)*7)
            for q in range(0,4): o.set(x-nx*(w+fh*k*q/3)+0,y-ny*(w+fh*k*q/3),FN if (i//(7 if big else 5))%3 or not mid else '#3B6F7A')
            if t>.5:
                for q in range(0,3): o.set(x+nx*(w+fh*.6*q/2),y+ny*(w+fh*.6*q/2),FN)
    best={}
    for i,(x,y,w,t) in enumerate(C):
        nx,ny=nrm(i)
        for Y in range(int(y-w-1),int(y+w+2)):
            for X in range(int(x-w-1),int(x+w+2)):
                ux,uy=X+.5-x,Y+.5-y; D=math.hypot(ux,uy)
                if D<=w and (best.get((X,Y),(9e9,))[0]>D): best[(X,Y)]=(D,(ux*nx+uy*ny)/max(w,.8),t)
    for (X,Y),(D,k,t) in best.items():
        c=R[1] if k<-.4 else R[2] if k<.15 else R[3] if k<.4 else R[4]
        if big and -.3<k<.1 and int(t*46)%4==0 and t>.2: c=R[3]
        o.set(X,Y,c)
    x,y,w,t=C[int(n*.15)]
    if mid: o.poly([(x,y-1),(x+L*.075,y+L*.005),(x+L*.055,y+L*.055)],FN)
    o.outline(OUT)
    x,y,w,t=C[int(n*.06)]
    if big: o.rect(x-1,y-3,3,3,'#FFFFFF'); o.rect(x-1,y-2,2,2,OUT)
    elif mid: o.rect(x,y-2,2,2,'#FFFFFF'); o.set(x,y-1,OUT)
    else: o.set(x,y-1,'#FFFFFF')
    x,y,w,t=C[0]
    for q in range(3 if big else 2 if mid else 0): o.set(x+q-1,y+1,OUT)
    return o.crop()
def shrimp(L):
    """河虾：弓着背，长须往前甩"""
    big=L>=40; mid=L>=28
    R=['#A8354E','#D9566E','#F0808F','#F9B3B8','#FFE3DE']
    W=int(L)+18; H=int(L*.95)+14; o=Px(W,H)
    n=int(L*6); C=[]; r=L*.29; cx=W*.5+1; cy=H*.52
    # 身子：一段弧，头在左上，尾巴卷到左下
    for i in range(n+1):
        t=i/n; a=math.radians(-168+t*262); rr=r*(1.12-.18*t)
        x=cx+math.cos(a)*rr*1.12; y=cy+math.sin(a)*rr
        w=L*.115*(1.12 if t<.3 else 1.12-(t-.3)*.95)*(min(1,.45+t*4.5))
        C.append((x,y,w,t,a))
    best={}
    for x,y,w,t,a in C:
        for Y in range(int(y-w-1),int(y+w+2)):
            for X in range(int(x-w-1),int(x+w+2)):
                D=math.hypot(X+.5-x,Y+.5-y)
                if D<=w and best.get((X,Y),(9e9,))[0]>D: best[(X,Y)]=(D,((X+.5-x)*math.cos(a)+(Y+.5-y)*math.sin(a))/w,t)
    # 腿（先画，在身子下面）
    legs=Px(W,H)
    for q in ([.2,.27,.34,.44,.54,.64] if mid else [.24,.4,.56]):
        x,y,w,t,a=C[int(n*q)]; k=L*(.13 if q<.4 else .09); ix,iy=x-math.cos(a)*w*.8,y-math.sin(a)*w*.8
        legs.line(ix,iy,ix-math.cos(a+.5)*k,iy-math.sin(a+.5)*k,R[1]); 
        if big: legs.line(ix+1,iy,ix+1-math.cos(a+.5)*k,iy-math.sin(a+.5)*k,R[2])
    # 尾扇
    x,y,w,t,a=C[-1]; k=L*.17
    for da in(-.55,0,.55):
        b=a+math.pi/2+da; ex,ey=x+math.cos(b)*k,y+math.sin(b)*k; p=b+math.pi/2; q=k*.3
        o.poly([(x,y),(ex+math.cos(p)*q,ey+math.sin(p)*q),(ex+math.cos(b)*q*.6,ey+math.sin(b)*q*.6),(ex-math.cos(p)*q,ey-math.sin(p)*q)],R[1] if da else R[2])
    o.paste(legs,0,0) if False else None
    base=Px(W,H); base.paste(legs,0,0); base.paste(o,0,0); o=base
    seg=[.33,.43,.53,.63,.73,.83,.92]
    for (X,Y),(D,k,t) in best.items():
        c=R[1] if k>.55 else R[2] if k>.0 else R[3] if k>-.55 else R[4]
        if t<.33 and k>.25 and k<.55 and mid: c=R[3]
        for s in seg:
            if abs(t-s)<(.012 if big else .016 if mid else .02) and k>-.7: c=R[0] if k>.1 else R[1]
        o.set(X,Y,c)
    # 额剑 + 眼
    x,y,w,t,a=C[int(n*.03)]
    hx,hy=x-w*.1,y+w*.25
    o.poly([(x+w*.9,y-w*1.0),(x-L*.13,y-w*.55),(x-L*.13,y-w*.25),(x+w*.4,y-w*.2)],R[1])
    o.outline(OUT)
    if big: o.rect(hx,hy-2,3,3,OUT); o.set(hx,hy-2,'#FFFFFF')
    elif mid: o.rect(hx,hy-1,2,2,OUT)
    else: o.set(hx,hy,OUT)
    # 长须
    for sg,ln in((-1,.30),(1,.36)):
        pts=[(x-w*.6-L*ln*.55*s, y+w*.2+(-(L*.30)*s if sg<0 else L*.26*s*s)) for s in [i/8 for i in range(9)]]
        for p,q in zip(pts,pts[1:]): o.line(*p,*q,R[0])
    return o.crop()
def draw(sp,L): return eel(L) if sp=='eel' else shrimp(L*.86) if sp=='shrimp' else fish(sp,L)
SPECIES=['crucian','carp','shrimp','catfish','trout','eel','goldfish']
