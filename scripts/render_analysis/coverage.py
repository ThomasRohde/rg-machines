"""Evaluate motion and focus support without selecting pixels by their error.

The reference masks come from independent perspective rasterization. A GPU
check (no beauty jobs on the command line) compares them with the effective
count written by the experimental path allocator at a four-sample ceiling.
"""
from argparse import ArgumentParser
import math
from pathlib import Path

from .jobs import Job, cv, np, paired, read, require, select, write
from .media import checksum

NAMES = ("One surface", "Mixed coverage", "Metal", "Mixed metal", "Glass or inlay")


def inputs(folder):
    control, masks = read(folder/"control.json"), read(folder/"masks.json")
    require(control["schema"] == "rg-footprint/1" and masks["schema"] == "rg-footprint-masks/1"
            and masks["source"] == control["source"] and control["keys"] == ["variance"]
            and masks["scene"] == checksum(folder/"job.json")
            and masks["poses"] == checksum(folder/"job.f32"), "Wrong lens masks")
    frames = control["frames"]
    require(frames and frames == sorted(set(frames)) == [m["index"] for m in masks["masks"]],
            "Invalid lens mask order")
    cfg = read(folder/"job.json")
    require(all(cfg[k] == control[k] for k in ("rate", "frames", "width", "height", "shutter"))
            and cfg["experiment"] == "footprint-queue" and cfg["samples"] == 4, "Wrong lens job")
    return control, {m["index"]: m["sha256"] for m in masks["masks"]}


def mask(folder, frame, signature, shape):
    path = folder / "cpu-variance" / f"{frame:06}.png"
    require(checksum(path) == signature, f"Changed coverage mask {frame}")
    raw = cv.imread(str(path), cv.IMREAD_UNCHANGED)
    require(raw is not None and raw.dtype == np.uint8 and raw.shape == shape, "Incorrect coverage dimensions")
    return cv.cvtColor(raw, cv.COLOR_BGR2RGB)


def groups(labels):
    tier, center, reason = cv.split(labels)
    require(tier.min() >= 1 and tier.max() <= 4 and center.max() <= 28 and reason.max() < 8,
            "Unexpected coverage code")
    # Tier two is shared by homogeneous metal and a mixed set of
    # non-metallic opaque surfaces. A glass hit always wins all ties.
    metal = (center >= 7) & (center <= 10)
    mixed = reason != 0
    require(not np.any(((tier == 1) & (metal | mixed)) |
                       ((tier == 2) & (metal == mixed)) |
                       ((tier == 3) & ~mixed) |
                       ((tier != 4) & ((center == 11) | (center == 16) | (center == 17)))),
            "Inconsistent coverage codes")
    return np.where(tier == 2, np.where(metal, 2, 1), np.where(tier == 1, 0, tier)).astype(np.uint8)


def decode_counts(image):
    require(image.dtype == np.uint16 and image.ndim == 3 and image.shape[2] == 3,
            "Expected an ungraded RGB16 variance control")
    a, b, c = cv.split(image)
    require(np.array_equal(a, b) and np.array_equal(a, c), "Unexpected variance channels")
    codes = np.array([16384, 32768, 49151, 65535], np.uint16)
    tier = np.searchsorted(codes, a)
    require(tier.max() <= 3 and np.array_equal(a, codes[tier]), "Unexpected count at four samples")
    return tier.astype(np.uint8) + 1


def audit(folder):
    ctrl, stamps = inputs(folder)
    path = folder / "gpu-variance"
    job, summary = read(path/"job.json"), read(path/"summary.json")
    spec = job["spec"]
    settings = spec["settings"]
    require(spec["backend"] == "rust" and spec["native"]["device"] == "OPTIX" and
            settings["experiment"] == "footprint-queue" and settings["diagnostic"] == "variance" and
            settings["samples"] == 4 and
            all(settings[k] == ctrl[k] for k in ("rate", "width", "height", "shutter")) and
            job["id"] == summary["id"] and spec["input"] == summary["source"] == ctrl["source"] and
            summary["settings"] == settings, "Mismatched hardware check")
    shape = (ctrl["height"], ctrl["width"], 3)
    frames = [int(f.stem) for f in (path/"receipts").glob("??????.json")]
    require(sorted(frames) == ctrl["frames"], "Unexpected hardware frame order")
    rows = []
    for frame, digest in stamps.items():
        labels = mask(folder, frame, digest, shape)
        groups(labels)
        expected = labels[:, :, 0]
        receipt = read(path/"receipts"/f"{frame:06}.json")
        require(receipt["index"] == frame and receipt["id"] == job["id"]
                and receipt["event"] == "frame", "Mismatch in diagnostic receipt")
        for ext, sub in [("png", "frames"), ("exr", "linear")]:
            p = path/sub/f"{frame:06}.{ext}"
            require(checksum(p) == receipt[ext]["sha256"], "Unexpected diagnostic image")
        actual = decode_counts(cv.imread(str(path/"frames"/f"{frame:06}.png"), cv.IMREAD_UNCHANGED))
        require(actual.shape == expected.shape, "Diagnostic changed resolution")
        diff = int(np.count_nonzero(actual != expected))
        rows.append(dict(frame=frame, pixels=expected.size, different=diff,
                         mask=digest, display=receipt["png"]["sha256"], linear=receipt["exr"]["sha256"],
                         cpu=np.bincount(expected.ravel(), minlength=5)[1:].tolist(),
                         gpu=np.bincount(actual.ravel(), minlength=5)[1:].tolist()))
        print(f"F{frame} CPU vs OptiX, {diff:,} of {expected.size:,} pixels disagree", flush=True)
        require(diff < .001 * expected.size, "Coverage disagreement above 0.1%")
    return dict(schema="rg-footprint-audit/1", source=ctrl["source"], job=job["id"],
                settings=settings, native=spec["native"], rows=rows)


