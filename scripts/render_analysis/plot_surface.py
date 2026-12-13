"""Visualize real Cycles measurements and evaluations of our device material code."""
from argparse import ArgumentParser
from pathlib import Path
from statistics import mean
import numpy as np
from .jobs import read, write, require
from .media import Image, ImageDraw, font


def luminance(a):
    return float(np.array(a) @ [0.2126,0.7152,0.0722])


def value(x):
    return f"{x:.4f}" if x < .001 else f"{x:.3f}"


def run(before, after, out):
    ref = read(before)
    other = read(after)
    require(ref["cycles"] == other["cycles"], "Different reference builds")
    matches = []
    for a, b in zip(ref["rows"], other["rows"], strict=True):
        require(all(a[k] == b[k] for k in a if k not in ("native","error")), "Patch conditions changed")
        if not a["light"] or a["incoming"][2] > 0.0001:
            matches.append((a,b))
    names = ["Maple", "Walnut", "Ivory", "Pip", "Gray", "Brass", "Bronze"]
    data = {}
    for kind in ["sun","world"]:
        result = {}
        for n in names:
            rows = [(a,b) for a,b in matches if a["name"]==n and bool(a["light"])==(kind=="sun")]
            result[n] = dict(patches=len(rows),before=mean(a["error"] for a,_ in rows),
                             after=mean(b["error"] for _,b in rows))
        data[kind] = result
    write(out.with_suffix(".json"), data)

    canvas = Image.new("RGB",(1220,644),"#f3f0e9")
    d = ImageDraw.Draw(canvas)
    ink,sub,gray,green,copper = "#152e33","#46616a","#d6d5cc","#007f74","#bc592d"
    def label(x,y,msg,size=15,color=ink,strong=False,anchor="la"):
        d.text((x,y),msg,font=font(size,strong),fill=color,anchor=anchor)
    label(38,26,"RG    /    OPTICAL BENCH                                     01     SURFACE RESPONSE",14,sub,True)
    label(38,54,"How closely does the shader follow Cycles?",32,ink,True)
    label(39,112,"Directional light   ·   Mean absolute error in stops",18,ink,True)
    for k,color,title in [(0,copper,"Original"),(1,green,"Layered")]:
        d.rectangle((43+113*k,154,58+113*k,160),fill=color)
        label(67+113*k,145,title,15,sub)
    for k in range(5):
        x=145+94*k
        d.line((x,195,x,554),fill=gray)
        label(x,170,f"{.04*k:.2f}",14,sub,anchor="ma")
    for row,n in enumerate(names):
        r=data["sun"][n]
        y=207+row*50
        label(40,y,n,16,ink,True)
        for i,k in enumerate(["before","after"]):
            e=r[k]
            x=145+e*94/.04
            y0=y+2+13*i
            d.rectangle((145,y0,max(146,x),y0+7),fill=[copper,green][i])
        label(628,y, value(r["after"]),16,green,True,anchor="ra")
    d.line((661,112,661,558),fill=gray)
    label(700,112,"Maple in a uniform light field",18,ink,True)
    label(700,146,"Linear luminance by viewing angle",15,sub)
    pts = [(a,b) for a,b in matches if not a["light"] and a["name"]=="Maple"]
    def point(a,y):
        return 758+406*a/75, 469-(y-.34)*201/.14
    for v in [.34,.38,.42,.46,.50]:
        y=point(0,v)[1]
        d.line((755,y,1164,y),fill=gray)
        label(744,y,f"{v:.2f}",14,sub,anchor="rm")
    for angle in [0,15,30,45,60,75]:
        x=point(angle,0)[0]
        label(x,481,f"{angle}°",14,sub,anchor="ma")
    for idx,(col,key,j,title) in enumerate([(ink,"reference",0,"Cycles"),(copper,"native",0,"Original"),
                                             (green,"native",1,"Layered")]):
        line=[point(m[j]["tilt"],luminance(m[j][key])) for m in pts]
        d.line(line,fill=col,width=2 if idx==0 else 3,joint="curve")
        rad=6 if idx==0 else 3
        for x,y in line:
            d.ellipse((x-rad,y-rad,x+rad,y+rad),fill="#f3f0e9" if idx==0 else col,outline=col,width=2)
        x=757+143*idx
        d.ellipse((x,529,x+10,539),fill=col)
        label(x+17,522,title,15,sub)
    d.line((39,569,1182,569),fill=gray)
    label(39,581,"700 lit patches   /   15 sun directions   /   8 viewing angles   /   separate uniform environment",15,ink,True)
    label(39,606,"Cycles CPU linear EXR and the native shader on the host. Error averages |Δ log₂(RGB + 0.001)|. No textures, denoising or display transform.",14,sub)
    canvas.save(out)


if __name__=="__main__":
    p=ArgumentParser(description=__doc__)
    for key in ["before","after","out"]:
        p.add_argument(key, type=Path)
    args=p.parse_args()
    run(args.before,args.after,args.out)
