"""Follow the sun in the moving glass without locating it from peak brightness.

The diagnostic aperture is always a 16 pixel radius, 6 pixels left and 2 up
from the projected centre of the marble at the median shutter time. The
window was selected on frame 14. It is not a whole-film quality ranking.
"""
from argparse import ArgumentParser
from pathlib import Path
import numpy as np

from .glints import LUMA
from .jobs import Job, cv, paired, read, require, write
from .media import Image, ImageDraw, checksum, font
from .report_jobs import record, result

FRAMES = tuple(range(10, 21))
SEEDS = (37, 38, 39)
CROP = 96
SCOPE = ("reference", "sweep", "delivery")


def lens():
    y, x = np.indices((CROP, CROP))
    return (x-42)**2+(y-46)**2 < 16**2


def measurements(test, target):
    """Measure the first difference of a translated aperture, not a static pixel."""
    require(test.shape == target.shape == (len(FRAMES), CROP, CROP)
            and np.isfinite(test).all() and np.isfinite(target).all(), "Bad reflection sequence")
    a, b = test[:, lens()], target[:, lens()]
    signal, reference = a.mean(axis=1), b.mean(axis=1)
    return dict(signal=signal.tolist(), peak=a.max(axis=1).tolist(),
                aboveOne=(a > 1).sum(axis=1).tolist(),
                linearMAE=float(np.abs(a-b).mean()), bias=float(np.mean(signal-reference)),
                levelError=float(np.abs(signal-reference).mean()),
                motionError=float(np.abs(np.diff(signal-reference)).mean()))


def centre(receipt):
    at = receipt["projection"]["marble:0"]
    return [round(1920*at[3]), round(1080*at[4])]


def witness(checks, baseline):
    base = checks/"solar-motion"
    info = read(base/"study.json")
    rows = read(base/"exposures.json")
    fixture = checks/info["fixture"]
    job = read(fixture/"job.json")
    digest = checksum(base/"study.json")
    require(info["schema"] == "rg-solar-reference/1" and info["source"] == baseline.spec["input"]
            and info["source"] == read(fixture/"control.json")["source"] and
            [info[k] for k in ("width", "height", "radius", "shutter", "samples")] == [1920,1080,48,90,4096]
            and info["seeds"] == list(SEEDS) and info["build"] == baseline.spec["blender"]["build"]
            and info["scene"] == checksum(fixture/"job.json") and info["poses"] == checksum(fixture/"job.f32")
            and info["script"] == checksum(Path(__file__).with_name("blender_reflection.py"))
            and baseline.settings["samples"] == 96, "Changed reflection reference")
    require([(r["index"], r["variant"]) for r in rows] == [(f,i) for f in FRAMES for i in SEEDS],
            "Unexpected reference window order")
    images = []
    for r in rows:
        f, i = r["index"], r["variant"]
        receipt = baseline.receipt(f)
        path = base/f"{f:03}-{i:02}.exr"
        seed = (job["seed"] ^ (i*0x9e3779b9)) & 0x7fffffff
        require(r["center"] == centre(receipt) and r["cut"] == receipt["cut"]
                and abs(r["time"]-receipt["time"]) < 1e-10 and r["seed"] == seed
                and r["study"] == digest and path.name == r["file"]
                and checksum(path) == r["sha256"] and r == read(path.with_suffix(".json")),
                "Different optical control, shutter time or projected centre")
        raw = cv.imread(str(path), cv.IMREAD_UNCHANGED)
        require(raw is not None and raw.dtype == np.float32 and raw.shape == (CROP,CROP,3)
                and np.isfinite(raw).all(), "Bad full-precision reflection window")
        images.append(cv.cvtColor(raw, cv.COLOR_BGR2RGB) @ LUMA)
    stack = np.stack(images).reshape(len(FRAMES), len(SEEDS), CROP, CROP)
    return info, rows, stack


