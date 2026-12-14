"""Show what temporal filtering changes on a defocused glass or metal edge."""
from argparse import ArgumentParser
from pathlib import Path

from .controls import plate
from .coverage import mask
from .evidence import adjustments
from .history_delta import expected_mask, optical_regions
from .jobs import Job, cv, np, read, require, write
from .media import Image, ImageDraw, font, srgb8

W, H = 300, 180
ORDER = ("pinhole", "glass", "optical")


def crop(keep, w=W, h=H):
    """Maximise the count, breaking ties towards the affected pixels.
    Half-open bounds include rectangles touching the last row."""
    require(keep.ndim == 2 and 0 < w <= keep.shape[1] and 0 < h <= keep.shape[0]
            and keep.any(), "Expected an occupied region")
    a = cv.integral(keep.astype(np.uint8))
    counts = a[h:, w:]-a[h:, :-w]-a[:-h, w:]+a[:-h, :-w]
    candidates = np.argwhere(counts == counts.max())
    centre = np.argwhere(keep).mean(axis=0)
    offset = candidates + np.array([(h-1)/2, (w-1)/2]) - centre
    y, x = candidates[np.sum(offset**2, axis=1).argmin()]
    return int(x), int(y)


def select_frame(rows, region, used):
    eligible = [r for r in rows if r["index"] not in used and region in r["regions"]]
    require(eligible, "No distinct edge witness")
    row = max(eligible, key=lambda r: (r["regions"][region]["overOne"], -r["index"]))
    return row["index"]


def groups(root, specs, measurements):
    # The same independent output must underlie every heatmap in a row.
    sets = {}
    for spec, result in zip(specs, measurements, strict=True):
        if "aperture" not in spec:
            continue
        base, filtered = (Job(root/spec[key]) for key in ("base", "filtered"))
        which = expected_mask(base.settings["experiment"], filtered.settings["experiment"])
        if which not in ORDER:
            continue
        require(base.id == result["base"] and filtered.id == result["filtered"],
                "Unmatched filter profiles")
        key = (spec["base"], spec["aperture"])
        group = sets.setdefault(key, {})
        require(which not in group, "Duplicate edge protection policy")
        group[which] = filtered, result
    complete = {}
    for (base, folder), variants in sets.items():
        if not all(name in variants for name in ORDER):
            continue
        original = Job(root/base)
        mode = original.settings["mode"]
        require(original.shape == (1080, 1920, 3) and len(original.indices) == 40
                and mode not in complete, "Expected one 40-frame HD experiment per mode")
        complete[mode] = original, root/folder, [variants[k] for k in ORDER]
    require(set(complete) == {"production", "cinematic"}, "Expected both protection trials")
    return complete


def detail(group, region, frame):
    base, folder, variants = group
    rows = [next(r for r in info["rows"] if r["index"] == frame) for _, info in variants]
    stamp = rows[0]["mask"]
    require(all(r["mask"] == stamp for r in rows), "Different exposure masks")
    labels = mask(folder, frame, stamp, base.shape)
    zone = dict(optical_regions(labels))[region]
    spatial = base.pixels(base.receipt(frame))
    maps = []
    for (job, _), row in zip(variants, rows, strict=True):
        delta = np.max(np.abs(job.pixels(job.receipt(frame))-spatial), axis=2)
        stats = row["regions"][region]
        require(zone.sum() == stats["pixels"] and np.count_nonzero(delta[zone]) == stats["changed"]
                and np.count_nonzero(delta[zone] > 1/255) == stats["overOne"],
                "Edge measurements changed")
        maps.append(delta)
    x, y = crop(zone & (maps[0] > 1/255))
    box = np.s_[y:y+H, x:x+W]
    keep = zone[box]
    pic = srgb8(spatial[box])
    highlight = (pic*.46).astype(np.uint8)
    highlight[keep] = [95, 234, 213]
    images = [pic, highlight]
    totals = []
    for m in maps:
        level = m[box]
        # Use the same linear ramp for every pixel comparison.
        codes = np.clip(level*255*255/2+.5, 0, 255).astype(np.uint8)
        heat = cv.applyColorMap(codes, cv.COLORMAP_INFERNO)[:, :, ::-1].copy()
        heat[~keep] = np.round(.23*heat[~keep]+.2*pic[~keep]).astype(np.uint8)
        images.append(heat)
        totals.append(int(np.count_nonzero(level[keep] > 1/255)))
    return dict(frame=frame, mode=base.settings["mode"], region=region, crop=[x,y,W,H],
                pixels=int(keep.sum()), overOne=totals, mask=stamp,
                images=[rows[0]["images"][1], *(r["images"][2] for r in rows)]), images


