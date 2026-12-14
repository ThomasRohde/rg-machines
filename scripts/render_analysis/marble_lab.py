"""Camera-matched interventions on the moving glass ball at frame 14.

The disk lies eight pixels inside the pinhole silhouette. Light background
pixels would otherwise make an interior error look artificially small.
"""
from argparse import ArgumentParser
from pathlib import Path
from .jobs import cv, np, read, require, write
from .media import checksum, Image, ImageDraw, font

PAIRED = ("bare", "isolated", "shell", "full")
TITLES = ["Glass only", "Glass and insert", "Shell in workshop", "Complete scene"]
VARIANTS = ("unclamped", "unblurred", "extended")


def central_disk():
    y, x = np.indices((200, 200))
    return (x - 101)**2 + (y - 99)**2 <= 55**2


def smooth(a):
    # Used only for a second, low-noise view of the same linear channel bias.
    return cv.GaussianBlur(a, (0, 0), 2)


def stats(ref, test, mask):
    r, t = ref[mask].astype(np.float64), test[mask].astype(np.float64)
    require(r.shape == t.shape and r.size and np.isfinite(r).all() and np.isfinite(t).all(),
            "Invalid glass pixels")
    a, b = smooth(ref)[mask], smooth(test)[mask]
    return dict(pixels=len(r), meanRef=r.mean(0).tolist(), meanTest=t.mean(0).tolist(),
                rgbMAE=np.abs(t - r).mean(0).tolist(), smoothedMAE=np.abs(b - a).mean(0).tolist(),
                ratioMedian=np.median((t + .001) / (r + .001), axis=0).tolist(),
                ratioSmooth=np.median((b + .001) / (a + .001), axis=0).tolist())


def chart(data, ref, test, output):
    w = 222
    img = Image.new("RGB", (4*w+32, 800), "#10282c")
    draw = ImageDraw.Draw(img)
    def label(x, y, text, size, bright=False):
        draw.text((x, y), text, font=font(size, bright), fill="#fcfcf8" if bright else "#b1ddd3")
    label(26, 12, "Inside the marble", 29, True)
    label(26, 53, f"F014   /   {data['samples']} paths per pixel   /   Linear RGB before denoising   /   Display gamma 2.2", 16)
    for i, name in enumerate(PAIRED):
        x = i*w + 27
        label(x, 90, TITLES[i], 17, True)
        a, b = ref[name], test[name]
        diff = smooth(b) - smooth(a)
        for j, tile in enumerate((a.clip(0, 1)**(1/2.2), b.clip(0, 1)**(1/2.2), (.5 + diff * 4).clip(0, 1))):
            img.paste(Image.fromarray((tile * 255).round().astype("uint8")), (x, 118 + j*204))
        rgb = data["comparisons"][name]["ratioSmooth"]
        label(x, 742, "    ".join(f"{r:.3f}" for r in rgb), 16, True)
    label(27, 772, "Cycles, native, signed difference ×4 about gray. Bottom figures show native / Cycles for R, G, B.", 15)
    img.save(output)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("candidate", type=Path)
    args = parser.parse_args()
    base, path = args.reference, args.candidate
    cv.setNumThreads(1)
    rb, rn = read(base / "control.json"), read(path / "control.json")
    require(rb == {**rn, "kernel": rb["kernel"]}, "Mismatched job controls")
    cycles, native = read(base / "cycles.json"), read(path / "native.json")
    require(cycles["frame"] == native["frame"] == rn["frame"] == 14 and
            cycles["crop"] == native["crop"] == rn["crop"] == [840, 252, 200, 200] and
            cycles["sampleLimit"] == native["sampleLimit"] == rn["samples"] and
            native["kernel"] == rn["kernel"], "Invalid lab configuration")
    info = dict(schema="rg-marble-comparison/1", **rn, shaders=native["shaders"],
                cycles=cycles["build"], sha256={}, comparisons={}, sensitivity={}, alternatives={})
    mask = central_disk()
    ref, test = {}, {}
    for key in PAIRED + VARIANTS:
        file = base / f"{key}.exr"
        info["sha256"][file.name] = checksum(file)
        pixels = cv.imread(str(file), cv.IMREAD_UNCHANGED)
        require(pixels is not None and pixels.shape == (200, 200, 3) and pixels.dtype == np.float32
                and np.isfinite(pixels).all(), f"Invalid EXR crop {key}")
        ref[key] = pixels[:, :, ::-1].copy()
    for key in PAIRED:
        file = path / f"{key}.f32"
        info["sha256"][file.name] = checksum(file)
        test[key] = np.fromfile(file, dtype="<f4").reshape((200, 200, 3))
        require(np.isfinite(test[key]).all(), "Nonfinite RGB")
        info["comparisons"][key] = stats(ref[key], test[key], mask)
        print(key, np.round(info["comparisons"][key]["ratioSmooth"], 4))
    for key in VARIANTS:
        info["sensitivity"][key] = stats(ref["full"], ref[key], mask)
        info["alternatives"][key] = stats(ref[key], test["full"], mask)
        print("Cycles sensitivity", key, np.round(info["sensitivity"][key]["ratioSmooth"], 4))
    write(path / "comparison.json", info)
    chart(info, ref, test, path / "glass-workshop.png")


if __name__ == "__main__":
    main()
