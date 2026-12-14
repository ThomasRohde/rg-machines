"""Audit moving-surface visibility across alternative bounce schedules."""
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from .guide_check import check, compare, read_buffer
from .jobs import read, require, write
from .media import checksum, font

PAIRS = (("footprint-mid", "footprint-unordered", "footprint-regroup"),
         ("footprint-facing", "footprint-hinted", "footprint-regroup"))
LABELS = (("No reorder", "Reorder after hit"), ("Hint before hit", "Both stages"))


def audit_rows(folder, rows, names, width=1920):
    """Match the exact camera draw for each row and require a complete factorial control."""
    keys = ("frame", "samples", "quality", "mode", "y", "rows")
    by_key = {}
    for row in rows:
        key = tuple(row[k] for k in keys)
        group = by_key.setdefault(key, {})
        name = row["kernel"]
        require(name not in group, "Repeated schedule")
        group[name] = row
    require(by_key and all(set(g) == set(names) for g in by_key.values()),
            "Schedules do not cover the same exposures")
    values = []
    for key, group in sorted(by_key.items()):
        def buffers(name):
            return {k: read_buffer(folder, width, group[name], k)
                    for k in ("primary", "axis", "albedo", "normal", "beauty")}
        first = buffers(names[0])
        for name in names:
            r = group[name]
            b = buffers(name)
            vs = {k: compare(first[k], b[k]) for k in first}
            values.append(dict(zip(keys, key), kernel=name, vs=vs, albedo=r["albedo"], normal=r["normal"]))
    return values


def evidence(folder, stage, source):
    control = read(folder/"control.json")
    require(control["source"] == source and control["frames"] == [14, 50] and
            set(control["samples"]) == {"2", "16"} and control["exposure"] == ["full"] and
            set(control["qualities"]) == {"cinematic", "production"}, "Wrong film control")
    names = [name+"-queue" for name in PAIRS[stage]]
    report = check(folder, names)
    data = audit_rows(folder, report["rows"], names)
    require(report["pixelPairs"] == 2*2*2*3*1920*96, "Missing probe samples")
    totals = []
    for name in names:
        rows = [r for r in data if r["kernel"] == name]
        errors = sum(r[k]["count"] for r in rows for k in ("albedo", "normal"))
        require((errors == 0) == (stage == 1 or name == names[0]), "Unexpected primary visibility")
        vs = {k: sum(r["vs"][k]["count"] for r in rows) for k in rows[0]["vs"]}
        require(vs["primary"] == vs["axis"] == 0, "Primary rays changed across schedules")
        totals.append(dict(kernel=name, changed=errors, vs=vs))
    return dict(folder=folder.name, shader=report["shaders"], device=report["gpu"]["uuid"],
                control=names[0], pixelPairs=report["pixelPairs"], totals=totals, data=data)


def collect(root, folders):
    require(len(folders) == 2 and folders[0] != folders[1], "Different builds required")
    source = read(root/"baseline-hd/blender-01/job.json")["spec"]["input"]
    views = [evidence(root/"checks"/name, i, source) for i, name in enumerate(folders)]
    require(views[0]["device"] == views[1]["device"] and views[0]["shader"] != views[1]["shader"],
            "Unexpected GPU or shader identities")
    return dict(schema="rg-bounce-schedule/1", source=source, views=views)


def proof(root, data, path):
    page = Image.new("RGB", (1330, 1112), "#12282b")
    d = ImageDraw.Draw(page)

    def label(x, y, text, size=17, strong=False, color="#eaf4ee"):
        d.text((x, y), text, font=font(size, strong), fill=color)

    label(22, 16, "Can the next ray change the first hit?", 29, True)
    label(22, 63, "Albedo before denoising    /    16 samples    /    354 × 96 native pixels from a 1080p exposure")
    for x, name in zip((22, 193, 571, 949), ("Schedule", "Primary only", "With indirect light", "Absolute error × 5")):
        label(x, 105, name, 18, True)
    y = 144
    for frame, x in [(50, 704), (14, 947)]:
        for i, view in enumerate(data["views"]):
            folder = root/"checks"/view["folder"]
            rows = read(folder/"guides.json")["batches"]
            for name, title in zip(PAIRS[i][1:], LABELS[i]):
                b = next(b for b in rows if b["frame"] == frame and b["quality"] == "cinematic" and
                         b["samples"] == 16 and b["kernel"] == name+"-queue")
                values = [read_buffer(folder, 1920, b, k)[:, x-177:x+177] for k in ("primary", "albedo")]
                a, c = values
                number = compare(a, c)["count"]
                label(22, y+5, f"Frame {frame}", 15, False, "#91cbbd")
                label(22, y+33, title, 16, True)
                label(22, y+64, f"{number:,} changed", 16, False, "#f7ba78" if number else "#91cbbd")
                for col, image in zip((193, 571, 949), (a, c, 5*abs(a-c))):
                    page.paste(Image.fromarray((image.clip(0, 1)*255).round().astype(np.uint8)), (col, y))
                y += 111
        y += 15
    label(22, 1067, "Counts use the unrounded channels in these crops. Each schedule is compared with its own first-hit pass.", 17)
    page.save(path, compress_level=5)


def verify(root, source, folders):
    path = root/"checks"/"reordering.png"
    report = read(path.with_suffix(".json"))
    data = collect(root, folders)
    require(report == dict(**data, image=checksum(path)) and data["source"] == source,
            "Stale ray schedule control")
    change = data["views"][0]["totals"][1]["changed"]
    return ("Ray order", "Does grouping the rays change the moving surface?",
            "Each schedule starts with the same camera rays. Omitting reordering between traversal and "
            f"the hit program changed {change:,} albedo or normal pixels over the two frames, sample "
            "counts and quality modes. Those variants were excluded from timing. The lower two rows "
            "in each group keep that call. Neither changed any guide above 0.00001 on this GPU. "
            "The cause of the earlier divergence is unresolved.", path, report)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("folders", nargs=2)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    args = parser.parse_args()
    data = collect(args.root, args.folders)
    path = args.root/"checks"/"reordering.png"
    proof(args.root, data, path)
    write(path.with_suffix(".json"), dict(**data, image=checksum(path)))
    for view in data["views"]:
        for run in view["totals"]:
            print(run)


if __name__ == "__main__":
    main()
