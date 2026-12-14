"""Light on the table during the last domino shot in Across the Room."""
import argparse
from pathlib import Path
import numpy as np

from .blender_focus import identity
from .display_check import processor
from .glints import LUMA
from .jobs import Job, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .moving_windows import SIDE, checked_windows, grade, measure, pixels

PATHS = ("room-4k/blender-01", "room-4k/rust-01", "room-4k/rust-production-01")


def paired_studies(root):
    folder, source = root/"checks"/"focus-4k", root/"checks"/"cover-room4k"
    captures = []
    for caster, path in [(True, folder), (False, folder/"without")]:
        ref, info, rows, images = checked_windows(
            root, path, lambda p: identity(p, caster), origin=source, series=PATHS[0])
        title, = images
        captures.append((ref, info, rows, images[title]))
    yes, no = captures
    windows = [[row["frame"], *row["box"]] for row in yes[2] if row["variant"] == 78]
    require([(r["frame"], r["box"], r["seed"]) for r in yes[2]] ==
            [(r["frame"], r["box"], r["seed"]) for r in no[2]] and len(windows) == 6,
            "Unmatched light pairs")
    plan = dict(seed=read(source/"job.json")["seed"], windows=windows)
    return folder, plan, yes, no


def profile(on, off, test, base):
    require(on.shape == off.shape and on.ndim == 5 and on.shape[0] == len(test)
            and on[:, 0].shape == test.shape == base.shape and on.shape[1] >= 2
            and all(np.isfinite(x).all() for x in (on, off, test, base)), "Light pairs changed")
    # Use a signed difference for both measurements. Suppression of the
    # matching continuation term can lower some recorded values.
    delta = (on.astype(np.float64)-off) @ LUMA
    control = delta.mean(axis=1)
    estimate = (test.astype(np.float64)-base) @ LUMA
    residual = estimate - control
    norms = float(np.linalg.norm(control)*np.linalg.norm(estimate))
    variation = float(np.mean(delta.var(axis=1, ddof=1))/on.shape[1])
    return dict(casterY=control.mean(axis=(1, 2)).tolist(),
                solverY=estimate.mean(axis=(1, 2)).tolist(),
                bySeed=delta.mean(axis=(0, 2, 3)).tolist(),
                observedRMSE=float(np.sqrt(np.mean(residual**2))),
                withoutRMSE=float(np.sqrt(np.mean(control**2))),
                referenceRMSNoise=float(np.sqrt(variation)),
                cosine=float(np.sum(control*estimate)/norms) if norms > 0 else None)


def readout(folder, plan, device):
    manifest = read(folder/"native.json")
    require(manifest["schema"] == "rg-focused-sun/1" and manifest["device"]["uuid"] == device and
            manifest["samples"] == 2048 and manifest["windows"] == plan["windows"] and
            manifest["seed"] == plan["seed"] and read(folder/"windows.json") == plan,
            "Unexpected native focus probe")
    hashes = {}
    raw = []
    for lens in (1, 0):
        group = []
        for f, x, y, w, h in plan["windows"]:
            require(w == h == SIDE and 0 <= x <= 3840-w and 0 <= y <= 2160-h, "Outside sensor")
            path = folder / f"{f}-{lens}.f32"
            require(path.stat().st_size == w*h*12, "Invalid native window")
            hashes[path.name] = checksum(path)
            a = np.fromfile(path, dtype="<f4").reshape((h, w, 3))
            require(np.isfinite(a).all(), "Invalid native radiance")
            group.append(a)
        raw.append(np.stack(group))
    return dict(manifest=manifest, sha256=hashes), raw


