"""Bounded two-sided temporal filter evaluated outside the renderer.

Inputs and outputs are full-resolution, denoised display RGB. The only
reference to Cycles is in the independent scoring path after filtering.
This never writes frame receipts or masquerades as an encoded delivery.
"""
from argparse import ArgumentParser
from functools import lru_cache
from pathlib import Path
from time import perf_counter

from .jobs import Job, paired, require, select, write
from .media import save
from .rigid import Guides, axis, remap as warp
from .compare import aggregate, heat
from .metrics import mean, small, spatial, temporal, y709

import cv2 as cv
import numpy as np


def neighbors(timeline, i):
    """Absolute indices, no frame order dependency or history across cuts."""
    return tuple(j for j in (i-1, i+1) if j in timeline and timeline[j] == timeline[i])


def flow(source, target):
    return cv.calcOpticalFlowFarneback(source, target, None, 0.5, 5, 19, 4, 7, 1.5, 0)


def align(center_y, neighbor_y, image):
    h, w, _ = image.shape
    gh, gw = center_y.shape
    forward = flow(center_y, neighbor_y)
    backward = flow(neighbor_y, center_y)
    xy = axis(gh, gw) + forward
    error = forward + warp(backward, xy)
    safe = ((xy[:, :, 0] >= 1) & (xy[:, :, 0] < gw-2)
            & (xy[:, :, 1] >= 1) & (xy[:, :, 1] < gh-2))
    # Abrupt forward-backward disagreement and fast
    # motion indicate potentially exposed surfaces or impacts.
    safe &= np.sum(error**2, 2) < 0.35**2
    safe &= np.sum(forward**2, 2) < 12.0**2
    safe = cv.erode(safe.astype(np.uint8), np.ones((3, 3), np.uint8))
    if (w, h) != (gw, gh):
        safe = cv.resize(safe, (w, h), interpolation=cv.INTER_NEAREST)
        forward = cv.resize(forward, (w, h), interpolation=cv.INTER_LINEAR)
        forward *= np.array([w/gw, h/gh], np.float32)
    return warp(image, axis(h, w) + forward), safe


def accumulate(center, bounds, other, valid, numerator, denominator):
    low, high = bounds
    # Reject by actual colour, including surfaces whose apparent motion
    # differs from geometry. Clip small residuals into the local gamut.
    difference = np.max(np.abs(center - other), 2)
    confidence = np.maximum(0, 1 - (difference / 0.036)**2)**2
    confidence *= valid
    # A bright specular is a poor candidate for reusing a nearby view.
    confidence[np.max(center, 2) > 0.92] = 0
    history = np.clip(other, low, high)
    weight = confidence * np.float32(0.52)
    numerator += history*weight[:, :, None]
    denominator += weight


def filtered(center, adj, guide=None):
    if not adj:
        return center.copy(), 0.0
    c = None if guide else small(y709(center))*255
    kernel = np.ones((3, 3), np.uint8)
    bounds = cv.erode(center, kernel)-0.003, cv.dilate(center, kernel)+0.003
    top, base = center.copy(), np.ones(center.shape[:2], np.float32)
    for offset, img in enumerate(adj):
        other, valid = (guide(offset,img) if guide else align(c, small(y709(img))*255, img))
        # A flow estimator may return nonzero subpixel motion even for
        # identical input (aperture problem). Never move an unchanged pixel.
        valid &= np.max(np.abs(center-img), 2) > np.float32(0.5/65535)
        accumulate(center, bounds, other, valid, top, base)
    coverage = mean(base > 1.001)
    top /= base[:, :, None]
    return np.rint(top*65535).astype(np.float32)/65535, coverage


def trial(ref, test, out, ids, keep, guides=None):
    ref.compatible(test)
    require(set(ids) <= ref.indices & test.indices, "Frame unavailable")
    require(ref.spec["backend"] == "blender" and test.spec["backend"] == "rust",
            "Use independent Cycles and native jobs")
    timeline = {i: test.receipt(i)["cut"] for i in sorted(test.indices)}
    if guides:
        guides.check(test, timeline)
    out.mkdir(exist_ok=True, parents=True)
    stats, before, after = [], [], []

    @lru_cache(maxsize=3)
    def image(i):
        return test.pixels(test.receipt(i))

    old = None
    for i in ids:
        frame, _ = paired(ref, test, i)
        source = image(i)
        indices = neighbors(timeline, i)
        adjacent = [image(j) for j in indices]
        start = perf_counter()
        def guide(offset, img):
            return guides.align(i, indices[offset], img)
        treated, coverage = filtered(source, adjacent, guide if guides else None)
        elapsed = perf_counter()-start
        del adjacent
        stats.append(dict(index=i, neighbors=indices, filterSeconds=elapsed, coverage=coverage))
        if i in keep:
            save(out / f"diagnostic-{i:06}.png", np.rint(treated*65535).astype(np.uint16))
            heat(out / f"delta-{i:06}.png", np.mean(np.abs(source-treated), 2), 125)
        # Cycles pixels are first accessed after the candidate has been saved.
        truth = ref.pixels(frame)
        lumas = [y709(truth)]
        for k, (img, table) in enumerate(((source, before), (treated, after)), start=1):
            values, _, _, y = spatial(truth, img, True)
            if old and old[0] == i-1 and i-1 in indices:
                change, _, _ = temporal(old[1][0], old[1][k], lumas[0], y)
                values.update(change)
            table.append(dict(index=i, **values))
            lumas.append(y)
        old = i, lumas
        print(f"F{i} filter {elapsed:.3f}s coverage {coverage:.1%} "
              f"FLIP {before[-1]['flip']:.5f} -> {after[-1]['flip']:.5f}", flush=True)
        values = dict(schema="rg-temporal-study/1", reference=ref.id, test=test.id, frames=ids,
                      complete=len(stats) == len(ids), domain="Rec.1886 display RGB16",
                      motion=("native-resolution rigid depth and recorded poses" if guides else
                              "bidirectional Farneback up to 960x540, native-resolution warp"),
                      trackCamera=bool(guides and guides.camera),
                      guideCost=({k:guides.info[k] for k in ("exe","profile","seconds","total")} if guides else None),
                      stats=stats, before=before, after=after, meanFilterSeconds=mean([x["filterSeconds"] for x in stats]),
                      meanCoverage=mean([x["coverage"] for x in stats]),
                      beforeStats=aggregate(before), afterStats=aggregate(after))
        write(out / "temporal.json", values)
    return values


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Job)
    parser.add_argument("native", type=Job)
    parser.add_argument("output", type=Path)
    parser.add_argument("--frames", type=select)
    parser.add_argument("--save", type=select)
    parser.add_argument("--guides", type=Guides)
    parser.add_argument("--track-camera", action="store_true")
    args = parser.parse_args()
    if args.track_camera:
        require(args.guides, "Specify matching motion guides")
        args.guides.camera = True
    ids = args.frames or sorted(args.native.indices)
    trial(args.reference, args.native, args.output, ids, set(args.save or ids), args.guides)


if __name__ == "__main__":
    main()
