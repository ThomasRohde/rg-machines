"""Did the measured motion trials survive preset selection and packaging?"""
from argparse import ArgumentParser
from pathlib import Path
import re

from .jobs import cv, paired, read, require, select, write
from .repeatability import exposure_cost, image_differences
from .report_jobs import NAMES, result

FRAMES = select("11-16,38-41,48-51,54-58")
KEYS = ("compact", "temporal", "historyMask", "queueStep", "varySeed", "filter",
        "reconstruction", "transportSha256", "solarSamples", "solarFocus", "solarSha256")


def identity(a, b, first, final):
    require(a["backend"] == b["backend"] == "rust", "Expected two native runs")
    p, q = a["settings"], b["settings"]
    require(q["experiment"] == "default" and p["experiment"].endswith("-temporal") and
            {**p, "experiment": "default"} == q, "Changed preset options")
    left, right = a["native"], b["native"]
    require(all(left[k] != right[k] for k in ("binaryHash", "shader")) and
            {**left, "binaryHash": right["binaryHash"], "shader": right["shader"]} == right,
            "Expected a distinct build on the same device")
    require(first["research"] and not final["research"] and final["temporal"] and
            first["programCount"] > final["programCount"] and all(first[k] == final[k] for k in KEYS)
            and all(re.fullmatch("[0-9a-f]{64}", final[k]) for k in ("transportSha256", "solarSha256")),
            "Different integrator, history or reflection pass")


def compare(root, trial, full, mode):
    early, _, r0 = result(root/trial)
    job, _, r1 = result(root/full)
    early.compatible(job)
    require(early.id != job.id and job.settings["mode"] == mode and
            job.shape == (2160, 3840, 3) and early.indices == set(FRAMES) and
            job.indices == set(range(120)), "Wrong delivery or motion selection")
    p, q = (run["summary"]["stats"]["readyEvent"]["startup"] for run in (r0, r1))
    identity(early.spec, job.spec, p, q)
    cuts = {f: job.receipt(f)["cut"] for f in job.indices}
    cost = [exposure_cost(run["times"], cuts) for run in (r0, r1)]
    require(cost[0]["extra"] > 0 and cost[1]["extra"] == 0, "Incorrect warm-up")
    checks = []
    for i in FRAMES:
        x, y = paired(early, job, i)
        require(x["projection"] == y["projection"], f"Camera or object change on F{i}")
        a, b = x["gpu"], y["gpu"]
        ta, tb = a["temporal"], b["temporal"]
        checks.append(dict(index=i, neighbours=ta["frames"],
                           sameBudget=a["distribution"] == b["distribution"],
                           sameCoverage=ta["coverage"] == tb["coverage"]))
    return dict(engine=NAMES.index(r1["engine"]), experiment=early.settings["experiment"],
                trial=early.id, release=job.id, binaries=[j.spec["native"]["binaryHash"] for j in (early, job)],
                programs=[p["programCount"], q["programCount"]], parameters={k: q[k] for k in KEYS},
                selections=checks, costs=cost, comparison=image_differences([early, job], FRAMES))


def collect(root, plans, films):
    config = next(f for f in films if f["id"] == "bell4k")
    results = [compare(root, plans[mode], config["paths"][index], mode)
               for index, mode in enumerate(("cinematic", "production"), 1)]
    require(results[0]["binaries"] == results[1]["binaries"], "Different release or test builds")
    return results


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--plan", type=Path, default=Path("scripts/render_analysis/study.json"))
    args = parser.parse_args()
    cv.setNumThreads(1)
    cfg = read(args.plan)
    runs = collect(args.root, cfg["promotion"], cfg["films"])
    write(args.root/"checks"/"promotion.json", runs)
    for r in runs:
        comp = r["comparison"]
        print(r["experiment"], "same RGB16", comp["png"]["samePixels"], "same linear", comp["exr"]["samePixels"],
              "same allocation", sum(row["sameBudget"] for row in r["selections"]),
              "same coverage", sum(row["sameCoverage"] for row in r["selections"]))


if __name__ == "__main__":
    main()
