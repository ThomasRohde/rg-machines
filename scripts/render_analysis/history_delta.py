"""What did the GPU neighbour filter actually change on screen?

Use an independently rasterized, per-exposure CPU mask. Restrict protected
regions to their eroded interiors to avoid disagreements at visibility ties.
This test deliberately compares two native jobs with identical ray transport.
"""
from argparse import ArgumentParser
from pathlib import Path
from .jobs import Job, cv, np, paired, read, require, select, write
from .coverage import groups, inputs, mask
from .rigid import BOUND, DIFFERENT, DEPTH, OUTSIDE, Guides


def regions(first, second=None):
    """IDs in the CPU guides are one-based. Glass is 11, metals 7 to 10."""
    def inside(mask):
        return cv.erode(mask.astype(np.uint8), np.ones((5, 5), np.uint8)) != 0
    key = first & 255
    glass = (key == 11) | (key == 16) | (key == 17)
    metal = (key >= 7) & (key <= 10)
    yield "glass", inside(glass)
    yield "metal", inside(metal)
    yield "bodies", inside(((first & BOUND) != 0) & ~(glass | metal))
    yield "scenery", inside((first & BOUND == 0) & (key != 0) & ~(glass | metal))
    if second is not None:
        # A disocclusion relative to either side need not be hidden from
        # the other. Only count when the CPU rejects both centre samples.
        invalid = DIFFERENT | DEPTH | OUTSIDE
        yield "hiddenBoth", inside((key != 0) & (first & invalid != 0) & (second & invalid != 0))


def samples(ref, base, filtered, mask):
    count = int(mask.sum())
    if not count:
        return None
    d = np.max(np.abs(base[mask] - filtered[mask]), axis=1)
    def mae(a, b):
        return float(np.mean(abs(a[mask] - b[mask]), dtype=np.float64))
    return dict(pixels=count, changed=int((d > 0).sum()), overOne=int((d > (1/255)).sum()),
                peak=float(d.max()), adjustment=mae(base, filtered),
                baseError=mae(ref, base), filteredError=mae(ref, filtered))


def summary(rows):
    out = {}
    for key in sorted({k for row in rows for k in row["regions"]}):
        rr = [r["regions"][key] for r in rows if key in r["regions"]]
        result = {k: sum(r[k] for r in rr) for k in ("pixels", "changed", "overOne")}
        result["peak"] = max(r["peak"] for r in rr)
        for k in ("adjustment", "baseError", "filteredError"):
            result[k] = sum(r[k] * r["pixels"] for r in rr) / result["pixels"]
        out[key] = result
    return out


def optical_regions(labels):
    """Use the un-eroded aperture outside the material's pinhole support."""
    tier = groups(labels)
    centre = labels[:, :, 1]
    direct = np.isin(centre, [11, 16, 17])
    yield "blurGlass", (tier == 4) & ~direct
    yield "blurMetal", (tier == 3) & ~((centre >= 7) & (centre <= 10))
    yield "blurOther", tier == 1


def expected_mask(first, second):
    if (first, second) == ("independent", "default"):
        return None  # The shipping mask is chosen by mode.
    require(first.endswith("-queue"), "Select an unfiltered control")
    for suffix, name in (("", "pinhole"), ("-guard", "glass"), ("-shield", "optical")):
        if first[:-6]+suffix+"-temporal" == second:
            return name
    raise ValueError("Choose unfiltered and filtered versions of the same shader")


def matched_programs(a, b):
    """Keep legacy pairs. Check actual program digests for newer workers."""
    first, second = a.settings["experiment"], b.settings["experiment"]
    known = (first, second) in (("spread", "temporal"), ("pigment-priority", "pigment-temporal"),
                                ("quick-queue", "quick-temporal"), ("studio-queue", "studio-temporal"))
    if known:
        return
    expected = expected_mask(first, second)
    meta = [read(j.path/"summary.json")["stats"]["readyEvent"]["startup"] for j in (a, b)]
    left, right = meta
    require(not left["temporal"] and right["temporal"] and len(left["transportSha256"]) == 64
            and (expected is None or right.get("historyMask", "pinhole") == expected)
            and all(left.get(k) == right.get(k) for k in ("transportSha256", "compact",
                    "queueStep", "varySeed", "solarSamples", "solarSha256", "solarFocus")),
            "Different temporal-control transport")


def lens(folder, job, frames):
    spec, stamps = inputs(folder)
    require(spec["source"] == job.spec["input"] and all(n in stamps for n in frames)
            and all(spec[k] == job.settings[k] for k in ("width", "height", "rate", "shutter")),
            "Unmatched aperture for temporal test")
    return stamps


def evaluate(ref, a, b, frames, guides, aperture=None):
    ref.compatible(a)
    a.compatible(b)
    require(a.spec["backend"] == b.spec["backend"] == "rust", "Expected two native runs")
    require(a.spec["native"] == b.spec["native"] and a.spec["renderer"] == b.spec["renderer"],
            "Different renderer identities")
    modes = (a.settings["experiment"], b.settings["experiment"])
    matched_programs(a, b)
    stamps = lens(aperture, a, frames) if aperture else None
    require({**a.settings, "experiment": modes[1]} == b.settings, "Different ray or filter settings")
    guides.check(a, {i: paired(a, b, i)[0]["cut"] for i in frames})
    rows = []
    for i in frames:
        reference, src = paired(ref, a, i)
        _, dst = paired(a, b, i)
        require("temporal" in dst["gpu"] and "temporal" not in src["gpu"], "Missing filter metrics")
        neighbours = [j for j in (i-1, i+1) if guides.cuts.get(j) == guides.cuts[i]]
        if not neighbours:
            continue
        masks = [guides.load(i, j)[1] for j in neighbours]
        row = dict(index=i, guides=neighbours, coverage=dst["gpu"]["temporal"]["coverage"], regions={})
        pictures = ref.pixels(reference), a.pixels(src), b.pixels(dst)
        checks = list(regions(*masks))
        if stamps is not None:
            require(src["gpu"]["distribution"] == dst["gpu"]["distribution"],
                    "Changed sample allocation between spatial and temporal frames")
            labels = mask(aperture, i, stamps[i], a.shape)
            row["mask"] = stamps[i]
            row["images"] = [t["png"]["sha256"] for t in (reference, src, dst)]
            checks.extend(optical_regions(labels))
        for key, keep in checks:
            result = samples(*pictures, keep)
            if result:
                row["regions"][key] = result
        rows.append(row)
        print(f"F{i}   {row['coverage']*100:.2f}% history", flush=True)
    require(rows, "No available rigid pairs")
    return dict(schema="rg-temporal-adjustment/1", reference=ref.id, base=a.id, filtered=b.id,
                source=ref.spec["input"], guides=guides.info["exe"], rows=rows, summary=summary(rows))


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Job)
    parser.add_argument("base", type=Job)
    parser.add_argument("filtered", type=Job)
    parser.add_argument("guides", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--frames", type=select)
    parser.add_argument("--aperture", type=Path)
    args = parser.parse_args()
    cv.setNumThreads(1)
    guides = Guides(args.guides)
    frames = args.frames or sorted(args.base.indices & args.filtered.indices & set(guides.cuts))
    data = evaluate(args.reference, args.base, args.filtered, frames, guides, args.aperture)
    write(args.output, data)
    for k, row in data["summary"].items():
        print(k, row)


if __name__ == "__main__":
    main()
