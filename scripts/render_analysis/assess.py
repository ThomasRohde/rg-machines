"""Score planned study pairs without using any GPU or encoding the report.

Named selectors are from study.json, plus "trials" and "ablations". The
comparison CLI is more convenient for jobs outside of a study.
"""
import argparse
import hashlib
from pathlib import Path
import subprocess
import sys

from .jobs import Job, read, require, select, write
from .lag import trial
from .rigid import Guides
from .compare import compare


def verify_pair(job, i):
    receipt = job.receipt(i)
    for folder, ext in (("linear", "exr"), ("frames", "png")):
        path = job.path / folder / f"{i:06}.{ext}"
        with path.open("rb") as f:
            require(hashlib.file_digest(f, "sha256").hexdigest() == receipt[ext]["sha256"],
                    f"Image already analyzed has changed at {path}")


def analyze(first, second, indices, directory, heat, reuse):
    print(f"{first.path.parent.name}/{first.path.name} -> {second.path.parent.name}/{second.path.name}",
          f" ({len(indices)} pairs)", flush=True)
    first.compatible(second)
    require(set(indices) <= first.indices & second.indices, "Absent source frames")
    if reuse and (directory / "quality.json").is_file():
        doc = read(directory / "quality.json")
        if (doc["complete"] and doc["frames"] == indices and doc["reference"] == first.id
                and doc["test"] == second.id and doc["source"] == first.spec["input"]
                and doc["aggregate"].get("flip", {}).get("count") == len(indices)
                and (not heat or all((directory / f"flip-{i:06}.png").is_file() for i in indices))):
            for i in indices:
                for job in (first, second):
                    verify_pair(job, i)
            print("  All checksums reverified. Using completed analysis.", flush=True)
            return
    compare(first, second, indices, directory, set(indices), set(indices) if heat else set())


def plan_pairs(config, root, selected):
    for series in config["films"]:
        if series["id"] not in selected:
            continue
        jobs = [Job(root / path) for path in series["paths"]]
        frames = sorted(jobs[0].indices)
        require(len(jobs) == 3 and all(set(frames) == j.indices for j in jobs), "Differing schedules")
        for test, folder in zip(jobs[1:], series["metrics"], strict=True):
            yield jobs[0], test, frames, root / folder, True, None
        if ref := series.get("reference"):
            high = Job(root / ref["job"])
            sample = sorted(high.indices)
            for i, folder in enumerate(ref["metrics"]):
                neural = root / ref["lpips"][i] if "lpips" in ref else None
                yield high, jobs[i], sample, root / folder, False, neural
            if check := ref.get("convergenceCheck"):
                lower = Job(root / check["job"])
                require(high.indices == lower.indices, "Mismatched reference sets")
                yield high, lower, sample, root / check["metrics"], False, None
    if "trials" in selected:
        high = Job(root / config["trials"]["ref"])
        sample = sorted(high.indices)
        for test in config["trials"]["points"]:
            low = Job(root / test["job"])
            require(high.indices == low.indices, "Different trial schedules")
            yield high, low, sample, root / test["metrics"], False, None
    if "ablations" in selected:
        for group in config.get("ablations", []):
            base = Job(root / group["reference"])
            for test in group["points"]:
                low = Job(root / test["job"])
                yield base, low, sorted(low.indices), root / test["metrics"], False, None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("selections", nargs="*")
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--reuse", action="store_true", help="Reuse complete metric files after checking image hashes")
    parser.add_argument("--without-lpips", action="store_true")
    args = parser.parse_args()
    config = read(args.plan)
    names = {s["id"] for s in config["films"]} | {"trials", "ablations"}
    selected = set(args.selections) if args.selections else names
    require(selected <= names, f"Choose from {sorted(names)}")
    for a, b, frames, folder, heat, model in plan_pairs(config, args.root, selected):
        analyze(a, b, frames, folder, heat, args.reuse)
        if model and not args.without_lpips:
            subprocess.run([sys.executable, "-m", "scripts.render_analysis.neural",
                            str(a.path), str(b.path), str(model),
                            "--frames", ",".join(map(str, frames))], check=True)

    # Directional residuals use separate, ordered triplets. Recheck
    # their input PNGs and guide hashes even on an analysis-cache hit.
    for series in config["films"]:
        if series["id"] not in selected or "lag" not in series:
            continue
        data = series["lag"]
        ref, *tests = [Job(args.root / path) for path in series["paths"]]
        frames = select(data["frames"]) if data.get("frames") else sorted(ref.indices)
        directions = Guides(args.root / data["guides"]) if "guides" in data else None
        for test, folder in zip(tests, series["metrics"], strict=True):
            target = args.root / folder / "direction.json"
            analysis = trial(ref, test, frames, directions)
            write(target, analysis)
            print("Measured directional residual", target, analysis["summary"]["changing"]["lag"],
                  flush=True)

if __name__ == "__main__":
    main()
