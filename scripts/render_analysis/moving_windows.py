"""Paired tests against independent full-precision 4K motion exposures.

The image score uses the same Rec.1886 AgX transform on all cropped EXRs.
A separate diagnostic estimates *linear* mean-square error, correcting for
the observed Monte Carlo variance of the reference mean. Never estimate
noise by looking at variation across time or across pixels on a texture.
"""
from argparse import ArgumentParser
import math
from pathlib import Path
import numpy as np

from .display_check import processor
from .glints import LUMA
from .jobs import Job, cv, paired, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .window_plan import WIDTH, HEIGHT, HALF, box, identity, scramble

SIDE = HALF*2
NAMES = ("Cycles · 96", "Cinematic", "Production")
MODELS = ("baseline-4k/blender-01", "native-4k/rust-01", "native-4k/rust-production-01")


def checked(root):
    return checked_windows(root, root/"checks"/"windows-4k", identity)


def checked_windows(root, folder, recipe, *, origin=None, series=MODELS[0]):
    info = read(folder/"study.json")
    origin = origin or root/"checks"/"inputs-11s"
    reference = Job(root/series)
    build = reference.spec["blender"]
    require(reference.spec["input"] == read(origin/"control.json")["source"] == info["source"] and
            info == dict(recipe(origin), build=build["build"], version=build["version"],
                         device=build["name"]) and build["device"] == "OPTIX" and
            all(reference.settings[k] == info[k] for k in ("rate", "width", "height", "shutter", "exposure"))
            and reference.settings["samples"] == 96, "Unexpected 4K moving-window control")
    seed = read(origin/"job.json")["seed"]
    rows = read(folder/"exposures.json")
    digest = checksum(folder/"study.json")
    require([(r["frame"], r["variant"]) for r in rows] == [
        (f, i) for g in info["series"] for f in range(g["first"], g["last"]+1) for i in g["seeds"]],
        "Missing exposure or inconsistent order")
    pairs = {}
    for g in info["series"]:
        observations = []
        cut = reference.receipt(g["first"])["cut"]
        for f in range(g["first"], g["last"]+1):
            r = reference.receipt(f)
            rectangle = box(g, r["projection"])
            window = []
            for t in (t for t in rows if t["frame"] == f):
                i = t["variant"]
                path = folder/f"{f:03}-{i:02}.exr"
                require(t == read(path.with_suffix(".json")) and t["study"] == digest
                        and t["samples"] == g["samples"] and math.isfinite(t["seconds"]) and t["seconds"] > 0
                        and t["seed"] == scramble(seed, i) and t["box"] == rectangle
                        and t["cut"] == cut == r["cut"] and abs(t["time"]-r["time"]) < 1e-10
                        and checksum(path) == t["sha256"], "Changed 4K moving exposure")
                rgb = cv.imread(str(path), cv.IMREAD_UNCHANGED)
                require(rgb is not None and rgb.shape == (SIDE, SIDE, 3) and rgb.dtype == np.float32
                        and np.isfinite(rgb).all(), "Bad 4K motion window")
                window.append(cv.cvtColor(rgb, cv.COLOR_BGR2RGB))
            observations.append(np.stack(window))
        pairs[g["title"]] = np.stack(observations)
    return reference, info, rows, pairs


def corrected_mse(test, runs):
    """Runs have shape [frame, seed, ...]. Return signed estimates as measured."""
    require(runs.ndim >= 2 and runs.shape[1] > 1 and len(test) > 0
            and test.shape == runs[:, 0].shape and np.isfinite(test).all()
            and np.isfinite(runs).all(), "Invalid independent samples")
    mean = runs.mean(axis=1, dtype=np.float64)
    measured = float(np.mean((test-mean)**2))
    variance = float(runs.var(axis=1, dtype=np.float64, ddof=1).mean()/runs.shape[1])
    return dict(observed=measured, varianceOfMean=variance, corrected=measured-variance)


def sun(test, mean):
    y, x = np.indices((SIDE, SIDE))
    mask = (x-HALF+12)**2+(y-HALF+4)**2 < 32**2
    t, r = test[:, mask], mean[:, mask]
    a, b = t.mean(axis=1), r.mean(axis=1)
    return dict(pixels=int(mask.sum()), signal=a.tolist(), target=b.tolist(),
                level=float(np.abs(a-b).mean()), bias=float((a-b).mean()),
                motion=float(np.abs(np.diff(a-b)).mean()),
                pixel=float(np.abs(t-r).mean()), peak=t.max(axis=1).tolist(),
                bright=(t > 1).sum(axis=1).tolist())


def grade(cpu, rgb):
    display = rgb.astype(np.float32, order="C", copy=True)
    require(np.isfinite(display).all() and display.shape[-1] == 3, "Invalid radiance")
    cpu.applyRGB(display.reshape(-1, 3))
    return np.clip(display, 0, 1)


