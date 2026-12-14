"""A same-frame, same-crop viewing print. No analysis uses its compressed frames."""
from argparse import ArgumentParser
from pathlib import Path
from statistics import mean

from .jobs import Job, cv, np, read, require, write
from .media import Image, ImageDraw, LABELS, checksum, font, resize, rgb8, transcode, verify_trio
from .tracks import origin, positions

# Each source span stays in one real camera shot. Verify even long, nearly
# static tails. The landmark is transformed independently by the editor.
BELL = [
    ["Rolling glass", 0, 38, "marble:0"],
    ["Dominoes", 39, 45, "dominoes:2"],
    ["Last fall", 46, 53, "dominoes:8"],
    ["Bell strike", 54, 87, "striker:0", "bob"],
    ["Bell strike", 88, 119, "striker:0", "bob"],
]
WIDTH, HEIGHT, REPEAT = 608, 464, 4
X = (32, 656, 1280)
INK = "#eff6f5"
MUTED = "#a9c2c6"
PENS = ("#f5c27c", "#78d5ce", "#96bcfa")


def plan(film, jobs, frames, landmarks):
    first = jobs[0]
    verify_trio(jobs, frames)
    require(checksum(film) == first.spec["input"] and first.settings["rate"] == 24
            and first.settings.get("at") is None,
            "Expected a validated 24 fps exported take")
    require(frames == sorted(set(frames)), "Expected a unique increasing frame list")
    path = positions(film, first.spec["input"], 24, landmarks)
    sy, sx, _ = first.shape
    table = {}
    for subject in path:
        for record in subject["frames"]:
            index = record["index"]
            if index not in frames:
                continue
            require(index not in table, f"Two subjects at F{index}")
            for job in jobs:
                r = job.receipt(index)
                require(abs(r["time"] - record["time"]) < 1e-10 and r["cut"] == record["cut"],
                        "Camera mismatch in comparison print")
                root = r["projection"][subject["key"]][3:5]
                difference = (np.array(record["root"]) - root) * [sx, sy]
                require(np.linalg.norm(difference) < .1, "Source detail drift")
            u, v = record["anchor"]
            table[index] = dict(frame=index, title=subject["title"], root=subject["key"],
                                x=origin(u, sx, WIDTH), y=origin(v, sy, HEIGHT))
    require(sorted(table) == frames, "No verified anchor for some frames")
    return [table[i] for i in frames]


def layout(title, jobs, sequence):
    sy, sx, _ = jobs[0].shape
    im = Image.new("RGB", (1920, 1080), "#11252b")
    d = ImageDraw.Draw(im)
    d.text((32, 9), title, font=font(43, True), fill=INK)
    d.text((1888, 24), f"{sx} × {sy}    /    24 fps source    /    ¼ speed",
           anchor="rt", fill=MUTED, font=font(24))
    d.line((32, 80, 1888, 80), "#334b50")
    for x, name, job, pen in zip(X, LABELS, jobs, PENS, strict=True):
        d.ellipse((x, 107, x+14, 121), pen)
        d.text((x+28, 93), name, fill=INK, font=font(27, True))
        cost = mean(job.receipt(t["frame"])["seconds"] for t in sequence)
        d.text((x+WIDTH, 103), f"{cost:.2f} s/frame", anchor="rt", font=font(21), fill=pen)
    d.text((32, 495), "Native detail    /    1 source pixel per video pixel", fill=MUTED, font=font(23))
    d.text((1888, 1024), "Mean frame intervals for this selection, excluding setup and encoding",
           anchor="rt", font=font(19), fill=MUTED)
    return im


def render_print(template, jobs, record, number, length):
    canvas = template.copy()
    d = ImageDraw.Draw(canvas)
    i, left, top = record["frame"], record["x"], record["y"]
    sy, sx, _ = jobs[0].shape
    scale = WIDTH / sx
    for x, job, pen in zip(X, jobs, PENS, strict=True):
        rgb = job.pixels(job.receipt(i))
        canvas.paste(Image.fromarray(rgb8(resize(rgb, WIDTH))), (x, 142))
        canvas.paste(Image.fromarray(rgb8(rgb[top:top+HEIGHT, left:left+WIDTH])), (x, 540))
        del rgb
        box = (x+round(left*scale), 142+round(top*scale),
               x+round((left+WIDTH)*scale)-1, 142+round((top+HEIGHT)*scale)-1)
        d.rectangle(box, outline="#0c2026", width=3)
        d.rectangle(box, outline=pen, width=2)
    d.text((1888, 502), record["title"], anchor="rt", font=font(24, True), fill=INK)
    d.text((32, 1018), f"F{i:03d}     {i/24:5.3f} s", font=font(24, True), fill=INK)
    d.rectangle((32, 1060, 1887, 1064), "#31494f")
    d.rectangle((32, 1060, 31+round(1856*number/length), 1064), "#82d8d1")
    return np.asarray(canvas).astype(np.uint16)*257


def export(film, jobs, title, frames, landmarks, directory):
    directory.mkdir(exist_ok=True, parents=True)
    sequence = plan(film, jobs, frames, landmarks)
    base = layout(title, jobs, sequence)
    target = directory / "details.mp4"
    ident = dict(version=1, script=checksum(Path(__file__)), source=checksum(film), title=title,
                 jobs=[j.id for j in jobs], selection=sequence, repeat=REPEAT,
                 images=[[j.receipt(i)["png"]["sha256"] for i in frames] for j in jobs],
                 times=[[j.receipt(i)["seconds"] for i in frames] for j in jobs])
    stamp = directory / "details.json"
    if stamp.is_file() and target.is_file():
        saved = read(stamp)
        if saved["inputs"] == ident and checksum(target) == saved["sha256"]:
            return target

    def images():
        for k, item in enumerate(sequence, 1):
            tile = render_print(base, jobs, item, k, len(sequence))
            if k == 1 or sequence[k-2]["title"] != item["title"]:
                Image.fromarray((tile//257).astype(np.uint8)).save(directory/f"frame-{item['frame']:06}.png")
            for _ in range(REPEAT):
                yield tile
    transcode(target, images(), 1920, 1080, len(sequence)*REPEAT, 24, threads=2)
    write(stamp, dict(inputs=ident, sha256=checksum(target)))
    return target


def for_series(root, series, jobs, directory):
    if series["name"] == "Breakfast Bell":
        landmarks, frames = BELL, sorted(jobs[0].indices)
    else:
        landmarks = series["tracks"]
        frames = sorted({i for _, a, b, *_ in landmarks for i in range(a, b+1)})
    return export(root / series["film"], jobs, series["name"], frames, landmarks, directory)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("series")
    parser.add_argument("directory", type=Path)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    args = parser.parse_args()
    series = next(f for f in read(args.plan)["films"] if f["id"] == args.series)
    jobs = [Job(args.root / p) for p in series["paths"]]
    cv.setNumThreads(1)
    print(for_series(args.root, series, jobs, args.directory))


if __name__ == "__main__":
    main()
