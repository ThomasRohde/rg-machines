"""A small bright highlight can dominate the mean of an otherwise dark marble.

All masks use fixed integer coordinates in the 200 by 200 raw sensor window.
Pool luminance *before* display transforms. These exploratory windows were
selected by looking at the marble. Never use them for whole-film rankings.
"""
from argparse import ArgumentParser
from pathlib import Path
from .glints import LUMA
from .jobs import cv, np, read, require, write
from .marble_lab import central_disk, smooth
from .media import Image, ImageDraw, checksum, font

CASES = (
    ("film-thin-queue", "Shell 0.25"),
    ("film-mid-queue", "Shell 0.375"),
    ("film-warp-queue", "Shell 0.50"),
)


def disk(x, y, radius):
    row, col = np.indices((200, 200))
    return (col-x)**2 + (row-y)**2 < radius**2


def regions():
    core = disk(96, 98, 16)
    top = disk(125, 53, 18)
    return dict(core=core, top=top, body=central_disk() & ~core & ~top)


def integrate(rgb):
    require(rgb.dtype in (np.float32, np.float64) and rgb.ndim == 4 and len(rgb)
            and rgb.shape[1:] == (200, 200, 3) and np.isfinite(rgb).all(), "Bad reflection captures")
    radiance = rgb.astype(np.float64) @ LUMA
    output = {}
    for name, mask in regions().items():
        y = radiance[:, mask]
        means = y.mean(axis=1)
        pooled = y.mean(axis=0)
        sigma = float(means.std(ddof=1)) if len(y) > 1 else None
        output[name] = dict(pixels=int(mask.sum()), mean=float(means.mean()), perSeed=means.tolist(),
                            minimum=float(means.min()), maximum=float(means.max()),
                            peakMeanPixel=float(pooled.max()), sampleSD=sigma)
    return output


def measure(checks, source):
    batch = checks / "glints-microglass"
    seeds = read(batch/"variance.json")
    first = checks/"marble-1"
    one = read(first/"comparison.json")
    common = ("frame", "source", "device", "poses", "cycles", "crop", "shutter")
    require(seeds["schema"] == "rg-glint/1" and one["schema"] == "rg-marble-comparison/1" and
            seeds["source"] == source and one["samples"] == 512 and seeds["frame"] == 14 and
            seeds["crop"] == [840, 252, 200, 200] and seeds["shutter"] == 90 and
            seeds["seeds"] == 24 and seeds["samples"] == 96 and seeds["targetSamples"] == 4096
            and all(seeds[k] == one[k] for k in common), "Different glass controls")
    data = dict(schema="rg-glass-light/1", source=source, controls=checksum(batch/"variance.json"),
                cases=[], windows=dict(core=[96, 98, 16], top=[125, 53, 18]))
    images = []

    def add(title, folder, report, files):
        values = []
        stamps = {}
        for file in files:
            path = folder / file
            stamps[file] = checksum(path)
            require(report["sha256"][file] == stamps[file], "Changed light measurement")
            if file.endswith(".f32"):
                v = np.fromfile(path, dtype="<f4").reshape((200,200,3))
            else:
                raw = cv.imread(str(path), cv.IMREAD_UNCHANGED)
                require(raw is not None and raw.dtype == np.float32, "Expected raw Cycles output")
                v = cv.cvtColor(raw, cv.COLOR_BGR2RGB)
            values.append(v)
        stack = np.stack(values)
        img = stack.mean(axis=0, dtype=np.float64)
        images.append(img)
        data["cases"].append(dict(name=title, sha256=stamps, luminance=integrate(stack)))

    add("Cycles · 512", first, one, ["full.exr"])
    add("Cycles · 24 × 96", batch, seeds, [f"seed-{i:02}.exr" for i in range(24)])
    add("Cycles · 4,096", batch, seeds, ["target.exr"])
    for kernel, title in CASES:
        case = checks / ("marble-"+kernel)
        native = read(case/"comparison.json")
        require(native["kernel"] == kernel and native["samples"] == one["samples"]
                and native["sha256"]["full.exr"] == one["sha256"]["full.exr"]
                and all(native[k] == one[k] for k in common), "Different camera or workshop")
        if "shaders" not in data:
            data["shaders"] = native["shaders"]
        require(data["shaders"] == native["shaders"], "Mixed research workers")
        add(title, case, native, ["full.f32"])
    for i, image in enumerate(images):
        # The single-seed reference is the third column. Measure the error
        # of each regional comparison against precisely the same exposure.
        delta = smooth(image) - smooth(images[2])
        data["cases"][i]["rgbError"] = {name: float(np.abs(delta[mask]).mean())
                                         for name, mask in regions().items()}
    return data, images


