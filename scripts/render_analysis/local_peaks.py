"""Find the square with the largest mean RGB difference at native resolution."""
from argparse import ArgumentParser
from pathlib import Path
import numpy as np
from .jobs import Job, cv, paired, read, require, write
from .media import Image, ImageDraw, checksum, data_uri, font, srgb8

MODES = ("Cinematic", "Production")


def search(a, b, side):
    # Recover exact integer channel differences, including at the brightest
    # value. Each three-channel sum fits in a float32 significand. Horizontal
    # and vertical totals use double precision. Never pad at image edges.
    h, w, _ = a.shape
    require(1 <= side <= min(h, w) and a.shape == b.shape, "Different image extents")
    raw = cv.absdiff(a, b)
    raw *= 65535
    np.rint(raw, out=raw)
    field = cv.transform(raw, np.ones((1, 3), dtype=np.float32))
    sums = cv.boxFilter(field, cv.CV_64F, (side, side), anchor=(0, 0), normalize=False)
    _, peak, _, (x, y) = cv.minMaxLoc(sums[:h-side+1, :w-side+1])
    require(peak == field[y:y+side, x:x+side].sum(dtype=np.float64), "Box sum mismatch")
    return dict(x=x, y=y, count=int(peak), mae=peak/(3*side*side*257))