def measure(name, frames, runs, cpu):
    require(frames.shape == runs[:, 0].shape and len(frames) >= 2,
            "At least two matching windows required")
    mean = runs.mean(axis=1, dtype=np.float64)
    luminance, targets = frames @ LUMA, runs @ LUMA
    target, test = grade(cpu, mean), grade(cpu, frames)
    diff = (test.astype(np.float64)-target)*255
    change = np.diff(diff, axis=0)
    # Paired first differences preserve the covariance across frame times.
    report = dict(rgbMAE=float(np.abs(diff).mean()), changeMAE=float(np.abs(change).mean()),
                  signedY=float((diff @ LUMA).mean()), p99=float(np.percentile(np.abs(diff), 99)),
                  perFrame=np.abs(diff).mean(axis=(1, 2, 3)).tolist(),
                  perStep=np.abs(change).mean(axis=(1, 2, 3)).tolist(),
                  yMSE=corrected_mse(luminance, targets),
                  changeYMSE=corrected_mse(np.diff(luminance, axis=0), np.diff(targets, axis=0)))
    if name == "Sun on glass":
        report["aperture"] = sun(luminance, mean @ LUMA)
    return report, target, test


def pixels(reference, job, group, indices):
    crops, hashes = [], []
    for i in indices:
        base, r = paired(reference, job, i)
        first, second = [record["projection"][group["key"]][3:5] for record in (base, r)]
        require(max(abs(a-b)*w for a, b, w in zip(first, second, (WIDTH, HEIGHT))) < .02,
                "Object correspondence failed")
        x, y, w, h = box(group, base["projection"])
        crops.append(job.pixels(r, True)[y:y+h, x:x+w].copy())
        hashes.append(r["exr"]["sha256"])
    return np.stack(crops), hashes


def analyze(root, mode, variants=()):
    reference, info, rows, captures = checked(root)
    cpu, version = processor()
    if mode == "delivery":
        paths, labels = MODELS, NAMES
    elif mode == "trials":
        paths = [MODELS[0], *variants]
        labels = [NAMES[0], *(Path(path).parts[-2] for path in variants)]
    else:
        require(mode == "reference", "Unexpected mode")
        paths, labels = MODELS[:1], NAMES[:1]
    require(len(set(paths)) == len(paths), "Duplicate window study")
    jobs = [Job(root/p) for p in paths]
    for j in jobs:
        reference.compatible(j)
    if mode == "delivery":
        require(all(j.indices == set(range(120)) for j in jobs) and
                [j.settings["mode"] for j in jobs[1:]] == ["cinematic", "production"] and
                all(jobs[1].spec["native"][k] == jobs[2].spec["native"][k]
                    for k in ("binaryHash", "shader", "device", "uuid", "driver", "lookup")), "Unexpected final jobs")
    common = set.intersection(*(j.indices for j in jobs))
    doc = dict(schema="rg-window-analysis/1", mode=mode, raw=info, exposures=rows,
               ocio=version, views=[], ids=[j.id for j in jobs], paths=list(paths))
    pictures = []
    for g in info["series"]:
        indices = sorted(common.intersection(range(g["first"], g["last"]+1)))
        if len(indices) < 2:
            continue
        require(indices == list(range(indices[0], indices[-1]+1)), "Holes in paired motion")
        views = dict(title=g["title"], frames=indices, samples=g["samples"]*len(g["seeds"]), results=[])
        runs = captures[g["title"]][np.array(indices)-g["first"]]
        tests = []
        for j, title in zip(jobs, labels, strict=True):
            crops, hashes = pixels(reference, j, g, indices)
            report, target, rendered = measure(g["title"], crops, runs, cpu)
            tests.append(rendered)
            views["results"].append(dict(name=title, hashes=hashes, **report))
        doc["views"].append(views)
        pictures.append([target, *tests])
    require(len(doc["views"]) == 6 or (mode == "trials" and doc["views"]), "Missing exposures")
    return doc, pictures


def attach_trials(root, filename, reference, tests):
    """Match the raw-window sweep by job identity, regardless of plotting order."""
    doc = read(root / filename)
    if doc["schema"] == "rg-disc-test/1":
        doc = doc["observations"]
    require(doc["schema"] == "rg-window-analysis/1" and doc["mode"] == "trials"
            and doc["paths"][0] == MODELS[0] and doc["ids"][0] == reference
            and len(doc["paths"]) == len(tests) + 1 and
            set(doc["paths"][1:]) == {t["job"] for t in tests}, "Mismatched window series")
    fresh, _ = analyze(root, "trials", doc["paths"][1:])
    require(fresh == doc, "Stale window error measurements")
    for test in tests:
        i = doc["paths"].index(test["job"])
        require(doc["ids"][i] == test["id"], "Different job in window table")
        test["windows"] = []
        for view in doc["views"]:
            require(set(view["frames"]) <= set(test["order"]), "Window outside measured schedule")
            meta = {key: view[key] for key in ("title", "frames", "samples")}
            test["windows"].append(dict(**meta, baseline=view["results"][0], trial=view["results"][i]))


