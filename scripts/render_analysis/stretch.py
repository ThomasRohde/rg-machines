"""What is the visible cost of aiming below ten seconds or one second at 4K?

These are fresh films with explicit CLI overrides. The two default presets,
worker binary, number of frames and two delivery codecs are held fixed.
"""
from argparse import ArgumentParser
import os
from pathlib import Path
from urllib.parse import quote

from .assess import analyze
from .calibration import FRAMES, score_fields
from .check_views import CHECK
from .jobs import Job, cv, read, require, write
from .matched import matched_review
from .repeatability import exposure_cost
from .report_jobs import averages, record, result, scores

TESTS = {
    "limit-c64": (1, 64, "oidn", "Cinematic · 64"),
    "limit-p4": (2, 4, "oidn-quick", "Production · 4"),
    "limit-p4-optix": (2, 4, "optix", "4 · OptiX HDR"),
}
FULL = list(range(120))


def expected(control, cap, denoiser):
    require(control["backend"] == "rust" and control["settings"]["experiment"] == "default",
            "A release mode is required")
    return dict(control, settings=dict(control["settings"], samples=cap, denoiser=denoiser),
                native=dict(control["native"], filter=denoiser))


def confirm_cost(times, cuts):
    accounting = exposure_cost(times, cuts)
    require(accounting["filtered"] and accounting["generated"] == len(FULL)
            and [r["index"] for r in times] == FULL, "Different chronological exposure schedule")
    return accounting


def collect(root, target, series, *, run=False, names=TESTS):
    require(series["id"] == "bell4k", "Expected 4K film")
    base = [Job(root/p) for p in series["paths"]]
    high = Job(root/series["reference"]["job"])
    held = Job(root/"check512-4k"/"blender-01")
    require(high.id == held.id and high.settings["samples"] == 512 and high.settings["threshold"] == .002
            and sorted(high.indices) == FRAMES and sorted(held.indices) == CHECK and
            high.shape == (2160, 3840, 3), "Inconsistent higher-sample references")
    cuts = {i: base[0].receipt(i)["cut"] for i in FULL}
    items = []
    for name in names:
        mode, cap, denoiser, label = TESTS[name]
        parent = base[mode]
        rel = name+"/"+parent.path.name
        triplet = result(root/rel)
        job, batch, raw = triplet
        require(job.spec == expected(parent.spec, cap, denoiser), "Unexpected change to release settings")
        require(batch["complete"] and len(batch["runs"]) == 1 and sorted(job.indices) == FULL and
                all(job.receipt(i)["cut"] == cuts[i] for i in FULL), "Missing outputs or wrong cut")
        time = record(*triplet)
        require(len(time["outputs"]) == 2 and time["order"] == FULL, "Need both complete videos")
        window = confirm_cost(raw["times"], cuts)
        audit = matched_review(root, target, name, [triplet], series["film"], run)
        measures = []
        for reference, indices, folder in [(high, FRAMES, "fit"), (held, CHECK, "check"), (base[0], FULL, "film")]:
            destination = root/"limits"/name/folder
            if run:
                analyze(reference, job, indices, destination, False, True)
            q = scores(destination, reference, job, indices)
            if indices == FULL:
                require(q["aggregate"]["warpedMAE"]["count"] == 116, "Expected 116 within-shot pairs")
                measures.append(dict(means=averages(q), rows=q["rows"]))
            else:
                measures.append(score_fields(q))
        original = quote(Path(os.path.relpath(job.path/"frames", target)).as_posix())
        items.append(dict(name=name, label=label, mode=mode, path=rel, id=job.id, timing=time,
                          folder=original, audit=audit, windows=window,
                          fit=measures[0], check=measures[1], film=measures[2]))
    return items


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--plan", type=Path, default=Path(__file__).with_name("study.json"))
    parser.add_argument("--only", choices=TESTS, help="Audit and score one film")
    args = parser.parse_args()
    cv.setNumThreads(1)
    root = args.root.resolve()
    series = next(f for f in read(args.plan)["films"] if f["id"] == "bell4k")
    for row in collect(root, root/"report", series, run=True, names=[args.only] if args.only else TESTS):
        write(root/"limits"/row["name"]/"run.json", row)
        print(row["label"], "mean", row["timing"]["mean"], "delivery", row["timing"]["delivery"],
              "check FLIP", row["check"]["flip"], "whole-film FLIP", row["film"]["means"]["flip"])


if __name__ == "__main__":
    main()
