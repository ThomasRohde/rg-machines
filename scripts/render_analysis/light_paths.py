"""Quantify raw Cycles light interventions. The world stays on for all cases."""
from argparse import ArgumentParser
from pathlib import Path

from .jobs import cv, np, read, require, write
from .marble_lab import central_disk, smooth, stats
from .media import checksum
from .glints import LUMA


def study(original, folder):
    layout = read(original / "control.json")
    scene = read(original / "cycles.json")
    record = read(folder / "study.json")
    require({x["name"] for x in record["cases"]} == {
                "reference", "caster-off", "no-blur", "no-blur-caster-off", "no-fill", "no-sun",
                "sun-only", "sun-only-caster-off", "world-only"} and len(record["cases"])==9,
            "Incomplete caustic controls")
    require(record["schema"] == "rg-light-paths/1" and record["build"] == scene["build"] and
            record["sampleLimit"] == layout["samples"] == 512 and
            record["crop"] == layout["crop"] == [840, 252, 200, 200] and
            record["frame"] == layout["frame"] == 14, "Different light configuration")
    def image(p):
        x = cv.imread(str(p), cv.IMREAD_UNCHANGED)
        require(x is not None and x.shape == (200, 200, 3) and np.isfinite(x).all(),
                "Bad linear crop")
        return cv.cvtColor(x, cv.COLOR_BGR2RGB)
    anchor = image(original/"full.exr")
    mask = central_disk()
    body = mask & (smooth(anchor @ LUMA) <= 1.)
    outputs = {}
    for trial in record["cases"]:
        key = trial["name"]
        file = folder / (key+".exr")
        require(trial["samples"] == 512 and checksum(file)==trial["sha256"], "Light fixture changed")
        rgb = image(file)
        if not outputs:
            require(key == "reference", "Missing reference")
            baseline = rgb
            error = stats(anchor, baseline, mask)
            require(np.max(np.abs(np.array(error["ratioSmooth"])-1)) < .01, "Different reference")
        values = stats(baseline, rgb, mask)
        values["body"] = float(np.mean((rgb @ LUMA)[body]))
        outputs[key] = values
    return dict(schema="rg-light-intervention/1", source=layout["source"], referenceCheck=error,
                reference=checksum(original / "full.exr"), control=record, comparisons=outputs)


def draw_control(folder, result):
    from .media import Image, ImageDraw, font
    view = Image.new("RGB",(960,772),"#11252b")
    draw = ImageDraw.Draw(view)
    ink, gray = "#f3f5ef", "#acd4cd"
    def label(x,y,s,n,color=ink,strong=False):
        draw.text((x,y),s,font=font(n,strong),fill=color)
    label(28,16,"Where does the extra light enter the marble?",28,ink,True)
    label(28,61,"Cycles    /    F014    /    512 paths per pixel    /    No denoising    /    Display gamma 2.2",17,gray)
    rows = [
        [("reference","Original settings"),("caster-off","Caustic caster off"),
         ("no-blur","Glossy filter off"),("no-blur-caster-off","Both off")],
        [("no-fill","Side light off"),("no-sun","Sun off"),
         ("sun-only","Only sun and world"),("sun-only-caster-off","Sun, caster off")]]
    for j, items in enumerate(rows):
        for i,(name,tag) in enumerate(items):
            x,y = 28+234*i, 129+291*j
            label(x,y-30,tag,17,ink,True)
            rgb = cv.imread(str(folder / (name+".exr")), cv.IMREAD_UNCHANGED)[:,:,::-1]
            tile = (rgb.clip(0,1)**(1/2.2)*255).round().astype(np.uint8)
            view.paste(Image.fromarray(tile), (x,y))
            m=result["comparisons"][name]
            for k, (value, color) in enumerate(zip(m["ratioSmooth"],["#f2a58e","#94dcb5","#97c6fb"])):
                label(x+71*k,y+208,f"{value:.3f}",16,color,True)
            label(x,y+231,f"Body Y   {m['body']:.4f}",15,gray)
    label(28,690,"Values below each image give the median RGB ratio to the original after a 2 px Gaussian blur.",16,gray)
    label(28,717,"Body Y excludes the reference highlights. Lamp changes keep the same world, shutter and motion.",16,gray)
    view.save(folder/"exposures.png")


def verify(source, folder):
    data = read(folder/"effects.json")
    expected = study(source,folder)
    require(data == {**expected, "plot":checksum(folder/"exposures.png")},
            "Light-path fixture has changed")
    return data


if __name__ == "__main__":
    p = ArgumentParser(description=__doc__)
    p.add_argument("reference", type=Path)
    p.add_argument("folder", type=Path)
    args = p.parse_args()
    cv.setNumThreads(1)
    result = study(args.reference, args.folder)
    draw_control(args.folder, result)
    result["plot"] = checksum(args.folder / "exposures.png")
    write(args.folder/"effects.json", result)
    verify(args.reference, args.folder)
    for name, row in result["comparisons"].items():
        print(f"{name:23}", np.round(row["ratioSmooth"],5), round(row["body"],6))
