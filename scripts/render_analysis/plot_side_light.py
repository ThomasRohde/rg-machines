"""Plot measured blue light on a white floor against direct MIS predictions."""
from argparse import ArgumentParser
from pathlib import Path
import numpy as np
from .jobs import cv, read, require, write
from .side_light import LAYOUTS, floor, exact, integrate, control
from .media import checksum, Image, ImageDraw, font

METHODS = [
    ("cycles", "Cycles", "#f7e6cb"),
    ("area100", "Uniform", "#de9575"),
    ("area50", "Uniform 50%", "#68d2c7"),
    ("warp40", "Warp 40%", "#c2aafa"),
]


def plot_data(folder, layout):
    data = read(folder / "measurements.json")
    scene = data["scene"]
    require(data == control(folder) and scene["layout"] == layout and
            scene["samples"] == 512 and scene["tree"], "Inconsistent analytic control")
    lamp = LAYOUTS[layout]
    x, z = floor(lamp)
    ideal = exact(x, z, lamp)
    def plate(key):
        return cv.imread(str(folder / (key+".exr")), cv.IMREAD_UNCHANGED)[:,:,0].astype(float)
    stable = np.abs(z) < (.54 if layout == "room" else .15)
    used = np.abs(x[0]) < lamp.extent
    def profile(img):
        return img[stable[:,0]][:,used].mean(0).tolist()
    curves = dict(x=x[0,used].tolist(), ideal=profile(ideal),
                  cycles=profile(ideal - plate("all-direct") + plate("all-pass")))
    for name in ["area100", "area50", "warp40"]:
        fraction = float(name[4:])/100.
        _, estimate = integrate(x, z, probability=.25*fraction, warp=name.startswith("warp"), lamp=lamp)
        curves[name] = profile(estimate)
    return dict(control=data, curves=curves)


def draw_chart(sets, dest):
    width, height, scale = 1112, 756, 2
    image = Image.new("RGB", (width*scale, height*scale), "#0e2429")
    draw = ImageDraw.Draw(image)
    ink, faint, line, gold = "#f5f0e2", "#abcdca", "#30494d", "#f7c275"

    def label(x,y,s,size=15,color=faint,strong=False,align="la"):
        draw.text((scale*x, scale*y), s, font=font(size*scale,strong), fill=color, anchor=align)

    def path(points, color, weight=1):
        draw.line([(round(x*scale),round(y*scale)) for x,y in points], fill=color, width=round(weight*scale), joint="curve")

    def pct(q):
        return f"{100*q:.2f}%"

    label(32,19,"How much side light reaches the floor?",31,ink,True)
    label(32,66,"A white receiver under all four lights    /    512 paths per pixel    /    Blue radiance from the side panel",17)
    for i,(_,tag,color) in enumerate(METHODS):
        x=32+i*209
        path([(x,122),(x+31,122)],color,3)
        label(x+42,110,tag,16,color,True)
    label(width-32,111,"With no wall",15,faint,False,"ra")
    path([(width-171,122),(width-138,122)],"#75989e",1)

    for column, (key, title) in enumerate([("room","Room floor"), ("table","Workbench")]):
        x0=80+534*column
        y0, w, h = 417, 456, 211
        data=sets[key]["curves"]
        amps=np.array(data["ideal"])
        cap=max(.2,np.ceil(max(amps)*5)/5.)
        label(x0,158,title,19,ink,True)
        label(x0+w,162,"Distance from centre in metres",14,faint,False,"ra")
        for i in range(5):
            sy=y0-h*i/4
            path([(x0,sy),(x0+w,sy)],line)
            label(x0-10,sy-10,f"{cap*i/4:.2f}",13,faint,False,"ra")
        span=max(abs(np.asarray(data["x"])))
        for x in ([-3,-2,-1,0,1,2,3] if key=="room" else [-1,-.5,0,.5,1]):
            u=x0+(x+span)*w/(2*span)
            path([(u,y0),(u,y0+4)],faint)
            label(u,y0+7,f"{x:g}",14,faint,False,"ma")
        def curve(name,color,weight):
            points=[(x0+(x+span)*w/(2*span), y0-h*y/cap) for x,y in zip(data["x"],data[name])]
            require(min(data[name])>=0 and max(data[name])<=cap, "Plot exceeds scale")
            path(points,color,weight)
        curve("ideal","#75989e",1)
        for name,_,color in METHODS[1:]:
            curve(name,color,2)
        curve("cycles",METHODS[0][2],2.7)

    path([(32,468),(width-32,468)],line)
    label(32,488,"Mean absolute error across the receiver",19,ink,True)
    for k,(key,title) in enumerate([("room","Room"),("table","Workbench")]):
        label(32,564+k*34,title,17,ink,True)
    for j,key in enumerate(["area100","area50","area40","warp100","warp50","warp40"]):
        x=324+j*150
        tag=("Uniform" if key.startswith("area") else "Warp")
        if not key.endswith("100"):
            tag+=" "+key[4:]+"%"
        label(x,534,tag,15,faint,True,"ra")
        for k,r in enumerate(["room","table"]):
            s=sets[r]["control"]["models"]
            val=s[key]["mae"]
            best=val == min(a["mae"] for a in s.values())
            label(x,563+k*34,pct(val),18,gold if best else ink,best,"ra")
    path([(32,645),(width-32,645)],line)
    label(32,662,"The charts average a strip near the middle of each floor. The wall passes shadow rays and blocks reflected rays.",16)
    label(32,689,"Percentages in the column names scale the light density in the MIS weights. The test keeps lamp power fixed.",16)
    label(32,716,"Errors use the full test area and divide the side-light discrepancy by the measured blue level under all four lights.",16)
    image.resize((width,height), Image.Resampling.LANCZOS).save(dest)


def verify(checks, source):
    file = checks / source
    obj = read(file)
    require(obj["schema"]=="rg-side-light/1" and checksum(file.with_suffix(".png")) == obj["plot"],
            "Unverified wall chart")
    for layout in ("room", "table"):
        require(plot_data(checks / obj["roots"][layout],layout) == obj["sets"][layout],
                "Side-light exposure changed")
    return obj


if __name__ == "__main__":
    p = ArgumentParser(description=__doc__)
    p.add_argument("room", type=Path)
    p.add_argument("table", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    cv.setNumThreads(1)
    require(args.room.parent == args.table.parent == args.output.parent, "Use a common checks folder")
    folders = {"room": args.room, "table": args.table}
    sets = {layout: plot_data(folder, layout) for layout,folder in folders.items()}
    path = args.output.with_suffix(".png")
    draw_chart(sets, path)
    result = dict(schema="rg-side-light/1", sets=sets, plot=checksum(path),
                  roots={k:d.name for k,d in folders.items()})
    write(args.output, result)
    verify(path.parent, args.output.name)
    print(path, result["plot"])
