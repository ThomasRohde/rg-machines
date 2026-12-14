"""Separate native light transport from sample allocation and reconstruction on the glass."""
from pathlib import Path
import numpy as np

from .blender_impact import identity
from .display_check import processor
from .impact import statistics
from .jobs import Job, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .moving_windows import MODELS, SIDE, checked_windows, grade, measure

FILM = ("footprint-facing-hard-queue", "footprint-depth-hard-sparse-queue")
PROBES = ("closed-queue", "coat-only-queue", "closed-all-queue",
          "panel-all-queue", "panel-mid-queue", "panel-thin-queue")
TARGETS = (24, 26, 43)


def controls(folder, fixture, witness, kernels, windows):
    plan = read(folder / "control.json")
    raw = read(folder / "native.json")
    job = read(folder / "job.json")
    frames = [w[0] for w in windows]
    expected = dict(fixture, preset="cinema-4k", frames=frames, samples=2048, width=3840,
                    height=2160, experiment=kernels[0], denoiser="off")
    require(job == expected and checksum(folder / "job.f32") == plan["poses"] == witness["motion"]
            and plan["source"] == witness["source"] and plan["schema"] == "rg-detail/1"
            and plan["kernels"] == list(kernels) and raw["schema"] == "rg-detail-native/1"
            and raw["smooth"] == "angle" and raw["device"]["name"] == witness["device"]
            and raw["seed"] == plan["seed"] == job["seed"] and raw["samples"] == plan["samples"] == 2048
            and raw["windows"] == plan["windows"] == windows
            and [r["kernel"] for r in raw["renders"]] == list(kernels),
            "Native sensor, geometry or capture plan changed")
    hashes, pixels = {}, {}
    for program in kernels:
        for i in frames:
            path = folder / f"{program}-{i}.f32"
            require(path.stat().st_size == SIDE * SIDE * 12, "Invalid native sensor size")
            values = np.fromfile(path, dtype="<f4").reshape((SIDE, SIDE, 3))
            require(np.isfinite(values).all(), "Nonfinite recording")
            hashes[path.name] = checksum(path)
            pixels[program, i] = values
    return dict(control=plan, native=raw, sha256=hashes), pixels


def compare(cpu, ref, raw):
    avg = ref.mean(axis=0, dtype=np.float64)
    display = grade(cpu, raw)
    stats = statistics(raw[None])
    result = dict(meanY=stats["meanY"][0], excess=stats["excess"][0],
                  rgbMAE=float(np.abs(grade(cpu, avg) - display).mean()) * 255)
    return result, srgb8(display)


def audit(root):
    checks = root / "checks"
    _, recipe, records, images = checked_windows(root, checks / "impact-4k", identity)
    fixture = read(checks / recipe["fixture"] / "job.json")
    windows = [[r["frame"], *r["box"]] for r in records[::3]]
    require([w[0] for w in windows] == [*range(22, 29), *range(39, 46)], "Different impacts")
    a, pixels = controls(checks / "impact-ray", fixture, recipe, FILM, windows)
    b, extra = controls(checks / "impact-contrast", fixture, recipe, PROBES,
                        [w for w in windows if w[0] in TARGETS])
    pixels.update(extra)
    require(a["native"]["programs"] == b["native"]["programs"], "Different research builds")
    for mode, relative in zip(a["native"]["renders"], MODELS[1:], strict=True):
        job = Job(root / relative)
        start = read(job.path / "summary.json")["stats"]["readyEvent"]["startup"]
        require(job.spec["native"]["uuid"] == a["native"]["device"]["uuid"] == b["native"]["device"]["uuid"]
                and start["transportSha256"] == mode["transport"], "Light transport differs from film")
    cpu, version = processor()
    details, paper = [], {}
    for group in recipe["series"]:
        motion = images[group["title"]]
        frames = list(range(group["first"], group["last"] + 1))
        metrics = {}
        for program in FILM:
            samples = np.stack([pixels[program, i] for i in frames])
            scores, _, _ = measure(group["title"], samples, motion, cpu)
            metrics[program] = dict(series=statistics(samples), scores=scores)
        contrasts = {}
        for i, independent in zip(frames, motion, strict=True):
            if i not in TARGETS:
                continue
            observations = {"Raw Cycles": independent.mean(axis=0, dtype=np.float64)}
            observations.update({p: pixels[p, i] for p in (*FILM, *PROBES)})
            contrasts[str(i)] = {}
            for program, raw in observations.items():
                values, paper[program, i] = compare(cpu, independent, raw)
                contrasts[str(i)][program] = values
        details.append(dict(title=group["title"], indices=frames, raw=metrics, probes=contrasts))
    return dict(schema="rg-glass-sensor/1", recipe=recipe, exposures=records, ocio=version,
                modes=a, contrasts=b, details=details), paper

