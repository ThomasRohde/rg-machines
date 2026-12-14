"""Calibrate a faster Cycles control on four views before checking the films.

The main 96-sample comparison remains unchanged. This search estimates the
closest *tested* mean FLIP, not the sample cap for a perceptual tie.
"""
from argparse import ArgumentParser
import math
from pathlib import Path
from statistics import mean

from .assess import analyze
from .jobs import Job, cv, read, require, write
from .report_jobs import averages, record, result, scores
from .screen import wait_for

ORDER = (12, 48, 4, 20, 32, 8, 64, 16, 6, 40, 2, 24, 10, 96, 28)
FRAMES = [14, 41, 50, 56]
SIZES = {"4k": (2160, 3840, 3), "hd": (1080, 1920, 3)}
SCHEMA = "rg-cycles-match/1"


def nearest(points, target):
    """Minimize absolute distance between means. Break exact ties down."""
    require(sorted(p["cap"] for p in points) == sorted(ORDER), "Missing or repeated Cycles caps")
    require(all(math.isfinite(x) and 0 <= x <= 1 for x in [target, *(p["flip"] for p in points)]),
            "Expected finite FLIP scores")
    return min(points, key=lambda p: (abs(p["flip"] - target), p["cap"]))["cap"]


def order(size):
    return ORDER if size == "4k" else ORDER[::-1]


def batch_names(size, caps):
    require(caps and all(c in ORDER for c in caps), "Invalid selected caps")
    return [(f"matched-film-{size}-{c}", f"matched-room-{size}-{c}") for c in sorted(set(caps))]


def cycles(control, candidate, samples):
    """Include the device, code, assets, camera, codec settings and source."""
    wanted = {**control, "settings": {**control["settings"], "samples": samples}}
    require(control["backend"] == "blender" and control["blender"]["device"] == "OPTIX" and
            control["settings"]["samples"] == 96 and control["settings"]["threshold"] == .018 and
            candidate == wanted, "Only the Cycles sample cap may vary")


def score_fields(doc):
    values = averages(doc)
    errors = [row["flip"] for row in doc["rows"]]
    require(math.isclose(mean(errors), values["flip"], rel_tol=1e-12) and
            all(math.isfinite(x) and 0 <= x <= 1 for x in errors), "Invalid mean FLIP")
    return dict(perFrame=errors, **{k: values[k] for k in (
        "flip", "psnr", "ssim", "msSsim", "deltaE76", "edgeF1", "relativeYMAE")})


def sample(root, size, cap, *, render_scores=False, wait=0):
    name = f"calibrate-{size}-{cap}"
    wait_for(root/name/"results.json", wait)
    job, manifest, run = result(root/name/"blender-01")
    ref = Job(root/f"ref512-{size}"/"blender-01")
    baseline = Job(root/f"baseline-{size}"/"blender-01")
    cycles(baseline.spec, job.spec, cap)
    ref.compatible(job)
    require(manifest["complete"] and len(manifest["runs"]) == 1 and
            ref.shape == SIZES[size] and ref.settings["samples"] == 512 and
            ref.settings["threshold"] == .002 and sorted(ref.indices) == FRAMES and
            run["summary"]["stats"]["order"] == FRAMES, "Incorrect Cycles calibration schedule")
    folder = root/"calibration"/name
    if render_scores:
        analyze(ref, job, FRAMES, folder, False, True)
    quality = score_fields(scores(folder, ref, job, FRAMES))
    t = record(job, manifest, run)
    return dict(cap=cap, id=job.id, name=name, reference=ref.id, **quality, mean=t["mean"],
                delivery=t["delivery"], start=t["start"], frameTimes=t["times"],
                commit=t["commit"], gpu=t["gpu"], preflight=t["preflight"])


def select_controls(root, size):
    candidates = [sample(root, size, c) for c in order(size)]
    ref = Job(root/f"ref512-{size}"/"blender-01")
    records = []
    for mode, engine in (("cinematic", "rust"), ("production", "rust-production")):
        job, _, run = result(root/f"native-{size}"/f"{engine}-01")
        ref.compatible(job)
        require(job.settings["experiment"] == "default" and job.settings["mode"] == mode and
                run["summary"]["complete"] and run["summary"]["stats"]["order"] == list(range(120)),
                "Choose against the delivered film only")
        values = score_fields(scores(root/"high"/size/engine, ref, job, FRAMES))
        selected = nearest(candidates, values["flip"])
        records.append(dict(mode=mode, engine=engine, id=job.id, selected=selected, **values))
    return dict(schema=SCHEMA, size=size, frames=FRAMES, candidates=candidates, modes=records)


def verified(root, size):
    path = root/"calibration"/f"choice-{size}.json"
    doc = read(path)
    require(doc == select_controls(root, size), f"Changed calibration data in {path}")
    return doc


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("sweep", "choose", "jobs"))
    parser.add_argument("size", choices=SIZES)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--wait", type=int, default=0, help="Per scheduled batch, in seconds")
    args = parser.parse_args()
    require(0 <= args.wait <= 3600, "Invalid wait interval")
    cv.setNumThreads(1)
    root, size = args.root, args.size
    if args.action == "sweep":
        for cap in order(size):
            point = sample(root, size, cap, render_scores=True, wait=args.wait)
            print(point["name"], f"{point['mean']:.3f} s/frame   SSIM {point['ssim']:.6f}",
                  f"FLIP {point['flip']:.6f}", flush=True)
        return
    if args.action == "choose":
        doc = select_controls(root, size)
        path = root/"calibration"/f"choice-{size}.json"
        if path.exists():
            require(read(path) == doc, f"Existing selection differs in {path}")
        else:
            write(path, doc)
        for t in doc["modes"]:
            point = next(p for p in doc["candidates"] if p["cap"] == t["selected"])
            print(t["mode"], f"{t['flip']:.6f}", "closest Cycles", point["cap"], f"{point['flip']:.6f}")
    else:
        doc = verified(root, size)
        for film, room in batch_names(size, [m["selected"] for m in doc["modes"]]):
            print(film)
            print(room)


if __name__ == "__main__":
    main()
