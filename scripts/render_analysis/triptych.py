"""Local comparison movies. Same frame index, soundtrack and fixed crop for each column.

Every image starts with a checked original RGB16 frame. The first row shows a
reduced view. The second keeps the dimensions and coordinates of native samples.
Both rows are encoded as a 4:2:0 inspection copy. Use the originals for metrics.
"""
from argparse import ArgumentParser
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess as sp

from .jobs import Job, cv, np, read, require, write
from .media import (FFMPEG, Image, ImageDraw, checksum, font, make_mix,
                    resize, save, srgb8, transcode, verify_trio)

LABELS = ["Blender Cycles", "Rust Cinematic", "Rust Production"]
TINTS = ["#ffbe6e", "#6fe0cc", "#9ac5ff"]
DARK, TEXT, DIM = "#102225", "#faf8ee", "#b4caca"
CELL, FULL, CROP = 592, 333, 376
COLS = (48, 664, 1280)
KEYS = {
    "Breakfast Bell": [
        ("Release", .495, .410, "Rolling glass"),
        ("Dominoes", .525, .46, "Ivory and pips"),
        ("Lever", .744, .427, "Brass pivot"),
        ("Bell", .514, .398, "Striker and bell"),
    ],
    "Across the Room": [
        ("Drop", .65, .626, "Landing on the rail"),
        ("Swing gate", .50, .436, "Marble and gate"),
        ("Relay", .516, .455, "Approach"),
        ("Dominoes", .485, .443, "Painted dominoes"),
        ("Lever", .82, .423, "Lever and rail"),
        ("Lever exit", .727, .433, "Lever exit"),
        ("Bell", .54, .39, "Window in brass"),
    ]
}


def timeline(series, indices):
    """Fixed sensor coordinates for every shot. No optical flow or retiming."""
    points = KEYS[series["name"]]
    require(indices and indices == sorted(set(indices)) and
            [s[2] for s in series["shots"]] == [e[0] for e in points] and
            series["shots"][0][0] == indices[0], "Unknown cut layout")
    starts = [indices.index(row[0]) for row in series["shots"]]
    require(starts == sorted(set(starts)), "Unexpected shot order")
    return [dict(name=name, first=i, stop=j, label=label,
                 x=round(u*1920-CELL/2), y=round(v*1080-CROP/2))
            for (name, u, v, label), i, j in zip(points, starts, starts[1:]+[len(indices)])]


def layout(series, jobs, frames):
    verify_trio(jobs, frames)
    height, width, _ = jobs[0].shape
    require((width, height) in ((1920, 1080), (3840, 2160)) and
            all(j.settings["rate"] == 24 for j in jobs), "Expected native HD or 4K at 24 fps")
    sections = timeline(series, frames)
    for s in sections:
        require(0 <= s["x"] <= 1920-CELL and 0 <= s["y"] <= 1080-CROP,
                "Sensor detail lies outside the frame")
    return dict(name=series["name"], sections=sections, width=width, height=height,
                frames=frames, source=jobs[0].spec["input"], samples=[j.settings["samples"] for j in jobs],
                sound=series["film"], ids=[j.id for j in jobs], labels=LABELS)


def composition(plan, pos):
    """Return a display-referred surround and the common crop rectangle."""
    frame = plan["frames"][pos]
    shots = plan["sections"]
    active = next(i for i, s in enumerate(shots) if s["first"] <= pos < s["stop"])
    shot = shots[active]
    scale = plan["width"]//1920
    size = scale*CELL, scale*CROP
    x, y = scale*shot["x"], scale*shot["y"]
    canvas = Image.new("RGB", (1920*scale, 1080*scale), DARK)
    d = ImageDraw.Draw(canvas)

    def label(u, v, text, n=20, c=TEXT, bold=False, anchor="la"):
        d.text((u*scale, v*scale), text, font=font(n*scale, bold), fill=c, anchor=anchor)

    def slab(left, top, right, bottom, c):
        d.rectangle((round(left*scale), round(top*scale), round(right*scale)-1, round(bottom*scale)-1), fill=c)

    def dot(u, v, r, c):
        d.ellipse(((u-r)*scale, (v-r)*scale, (u+r)*scale, (v+r)*scale), fill=c)

    # A small outline of the falling ball and ramp from the comparison page.
    dot(57, 34, 6, TINTS[0])
    d.line([(u*scale, v*scale) for u, v in [(49, 43), (86, 50), (86, 53), (61, 62)]],
           fill=TINTS[0], width=3*scale, joint="curve")
    d.line([(58*scale, 45*scale), (58*scale, 56*scale)], fill=TINTS[0], width=2*scale)
    label(103, 26, "RG Machines", 25, TEXT, True)
    slab(278, 28, 279, 65, "#496064")
    label(302, 15, plan["name"], 40, TEXT, True)
    label(48, 76, ("Complete film" if plan["frames"] == list(range(120)) and plan["name"] == "Breakfast Bell" else "Selected excerpts")+
          f"     /     {plan['width']} × {plan['height']}     /     24 fps", 18, DIM)
    label(1872, 20, f"{active+1:02}    /    {shot['name']}", 30, TINTS[0], True, "ra")
    label(1872, 70, f"Source frame  {frame:03}      ·      {frame/24:.3f} s", 20, DIM, False, "ra")
    slab(48, 111, 1872, 112, "#436164")
    for j, left in enumerate(COLS):
        dot(left+7, 147, 6, TINTS[j])
        label(left+27, 126, LABELS[j], 28, TEXT, True)
        label(left+CELL, 134, f"{plan['samples'][j]}-sample cap", 19, DIM, False, "ra")
    label(48, 534, shot["label"], 26, TEXT, True)
    label(1872, 539, f"Unscaled detail     /     {size[0]} × {size[1]} pixels     /     fixed within shot",
          20, DIM, False, "ra")
    length = len(plan["frames"])
    for j, s in enumerate(shots):
        a, b = [48+1824*s[k]/length for k in ("first", "stop")]
        slab(a, 998, b-5, 1002, "#446165")
        if j <= active:
            fill = min(b-5, 48+1824*(pos+.5)/length)
            slab(a, 998, fill, 1002, TINTS[0] if j == active else "#88a6a6")
        name = s["name"] if b-a > 91 else f"{j+1:02}"
        label((a+b-5)/2, 1019, name, 17, TINTS[0] if j == active else DIM, True, "ma")
    dot(48+1824*(pos+.5)/length, 1000, 6, TINTS[0])
    return np.asarray(canvas).astype(np.uint16)*257, (x, y, *size)


