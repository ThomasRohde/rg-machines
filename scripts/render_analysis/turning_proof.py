"""Paired film-window intervention on smooth normals, under a fixed ray program."""
from argparse import ArgumentParser
from pathlib import Path
from .detail import measure
from .finish_proof import soften
from .jobs import cv, np, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .room_light import difference

# Fixed subwindows in the original 1080p crops, doubled for 4K.
# Include the silhouette, stem, stem reflection and adjacent background.
CROWN = {56: (114, 6, 124, 96), 91: (104, 0, 110, 88)}
RAY = "film-slope-queue"


def same_program(before, after):
    """Available memory varies per process. All other device properties must agree."""
    def identity(v, label):
        require(v["smooth"] == label and [r["kernel"] for r in v["renders"]] == [RAY],
                "Incorrect normal control")
        device = dict(v["device"])
        device.pop("initialFreeMib", None)
        return {**v, "device": device, "smooth": None}
    require(identity(before, "meridian") == identity(after, "angle"),
            "Changed ray program, geometry count, camera, sample count or device")


def compare(first, repeat, old, new, bounds):
    x, y, w, h = bounds
    require(first.shape == repeat.shape == old.shape == new.shape
            and 0 <= x < x+w <= first.shape[1] and 0 <= y < y+h <= first.shape[0],
            "Unequal crops or invalid crown window")
    a, b, u, v = map(soften, [first, repeat, old, new])
    target = (a+b)*.5

    def scores(cut):
        def stats(d):
            z = np.abs(d[cut])
            return dict(mae=float(z.mean()), p99=float(np.percentile(z, 99)),
                        rms=float(np.mean(z**2)**.5))
        return dict(meridian=stats(u-target), angle=stats(v-target), repeat=stats(b-a),
                    difference=stats(v-u))

    region = np.s_[y:y+h, x:x+w]
    return (dict(box=list(bounds), whole=scores(np.s_[:, :]), knob=scores(region)),
            ([image[region] for image in (first, old, new)], [(u-target)[region], (v-target)[region]]))


def meshes(checks, source):
    reference = checks/"raw-detail-hd"
    captured = read(reference/"turnings.json")
    score = read(checks/"turning-weights.json")
    require(captured["schema"] == "rg-turning/1" and score["schema"] == "rg-turning-scores/1"
            and score["build"] == captured["build"] and score["source"] == captured["source"] == source
            and score["job"] == captured["job"] == checksum(reference/"job.json")
            and len(score["rows"]) == len(captured["cases"]) == 10, "Mismatched geometry check")
    for a, b in zip(score["rows"], captured["cases"], strict=True):
        require(a["vertices"] == sum(map(len, b["normals"])) and a["name"] == b["name"] and
                a["steps"] == b["steps"] and b["quads"][0] > 0 and b["quads"][1] == 0 and
                a["weighted"]["peak"] < 6e-5 and a["weighted"]["rms"]*10 < a["original"]["rms"],
                "Unexpected mesh correspondence")
    return dict(**score, sha256=checksum(reference/"turnings.json"))


def evidence(checks):
    source, rows, pictures, raw = None, [], [], []
    for size, scale in (("hd", 1), ("4k", 2)):
        ref = checks/f"raw-detail-{size}"
        folders = [checks/f"{label}-{size}" for label in ("meridian", "angle")]
        same_program(*(read(d/"native.json") for d in folders))
        (a, old), (b, new) = [measure(ref, d) for d in folders]
        require([a, b] == [read(d/"detail.json") for d in folders], "Raw capture changed")
        cfg = a["control"]
        if not source:
            source = cfg["source"]
        indices = [r["index"] for r in a["rows"]]
        require(source == cfg["source"] and cfg == b["control"] and cfg["samples"] == 512
                and cfg["width"] == scale*1920 and a["cycles"] == b["cycles"]
                and indices == ([14, 41, 56, 91] if size == "hd" else [56, 91]), "Mismatched groups")
        raw.append(dict(size=size, meridian=a, angle=b))
        for i, first, second in zip(indices, old, new, strict=True):
            if i not in CROWN:
                continue
            bounds = [x*scale for x in CROWN[i]]
            metrics, views = compare(first["original"], first["repeat"], first[RAY], second[RAY], bounds)
            rows.append(dict(size=size, scale=scale, index=i, **metrics))
            pictures.append(views)
    return dict(schema="rg-turning-study/1", source=source, mesh=meshes(checks, source),
                rows=rows, raw=raw), pictures


