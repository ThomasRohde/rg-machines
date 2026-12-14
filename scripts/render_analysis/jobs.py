"""Read the renderer's *verified* frame pairs, never an encoded video."""
import hashlib
import json
import os
from pathlib import Path

os.environ.setdefault("OPENCV_IO_ENABLE_OPENEXR", "1")
os.environ.setdefault("OMP_NUM_THREADS", "4")

import cv2 as cv
import numpy as np

cv.setNumThreads(3)


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def write(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, allow_nan=False, ensure_ascii=False) + "\n",
                   encoding="utf-8")
    tmp.replace(path)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def select(spec):
    result = set()
    for part in spec.split(","):
        spans = part.split("-")
        a, b = int(spans[0]), int(spans[-1])
        require(len(spans) in (1, 2) and 0 <= a <= b < 1_000_000, "Invalid frame range")
        result.update(range(a, b + 1))
    return sorted(result)


class Job:
    def __init__(self, path):
        self.path = Path(path)
        doc = read(self.path / "job.json")
        self.id = doc["id"]
        self.spec = doc["spec"]
        self.settings = self.spec["settings"]
        self.shape = self.settings["height"], self.settings["width"], 3
        self.indices = {int(f.stem) for f in (self.path / "receipts").glob("??????.json")
                        if f.stem.isdigit()}
        require(self.indices and self.settings.get("diagnostic", "beauty") == "beauty",
                f"Expected a beauty pass with receipts in {path}")
        summary = read(self.path / "summary.json")
        require(summary["id"] == self.id and summary["source"] == self.spec["input"] and
                self.settings == summary["settings"], f"Mismatched job summary for {path}")

    def compatible(self, other):
        for key in ("input", "assets", "contract"):
            require(self.spec.get(key) == other.spec.get(key), f"Different {key}")
        for key in ("width", "height", "rate", "shutter", "exposure", "at", "preview"):
            require(self.settings.get(key) == other.settings.get(key), f"Different {key}")

    def receipt(self, frame):
        record = read(self.path / "receipts" / f"{frame:06}.json")
        require(record["id"] == self.id and record["index"] == frame and record["event"] == "frame",
                f"Receipt mismatch {self.path} {frame}")
        return record

    def pixels(self, receipt, linear=False):
        ext, sub = ("exr", "linear") if linear else ("png", "frames")
        path = self.path / sub / f"{receipt['index']:06}.{ext}"
        expect = receipt[ext]
        require(path.is_file() and path.stat().st_size == expect["bytes"] <= 256 * 1024**2,
                f"Incorrect size for {path}")
        data = path.read_bytes()
        require(hashlib.sha256(data).hexdigest() == expect["sha256"], f"Checksum mismatch {path}")
        img = cv.imdecode(np.frombuffer(data, np.uint8), cv.IMREAD_UNCHANGED)
        require(img is not None and img.shape == self.shape and
                img.dtype == (np.float32 if linear else np.uint16), f"Unexpected image format {path}")
        rgb = cv.cvtColor(img, cv.COLOR_BGR2RGB)
        if linear:
            require(np.isfinite(rgb).all(), f"Nonfinite EXR {path}")
            return rgb
        return rgb.astype(np.float32) * np.float32(1 / 65535)


def paired(first, second, i):
    a, b = first.receipt(i), second.receipt(i)
    for k in ("time", "cut"):
        require(abs(a[k] - b[k]) < 1e-10, f"Different {k} at {i}")
    require(a["projection"].keys() == b["projection"].keys(), f"Different moving bodies at {i}")
    return a, b
