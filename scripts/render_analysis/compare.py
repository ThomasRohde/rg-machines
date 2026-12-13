"""Quantify matched, decoded source frames. See renderer/native/BENCHMARK.md."""
import argparse
import importlib.metadata
import platform
import time
from pathlib import Path

from .jobs import Job, paired, require, select, write
from .metrics import linear_scores, mean, spatial, temporal, y709
from .progress import previous, proof, scorer_hash, seal

import cv2 as cv
import numpy as np


def heat(path, field, gain=1):
    y = cv.resize(field, (min(1280, field.shape[1]), min(720, field.shape[0])),
                  interpolation=cv.INTER_AREA)
    u = np.rint(np.clip(y * (255 * gain), 0, 255)).astype(np.uint8)
    ok = cv.imwrite(str(path), cv.applyColorMap(u, cv.COLORMAP_INFERNO),
                    [cv.IMWRITE_PNG_COMPRESSION, 2])
    require(ok, f"Could not write {path}")


def aggregate(rows):
    results = {}
    for key in sorted({k for row in rows for k in row} - {"index", "cut", "time", "exact"}):
        values = [r[key] for r in rows if r.get(key) is not None]
        if values:
            results[key] = dict(mean=mean(values), median=float(np.median(values)),
                                p95=float(np.percentile(values, 95)), min=min(values),
                                max=max(values), count=len(values))
    return results


def compare(first, second, indices, directory, flip_indices, heat_indices, *, resume=False):
    first.compatible(second)
    require(indices and set(indices) <= (first.indices & second.indices),
            "Frame selection absent from at least one render")
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    metadata = dict(schema="rg-quality/1", reference=first.id, test=second.id,
                    source=first.spec["input"], frameSize=list(first.shape[:2])[::-1],
                    frames=indices, python=platform.python_version(), opencv=cv.__version__,
                    scorer=scorer_hash(), flipFrames=sorted(flip_indices), heatFrames=sorted(heat_indices),
                    numpy=np.__version__, flip=importlib.metadata.version("flip-evaluator"),
                    flipPPD=67, deltaE="CIE76 D65", flowWidth=min(first.shape[1], 960))
    saved = previous(first, second, directory, metadata) if resume else None
    if saved and saved["complete"]:
        print("Verified completed analysis", directory, flush=True)
        return saved
    rows = list(saved["rows"]) if saved else []
    proofs = list(saved["proofs"]) if saved else []
    prior = saved["analysisSeconds"] if saved else 0
    prev_a = prev_b = None
    clock = time.perf_counter()
    if rows:
        last = rows[-1]["index"]
        print("Verified earlier measurements through F" + str(last), flush=True)
        # Reconstruct the joining transition from the same uncompressed pair.
        prev_a = y709(first.pixels(first.receipt(last)))
        prev_b = y709(second.pixels(second.receipt(last)))
    for pos in range(len(rows), len(indices)):
        index = indices[pos]
        ra, rb = paired(first, second, index)
        scores = linear_scores(first.pixels(ra, True), second.pixels(rb, True))
        a, b = first.pixels(ra), second.pixels(rb)
        stats, err, ya, yb = spatial(a, b, index in flip_indices)
        scores.update(stats)
        if index in heat_indices:
            heat(directory / f"absolute-{index:06}.png", np.mean(np.abs(a - b), 2), 4)
            if err is not None:
                heat(directory / f"flip-{index:06}.png", err)
        del a, b, err
        if rows and rows[-1]["index"] + 1 == index and rows[-1]["cut"] == ra["cut"]:
            motion, dt, residual = temporal(prev_a, prev_b, ya, yb)
            scores.update(motion)
            if index in heat_indices:
                heat(directory / f"temporal-{index:06}.png", dt, 12)
                heat(directory / f"warped-{index:06}.png", residual, 12)
            del dt, residual
        prev_a, prev_b = ya, yb
        rows.append(dict(index=index, time=ra["time"], cut=ra["cut"], **scores))
        proofs.append(proof(ra, rb, directory, index, index in flip_indices,
                            index in heat_indices, "temporalMAE" in scores))
        elapsed = time.perf_counter() - clock + prior
        results = dict(**metadata, complete=len(rows) == len(indices), rows=rows,
                       aggregate=aggregate(rows), proofs=proofs, analysisSeconds=elapsed)
        results["checksum"] = seal(results)
        write(directory / "quality.json", results)
        print(f"[{pos+1}/{len(indices)}] {index}  SSIM {stats['ssim']:.4f}  "
              f"dE {stats['deltaE76']:.3f}  FLIP {stats.get('flip', '-')}"
              f"  {elapsed:.1f} s", flush=True)
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("test", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--frames", help="e.g. 14,39-44,48,50,56. Defaults to identical schedules.")
    parser.add_argument("--flip", default="all", help="all, none, or frame selection")
    parser.add_argument("--heatmaps", default="none", help="all, none, or frame selection")
    parser.add_argument("--resume", action="store_true", help="Verify and continue a partially scored sequence")
    args = parser.parse_args()
    first, second = Job(args.reference), Job(args.test)
    require(args.frames or first.indices == second.indices, "Different schedules. Specify --frames.")
    indices = select(args.frames) if args.frames else sorted(first.indices)

    def subset(option):
        if option in ("all", "none"):
            return set(indices) if option == "all" else set()
        subset = set(select(option))
        require(subset <= set(indices), "Select from frames being compared")
        return subset

    compare(first, second, indices, args.output, subset(args.flip), subset(args.heatmaps), resume=args.resume)


if __name__ == "__main__":
    main()
