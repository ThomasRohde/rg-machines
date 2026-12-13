"""Compare Blender-evaluated mesh hit materials and the Rust pinhole control.

A 3:1 odd step aligns pixel centres exactly between the independent cameras.
This is separate from all Cycles beauty and OptiX shutter comparisons.
"""
from argparse import ArgumentParser
from pathlib import Path
import numpy as np
import cv2 as cv
from .jobs import read, write, require
from .media import Image, ImageDraw, font
from .visibility import COLORS


def boundary(ids):
    return cv.morphologyEx(ids, cv.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) != 0


def common_hits(first, other):
    exact = first == other
    return dict(pixels=int(first.size), mismatches=int((~exact).sum()),
                mismatchRate=1-float(exact.mean()),
                interiorDisagreements=int((~exact & ~boundary(first) & ~boundary(other)).sum()))


def attribute_check(root, folder, info):
    absolute_depth = []
    mats = {}
    regions = []
    for frame in info["frames"]:
        prefix = f"{frame:06}"
        ref = np.load(folder / f"{prefix}.npz")
        native = cv.imread(str(root / "stock" / f"{prefix}.png"))[:, :, 2]
        channels = np.fromfile(root / "stock" / f"{prefix}.f32", dtype="<f4").reshape(180, 320, 3)
        ok = (ref["material"] == native) & (native != 0)
        error = np.abs(channels[:, :, 2] - ref["depth"])
        absolute_depth.append(error[ok])
        # Only compare UVs over matching material and depth. Evaluate
        # shortest distance on the repeated unit tile, in 4K texels.
        close = ok & (error < 0.00005)
        uv = channels[:, :, :2] - ref["uv"]
        gap = np.linalg.norm(uv-np.rint(uv), axis=2)*4096
        for n in range(1, 11):
            mask = close & (native == n) & np.isfinite(gap)
            if np.any(mask):
                key = info["materialIds"][n]
                items = gap[mask]
                mats.setdefault(key, []).append(items)
                regions.append(dict(index=frame, name=key, pixels=len(items),
                                    aboveOneTexel=int((items > 1).sum())))
    def describe(data, cut):
        return dict(samples=len(data), median=float(np.median(data)), p95=float(np.percentile(data,95)),
                    maximum=float(np.max(data)), above=int(np.count_nonzero(data > cut)))
    depth = describe(1000*np.concatenate(absolute_depth), 0.05)
    uv_errors = {m: describe(np.concatenate(values), 1.) for m, values in mats.items()}
    for key, stats in [("Depth mm", depth), *uv_errors.items()]:
        print(f"{key:11}  {stats['samples']:7}  median {stats['median']:10.5f}  "
              f"p95 {stats['p95']:10.5f}  outliers {stats['above']:6}")
    return dict(depthMm=depth, uvTexels=uv_errors, regions=regions)


def run(root):
    folder = root / "blender-geometry"
    info = read(folder / "inventory.json")
    control = read(root / "control.json")
    frames = info["frames"]
    names = info["materialIds"]
    rows = []
    top = 45
    plate = Image.new("RGB", (978, top+len(frames)*184), "#152529")
    header = ImageDraw.Draw(plate)
    for n, label in enumerate(["Blender evaluated mesh", "Rust mesh", "Different material"]):
        header.text((6+n*324, 8), label, font=font(17, True), fill="#e1eeed")
    both = np.zeros((len(names),len(names)), np.int64)
    for k,i in enumerate(frames):
        v = f"{i:06}"
        ref = np.load(folder / f"{v}.npz")["material"]
        native = cv.imread(str(root / "cpu-visibility" / (v+".png")))[:, :, 2]
        native = native[1::3, 1::3]
        require(ref.shape == native.shape == (180,320), "Wrong camera resolution")
        row = dict(index=i, **common_hits(ref, native))
        rows.append(row)
        np.add.at(both, (ref,native), 1)
        diff = np.where((ref != native)[:, :, None], np.asarray([254,82,56]), COLORS[native]*0.22)
        for col, image in enumerate((COLORS[ref], COLORS[native], diff)):
            plate.paste(Image.fromarray(image.astype(np.uint8)), (5+col*324, top+k*184))
        header.text((660, top+k*184+5), f"F{i}    {row['mismatchRate']:.2%}", font=font(14, True), fill="white")
    classes = {}
    for i, name in enumerate(names):
        union = int(both[i,:].sum() + both[:,i].sum() - both[i,i])
        if union == 0:
            continue
        classes[name] = dict(blender=int(both[i,:].sum()), native=int(both[:,i].sum()),
            intersection=int(both[i,i]), iou=float(both[i,i]/union))
    delta = sorted([(int(both[a,b]), names[a], names[b]) for a,b in zip(*np.nonzero(both)) if a != b],
                   reverse=True)
    pixels = int(both.sum())
    mismatches = pixels - int(np.trace(both))
    summary = dict(source=control["source"], info=info, rows=rows, classes=classes, errors=delta,
                   pixels=pixels, mismatches=mismatches, mismatchRate=mismatches/pixels,
                   interiorDisagreements=sum(r["interiorDisagreements"] for r in rows))
    print(root.name, pixels, mismatches, f"{mismatches/pixels:.3%}", "interior", summary["interiorDisagreements"])
    for row in rows:
        print(f"F{row['index']}  {row['mismatchRate']:.3%}  {row['interiorDisagreements']} interior")
    print(delta[:12])
    if (root / "stock").exists():
        summary["attributes"] = attribute_check(root, folder, info)
    write(folder / "silhouettes.json", summary)
    plate.save(folder / "agreement.png")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("controls", nargs="+", type=Path)
    for directory in parser.parse_args().controls:
        run(directory)
