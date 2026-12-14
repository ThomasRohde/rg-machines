"""Join the image masks to a measured parameter sweep.

Scores for the full images are checked by report_jobs. The tables here also
check which frames and camera masks produced each regional aggregate. No
selection depends on an error value or on a candidate's own depth buffer.
"""
from math import isclose, isfinite
import numpy as np

from .coverage import NAMES, describe, inputs
from .jobs import read, require
from .media import checksum


def check_materials(data, size):
    summary = data["summary"]
    rows = data["rows"]
    keys = [(r["frame"], r["name"]) for r in rows]
    require(set(summary) == {name for _, name in keys} and len(keys) == len(set(keys)) and
            {i for i, _ in keys} <= set(data["frames"]) and data["erosionPixelsAt540p"] == 2,
            "Inconsistent material selection")
    result = {}
    for name, stats in summary.items():
        subset = [r for r in rows if r["name"] == name]
        count = sum(r["pixels"] for r in subset)
        require(all(0 < r["pixels"] <= size for r in subset) and
                stats["frames"] == [r["frame"] for r in subset] and
                count == stats["pixels"] and isclose(stats["share"], count / (size * len(data["frames"]))),
                "Incorrect visible area")
        result[name] = dict(pixels=count)
        for key in ("lumaMAE", "lumaBias", "ratioP50", "highPassCorrelation"):
            known = [(r["pixels"], r[key]) for r in subset if r[key] is not None]
            value = stats[key]
            if known:
                average = sum(n*x for n, x in known) / sum(n for n, _ in known)
                require(value is not None and isfinite(value) and isclose(value, average, abs_tol=1e-12),
                        f"Stale {name} average")
            else:
                require(value is None, "Missing detail")
            result[name][key] = value
    return result


def pooled(rows, size):
    total = np.zeros((len(NAMES), 3), dtype=np.float64)
    for row in rows:
        require([v["name"] for v in row] == list(NAMES) and
                sum(v["pixels"] for v in row) == size, "Incomplete footprint")
        for i, v in enumerate(row):
            n, mae, rms = v["pixels"], v["mae"], v["rmse"]
            require(isinstance(n, int) and 0 <= n <= size and isclose(n/size, v["coverage"]),
                    "Incorrect footprint count")
            if n:
                require(0 <= mae <= rms + 1e-10 <= 255.0001, "Invalid footprint error")
                total[i] += n, 3*n*mae, 3*n*rms*rms
            else:
                require(mae is None and rms is None, "Error in an empty region")
    return describe(total)


def aperture(path, masks, ref, job, frames):
    data = read(path / "coverage.json")
    spec, stamps = inputs(masks)
    require(spec["source"] == data["source"] == job.spec["input"] and
            data["schema"] == "rg-footprint-comparison/1" and data["reference"] == ref.id and
            all(spec[k] == data[k] == job.settings[k] for k in ("width", "height")) and
            all(spec[k] == job.settings[k] for k in ("rate", "shutter")) and
            frames == data["frames"] == [r["frame"] for r in data["rows"]] and
            len(data["tests"]) == 1 and data["tests"][0]["job"] == job.id,
            "Unexpected aperture experiment")
    rows = []
    for r in data["rows"]:
        i = r["frame"]
        require(stamps[i] == r["mask"] == checksum(masks / "cpu-variance" / f"{i:06}.png") and
                r["reference"] == ref.receipt(i)["png"]["sha256"] and len(r["scores"]) == 1 and
                r["scores"][0]["digest"] == job.receipt(i)["png"]["sha256"],
                "Unmatched images or mask in experiment")
        rows.append(r["scores"][0]["values"])
    actual = pooled(rows, data["width"] * data["height"])
    reported = data["tests"][0]["groups"]
    for a, b in zip(actual, reported, strict=True):
        require((a["name"], a["pixels"]) == (b["name"], b["pixels"]) and
                all(a[k] == b[k] or (a[k] is not None and b[k] is not None and
                    isclose(a[k], b[k], rel_tol=1e-9, abs_tol=1e-12))
                    for k in ("coverage", "energy", "mae", "rmse")), "Stale pooled aperture score")
    return reported


def collect(root, path, ref, job, manifest, quality):
    from .screen import targets
    doc = read(path / "screen.json")
    frames = sorted(job.indices)
    width = job.settings["width"]
    require(doc["schema"] == "rg-screen/1" and
            doc["source"] == job.spec["input"] == ref.spec["input"] and
            doc["name"] == path.name == job.path.parent.name and doc["job"] == job.id and
            doc["engine"] == manifest["engine"] and doc["reference"] == ref.id and
            doc["settings"] == job.settings and doc["frames"] == frames and
            doc["build"] == job.spec["native"]["binaryHash"] and doc["quality"] == quality,
            "Unmatched area experiment")
    name, ids, mask = targets(width, frames)
    require(doc["referenceName"] == name, "Wrong experiment reference")
    out = {}
    if ids:
        d = read(path / "materials.json")
        require(d["schema"] == "rg-material-check/1" and d["reference"] == ref.id and
                d["source"] == doc["source"] and d["candidate"] == job.id and
                d["frames"] == frames and d["summary"] == doc["materials"], "Stale material scores")
        out["finishes"] = check_materials(d, width * job.settings["height"])
    if mask:
        out["aperture"] = aperture(path, root / "checks" / mask, ref, job, frames)
        require(out["aperture"] == doc["coverage"], "Stale aperture scores")
    return out


def matching(areas):
    """Regions within one comparison must span the same set of pixels."""
    if not areas:
        return

    def counts(a):
        return ({name: values["pixels"] for name, values in a.get("finishes", {}).items()},
                [(r["name"], r["pixels"]) for r in a.get("aperture", [])])

    require(all(counts(a) == counts(areas[0]) for a in areas), "Regions changed within the trial")
