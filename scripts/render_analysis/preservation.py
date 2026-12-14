"""Audit pre-integration Cycles images without importing any historical time."""
from argparse import ArgumentParser
from pathlib import Path
from statistics import mean
import math

from .jobs import Job, cv, paired, read, require, write
from .repeatability import image_differences


def confirm(before, after):
    """Older manifests predate contract, backend and driver identity keys."""
    for key in ("input", "settings", "assets", "format"):
        require(before[key] == after[key], f"Cycles {key} mismatch")
    for key in ("version", "build", "device", "name"):
        require(before["blender"][key] == after["blender"][key], f"Blender {key} mismatch")
    require(before["blender"]["device"] == "OPTIX" and
            before.get("backend", "blender") == after["backend"] == "blender" and
            before.get("contract", "rg-scene/1") == after["contract"] == "rg-scene/1" and
            before["renderer"] != after["renderer"], "Expected distinct Cycles code revisions")


def projection_error(before, after, settings):
    """Keep exactness counts separate from numeric pose and projection error."""
    require(before.keys() == after.keys() and before, "Different projected bodies")
    result = dict(poses=len(before), changed=0, pixels=0., metres=0., radians=0., depth=0.)
    for key, a in before.items():
        b = after[key]
        require(len(a) == len(b) == 10 and all(math.isfinite(x) for x in (*a, *b)),
                f"Invalid projection for {key}")
        result["changed"] += a != b
        distance = math.dist(a[:3], b[:3])
        pixels = math.hypot((a[3]-b[3])*settings["width"], (a[4]-b[4])*settings["height"])
        # Chord distance avoids acos cancellation for small angles.
        def unit(q):
            n = math.hypot(*q)
            require(.99 < n < 1.01, "Unnormalized rotation")
            return [x/n for x in q]
        u,v = unit(a[6:]), unit(b[6:])
        angle = 4*math.asin(.5*min(math.dist(u,v), math.dist(u,[-x for x in v])))
        for field, value in [("pixels",pixels), ("metres",distance), ("radians",angle),
                             ("depth",abs(a[5]-b[5]))]:
            result[field] = max(result[field], value)
    return result


def summarize(rows, measure):
    summary = dict(poses=sum(r["poses"] for r in rows), changed=sum(r["changed"] for r in rows),
                   differingFrames=[r["index"] for r in rows if r["changed"]],
                   measure=measure, rows=rows)
    for k in ("pixels", "metres", "radians", "depth"):
        summary[k] = max(r[k] for r in rows)
    require(not summary["changed"] or measure, "Different projections. Use --measure-projections to quantify.")
    require(summary["pixels"] < .01 and summary["metres"] < 1e-6 and
            summary["depth"] < 1e-6 and summary["radians"] < 2e-6,
            "Pose difference outside subpixel regression limits")
    return summary


def scan(old, fresh, measure=False):
    before, after = Job(old), Job(fresh)
    confirm(before.spec, after.spec)
    frames = sorted(after.indices)
    for job in (before, after):
        run = read(job.path / "summary.json")
        require(run["complete"] and run["total"] == run["verified"] == len(job.indices)
                and sorted(job.indices) == frames == list(range(len(frames))), "Missing movie frames")
    rows = []
    for i in frames:
        a, b = paired(before, after, i)
        require(a["time"] == b["time"] and a["cut"] == b["cut"], f"Timing changed at {i}")
        rows.append(dict(index=i, **projection_error(a["projection"], b["projection"], after.settings)))
    pose = summarize(rows, measure)
    print("Different projection arrays", pose["differingFrames"], "maximum pixels", pose["pixels"], flush=True)
    results = image_differences([before, after], frames)
    return dict(schema="rg-preservation/1", before=before.id, after=after.id,
                source=after.spec["input"], assets=after.spec["assets"], settings=after.settings,
                oldCode=before.spec["renderer"], newCode=after.spec["renderer"],
                cameraPairs=len(frames), projections=pose, **results)


def verified(root, source, films):
    audit = read(root / source)
    film = next(f for f in films if f["id"] == "bell4k")
    blender = film["runs"][0]
    require(audit["schema"] == "rg-preservation/1" and audit["after"] == blender["id"] and
            audit["newCode"] == blender["codeHash"] and audit["oldCode"] != blender["codeHash"] and
            audit["source"] == film["source"] and audit["assets"] == film["assets"] and
            audit["cameraPairs"] == len(film["frames"]), "Different Cycles preservation control")
    poses = audit["projections"]
    require([r["index"] for r in poses["rows"]] == film["frames"] and
            poses == summarize(poses["rows"], poses["measure"]), "Projection summary mismatch")
    for ext in ("png", "exr"):
        stats = audit[ext]
        rows = stats["rows"]
        require(stats["pairs"] == len(rows) and [r["index"] for r in rows] == film["frames"] and
                stats["mae"] == mean(r["mae"] for r in rows) and
                stats["peak"] == max(r["peak"] for r in rows) and
                stats["samePixels"] == sum(not r["changedChannels"] for r in rows) and
                stats["sameBytes"] == sum(r["sameBytes"] for r in rows),
                f"Inconsistent {ext} preservation scores")
    return audit


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("old", type=Path)
    parser.add_argument("fresh", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--measure-projections", action="store_true", help="Report subpixel pose differences")
    args = parser.parse_args()
    cv.setNumThreads(1)
    report = scan(args.old, args.fresh, args.measure_projections)
    write(args.destination, report)
    for name in ("png", "exr"):
        print(name, {k: v for k, v in report[name].items() if k != "rows"})
