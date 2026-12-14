"""Did the native film miss light on the turn or add light at impact?"""
from argparse import ArgumentParser
from pathlib import Path

from .blender_impact import CASES, identity
from .display_check import processor
from .glints import LUMA
from .jobs import Job, cv, np, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8, verify_trio
from .moving_windows import (MODELS, NAMES, SIDE, checked_windows, grade, measure, pixels)


def statistics(rgb):
    """Fixed 96-pixel square and a centred 32-pixel radius. No peak alignment."""
    require(rgb.ndim == 4 and rgb.shape[1:] == (SIDE, SIDE, 3) and np.isfinite(rgb).all(),
            "Invalid impact exposure")
    v, u = np.indices((SIDE, SIDE))
    y = rgb @ LUMA
    mask = (u-SIDE//2)**2+(v-SIDE//2)**2 < 32**2
    circle = y[:, mask]
    return dict(meanY=y.mean(axis=(1, 2)).tolist(), peak=circle.max(axis=1).tolist(),
                excess=np.maximum(circle-1, 0).sum(axis=1).tolist())


def omissions(root, plan, samples):
    """Use only the two paired seeds. An omission can affect other light paths."""
    base = samples[2, :2].astype(np.float64)
    control = base @ LUMA
    rows = []
    for case in CASES:
        ref, info, records, images = checked_windows(root, plan/case, lambda f: identity(f, case))
        group, = info["series"]
        require(group["first"] == group["last"] == 24 and group["seeds"] == [64, 65] and
                ref.spec["input"] == info["source"], "Invalid turn control")
        trial = images[group["title"]][0].astype(np.float64) @ LUMA
        delta = (control-trial).mean(axis=(1, 2))
        rows.append(dict(name=case, rows=records, meanY=float(trial.mean()), delta=float(delta.mean()),
                         changes=delta.tolist(), absolute=float(np.abs(control-trial).mean())))
    return dict(control=float(control.mean()), cases=rows)


def analyze(root):
    folder = root/"checks"/"impact-4k"
    base, info, records, captures = checked_windows(root, folder, identity)
    jobs = [base, *(Job(root/p) for p in MODELS[1:])]
    verify_trio(jobs, [r["frame"] for r in records[::3]])
    require(all(j.settings["experiment"] == "default" for j in jobs[1:]) and
            len(info["series"]) == 2 and len(records) == 42, "Wrong glass jobs")
    cpu, version = processor()
    checks, pictures = [], []
    for group in info["series"]:
        indices = list(range(group["first"], group["last"]+1))
        frames = captures[group["title"]]
        require(frames.shape == (7, 3, SIDE, SIDE, 3), "Expected three independent seeds per frame")
        target = frames.mean(axis=1, dtype=np.float64)
        views = [srgb8(grade(cpu, target))]
        scores = []
        for job in jobs:
            image, hashes = pixels(base, job, group, indices)
            stats, _, result = measure(group["title"], image, frames, cpu)
            local = statistics(image)
            reference = statistics(target)
            delta = np.asarray(local["excess"])-reference["excess"]
            scores.append(dict(id=job.id, hashes=hashes, values=local, scores=stats,
                               excessMAE=float(np.abs(delta).mean()),
                               excessChangeMAE=float(np.abs(np.diff(delta)).mean())))
            views.append(srgb8(result))
        checks.append(dict(indices=indices, title=group["title"], reference=statistics(target),
                           seeds=[statistics(x) for x in frames.transpose((1, 0, 2, 3, 4))],
                           comparisons=scores))
        pictures.append(views)
    controls = omissions(root, folder, captures[info["series"][0]["title"]])
    return dict(schema="rg-impact-proof/1", recipe=info, samples=records, ocio=version,
                checks=checks, controls=controls), pictures


def plate(doc, pictures, index, path):
    turn = not index
    item = doc["checks"][index]
    names = ["Raw Cycles", *NAMES]
    shots = item["indices"]
    sample_count = doc["recipe"]["series"][index]["samples"]
    measure_name = "meanY" if turn else "excess"
    caption = ("Mean linear Y over the entire 96 × 96 window." if turn else
               "Sum of linear Y above 1 in the central 32-pixel radius.")
    paper = Image.new("RGB", (1660, 1412 if turn else 1278), "#112528")
    draw = ImageDraw.Draw(paper)
    ink, sand, faint, aqua = "#eff6ec", "#ffc589", "#b2ccc7", "#81e4d7"

    def label(x, y, message, size=17, color=ink, bold=False, anchor="la"):
        draw.text((x, y), message, fill=color, font=font(size, bold), anchor=anchor)

    def number(x):
        return f"{x:.4f}" if turn else f"{x:.1f}"

    label(26, 16, item["title"], 36, ink, True)
    label(1634, 23, "Breakfast Bell     /     4K     /     24 fps", 21, sand, True, "ra")
    label(26, 74, f"Three independent {sample_count:,}-sample Cycles exposures per frame, averaged in linear light.   "+caption, 21, faint)
    left, top, sx, sy = 233, 154, 201, 238
    for col, frame in enumerate(shots):
        label(left+col*sx+96, top-37, f"F{frame:03}", 21, sand, True, "ma")
    for row, name in enumerate(names):
        y = top+sy*row
        label(27, y+1, name, 23, aqua if row == 0 else ink, True)
        if row:
            result = item["comparisons"][row-1]
            score = result["scores"]
            label(27, y+49, "Mean |Δ RGB|", 18, faint)
            label(27, y+73, f"{score['rgbMAE']:.2f} / 255", 22, ink, True)
            label(27, y+119, "Change error", 18, faint)
            label(27, y+143, f"{score['changeMAE']:.2f} / 255", 22, ink, True)
            data = result["values"]
        else:
            label(27, y+50, "Unfiltered", 19, faint)
            label(27, y+78, "2× view", 19, faint)
            label(27, y+106, "Same AgX grade", 19, faint)
            data = item["reference"]
        for col in range(len(shots)):
            x = left+sx*col
            detail = Image.fromarray(pictures[index][row][col]).resize((192, 192), Image.Resampling.NEAREST)
            paper.paste(detail, (x, y))
            label(x+96, y+197, number(data[measure_name][col]), 20, aqua if row == 0 else ink, True, "ma")
    y = top + sy*4
    label(27, y, "Raw seed range", 19, faint, True)
    for col in range(len(shots)):
        values = [q[measure_name][col] for q in item["seeds"]]
        label(left+sx*col+96, y, number(min(values))+" – "+number(max(values)), 18, faint, False, "ma")
    draw.line((27, y+51, 1633, y+51), fill="#486568", width=2)
    if turn:
        control = doc["controls"]
        label(27, y+69, f"F024    /    Omit one effect at a time    /    mean Y with all effects {control['control']:.4f}", 23, sand, True)
        label(27, y+111, "Each value is the change in mean Y after switching the effect back on. Same two seeds. Effects interact and cannot be added.", 19, faint)
        aliases = ["Sun", "Window", "Rim", "Fill", "Caustics", "Gloss filter", "Clamp", "Inlay", "Motion blur"]
        for i, (alias, case) in enumerate(zip(aliases, control["cases"], strict=True)):
            x = 28+178*i
            label(x, y+164, alias, 18, faint)
            label(x, y+198, f"{case['delta']:+.5f}", 22, ink, True)
    else:
        label(27, y+71, "The window follows the projected marble with one fixed offset. The location never follows the brightest pixel.", 20, ink)
        label(27, y+107, "The seed range gives the observed spread. An average of per-seed excess can differ from the excess of the averaged radiance.", 19, faint)
    paper.save(path, compress_level=4)


def verify(root, source):
    folder = root/"checks"/"impact-4k"
    paths = [folder/f"detail-{i}.png" for i in range(2)]
    doc, _ = analyze(root)
    require(source == doc["recipe"]["source"] and
            read(folder/"analysis.json") == dict(doc, images=[checksum(f) for f in paths]),
            "Glass follow-up changed")
    for i, (tag, title, caption) in enumerate((
        ("Turn", "What light reaches the marble on the turn?",
         "The largest HD FLIP disagreement for Cinematic was frame 24. This follow-up compares a patch to the right of the projected centre in the 4K films. The lighting controls change one setting in Cycles at a time. They are outside every performance figure."),
        ("Impact", "Is there a glint at impact?",
         "The two native HD renders showed an extra point of light around frame 43. The 4K comparison uses fixed sensor positions relative to the marble. The reference averages three unfiltered sequences in linear light. Each sequence keeps one path sampling seed throughout the shot."),
    )):
        yield tag, title, caption, paths[i], (doc if i == 0 else doc["checks"][1])


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    args = parser.parse_args()
    cv.setNumThreads(1)
    doc, images = analyze(args.root)
    out = args.root/"checks"/"impact-4k"
    paths = [out/f"detail-{k}.png" for k in range(2)]
    for i, item in enumerate(doc["checks"]):
        plate(doc, images, i, paths[i])
        print(item["title"], item["reference"])
        for name, result in zip(NAMES, item["comparisons"], strict=True):
            print(name, result["scores"]["rgbMAE"], result["scores"]["changeMAE"], result["values"])
    print("Paired changes at F24", [(c["name"], c["delta"]) for c in doc["controls"]["cases"]])
    write(out/"analysis.json", dict(doc, images=[checksum(f) for f in paths]))


if __name__ == "__main__":
    main()
