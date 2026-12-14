"""What does an extra diffuse and glossy bounce buy at the short budget?"""
from argparse import ArgumentParser
from pathlib import Path
import numpy as np

from .jobs import Job, cv, paired, read, require, write
from .media import Image, ImageDraw, font, checksum, srgb8
from .metrics import y709
from .report_jobs import averages, record, result, scores
from .trial_areas import collect as areas

TRIALS = ("footprint-facing-queue", "footprint-facing-deep-queue")
CASES = (
    ("Bell", "fast", "ref512-hd", [(14, 940, 350), (41, 1045, 444), (50, 564, 587)]),
    ("Room", "test-scout", "room-look", [(442, 379, 275), (577, 369, 266)]),
)
W, H = 264, 186


def study(root, case):
    label, prefix, source, windows = case
    ref = Job(root/source/"blender-01")
    require(ref.settings["samples"] == (512 if label == "Bell" else 96), "Reference changed")
    jobs, results = [], []
    for variant in TRIALS:
        folder = f"{prefix}-{variant}-8-quick-rc"
        job, batch, run = result(root/folder/"rust-production-01")
        ref.compatible(job)
        settings = job.settings
        require(settings["mode"] == "production" and settings["experiment"] == variant and
                settings["samples"] == 32 and settings["denoiser"] == "oidn-quick" and
                settings["threshold"] == .055, "Wrong path-depth trial")
        path = root/"ablation"/folder
        measurements = record(job, batch, run)
        quality = averages(scores(path, ref, job, sorted(job.indices)))
        areas(root, path, ref, job, run, quality)
        mats = read(path/"materials.json")["summary"]
        details = {name: dict(pixels=mats[name]["pixels"], mae=mats[name]["lumaMAE"]*255,
                              bias=mats[name]["lumaBias"]*255)
                   for name in ("Maple", "Ivory", "Glass", "Brass")}
        results.append(dict(id=job.id, name=folder, mean=measurements["mean"], quality=quality, details=details))
        jobs.append(job)
    a, b = jobs
    require(a.indices == b.indices and a.spec["native"] == b.spec["native"] and
            {**a.settings, "experiment": TRIALS[1]} == b.settings, "Confounded comparison")
    tiles, images = [], []
    for frame, x, y in windows:
        require(x >= W//2 and y >= H//2 and x+W//2 <= ref.shape[1] and y+H//2 <= ref.shape[0],
                "Outside frame")
        for job in jobs:
            paired(ref, job, frame)
        stamps, group = [], []
        for job in (ref, a, b):
            receipt = job.receipt(frame)
            stamps.append(receipt["png"]["sha256"])
            frame_rgb = job.pixels(receipt)
            group.append(frame_rgb[y-H//2:y+H//2, x-W//2:x+W//2].copy())
        images.append(dict(frame=frame, x=x-W//2, y=y-H//2, width=W, height=H, sha256=stamps))
        tiles.append(group)
    return dict(name=label, source=ref.spec["input"], reference=ref.id, trials=results, crops=images), tiles


def error(a, b):
    # Signed, display-referred error. The radius reduces speckle so the
    # dominant residual over a nearly flat face remains visible.
    delta = cv.GaussianBlur(y709(b)-y709(a), (0, 0), sigmaX=1.5)
    shade = np.clip(np.abs(delta)*255/5, 0, 1)[:, :, None]
    tone = np.where((delta < 0)[:, :, None], [83, 169, 219], [255, 166, 74])
    return np.rint((1-shade)*[22, 38, 45]+shade*tone).astype(np.uint8)


def draw(rows, target):
    samples = sum(len(t) for _, t in rows)
    page = Image.new("RGB", (1420, 183 + samples*226), "#10282b")
    d = ImageDraw.Draw(page)

    def label(x, y, text, size=17, bold=False, ink="#eff9ef"):
        d.text((x, y), text, font=font(size, bold), fill=ink)

    label(25, 16, "One more bounce on the same small budget", 30, True)
    label(25, 64, "The maps show smoothed luma differences from Cycles. Blue is darker, amber brighter. Both saturate at five levels out of 255.")
    for i, t in enumerate(["Cycles", "2 diffuse   /   3 glossy", "3 diffuse   /   4 glossy", "Short path error", "Long path error"]):
        label(25+i*276, 110, t, 19, True)
    y = 147
    for study_row, tiles in rows:
        for record, (ref, a, b) in zip(study_row["crops"], tiles, strict=True):
            for i, img in enumerate([srgb8(ref), srgb8(a), srgb8(b), error(ref, a), error(ref, b)]):
                page.paste(Image.fromarray(img), (25+i*276, y))
            label(25, y+190, f"{study_row['name']}    /    F{record['frame']}", 16, True)
            first = record == study_row["crops"][0]
            material = "Glass" if first else "Ivory"
            for j, t in enumerate(study_row["trials"]):
                if first:
                    label(25+(1+j)*276, y+190, f"{t['mean']:.3f} s per frame", 16, False, "#a9d8cb")
                if first or record == study_row["crops"][1]:
                    v = t["details"][material]["bias"]
                    label(25+(3+j)*276, y+190, f"{material} bias   {v:+.3f} levels", 16, False, "#a9d8cb")
            y += 226
    text = ("Time and bias cover the four Bell frames at 1080p and eleven Room frames at 540p. Cycles caps are 512 and 96."
            if len(rows) == 2 else "Time and bias cover the four Bell frames at 1080p. Cycles reference cap of 512 samples.")
    label(25, y, "Native pixels. " + text, 16)
    page.save(target, compress_level=5)


def verify(root, sources):
    path = root/"checks"/"depth.png"
    data = read(path.with_suffix(".json"))
    rows = [study(root, case)[0] for case in CASES]
    require(data == dict(schema="rg-depth-proof/1", rows=rows, image=checksum(path)) and
            [r["source"] for r in rows] == list(sources), "Stale depth comparison")
    a, b = rows[0]["trials"]
    return ("Path depth", "Which surfaces need another bounce?",
            "At fixed allocation limits the short paths leave ivory dominoes too dark. "
            f"In the four Bell stills the mean absolute luma error inside the ivory masks falls from "
            f"{a['details']['Ivory']['mae']:.3f} to {b['details']['Ivory']['mae']:.3f} levels. "
            "Glass and edge detail still differ. The maps use a Gaussian blur of 1.5 pixels. "
            "Frame intervals include image writing and omit startup and movie encoding.", path, data)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--bell-only", action="store_true")
    args = parser.parse_args()
    cv.setNumThreads(1)
    pairs = [study(args.root, case) for case in CASES[:1 if args.bell_only else 2]]
    path = args.root/"checks"/("depth-bell.png" if args.bell_only else "depth.png")
    draw(pairs, path)
    rows = [r for r, _ in pairs]
    write(path.with_suffix(".json"), dict(schema="rg-depth-proof/1", rows=rows, image=checksum(path)))
    for r in rows:
        for t in r["trials"]:
            print(t["name"], t["mean"], t["quality"]["flip"], t["details"]["Ivory"])


if __name__ == "__main__":
    main()
