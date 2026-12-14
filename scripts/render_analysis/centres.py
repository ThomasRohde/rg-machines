"""Audit new 4K samples of transmitted light under two camera paths."""
import argparse
from pathlib import Path
from .blender_centres import box, identity
from .extended import GROUPS
from .jobs import Job, require, select
from .lens import CASES, prepare
from .moving_windows import checked_windows


def disjoint(a, b):
    x, y, w, h = a
    u, v, s, t = b
    return x+w <= u or u+s <= x or y+h <= v or v+t <= y


def inputs(root, case):
    which = "glass" if case == "bell" else "room"
    series = ("baseline" if case == "bell" else "room")+"-4k/blender-01"
    origin = root/"checks"/CASES[case][0]
    folder = root/"checks"/("glass-centres-"+case)
    ref = Job(root/series)
    plan = identity(origin)
    _, movie, training, _ = prepare(root, case)
    ref.compatible(movie)
    require(ref.spec["input"] == plan["source"], "Film differs from crop plan")
    regions = {f: r for f, *r in training["windows"]}
    indices = set()
    for g in plan["series"]:
        cut = ref.receipt(g["first"])["cut"]
        for f in range(g["first"], g["last"]+1):
            r = ref.receipt(f)
            rectangle = box(g, r["projection"])
            require(f not in indices and r["cut"] == cut, "Duplicate or cut in a single run")
            require(f not in regions or disjoint(regions[f], rectangle), "Window used for selection")
            indices.add(f)
    require(len(indices) == (7 if case == "bell" else 38) and indices.issubset(select(GROUPS[which])),
            "Incomplete frame selection")
    return origin, folder, series, indices


def verified(root, case):
    origin, folder, series, indices = inputs(root, case)
    ref, info, rows, images = checked_windows(root, folder, identity, origin=origin, series=series)
    require(len(rows) == 3*len(indices) and set(t["frame"] for t in rows) == indices,
            "Missing secondary references")
    for g in info["series"]:
        name = g["title"]
        subset = [r for r in rows if g["first"] <= r["frame"] <= g["last"]]
        yield ref, g, subset, images[name]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--plan", action="store_true")
    args = parser.parse_args()
    for case in CASES:
        if args.plan:
            origin, _, _, indices = inputs(args.root, case)
            print(case, len(indices), "unused areas", identity(origin)["series"])
        else:
            for _, g, rows, _ in verified(args.root, case):
                print(g["title"], len(rows), "exposures", g["samples"], "samples")


if __name__ == "__main__":
    main()
