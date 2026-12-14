"""Cross-validate cheap feature filters with disjoint samples in real exposures."""
import argparse
from pathlib import Path
import cv2 as cv
import numpy as np
from .jobs import read, write, require
from .guide_check import read_buffer


def kernel(a, factor):
    # A binomial 5x5 window and a robust noise estimate. A horizontal or
    # vertical straight edge has no mixed derivative. Additive independent
    # noise has four times the original power in this checker response.
    w = np.float32([1, 4, 6, 4, 1]) / 16

    def mean(x):
        return cv.sepFilter2D(x, -1, w, w)

    def norm(x):
        return (x*x).sum(2)

    avg = mean(a)
    if factor is None:
        return avg
    variance = (mean(norm(a)) - norm(avg)).clip(min=0)
    d = (a[1:, 1:] - a[1:, :-1]) - (a[:-1, 1:] - a[:-1, :-1])
    power = cv.boxFilter(np.pad(norm(d), ((0, 1), (0, 1)), mode="edge"), -1, (4, 4)) / 4
    alpha = (factor * power / (variance + 1e-8)).clip(0, 1)
    return a + (avg-a) * alpha[..., None]


def analyze(path):
    spec = read(path / "guides.json")
    require(spec["schema"] == "rg-filter-input/1" and spec["width"] == 1920, "Invalid inputs")
    rows = spec["batches"]
    require({x["kernel"] for x in rows} == {"layered"} and {x["mode"] for x in rows} == {"full"},
            "Use uniform budgets and the real motion")
    report = []
    for frame in sorted({r["frame"] for r in rows}):
        samples = {r["samples"]: r for r in rows if r["frame"] == frame}
        last = max(samples)
        require(last == 64 and 8 in samples, "Include 8, 64 sample exposures")

        def load(n, key):
            return read_buffer(path, spec["width"], samples[n], key)

        for count in sorted(samples)[:-1]:
            x = load(count, "albedo")
            # Subtract the first N contributions in the larger sum. This
            # works for linear feature means. It would be invalid after
            # normalizing averaged normals or spatial denoising.
            target = (last * load(last, "albedo") - count * x) / (last - count)
            for factor in [0, .5, 1, 1.5, 2, 3, None]:
                pred = x if factor == 0 else kernel(x, factor)
                delta = (pred - target)[2:-2, 2:-2]
                rmse = float(np.sqrt(np.mean(delta**2, dtype=np.float64)))
                report.append(dict(frame=frame, samples=count, reference=last-count,
                                   factor=factor, albedoRMSE=rmse))
    return dict(schema="rg-albedo-estimate/1", shaders=spec["shaders"], rows=report)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    args = parser.parse_args()
    cv.setNumThreads(1)
    data = analyze(args.path)
    write(args.path / "albedo.json", data)
    for r in data["rows"]:
        print(r["frame"], r["samples"], r["factor"], round(r["albedoRMSE"], 6))
