"""Cross-check an independent decode and camera audit against the study."""
from pathlib import Path
import os
from urllib.parse import quote

from .jobs import read, require
from .media import checksum


def projections(doc, samples):
    summary = doc["projections"]
    require(doc["schema"] == "rg-study-review/1" and summary["frames"] == samples
            and summary["poses"] >= summary["visible"] > 0
            and 0 <= summary["worstPixels"] <= 1
            and 0 <= summary["worstMetres"] <= .00001
            and 0 <= summary["worstAngle"] <= .00002, "Missing or failed camera audit")
    return summary


def deliveries(job, summary, review, target):
    expected = summary["films"]
    named = [film["file"] for film in expected]
    require(named in (["film.mp4"], ["film.mp4", "master.mov"]) if summary["complete"] else not named,
            "Unexpected films in the timing record")
    require(named == [f["name"] for f in review["files"]], "Unverified delivery")
    checked = []
    for film, test in zip(expected, review["files"], strict=True):
        name = test["name"]
        source = job.path / name
        similarity = test["ssim"]
        require(film == dict(file=name, **{k: v for k, v in test.items()
                                        if k not in ("name", "ssim", "sha256")})
                and film["frames"] == len(job.indices)
                and source.stat().st_size == film["bytes"] and test["sha256"] == checksum(source)
                and 0 <= similarity["at"] < film["frames"]
                and 0 < similarity["min"] <= similarity["mean"] <= 1,
                f"Film or independent decode changed for {source}")
        url = quote(Path(os.path.relpath(source, target)).as_posix())
        checked.append(dict(**test, url=url))
    return checked


def collect(root, target, name, batch):
    if not name:
        return None
    doc = read(root / name)
    require(batch and len(batch) == len(doc["records"]), "Incomplete audit")
    frames = doc["frames"]
    samples = len(frames) * len(batch)
    camera = projections(doc, samples)
    results = []
    for (job, manifest, run), check in zip(batch, doc["records"], strict=True):
        summary = run["summary"]
        info = job.spec["native" if job.spec["backend"] == "rust" else "blender"]
        require(doc["input"] == job.spec["input"] == manifest["source"]
                and doc["assets"] == job.spec["assets"] and info["name"] == doc["device"]
                and all(doc[k] == job.settings[k] for k in ("rate", "width", "height", "shutter", "exposure"))
                and doc["order"] == summary["stats"]["order"] and frames == sorted(job.indices)
                and (check["id"], check["engine"], check["round"]) == (job.id, run["engine"], run["round"])
                and len(check["pairs"]) == check["verified"] == len(frames), "Audit identity mismatch")
        for frame, pair in zip(frames, check["pairs"], strict=True):
            receipt = job.receipt(frame)
            require(pair["index"] == frame and all(pair[k] == receipt[k]["sha256"] for k in ("png", "exr")),
                    f"Image pair changed after verification at frame {frame}")
        results.append(dict(id=job.id, engine=run["engine"],
                           files=deliveries(job, summary, check, target)))
    return dict(pairs=samples, camera=camera, runs=results)