def draw(data, images, destination):
    page = Image.new("RGB", (1352, 846), "#10282b")
    d = ImageDraw.Draw(page)

    def label(x, y, msg, n=17, emphasis=False, color=None):
        d.text((x, y), msg, font=font(n, emphasis), fill=color or ("#fff5db" if emphasis else "#b1ddd3"))

    label(26, 13, "One moving reflection, six estimates", 30, True)
    label(26, 59, "F014    /    Linear light before denoising    /    Rust uses 512 paths with three different widths for the indirect glass lobe.")
    for j, (row, rgb) in enumerate(zip(data["cases"], images, strict=True)):
        x = j*218+28
        label(x, 101, row["name"], 19, True)
        mapped = (np.maximum(0., rgb)/(1.+np.maximum(0., rgb)))**(1/2.2)
        tile = Image.fromarray((mapped*255).round().astype(np.uint8))
        page.paste(tile, (x, 137))
        # A sixfold nearest-neighbour view, without resampling the measurements.
        page.paste(tile.crop((79,81,113,115)).resize((204,204), Image.Resampling.NEAREST), (x,347))
        if not j:
            for a, b, r in data["windows"].values():
                d.ellipse((x+a-r,137+b-r,x+a+r,137+b+r), outline="#f4cf77", width=1)
        for k, (name, area) in enumerate((("Inner", "core"), ("Upper", "top"), ("Body", "body"))):
            value = row["luminance"][area]["mean"]
            label(x, 563+25*k, name, 16)
            label(x+102, 563+25*k, f"{value:.5f}", 16, True)
    label(28, 664, "Inner mean for each 96-path Cycles trial", 18, True)
    numbers = data["cases"][1]["luminance"]["core"]
    top = float(np.ceil(max(numbers["maximum"], .4)*10)/10)
    for k in range(6):
        x = 56+int(1236*k/5)
        d.line((x, 714, x, 738), fill="#668a87")
        label(x-14, 745, f"{top*k/5:.2f}", 14)
    d.line((56,727,1292,727), fill="#759c96")
    x = 56+round(data["cases"][2]["luminance"]["core"]["mean"]*1236/top)
    d.line((x,701,x,741), fill="#fff5db", width=2)
    label(x+7, 681, "4,096", 15, True)
    last = []
    for value in sorted(numbers["perSeed"]):
        x = 56+round(value*1236/top)
        level = next((i for i, prev in enumerate(last) if x-prev >= 12), len(last))
        if level == len(last):
            last.append(x)
        last[level] = x
        y = 728-level*12
        d.ellipse((x-5,y-5,x+5,y+5), fill="#e1ae55", outline="#10282b")
    label(28, 789, "The lower crops show the inner reflection at 6×. All numbers are raw mean luminance. The body excludes both circles.", 16)
    label(28, 812, "Images use x / (1 + x) and gamma 2.2. The circles mark the measurement windows only on the first image.", 16)
    page.save(destination)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("checks", type=Path)
    folder = parser.parse_args().checks
    cv.setNumThreads(1)
    source = read(folder/"marble-1/control.json")["source"]
    data, images = measure(folder, source)
    write(folder/"glass-light.json", data)
    draw(data, images, folder/"glass-light.png")
    for r in data["cases"]:
        print(r["name"], *(round(v["mean"], 6) for v in r["luminance"].values()), r["rgbError"])


if __name__ == "__main__":
    main()
