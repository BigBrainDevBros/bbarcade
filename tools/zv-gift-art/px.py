"""小工具：像素画。坐标是整数像素，颜色是 '#RRGGBB'，画完再描一圈边。"""
import math
from PIL import Image
OUT='#2B2228'
def rgb(c,a=255):
    if c is None: return (0,0,0,0)
    if isinstance(c,tuple): return c if len(c)==4 else c+(255,)
    c=c.lstrip('#'); return (int(c[0:2],16),int(c[2:4],16),int(c[4:6],16),a)
class Px:
    def __init__(s,w,h): s.w=w; s.h=h; s.im=Image.new('RGBA',(w,h),(0,0,0,0)); s.p=s.im.load()
    def set(s,x,y,c,a=255):
        x=int(x); y=int(y)
        if 0<=x<s.w and 0<=y<s.h: s.p[x,y]=rgb(c,a)
    def get(s,x,y): return s.p[x,y] if 0<=x<s.w and 0<=y<s.h else (0,0,0,0)
    def on(s,x,y): return s.get(x,y)[3]>0
    def rect(s,x,y,w,h,c,a=255):
        for j in range(int(y),int(y+h)):
            for i in range(int(x),int(x+w)): s.set(i,j,c,a)
    def fill(s,fn,box=None):
        """fn(x,y) → 颜色或 None，像素中心取值"""
        x0,y0,x1,y1=box or (0,0,s.w,s.h)
        for y in range(int(y0),int(y1)):
            for x in range(int(x0),int(x1)):
                c=fn(x+.5,y+.5)
                if c is not None: s.set(x,y,c)
    def ell(s,cx,cy,rx,ry,c,shade=None):
        def f(x,y):
            u=(x-cx)/rx; v=(y-cy)/ry
            if u*u+v*v>1: return None
            return shade(u,v) if shade else c
        s.fill(f,(cx-rx-1,cy-ry-1,cx+rx+2,cy+ry+2))
    def poly(s,pts,c):
        n=len(pts); xs=[p[0] for p in pts]; ys=[p[1] for p in pts]
        def f(x,y):
            ins=False; j=n-1
            for i in range(n):
                xi,yi=pts[i]; xj,yj=pts[j]
                if (yi>y)!=(yj>y) and x<(xj-xi)*(y-yi)/(yj-yi)+xi: ins=not ins
                j=i
            return (c(x,y) if callable(c) else c) if ins else None
        s.fill(f,(min(xs)-1,min(ys)-1,max(xs)+2,max(ys)+2))
    def line(s,x0,y0,x1,y1,c):
        x0,y0,x1,y1=map(lambda v:int(round(v)),(x0,y0,x1,y1)); dx=abs(x1-x0); dy=-abs(y1-y0); sx=1 if x0<x1 else -1; sy=1 if y0<y1 else -1; e=dx+dy
        while True:
            s.set(x0,y0,c)
            if (x0,y0)==(x1,y1): break
            e2=2*e
            if e2>=dy: e+=dy; x0+=sx
            if e2<=dx: e+=dx; y0+=sy
    def outline(s,c=OUT,diag=False):
        add=[]
        nb=[(1,0),(-1,0),(0,1),(0,-1)]+([(1,1),(1,-1),(-1,1),(-1,-1)] if diag else [])
        for y in range(s.h):
            for x in range(s.w):
                if s.p[x,y][3]==0 and any(s.on(x+i,y+j) for i,j in nb): add.append((x,y))
        for x,y in add: s.set(x,y,c)
        return s
    def paste(s,o,x,y):
        im=o.im if isinstance(o,Px) else o
        t=Image.new('RGBA',s.im.size,(0,0,0,0)); t.paste(im,(int(x),int(y))); s.im.alpha_composite(t); s.p=s.im.load(); return s
    def flipx(s):
        o=Px(s.w,s.h); o.im=s.im.transpose(Image.FLIP_LEFT_RIGHT); o.p=o.im.load(); return o
    def crop(s,pad=0):
        b=s.im.getbbox(); o=Px(b[2]-b[0]+2*pad,b[3]-b[1]+2*pad); o.im.paste(s.im.crop(b),(pad,pad)); o.p=o.im.load(); return o
    def scale(s,k): return s.im.resize((s.w*k,s.h*k),Image.NEAREST)
def art(rows,pal,w=None):
    w=w or max(len(r) for r in rows); o=Px(w,len(rows))
    for y,r in enumerate(rows):
        for x,ch in enumerate(r):
            if ch in pal: o.set(x,y,pal[ch])
    return o
def sheet(items,out,scale=4,cols=8,bg=(120,170,110,255),pad=2):
    its=[(i.im if isinstance(i,Px) else i) for i in items]
    cw=max(i.width for i in its)+pad; ch=max(i.height for i in its)+pad; rows=(len(its)+cols-1)//cols
    o=Image.new('RGBA',(cw*min(cols,len(its)),ch*rows),bg)
    for k,i in enumerate(its): o.alpha_composite(i,((k%cols)*cw+1,(k//cols)*ch+1))
    o.resize((o.width*scale,o.height*scale),Image.NEAREST).save(out)
def pack(frames,width=256):
    """frames: [(name, Px, meta)] → (Image, {name: {x,y,w,h,...}})，一行一行排，留 1 像素缝"""
    fs=sorted(frames,key=lambda f:(-f[1].h,-f[1].w,f[0])); x=y=rowh=0; pos={}
    for n,p,m in fs:
        if x+p.w>width: x=0; y+=rowh+1; rowh=0
        pos[n]=(x,y); x+=p.w+1; rowh=max(rowh,p.h)
    H=y+rowh; H=((H+3)//4)*4
    im=Image.new('RGBA',(width,H),(0,0,0,0)); js={}
    for n,p,m in frames:
        X,Y=pos[n]; im.paste(p.im,(X,Y)); js[n]=dict(x=X,y=Y,w=p.w,h=p.h,**m)
    return im,js
