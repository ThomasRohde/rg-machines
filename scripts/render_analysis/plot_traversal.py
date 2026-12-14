"""Plot measured through-shutter coverage in two compiled OptiX kernels."""
from argparse import ArgumentParser
from pathlib import Path
from .jobs import read, require
from .media import Image, ImageDraw, font


def choose(job, name):
    require(job["schema"]=="rg-shutter-gpu/1", "Expected an OptiX shutter run")
    matches=[r for r in job["results"] if r["variant"]==name]
    require(len(matches)==1 and len(matches[0]["trials"])==24,"Missing shutter result")
    results=matches[0]
    return results, {(t["run"], t["name"]): t for t in results["trials"]}


def chart(baseline, changed, dst, first, second, labels):
    a, left=choose(baseline,first)
    b, right=choose(changed,second)
    require(baseline["raysPerVariant"]==changed["raysPerVariant"] and
            baseline["samples"]==changed["samples"],"Different measurement budgets")
    require(left.keys()==right.keys(),"Different fixtures")
    paper,ink,muted,grid,teal,copper="#f6f3eb","#153032","#496465","#d4d8d1","#007566","#b34e2a"
    image=Image.new("RGB",(1220,740),paper)
    d=ImageDraw.Draw(image)
    def label(x,y,msg,size=15,color=ink,strong=False,anchor="la"):
        d.text((x,y),msg,font=font(size,strong),fill=color,anchor=anchor)
    label(38,26,"RG    /    OPTICAL BENCH                                     08     SHUTTER TRAVERSAL",14,muted,True)
    label(38,55,"How wide is the moving edge?",33,ink,True)
    label(39,107,"White card coverage over a 1/96 s exposure. Horizontal distance is measured in pixels.",16,muted)
    legends=[("Exact rays",ink), (labels[0],copper), (labels[1],teal)]
    for i,(name,color) in enumerate(legends):
        y=41+30*i
        d.line((959,y+6,987,y+6),fill=color,width=3)
        if i==0:
            d.ellipse((970,y+3,976,y+9),fill=paper,outline=color,width=2)
        label(1003,y-4,name,16,color,True)
    panels=[("locked","Focus","Static at focus"),
            ("locked","Slide","Constant motion"),
            ("locked","Impact","Impact"),
            ("locked","Reversal","Direction reversal"),
            ("pan","Near slide","Near slide with a pan"),
            ("cut","Slide","Cut into motion")]
    for k,(run,key,title) in enumerate(panels):
        l,r=left[run,key],right[run,key]
        require(l["cpu"]==r["cpu"],"This chart needs the same reference rays")
        x0=39+(k%3)*390
        y0=165+(k//3)*216
        def pos(i,y):
            return x0+176+(i-63.5)*4, y0+142-98*y
        label(x0,y0,title,18,ink,True)
        for t in (0,.5,1.):
            y=pos(0,t)[1]
            d.line((x0,y,x0+352,y),fill=grid)
        for x in range(-40,41,20):
            label(pos(x+63.5,0)[0],y0+151,str(x),13,muted,anchor="ma")
        for p,color in [(l["gpu"],copper),(r["gpu"],teal),(l["cpu"],ink)]:
            line=[pos(i,p[i]) for i in range(20,108)]
            if color==ink:
                for x,y in line[1::3]:
                    if y<y0+141:
                        d.ellipse((x-2.7,y-2.7,x+2.7,y+2.7),fill=paper,outline=color,width=1)
            else:
                d.line(line,fill=color,width=3,joint="curve")
        label(x0,y0+179,"RMS width",14,muted)
        for j,(n,c) in enumerate([(l["width"][1],ink),(l["width"][2],copper),(r["width"][2],teal)]):
            label(x0+101+84*j,y0+178,f"{n:.2f} px",14,c,True)
    d.line((38,610,1182,610),fill=grid)
    label(38,626,"Largest difference in RMS width across 24 targets",17,ink,True)
    for k,(r,name,color) in enumerate([(a,labels[0],copper),(b,labels[1],teal)]):
        label(38+420*k,655,f"{name}     {r['worst'][1]:.4f} px",18,color,True)
    label(38,700,f"Each series uses {baseline['raysPerVariant']:,} camera rays. The analytic calculation intersects each ray with the moving plane directly.",15,muted)
    image.save(dst)


if __name__=="__main__":
    p=ArgumentParser(description=__doc__)
    p.add_argument("baseline",type=Path)
    p.add_argument("changed",type=Path)
    p.add_argument("dst",type=Path)
    p.add_argument("--variants",nargs=2,default=("default","ser"))
    p.add_argument("--labels",nargs=2,default=("Control","Reordered"))
    args=p.parse_args()
    chart(read(args.baseline),read(args.changed),args.dst,*args.variants,args.labels)
