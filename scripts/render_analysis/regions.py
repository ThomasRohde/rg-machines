"""Audit material interiors against a fixed Cycles reference.

Compute on verified full-resolution images. The matte for navigation matches
the eroded geometry mask in materials.analyze, before the latter is enlarged
by nearest-neighbour. None of the JPEGs here contribute to any measurement.
"""
import hashlib
import json
from pathlib import Path

from . import materials
from .jobs import cv, np, paired, read, require, select, write
from .media import checksum, data_uri, resize, srgb8, save


def signature(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, allow_nan=False).encode()).hexdigest()


def key_for(folder, jobs, frames):
    cfg = read(folder / "control.json")
    ref = jobs[0]
    require(cfg["source"] == ref.spec["input"] and cfg["rate"] == ref.settings["rate"]
            and cfg["shutter"] == ref.settings["shutter"] and set(frames) <= set(cfg["frames"]),
            "Wrong identity for geometric masks")
    receipts = []
    for job in jobs:
        ref.compatible(job)
        require(set(frames) <= job.indices, "A material still is missing")
        pairs = [paired(ref, job, i)[1] for i in frames]
        receipts.append([[f["png"]["sha256"], f["exr"]["sha256"]] for f in pairs])
    return dict(control=cfg, ids=[j.id for j in jobs], receipts=receipts, frames=frames,
                code=[checksum(Path(__file__)), checksum(Path(materials.__file__))],
                masks=[checksum(folder / "cpu-visibility" / f"{i:06}.png") for i in frames])


def measurements(directory, folder, jobs, frames):
    path = directory / "interiors.json"
    signature_key = key_for(folder, jobs, frames)
    if path.exists():
        saved = read(path)
        if saved.get("inputs") == signature_key and signature(saved["values"]) == saved["checksum"]:
            return saved["values"]
    values = [materials.analyze(folder, jobs[0], candidate, frames) for candidate in jobs[1:]]
    write(path, dict(inputs=signature_key, checksum=signature(values), values=values))
    return values


def matte(mask):
    """Keep the original pixels inside. Outline only the outside."""
    image = np.empty((*mask.shape, 4), dtype=np.uint8)
    image[:] = (32, 24, 11, 196)  # BGRA
    border = cv.dilate(mask.astype(np.uint8), np.ones((3, 3), np.uint8)) != 0
    image[border] = (220, 228, 90, 245)
    image[mask] = 0
    return image


def collect(root, base, plan, jobs, high):
    if not plan:
        return None
    directory = base / "surfaces"
    folder = root / plan["masks"]
    frames = select(plan["frames"])
    group = [high, *jobs] if high else jobs
    reference = group[0]
    measured = measurements(directory, folder, group, frames)
    by_frame = {}
    pictures, rows = {}, []
    for j, v in enumerate(measured):
        require(v["schema"] == "rg-material-check/1" and v["reference"] == reference.id
                and v["candidate"] == group[j+1].id and v["frames"] == frames
                and v["erosionPixelsAt540p"] == 2, "Wrong material measurement")
    for pos in frames:
        by_frame[pos] = materials.interiors(folder / "cpu-visibility" / f"{pos:06}.png", 2)
    first = measured[0]
    h, w, _ = reference.shape
    scale = w//960
    require(scale * 960 == w and scale * 540 == h, "Non-integer mask scale")
    for name in sorted(first["summary"], key=lambda n: -first["summary"][n]["pixels"]):
        stats = [v["summary"][name] for v in measured]
        frame = max((r for r in first["rows"] if r["name"] == name), key=lambda r: r["pixels"])
        pos = frame["frame"]
        mask = by_frame[pos] == materials.NAMES.index(name)
        require(int(mask.sum())*scale**2 == frame["pixels"] and
                all(x["pixels"] == stats[0]["pixels"] and x["frames"] == stats[0]["frames"] for x in stats),
                f"Inconsistent support for {name}")
        path = directory / (name + ".png")
        require(cv.imwrite(str(path), matte(mask), [cv.IMWRITE_PNG_COMPRESSION, 5]), "Cannot write matte")
        rows.append(dict(name=name, focus=pos, mask=data_uri(path), stats=stats))
        if pos not in pictures:
            dest = directory / f"{pos:06}.jpg"
            save(dest, srgb8(resize(reference.pixels(reference.receipt(pos)), 960)))
            pictures[pos] = data_uri(dest)
    require(rows, "No visible material interiors")
    return dict(source=reference.id, high=bool(high), frames=frames, rows=rows, images=pictures)
