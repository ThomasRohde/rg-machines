"""Resume a comparison only after revalidating its inputs and computed images."""
import hashlib
import json
from pathlib import Path
from .jobs import paired, read, require


def file_hash(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def scorer_hash():
    sources = ("compare.py", "progress.py", "metrics.py", "jobs.py")
    h = hashlib.sha256()
    for name in sources:
        h.update(Path(__file__).with_name(name).read_bytes())
    return h.hexdigest()


def proof(ra, rb, folder, index, flip, heat, motion):
    keys = [ra["png"]["sha256"], ra["exr"]["sha256"], rb["png"]["sha256"], rb["exr"]["sha256"]]
    plots = {}
    if heat:
        for name in ["absolute"] + (["flip"] if flip else []) + (["temporal", "warped"] if motion else []):
            plots[name] = file_hash(folder / f"{name}-{index:06}.png")
    return dict(inputs=keys, images=plots)


def seal(doc):
    payload = (doc["rows"], doc["proofs"], doc["aggregate"])
    return hashlib.sha256(json.dumps(payload, sort_keys=True, allow_nan=False).encode()).hexdigest()


def verify(first, second, folder, d, *, source_bytes):
    """Callers fold the metadata into their own selection and version checks."""
    require(d["scorer"] == scorer_hash() and d["checksum"] == seal(d), "Scorer or measurements changed")
    rows = d["rows"]
    require([r["index"] for r in rows] == d["frames"][:len(rows)] and
            len(d["proofs"]) == len(rows) <= len(d["frames"]) and
            d["complete"] == (len(rows) == len(d["frames"])), "Broken analysis checkpoint")
    for pos, (row, old) in enumerate(zip(rows, d["proofs"], strict=True)):
        i = row["index"]
        a, b = paired(first, second, i)
        require(row["time"] == a["time"] and row["cut"] == a["cut"], f"Different time for F{i}")
        adjacent = pos > 0 and rows[pos-1]["index"]+1 == i and rows[pos-1]["cut"] == row["cut"]
        require(adjacent == ("temporalMAE" in row) and (i in d["flipFrames"]) == ("flip" in row),
                f"Incomplete frame scores at F{i}")
        new = proof(a, b, folder, i, i in d["flipFrames"], i in d["heatFrames"], adjacent)
        require(old == new, f"Source hashes or diagnostic images changed at F{i}")
        if source_bytes:
            for job, receipt in ((first, a), (second, b)):
                for sub, ext in (("linear", "exr"), ("frames", "png")):
                    path = job.path / sub / f"{i:06}.{ext}"
                    require(path.stat().st_size == receipt[ext]["bytes"] <= 256 * 1024**2
                            and file_hash(path) == receipt[ext]["sha256"], f"Source changed at {path}")


def previous(first, second, directory, metadata):
    path = directory / "quality.json"
    if not path.is_file():
        return None
    d = read(path)
    if any(d.get(k) != v for k, v in metadata.items()):
        print("Different sources, selection, tools or metric settings. Recomputing.", flush=True)
        return None
    verify(first, second, directory, d, source_bytes=True)
    return d
