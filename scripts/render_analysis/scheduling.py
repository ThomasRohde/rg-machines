"""Verify image identity and count GPU work across scheduling variants."""
import argparse
from pathlib import Path
from statistics import mean

import numpy as np

from .jobs import Job, paired, read, require, write


def compatible(reference, other):
    reference.compatible(other)
    require(reference.indices == other.indices, "Different frame sets")
    require(reference.spec["backend"] == other.spec["backend"] == "rust", "Expected Rust jobs")
    for key in ("native", "renderer"):
        require(reference.spec[key] == other.spec[key], f"Different {key} fingerprint")
    def stripped(job):
        return {k: v for k, v in job.settings.items() if k != "experiment"}
    require(stripped(reference) == stripped(other), "A quality setting changed")
    # A single-pass launch of the actual continuation kernel isolates the
    # queue algorithm from differences in compiler contraction across PTX.
    alternatives = {
        "default": {"default", "narrow", "wide", "compact", "serial", "rebuild",
                    "regs-64", "regs-96", "regs-128", "ser", "regroup", "hold"},
        "hold": {"hold", "compact"},
        "layered": {"layered", "shadow", "query"},
        "priority": {"priority", "spread"},
        "pigment-hold": {"pigment-hold", "pigment-queue"},
        "separate-queue": {"separate-queue", "closed-queue"},
        "closed-queue": {"closed-queue", "hold-budget-queue", "separate-queue"},
        "early-ser": {"early-ser", "roulette"},
    }
    for name in ("footprint-film", "footprint-film-sparse", "film-mid"):
        for suffix in ("-temporal", "-queue"):
            key = name + suffix
            alternatives[key] = {key, name + "-aligned" + suffix}
    control = reference.settings["experiment"]
    require(control in alternatives, "Use the unmodified schedule as control")
    require(other.settings["experiment"] in alternatives[control], "This experiment can change the estimator")
    metadata = [read(j.path / "summary.json")["stats"] for j in (reference, other)]
    if "-aligned-" in other.settings["experiment"]:
        x, y = [s["readyEvent"]["startup"] for s in metadata]
        require(x["transportSha256"] == y["transportSha256"] and x["compact"] and y["compact"]
                and min(x["queueStep"], y["queueStep"]) > 0, "Different transport or missing queue")
    a, b = [s["order"] for s in metadata]
    require(a == b and sorted(a) == sorted(reference.indices), "Different launch order")
    return a


def differences(a, b, linear):
    require(a.shape == b.shape, "Different image dimensions")
    delta = np.abs(a - b)
    return dict(changedPixels=int(np.any(delta != 0, axis=-1).sum()),
                max=float(delta.max()) if linear else round(float(delta.max()) * 65535),
                mean=float(delta.mean(dtype=np.float64)) * (1 if linear else 65535))


def stats(job, order):
    frames = [job.receipt(i) for i in order]
    gpu = [v["gpu"] for v in frames]
    dist = [g.get("distribution") for g in gpu]
    timings = read(job.path / "summary.json")
    startup = timings["stats"]["readyEvent"].get("startup", {})
    return dict(id=job.id, experiment=job.settings["experiment"],
                seconds=mean(v["seconds"] for v in frames),
                warm=mean(v["seconds"] for v in frames[1:]) if len(order) > 1 else None,
                trace=mean(g["trace"] for g in gpu),
                batches=sum(g["batches"] for g in gpu),
                step=startup.get("queueStep"), rows=startup.get("queueRows"),
                continuedPixels=(sum(g["continuedPixels"] for g in gpu)
                                 if all("continuedPixels" in g for g in gpu) else None),
                samplesPerPixel=mean(g["samplesPerPixel"] for g in gpu),
                atCap=mean(d["atCap"] for d in dist) if all(dist) else None,
                rowEfficiency=mean(d["rowEfficiency"] for d in dist) if all(dist) else None,
                frameDistribution=dist, allocatedMiB=max(v["peakAllocatedMiB"] for v in frames),
                uploadAndBuild=startup.get("geometryUploadAndGas"),
                residency=startup.get("residency"),
                delivery=timings["deliverySeconds"])


def pair_hashes(a, b):
    return {ext: [a[ext]["sha256"], b[ext]["sha256"]] for ext in ("png", "exr")}