def variants(root, scope):
    if scope == "delivery":
        for directory, title in [("rust-production-01","Production"), ("rust-01","Cinematic")]:
            yield root/"native-hd"/directory, title, None
    if scope == "sweep":
        for mode, stem, head, directory, tail in [
            ("Production","footprint-depth-hard","test","rust-production-01","8-quick"),
            ("Cinematic","footprint-facing-hard","detail-motion","rust-01","24-high"),
        ]:
            for n in (0, 128, 512, 2048):
                program = stem+(f"-solar{n}" if n else "")+"-temporal"
                name = f"{head}-{program}-{tail}-sequence-sw"
                yield root/name/directory, mode + (f" · {n:,}" if n else " · joint pass"), program


def data(root, scope):
    reference, _, _ = result(root/"baseline-hd"/"blender-01")
    info, receipts, stack = witness(root/"checks", reference)
    target = stack.mean(axis=1)
    fits = stack[:,:,lens()].mean(axis=2)
    spread = fits.std(axis=1, ddof=1)
    report = dict(schema="rg-solar-track/1", scope=scope, study=info, windows=receipts,
                  frames=list(FRAMES), offset=[-6,-2], radius=16, pixels=int(lens().sum()),
                  estimates=fits.tolist(), sd=spread.tolist(), target=measurements(target,target), tests=[])
    images = [target]
    controls = {}
    selections = [(reference.path, "Cycles · 96", None), *variants(root, scope)]
    for directory, label, expected in selections:
        j, batch, run = result(directory)
        reference.compatible(j)
        proof = record(j,batch,run)
        if expected is not None:
            require(j.settings["experiment"] == expected, "Unexpected optical trial")
            k = j.settings["mode"]
            match = ([v for v in proof["order"]], j.spec["native"], proof["startup"]["startup"]["transportSha256"],
                     {name:v for name,v in j.settings.items() if name != "experiment"})
            require(match == controls.setdefault(k, match), "Inconsistent optical trials")
        row = dict(id=j.id, name=label, samples=j.settings["samples"], seconds=proof["mean"],
                   path=directory.relative_to(root).as_posix(), worker=j.spec["backend"], frames=[],
                   solar=proof["stages"].get("solar"))
        crops = []
        for f in FRAMES:
            baseline, r = paired(reference,j,f)
            x, y = centre(baseline)
            require(max(abs((a-b)*w) for a,b,w in zip(r["projection"]["marble:0"][3:5],
                        baseline["projection"]["marble:0"][3:5],(1920,1080))) < .02, "Projection disagreement")
            row["frames"].append(r["exr"]["sha256"])
            crops.append(j.pixels(r,True)[y-48:y+48,x-48:x+48] @ LUMA)
        values = np.stack(crops)
        images.append(values)
        row["metrics"] = measurements(values,target)
        report["tests"].append(row)
    return report, images


