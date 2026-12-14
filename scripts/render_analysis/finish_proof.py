"""What reaches the camera before and after the image filters?

Use full-film camera windows from check-detail.mjs. Never score a beauty
image against an intervention, or use these cropped runs as film timings.
"""
from argparse import ArgumentParser
from pathlib import Path
from .detail import compare, measure
from .jobs import Job, cv, np, paired, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .metrics import y709
from .room_light import difference


def soften(rgb):
    return cv.GaussianBlur(y709(rgb)*255., (0, 0), 1.5)


def contrast(test, first, repeat):
    """Report each one-change Cycles intervention against its own scramble."""
    absolute = np.abs(soften(test)-soften(first))
    normal = np.abs(soften(first)-soften(repeat))
    return dict(paired=float(absolute.mean()), p99=float(np.percentile(absolute, 99)),
                repeat=float(normal.mean()), repeatP99=float(np.percentile(normal, 99)))


def projected(job, receipt, row):
    x, y, w, h = row["box"]
    crop = job.pixels(receipt)[y:y+h, x:x+w].copy()
    require(crop.shape == (h, w, 3), "Unexpected sensor coverage")
    return crop


def evaluate(root, folder, delivery=False):
    """Verify all control captures, including independently sampled Raw RGB."""
    data, images = measure(folder, folder)
    cfg = data["control"]
    require(data == read(folder/"detail.json") and cfg["samples"] == 512,
            "Raw measurements changed")
    size = {1920: "hd", 3840: "4k"}[cfg["width"]]
    require([r["index"] for r in data["rows"]] == ([14, 41, 56, 91] if size == "hd" else [56, 91]),
            "Expected fixed windows")
    ref = Job(root/f"baseline-{size}"/"blender-01")
    report = dict(schema="rg-finish/1", source=cfg["source"], reference=ref.id, size=size,
                  captures=data, rows=[], kernels=cfg["kernels"], delivery=[])
    if delivery:
        jobs = [Job(root/f"native-{size}"/name) for name in ("rust-01", "rust-production-01")]
        for job, mode in zip(jobs, ("cinematic", "production"), strict=True):
            ref.compatible(job)
            require(job.settings["experiment"] == "default" and job.settings["mode"] == mode and
                    ref.indices == job.indices == set(range(120)), "Expected final films")
        report["delivery"] = [job.id for job in jobs]
    for row, tiles in zip(data["rows"], images, strict=True):
        i = row["index"]
        original, repeat = tiles["original"], tiles["repeat"]
        changes = {key: contrast(tiles[key], original, repeat)
                   for key in ("no-bump", "unblurred", "isotropic") if key in tiles}
        results = dict(index=i, changes=changes, renders={})
        if delivery:
            for job in jobs:
                _, receipt = paired(ref, job, i)
                test = tiles[job.settings["mode"]] = projected(job, receipt, row)
                results["renders"][job.settings["mode"]] = dict(
                    sha256=receipt["png"]["sha256"], **compare(original, repeat, test))
        report["rows"].append(results)
    return report, images


