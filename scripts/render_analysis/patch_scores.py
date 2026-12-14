"""Check the model identity and all scored patches without importing PyTorch."""
from math import isclose, isfinite
from statistics import mean

from .jobs import read, require

MODEL = "b8a52dc049b60e4b6ab68ad0df457362afab8b6304b2febdc1650a5dab4d7e7b"
CALIBRATION = "4a5350f23600cb79923ce65bb07cbf57dca461329894153e05a1346bd531cf76"


def verified(path, reference, candidate, indices):
    doc = read(path)
    reference.compatible(candidate)
    h, w, _ = reference.shape
    require(indices and set(indices) <= reference.indices & candidate.indices and
            not (h % 270 or w % 480) and doc["schema"] == "rg-patch-lpips/1" and
            doc["reference"] == reference.id and doc["test"] == candidate.id and
            doc["model"] == "SqueezeNet 1.1 LPIPS v0.1" and doc["device"] == "cpu" and
            doc["weights"] == [MODEL, CALIBRATION] and doc["patchSize"] == [480, 270] and
            [r["index"] for r in doc["scores"]] == indices, f"Unexpected LPIPS data in {path}")
    for row in doc["scores"]:
        samples = row["patches"]
        require(len(samples) == (w//480)*(h//270) and all(isfinite(x) for x in samples) and
                isclose(mean(samples), row["patchMean"], rel_tol=1e-12), "LPIPS patch mismatch")
    require(isclose(mean(r["patchMean"] for r in doc["scores"]), doc["mean"], rel_tol=1e-12),
            "LPIPS summary mismatch")
    return doc