def plate(doc, pictures, index, path):
    groups = list(range(index*3, index*3+3))
    step, left = 103, 199
    pitch = 98*len(pictures[0])+75
    page = Image.new("RGB", (1576, 174+3*pitch), "#112629")
    d = ImageDraw.Draw(page)
    white, pale, mint, amber = "#f3f5ec", "#b2cbcb", "#7ee1ce", "#ffcb81"

    def label(x, y, msg, n=17, colour=white, bold=False, anchor="la"):
        d.text((x, y), msg, font=font(n, bold), fill=colour, anchor=anchor)

    title = "The rolling marble and the first fall" if not index else "The pivot, knob and wooden foot"
    label(22, 14, title, 30, white, True)
    label(22, 60, "Native 4K samples    /    96 × 96 pixels per square    /    successive frames at 24 fps    /    same AgX grade from scene-linear values", 18, pale)
    for n, k in enumerate(groups):
        block, series = doc["views"][k], pictures[k]
        top = 104+n*pitch
        label(22, top-3, block["title"], 20, mint, True)
        for i, f in enumerate(block["frames"]):
            label(left+step*i+48, top, str(f), 17, pale, True, "ma")
        label(1404, top, "Error", 17, mint, True, "ma")
        label(1502, top, "Change", 17, mint, True, "ma")
        for j, samples in enumerate(series):
            y = top+31+98*j
            if j:
                row = block["results"][j-1]
                label(22, y+34, row["name"], 19, white, True)
                label(1404, y+34, f"{row['rgbMAE']:.2f}", 20, amber, False, "ma")
                label(1502, y+34, f"{row['changeMAE']:.2f}", 20, amber, False, "ma")
            else:
                label(22, y+20, "Raw Cycles", 19, mint, True)
                label(22, y+53, f"{block['samples']:,} samples", 16, pale)
                for x in (1404, 1502):
                    label(x, y+34, "ref", 17, pale, False, "ma")
            for i, sample in enumerate(samples):
                page.paste(Image.fromarray(srgb8(sample)), (left+step*i, y))
    y = 93+3*pitch
    label(22, y, "Error is mean absolute RGB deviation in display levels out of 255. Change measures how much the frame-to-frame difference differs from the reference.", 17, pale)
    label(22, y+32, "The camera windows follow the projected machine parts with fixed offsets. The raw reference uses multiple scrambles without denoising.", 17, pale)
    page.save(path, compress_level=5)


def verify(root, source):
    folder = root/"checks"/"windows-4k"
    paths = [folder/f"delivery-{i}.png" for i in range(2)]
    doc, _ = analyze(root, "delivery")
    captured = read(folder/"delivery.json")
    require(doc["raw"]["source"] == source and captured == dict(doc, images=[checksum(p) for p in paths]),
            "Stale moving-window analysis")
    for i, path in enumerate(paths):
        title = ("Moving glass and ivory in native 4K" if i == 0 else
                 "What changes when the camera settles?")
        caption = ("Each row uses the same camera rays in distribution. Independent 4,096-sample "
                   "Cycles exposures are averaged in linear light for the glint. All other references "
                   "use two 2,048-sample exposures. These small regions follow projected origins with "
                   "fixed screen offsets. They are sensitive to noise, blur and changing shading. "
                   "Errors include the residual sampling noise in the reference.")
        yield ("Glass · 4K" if i == 0 else "Details · 4K", title, caption, path,
               captured if i == 0 else dict(ids=doc["ids"], views=doc["views"][3:]))


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("reference", "delivery", "trials"))
    parser.add_argument("jobs", nargs="*")
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    require((args.mode == "trials" and args.jobs and args.output) or
            (args.mode != "trials" and not args.jobs and not args.output), "Supply job paths and --output for trials only")
    cv.setNumThreads(1)
    doc, pictures = analyze(args.root, args.mode, args.jobs)
    folder = args.root/"checks"/"windows-4k"
    if args.mode != "trials":
        prints = [folder/f"{args.mode}-{i}.png" for i in range(2)]
        for i, path in enumerate(prints):
            plate(doc, pictures, i, path)
        doc["images"] = [checksum(p) for p in prints]
    write(args.output or folder/(args.mode+".json"), doc)
    for g in doc["views"]:
        print(g["title"], g["frames"])
        for t in g["results"]:
            print(t["name"], f"error {t['rgbMAE']:.3f}, change {t['changeMAE']:.3f}",
                  f"signed MSE {t['yMSE']['corrected']:.5g}, change {t['changeYMSE']['corrected']:.5g}")
            if "aperture" in t:
                print("    Aperture", *(k+"="+str(round(t["aperture"][k], 5))
                      for k in ("level", "motion", "pixel", "bias")))


if __name__ == "__main__":
    main()
