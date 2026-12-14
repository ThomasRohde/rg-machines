"""Audit pre-integration Cycles images without importing any historical time."""
from argparse import ArgumentParser
from pathlib import Path
from statistics import mean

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


def scan(old, fresh):
    before, after = Job(old), Job(fresh)
    confirm(before.spec, after.spec)
    frames = sorted(after.indices)
    for job in (before, after):
        run = read(job.path / "summary.json")
        require(run["complete"] and run["total"] == run["verified"] == len(job.indices)
                and sorted(job.indices) == frames == list(range(len(frames))), "Missing movie frames")
    for i in frames:
        a, b = paired(before, after, i)
        require(a["projection"] == b["projection"], f"Different projections at frame {i}")
    results = image_differences([before, after], frames)
    return dict(schema="rg-preservation/1", before=before.id, after=after.id,
                source=after.spec["input"], assets=after.spec["assets"], settings=after.settings,
                oldCode=before.spec["renderer"], newCode=after.spec["renderer"],
                cameraPairs=len(frames), **results)


def verified(root, source, films):
    audit = read(root / source)
    film = next(f for f in films if f["id"] == "bell4k")
    blender = film["runs"][0]
    require(audit["schema"] == "rg-preservation/1" and audit["after"] == blender["id"] and
            audit["newCode"] == blender["codeHash"] and audit["oldCode"] != blender["codeHash"] and
            audit["source"] == film["source"] and audit["assets"] == film["assets"] and
            audit["cameraPairs"] == len(film["frames"]), "Different Cycles preservation control")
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
    args = parser.parse_args()
    cv.setNumThreads(1)
    report = scan(args.old, args.fresh)
    write(args.destination, report)
    for name in ("png", "exr"):
        print(name, {k: v for k, v in report[name].items() if k != "rows"})
