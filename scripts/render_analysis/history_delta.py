"""What did the GPU neighbour filter actually change on screen?

Use an independently rasterized, per-exposure CPU mask. Restrict protected
regions to their eroded interiors to avoid disagreements at visibility ties.
This test deliberately compares two native jobs with identical ray transport.
"""
from argparse import ArgumentParser
from pathlib import Path
from .jobs import Job, cv, np, paired, require, select, write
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


def evaluate(ref, a, b, frames, guides):
    ref.compatible(a)
    a.compatible(b)
    require(a.spec["backend"] == b.spec["backend"] == "rust", "Expected two native runs")
    require(a.spec["native"] == b.spec["native"] and a.spec["renderer"] == b.spec["renderer"],
            "Different renderer identities")
    modes = (a.settings["experiment"], b.settings["experiment"])
    require(modes in (("spread", "temporal"), ("pigment-priority", "pigment-temporal"),
                      ("quick-queue", "quick-temporal"), ("studio-queue", "studio-temporal")),
            "Choose unfiltered and filtered versions of the same shader")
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
        for key, keep in regions(*masks):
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
    args = parser.parse_args()
    cv.setNumThreads(1)
    guides = Guides(args.guides)
    frames = args.frames or sorted(args.base.indices & args.filtered.indices & set(guides.cuts))
    data = evaluate(args.reference, args.base, args.filtered, frames, guides)
    write(args.output, data)
    for k, row in data["summary"].items():
        print(k, row)


if __name__ == "__main__":
    main()
