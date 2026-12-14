"""Score planned study pairs without using any GPU or encoding the report.

Named selectors are from study.json, plus "trials" and "ablations". The
comparison CLI is more convenient for jobs outside of a study.
"""
import argparse
from pathlib import Path
import subprocess
import sys

from .jobs import Job, read, require, select, write
from .lag import trial
from .rigid import Guides
from .compare import compare


def analyze(first, second, indices, directory, heat, reuse):
    print(f"{first.path.parent.name}/{first.path.name} -> {second.path.parent.name}/{second.path.name}",
          f" ({len(indices)} pairs)", flush=True)
    first.compatible(second)
    require(set(indices) <= first.indices & second.indices, "Absent source frames")
    compare(first, second, indices, directory, set(indices), set(indices) if heat else set(), resume=reuse)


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
    parser.add_argument("--reuse", action="store_true", help="Recheck hashes and resume partial or complete analysis")
    parser.add_argument("--without-lpips", action="store_true")
    args = parser.parse_args()
    config = read(args.plan)
    names = {s["id"] for s in config["films"]} | {"trials", "ablations"}
    selected = set(args.selections) if args.selections else names
    require(selected <= names, f"Choose from {sorted(names)}")
    scored = {}
    for a, b, frames, folder, heat, model in plan_pairs(config, args.root, selected):
        identity = (a.id, b.id, tuple(frames), heat, model)
        if folder in scored:
            require(scored[folder] == identity, "Conflicting requests for a measurement directory")
            continue
        scored[folder] = identity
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
