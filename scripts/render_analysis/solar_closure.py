"""Audit a matched budget and inspect the filtered 1080p and native 4K results."""
from argparse import ArgumentParser
from pathlib import Path
import numpy as np

from .glints import LUMA
from .jobs import Job, cv, paired, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .report_jobs import record, result

BUDGETS = (0, 128, 512, 2048)
CASES = (
    (1, "production", "fast", "depth-hard", "8-quick"),
    (1, "cinematic", "detail", "facing-hard", "24-high"),
    (2, "production", "swift", "depth-edge-sparse", "10-quick"),
    (2, "cinematic", "detail4k", "facing-hard", "40-high"),
)


def control(folder, source):
    info, guide = read(folder/"closure.json"), read(folder/"agreement.json")
    require(info["schema"] == "rg-solar-closure/1" and info["width"] == 1920
            and info["height"] == 1080 and info["samples"] == 128 and
            info["crop"] == [840,252,200,200] and info["programs"] == guide["shaders"]
            and read(folder/"control.json")["source"] == source, "Different reflection control")
    require([(r["mode"],r["frame"]) for r in info["records"]] ==
            [(m,f) for m in ("production","cinematic") for f in (14,50)], "Missing closing test")
    samples = []
    for row in info["records"]:
        selected = row["selection"]
        require(selected["pixels"]*128 == selected["cameraSamples"] and
                0 <= row["lit"] <= selected["pixels"] and row["scaled"] <= 5e-5
                and all(len(k)==64 for k in row["guides"]), "Failed optical closure")
        if row["frame"] != 14:
            continue
        paths = [folder/f"{row['mode']}-{name}.f32" for name in ("control","residual","combined")]
        a,b,c = [np.fromfile(path,dtype="<f4").reshape((200,200,3)) for path in paths]
        scaled = np.abs(a-c)/(1+np.abs(a))
        require(all(np.isfinite(v).all() for v in (a,b,c)) and (b<=c).all() and (b<=a).all()
                and scaled.max() <= 5e-5 and (a>b).any(), "Cropped radiance is inconsistent")
        samples.append(dict(mode=row["mode"], scaled=float(scaled.max()),
                            direct=float(((c-b)@LUMA).sum()), hashes=[checksum(p) for p in paths]))
    return dict(control=info, samples=samples)


def region(j, r, scale):
    x,y = 936*scale, 350*scale
    size = scale*44
    crop = np.s_[y-size:y+size, x-size:x+size]
    pixels = j.pixels(r,True)[crop] @ LUMA
    rows, cols = np.indices(pixels.shape)
    core = pixels[(cols-size)**2+(rows-size)**2 < (16*scale)**2]
    tile = srgb8(j.pixels(r)[crop])
    return dict(mean=float(core.mean()), peak=float(core.max()),
                hot=int((core>1).sum()), count=int(core.size)), tile


def study(root, case, shader):
    scale, mode, prefix, stem, quality = case
    source = "4k" if scale == 2 else "hd"
    ref = Job(root/("ref512-"+source)/"blender-01")
    require(ref.settings["samples"] == 512, "Changed reference cap")
    test = "rust-01" if mode == "cinematic" else "rust-production-01"
    receipt = ref.receipt(14)
    anchor, image = region(ref,receipt,scale)
    meta = dict(id=ref.id, trial=prefix, source=ref.spec["input"], frame=14,
                mode=mode, height=scale*1080, reference=anchor, trials=[])
    images = [image]
    configuration = None
    for extra in BUDGETS:
        variant = "footprint-"+stem+(f"-solar{extra}" if extra else "")+"-queue"
        trial = f"{prefix}-{variant}-{quality}-sl"
        j, batch, run = result(root/trial/test)
        ref.compatible(j)
        actual = record(j,batch,run)
        startup = actual["startup"]["startup"]
        require(j.spec["native"]["shader"] == shader and startup["solarSamples"] == extra and
                j.settings["mode"] == mode and j.settings["experiment"] == variant and
                actual["order"] == [14,41,50,56], "Missing solar treatment")
        conf = [j.spec["native"],startup["transportSha256"],
                {k:v for k,v in j.settings.items() if k != "experiment"}]
        if configuration is None:
            configuration = conf
        require(conf == configuration, "Confounded solar comparison")
        _, r = paired(ref,j,14)
        aperture, image = region(j,r,scale)
        meta["trials"].append(dict(id=j.id, budget=extra, job=trial, aperture=aperture,
                                   solar=actual["stages"].get("solar"), seconds=actual["mean"]))
        images.append(image)
    return meta, images


