"""Independent image and motion metrics for aligned RG RGB16 + half RGB frames."""
from .jobs import require

import cv2 as cv
import flip_evaluator as flip
import numpy as np


def mean(x):
    return float(np.mean(x, dtype=np.float64))


def y709(rgb):
    return cv.transform(rgb, np.array([[0.2126, 0.7152, 0.0722]], np.float32))


def linear_scores(ref, other):
    ref_y, test_y = y709(ref), y709(other)
    diff = test_y - ref_y
    ref_mean = mean(ref_y)
    return dict(referenceY=ref_mean, testY=mean(test_y), linearBias=mean(diff),
                linearMAE=mean(np.abs(diff)), linearRMSE=float(np.sqrt(mean(diff * diff))),
                relativeYMAE=mean(np.abs(diff)) / ref_mean if ref_mean > 0 else None)


def structure(a, b):
    # Local population moments. Only include complete 11x11 windows.
    def g(x):
        return cv.GaussianBlur(x, (11, 11), 1.5)[5:-5, 5:-5]

    ma, mb = g(a), g(b)
    aa, bb, ab = ma * ma, mb * mb, ma * mb
    cs = (2 * (g(a * b) - ab) + 0.0009) / (g(a * a) - aa + g(b * b) - bb + 0.0009)
    lum = (2 * ab + 0.0001) / (aa + bb + 0.0001)
    return mean(np.clip(lum * cs, -1, 1)), mean(np.clip(cs, -1, 1))


