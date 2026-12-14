"""Paired light sampling and glossy filtering across the larger workshop."""
from argparse import ArgumentParser
from pathlib import Path
from .jobs import Job, cv, np, paired, read, require, write
from .metrics import y709
from .media import Image, ImageDraw, font, checksum, srgb8

# Each dimension has two settings. Use the same positions and film across
# every variant. Frame 380 sees parquet, 442 looks into the trough and
# 577 catches the falling dominoes and the moving blue glass.
CASES = (("Baseline", "closed"), ("Local lights", "near-warp"),
         ("Filter + connections", "panel-all"), ("Both changes", "film-warp"))
CUTS = ((380, 542, 221), (442, 218, 180), (577, 159, 152))
W, H = 320, 192


def difference(y):
    """Single signed luma scale. Positive is warm, negative is blue."""
    delta = np.clip(y/12, -1, 1)[..., None]
    base = np.array([18, 30, 37])
    a, b = np.array([240, 156, 79]), np.array([85, 183, 246])
    return np.rint(base + np.maximum(delta, 0)*(a-base) + np.minimum(delta, 0)*(base-b)).astype(np.uint8)


def capture(root, group):
    ref = Job(root/group["reference"])
    variants = [Job(root/p["job"]) for p in group["points"]]
    require(ref.shape == (540, 960, 3) and ref.spec["backend"] == "blender"
            and ref.settings["samples"] == 96 and len(ref.indices) == 11, "Wrong scout reference")
    jobs = []
    for _, key in CASES:
        case, = (j for j in variants if j.settings["experiment"] == key+"-queue")
        ref.compatible(case)
        require(case.spec["backend"] == "rust" and case.indices == ref.indices and case.settings["samples"] == 96,
                "Non-matching native treatment")
        if jobs:
            require(all(case.spec[k] == jobs[0].spec[k] for k in ("native", "renderer"))
                    and {**case.settings, "experiment": "base"} == {**jobs[0].settings, "experiment": "base"},
                    "Mixed treatment settings")
        jobs.append(case)
    frame_rows = []
    samples = {}
    for frame in sorted(ref.indices):
        a = ref.receipt(frame)
        rgb = ref.pixels(a)
        key = next((p for p in CUTS if p[0] == frame), None)
        if key:
            _, x, y = key
            box = np.s_[y:y+H, x:x+W]
            samples[frame] = [rgb[box].copy()]
        measure = []
        for j in jobs:
            _, b = paired(ref, j, frame)
            test = j.pixels(b)
            if key:
                samples[frame].append(test[box].copy())
            delta = (y709(test) - y709(rgb)).astype(np.float64)*255
            measure.append(dict(sha256=b["png"]["sha256"], mae=float(np.abs(delta).mean()),
                                bias=float(delta.mean()), crop=float(np.abs(delta[box]).mean()) if key else None))
        frame_rows.append(dict(frame=frame, sha256=a["png"]["sha256"], measurements=measure))
    require(len(samples) == len(CUTS), "Missing example frames")
    summary = [dict(name=name, job=j.id, kernel=j.settings["experiment"],
                    mae=float(np.mean([r["measurements"][k]["mae"] for r in frame_rows])),
                    bias=float(np.mean([r["measurements"][k]["bias"] for r in frame_rows])))
               for k, ((name, _), j) in enumerate(zip(CASES, jobs, strict=True))]
    data = dict(schema="rg-workshop-light/1", reference=ref.id, source=ref.spec["input"], frames=frame_rows,
                summary=summary, boxes=[[i, x, y, W, H] for i, x, y in CUTS])
    return data, samples


def plot(data, samples, path):
    pitch = W+10
    stride = 2*H+56
    page = Image.new("RGB", (36+5*pitch, 198+len(CUTS)*stride), "#10252a")
    draw = ImageDraw.Draw(page)

    def label(x, y, text, size=17, bold=False, colour="#e9f1ea"):
        draw.text((x, y), text, font=font(size, bold), fill=colour)

    label(22, 16, "Across the Room     /     Direct light and glossy reflections", 27, True)
    label(22, 62, "960 × 540 scouts. Sensor pixels at 1×. The table gives mean absolute luma error over all 11 frames on the display scale (0 to 255).", 18)
    label(22, 107, "Cycles", 19, True)
    label(22, 134, "Adaptive, 96 maximum")
    for k, item in enumerate(data["summary"], 1):
        left = 22+k*pitch
        label(left, 107, item["name"], 19, True)
        label(left, 134, f"MAE  {item['mae']:.2f}      bias  {item['bias']:+.2f}", 17, False, "#acddce")
    for row, (idx, _, _) in enumerate(CUTS):
        top = 184+stride*row
        label(22, top, f"F{idx:03}", 18, True)
        pixel = samples[idx]
        ref = y709(pixel[0])
        box = next(item for item in data["frames"] if item["frame"] == idx)
        for k, sample in enumerate(pixel):
            left = 22+k*pitch
            page.paste(Image.fromarray(srgb8(sample)), (left, top+30))
            if k:
                score = box["measurements"][k-1]["crop"]
                label(left, top, f"Crop  {score:.2f}", 16)
                page.paste(Image.fromarray(difference((y709(sample)-ref)*255)), (left, top+H+35))
        for i, (s, colour) in enumerate([("Rust minus Cycles", "#e9f1ea"), ("+12 or more", "#f09c4f"),
                                         ("Match", "#839ca3"), ("−12 or less", "#55b7f6")]):
            label(22, top+H+55+i*32, s, 17, i == 0, colour)
    page.save(path, compress_level=3)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("group")
    parser.add_argument("output", type=Path)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--plan", type=Path, default=Path(__file__).with_name("study.json"))
    args = parser.parse_args()
    cv.setNumThreads(1)
    group, = (g for g in read(args.plan)["ablations"] if g["name"] == args.group)
    data, samples = capture(args.root, group)
    plot(data, samples, args.output)
    data["image"] = checksum(args.output)
    write(args.output.with_suffix(".json"), data)
    for row in data["summary"]:
        print(row["name"], row["mae"], row["bias"])


if __name__ == "__main__":
    main()
