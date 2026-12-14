"""Check and score ordered native trials from renderer-study.mjs on the CPU."""
import json
from pathlib import Path
import re
import sys
import time

from .report_jobs import averages, record, result, scores
from .assess import analyze
from .coverage import measure
from .jobs import Job, cv, read, require, select, write
from .materials import analyze as materials


def targets(width, frames):
    """Match only the registered schedules. Never infer a control from timing."""
    if width == 960 and frames == select("12,100,203,281,354,380,442,518,577,589,602"):
        return "room-look", "ids-room-scout", "cover-room-scout"
    size = {1920: "hd", 3840: "4k"}.get(width)
    if size and frames == select("14,41,50,56"):
        return "ref512-" + size, "ids-bell-exact", "cover-bell" + size
    if width == 1920 and frames in (select("10-20,34-62"), select("13-15,37-41,45-47,50,53-58")):
        return "baseline-hd", None, "cover-bellhd"
    if width == 3840 and frames in (select("11-16,38-41,48-51,54-58"), select("10-20")):
        return "baseline-4k", None, "aperture-bell4k"
    if width == 1920 and frames == select("195-206,348-359,571-585,594-605"):
        return "room-hd", None, "aperture-roomhd"
    raise ValueError(f"No matched control for {width}px and {frames}")


def validate(spec, actual, order, engine):
    require(spec["source"] == actual["input"] and actual["backend"] == "rust"
            and spec["engine"] == engine and spec["settings"] == actual["settings"]
            and spec["frames"] == order, f"Unexpected settings or frame order in {spec['name']}")
    return targets(spec["settings"]["width"], order)


def wait_for(file, seconds):
    end = time.monotonic() + seconds
    while not (file.is_file() and read(file).get("complete")):
        if time.monotonic() >= end:
            raise TimeoutError(f"Missing completed jobs in {file}")
        time.sleep(2)


def evaluate(root, spec, wait, masks):
    name, engine = spec["name"], spec["engine"]
    require(re.fullmatch(r"[a-zA-Z0-9_-]+", name) and engine in ("rust", "rust-production"),
            "Invalid study name or engine")
    folder = root / name
    wait_for(folder / "results.json", wait)
    job, manifest, run = result(folder / (engine + "-01"))
    require(manifest["complete"] and len(manifest["runs"]) == 1, "Expected one completed trial")
    reference, ids, lens = validate(spec, job.spec, run["summary"]["stats"]["order"], run["engine"])
    ref = Job(root / reference / "blender-01")
    frames = spec["frames"]
    require(ref.spec["backend"] == "blender" and ref.settings["samples"] ==
            (512 if reference.startswith("ref512-") else 96), "Unexpected reference")
    dest = root / "ablation" / name
    rates = record(job, manifest, run)
    analyze(ref, job, frames, dest, False, True)
    quality = averages(scores(dest, ref, job, frames))
    entry = dict(schema="rg-screen/1", **spec, job=job.id, build=job.spec["native"]["binaryHash"],
                 reference=ref.id, referenceName=reference, stats=rates, quality=quality)
    if masks and ids:
        result_set = materials(root / "checks" / ids, ref, job, frames)
        write(dest / "materials.json", result_set)
        entry["materials"] = result_set["summary"]
    if masks and lens:
        result_set = measure(root / "checks" / lens, frames, ref, [job])
        write(dest / "coverage.json", result_set)
        entry["coverage"] = result_set["tests"][0]["groups"]
    write(dest / "screen.json", entry)
    print(f"{name} vs {reference}   {rates['mean']:.3f}s/frame   "
          f"SSIM {quality['ssim']:.5f}   FLIP {quality['flip']:.5f}", flush=True)
    return entry


def main():
    request = json.load(sys.stdin.buffer)
    root = Path(request["root"]).resolve(strict=True)
    wait = request["wait"]
    require(isinstance(wait, int) and 0 <= wait <= 3600, "Invalid wait interval")
    cv.setNumThreads(1)
    cv.ocl.setUseOpenCL(False)
    for job in request["jobs"]:
        evaluate(root, job, wait, request["masks"])


if __name__ == "__main__":
    main()
