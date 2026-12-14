"""Audit lossless output timings separately from film delivery."""
from hashlib import sha256
from math import isfinite
from statistics import mean, median
import re

from .jobs import Job, cv, np, read, require

FRAMES = (14, 41, 50, 56)
CODECS = ("ZIP16", "ZIP1", "PIZ", "RLE", "Uncompressed")


def summarize(raw, sources):
    rows = raw["runs"]
    require(raw["schema"] == "rg-packing/1" and (raw["width"], raw["height"]) == (3840, 2160)
            and raw["threads"] == 6 and len(rows) == 60, "Incomplete packing test")
    by_frame, by_pair = {}, {}
    for i, row in enumerate(rows):
        section, index = divmod(i, 5)
        shot, lap = divmod(section, 3)
        f, codec = FRAMES[shot], CODECS[(section + index) % 5]
        require((row["round"], row["order"], row["frame"], row["codec"], row["source"]) ==
                (lap+1, index+1, f, codec, sources[f]), "Changed input or codec order")
        for ext, pairs, key in (("png", by_frame, f), ("exr", by_pair, (f, codec))):
            state = (row[ext+"Sha256"], row[ext+"Bytes"])
            require(re.fullmatch(r"[a-f0-9]{64}", state[0]) and 0 < state[1] < 256*1024**2
                    and pairs.setdefault(key, state) == state, "Non-reproducible image")
        t = row["seconds"]
        require(set(t) == {"png", "exr", "outputWall", "color"}
                and all(isfinite(x) and x > 0 for x in t.values())
                and t["outputWall"]+1e-6 >= max(t["png"]+t["color"], t["exr"]),
                "Invalid output clock")
    for codec in CODECS:
        group = [r for r in rows if r["codec"] == codec]
        yield dict(name=codec, pairs=len(group), median=median(r["seconds"]["outputWall"] for r in group),
                   exrBytes=mean(r["exrBytes"] for r in group), pngBytes=mean(r["pngBytes"] for r in group),
                   **{k: mean(r["seconds"][k] for r in group) for k in group[0]["seconds"]})


def compression_tag(header):
    """Recognize the compression attribute in the worker's own short RGB header."""
    marker = b"compression\0compression\0\x01\x00\x00\x00"
    _, found, code = header.partition(marker)
    require(found and code and marker not in code, "Missing or ambiguous compression tag")
    return code[0]


def check_repeat(first, second):
    require(len(first) == len(second) == 60 and
            all({**a, "seconds": b["seconds"]} == b for a, b in zip(first, second)),
            "Codec replay changed a source, size or output digest")


def collect(root, plan, source, films=()):
    timing = run_set(root, plan, source)
    if other := plan.get("earlier"):
        require(other != plan["folder"], "Use different output folders")
        earlier = run_set(root, dict(input=plan["input"], folder=other), source)
        check_repeat(earlier["runs"], timing["runs"])
        timing["earlier"] = earlier
    if films:
        # Identify this worker's PIZ header from the actual lossless test
        # and verify it on every delivered Rust EXR. The job-level audit
        # separately validates the complete files and their SHA-256 sums.
        def tag(path):
            with path.open("rb") as f:
                return compression_tag(f.read(4096))
        tags = {c: tag(root/plan["folder"]/(c+".exr")) for c in CODECS}
        require(len(set(tags.values())) == len(tags), "Packing controls did not change codec")
        jobs = [Job(root/p) for group in films for p in group["paths"][1:]]
        count = 0
        for job in jobs:
            require(job.spec["backend"] == "rust", "Expected a native file")
            for frame in sorted(job.indices):
                require(tag(job.path/"linear"/f"{frame:06}.exr") == tags["PIZ"], "Unexpected EXR encoding")
                count += 1
        timing["output"] = dict(codec="PIZ", frames=count, jobs=[job.id for job in jobs])
    return timing


def run_set(root, plan, source):
    job = Job(root / plan["input"])
    require(job.spec["input"] == source and job.shape == (2160, 3840, 3)
            and job.indices == set(FRAMES), "Mismatched packing source")
    folder = root / plan["folder"]
    raw = read(folder / "measurements.json")
    hashes = {i: job.receipt(i)["exr"]["sha256"] for i in FRAMES}
    summary = list(summarize(raw, hashes))
    # Rust verifies every decoded output against the input. Verify the five
    # surviving pairs again here with an independent OpenEXR implementation.
    for i in FRAMES[:-1]:
        job.pixels(job.receipt(i), linear=True)
    last = job.pixels(job.receipt(FRAMES[-1]), linear=True)
    for row in raw["runs"][-5:]:
        for ext in ("png", "exr"):
            b = (folder / (row["codec"]+"."+ext)).read_bytes()
            require(len(b) == row[ext+"Bytes"] and sha256(b).hexdigest() == row[ext+"Sha256"],
                    "Changed packing output")
            img = cv.imdecode(np.frombuffer(b, np.uint8), cv.IMREAD_UNCHANGED)
            require(img is not None and img.shape == job.shape, "Packing decode failed")
            if ext == "exr":
                require(img.dtype == np.float32 and np.array_equal(img[:, :, ::-1], last),
                        "Non-lossless EXR")
            else:
                require(img.dtype == np.uint16, "Expected RGB16")
    return dict(job=job.id, frames=FRAMES, threads=raw["threads"], codecs=summary, runs=raw["runs"])