def draw(report, images, path):
    lines = [("Cycles · 3 × 4,096", report["target"])]
    lines.extend((row["name"], row["metrics"]) for row in report["tests"])
    width, offset, step = 1524, 225, 104
    height = 174+len(lines)*112+260
    tint, pale, ink, amber = "#76cebe", "#abc2c4", "#f4f3e8", "#ffc079"
    page = Image.new("RGB",(width,height),"#0d2226")
    pen = ImageDraw.Draw(page)

    def label(x,y,message,size=17,colour=ink,strong=False,anchor="la"):
        pen.text((x,y), message, fill=colour, font=font(size,strong), anchor=anchor)

    label(26,18,"A highlight in motion",34,ink,True)
    label(26,69,"The camera follows the recorded centre of the marble. Each square shows 32 × 32 native pixels enlarged three times.",20,pale)
    label(26,102,"Every column uses the same exposure and logarithmic brightness scale. The rows below compare mean scene-linear luminance.",18,pale)
    for i, f in enumerate(FRAMES):
        label(offset+step*i+48,143,str(f),18,tint,True,"ma")
    label(26,143,"Frame",18,tint,True)
    label(1396,143,"Level",16,tint,True,"ma")
    label(1470,143,"Change",16,tint,True,"ma")
    trace_y = 0
    for row, ((title,values), stack) in enumerate(zip(lines,images,strict=True)):
        y = 172+112*row
        label(26,y+34,title,17,ink,True)
        if row:
            label(1396,y+34,f"{values['levelError']:.3f}",16,amber,False,"ma")
            label(1470,y+34,f"{values['motionError']:.3f}",16,amber,False,"ma")
        else:
            label(1396,y+34,"ref",16,pale,False,"ma")
            label(1470,y+34,"ref",16,pale,False,"ma")
        for i, image in enumerate(stack):
            field = image[30:62,26:58]
            gray = np.log1p(np.clip(field,0,32)*25)/np.log1p(32*25)
            tile = Image.fromarray((gray*255+.5).astype(np.uint8))
            page.paste(tile.resize((96,96), Image.Resampling.NEAREST), (offset+step*i,y))
        trace_y = y+137
    ids = [0,1,2,4,6,8] if len(lines)>4 else list(range(len(lines)))
    colours = (tint, amber, "#f19a99", "#98a8fc", "#ffffff", "#e7b0e2")
    highest = max(max(lines[i][1]["signal"]) for i in ids)*1.1
    zero = trace_y+120
    for t in (0.,.5,1.):
        y = zero-round(t*120)
        pen.line((offset,y,offset+step*11-8,y),fill="#345056",width=1)
        label(offset-22,y,f"{t*highest:.2f}",16,pale,False,"rm")
    spacing = (width-40)/len(ids)
    for rank, (i,colour) in enumerate(zip(ids,colours)):
        name, values = lines[i]
        points = [(offset+48+j*step,zero-int(120*value/highest)) for j,value in enumerate(values["signal"])]
        pen.line(points, fill=colour, width=3)
        for x,y in points:
            pen.ellipse((x-3,y-3,x+3,y+3),fill=colour)
        label(23+int(rank*spacing),zero+15,name,16,colour,True)
    label(26,zero+56,"Level and Change are mean absolute errors in the 16 px radius aperture and its successive differences. Smaller is better.",17,pale)
    label(26,zero+82,"The line chart shows a selection of rows when more than four are tested. The 12,288-sample mean is still subject to sampling noise.",16,pale)
    page.save(path,compress_level=5)


def verify(root, source, scope):
    require(scope in SCOPE, "Unexpected solar comparison")
    folder = root/"checks"/"solar-motion"
    calculated, _ = data(root,scope)
    image = folder/f"{scope}.png"
    captured = read(image.with_suffix(".json"))
    require(source == calculated["study"]["source"]
            and captured == dict(calculated, image=checksum(image)), "Stale moving reflection test")
    tests = captured["tests"]
    after = tests[1:]
    context = ("The second error column measures how much the change in mean brightness differs "
               "from the reference from one frame to the next. ")
    if scope == "sweep":
        caption = ("Splitting only the sun off the first glass reflection lets it bypass the spatial filter. "
                   "The path budget stays fixed within each mode. Numbers in native labels count extra "
                   "direct camera samples at glass pixels. Each control estimates everything together. ")
    else:
        caption = ("Each row follows the same recorded motion through the full workshop. "
                   "The 16 pixel aperture was selected after examining frame 14. ")
    detail = " · ".join(f"{r['name']} {r['metrics']['motionError']:.4f}" for r in [tests[0],*after[:2]])
    return ("Moving glass" if scope=="delivery" else "Reflected sun",
            "Does the glint stay with the rolling marble?" if scope=="delivery" else
            "Can more camera samples preserve a small reflection?", caption+context+
            ("Mean errors in that change in scene-linear units, "+detail+". " if scope=="delivery" else "")+
            "These are diagnostic views of one reflection, shown without the AgX grade.",image,captured)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("scope",choices=SCOPE)
    parser.add_argument("--root",type=Path,default=Path("output/benchmark"))
    args=parser.parse_args()
    cv.setNumThreads(1)
    report, images = data(args.root,args.scope)
    path=args.root/"checks"/"solar-motion"/f"{args.scope}.png"
    draw(report,images,path)
    write(path.with_suffix(".json"),dict(report,image=checksum(path)))
    print("Pooled radiance",np.round(report["target"]["signal"],4))
    print("Between-seed SD",np.round(report["sd"],4))
    for row in report["tests"]:
        values=row["metrics"]
        print(row["name"],"level, change, bias, linear pixel MAE",
              *(round(values[k],5) for k in ("levelError","motionError","bias","linearMAE")))


if __name__=="__main__":
    main()
