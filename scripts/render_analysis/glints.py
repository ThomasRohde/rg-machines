"""Assess sampling noise separately from renderer bias on a single moving exposure.

All inputs predate any display transform, clamp in the viewer or neural
denoising. The target is a separate fixed-budget Cycles render. Intensities
are scene-linear. Only the diagnostic montage applies a viewing curve.
"""
from argparse import ArgumentParser
from pathlib import Path
from .jobs import cv, np, read, require, write
from .marble_lab import central_disk, smooth
from .media import Image, ImageDraw, checksum, font

LUMA = np.array([.2126, .7152, .0722])


def measurements(y, target, region):
    require(y.ndim == 3 and y.shape[1:] == target.shape == region.shape and y.shape[0] > 1
            and region.any() and np.isfinite(y).all() and np.isfinite(target).all(), "Bad luminance trial")
    values = y[:, region].astype(float)
    ref = target[region].astype(float)
    mean = values.mean(axis=0)
    sigma = values.std(axis=0, ddof=1)
    trial_error = values - ref
    total = values.mean(axis=1)
    reference = float(ref.mean())
    worst = np.abs(trial_error).max(axis=1)
    return dict(pixels=int(region.sum()), target=reference, mean=float(total.mean()),
                spread=float(total.std(ddof=1)), bias=float((mean-ref).mean()),
                meanMapRMSE=float(np.mean((mean-ref)**2)**.5),
                rmsNoise=float(np.mean(sigma**2)**.5), medianNoise=float(np.median(sigma)),
                rmsError=float(np.mean(trial_error**2)**.5),
                meanAE=float(np.mean(abs(trial_error))), maximum=float(abs(trial_error).max()),
                seeds=total.tolist(), outliers=worst.tolist())


def evaluate(raw, target):
    y = raw.astype(np.float64) @ LUMA
    ref = target.astype(np.float64) @ LUMA
    mask = central_disk()
    hot = smooth(ref) > 1.
    regions = dict(disk=mask, glints=mask & hot, body=mask & ~hot)
    return {name: measurements(y, ref, area) for name, area in regions.items()}


def chart(path, result, raw):
    """Select the first draw before computing any errors."""
    size = 276
    panel = Image.new("RGB", (946, 816), "#11252b")
    draw = ImageDraw.Draw(panel)

    def label(x, y, text, n=18, primary=False):
        draw.text((x, y), text, font=font(n, primary), fill="#f3f5ef" if primary else "#b1ddd3")

    def tone(rgb):
        a = np.maximum(0., rgb)
        return a/(1.+a)

    def image(a, x, y):
        rgb = (np.clip(a, 0, 1) * 255).round().astype(np.uint8)
        tile = Image.fromarray(rgb).resize((size, size), Image.Resampling.BICUBIC)
        panel.paste(tile, (x, y))

    label(27, 16, "Glass and the window reflections", 32, True)
    label(28, 62, f"F014   /   {result['samples']} paths per pixel   /   {result['seeds']} sampler seeds   /   No denoising", 19)
    for k, (title, values) in enumerate(zip(("Cycles", "Rust · "+result["kernel"]), raw, strict=True)):
        y = 116+k*320
        for x, name in [(28, title+"   /   first"), (336, "Mean of all trials"), (644, "Standard deviation of Y")]:
            label(x, y-27, name, 16, True)
        image(tone(values[0])**(1/2.2), 28, y)
        image(tone(values.mean(axis=0))**(1/2.2), 336, y)
        noise = (values @ LUMA).std(axis=0, ddof=1)
        signal = np.log1p(100*noise) / np.log(101.)
        heat = cv.applyColorMap((signal.clip(0, 1)*255).round().astype(np.uint8), cv.COLORMAP_INFERNO)
        image(heat[:, :, ::-1]/255., 644, y)
    label(27, 740, "Linear RGB displayed with x / (1 + x) and gamma 2.2. The heat scale is log(1 + 100 σ).", 17)
    label(27, 768, "Noise scale in linear luminance", 16)
    axis = np.repeat(np.arange(256, dtype=np.uint8)[None, :], 14, axis=0)
    colors = cv.applyColorMap(axis, cv.COLORMAP_INFERNO)[:, :, ::-1]
    panel.paste(Image.fromarray(colors).resize((440, 14)), (333, 772))
    for value in (0, .01, .1, 1):
        x = 333 + round(440*np.log1p(value*100)/np.log(101))
        label(x-7, 787, f"{value:g}", 14)
    panel.save(path)


def analyze(base, path):
    control, native_control = read(base / "control.json"), read(path / "control.json")
    require(control == {**native_control, "kernel": control["kernel"]}, "Mismatched controls")
    cycles, native = read(base / "cycles.json"), read(path / "native.json")
    n, budget = control["seeds"], control["samples"]
    require(cycles["frame"] == native["frame"] == control["frame"] == 14 and
            cycles["crop"] == native["crop"] == control["crop"] == [840, 252, 200, 200] and
            cycles["sampleLimit"] == native["sampleLimit"] == budget and
            native["kernel"] == native_control["kernel"] and 8 <= n <= 64,
            "Mismatched seed trial")
    names = [f"seed-{i:02}" for i in range(n)]
    require([c["name"] for c in cycles["cases"]] == names + ["target"]
            and [c["name"] for c in native["cases"]] == names, "Missing seed cases")
    for cases, mask in ((cycles["cases"], 0x7fffffff), (native["cases"], 0xffffffff)):
        for i, record in enumerate(cases):
            expected = control["materialSeed"] ^ ((0x9e3779b9 * i) & 0x7fffffff)
            require(record["studio"] and record["inlay"] and record["scramble"] == (expected & mask),
                    "Geometry or sampler seed changed")
    require(len({c["triangles"] for c in native["cases"]}) == 1
            and all(c["samples"] == budget for c in cycles["cases"][:-1])
            and cycles["cases"][-1]["samples"] == 4096, "Unexpected reference")
    info = dict(schema="rg-glint/1", **native_control, shaders=native["shaders"],
                cycles=cycles["build"], sha256={}, targetSamples=4096)

    def decode(file):
        info["sha256"][file.name] = checksum(file)
        if file.suffix == ".exr":
            arr = cv.imread(str(file), cv.IMREAD_UNCHANGED)
            require(arr is not None, f"Bad EXR {file}")
            img = arr[:, :, ::-1].copy()
        else:
            img = np.fromfile(file, dtype="<f4").reshape((200, 200, 3))
        require(img.shape == (200, 200, 3) and img.dtype == np.float32
                and np.isfinite(img).all(), f"Invalid linear pixels {file}")
        return img

    reference = decode(base / "target.exr")
    images = []
    for key, folder, ext in (("blender", base, ".exr"), ("native", path, ".f32")):
        raw = np.stack([decode(folder / (k + ext)) for k in names])
        info[key] = evaluate(raw, reference)
        images.append(raw)
        for label, region in info[key].items():
            print(key, label, region["pixels"], "RMS noise", round(region["rmsNoise"], 6),
                  "to target", round(region["rmsError"], 6), "bias", round(region["bias"], 6))
    chart(path / "variance.png", info, images)
    write(path / "variance.json", info)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("candidate", type=Path)
    args = parser.parse_args()
    cv.setNumThreads(1)
    analyze(args.reference, args.candidate)
