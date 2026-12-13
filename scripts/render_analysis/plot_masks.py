"""Visualize the independent shutter controls from the film_shutter example."""
import argparse
from pathlib import Path

from .jobs import cv, np, read, require, write
from .media import Image, ImageDraw, font


def plot(path, target):
    require(len(read(path / "motion.json")["measurements"]) > 0, "Missing motion tests")
    w, h = 246, 197
    frames = [(14, 942, 354), (41, 801, 493), (50, 721, 393), (50, 339, 585)]
    names = ["still", "bodies", "camera", "default", "slices", "reverse"]
    labels = ["Frozen", "Bodies only", "Camera only", "Both in kernel", "9 fixed poses", "Reverse bodies"]
    page = Image.new("RGB", (len(names) * (w + 5) + 4, len(frames) * (h + 28) + 36), "#153637")
    draw = ImageDraw.Draw(page)
    for k, label in enumerate(labels):
        draw.text((7 + k * (w + 5), 7), label, font=font(16, True), fill="#f7fcf8")
    measured = []
    for row, (frame, x, y) in enumerate(frames):
        def read_mask(name):
            mask = cv.imread(str(path / f"{frame}-{name}.png"), cv.IMREAD_UNCHANGED)
            require(mask is not None and mask.shape == (1080, 1920) and mask.dtype == np.uint16,
                    f"Bad motion mask for frame {frame}")
            return mask[y-h//2:y-h//2+h, x-w//2:x-w//2+w].astype(float) / 65535
        reference = read_mask("slices")
        total = reference.sum()
        require(total > 0, "Empty reference")
        regions = {}
        for k, name in enumerate(names):
            mask = read_mask(name)
            u, v = 4 + (w + 5) * k, 36 + row * (h + 28)
            page.paste(Image.fromarray((mask * 255).round().astype("uint8")), (u, v))
            area_error = float(abs(mask - reference).sum() / total)
            regions[name] = area_error
            draw.text((u, v + h + 2), f"F{frame:03}    {area_error:.1%} area error",
                      font=font(14), fill="#c9e6d9")
        measured.append(dict(frame=frame, x=x, y=y, area=float(total), fractionalAreaError=regions))
    page.save(target)
    write(target.with_suffix(".json"), dict(width=w, height=h, samples=measured))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    cv.setNumThreads(1)
    plot(args.path, args.out or args.path / "isolate.png")