def collect(root):
    folder, plan, yes, no = paired_studies(root)
    ref, info, rows, on = yes
    off = no[-1]
    group, = info["series"]
    frames = [k[0] for k in plan["windows"]]
    jobs = [Job(root/p) for p in PATHS]
    native, (test, base) = readout(folder, plan, jobs[1].spec["native"]["uuid"])
    cpu, version = processor()
    images = [grade(cpu, on.mean(axis=1)), grade(cpu, off.mean(axis=1))]
    actual = []
    for j in jobs:
        frameset, hashes = pixels(ref, j, group, frames)
        scores, _, result = measure(group["title"], frameset, on, cpu)
        actual.append(dict(sha256=hashes, scores=scores))
        images.append(result)
    images += [grade(cpu, base), grade(cpu, test)]
    return dict(schema="rg-wood-focus/1", ocio=version, native=native, frames=frames,
                captures=rows, without=no[2], recipe=info, films=actual,
                effect=profile(on, off, test, base)), images


def chart(path, report, images):
    img = Image.new("RGB", (1488, 1196), "#102328")
    d = ImageDraw.Draw(img)
    ink, sand, faint = "#f4f6ed", "#ffd192", "#aec6c5"

    def label(x, y, s, size=17, tone=ink):
        d.text((x, y), s, font=font(size, size > 19), fill=tone)

    label(26, 17, "Sunlight through the moving glass", 34)
    label(26, 72, "Across the Room    /    96 × 96 pixels from the 4K camera    /    matched shutter and focus", 20, faint)
    for k, f in enumerate(report["frames"]):
        label(254+k*204, 124, f"Frame {f}", 20, sand)
    for row, (title, line) in enumerate((
        ("Cycles", "3 × 2,048 samples"), ("Caster off", "Same three seeds"),
        ("Cycles film", "96 sample cap"), ("Cinematic film", "192 sample cap"),
        ("Production film", "40 sample cap"), ("Solver off", "Raw control · 2,048"),
        ("Solver on", "Raw control · 2,048"))):
        # Use a consistent size (136 px square) and leave space to read
        # the narrow streak on both sides of each material boundary.
        y = 166+row*144
        label(26, y+37, title, 21, sand if row in (0, 1, 5, 6) else ink)
        label(26, y+71, line, 16, faint)
        for k, a in enumerate(images[row]):
            rgb = Image.fromarray(srgb8(a)).resize((136, 136), Image.Resampling.BICUBIC)
            img.paste(rgb, (240+k*204, y))
    img.save(path)


def evidence(root, source):
    folder = root/"checks"/"focus-4k"
    report, _ = collect(root)
    path = folder/"focus.png"
    require(source == report["recipe"]["source"] and
            read(folder/"analysis.json") == dict(report, image=checksum(path)), "Focus study changed")
    effect = report["effect"]
    rms0, rms1 = effect["withoutRMSE"], effect["observedRMSE"]
    return ("Glass and wood", "Does the rolling marble focus light on the table?",
            "The top two rows use three raw Cycles exposures each. Only the glass caster flag changes. "
            "The next three rows show the delivered films. The last two switch the analytic sun solver "
            "off and on in a separate Rust research kernel, keeping the sphere in the ray tracer. "
            "The difference between the two Cycles rows provides a target. The solver changes the "
            f"RMS error in this effect from {rms0:.5f} to {rms1:.5f} in linear luminance. "
            f"Reference noise is estimated at {effect['referenceRMSNoise']:.5f} RMS. "
            "Six windows on one part of the table leave the performance on other receivers open.",
            path, report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--prepare", action="store_true")
    args = parser.parse_args()
    folder, plan, _, _ = paired_studies(args.root)
    if args.prepare:
        write(folder/"windows.json", plan)
        print("Verified 36 independent Cycles exposures", plan)
        return
    report, plates = collect(args.root)
    chart(folder/"focus.png", report, plates)
    write(folder/"analysis.json", dict(report, image=checksum(folder/"focus.png")))
    print("Paired caster / solver response", report["effect"])
    print("Display MAE", [film["scores"]["rgbMAE"] for film in report["films"]])


if __name__ == "__main__":
    main()