def locate(image, rect, width):
    """Mark the crop in the context view only. Coordinates have no smoothing."""
    x, y, w, h = rect
    w0 = image.shape[1]
    x0, y0, x1, y1 = [round(v*w0/width) for v in [x, y, x+w, y+h]]
    unit = width//1920
    for px, dx in ((x0, 1), (x1-1, -1)):
        for py, dy in ((y0, 1), (y1-1, -1)):
            for rgb, stroke in (((22, 32, 30), 4), ((255, 246, 205), 2)):
                points = np.array([[px+dx*12*unit, py], [px, py], [px, py+dy*12*unit]], dtype=np.int32)
                cv.polylines(image, [points], False, tuple(257*v for v in rgb), thickness=stroke*unit)


def compose(jobs, plan, pos):
    page, rect = composition(plan, pos)
    index = plan["frames"][pos]
    scale = plan["width"]//1920
    u, v, w, h = rect
    for j, left in zip(jobs, COLS):
        raw = j.pixels(j.receipt(index))
        detail = np.rint(raw[v:v+h, u:u+w]*65535).astype(np.uint16)
        top = np.rint(resize(raw, w)*65535).astype(np.uint16)
        del raw
        locate(top, rect, plan["width"])
        x = left*scale
        page[179*scale:(179+FULL)*scale, x:x+w] = top
        page[588*scale:(588+CROP)*scale, x:x+w] = detail
    return page


def sound_match(reference, actual):
    """Cross-correlate the decoded AAC and the original stereo soundtrack."""
    require(actual.shape[0] >= reference.shape[0] >= 2000 and reference.shape[1] == actual.shape[1] == 2,
            "Incomplete comparison soundtrack")
    a = reference.astype(np.float64)
    b = actual[:len(a)].astype(np.float64)
    scale = np.linalg.norm(a)*np.linalg.norm(b)
    require(np.isfinite(scale) and scale > 0, "Invalid source audio")
    n = 1 << (2*len(a)-1).bit_length()
    fft = np.fft.rfft
    r = np.fft.irfft(np.sum(fft(a, n, axis=0).conj()*fft(b, n, axis=0), axis=1), n)/scale
    lag = int(np.argmax(r))
    offset = lag if lag <= n//2 else lag-n
    require(abs(offset) <= 1 and r[lag] >= .95, "Comparison audio differs in content or timing")
    return dict(samples=len(a), rate=48000, correlation=float(r[lag]), offsetSamples=offset)


def audio(path):
    raw = sp.check_output([FFMPEG, "-v", "error", "-nostdin", "-xerror", "-threads", "1", "-i", str(path),
                           "-map", "0:a:0", "-vn", "-f", "f32le", "-"])
    return np.frombuffer(raw, dtype="<f4").reshape(-1, 2)


