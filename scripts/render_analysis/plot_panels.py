"""Compare emitter sampling proposals at equal shadow-ray counts."""
from argparse import ArgumentParser
from pathlib import Path
import numpy as np
from .jobs import require, read, write
from .media import Image, ImageDraw, font, checksum

METHODS = ["independent", "packed", "warp", "packed-warp"]


def measure(path):
    d = read(path)
    require(d["limits"] == [4, 8, 12, 16, 24, 32, 48, 96] and d["seeds"] == 512 and
            len(d["rows"]) == 560 and 0 <= d["maximumPdfError"] < 2e-5, "Panel trial format")
    summary = []
    for blocked in (False, True):
        for method in METHODS:
            rows = [r for r in d["rows"] if r["method"] == method and bool(r["point"][6]) == blocked]
            sites = [(r["room"], *r["point"]) for r in rows]
            reference = np.array([r["reference"] for r in rows])
            top = np.asarray([s[5] == 1 for s in sites])
            mean = np.array([r["mean"] for r in rows])
            mse = np.array([r["mse"] for r in rows])
            require(len(set(sites)) == 70 and top.sum() == 10 and mean.shape == mse.shape == (70, 8)
                    and np.isfinite(mean).all() and (mse >= 0).all(), "Incomplete panel set")
            if method == METHODS[0]:
                control, layout, truth = mse, sites, reference
            require(sites == layout and np.array_equal(truth, reference), "Reference changed")
            rms = np.sqrt(mse.sum(axis=0) / np.sum(reference**2))
            dc = float(np.sqrt(np.sum((mean[:, -1]-truth)**2) / np.sum(truth**2)))
            archived = next(r for r in d["summary"] if r["occluder"] == blocked and r["method"] == method)
            require(np.allclose(archived["relativeRms"], rms, rtol=1e-8) and
                    abs(dc - archived["dcError96"]) < 1e-8, "Summary mismatch")
            summary.append(dict(blocked=blocked, method=method, rms=rms.tolist(), dcError=dc,
                wins=np.sum(mse < control, axis=0).tolist(),
                upwardRatio=np.sqrt(mse[top].sum(axis=0)/control[top].sum(axis=0)).tolist()))
    return dict(schema="rg-panel-control/1", source=checksum(path), count=len(layout),
                samples=d["limits"], seeds=d["seeds"], maxPdf=d["maximumPdfError"], trials=summary)


def draw(d, target):
    im = Image.new("RGB", (1220, 758), "#f3f0e9")
    p = ImageDraw.Draw(im)
    dark, muted, grid = "#152e33", "#46616a", "#d2d6d2"
    colors = ["#ae4c25", "#3b58ac", "#987324", "#00796c"]
    names = ["Uniform", "Joint selection", "Area warp", "Joint + warp"]

    def text(x, y, msg, size=16, col=dark, heavy=False, anchor="la"):
        p.text((x, y), msg, fill=col, font=font(size, heavy), anchor=anchor)

    text(38, 24, "RG    /    OPTICAL BENCH                                     07     RECTANGULAR LIGHTS", 14, muted, True)
    text(38, 48, "A better place to sample the window", 32, dark, True)
    text(38, 103, "Relative RMS error at equal sample counts. Each sample chooses one of three panels. Lower is better.", 17, muted)
    for i, label in enumerate(names):
        x = [42, 242, 491, 710][i]
        p.line((x, 162, x+23, 162), fill=colors[i], width=4)
        text(x+34, 150, label, 16, colors[i], True)

    for b, x0 in enumerate([42, 640]):
        group = d["trials"][4*b:4*b+4]
        text(x0, 202, ["Open surface", "Partial shadow"][b], 20, dark, True)
        for k in range(6):
            y = 470-45*k
            p.line((x0+54, y, x0+522, y), fill=grid)
            text(x0+42, y, f"{10*k}%", 14, muted, False, "rm")
        for m, row in enumerate(group):
            pts = []
            for n, value in zip(d["samples"], row["rms"]):
                x = x0+59+456*np.log(n/4)/np.log(24)
                y = 470-450*value
                pts.append((x, y))
                if m == 0:
                    text(x, 480, str(n), 14, muted, False, "ma")
            p.line(pts, fill=colors[m], width=3)
            for x, y in pts:
                p.ellipse((x-4, y-4, x+4, y+4), fill=colors[m])
        text(x0+286, 508, "Samples per estimate", 15, muted, False, "ma")
        for y, i in [(552, 2), (583, 6)]:
            control, best = group[0]["rms"][i], group[3]["rms"][i]
            text(x0, y, f"{d['samples'][i]} samples", 16, dark, True)
            text(x0+118, y, f"{control:.2%}   →   {best:.2%}", 16)
            text(x0+319, y, f"{group[3]['wins'][i]} of 70 improved", 16, colors[3], True)
    p.line((40, 638, 1180, 638), fill=grid)
    text(40, 658, "Two rooms × five positions × seven normal directions, each tested with 512 random seeds against a 384 × 384 grid per panel.", 16, dark)
    text(40, 692, "This host test isolates direct light on matte surfaces. It excludes other illumination, specular paths, filtering and GPU time.", 16, muted)
    im.save(target)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    opt = parser.parse_args()
    summary = measure(opt.input)
    draw(summary, opt.input.with_suffix(".png"))
    write(opt.input.with_suffix(".summary.json"), summary)


if __name__ == "__main__":
    main()
