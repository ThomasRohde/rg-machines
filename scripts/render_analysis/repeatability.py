"""Separate changes in file headers, display pixels and scene-linear channels."""
from statistics import mean

import numpy as np

from .jobs import paired, require


def exposure_cost(times, cuts):
    """Independently predict the three-slot reader's work at gaps and cuts.

    The cut field comes from the full movie. The jobs under test may request
    widely separated frames that omit their neighbours from the output.
    """
    order = [t["index"] for t in times]
    require(order and order == sorted(set(order)) and set(order) <= cuts.keys(),
            "Expected one chronological pass through a frame selection")
    require(sorted(cuts) == list(range(len(cuts))), "Missing full-film cut data")
    temporal = [t.get("gpu", {}).get("temporal") for t in times]
    require(all(t is not None for t in temporal) or all(t is None for t in temporal),
            "Mixed exposure schedules within one run")
    slots = [None] * 3
    generated = []
    for i, t in zip(order, temporal, strict=True):
        if t is None:
            generated.append([i])
            continue
        keys = [k for k in (i, i-1, i+1) if k in cuts and cuts[k] == cuts[i]]
        require(keys == t["frames"], f"Missing or cross-shot neighbour at F{i}")
        new = []
        for k in keys:
            if k not in slots:
                j = next(j for j, v in enumerate(slots) if v not in keys)
                slots[j] = k
                new.append(k)
        require(t["generated"] == new, f"Unexpected exposure reuse at F{i}")
        generated.append(new)
    total = sum(map(len, generated))
    return dict(filtered=temporal[0] is not None, requested=len(order), generated=total,
                extra=total-len(order), first=len(generated[0]), perFrame=generated)


def schedule(times, cuts):
    """Match both workers to the movie's own cut list, including omitted neighbours."""
    native = [exposure_cost(rows, cuts) for rows in times]
    require(len(native) == 2, "Two native deliveries required")
    if not any(r["filtered"] for r in native):
        return None
    require(native[0] == native[1], "Different sampling windows for the two native modes")
    result = []
    for a, b in zip(*times, strict=True):
        i = a["index"]
        require(b["index"] == i, "Different delivery order")
        values = [t["gpu"]["temporal"] for t in (a, b)]
        window = values[0]
        accepted = [item["coverage"] for item in values]
        require(all(0 <= v <= 1 for v in accepted), "Invalid history coverage")
        result.append(dict(index=i, needed=window["frames"], generated=window["generated"],
                           coverage=accepted))
    return dict(**{k: v for k, v in native[0].items() if k != "perFrame"}, rows=result)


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
