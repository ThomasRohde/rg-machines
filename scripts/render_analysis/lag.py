"""Directional residual check at moving edges, distinct from optical flow.

A stale 10% blend of frame i-1 produces +0.10 on the asymmetric term. An
equal blend from the future produces -0.10. Symmetric blur and gain changes
fit separate terms. The estimate can also respond to colour, visibility,
position or exposure differences. It is not a causal test of ghosting.
"""
from argparse import ArgumentParser
from functools import lru_cache
from pathlib import Path

import numpy as np

from .jobs import Job, paired, require, select, write
from .metrics import y709
from .rigid import Guides, BOUND, SPECULAR, DIFFERENT, DEPTH


def centers(timeline):
    """Need both adjacent frames. Never bridge a shot boundary or a gap."""
    return [i for i in sorted(timeline)
            if i-1 in timeline and i+1 in timeline and timeline[i-1] == timeline[i] == timeline[i+1]]


def masks(prior, current, following, guides, i):
    # The reference alone defines the high-contrast region. Do not select
    # pixels by their disagreement with the renderer being tested.
    changing = np.maximum(np.abs(prior-current), np.abs(following-current)) >= 0.06
    yield "changing", changing
    if guides:
        _, previous = guides.load(i, i-1)
        _, after = guides.load(i, i+1)
        yield "recorded", changing & ((previous & BOUND) != 0)
        yield "specular", changing & ((previous & SPECULAR) != 0)
        yield "appearing", changing & ((previous & (DIFFERENT | DEPTH)) != 0)
        yield "disappearing", changing & ((after & (DIFFERENT | DEPTH)) != 0)


def moments(prior, current, following, candidate, keep):
    """Covariance sums with a separate intercept for every frame."""
    p = prior[keep].astype(np.float64)
    r = current[keep].astype(np.float64)
    f = following[keep].astype(np.float64)
    if not p.size:
        return np.zeros((4, 4)), 0, 0.
    error = candidate[keep].astype(np.float64) - r
    design = np.array([0.5 * (p-f), 0.5 * (p+f)-r, r, error])
    design -= design.mean(axis=1)[:, None]
    return design @ design.T, int(p.size), float(np.abs(error).sum())


def fit(system, n, absolute):
    result = dict(pixels=n, mae=absolute/n if n else None, lag=None, symmetric=None)
    if n < 256:
        return result
    x = system[:3, :3]
    # The asymmetric term must be observable after removing common blur
    # and gain. Discard stationary or degenerate cases.
    if not np.isfinite(system).all() or x[0, 0] < n*1e-5 or np.linalg.cond(x) > 1e5:
        return result
    unique = x[0, 0] - x[0, 1:] @ np.linalg.solve(x[1:, 1:], x[1:, 0])
    if unique < max(n*1e-5, 0.02*x[0, 0]):
        return result
    lag, symmetric, contrast = np.linalg.solve(x, system[:3, 3])
    return dict(result, lag=float(lag), symmetric=float(symmetric), gain=float(contrast),
                effectiveEnergy=float(unique))


def trial(ref, test, frames, guides=None, mix=0.):
    ref.compatible(test)
    require(set(frames) <= ref.indices & test.indices, "Frame unavailable")
    timeline = {i: paired(ref, test, i)[0]["cut"] for i in frames}
    if guides:
        guides.check(ref, timeline)
    centers_used = centers(timeline)
    require(centers_used, "Select three or more consecutive frames within a shot")
    systems, frame_stats = {}, []

    @lru_cache(maxsize=3)
    def base(i):
        return y709(ref.pixels(ref.receipt(i)))

    for i in centers_used:
        p, r, f = (base(j) for j in (i-1, i, i+1))
        if test is ref:
            candidate = r * (1.-abs(mix)) + (p if mix > 0 else f) * abs(mix)
        else:
            candidate = y709(test.pixels(test.receipt(i)))
        row = dict(index=i)
        for label, region in masks(p, r, f, guides, i):
            gram, n, e = moments(p, r, f, candidate, region)
            row[label] = fit(gram, n, e)
            totals = systems.setdefault(label, [np.zeros((4, 4)), 0, 0.])
            totals[0] += gram
            totals[1] += n
            totals[2] += e
        frame_stats.append(row)
        print(f"F{i}   pixels {row['changing']['pixels']:8}   lag {row['changing']['lag']}", flush=True)

    summary = {k: fit(*v) for k, v in systems.items()}
    for key, values in summary.items():
        supported = [r for r in frame_stats if r[key]["lag"] is not None]
        values["measuredCenters"] = len(supported)
        if supported:
            extreme = max(supported, key=lambda a: abs(a[key]["lag"]))
            values["largestAbsoluteFrame"] = extreme["index"]
            values["largestSigned"] = extreme[key]["lag"]
            values["median"] = float(np.median([r[key]["lag"] for r in supported]))
    return dict(schema="rg-temporal-direction/1", reference=ref.id, test=test.id,
                source=ref.spec["input"], frames=frames, centers=centers_used,
                guides=guides.info["exe"] if guides else None,
                injected=mix if test is ref else None, summary=summary, rows=frame_stats,
                definition="Signed coefficient on half the preceding minus following luma. "
                "Controls for symmetric temporal change, contrast and per-frame offset. "
                "Threshold 0.06 on either absolute Cycles change. No motion compensation.")


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("out", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--test", type=Path)
    mode.add_argument("--calibrate", type=float, help="Signed blend for calibration, -1 to 1")
    parser.add_argument("--frames")
    parser.add_argument("--guides", type=Path)
    args = parser.parse_args()
    require(args.calibrate is None or -1. <= args.calibrate <= 1., "Invalid injected blend")
    ref = Job(args.reference)
    test = Job(args.test) if args.test else ref
    frames = select(args.frames) if args.frames else sorted(ref.indices & test.indices)
    guides = Guides(args.guides) if args.guides else None
    data = trial(ref, test, frames, guides, args.calibrate or 0.)
    write(args.out, data)
    for key, row in data["summary"].items():
        print(key, row)
    if args.calibrate is not None:
        measured = data["summary"]["changing"]["lag"]
        require(measured is not None and abs(measured-args.calibrate) < 1e-5, "Calibration failed")


if __name__ == "__main__":
    main()
