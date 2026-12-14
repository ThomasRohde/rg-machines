"""Did the measured motion trials survive preset selection and packaging?"""
from argparse import ArgumentParser
from pathlib import Path
import json
import re

from .jobs import Job, cv, paired, read, require, select, write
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


# The installed worker runs three separate processes in this order. The
# adjacent requests straddle a cut and must never warm from the other shot.
SEEK = {54: [54, 55], 14: [14, 13, 15], 53: [53, 52]}


def installation_proof(kit, lines):
    require(kit.spec["backend"] == "rust" and kit.settings["experiment"] == "default" and
            kit.shape == (2160, 3840, 3) and kit.indices == set(SEEK), "Wrong installed kit selection")
    loaded, expected, verified = None, list(SEEK), []
    for line in lines:
        if " RG " in line:
            event = json.loads(line.split(" RG ", 1)[1])
            if event["event"] == "ready":
                require(loaded is None and event["build"] == kit.spec["native"]["shader"],
                        "Unexpected installed worker startup")
                loaded = event["startup"]
            continue
        hit = re.search(r" \[1/1\] (\d{6}) ", line)
        if not hit:
            continue
        index = int(hit[1])
        require(loaded and expected and expected[0] == index, "Expected independent seeks in order")
        expected.pop(0)
        startup = {k: loaded[k] for k in KEYS}
        require(not loaded["research"] and startup["temporal"], "Expected compact temporal worker")
        if verified:
            require(verified[0]["startup"] == startup, "Installed worker settings changed")
        temporal = kit.receipt(index)["gpu"]["temporal"]
        require(temporal["generated"] == temporal["frames"] == SEEK[index],
                "Wrong warm-up at the cut or isolated seek")
        verified.append(dict(frame=index, startup=startup, generated=temporal["generated"]))
        loaded = None
    require(not expected and loaded is None, "Missing a completed independent seek")
    return verified


def installation(kit, full):
    kit.compatible(full)
    spec = kit.spec
    installed, release = spec["native"], full.spec["native"]
    require(all(installed[k] != release[k] for k in ("binaryHash", "shader")) and
            {**spec, "native": {**installed, "binaryHash": release["binaryHash"],
                                "shader": release["shader"]}} == full.spec,
            "Expected a new binary with the same renderer, settings and device")
    checks = installation_proof(kit, (kit.path/"render.log").read_text(encoding="utf-8").splitlines())
    for index in SEEK:
        a, b = paired(kit, full, index)
        require(a["projection"] == b["projection"] and
                a["gpu"]["temporal"]["frames"] == b["gpu"]["temporal"]["frames"] and
                a["gpu"]["temporal"]["coverage"] == b["gpu"]["temporal"]["coverage"] and
                a["gpu"]["distribution"] == b["gpu"]["distribution"], "Changed installed frame")
    return dict(job=kit.id, binary=installed["binaryHash"], shader=installed["shader"],
                checks=checks, comparison=image_differences([full, kit], list(SEEK)))


def collect(root, plans, films):
    config = next(f for f in films if f["id"] == "bell4k")
    results = [compare(root, plans[mode], config["paths"][index], mode)
               for index, mode in enumerate(("cinematic", "production"), 1)]
    require(results[0]["binaries"] == results[1]["binaries"], "Different release or test builds")
    if plans.get("package"):
        for i, mode in enumerate(("cinematic", "production")):
            kit = Job(root/plans["package"]/mode)
            full = Job(root/config["paths"][i+1])
            results[i]["installation"] = installation(kit, full)
        require(results[0]["installation"]["binary"] == results[1]["installation"]["binary"],
                "Different installed binaries")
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
        if "installation" in r:
            setup = r["installation"]["comparison"]
            print("  Separate build", setup["png"]["samePixels"], "RGB16 and",
                  setup["exr"]["samePixels"], "linear matches against full delivery")


if __name__ == "__main__":
    main()
