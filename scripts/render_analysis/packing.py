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


def collect(root, plan, source):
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