def draw(path, rows):
    page = Image.new("RGB", (1596, 1164), "#112629")
    d = ImageDraw.Draw(page)
    pale, white, mint, amber = "#b2cbcb", "#f3f5ec", "#7ee1ce", "#ffcb81"

    def label(x, y, msg, n=17, fill=white, bold=False):
        d.text((x, y), msg, font=font(n, bold), fill=fill)

    label(26, 15, "Can the filter see the edge the centre ray missed?", 31, white, True)
    label(26, 63, "HD    /    300 × 180 native pixels per tile    /    two-sided filter    /    same camera paths within each row", 18, pale)
    x = [26+311*i for i in range(5)]
    for left, title in zip(x, ("Spatial · one exposure", "Lens and shutter mask",
                               "Centre ray only", "Guard glass", "Guard both"), strict=True):
        label(left, 107, title, 20, mint, True)
    for i, (row, images) in enumerate(rows):
        top = 148+224*i
        for left, image in zip(x, images, strict=True):
            page.paste(Image.fromarray(image), (left, top))
        y = top+184
        name = "Glass" if row["region"] == "blurGlass" else "Metal"
        label(x[0], y, f"{row['mode'].title()}   ·   {name}   ·   F{row['frame']:03d}", 17, white, True)
        label(x[1], y, f"{row['pixels']:,} edge pixels", 17, pale)
        for left, count in zip(x[2:], row["overOne"], strict=True):
            label(left, y, f"{count:,} changed above 1 / 255", 17, amber if count else mint)
    label(26, 1059, "Change from the spatial image, largest RGB channel", 18, white, True)
    scale = cv.applyColorMap(np.tile(np.arange(256, dtype=np.uint8), (16, 1)), cv.COLORMAP_INFERNO)
    label(539, 1059, "0", 18, white)
    page.paste(Image.fromarray(scale[:, :, ::-1]), (566, 1065))
    label(834, 1059, "2 or more levels out of 255", 18, white)
    label(26, 1104, "Turquoise marks the tested area. The heatmaps dim everything else. Black indicates little or no change. Compare error separately.", 17, pale)
    page.save(path, compress_level=5)


def collect(root, specs, measurements, target):
    cases = groups(root, specs, measurements)
    data = []
    for region in ("blurGlass", "blurMetal"):
        used = set()
        for mode in ("production", "cinematic"):
            group = cases[mode]
            i = select_frame(group[2][0][1]["rows"], region, used)
            used.add(i)
            data.append(detail(group, region, i))
    path = target/"history-edges.png"
    draw(path, data)
    return plate("Blurred edges", "Which edge pixels changed?",
                 "Independent lens and shutter probes saw a finish the centre ray missed. "
                 "For each material, take the Production frame with the most such pixels changing by over one code, "
                 "then the highest-count different frame in Cinematic. Each crop maximises that count under "
                 "the centre-ray policy. See the 40-frame history table for error against Cycles.", path,
                 dict(policies=ORDER, rows=[r for r, _ in data]))


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--plan", type=Path, default=Path("scripts/render_analysis/study.json"))
    args = parser.parse_args()
    cv.setNumThreads(1)
    specs = read(args.plan)["adjustments"]
    item = collect(args.root, specs, adjustments(args.root, specs), args.root/"checks")
    item.pop("image")
    write(args.root/"checks"/"history-edges.json", item)
    print(item["sha256"])


if __name__ == "__main__":
    main()
