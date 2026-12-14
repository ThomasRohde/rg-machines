"""Regional bias diagnostic. Masks are approximate, unblurred and eroded.

Use match-visibility.mjs to prepare CPU masks. Unlike the primary image
metrics this purposefully excludes silhouette edges. Material indices are
tied to the pinned Finish enum and make no assumptions about film layout.
"""
from argparse import ArgumentParser
from pathlib import Path
import cv2 as cv
import numpy as np

from .jobs import Job, read, require, paired, select, write
from .metrics import mean, y709

NAMES = ("Miss Maple Walnut Oak Parquet Ebony End Brass BrassRim Bronze Steel Glass Ivory Red "
         "Rubber Pip Cobalt Aqua Milk Plaster Paint Linen Leaf Soil Blue Ochre Wine Terracotta Sky").split()


def describe(yr, yt, br, bt, dr, dt, lr, lt, part):
    a, b = yr[part], yt[part]
    ar, at = lr[part], lt[part]
    mean_y = mean(ar)
    ref = np.mean(br[part], axis=0, dtype=np.float64)
    test = np.mean(bt[part], axis=0, dtype=np.float64)
    ref_detail, test_detail = dr[part], dt[part]
    # Signed high pass correlation penalizes spatially unrelated "detail".
    energy = np.sqrt(mean(ref_detail**2)*mean(test_detail**2))
    corr = mean(ref_detail*test_detail)/energy if energy > 1e-12 else None
    return dict(pixels=int(a.size), referenceLinearY=mean_y, testLinearY=mean(at),
                ratio=mean(at)/mean_y if mean_y > 1e-6 else None,
                ratioP50=float(np.median((at + 0.001) / (ar + 0.001))),
                referenceRGB=ref.tolist(), testRGB=test.tolist(), biasRGB=(test-ref).tolist(),
                lumaMAE=mean(np.abs(a-b)), lumaBias=mean(b-a),
                refHighPass=mean(np.abs(ref_detail)), testHighPass=mean(np.abs(test_detail)),
                highPassCorrelation=corr,
                referenceP999=float(np.quantile(ar, 0.999)), testP999=float(np.quantile(at, 0.999)))


def interiors(path, erosion):
    source = cv.imread(str(path), cv.IMREAD_COLOR)
    require(source is not None and source.shape == (540, 960, 3), "Invalid ID image")
    ids = source[:, :, 2].copy()
    require(int(ids.max()) < len(NAMES), "Unknown material")
    k = cv.getStructuringElement(cv.MORPH_ELLIPSE, (2*erosion+1,) * 2)
    ids[cv.morphologyEx(ids, cv.MORPH_GRADIENT, k) != 0] = 255
    return ids


def analyze(root, reference, candidate, frames, erosion=2):
    config = read(root / "control.json")
    reference.compatible(candidate)
    require(config["source"] == reference.spec["input"] and config["rate"] == reference.settings["rate"]
            and set(frames) <= set(config["frames"]) & reference.indices & candidate.indices,
            "Wrong visibility pass or selection")
    h, w, _ = reference.shape
    rows = []
    for frame in frames:
        a, b = paired(reference, candidate, frame)
        path = root / "cpu-visibility" / f"{frame:06}.png"
        ids = interiors(path, erosion)
        mask = cv.resize(ids, (w, h), interpolation=cv.INTER_NEAREST)
        lr = y709(reference.pixels(a, True))
        lt = y709(candidate.pixels(b, True))
        br = reference.pixels(a)
        bt = candidate.pixels(b)
        yr, yt = y709(br), y709(bt)
        def detail(y):
            return y - cv.GaussianBlur(y, (0, 0), sigmaX=max(1., w/960.))
        dr, dt = detail(yr), detail(yt)
        for i, count in enumerate(np.bincount(mask.ravel())):
            if i == 255 or count < max(100, w*h/10000):
                continue
            row = describe(yr, yt, br, bt, dr, dt, lr, lt, mask == i)
            rows.append(dict(frame=frame, name=NAMES[i], **row))
    summary = {}
    columns = ("referenceLinearY", "testLinearY", "lumaMAE", "lumaBias", "refHighPass", "testHighPass",
               "highPassCorrelation", "ratioP50")
    for mat in NAMES:
        matches = [r for r in rows if r["name"] == mat]
        if not matches:
            continue
        def avg(key):
            items = [(r[key], r["pixels"]) for r in matches if r[key] is not None]
            return sum(v*n for v, n in items)/sum(n for _, n in items) if items else None
        stats = {k: avg(k) for k in columns}
        area = sum(r["pixels"] for r in matches)
        summary[mat] = dict(pixels=area, share=area/(w*h*len(frames)), frames=[r["frame"] for r in matches],
                            biasRGB=np.average([r["biasRGB"] for r in matches], axis=0,
                            weights=[r["pixels"] for r in matches]).tolist(), **stats)
    return dict(schema="rg-material-check/1", source=config["source"], reference=reference.id,
                candidate=candidate.id, frames=frames, erosionPixelsAt540p=erosion, summary=summary, rows=rows)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("visibility", type=Path)
    parser.add_argument("reference", type=Job)
    parser.add_argument("test", type=Job)
    parser.add_argument("output", type=Path)
    parser.add_argument("--frames", type=select, default=select("14,41,50,56"))
    args = parser.parse_args()
    result = analyze(args.visibility, args.reference, args.test, args.frames)
    write(args.output, result)
    print("Surface      Area     Med Y     Bias in display RGB codes    MAE    HF ratio   HF corr")
    for name, row in sorted(result["summary"].items(), key=lambda t: -t[1]["pixels"]):
        bias = " ".join(f"{i*255:+6.2f}" for i in row["biasRGB"])
        print(f"{name:10} {100*row['share']:5.1f}%   {row['ratioP50']:6.3f}  {bias}    "
              f"{row['lumaMAE']*255:5.2f}     {row['testHighPass']/max(row['refHighPass'],1e-10):5.2f}"
              f"     {row['highPassCorrelation'] or 0:6.3f}")


if __name__ == "__main__":
    main()
