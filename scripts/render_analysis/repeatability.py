"""Separate changes in file headers, display pixels and scene-linear channels."""
from statistics import mean

import numpy as np

from .jobs import paired, require


def consistency(jobs, frames):
    """Compare every repetition to the first, decoding and hashing each file.

    Report channel values on a 0..255 scale for display and in original
    radiance units for EXR. No re-encoding, clipping or rounding to 8 bits.
    """
    require(len(jobs) >= 2 and frames and len(set(frames)) == len(frames),
            "Need a non-empty matched sample and another run")
    base = jobs[0]
    for job in jobs:
        base.compatible(job)
        require(base.id == job.id and set(frames) <= job.indices,
                "Repeat needs the same build, settings and frames")
    return image_differences(jobs, frames)


def image_differences(jobs, frames):
    """Decode and measure after a caller validates its comparison policy."""
    base = jobs[0]
    result = {}
    for ext, scale in (("png", 255), ("exr", 1)):
        rows = []
        for i in frames:
            first = base.receipt(i)
            a = base.pixels(first, ext == "exr")
            for n, other in enumerate(jobs[1:], 2):
                _, second = paired(base, other, i)
                delta = other.pixels(second, ext == "exr") - a
                np.abs(delta, out=delta)
                changed = np.count_nonzero(delta)
                same = first[ext]["sha256"] == second[ext]["sha256"]
                require(not same or not changed, "Decoder produced different pixels from identical bytes")
                rows.append(dict(run=n, index=i, sameBytes=same, changedChannels=int(changed),
                                 fraction=changed / delta.size,
                                 mae=float(delta.mean(dtype=np.float64) * scale),
                                 peak=float(delta.max()) * scale))
                del delta
            del a
        result[ext] = dict(rows=rows, pairs=len(rows), sameBytes=sum(r["sameBytes"] for r in rows),
                           samePixels=sum(not r["changedChannels"] for r in rows),
                           mae=mean(r["mae"] for r in rows), peak=max(r["peak"] for r in rows))
    return result
