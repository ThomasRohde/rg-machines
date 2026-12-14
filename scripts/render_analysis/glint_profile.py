"""What makes the white line in the moving glass break up?"""
from argparse import ArgumentParser
from pathlib import Path
import math
import numpy as np

from .display_check import processor
from .glints import LUMA
from .jobs import Job, cv, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .moving_windows import MODELS, SIDE, checked, grade, pixels
from .window_plan import box

FRAME = 14
LABELS = ["Raw reference", "Cycles  ·  96", "Cycles  ·  512", "Cinematic", "Production"]


def profile(y, target, display, ref):
    """Match the fixed radius and optical centre in moving_windows.sun."""
    require(y.shape == target.shape == (SIDE, SIDE) and
            display.shape == ref.shape == (SIDE, SIDE, 3) and np.isfinite(y).all(),
            "Invalid glint window")
    row, col = np.indices(y.shape)
    mask = (col - SIDE//2 + 12)**2 + (row - SIDE//2 + 4)**2 < 32**2
    excess = np.where(mask, np.maximum(y-1, 0), 0).sum(axis=0)
    return dict(columns=excess.tolist(), excess=float(excess.sum()), count=int(mask.sum()),
                mean=float(y[mask].mean()), bright=int((y[mask] > 1).sum()),
                linear=float(np.abs(y[mask]-target[mask]).mean()),
                rgb=float(np.abs(display.astype(np.float64)-ref).mean()*255))


def analyze(root, kit=False):
    base, info, records, samples = checked(root)
    g = next(g for g in info["series"] if g["title"] == "Sun on glass")
    shots = samples[g["title"]][FRAME-g["first"]]
    require(shots.shape == (3, SIDE, SIDE, 3) and g["samples"] == 4096,
            "Expected three independent 4,096-sample exposures")
    captures = [r for r in records if r["frame"] == FRAME]
    window = box(g, base.receipt(FRAME)["projection"])
    require(len(captures) == 3 and all(c["box"] == window for c in captures), "Wrong raw samples")
    high = Job(root/"ref512-4k"/"blender-01")
    require(high.spec["blender"] == base.spec["blender"] and high.settings["samples"] == 512
            and high.settings["threshold"] == .002, "Wrong high-sample control")
    jobs = [base, high]
    for i, mode in enumerate(("cinematic", "production"), 1):
        j = Job(root/"checks"/"kit-uhd"/mode if kit else root/MODELS[i])
        require(j.spec["backend"] == "rust" and j.settings["mode"] == mode and
                j.settings["experiment"] == "default", "Unexpected native worker")
        jobs.append(j)
    cpu, version = processor()
    images = [shots.mean(axis=0, dtype=np.float64)]
    inputs = []
    for job in jobs:
        base.compatible(job)
        image, hashes = pixels(base, job, g, [FRAME])
        images.append(image[0])
        inputs.append(dict(id=job.id, linear=hashes[0]))
    display = [grade(cpu, x) for x in images]
    target = images[0] @ LUMA
    rows = [profile(raw @ LUMA, target, view, display[0]) for raw, view in zip(images, display)]
    variability = [profile(x @ LUMA, target, grade(cpu, x), display[0]) for x in shots]
    return dict(frame=FRAME, window=window, kit=kit, raw=captures, jobs=inputs, ocio=version,
                source=base.spec["input"], names=LABELS, rows=rows, seeds=variability), display


def plot(doc, images, path):
    page = Image.new("RGB", (1546, 904), "#102525")
    draw = ImageDraw.Draw(page)
    ink, faint, mint, gold = "#f4f4e9", "#adc9c6", "#7ee1ce", "#ffcb81"

    def label(x, y, msg, n=18, c=ink, bold=False, anchor="la"):
        draw.text((x, y), msg, font=font(n, bold), fill=c, anchor=anchor)

    label(27, 16, "One glint, two different measures of error", 32, bold=True)
    label(27, 66, "Frame 14    /    96 × 96 native 4K pixels at 3×    /    same AgX display transform    /    raw reference averages three 4,096-sample exposures in linear light", 18, faint)
    ceiling = max(10, math.ceil(max(max(r["columns"]) for r in doc["rows"])/10)*10)
    bottom, height = 594, 115
    rows = doc["rows"]
    for i, (name, f, values) in enumerate(zip(doc["names"], images, rows)):
        x = 25+i*302
        label(x, 115, name, 22, mint if i == 0 else ink, True)
        page.paste(Image.fromarray(srgb8(f)).resize((288, 288), Image.Resampling.NEAREST), (x, 156))
        # One point per camera column, vertically integrated in a fixed aperture.
        def curve(r):
            return [(x+1+3*j, bottom-height*v/ceiling) for j, v in enumerate(r["columns"])]
        for t in (0, .5, 1):
            y = bottom-height*t
            draw.line([x, y, x+287, y], fill="#305050")
        draw.line(curve(rows[0]), fill=mint if i == 0 else "#69978e", width=2)
        if i:
            draw.line(curve(values), fill=gold, width=3)
        label(x, bottom-height-25, "Light above 1.0", 15, faint)
        label(x+285, bottom-height-25, f"0 – {ceiling}", 15, faint, anchor="ra")
        for r, (item, value) in enumerate((
                ("Light   /   sum", f"{values['excess']:.1f}"),
                ("Linear Y error", f"{values['linear']:.4f}" if i else "ref"),
                ("Display RGB error", f"{values['rgb']:.2f}" if i else "ref"))):
            label(x, 622+35*r, item, 18, faint)
            label(x+286, 620+35*r, value, 20, gold if i else mint, True, "ra")
    draw.line([25, 744, 1520, 744], fill="#416460")
    scatter = [v["excess"] for v in doc["seeds"]]
    label(27, 768, f"Each curve sums luminance above 1.0 per column in a fixed 32-pixel-radius circle. Green traces the raw average. Individual seed totals range from {min(scatter):.0f} to {max(scatter):.0f}.", 18)
    label(27, 808, "Linear error averages absolute luminance differences inside the circle. Display error includes the blue glass and rail across the whole square, in levels out of 255.", 18, faint)
    label(27, 848, "This frame illustrates the difference. See the 11-frame measurement for the moving reflection. The independent reference still has sampling noise.", 18, faint)
    page.save(path, compress_level=5)


def verify(root, source):
    folder = root/"checks"/"windows-4k"
    path = folder/"glint.png"
    doc, _ = analyze(root)
    require(source == doc["source"] and read(folder/"glint.json") == dict(doc, image=checksum(path)),
            "Mismatched reflection profile")
    return ("Sun profile", "Why does the glint look broken in one image?",
            "Each plot follows the same sensor columns as the image above it. A few bright rays carry "
            "most of the solar reflection. The RGB measure gives each display channel equal weight, "
            "so a better resolved highlight can coincide with a larger error over the full patch.", path, doc)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--kit", action="store_true")
    args = parser.parse_args()
    cv.setNumThreads(1)
    result, samples = analyze(args.root, args.kit)
    folder = args.root/"checks"/"windows-4k"
    output = folder/("glint-kit.png" if args.kit else "glint.png")
    plot(result, samples, output)
    write(output.with_suffix(".json"), dict(result, image=checksum(output)))
    for name, view in zip(LABELS, result["rows"]):
        print(name, "excess", round(view["excess"], 1), "linear", round(view["linear"], 6),
              "display", round(view["rgb"], 3))
