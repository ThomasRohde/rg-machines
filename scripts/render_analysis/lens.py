"""Separate changes in the solar path through a marble on two independent films.

The private lens-lab build only adds GPU programs.  Use the shipping film
program as a paired, fixed sample control.  No OIDN, adaptation, composite,
temporal pass or exposure adjustment is applied to any of these estimates.
"""
import argparse
from pathlib import Path
import numpy as np

from .blender_impact import identity as impact
from .display_check import processor
from .focus import paired_studies
from .glints import LUMA
from .jobs import Job, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .moving_windows import SIDE, checked, checked_windows, measure

PROGRAMS = ("film", "connect", "primary", "diffuse", "coated", "central", "surface", "bounded", "shadow")
CASES = {"bell": ("inputs-11s", "native-4k/rust-01"), "room": ("cover-room4k", "room-4k/rust-01")}
DETAILS = (14, 24, 26, 34, 43, 579, 583)
SAMPLES = 1024


def references(root, case):
    if case == "room":
        _, _, (ref, info, rows, images), _ = paired_studies(root)
        group, = info["series"]
        yield ref, group, rows, images
    else:
        for ref, info, rows, images in [checked(root), checked_windows(root, root/"checks"/"impact-4k", impact)]:
            for g in info["series"]:
                if g["title"] in ("Sun on glass", "Rail contact", "Glass in the turn", "Marble at impact"):
                    selected = [r for r in rows if g["first"] <= r["frame"] <= g["last"]]
                    yield ref, g, selected, images[g["title"]]


def plan_windows(rows):
    boxes = {}
    for r in rows:
        f, box = r["frame"], r["box"]
        x, y, w, h = box
        require(f >= 0 and w == h == SIDE and 0 <= x <= 3840-w and 0 <= y <= 2160-h
                and boxes.setdefault(f, box) == box, "Unpaired sensor rectangle")
    return [[f, *boxes[f]] for f in sorted(boxes)]


def prepare(root, case):
    origin, job = CASES[case]
    path = root/"checks"/origin
    movie = Job(root/job)
    series = sorted(references(root, case), key=lambda r: r[1]["first"])
    rows = []
    for ref, g, records, images in series:
        ref.compatible(movie)
        require(len(images) == g["last"]-g["first"]+1 and g["samples"] >= 2048, "Short lens series")
        rows.extend(records)
    windows = plan_windows(rows)
    require(len(windows) == (32 if case == "bell" else 6), "Incomplete lens study")
    plan = dict(scene=checksum(path/"job.json"), motion=checksum(path/"job.f32"),
                windows=windows, samples=SAMPLES)
    return root/"checks"/"lens-lab"/case, movie, plan, series


def sensor(path, digest):
    require(path.stat().st_size == SIDE*SIDE*12 and checksum(path) == digest, "Changed raw sensor field")
    pixels = np.fromfile(path, dtype="<f4").reshape((SIDE, SIDE, 3))
    require(np.isfinite(pixels).all(), "Invalid raw sensor radiance")
    return pixels


def readout(folder, movie, plan):
    capture = read(folder/"capture.json")
    items = capture["captures"]
    stats = read(movie.path/"summary.json")["stats"]["readyEvent"]["startup"]
    require(read(folder/"plan.json") == plan and capture["plan"] == checksum(folder/"plan.json")
            and capture["schema"] == "rg-lens-sensor/1" and capture["seed"] == 41
            and capture["device"]["uuid"] == movie.spec["native"]["uuid"]
            and capture["triangles"] > 0 and len(capture["programs"]) == 64
            and tuple(r["name"] for r in items) == PROGRAMS
            and items[0]["transport"] == stats["transportSha256"]
            and len({r["transport"] for r in items}) == len(items), "Unexpected lens program or scene")
    data = {}
    for r in items:
        name = r["name"]
        require(r["stem"] == ("footprint_facing_hard_queue" if name == "film" else "lens_"+name)
                and len(r["transport"]) == 64 and len(r["fields"]) == len(plan["windows"]),
                "Missing sensor exposure")
        data[name] = {f: sensor(folder/f"{name}-{f}.f32", digest)
                      for (f, *_), digest in zip(plan["windows"], r["fields"])}
    return capture, data


def mean_y(frames):
    return (frames.astype(np.float64) @ LUMA).mean(axis=(1, 2)).tolist()


def pooled(series, name):
    """Use every measured frame and each adjacent pair once. Never bridge two series."""
    values = np.concatenate([g["scores"][name]["perFrame"] for g in series])
    steps = np.concatenate([g["scores"][name]["perStep"] for g in series])
    return dict(rgbMAE=float(values.mean()), changeMAE=float(steps.mean()),
                frames=len(values), steps=len(steps))