def chart(path, report, pixels):
    rows = {k: v for d in report["details"] for k, v in d["probes"].items()}
    options = [
        ("Raw Cycles", "Cycles average", "3 scrambles per time"),
        (FILM[0], "Cinematic", "Uniform paths, same kernel"),
        (FILM[1], "Production", "Uniform paths, same kernel"),
        (PROBES[0], "Unfiltered lobes", "No indirect widening"),
        (PROBES[1], "Opaque surfaces only", "No widening on the glass"),
        (PROBES[2], "Wide lobe + all lamps", "Sample sun and panels at exit"),
        (PROBES[3], "Wide lobe + panels", "Use continuation for sun"),
        (PROBES[4], "Three-quarter width", "Same panel policy"),
        (PROBES[5], "Half width", "Same panel policy"),
    ]
    sheet = Image.new("RGB", (1484, 1340), "#112528")
    ink, sand, faint, aqua = "#eff6ec", "#ffc589", "#b2ccc7", "#81e4d7"
    draw = ImageDraw.Draw(sheet)

    def label(x, y, msg, size=17, color=ink, bold=False):
        draw.text((x, y), msg, fill=color, font=font(size, bold))

    label(26, 19, "Which paths light the marble?", 35, ink, True)
    label(26, 77, "Native 4K samples    /    96 × 96 pixels    /    2,048 paths per Rust pixel    /    no denoising or reuse", 21, faint)
    for col, i in enumerate(TARGETS):
        label(343 + col*381, 130, f"Frame {i}    /    " + ("Turn" if i < 39 else "Impact"), 22, sand, True)
    for row, (name, title, caption) in enumerate(options):
        y = 174 + row*126
        draw.line((26, y-15, 1458, y-15), fill="#31484b")
        label(26, y+9, title, 21, aqua if row <= 2 else ink, True)
        label(26, y+47, caption, 17, faint)
        for col, i in enumerate(TARGETS):
            x = 343 + col*381
            v = rows[str(i)][name]
            sheet.paste(Image.fromarray(pixels[name, i]), (x, y))
            label(x+113, y+3, f"Mean Y     {v['meanY']:.4f}", 19)
            label(x+113, y+36, f"Excess     {v['excess']:.2f}", 19, faint)
            if row:
                label(x+113, y+69, f"RGB error    {v['rgbMAE']:.2f} / 255", 18, sand)
    sheet.save(path)


def evidence(root, source):
    out = root / "checks/impact-ray"
    report, _ = audit(root)
    path = out / "paths.png"
    require(report["recipe"]["source"] == source and
            read(out / "paths.json") == dict(report, image=checksum(path)), "Stale sensor proof")
    return ("Glass paths", "Can more paths recover the crescent?",
            "Each native mode uses its exact film transport program. This control uses 2,048 uniform "
            "paths per pixel with no extra solar pass, noise reduction or temporal reuse. "
            "The other six rows change how the light spreads after a bounce or which lamps are sampled. "
            "Y is linear luminance. Excess sums Y above one inside a radius of 32 px. "
            "The RGB error is absolute display difference from the averaged raw Cycles exposures.",
            path, report)


if __name__ == "__main__":
    base = Path("output/benchmark")
    output = base / "checks/impact-ray"
    study, plates = audit(base)
    chart(output / "paths.png", study, plates)
    write(output / "paths.json", dict(study, image=checksum(output / "paths.png")))
    for result in study["details"]:
        for frame, tests in result["probes"].items():
            for case, values in tests.items():
                print(frame, case, *(round(x, 6) for x in values.values()))
