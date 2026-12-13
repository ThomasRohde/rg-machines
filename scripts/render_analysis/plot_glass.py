"""Transmittance of the actual glass measured from EXR, in scene-linear RGB."""
from argparse import ArgumentParser
from pathlib import Path
import numpy as np

from .jobs import read, require, cv
from .media import Image, ImageDraw, font


def verify(folder):
    control, native = read(folder / "cycles.json"), read(folder / "native.json")
    require(control["build"] == native["build"] and len(native["rows"]) == 42 and
            control["engine"] == "Cycles CPU" and control["samples"] == 512, "Wrong Cycles control")
    samples = [v for v in control["rows"] if v["thickness"] is not None]
    for angle in (0, 15, 30, 45, 60, 72):
        p = cv.imread(str(folder / f"glass-{angle:02}.exr"), cv.IMREAD_UNCHANGED)
        require(p.shape == (16, 160, 3) and np.isfinite(p).all(), "Bad linear pane measurement")
        rows = [v for v in control["rows"] if v["angle"] == angle]
        require([v["thickness"] for v in rows] == [None, 0, 1, 4, 8, 16, 24, 32], "Wrong pane set")
        for i, row in enumerate(rows):
            mean = np.mean(p[2:-2, i*20+4:(i+1)*20-4, ::-1], axis=(0, 1), dtype=np.float64)
            require(np.max(np.abs(mean-row["rgb"])) < 2e-6, "EXR disagrees with Blender")
    for first, last in zip(samples, native["rows"], strict=True):
        require(first["angle"] == last["angle"] and first["thickness"] == last["mm"] and
                np.max(np.abs(np.array(first["rgb"])-last["reference"])) < 1e-8, "Unexpected pane")
    return native


def paint(v, target):
    bg, ink, sub, grid = "#f3f0e9", "#152e33", "#46616a", "#d6d5cc"
    copper, teal, blue = "#b75632", "#00816d", "#226ca2"
    image = Image.new("RGB", (1220, 750), bg)
    d = ImageDraw.Draw(image)

    def label(x, y, msg, size=15, color=ink, strong=False, anchor="la"):
        d.text((x, y), msg, font=font(size, strong), fill=color, anchor=anchor)

    label(38, 24, "RG    /    OPTICAL BENCH                                     06     GLASS", 14, sub, True)
    label(38, 49, "How much light passes through the glass?", 32, ink, True)
    label(38, 106, "The marble material on parallel panes. A white light behind each pane supplies one unit of radiance.", 17, sub)
    for x, angle in zip([38, 640], [0, 60]):
        label(x, 164, f"Transmission at {angle}° incidence", 19, ink, True)
        for k in range(6):
            y = 436-43*k
            d.line((x+44, y, x+521, y), fill=grid)
            label(x+35, y, f"{k/5:g}", 14, sub, anchor="rm")
        rows = [r for r in v["rows"] if r["angle"] == angle]
        for j, color in enumerate([copper, teal, blue]):
            points = [(x+56 + r["mm"]*14, 436-215*r["native"][j]) for r in rows]
            d.line(points, fill=color, width=3)
            for r, (xx, _) in zip(rows, points, strict=True):
                y = 436-215*r["reference"][j]
                d.ellipse((xx-4, y-4, xx+4, y+4), fill=bg, outline=color, width=2)
        for r in rows:
            if r["mm"] != 1:
                label(x+56+r["mm"]*14, 451, str(int(r["mm"])), 14, sub, anchor="ma")
        label(x+284, 479, "Thickness (mm)", 14, sub, True, "ma")
    label(38, 536, "Linear RGB error", 18, ink, True)
    label(38, 567, "Mean over 42 panes", 15, sub)
    for y, title, key, color in [(535, "Full tint at each face", "before", copper),
                                 (574, "Split across two faces", "after", teal)]:
        label(269, y, title, 16, ink)
        x = 485 + 530*v[key]/v["before"]
        d.rectangle((485, y+4, x, y+17), fill=color)
        label(x+13, y, f"{v[key]:.6f}", 16, color, True)
    label(38, 640, "Circles show Cycles at 512 samples. Lines show the native interface model. Zero means no volume absorption.", 16, ink, True)
    label(38, 676, "Each measurement averages 144 pixels. The two-face calculation includes Fresnel losses and up to four internal reflections.", 15, sub)
    label(38, 704, "The plate test isolates glass. It excludes the curved surface, moving highlights and coloured ribbon inside the marble.", 15, sub)
    image.save(target)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    folder = parser.parse_args().folder
    result = verify(folder)
    paint(result, folder / "glass.png")
    print("Pane chart passed", result["before"], result["after"], result["peak"])
