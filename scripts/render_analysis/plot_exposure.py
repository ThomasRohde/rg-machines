"""Visualize scene-linear profiles measured through both cameras."""
from argparse import ArgumentParser
from pathlib import Path
from .jobs import read, require
from .media import Image, ImageDraw, font


def run(source, out):
    study = read(source)
    rows = {(r["run"],r["name"]): r for r in study["trials"]}
    require(len(rows) == 24, "Partial camera measurements")
    pairs = [("locked","Focus","In focus", "0.60 m"),
             ("locked","Foreground","Foreground blur", "0.15 m"),
             ("pan","Near slide","Near slide and pan", "0.15 m"),
             ("locked","Slide","Constant motion", "24 px"),
             ("cut","Slide","First frame of a cut", "24 px"),
             ("locked","Reversal","Reversal", "40 px")]
    paper,ink,sub,gray,green,copper = "#f3f0e9","#152e33","#46616a","#d6d5cc","#007f74","#bc592d"
    canvas = Image.new("RGB",(1220,680),paper)
    d = ImageDraw.Draw(canvas)
    def label(x,y,msg,size=15,color=ink,strong=False,anchor="la"):
        d.text((x,y),msg,font=font(size,strong),fill=color,anchor=anchor)
    label(38,26,"RG    /    OPTICAL BENCH                                     02     MOTION AND FOCUS",14,sub,True)
    label(38,54,"What happens inside one exposure?",32,ink,True)
    label(39,102,"Each curve shows light from a white target across the sensor. One pixel is one step on the horizontal axis.",16,sub)
    for k,color,title in [(0,copper,"Cycles"),(1,green,"Native")]:
        x = 935+125*k
        d.line((x,73,x+22,73),fill=color,width=3)
        if k==0:
            d.ellipse((x+7,69,x+15,77),fill=paper,outline=color,width=2)
        label(x+30,62,title,16,ink,True)
    for idx,(test,name,title,subtitle) in enumerate(pairs):
        row = rows[test,name]
        ox = 39+(idx%3)*390
        oy = 158+(idx//3)*217
        label(ox,oy,title,18,ink,True)
        label(ox+352,oy,subtitle,16,sub,anchor="ra")
        def loc(x,val):
            return ox+176+4.0*x,oy+149-105*val
        for v in [0,.5,1.]:
            y=loc(0,v)[1]
            d.line((ox,y,ox+352,y),fill=gray)
        d.line((*loc(0,0),*loc(0,1.)),fill=gray)
        for key,color in [("reference",copper),("native",green)]:
            line=[loc(i-63.5,y) for i,y in enumerate(row[key]) if 20<=i<108]
            d.line(line,fill=color,width=2,joint="curve")
            if key=="reference":
                for x,y in line[1::4]:
                    if y>=oy+148:
                        continue
                    d.ellipse((x-3,y-3,x+3,y+3),fill=paper,outline=color,width=2)
        for x in [-40,-20,0,20,40]:
            label(loc(x,0)[0],oy+158,str(x),13,sub,anchor="ma")
    d.line((39,589,1182,589),fill=gray)
    mae,peak,bias,spread=study["worst"]
    label(39,603,f"Across all 24 targets, the largest centre shift was {bias:.3f} px. The largest change in RMS width was {spread:.3f} px.",17,ink,True)
    label(39,638,"Cycles CPU at 512 samples and native lens code on the host at 1,024 samples. Six scanlines per target. Shutter 1/96 s at f/5.6.",14,sub)
    canvas.save(out)


if __name__=="__main__":
    p=ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("out", type=Path)
    args=p.parse_args()
    run(args.source,args.out)