def manifest(jobs):
    width = jobs[0].shape[1]
    require(len(jobs) == 3 and width in (1920, 3840), "Expected three 16:9 runs")
    indices = sorted(jobs[0].indices)
    for job in jobs:
        jobs[0].compatible(job)
        require(sorted(job.indices) == indices, "Incomplete image bank")
    return dict(schema="rg-spatial-peaks/1", source=jobs[0].spec["input"],
                jobs=[j.id for j in jobs], frames=indices, side=width//40, width=width)


def scan(jobs, folder):
    header = manifest(jobs)
    records = []
    for index in header["frames"]:
        entries = [jobs[0].receipt(index), *(paired(jobs[0], j, index)[1] for j in jobs[1:])]
        base = jobs[0].pixels(entries[0])
        boxes = [search(base, j.pixels(r), header["side"])
                 for j, r in zip(jobs[1:], entries[1:], strict=True)]
        records.append(dict(index=index, hashes=[r["png"]["sha256"] for r in entries], peaks=boxes))
        if len(records) % 12 == 0:
            print(folder.stem, len(records), "of", len(header["frames"]), flush=True)
    write(folder, dict(header, rows=records))


def winner(rows):
    # On a tie use the earliest frame, then Cinematic, then the
    # topmost leftmost origin within that frame (cv.minMaxLoc).
    return max(((r["index"], k, p) for r in rows for k, p in enumerate(r["peaks"])),
               key=lambda v: v[2]["count"])


def select(jobs, series, folder):
    raw = read(folder)
    header = manifest(jobs)
    require(all(raw.get(k) == v for k, v in header.items()), "Wrong spatial study")
    side, w = header["side"], header["width"]
    for i, record in zip(header["frames"], raw["rows"], strict=True):
        require(i == record["index"] and
                record["hashes"] == [j.receipt(i)["png"]["sha256"] for j in jobs], "Changed frame")
        require(len(record["peaks"]) == 2, "Unpaired comparisons")
        for p in record["peaks"]:
            require(0 <= p["x"] <= w-side and 0 <= p["y"] <= (w*9//16)-side
                    and 0 <= p["count"] <= 3*side*side*65535
                    and p["mae"] == p["count"]/(3*side*side*257), "Invalid local peak")
    proofs = []
    starts = [s[0] for s in series["shots"]]
    require(starts[0] == header["frames"][0] and starts == sorted(set(starts)), "Unexpected shot order")
    for (_, _, name), start, end in zip(series["shots"], starts, starts[1:]+[header["frames"][-1]+1], strict=True):
        subset = [r for r in raw["rows"] if start <= r["index"] < end]
        require(subset and subset[0]["index"] == start, "Missing shot start")
        frame, mode, point = winner(subset)
        images = [job.pixels(job.receipt(frame)) for job in jobs]
        require(search(images[0], images[mode+1], side) == point, "Stale worst crop")
        x, y = point["x"], point["y"]
        cropped = [img[y:y+side, x:x+side].copy() for img in images]
        del images
        errors = [np.abs(img-cropped[0]) for img in cropped[1:]]
        mae = [float(err.mean(dtype=np.float64)*255) for err in errors]
        require(abs(mae[mode]-point["mae"]) < 1e-4, "Replayed patch does not agree")
        panel = [srgb8(img) for img in (*cropped, *(err*4 for err in errors))]
        proofs.append((dict(label=name, frame=frame, native=mode+1, x=x, y=y, mae=mae), panel))
    return proofs


def draw_sheet(jobs, folder, peaks, target):
    size = jobs[0].shape[1]//40
    out = Image.new("RGB", (1328, 205+len(peaks)*210), "#132529")
    draw = ImageDraw.Draw(out)

    def label(x, y, msg, scale=18, color="#eaf3f2", bold=False):
        draw.text((x, y), msg, fill=color, font=font(scale, bold))

    label(26, 19, "Largest local differences in each shot", 34, bold=True)
    label(26, 73, f"{size} × {size} source pixels     /     {192//size}× display     /     Both errors use the same square and show absolute RGB differences at 4×", 19, "#aecacb")
    for x, name in enumerate(["Cycles", "Cinematic", "Production", "Cinematic Δ", "Production Δ"]):
        label(254+210*x, 120, name, 20, "#ffcb87" if x < 3 else "#81dfd4", True)
    for i, (row, cells) in enumerate(peaks):
        y = 163+210*i
        draw.line((26, y-10, 1302, y-10), fill="#325054")
        label(26, y+5, row["label"], 23, bold=True)
        label(26, y+39, f"Frame {row['frame']}    /    {row['x']}, {row['y']}", 17, "#aecacb")
        for j, name in enumerate(MODES):
            color = "#ffcb87" if row["native"] == j+1 else "#eaf3f2"
            label(26, y+93+j*34, name, 18, color)
            label(160, y+93+j*34, f"{row['mae'][j]:.2f}", 18, color, True)
        for k, image in enumerate(cells):
            out.paste(Image.fromarray(image).resize((192,192), Image.Resampling.NEAREST), (254+k*210, y))
    label(26, out.height-37, "Mean absolute difference in display values out of 255. Coordinates give the top left of each crop.", 17, "#aecacb")
    target.parent.mkdir(exist_ok=True, parents=True)
    out.save(target)
    return dict(width=jobs[0].shape[1], side=size, rows=[row for row, _ in peaks],
                image=data_uri(target), sha256=checksum(target), scan=checksum(folder))


def collect(root, base, jobs, series):
    if not series.get("peaks"):
        return None
    data = root / "checks" / ("peaks-"+series["id"]+".json")
    # A replay has its own jobs and no development scans. Build a missing
    # scan once. A mismatched scan must still fail validation below.
    if not data.is_file():
        scan(jobs, data)
    return draw_sheet(jobs, data, select(jobs, series, data), base/"extremes.png")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("names", nargs="+")
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--reuse", action="store_true")
    args = parser.parse_args()
    cv.setNumThreads(1)
    plans = {f["id"]: f for f in read("scripts/render_analysis/study.json")["films"]}
    for key in args.names:
        plan = plans[key]
        group = [Job(args.root/v) for v in plan["paths"]]
        file = args.root / "checks" / f"peaks-{key}.json"
        if not (args.reuse and file.is_file()):
            scan(group, file)
        peaks = select(group, plan, file)
        image = draw_sheet(group, file, peaks, args.root/"report"/"proofs"/key/"extremes.png")
        print(image["sha256"])
        for record, _ in peaks:
            print(key, record, flush=True)
