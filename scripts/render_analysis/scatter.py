"""Light-depth pairs in a moving marble. Keep signed differences in scene-linear RGB."""
from pathlib import Path
import numpy as np
from .blender_impact import identity as baseline
from .blender_scatter import DEPTHS, TWEAKS, cases, identity
from .display_check import processor
from .glints import LUMA
from .jobs import read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .moving_windows import checked_windows, grade


def compare(on, off):
    """Report differences of paired window means. A difference may be negative."""
    require(on.shape == off.shape and on.ndim == 4 and on.shape[-1] == 3 and
            len(on) >= 2 and np.isfinite(on).all() and np.isfinite(off).all(), "Bad pair of exposures")
    a, b = [m.mean((1, 2), dtype=np.float64) for m in (on, off)]
    shift = (a - b) @ LUMA
    return dict(meanOn=float(a.mean(0) @ LUMA), meanOff=float(b.mean(0) @ LUMA),
                rgbOn=a.mean(0).tolist(), rgbOff=b.mean(0).tolist(),
                rgbChange=(a - b).mean(0).tolist(), delta=float(shift.mean()), paired=shift.tolist())


def audit(root):
    checks = root / "checks"
    directory = checks / "impact-depth"
    previous = checks / "impact-4k"
    _, recipe, reference, controls = checked_windows(root, previous, baseline)
    _, _, dark, shaded = checked_windows(root, previous / "sun", lambda p: baseline(p, "sun"))
    title = recipe["series"][0]["title"]
    rectangles = [r for r in reference if r["frame"] == 24 and r["variant"] in (64, 65)]
    a, b = controls[title][2, :2], shaded[title][0]
    values = {"d10": compare(a, b)}
    source = {"d10": [rectangles, dark]}
    images = {"d10": (a, b)}
    for name, _, _ in cases():
        paired, samples = [], []
        for solar in (True, False):
            trial = directory / (name if solar else name + "-off")
            _, config, rows, windows = checked_windows(root, trial, lambda p: identity(p, name, solar))
            for control, item in zip(rectangles, rows, strict=True):
                require(all(control[k] == item[k] for k in ("seed", "variant", "frame", "samples", "time", "box", "cut"))
                        and config["source"] == recipe["source"], "Changed shutter or sensor")
            paired.append(rows)
            samples.append(windows[title][0])
        source[name] = paired
        values[name] = compare(*samples)
        images[name] = samples
    return dict(schema="rg-light-depth-review/1", source=recipe["source"], frame=24,
                depths=[*DEPTHS, 10], trials=list(TWEAKS), references=source, values=values), images


def chart(path, report, images):
    cpu, _ = processor()
    sheet = Image.new("RGB", (1488, 1182), "#112528")
    ink, sand, faint, aqua = "#eff6ec", "#ffc589", "#b2ccc7", "#81e4d7"
    draw = ImageDraw.Draw(sheet)

    def label(x, y, msg, size=17, color=ink, bold=False):
        draw.text((x, y), msg, fill=color, font=font(size, bold))

    label(26, 19, "Which bounce brings the light?", 35, ink, True)
    label(26, 75, "Cycles   /   4K, frame 24   /   96 × 96 pixels   /   two matched 4,096-sample exposures per state", 21, faint)
    for row, title in enumerate(("Sun on", "Sun off", "On   ·   Y", "Off   ·   Y", "Change")):
        label(26, [175, 320, 427, 468, 509][row], title, 20, sand if row == 4 else ink, True)
    for j, depth in enumerate(report["depths"]):
        name = f"d{depth}"
        x = 172 + j * 164
        label(x, 118, f"Limit   {depth}", 19, aqua, True)
        for k, image in enumerate(images[name]):
            small = Image.fromarray(srgb8(grade(cpu, image.mean(0, dtype=np.float64))))
            sheet.paste(small.resize((128, 128), Image.Resampling.NEAREST), (x, 148 + k * 136))
        for k, field in enumerate(("meanOn", "meanOff", "delta")):
            value = report["values"][name][field]
            label(x, 427 + 41 * k, f"{value:+.5f}" if k == 2 else f"{value:.5f}", 20, sand if k == 2 else ink)
    label(26, 604, "Change one setting at the original ten-bounce limit", 26, ink, True)
    columns = (26, 430, 608, 770, 959, 1128, 1295)
    for x, msg in zip(columns, ("Disabled", "Sun on", "Sun off", "Change", "Red", "Green", "Blue"), strict=True):
        label(x, 669, msg, 19, faint, True)
    labels = {"d10": "None", "caustic-light": "Sun caustics", "receiver": "Wood receivers",
              "caster": "Glass caster", "bands": "Fused inlay", "tree": "Light tree"}
    for i, (name, title) in enumerate(labels.items()):
        y = 714 + i * 57
        draw.line((26, y-10, 1460, y-10), fill="#31484b")
        label(26, y, title, 20, aqua if not i else ink)
        point = report["values"][name]
        for j, v in enumerate([point["meanOn"], point["meanOff"], point["delta"], *point["rgbChange"]]):
            label(columns[j+1], y, f"{v:+.5f}" if j >= 2 else f"{v:.5f}", 19, sand if j == 2 else ink)
    label(26, 1082, "The sun switch also affects light selection and clamping. Differences between limits need not be additive.", 19, faint)
    label(26, 1121, "Values are scene-linear means. The last three columns give the effect of turning on the sun in each channel.", 19, faint)
    sheet.save(path)


def evidence(root, source):
    out = root / "checks/impact-depth"
    path = out / "bounce.png"
    report, _ = audit(root)
    require(source == report["source"] and
            read(out / "review.json") == dict(report, image=checksum(path)), "Stale bounce study")
    return ("Glass depth", "Where does sunlight enter the turn?",
            "At each path limit, compare the same 4K Cycles window with and without sunlight. In the lower table, "
            "the ten-bounce controls switch one more setting. This measures the response of the full estimator "
            "including clamping, light selection and visibility. Changes are signed.", path, report)


if __name__ == "__main__":
    base = Path("output/benchmark")
    output = base / "checks/impact-depth"
    study, frames = audit(base)
    chart(output / "bounce.png", study, frames)
    write(output / "review.json", dict(study, image=checksum(output / "bounce.png")))
    for name, record in study["values"].items():
        print(name, *(round(record[k], 6) for k in ("meanOn", "meanOff", "delta")), record["paired"])