def accumulate(labels, ref, test):
    require(ref.shape == test.shape == (*labels.shape, 3), "Inconsistent image geometry")
    totals = np.zeros((len(NAMES), 3), dtype=np.float64)
    for y in range(0, labels.shape[0], 128):
        span = slice(y, y + 128)
        k = labels[span].ravel()
        error = 255.0 * (ref[span].astype(np.float64) - test[span])
        for i, values in enumerate((None, np.abs(error).sum(axis=2).ravel(), (error**2).sum(axis=2).ravel())):
            totals[:, i] += np.bincount(k, weights=values, minlength=len(NAMES))
    return totals


def describe(sums):
    pixels, _, total = sums.sum(axis=0)
    require(pixels > 0, "Empty image")
    return [dict(name=name, pixels=int(n), coverage=n / pixels, energy=power / total if total else 0,
                 mae=ae / (3*n) if n else None, rmse=math.sqrt(power / (3*n)) if n else None)
            for name, (n, ae, power) in zip(NAMES, sums, strict=True)]


def measure(folder, frames, ref, candidates):
    c, stamps = inputs(folder)
    require(candidates and frames and all(ref.settings[k] == c[k] for k in ("rate", "width", "height", "shutter"))
            and c["source"] == ref.spec["input"] and set(frames) <= stamps.keys() & ref.indices,
            "Reference and coverage controls differ")
    for test in candidates:
        ref.compatible(test)
        require(set(frames) <= test.indices, "Missing requested source images")
    totals = [np.zeros((len(NAMES), 3)) for _ in candidates]
    rows = []
    for i in frames:
        labels = groups(mask(folder, i, stamps[i], ref.shape))
        first = ref.receipt(i)
        rgb = ref.pixels(first)
        measurements = []
        for j, candidate in enumerate(candidates):
            _, receipt = paired(ref, candidate, i)
            sums = accumulate(labels, rgb, candidate.pixels(receipt))
            require(int(sums[:, 0].sum()) == labels.size, "Pixel loss")
            totals[j] += sums
            measurements.append(dict(digest=receipt["png"]["sha256"], values=describe(sums)))
        rows.append(dict(frame=i, mask=stamps[i], reference=first["png"]["sha256"], scores=measurements))
    return dict(schema="rg-footprint-comparison/1", source=c["source"], reference=ref.id,
                width=c["width"], height=c["height"], frames=frames, rows=rows,
                tests=[dict(job=j.id, name=j.path.parent.name, groups=describe(t))
                       for j, t in zip(candidates, totals, strict=True)])


PALETTE = ("#a9b5b6", "#f58266", "#fcce70", "#ee88c8", "#5fcaff")


def collect(root, base, plan, jobs, high):
    """Match the geometry pass to reference stills and draw optional thumbnails."""
    if not plan:
        return None
    from .media import data_uri, resize, save, srgb8
    require(high is not None, "Aperture breakdown needs a separate reference")
    folder = root / plan["masks"]
    frames = sorted(high.indices)
    result = measure(folder, frames, high, jobs)
    if plan.get("verified"):
        # Check all image hashes, including from the hardware control.
        proof = read(folder/"agreement.json")
        require(proof == audit(folder), "Stale GPU coverage verification")
        result["verification"] = dict(job=proof["job"], different=sum(r["different"] for r in proof["rows"]),
                                        pixels=sum(r["pixels"] for r in proof["rows"]))
    colours = np.array([list(bytes.fromhex(c[1:])) for c in PALETTE], np.float32)
    result["colours"] = PALETTE
    for row in result["rows"]:
        frame = row["frame"]
        tags = groups(mask(folder, frame, row["mask"], high.shape))
        # The review uses display luminance as context. Every statistic
        # above uses the original, uncropped images and full-resolution tags.
        reference = srgb8(high.pixels(high.receipt(frame)))
        gray = cv.cvtColor(reference, cv.COLOR_RGB2GRAY).astype(np.float32) / 255.
        light = np.where(tags == 0, gray * .72, .58 + .42 * gray)
        preview = np.rint(colours[tags] * light[:, :, None]).astype(np.uint8)
        out = base / "coverage" / f"{frame:06}.jpg"
        save(out, resize(preview, 960))
        row["image"] = data_uri(out)
    return result


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("masks", type=Path)
    parser.add_argument("jobs", nargs="*", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--frames")
    args = parser.parse_args()
    cv.setNumThreads(1)
    if not args.jobs:
        require(not args.frames, "The GPU check always covers all mask frames")
        write(args.out or args.masks/"agreement.json", audit(args.masks))
        return
    require(len(args.jobs) >= 2 and args.out, "Specify reference, test job(s) and --out for comparison")
    frames = select(args.frames) if args.frames else inputs(args.masks)[0]["frames"]
    ref, *candidates = map(Job, args.jobs)
    data = measure(args.masks, frames, ref, candidates)
    write(args.out, data)
    for entry in data["tests"]:
        print(entry["name"], "mean absolute RGB error at 8-bit scale")
        for s in entry["groups"]:
            if s["pixels"]:
                print(f"{s['name']:18s} area {s['coverage']:7.2%}, squared error share {s['energy']:7.2%}, MAE {s['mae']:.3f}")


if __name__ == "__main__":
    main()
