"""Spatial covariance at camera discontinuities under independent scrambles.

No photographic images are filtered by this diagnostic. Use the raw 6x128
visibility grids from the sensor example. A reduction in low-frequency error
need not imply lower spatial variance or better path-traced films.
"""
import argparse
from pathlib import Path

import numpy as np

from .jobs import read, write, require
from .media import Image, ImageDraw, font


def windows(v, side):
    if side == 1:
        return v
    # Valid, overlapping square means. Include tile boundaries and avoid
    # padding the edge with any made-up samples.
    c = np.pad(v, [(0, 0), (0, 0), (1, 0), (1, 0)]).cumsum(-1).cumsum(-2)
    return (c[..., side:, side:] + c[..., :-side, :-side]
            - c[..., :-side, side:] - c[..., side:, :-side]) / (side * side)


def estimate(cells, reference):
    # cells[card,seed,y,x]. The reference for the flat target is shared
    # by its six scanlines. The noise estimate uses only seed differences.
    mean = cells.mean(axis=1, keepdims=True)
    mask = (reference > 0.005) & (reference < 0.995)
    require(mask.any(), "Need some partially visible pixels")
    result = {}
    for size in (1, 2, 4):
        field = windows(cells, size)
        noise = field.var(axis=1, ddof=1)
        result["sigma" + str(size)] = float(np.sqrt(noise.mean(dtype=np.float64)))
        if size == 1:
            edge = np.broadcast_to(mask[:, None, :], noise.shape)
            result["edge"] = float(np.sqrt(noise[edge].mean()))
            result["byTarget"] = [float(x) for x in np.sqrt(np.mean(noise, axis=(1, 2)))]
    profile = mean[:, 0].mean(axis=1)
    result["meanProfileMAE"] = float(np.abs(profile - reference).mean())
    result["meanAreaError"] = float(np.abs(profile.sum(-1) - reference.sum(-1)).mean())
    return result


def collect(path):
    doc = read(path)
    config, tests = doc["grids"], doc["trials"]
    reference = np.array([v["reference"] for v in tests])
    require(len(tests) == 24 and reference.shape == (24, 128) and config["dtype"] == "<f4"
            and config["height"] == 6 and config["width"] == 128 and config["seeds"] > 1,
            "Unexpected sensor fixture")
    trials = np.memmap(path.with_suffix(".f32"), mode="r", dtype="<f4")
    caps = config["caps"]
    methods = config["methods"]
    a = trials.reshape(24, len(methods), len(caps), config["seeds"], 6, 128)
    require(methods[0] == [0, False] and np.isfinite(a).all() and a.min() >= 0 and a.max() <= 1,
            "Bad reference or sample")
    rows = []
    for i, (bits, joint) in enumerate(methods):
        name = f"{1 << bits} x {1 << bits}" if bits else "Pixel"
        if joint:
            name += " + 3D"
        summary = []
        for j, cap in enumerate(caps):
            cells = a[:, i, j].astype(np.float64)
            require(np.max(np.abs(cells * cap - np.rint(cells * cap))) < 0.0001,
                    "Unexpected fractional hit")
            res = estimate(cells, reference)
            base = rows[0]["statistics"][j] if i else res
            summary.append(dict(samples=cap, **res,
                                ratio1=res["sigma1"] / base["sigma1"],
                                ratio2=res["sigma2"] / base["sigma2"],
                                ratio4=res["sigma4"] / base["sigma4"]))
        rows.append(dict(name=name, side=1 << bits, joint=joint, statistics=summary))
        print(f"{name:15} " + "   ".join(
            f"{r['samples']}: {r['ratio1']:.3f}/{r['ratio4']:.3f}" for r in summary))
    return dict(schema="rg-spatial/1", config=config, rows=rows,
                targets=[t["run"] + "/" + t["name"] for t in tests]), a, reference


