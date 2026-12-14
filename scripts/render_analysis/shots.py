"""Join measured completion intervals and image scores by source frame."""
from statistics import mean

from .jobs import require


def average(values):
    valid = [value for value in values if value is not None]
    return mean(valid) if valid else None


def collect(frames, cuts, times, scores):
    """Report contiguous selections, keeping gaps and even single-frame cuts."""
    require(len(times) == 3 and len(scores) == 2, "Three engines required")
    require(bool(frames) and sorted(set(frames)) == frames, "Invalid shot frame order")
    by_frame = [{r["index"]: r for r in group} for group in times]
    for records, lookup in zip(times, by_frame):
        require(len(records) == len(frames) and sorted(lookup) == frames and
                all(t["seconds"] > 0 for t in records), "Incomplete frame timings")
    for group in scores:
        require([r["index"] for r in group] == frames, "Inconsistent frame scores")
    boundaries = [frames[0]]
    for n, frame in enumerate(frames):
        require(scores[0][n]["cut"] == scores[1][n]["cut"], "Cut mismatch")
        if n and (frames[n-1] + 1 != frame or scores[0][n-1]["cut"] != scores[0][n]["cut"]):
            boundaries.append(frame)
        require(all(("temporalMAE" in group[n]) == (boundaries[-1] != frame)
                    for group in scores), "Incorrect temporal selection")
    require([first for first, _, _ in cuts] == boundaries, "Inconsistent shot schedule")
    rows = []
    for n, (first, focus, title) in enumerate(cuts):
        start = frames.index(first)
        end = frames.index(boundaries[n+1]) if n + 1 < len(cuts) else len(frames)
        segment = frames[start:end]
        require(focus in segment, "Featured frame outside shot")
        base = mean(by_frame[0][f]["seconds"] for f in segment)
        comparisons = []
        for lookup, group in zip(by_frame[1:], scores):
            elapsed = mean(lookup[f]["seconds"] for f in segment)
            gpu = [lookup[f]["gpu"] for f in segment]
            windows = [g["temporal"] for g in gpu if "temporal" in g]
            require(len(windows) in (0, len(segment)), "Partial temporal statistics")
            match = group[start:end]
            worst = max(match, key=lambda x: x["flip"])
            comparisons.append(dict(
                meanSeconds=elapsed, speedup=base / elapsed,
                spp=mean(x["samplesPerPixel"] for x in gpu),
                coverage=average(t["coverage"] for t in windows),
                generated=sum(len(t["generated"]) for t in windows) if windows else len(segment),
                ssim=mean(x["ssim"] for x in match), flip=mean(x["flip"] for x in match),
                warpedMAE=average(x.get("warpedMAE") for x in match),
                warpedPairs=sum(x.get("warpedMAE") is not None for x in match),
                temporalMAE=average(x.get("temporalMAE") for x in match),
                worst=worst["index"], worstFlip=worst["flip"]))
        rows.append(dict(name=title, start=first, end=segment[-1], count=len(segment),
                         cyclesSeconds=base, native=comparisons))
    return rows