def draw(rows, path):
    paper = Image.new("RGB",(1370,1218),"#12282a")
    pen = ImageDraw.Draw(paper)
    white, mint, gold = "#f4f3e8", "#8bd5bf", "#fabe74"
    def label(x,y,msg,n=17,c=white,b=False):
        pen.text((x,y),msg,font=font(n,b),fill=c)
    label(26,14,"What gets through the filter?",34,white,True)
    label(26,64,"One reflection in the first shot. Centre crops from the actual graded frames, 2× at 1080p and 1× at 4K.",20)
    label(26,111,"Frame 14",18,mint,True)
    for i,name in enumerate(["Cycles · 512","Together","Separate · 128","Separate · 512","Separate · 2,048"]):
        label(254+219*i,111,name,19,mint,True)
    for row,(desc,images) in enumerate(rows):
        y = 152 + row*235
        label(26,y+43,desc["mode"].capitalize(),21,white,True)
        label(26,y+78,"1080p" if desc["height"] == 1080 else "4K",20,mint)
        label(26,y+175,"Mean Y",17,gold)
        label(26,y+199,"Bright pixels",17)
        metrics = [desc["reference"]]+[d["aperture"] for d in desc["trials"]]
        for col,(image,level) in enumerate(zip(images,metrics,strict=True)):
            x = 254 + col*219
            tile = Image.fromarray(image).resize((176,176),Image.Resampling.NEAREST)
            paper.paste(tile,(x,y))
            label(x,y+175,f"{level['mean']:.4f}",17,gold,True)
            label(x,y+199,f"{level['hot']} / {level['count']}",17)
    label(26,1108,"The numbers use scene-linear EXRs inside the same aperture. Bright pixels have luminance above 1 before grading.",18)
    label(26,1141,"Only the direct solar disc in the front reflection bypasses the denoiser. The other glass paths are unchanged.",18)
    label(26,1174,"Within each row the full-path ceiling stays fixed. The last three columns spend extra rays on the reflected sunlight.",18)
    paper.save(path,compress_level=5)


def collect(root, source, full):
    checks = root/"checks"
    proof = control(checks/"inputs-11s",source)
    rows = [study(root,case,proof["control"]["programs"]) for case in CASES[:4 if full else 2]]
    require(all(r[0]["source"] == source for r in rows), "Different films")
    return dict(schema="rg-solar-study/1", **proof, groups=[r[0] for r in rows]), rows


def verify(root,source):
    image = root/"checks"/"solar.png"
    data = read(image.with_suffix(".json"))
    study_data, _ = collect(root,source,True)
    require(data == dict(study_data,image=checksum(image)), "Stale reflection study")
    worst = max(r["scaled"] for r in data["control"]["records"])
    return ("Glass and denoising", "Does the spatial filter remove a real reflection?",
            "At equal sample counts, moving this one term into a second pass preserved the raw integral. "
            f"The largest difference divided by one plus channel magnitude was {worst:.2g} "
            "across both modes and two full 1080p frames. The natural motion and optical blur are "
            "still present. Check the motion plate for a higher-sample comparison over time.", image, data)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,default=Path("output/benchmark"))
    args=parser.parse_args()
    cv.setNumThreads(1)
    source=Job(args.root/"baseline-hd"/"blender-01").spec["input"]
    report, rows = collect(args.root,source,True)
    path=args.root/"checks"/"solar.png"
    draw(rows,path)
    write(path.with_suffix(".json"),dict(report,image=checksum(path)))
    for group in report["groups"]:
        for trial in group["trials"]:
            print(trial["job"],round(trial["seconds"],4),trial["aperture"],trial["solar"])


if __name__=="__main__":
    main()
