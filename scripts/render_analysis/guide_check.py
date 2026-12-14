"""Did bouncing a path change the albedo or normals of other primary rays?"""
import argparse
import re
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from .jobs import read, write, require
from .media import font


def read_buffer(path, width, row, key):
    prefix = row['prefix']
    require(re.fullmatch(r"[a-z0-9-]+", prefix), "Invalid buffer name")
    name = f"{prefix}-{key}.f32"
    if (path/name).is_file():
        array = np.fromfile(path/name, dtype="<f4")
    else:
        from .guide_pack import read_packed
        array = np.frombuffer(read_packed(path, name), dtype="<f4")
    require(np.isfinite(array).all(), "Nonfinite data in guide")
    return array.reshape(row['rows'], width, 3)


def compare(first, second):
    d = abs(first - second)
    return dict(count=int((d.max(axis=2) > 1e-5).sum()),
                mean=float(d.mean(dtype=np.float64)), peak=float(d.max()))


def check(path, names=None):
    spec = read(path / "guides.json")
    require(spec["schema"] == "rg-filter-input/1" and spec["width"] == 1920, "Invalid guide file")
    rows = []
    control = path / "control.json"
    if control.exists():
        c = read(control)
        expected = {(f, k, q, int(n), m) for f in c["frames"] for k in c["kernels"]
                    for q in c["qualities"] for n in c["samples"] for m in c["exposure"]}
        actual = {(b["frame"], b["kernel"], b["quality"], b["samples"], b["mode"])
                  for b in spec["batches"]}
        require(expected == actual and len(actual) == len(spec["batches"]), "Missing exposures")
    for row in spec["batches"]:
        if names and row["kernel"] not in names:
            continue
        require(row["kernel"] not in ('guides', 'optics'),
                "These kernels deliberately follow delta rays in the guide")
        def load(key):
            return read_buffer(path, spec['width'], row, key)
        rows.append(dict(**row, albedo=compare(load("primary"), load("albedo")),
                         normal=compare(load("axis"), load("normal"))))
    require(rows and (not names or set(names) == {x['kernel'] for x in rows}), "Missing experiments")
    return dict(schema="rg-primary-guide-control/1", gpu=spec['device'], shaders=spec["shaders"],
                threshold=1e-5, pixelPairs=sum(spec["width"] * b["rows"] for b in rows),
                rows=rows)


def sheet(path, data, names):
    # Three unscaled views of the same pixels. Keep emission out of the
    # diagnostic so no display transform can hide a silhouette error.
    cases = []
    qualities = sorted({r.get("quality", "") for r in data["rows"]})
    for f, x in [(50, 704), (14, 947)]:
        for name in names:
            for quality in qualities:
                subset = [r for r in data["rows"] if r["mode"] == "full"
                          and r.get("quality", "") == quality and r["kernel"] == name and r["frame"] == f]
                if subset:
                    cases.append((x, max(subset, key=lambda a: a["samples"])))
    if not cases:
        return
    w, h = 354, 96
    page = Image.new("RGB", (192 + 3 * (w + 5), 57 + (h + 6) * len(cases)), "#122b2e")
    d = ImageDraw.Draw(page)
    for k, label in enumerate(["First hit only", "Full path", "Absolute error × 5"]):
        d.text((192 + k * (w + 5), 15), label, font=font(19, True), fill="#f3fdfa")
    for j, (cx, row) in enumerate(cases):
        def read_crop(key):
            return read_buffer(path, 1920, row, key)[:, cx - w // 2:cx + w // 2]
        a, b = read_crop("primary"), read_crop("albedo")
        y = 51 + (h + 6) * j
        d.text((11, y + 13), f"F{row['frame']:03}  ·  {row['kernel']}", font=font(16, True), fill="#f3fdfa")
        d.text((11, y + 44), f"{row['albedo']['count']:,} changed", font=font(15), fill="#b9ddcf")
        if "quality" in row:
            d.text((11, y + 67), f"{row['quality']} · {row['samples']} cap", font=font(13), fill="#a2c6bd")
        for k, v in enumerate([a, b, 5 * abs(a - b)]):
            page.paste(Image.fromarray((v.clip(0, 1) * 255).round().astype("uint8")), (192 + k * (w + 5), y))
    page.save(path / "guide-comparison.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--strict", action="store_true", help="Reject any guide difference above 1e-5")
    parser.add_argument("--only", nargs="+")
    parser.add_argument("--show", nargs="+", default=["default", "ser", "layered", "priority"])
    args = parser.parse_args()
    report = check(args.path, args.only)
    write(args.path / "agreement.json", report)
    sheet(args.path, report, args.show)
    total = Counter()
    for row in report["rows"]:
        total[row["kernel"]] += row["albedo"]["count"] + row["normal"]["count"]
    for name in total:
        print(f"{name:15} {total[name]:10,}")
    require(not args.strict or not sum(total.values()), "Guide divergence")


if __name__ == "__main__":
    main()