def collect(root):
    cpu, version = processor()
    details, cases, groups = {}, {}, []
    for case in CASES:
        folder, movie, plan, series = prepare(root, case)
        capture, data = readout(folder, movie, plan)
        cases[case] = dict(source=movie.spec["input"], plan=plan, capture=capture)
        for ref, g, rows, images in series:
            frames = list(range(g["first"], g["last"]+1))
            group = dict(case=case, title=g["title"], frames=frames, rows=rows,
                         referenceY=mean_y(images.mean(axis=1, dtype=np.float64)), scores={})
            for name in PROGRAMS:
                raw = np.stack([data[name][f] for f in frames])
                scores, target, result = measure(g["title"], raw, images, cpu)
                group["scores"][name] = dict(scores, meanY=mean_y(raw))
                for i, f in enumerate(frames):
                    if f in DETAILS:
                        panel = details.setdefault(f, dict(reference=target[i]))
                        panel[name] = result[i]
            groups.append(group)
    first, second = [c["capture"] for c in cases.values()]
    require(first["programs"] == second["programs"] and
            [r["transport"] for r in first["captures"]] == [r["transport"] for r in second["captures"]]
            and sorted(details) == list(DETAILS), "Mismatched lab shaders or details")
    return dict(schema="rg-lens-lab/1", ocio=version, cases=cases, groups=groups,
                pooled={name: pooled(groups, name) for name in PROGRAMS}), details


LABELS = ("Cycles reference", "Film program", "Connect at exit", "Direct view", "Through glass",
          "Add gloss", "One root", "Clear segment", "Bound gain", "Solid inlay")


def chart(path, report, details):
    canvas = Image.new("RGB", (1610, 1572), "#102328")
    d = ImageDraw.Draw(canvas)
    ink, sand, faint = "#f4f6ed", "#ffd192", "#aec6c5"

    def label(x, y, s, size=17, tone=ink):
        d.text((x, y), s, font=font(size, size > 19), fill=tone)

    label(26, 17, "Following sunlight through a marble", 34)
    label(26, 73, "Breakfast Bell    /    4K samples at 96 × 96 pixels", 20, faint)
    label(1044, 73, "Across the Room", 20, faint)
    for k, f in enumerate(DETAILS):
        label(254+k*160, 122, f"Frame {f}", 19, sand)
    label(1360, 99, "38 frames  /  33 steps", 19, sand)
    label(1360, 127, "Image       Change", 17, faint)
    for row, (title, name) in enumerate(zip(LABELS, ("reference", *PROGRAMS))):
        y = 172 + row*136
        label(26, y+34, title, 21, sand if row < 2 else ink)
        label(26, y+64, "2–3 raw exposures" if row == 0 else f"{SAMPLES:,} samples", 16, faint)
        for k, f in enumerate(DETAILS):
            rgb = Image.fromarray(srgb8(details[f][name]))
            canvas.paste(rgb.resize((128, 128), Image.Resampling.BICUBIC), (240+k*160, y))
        if row:
            scores = report["pooled"][name]
            for i, key in enumerate(("rgbMAE", "changeMAE")):
                label(1360+i*107, y+47, f"{scores[key]:.2f}", 23, sand if row == 1 else ink)
        else:
            label(1360, y+50, "MAE  /  255 levels", 18, faint)
    label(26, 1532, "All paths use the same scene and shutter. Images show raw light after AgX, before denoising.", 17, faint)
    canvas.save(path)


def evidence(root, sources):
    report, _ = collect(root)
    folder = root/"checks"/"lens-lab"
    path = folder/"light.png"
    require([sources["Breakfast Bell"], sources["Across the Room"]] ==
            [r["source"] for r in report["cases"].values()] and
            read(folder/"analysis.json") == dict(report, image=checksum(path)), "Lens study changed")
    return ("Ray paths", "Where should the renderer connect to the sun?",
            "Each row below Cycles uses 1,024 unfiltered paths per pixel. The first is the film’s main "
            "Cinematic shader. The second explicitly samples sunlight as the ray leaves the glass. "
            "The other rows use a smooth-sphere solution. Start with directly visible wood, add wood "
            "seen through the marble and then its glossy finish. One root keeps one solution. Clear "
            "segment instead keeps all solutions and omits absorption on the shadow segment alone. "
            "Bound gain also caps concentration at 2. Solid inlay further selects one root and rejects "
            "rays that cross an internal band. The last three are biased controls. Look for changes in "
            "the turn at 24 and on the tabletop at 583. Scores cover all five sequences. Lower is "
            "closer to the raw Cycles averages. None of these probes is timed as a delivery.",
            path, report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--prepare", action="store_true")
    args = parser.parse_args()
    if args.prepare:
        for case in CASES:
            folder, _, plan, _ = prepare(args.root, case)
            path = folder/"plan.json"
            if path.exists():
                require(read(path) == plan, "Existing lens plan changed")
            else:
                write(path, plan)
            print(case, len(plan["windows"]), checksum(path))
        return
    folder = args.root/"checks"/"lens-lab"
    report, details = collect(args.root)
    chart(folder/"light.png", report, details)
    write(folder/"analysis.json", dict(report, image=checksum(folder/"light.png")))
    print("program", "pooled", *(g["title"] for g in report["groups"]), sep="  ")
    for name in PROGRAMS:
        values = [report["pooled"][name]]+[g["scores"][name] for g in report["groups"]]
        print(name, *(f"{v['rgbMAE']:.3f}/{v['changeMAE']:.3f}" for v in values), sep="  ")


if __name__ == "__main__":
    main()