def step_pair(entry, a, b, order):
    """Match an already decoded step test to the exact frame pairs."""
    require(entry["schema"] == "rg-schedules/1" and entry["source"] == a.spec["input"]
            and entry["native"] == a.spec["native"] and entry["settings"] == a.settings
            and entry["order"] == order and entry["exact"], "Wrong queue study")
    source = stats(a, order)
    target = stats(b, order)
    result, = entry["variants"]
    require(entry["control"] == source and all(result[k] == v for k, v in target.items())
            and source["step"] > 0 and target["step"] > 0
            and source["continuedPixels"] >= 0 and target["continuedPixels"] >= 0,
            "Unmatched queue telemetry")
    rows = result["frames"]
    require([r["index"] for r in rows] == order and source["frameDistribution"] == target["frameDistribution"],
            "Unequal sample counts")
    for row in rows:
        a1, b1 = paired(a, b, row["index"])
        hashes = pair_hashes(a1, b1)
        require(row["hashes"] == hashes and a1["projection"] == b1["projection"]
                and row["equalSPP"] and all(row[x]["changedPixels"] == row[x]["max"] == 0
                and row[x]["byteIdentical"] == (v[0] == v[1]) for x, v in hashes.items()),
                "Step test does not identify these frames")
    return dict(control=a.id, aligned=b.id, count=len(rows),
                pixels=len(rows)*a.shape[0]*a.shape[1],
                files=sum(row[x]["byteIdentical"] for row in rows for x in ("exr", "png")),
                launches=[s["batches"] for s in (source, target)],
                step=[s["step"] for s in (source, target)],
                rows=[s["rows"] for s in (source, target)],
                continued=[s["continuedPixels"] for s in (source, target)],
                trace=[s["trace"] for s in (source, target)],
                delivery=[s["delivery"] for s in (source, target)])


def step_evidence(root, paths, points):
    require(len(paths) * 2 == len(points), "Expected one test for each pair of schedules")
    pairs = []
    for i, path in enumerate(paths):
        a, b = [Job(root/p["job"]) for p in points[2*i:2*i+2]]
        if "-aligned-" in a.settings["experiment"]:
            a, b = b, a
        require("-aligned-" in b.settings["experiment"], "Missing aligned test")
        order = compatible(a, b)
        pairs.append(step_pair(read(root/path), a, b, order))
    return pairs


def check(a, b):
    order = compatible(a, b)
    per_frame = []
    for frame in order:
        aa, bb = paired(a, b, frame)
        require(aa["projection"] == bb["projection"], f"Different camera at frame {frame}")
        row = dict(index=frame, hashes=pair_hashes(aa, bb),
                   equalSPP=aa["gpu"]["samplesPerPixel"] == bb["gpu"]["samplesPerPixel"]
                   and aa["gpu"].get("distribution") == bb["gpu"].get("distribution"))
        for ext, linear in (("png", False), ("exr", True)):
            row[ext] = differences(a.pixels(aa, linear), b.pixels(bb, linear), linear)
            row[ext]["byteIdentical"] = aa[ext]["sha256"] == bb[ext]["sha256"]
        per_frame.append(row)
    data = stats(b, order)
    baseline = stats(a, order)
    data.update(frames=per_frame, equalSPP=all(f["equalSPP"] for f in per_frame),
                traceSpeedup=baseline["trace"] / data["trace"],
                frameSpeedup=baseline["seconds"] / data["seconds"],
                deliverySpeedup=baseline["delivery"] / data["delivery"])
    for ext in ("png", "exr"):
        data[ext] = dict(changedPixels=sum(f[ext]["changedPixels"] for f in per_frame),
                         max=max(f[ext]["max"] for f in per_frame),
                         equalPairs=sum(f[ext]["byteIdentical"] for f in per_frame))
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("reference", type=Path)
    parser.add_argument("other", nargs="+", type=Path)
    parser.add_argument("--exact", action="store_true", help="Fail on any unequal pixel or sample mean")
    args = parser.parse_args()
    control = Job(args.reference)
    order = compatible(control, control)
    variants = []
    for path in args.other:
        test = check(control, Job(path))
        variants.append(test)
        print(path, f"trace {test['traceSpeedup']:.3f}x, frames {test['frameSpeedup']:.3f}x",
              f"PNG {test['png']['changedPixels']} changed pixels, EXR {test['exr']['changedPixels']}",
              flush=True)
    exact = all(v["equalSPP"] and v["exr"]["changedPixels"] == v["png"]["changedPixels"] == 0
                for v in variants)
    write(args.out, dict(schema="rg-schedules/1", source=control.spec["input"], native=control.spec["native"],
                         settings=control.settings, order=order, control=stats(control, order),
                         variants=variants, exact=exact))
    require(exact or not args.exact, "Unequal output, see report")


if __name__ == "__main__":
    main()
