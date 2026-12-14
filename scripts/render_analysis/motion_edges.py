"""Measure how the luma error changes along independent full-resolution motion.

Keep an unwarped measurement on *every* pixel, including disocclusions. Use
only round-trip correspondences for the second score. A rigid glass surface
need not carry the same reflection as it rolls. All scores measure agreement
with the reference change, not the physical cause of that change.
"""
from argparse import ArgumentParser
from pathlib import Path
from .coverage import groups, inputs, mask, NAMES
from .jobs import Job, cv, np, paired, read, require, select, write
from .media import checksum
from .metrics import y709
from .rigid import Guides, remap


def transitions(cuts):
    return [i for i in sorted(cuts) if i-1 in cuts and cuts[i-1] == cuts[i]]


def statistics(labels, valid, current, previous, warp):
    """Sums over current coverage classes. Never drop a class with no support."""
    require(labels.shape == valid.shape == current.shape == previous.shape and
            warp.shape == (*labels.shape, 2), "Wrong motion array dimensions")
    require(valid.dtype == bool and labels.dtype == np.uint8 and labels.max() < len(NAMES),
            "Wrong coverage mask")
    full = labels.ravel()
    visible = labels[valid]
    same_pixel = np.abs(current - previous)
    aligned = np.abs(current - remap(previous, warp))[valid]
    return np.column_stack((
        np.bincount(full, minlength=len(NAMES)),
        np.bincount(visible, minlength=len(NAMES)),
        np.bincount(full, same_pixel.ravel(), len(NAMES)),
        np.bincount(visible, aligned, len(NAMES)),
        np.bincount(visible, aligned**2, len(NAMES)),
    ))


def summary(sums):
    result = []
    for name, (pixels, valid, absolute, motion, square) in zip(NAMES, sums, strict=True):
        require(0 <= valid <= pixels and pixels == int(pixels) and valid == int(valid)
                and min(absolute, motion, square) >= 0 and np.isfinite([absolute, motion, square]).all(),
                "Bad motion totals")
        require((pixels or absolute == 0) and (valid or (motion == 0 and square == 0)),
                "Values with no support")
        result.append(dict(name=name, pixels=int(pixels), valid=int(valid),
                           raw=absolute/pixels if pixels else None,
                           aligned=motion/valid if valid else None,
                           rms=float(np.sqrt(square/valid)) if valid else None))
    return result


def pooled(rows, tests, shape):
    total = np.zeros((tests, len(NAMES), 5), np.float64)
    for row in rows:
        samples = np.asarray(row["sums"], np.float64)
        require(samples.shape == total.shape and np.all(samples[:, :, :2] == samples[0, :, :2])
                and samples[0, :, 0].sum() == np.prod(shape[:2]), "Unpaired temporal support")
        for sample in samples:
            summary(sample)
        total += samples
    return [summary(s) for s in total]


def identities(ref, jobs, frames, folder, guides):
    c, stamps = inputs(folder)
    require(ref.spec["input"] == c["source"] and
            all(ref.settings[k] == c[k] for k in ("rate", "width", "height", "shutter"))
            and set(frames) <= stamps.keys() & ref.indices, "Wrong aperture guide")
    require(jobs and len({j.id for j in [ref, *jobs]}) == len(jobs)+1, "Duplicate or missing candidate")
    for j in jobs:
        ref.compatible(j)
        require(set(frames) <= j.indices, "Missing candidate frames")
    cuts = {i: ref.receipt(i)["cut"] for i in frames}
    guides.check(ref, cuts)
    used = transitions(cuts)
    require(used, "No within-shot transitions")
    return dict(schema="rg-motion-errors/1", source=c["source"], reference=ref.id, frames=frames,
                jobs=[j.id for j in jobs], guides=checksum(guides.dir/"guides.json"), transitions=used,
                masks=[stamps[i] for i in frames],
                png=[[ref.receipt(i)["png"]["sha256"],
                      *(paired(ref, j, i)[1]["png"]["sha256"] for j in jobs)] for i in frames])


def measure(ref, jobs, frames, folder, guides):
    meta = identities(ref, jobs, frames, folder, guides)
    rows, prior = [], None
    for i, stamp in zip(frames, meta["masks"], strict=True):
        keep = i in meta["transitions"]
        if not keep and i+1 not in meta["transitions"]:
            continue
        if keep:
            labels = groups(mask(folder, i, stamp, ref.shape))
            xy, _, valid, distance = guides.mapping(i, i-1)
            valid &= distance < .35
            row = dict(index=i, sums=[])
        current = []
        for k, job in enumerate([ref, *jobs]):
            y = y709(job.pixels(job.receipt(i))) * 255
            if k:
                y -= current[0]
            current.append(y)
            if keep:
                row["sums"].append(statistics(labels, valid, y, prior[k], xy).tolist())
        if keep:
            rows.append(row)
        prior = current
        print("Read frame", i, flush=True)
    # First series measures Cycles' own change. Each other series measures
    # native change minus Cycles change, accumulated over identical pixels.
    return dict(**meta, rows=rows, pooled=pooled(rows, len(jobs)+1, ref.shape))


def verify(data, ref, jobs, folder, guides, frames):
    expected = identities(ref, jobs, frames, folder, guides)
    require(all(data.get(k) == v for k, v in expected.items()), "Motion inputs changed")
    require([r["index"] for r in data["rows"]] == expected["transitions"], "Wrong motion pairs")
    require(pooled(data["rows"], len(jobs)+1, ref.shape) == data["pooled"], "Changed motion summary")


def collect(root, spec, jobs, frames):
    """Keep the per-transition counts so the local viewer can expose sparse masks."""
    if not spec:
        return None
    require(len(jobs) == 3 and all(sorted(j.indices) == frames for j in jobs),
            "Need the complete selected comparison")
    path = root/spec["path"]
    data = read(path)
    guides = Guides(root/spec["guides"])
    verify(data, jobs[0], jobs[1:], root/spec["masks"], guides, frames)
    return dict(pooled=data["pooled"], source=data["source"], reference=data["reference"],
                candidates=data["jobs"], evidence=checksum(path), guides=data["guides"],
                pairs=[dict(frame=row["index"], readings=[summary(x) for x in row["sums"]])
                       for row in data["rows"]])


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Job)
    parser.add_argument("output", type=Path)
    parser.add_argument("candidates", type=Job, nargs="+")
    parser.add_argument("--masks", type=Path, required=True)
    parser.add_argument("--guides", type=Guides, required=True)
    parser.add_argument("--frames", type=select, required=True)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    cv.setNumThreads(1)
    if not args.verify:
        data = measure(args.reference, args.candidates, args.frames, args.masks, args.guides)
        write(args.output, data)
    data = read(args.output)
    verify(data, args.reference, args.candidates, args.masks, args.guides, args.frames)
    print("Within-shot frame pairs", len(data["transitions"]))
    print("Matched luma errors in display levels, in order", ", ".join(NAMES))
    for j, scores in zip([args.reference, *args.candidates], data["pooled"], strict=True):
        print(j.path.parent.name, *["-" if s["aligned"] is None else f'{s["aligned"]:.3f}' for s in scores])


if __name__ == "__main__":
    main()
