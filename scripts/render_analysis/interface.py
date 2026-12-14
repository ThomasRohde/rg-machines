"""An identical moving glass crop for each lamp and roughness experiment."""
from argparse import ArgumentParser
from pathlib import Path
from .jobs import cv, np, read, require, write
from .marble_lab import central_disk, smooth, stats
from .media import Image, ImageDraw, checksum, font

CASES = (
    ("closed-queue", "No filter"),
    ("light-filter-queue", "Filter 0.125"),
    ("soft-filter-queue", "Filter 0.25"),
    ("panel-soft-queue", "0.25 + panels"),
    ("panel-glass-queue", "0.5 + panels"),
    ("panel-all-queue", "All + panels"),
)


def measure(checks, source):
    reference = checks / "marble-1" / "full.exr"
    first = read(checks / "marble-1" / "comparison.json")
    rgb = cv.imread(str(reference), cv.IMREAD_UNCHANGED)[:, :, ::-1].copy()
    require(first["source"] == source and first["sha256"]["full.exr"] == checksum(reference)
            and rgb.shape == (200, 200, 3) and np.isfinite(rgb).all(), "Wrong glass reference")
    group = dict(schema="rg-interface/1", source=source, reference=checksum(reference), rows=[])
    images = [rgb]
    for name, title in CASES:
        case = checks / ("marble-" + name)
        row = read(case / "comparison.json")
        raw = case / "full.f32"
        if len(images) == 1:
            group["shaders"] = row["shaders"]
        require(row["frame"] == 14 and row["kernel"] == name and row["samples"] == 512
                and all(row[k] == first[k] for k in ("shutter", "poses", "source", "cycles", "crop"))
                and row["sha256"]["full.exr"] == group["reference"]
                and row["shaders"] == group["shaders"]
                and row["sha256"]["full.f32"] == checksum(raw), "Mismatched glass exposure")
        native = np.fromfile(raw, dtype="<f4").reshape(rgb.shape)
        require(np.isfinite(native).all(), "Nonfinite glass control")
        scores = stats(rgb, native, central_disk())
        require(scores == row["comparisons"]["full"], "Glass score changed")
        group["rows"].append(dict(name=name, title=title, digest=checksum(raw), comparison=scores,
                                  mae=float(np.mean(scores["smoothedMAE"]))))
        images.append(native)
    return group, images


def draw(group, images, destination):
    w = 212
    picture = Image.new("RGB", (w*len(images)+36, 669), "#10282c")
    p = ImageDraw.Draw(picture)
    def label(x, y, msg, size=16, strong=False):
        p.text((x, y), msg, font=font(size, strong), fill="#f3f5ef" if strong else "#b1ddd3")
    label(24, 14, "Glass after a diffuse bounce", 29, True)
    label(24, 57, "Moving marble   /   Frame 14   /   512 paths per pixel   /   No denoising   /   Same aperture, shutter and material seed")
    mask = central_disk()
    reference = images[0]
    for i, a in enumerate(images):
        x = i*w + 24
        label(x, 101, "Cycles" if not i else group["rows"][i-1]["title"], 17, True)
        diff = smooth(a) - smooth(reference)
        low = (.5 + diff * 4).clip(0, 1)
        if not i:
            low = .12 + .38 * mask[...,None] + np.zeros_like(low)
        for k, tile in enumerate((a.clip(0, 1)**(1/2.2), low)):
            picture.paste(Image.fromarray(np.rint(tile*255).astype(np.uint8)), (x, 134+k*210))
        if not i:
            label(x, 556, "Median blue ratio")
            label(x, 585, "Mean RGB error")
        else:
            row = group["rows"][i-1]
            label(x, 556, f"{row['comparison']['ratioSmooth'][2]:.4f}", 16, True)
            label(x, 585, f"{row['mae']:.5f}", 16, True)
    label(24, 626, "Top row uses gamma 2.2 for display. Signed linear residuals below use fourfold gain about grey. Scores use the marked disk after a 2 px Gaussian blur.")
    picture.save(destination)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("checks", type=Path)
    opt = parser.parse_args()
    checks = opt.checks
    cv.setNumThreads(1)
    source = read(checks / "marble-1" / "comparison.json")["source"]
    summary, images = measure(checks, source)
    write(checks / "glass-paths.json", summary)
    draw(summary, images, checks / "glass-paths.png")
    for row in summary["rows"]:
        print(row["title"], np.round(row["comparison"]["ratioSmooth"], 4), round(row["mae"], 6))


if __name__ == "__main__":
    main()