def draw(info, tiles, path):
    pitch, start = 270, 162
    out = Image.new("RGB", (5*pitch+42, start+4*286+42), "#10252a")
    d = ImageDraw.Draw(out)

    def label(x, y, s, px=17, bold=False, color="#e8f5ef"):
        d.text((x, y), s, font=font(px, bold), fill=color)

    label(26, 18, "Curvature in the brass     /     512 samples per pixel", 29, True)
    label(26, 65, "Both Rust surfaces use the same camera samples and ray program. The first column shows one of two Cycles exposures.", 18)
    label(26, 96, "The maps compare smoothed luma to their mean. The scale runs from 12 levels too dark in blue to 12 too bright in amber.", 17, False, "#9edac8")
    for j, (row, (rgb, residual)) in enumerate(zip(info["rows"], tiles, strict=True)):
        y = start+j*286
        size = "4K" if row["scale"] == 2 else "1080p"
        mag = 2//row["scale"]
        title = [f"F{row['index']}    /    {size}   ×{mag}", "Profile average", "Corner angles",
                 "Profile error", "Corner error"]
        a = row["knob"]
        for k, frame in enumerate([*(srgb8(v) for v in rgb), *(difference(d) for d in residual)]):
            x = 26+pitch*k
            label(x, y, title[k], 19, True)
            h, w = frame.shape[:2]
            image = Image.fromarray(frame).resize((w*mag, h*mag), Image.Resampling.NEAREST)
            out.paste(image, (x, y+34))
            if k == 0:
                detail = f"Cycles    /    {w} × {h} px"
            elif k < 3:
                detail = f"Mean error    {a[['meridian', 'angle'][k-1]]['mae']:.3f}"
            else:
                detail = f"99th percentile    {a[['meridian', 'angle'][k-3]]['p99']:.2f}"
            label(x, y+234, detail, 17, False, "#a9d8cb")
    out.save(path, compress_level=5)


def verified(root, source):
    checks = root/"checks"
    chart = checks/"turning-comparison.png"
    data, _ = evidence(checks)
    report = read(checks/"turning-comparison.json")
    require(source == data["source"] and report == {**data, "image": checksum(chart)},
            "Unexpected normal comparison")
    knob = data["rows"][-1]["knob"]
    count = sum(r["vertices"] for r in data["mesh"]["rows"])
    return ("Curvature", "How is the knob shaped by its reflection?",
            f"On {count:,} vertices we checked how Blender weights the adjacent faces. With the "
            "same 512 sample positions and the same GPU program, changing the smooth normals "
            f"takes the 4K frame 91 knob error from {knob['meridian']['mae']:.3f} to "
            f"{knob['angle']['mae']:.3f} levels. The full windows are included in the measurements. "
            "The 1080p close-ups show each pixel twice in each direction.", chart, report)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    args = parser.parse_args()
    cv.setNumThreads(1)
    checks = args.root/"checks"
    info, tiles = evidence(checks)
    path = checks/"turning-comparison.png"
    draw(info, tiles, path)
    write(path.with_suffix(".json"), dict(**info, image=checksum(path)))
    for row in info["rows"]:
        for scope in ("whole", "knob"):
            result = row[scope]
            print(row["size"], row["index"], scope, {k: round(v["mae"], 5) for k,v in result.items()})


if __name__ == "__main__":
    main()
