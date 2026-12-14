"""Audit the remaining exports at a smaller resolution, including muted sound."""
from pathlib import Path
import argparse
import subprocess as sp

from .report_jobs import NAMES, averages, result, scores
from .assess import analyze
from .jobs import cv, read, require
from .media import ROOT, checksum, data_uri, sheet
from .verification import collect as audit

# Study selection, exact corresponding export, optional complete Production job.
# All three additional renders are short independent tests at 640 x 360.
CASES = (
    ("finishes", "Eight finishes", "finishes-film",
     "A wide shot with the workshop turned off and the motion slowed to quarter speed."),
    ("free", "Free camera", "free-film", "An exported camera pose with no director cuts."),
    ("mute", "Wide muted", "silent-film", "A wide workshop view with no audio stream."),
    ("slow", "Return landing 0.25x", None,
     "Three intervals of a 108-second export at quarter speed, including the relay and strike."),
    ("edited", "Edited marble", None, "A changed marble in the four-shot take."),
    ("missing", "Missing lever", None, "A missing component and a shorter shot list."),
)


def audit_jobs(root, slug, name):
    node = ROOT / ".tools/node_modules/node/bin/node.exe"
    review = root / "checks" / f"audit-{slug}.json"
    sp.run([str(node) if node.is_file() else "node", "scripts/audit-render-study.mjs",
            root / "inputs" / (name + ".rgfilm"), review, root / slug], cwd=ROOT, check=True)


def collect_case(root, target, case, *, verify=False, metrics="metrics"):
    slug, name, full, note = case
    batch = [result(root / slug / (k + "-01")) for k in NAMES]
    jobs = [row[0] for row in batch]
    ref = jobs[0]
    frames = sorted(ref.indices)
    require(checksum(root / "inputs" / (name + ".rgfilm")) == ref.spec["input"]
            and ref.shape == (540, 960, 3) and ref.settings["rate"] == 24
            and [run["engine"] for _, _, run in batch] == NAMES
            and all(b["complete"] and len(b["runs"]) == 3 for _, b, _ in batch),
            f"Unexpected export or selection for {name}")
    if verify:
        audit_jobs(root, slug, name)
    checked = audit(root, target, f"checks/audit-{slug}.json", batch)
    modes = []
    for job, _, run in batch[1:]:
        ref.compatible(job)
        folder = root / metrics / (slug + "-" + run["engine"])
        if verify:
            analyze(ref, job, frames, folder, False, True)
        q = scores(folder, ref, job, frames)
        worst = max(q["rows"], key=lambda row: row["flip"])
        modes.append(dict(quality=averages(q), worst=worst["index"], worstFlip=worst["flip"],
                          settings=job.settings, build=job.spec["native"]["binaryHash"]))
    # Consistent selection rule across films, retaining all scores.
    pick = max(modes, key=lambda mode: mode["worstFlip"])["worst"]
    path = target / "proofs" / "exports" / f"{slug}.jpg"
    sheet(jobs, [pick], path, width=512)
    delivery = None
    if full:
        if verify:
            audit_jobs(root, full, name)
        all_frames = result(root / full / "rust-production-01")
        job, book, run = all_frames
        require(book["complete"] and len(book["runs"]) == 1 and run["summary"]["complete"]
                and run["engine"] == "rust-production" and job.spec["input"] == ref.spec["input"]
                and job.spec["assets"] == ref.spec["assets"] and job.shape == (360, 640, 3)
                and job.settings["rate"] == 24 and job.spec["native"]["binaryHash"] == modes[1]["build"],
                f"Wrong full movie for {name}")
        delivery = audit(root, target, f"checks/audit-{full}.json", [all_frames])
        files = delivery["runs"][0]["files"]
        require(len(files) == 2 and all((film["audio"] is None) == (slug == "mute") for film in files),
                "Unexpected audio on the additional render")
        delivery.update(settings=job.settings, deliverySeconds=run["deliverySeconds"])
    return dict(name=name, note=note, source=ref.spec["input"], frames=frames, verification=checked,
                focus=pick, image=data_uri(path), modes=modes, delivery=delivery)


def collect(root, target, verify=False):
    entries = [collect_case(root, target, item, verify=verify) for item in CASES]
    require(len({x["source"] for x in entries}) == len(CASES), "Duplicate export in checks")
    return entries


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    args = parser.parse_args()
    root = args.root.resolve(strict=True)
    cv.setNumThreads(1)
    for entry in collect(root, root / "checks", True):
        print(entry["name"], entry["verification"]["pairs"], "image pairs. Highest FLIP at",
              entry["focus"], "Complete film frames", (entry["delivery"] or {}).get("pairs", "—"))


if __name__ == "__main__":
    main()