def panels(image):
    # Same six inner rectangles of a 960 × 540 reduction, excluding borders.
    return [image[y:y+150, x//2+6:x//2+290] for y in (96, 310) for x in COLS]


def check_video(path, expected):
    cmd = [FFMPEG, "-v", "error", "-nostdin", "-xerror", "-threads", "1", "-i", str(path),
           "-an", "-vf", "scale=960:540:in_color_matrix=bt709:out_range=pc:flags=area+accurate_rnd",
           "-filter_threads", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]
    scores = []
    with sp.Popen(cmd, stdout=sp.PIPE) as decoder:
        for thumbnails in expected:
            data = decoder.stdout.read(960*540*3)
            require(len(data) == 960*540*3, "Missing comparison frame")
            view = np.frombuffer(data, dtype=np.uint8).reshape((540, 960, 3))
            diffs = [float(np.abs(a.astype(np.float32)-b).mean()) for a, b in zip(thumbnails, panels(view))]
            scores.append(diffs)
        require(not decoder.stdout.read(1) and decoder.wait() == 0, "Unexpected comparison frames")
    require(scores and max(map(max, scores)) < 5, "Encode differs from source panels")
    return scores


def render(root, target, series, jobs, frames):
    plan = layout(series, jobs, frames)
    require(checksum(root/series["film"]) == plan["source"], "Unexpected audio source")
    target.mkdir(exist_ok=True, parents=True)
    reference = []
    hashes = [[j.receipt(f)["png"]["sha256"] for j in jobs] for f in frames]

    def movie():
        for i, index in enumerate(frames):
            page = compose(jobs, plan, i)
            little = cv.resize(page, (960, 540), interpolation=cv.INTER_AREA)
            reference.append([np.rint(p/257).astype(np.uint8) for p in panels(little)])
            if index == series["favourite"]:
                preview = cv.resize(page, (1600, 900), interpolation=cv.INTER_AREA)
                save(target/"compare.png", srgb8(preview.astype(np.float32)/65535))
            if not i or (i+1) % 12 == 0 or i+1 == len(frames):
                print("Composing", series["id"], i+1, "of", len(frames), flush=True)
            yield page

    with TemporaryDirectory(dir=target) as tmp:
        mix = Path(tmp)/"source.wav"
        path = Path(tmp)/"compare.mp4"
        make_mix(mix, root/series["film"], plan["source"], frames, 24)
        transcode(path, movie(), plan["width"], plan["height"], len(frames), 24, mix, threads=2)
        require(len(reference) == len(frames), "Missing reference frames")
        panels_mae = check_video(path, reference)
        raw = audio(mix)
        require(len(raw) == 2000*len(frames), "Unexpected number of audio samples")
        sync = sound_match(raw, audio(path))
        key = dict(schema="rg-comparison-film/1", plan=plan, sourceFrames=hashes, mix=checksum(mix),
                   video=checksum(path), bytes=path.stat().st_size, audio=sync, panelMAE=panels_mae)
        path.replace(target/"compare.mp4")
    write(target/"compare.json", key)
    print("Verified", series["id"], len(frames), "frames, max panel MAE",
          round(max(map(max, panels_mae)), 3), "audio", sync, flush=True)
    return key


def verify(key, plan, frames, path):
    """Match the local link and every source receipt to this study."""
    require(key["schema"] == "rg-comparison-film/1" and key["plan"] == plan and
            key["sourceFrames"] == frames, "Source mismatch in three-column comparison")
    require(path.is_file() and key["bytes"] == path.stat().st_size and
            key["video"] == checksum(path), "Review movie changed")
    scores = np.asarray(key["panelMAE"], dtype=np.float64)
    require(scores.shape == (len(plan["frames"]), 6) and np.isfinite(scores).all() and
            scores.min() >= 0 and scores.max() < 5, "Panel audit failed")
    sync = key["audio"]
    require(sync["samples"] == 2000*len(plan["frames"]) and sync["rate"] == 48000 and
            .95 <= sync["correlation"] <= 1.00001 and abs(sync["offsetSamples"]) <= 1,
            "Sound audit failed")
    return dict(sections=plan["sections"], peakMAE=float(scores.max()), audio=sync,
                bytes=key["bytes"], sha256=key["video"], mix=key["mix"])


def for_series(root, target, series, jobs, frames):
    """Generate an absent comparison or validate its recorded evidence."""
    receipt = target/"compare.json"
    if not receipt.is_file():
        render(root, target, series, jobs, frames)
    plan = layout(series, jobs, frames)
    hashes = [[j.receipt(f)["png"]["sha256"] for j in jobs] for f in frames]
    key = read(receipt)
    with TemporaryDirectory(dir=target) as tmp:
        mix = Path(tmp)/"source.wav"
        make_mix(mix, root/series["film"], plan["source"], frames, 24)
        require(key["mix"] == checksum(mix), "Comparison soundtrack changed")
    return verify(key, plan, hashes, target/"compare.mp4")


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--plan", type=Path, default=Path("scripts/render_analysis/study.json"))
    parser.add_argument("series", nargs="+", choices=("bellhd", "bell4k", "roomhd", "room4k"))
    args = parser.parse_args()
    cv.setNumThreads(1)
    for name in args.series:
        film = next(f for f in read(args.plan)["films"] if f["id"] == name)
        jobs = [Job(args.root/p) for p in film["paths"]]
        frames = sorted(jobs[0].indices)
        expected = list(range(120)) if name.startswith("bell") else [
            i for a, b in [(195, 206), (348, 359), (571, 585), (594, 605)] for i in range(a, b+1)]
        require(frames == expected and all(j.indices == set(expected) for j in jobs),
                "Expected the same complete selection from each renderer")
        render(args.root, args.root/"report"/"proofs"/name, film, jobs, frames)


if __name__ == "__main__":
    main()