def chart(doc, raw, reference, index, path):
    config = doc["config"]
    rows = doc["rows"]
    canvas = Image.new("RGB", (1220, 746), "#f3f0e9")
    d = ImageDraw.Draw(canvas)
    ink, sub, grid, green, copper = "#152e33", "#46616a", "#d6d5cc", "#007f74", "#bc592d"

    def label(x, y, msg, size=15, color=ink, strong=False, anchor="la"):
        d.text((x, y), msg, font=font(size, strong), fill=color, anchor=anchor)

    def desc(i):
        s = rows[i]["side"]
        return ("Per pixel" if s == 1 else f"{s} × {s} pixels") + (" + joint time" if rows[i]["joint"] else "")

    label(38, 24, "RG    /    OPTICAL BENCH                                     05     SPATIAL SAMPLING", 14, sub, True)
    label(38, 48, "How much camera noise collects in patches?", 32, ink, True)
    label(38, 106, f"{config['seeds']} independent seeds for each of 24 defocus, camera and motion targets. Lower is better.", 17, sub)
    for i, x, color in [(0, 806, copper), (index, 965, green)]:
        d.rectangle((x, 61, x + 17, 69), fill=color)
        label(x + 24, 54, desc(i), 15, color, True)

    for x0, key, title in [(40, "sigma1", "Single pixel"), (641, "sigma4", "Mean over 4 × 4 pixels")]:
        label(x0, 159, title + "   ·   RMS noise (%)", 17, ink, True)
        top = max(s[key] for n in [0, index] for s in rows[n]["statistics"]) * 100
        step = max(0.25, np.ceil(top) / 4)
        for k in range(5):
            y = 410 - k * 49
            d.line((x0 + 51, y, x0 + 528, y), fill=grid)
            label(x0 + 39, y, f"{k*step:g}", 14, sub, False, "rm")
        for i, color in [(0, copper), (index, green)]:
            points = []
            for stat in rows[i]["statistics"]:
                x = x0 + 73 + 432 * np.log(stat["samples"] / 4) / np.log(12)
                y = 410 - 49 * stat[key] * 100 / step
                points.append((x, y))
                if i == 0:
                    label(x, 420, str(stat["samples"]), 14, sub, False, "ma")
            d.line(points, fill=color, width=3)
            for x, y in points:
                if i == 0:
                    d.ellipse((x - 5, y - 5, x + 5, y + 5), fill="#f3f0e9", outline=color, width=2)
                else:
                    d.rectangle((x - 2, y - 2, x + 2, y + 2), fill=color)
        label(x0 + 290, 450, "Samples per pixel   ·   log scale", 14, sub, True, "ma")

    pick = doc["targets"].index("pan/Near slide")
    j = config["caps"].index(12)
    label(38, 498, "A defocused moving edge at 12 samples per pixel", 18, ink, True)
    for x, i in [(40, 0), (643, index)]:
        delta = raw[pick, i, j, 0] - reference[pick, None, :]
        pixels = np.clip(128 + 512 * delta[:, 32:96], 0, 255).astype(np.uint8)
        canvas.paste(Image.fromarray(pixels).resize((512, 48), Image.Resampling.NEAREST), (x, 540))
        label(x, 596, desc(i), 15, sub, True)
    label(38, 652, "Patches are used to measure spatial correlation. Each camera ray still belongs to exactly one pixel.", 16, ink, True)
    label(38, 684, "The crops show error against the 512-sample Cycles profile at 8× and 2× contrast for one seed. Graphs show variation across seeds.", 15, sub)
    canvas.save(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fixture", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--show", type=int, default=3)
    args = parser.parse_args()
    data, samples, reference = collect(args.fixture)
    require(0 < args.show < len(data["rows"]), "Choose a camera variant")
    data["illustrated"] = args.show
    write(args.output, data)
    chart(data, samples, reference, args.show, args.output.with_suffix(".png"))


if __name__ == "__main__":
    main()