def multi_scale(a, b):
    weights = (0.0448, 0.2856, 0.3001, 0.2363, 0.1333)
    product = 1.0
    base = None
    for level, weight in enumerate(weights):
        if min(a.shape) < 11:
            return base, None
        score, contrast = structure(a, b)
        if level == 0:
            base = score
        if level == len(weights) - 1:
            return base, product * max(0, score) ** weight
        product *= max(0, contrast) ** weight
        h, w = a.shape
        def half(x):
            return cv.resize(x[:h // 2 * 2, :w // 2 * 2], (w // 2, h // 2), interpolation=cv.INTER_AREA)
        a, b = half(a), half(b)


def edges(a, b):
    # Fixed thresholds on smoothed Y'. This measures structure including
    # texture and lighting boundaries. It is not a segmentation mask.
    def mask(x):
        return cv.Canny(np.rint(cv.GaussianBlur(x, (5, 5), 1.0) * 255).astype(np.uint8),
                        24, 60, L2gradient=True)
    ref, other = mask(a), mask(b)
    radius = max(1, round(a.shape[1] / 1920 * 2))
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (2 * radius + 1,) * 2)
    def overlap(x, y):
        return cv.countNonZero(x & cv.dilate(y, kernel)) / max(1, cv.countNonZero(x))
    if cv.countNonZero(ref | other) == 0:
        return 1.0
    r, p = overlap(ref, other), overlap(other, ref)
    return 2 * r * p / (r + p) if r + p else 0.0


def perception(a, b, do_flip=True):
    # Decode the common zero-black Rec.1886 view before passing linear Rec.709
    # (sRGB primaries) to CIE Lab and FLIP. Never use an MP4's video levels.
    lin_a, lin_b = a ** 2.4, b ** 2.4
    lab_a = cv.cvtColor(lin_a, cv.COLOR_LRGB2Lab)
    lab_b = cv.cvtColor(lin_b, cv.COLOR_LRGB2Lab)
    delta = np.sqrt(np.sum((lab_b - lab_a) ** 2, axis=2))
    results = dict(deltaE76=mean(delta), deltaE76P95=float(np.percentile(delta, 95)))
    del lab_a, lab_b, delta
    error = None
    if do_flip:
        field, _, params = flip.evaluate(lin_a, lin_b, "LDR", inputsRGB=False, applyMagma=False,
                                         computeMeanError=False, parameters={"ppd": 67.0})
        require(params["ppd"] == 67.0 and field.shape == (*a.shape[:2], 1),
                "Unexpected FLIP parameters")
        error = field[:, :, 0]
        results.update(flip=mean(error), flipP95=float(np.percentile(error, 95)))
    return results, error


def spatial(a, b, do_flip):
    mse = mean((a - b) ** 2)
    score = dict(psnr=-10 * np.log10(mse) if mse else None, exact=mse == 0,
                 rgbMAE=mean(np.abs(a - b)))
    ya, yb = y709(a), y709(b)
    score["ssim"], score["msSsim"] = multi_scale(ya, yb)
    score.update(edgeF1=edges(ya, yb), displayYBias=mean(yb - ya))
    perceptual, error = perception(a, b, do_flip)
    score.update(perceptual)
    return score, error, ya, yb


def small(img):
    if img.shape[1] <= 960:
        return img
    return cv.resize(img, (960, 540), interpolation=cv.INTER_AREA)


def temporal(prev_a, prev_b, a, b):
    """Residual after warping both previous images using *reference* flow.
    Forward/backward consistency removes unreliable areas. Keep unwarped
    full-resolution errors too, since flow can hide errors at disocclusions.
    """
    dt = np.abs((b - prev_b) - (a - prev_a))
    scores = dict(temporalMAE=mean(dt), frameChangeRef=mean(np.abs(a - prev_a)),
                  frameChangeTest=mean(np.abs(b - prev_b)))
    old, new, old_b, new_b = map(small, (prev_a, a, prev_b, b))
    h, w = new.shape
    def flow(src, dst):
        return cv.calcOpticalFlowFarneback(src * 255, dst * 255, None, 0.5, 5, 19, 4, 7, 1.5, 0)
    backward, forward = flow(new, old), flow(old, new)
    y, x = np.indices(new.shape, dtype=np.float32)
    ox, oy = x + backward[:, :, 0], y + backward[:, :, 1]
    def warp(prev):
        return cv.remap(prev, ox, oy, cv.INTER_LINEAR)
    valid = (ox >= 0) & (ox < w - 1) & (oy >= 0) & (oy < h - 1)
    valid &= np.sum((backward + warp(forward)) ** 2, 2) <= 1
    ra, rb = new - warp(old), new_b - warp(old_b)
    err = np.abs(rb - ra)
    # Keep the older Cycles-conditioned mask as a sensitivity check only.
    stable = valid & (np.abs(ra) < 2 / 255) & (np.sum(backward ** 2, 2) < 0.25)
    # Symmetric flat-region estimate. Select by spatial smoothness and
    # pooled motion only. Neither temporal residual is thresholded. This
    # still includes real illumination changes and gradual camera drift.
    pooled_motion = flow((new + new_b) * 0.5, (old + old_b) * 0.5)
    quiet = np.sum(pooled_motion ** 2, 2) < 0.25
    kernel = np.ones((7, 7), np.uint8)
    for frame in (new, old, new_b, old_b):
        quiet &= cv.morphologyEx(frame, cv.MORPH_GRADIENT, kernel) < 0.06
    scores.update(quietCoverage=mean(quiet),
                  quietFlicker=mean(np.abs(new_b[quiet] - old_b[quiet])) if quiet.any() else None,
                  quietFlickerRef=mean(np.abs(new[quiet] - old[quiet])) if quiet.any() else None)
    scores.update(flowCoverage=mean(valid), stableCoverage=mean(stable),
                  warpedMAE=mean(err[valid]) if valid.any() else None,
                  warpedResidualRef=mean(np.abs(ra[valid])) if valid.any() else None,
                  warpedResidualTest=mean(np.abs(rb[valid])) if valid.any() else None,
                  stableFlicker=mean(np.abs(rb[stable])) if stable.any() else None,
                  stableFlickerRef=mean(np.abs(ra[stable])) if stable.any() else None)
    return scores, dt, np.where(valid, err, 0)
