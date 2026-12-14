"""Cross-check concentrated and uniform estimates of the solar reflection."""
from argparse import ArgumentParser
from pathlib import Path

from .jobs import cv, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .moving_windows import analyze
from .report_jobs import record, result
from .solar_closure import control

BUDGETS = (512, 2048, 4096, 16384, 65536)


def closure(data):
    for row in data["records"]:
        count, stats = row["selection"]["pixels"], row["focus"]
        require(stats["pixels"] == count and stats["cameraSamples"] == count*160 and
                0 <= stats["focused"] <= count and 0 <= row["groupError"] <= 5e-5,
                "Invalid equal-budget concentrated sum")
        if row["frame"] == 14:
            require(0 < stats["focused"] < count, "Did not exercise both reflection lists")


def check(root):
    paths = [f"swift-footprint-depth-hard-solar{n}-queue-8-quick-roll-dc/rust-production-01"
             for n in BUDGETS]
    doc, pictures = analyze(root, "trials", paths)
    require(len(doc["views"]) == 1 and doc["views"][0]["title"] == "Sun on glass" and
            doc["views"][0]["frames"] == list(range(10, 21)), "Incomplete disc track")
    paired = control(root/"checks"/"inputs-13d", doc["raw"]["source"])
    closure(paired["control"])
    reference, schedules, measurements = None, [], []
    for path, cap in zip(paths, BUDGETS, strict=True):
        job, run, sample = result(root/path)
        values = record(job, run, sample)
        current = values["stages"]["solar"]
        start = values["startup"]["startup"]
        require(job.spec["native"]["shader"] == paired["control"]["programs"] and
                start["transportSha256"] == paired["control"]["records"][0]["transport"]
                and sample["summary"]["stats"]["order"] == list(range(10, 21))
                and not start["temporal"] and current["limit"] == cap and current["selected"] > 0
                and job.settings["samples"] == 32 and job.settings["mode"] == "production"
                and job.settings["experiment"] == f"footprint-depth-hard-solar{cap}-queue",
                "Changed optical treatment")
        identity = (job.spec["native"], job.spec["renderer"], {**job.settings, "experiment": None},
                    [t["gpu"]["distribution"] for t in sample["times"]],
                    [t["gpu"]["solar"]["pixels"] for t in sample["times"]])
        if reference is None:
            reference = identity
        require(reference == identity, "Changed sampler, primary allocation or renderer")
        if cap > 2048:
            schedules.append([t["gpu"]["solar"]["focused"] for t in sample["times"]])
        measurements.append(dict(cap=cap, mean=values["mean"], **current))
    require(len(schedules) == 3 and sum(schedules[0]) > 0 and
            all(s == schedules[0] for s in schedules[1:]), "Inconsistent pilot decision")
    return dict(schema="rg-disc-test/1", measurements=measurements, concentrated=schedules[0],
                paired=paired, observations=doc), pictures[0]


def draw(data, images, path):
    group = data["observations"]["views"][0]
    page = Image.new("RGB", (1596, 1196), "#112629")
    d = ImageDraw.Draw(page)
    pale, white, mint, amber = "#b2cbcb", "#f3f5ec", "#7ee1ce", "#ffcb81"

    def label(x, y, msg, size=17, fill=white, bold=False, anchor="la"):
        d.text((x, y), msg, font=font(size, bold), fill=fill, anchor=anchor)

    label(22, 14, "Can extra camera rays follow the reflected sun?", 30, white, True)
    label(22, 61, "Native 4K     /     96 × 96 pixels per tile     /     successive frames at 24 fps     /     shared AgX grade from scene-linear values", 18, pale)
    centers = [218+103*i for i in range(len(group["frames"]))]
    for x, f in zip(centers, group["frames"], strict=True):
        label(x+48, 101, str(f), 17, pale, True, "ma")
    for x, title in ((1432, "Error"), (1528, "Change")):
        label(x, 101, title, 17, mint, True, "ma")
    titles = ["Raw Cycles", "Cycles · 96", *(f"{n:,} rays" for n in BUDGETS)]
    for i, series in enumerate(images):
        y = 131+i*98
        label(22, y+21, titles[i], 20, mint if i == 0 else white, True)
        label(22, y+52, ("12,288 samples" if i == 0 else "Denoised" if i == 1 else
                        "Uniform" if i < 4 else "Concentrated"), 16, pale)
        for x, image in zip(centers, series, strict=True):
            page.paste(Image.fromarray(srgb8(image)), (x,y))
        for x,key in ((1432, "rgbMAE"), (1528, "changeMAE")):
            label(x, y+34, f"{group['results'][i-1][key]:.2f}" if i else "ref", 19, amber, False, "ma")
    label(22, 840, "Reflection pass", 20, mint, True)
    fields = ("Rays per pixel", "At cap", "M rays / frame", "Pass time", "Level error", "Change error", "Pixel error")
    for j,key in enumerate(fields):
        label(193+222*j, 881, key, 17, pale, True, "ra")
    for i, (work, point) in enumerate(zip(data["measurements"], group["results"][1:], strict=True)):
        focus = work.get("focus")
        region = point["aperture"]
        row = [("128 or " if focus else "")+f"{work['cap']:,}",
               "100%" if not focus else f"{100*focus['fraction']:.3f}%",
               f"{work['perFrame']/1e6:.2f}", f"{1000*work['seconds']:.1f} ms",
               *(f"{region[k]:.5f}" for k in ("level", "motion", "pixel"))]
        for j,cell in enumerate(row):
            label(193+222*j, 918+36*i, cell, 19, white, False, "ra")
    label(22, 1114, "Above, errors in RGB levels out of 255 compare the tiles and their changes. Below, errors use linear luminance in the 32-pixel radius aperture.", 17, pale)
    label(22, 1146, "All five tests keep the same 32-path cap. Concentrated estimates discard 32 pilot rays per covered pixel. The totals and timings include them.", 17, pale)
    page.save(path, compress_level=5)


def verify(root, source):
    file = root/"checks"/"solar-disc.png"
    data, _ = check(root)
    require(data["observations"]["raw"]["source"] == source and
            read(file.with_suffix(".json")) == dict(data, image=checksum(file)), "Stale reflection study")
    return ("Solar budget", "How much light does the streak carry?",
            "At equal sample counts the regrouped sum is checked against the direct estimator before denoising. "
            "For these 11 moving frames, a separate set of camera rays predicts where the mirror direction "
            "approaches the sun. Those pixels receive more attempts to sample the actual rough reflection. "
            "The same set is used for all three concentrated tests. Level and change errors compare the "
            "average brightness and its first difference. Pixel error compares the full pattern.", file, data)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    args = parser.parse_args()
    cv.setNumThreads(1)
    data, pictures = check(args.root)
    out = args.root/"checks"/"solar-disc.png"
    draw(data, pictures, out)
    write(out.with_suffix(".json"), dict(data, image=checksum(out)))
    for work, row in zip(data["measurements"], data["observations"]["views"][0]["results"][1:], strict=True):
        r = row["aperture"]
        print(work["cap"], "time", round(work["seconds"], 4), "Y errors", r["level"], r["motion"], r["pixel"])


if __name__ == "__main__":
    main()