def proof(info, frames, path):
    """Use one pixel per camera sample, even for the 4K excerpts."""
    delivered = bool(info["delivery"])
    small = info["size"] == "hd"
    rows = info["rows"]
    # The numbers and images both cover the entire traced window.
    width = max(r["box"][2] for r in info["captures"]["rows"])
    pitch = width+16
    height = sum(r["box"][3]*2+108 for r in info["captures"]["rows"])
    total = 4*pitch+40
    out = Image.new("RGB", (total, height+179), "#13282d")
    draw = ImageDraw.Draw(out)
    def text(x, y, msg, px=16, strong=False, colour="#ebf3ee"):
        draw.text((x, y), msg, font=font(px, strong), fill=colour)
    title = "Surface detail in the delivered films" if delivered else "How a reflection changes with the finish"
    text(28, 16, title + ("     /     1080p" if small else "     /     4K"), 28, True)
    text(28, 62, "Native pixel scale. The lower images show signed differences after a 1.5 px Gaussian blur. Blue is darker, amber brighter.", 18)
    text(28, 91, "Colour saturates at ±12 display levels. Errors are mean absolute luma differences on the 0 to 255 scale.", 17, False, "#afd1c9")
    y = 145
    for target, row, images in zip(rows, info["captures"]["rows"], frames, strict=True):
        i = row["index"]
        x, v, w, h = row["box"]
        original = images["original"]
        first = soften(original)
        if delivered:
            options = [("original", "Cycles · 512 raw"), ("cycles-96", "Cycles · film"),
                       ("cinematic", "Cinematic · film"), ("production", "Production · film")]
        else:
            contrast_key = ("isotropic", "Cycles · isotropic") if i in (56, 91) else ("unblurred", "Cycles · no glossy filter")
            options = [("original", "Cycles · 512 raw"), ("repeat", "Cycles · second scramble"),
                       contrast_key, ("film-slope-queue", "Rust · 512 raw")]
        for k, (name, title) in enumerate(options):
            a = 28+k*pitch
            text(a, y, (f"F{i}   " if not k else "")+title, 19, True)
            test = images[name]
            out.paste(Image.fromarray(srgb8(test)), (a, y+34))
            if k:
                delta = soften(test)-first
                out.paste(Image.fromarray(difference(delta)), (a, y+38+h))
                text(a, y+47+h*2, f"Error  {np.abs(delta).mean():.3f}    ·    p99  {np.percentile(np.abs(delta),99):.2f}", 16)
            else:
                text(a, y+69+h, f"Frame {i}    /    {w} × {h}", 18, True, "#9cd8cc")
                text(a, y+103+h, f"Top left     ({x}, {v})", 16)
                text(a, y+139+h, "Differences from the image above", 16)
                text(a, y+166+h, "are shown to the right.", 16)
        y += 2*h+108
    out.save(path, compress_level=5)


def verified(root, folder, name, delivery):
    path = root/"checks"/folder
    expected, _ = evaluate(root, path, delivery)
    result = read(path/f"{name}.json")
    chart = path/f"{name}.png"
    require(result == {**expected, "image": checksum(chart)}, "Mismatched surface study")
    return chart, result


def studies(root, source, requested):
    """Match the 512-sample raw controls and, where requested, actual film crops."""
    seen = set()
    for spec in requested:
        folder, delivered = spec["folder"], spec["delivery"]
        label = "delivery" if delivered else "response"
        chart, info = verified(root, folder, label, delivered)
        size = info["size"]
        require(type(delivered) is bool and (size, label) not in seen and info["source"] == source,
                "Invalid finish comparison")
        seen.add((size, label))
        tag = "1080p" if size == "hd" else "4K"
        if delivered:
            yield ("Surface " + tag, "Which details survive in the film?",
                   "Direct crops from the verified PNG frames. Compare the reflected lights and the "
                   "window mullions on the metal. The first column is a separate, unfiltered "
                   "Cycles exposure at 512 samples. Residual Monte Carlo noise affects all the differences.",
                   chart, info)
        else:
            settled, = (r for r in info["rows"] if r["index"] == 91)
            v = settled["changes"]["isotropic"]
            yield ("Brushing " + tag, "How does the direction of brushing affect a reflection?",
                   f"In frame 91, giving the brass the same roughness in every direction changes "
                   f"the reflection by {v['paired']:.2f} levels. Repeating Cycles with independent "
                   f"samples changes it by {v['repeat']:.2f}. All four exposures use 512 samples "
                   "and skip denoising. The Rust column is the slope-map experiment from look development. "
                   "Differences use display luma after a 1.5 px Gaussian blur.", chart, info)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("folder", help="Name under the checks directory")
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--delivery", action="store_true")
    args = parser.parse_args()
    cv.setNumThreads(1)
    folder = args.root/"checks"/args.folder
    results, views = evaluate(args.root, folder, args.delivery)
    name = "delivery" if args.delivery else "response"
    chart = folder/f"{name}.png"
    proof(results, views, chart)
    write(folder/f"{name}.json", dict(**results, image=checksum(chart)))
    print("Verified", results["size"], len(results["rows"]), "windows", chart)


if __name__ == "__main__":
    main()
