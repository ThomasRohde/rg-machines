"""What can be seen through each finish before any neural filtering?"""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from .display_check import processor
from .jobs import Job, cv, np, read, require, write
from .media import Image, ImageDraw, font, checksum, srgb8
from .metrics import y709


def compare(original, repeat, sample, *, matched=False):
    """Use two independently scrambled readings to estimate signal power.

    The fitted detail slope measures the component that follows reproducible
    detail. Blur, shape, colour or optical model differences can all change it.
    """
    require(original.shape == repeat.shape == sample.shape and original.ndim == 3 and
            original.shape[2] == 3 and min(original.shape[:2]) >= 12, "Invalid comparison")
    clean = [y709(x).astype(np.float64) * 255 for x in (original, repeat, sample)]
    require(all(np.isfinite(a).all() for a in clean), "Invalid display pixels")
    a, b, test = clean
    smooth = [cv.GaussianBlur(x, (0, 0), 1.5) for x in clean]
    p, q, d = [x-y for x, y in zip(clean, smooth, strict=True)]
    power = (p*q).mean()
    # A Cycles variant can share the original camera and light samples.
    # Measure it only against the independent scramble to avoid counting
    # their common noise as real detail. Use both for independent paths.
    signal = q if matched else (p+q)*.5
    slope = float((d*signal).mean() / power) if power > 1e-6 else None
    return dict(mae=float(np.abs(test-a).mean()), bias=float((test-(a+b)/2).mean()),
                smooth=float(np.abs(smooth[2]-(smooth[0]+smooth[1])/2).mean()),
                detailPower=float(power), slope=slope)


def config(folder):
    c = read(folder/"control.json")
    spec = read(folder/"job.json")
    data = (folder/"job.json").read_bytes()
    token = f'"experiment":"{spec["experiment"]}"'.encode()
    canonical = data.replace(token, b'"experiment":"fixed"')
    require(data.count(token) == 1 and c["scene"] == sha256(canonical).hexdigest()
            and c["kernels"][0] == spec["experiment"] and spec["contract"] == "rg-scene/1"
            and spec["rate"] == 24 and spec["denoiser"] == "off", "Changed job")
    require(c["schema"] == "rg-detail/1" and c["poses"] == checksum(folder/"job.f32")
            and c["device"] == "OPTIX" and c["shutter"] == 90
            and all(c[k] == spec[k] for k in ("seed", "samples", "width", "height", "device", "shutter"))
            and [r[0] for r in c["windows"]] == spec["frames"] and not spec["exposure"],
            "Mismatched sensor settings")
    return c


def check_controls(records, labels, cfg):
    """Check that the requested changes were the only changed parameters."""
    require([r["name"] for r in records] == labels and all(r["samples"] == cfg["samples"] for r in records),
            "Wrong Cycles interventions")
    original = records[0]
    seed = cfg["seed"] & 0x7fffffff
    require(len(original["bump"]) >= 3 and all(v > 0 for v in original["bump"]) and
            original["glossy"] > 0, "Missing bump or glossy control")
    for row in records:
        name = row["name"]
        require(row["scramble"] == (seed ^ 0x57347913 if name == "repeat" else seed)
                and row["glossy"] == (0 if name == "unblurred" else original["glossy"])
                and len(row["bump"]) == len(original["bump"])
                and (all(v == 0 for v in row["bump"]) if name == "no-bump" else row["bump"] == original["bump"])
                and abs(row["anisotropy"] - (0 if name == "isotropic" else .38)) < 1e-5,
                "Unexpected changes in " + name)


def cases(ref, dst):
    cfg = config(dst)
    require({**config(ref), "kernels": cfg["kernels"]} == cfg, "Different raw sensor cases")
    cycles, native = read(ref/"cycles.json"), read(dst/"native.json")
    require(cycles["schema"] == "rg-detail-cycles/1" and native["schema"] == "rg-detail-native/1"
            and cfg["windows"] == cycles["windows"] == native["windows"]
            and cfg["samples"] == native["samples"] and cfg["seed"] == native["seed"]
            and [r["kernel"] for r in native["renders"]] == cfg["kernels"]
            and len({r["triangles"] for r in native["renders"]}) == 1, "Different captures")
    cpu, version = processor()

    def grade(rgb):
        require(np.isfinite(rgb).all(), "Nonfinite radiance")
        display = rgb.copy(order="C")
        cpu.applyRGB(display)
        return np.clip(display, 0, 1)

    for i, x, y, w, h in cfg["windows"]:
        labels = ["original", "repeat", "no-bump", "unblurred"]
        if i in (50, 56, 91):
            labels.append("isotropic")
        records = [r for r in cycles["cases"] if r["frame"] == i]
        check_controls(records, labels, cfg)
        images, digests = {}, {}
        for case in records:
            name = case["name"]
            path = ref/f"{name}-{i}.exr"
            require(case["sha256"] == checksum(path), "Cycles capture changed")
            img = cv.imread(str(path), cv.IMREAD_UNCHANGED)
            require(img is not None and img.dtype == np.float32 and img.shape == (h, w, 3),
                    "Unexpected crop dimensions")
            images[name] = grade(cv.cvtColor(img, cv.COLOR_BGR2RGB))
            digests[name] = case["sha256"]
        for name in cfg["kernels"]:
            path = dst/f"{name}-{i}.f32"
            require(path.stat().st_size == w*h*12, "Incomplete native capture")
            images[name] = grade(np.fromfile(path, dtype="<f4").reshape(h, w, 3))
            digests[name] = checksum(path)
        # Native and Cycles spot tests above are unfiltered. Keep the two
        # actual delivery references clearly separate.
        suffix = "hd" if cfg["width"] == 1920 else "4k"
        for label, study in [("cycles-96", "baseline"), ("cycles-512", "ref512")]:
            job = Job(dst.parent.parent / f"{study}-{suffix}" / "blender-01")
            require(cfg["source"] == job.spec["input"] and job.shape == (cfg["height"], cfg["width"], 3)
                    and job.settings["shutter"] == cfg["shutter"] and job.settings["rate"] == 24
                    and not job.settings["exposure"], "Different delivery settings")
            if i in job.indices:
                receipt = job.receipt(i)
                images[label] = job.pixels(receipt)[y:y+h, x:x+w].copy()
                digests[label] = receipt["png"]["sha256"]
        yield dict(index=i, box=[x, y, w, h], sha256=digests, processor=version,
                   cases={name: compare(images["original"], images["repeat"], value,
                                        matched=name not in cfg["kernels"] and name != "repeat")
                          for name, value in images.items()}), images


def measure(ref, dst):
    data = list(cases(ref, dst))
    results = dict(schema="rg-detail-scores/1", control=config(dst), cycles=checksum(ref/"cycles.json"),
                   native=checksum(dst/"native.json"), rows=[row for row, _ in data])
    return results, [x for _, x in data]


def plot(data, frames, path):
    cfg = data["control"]
    choices = {"original": "Cycles", "repeat": "Another scramble", "no-bump": "No bump",
               "unblurred": "No glossy filter", "isotropic": "Isotropic",
               "cycles-96": "Cycles delivery", "cycles-512": "Cycles reference"}
    order = ["original", "repeat", *cfg["kernels"], "cycles-96"]
    w = max(r["box"][2] for r in data["rows"])
    height = sum(r["box"][3]+116 for r in data["rows"])
    printout = Image.new("RGB", ((w+14)*len(order)+42, height+135), "#10252a")
    draw = ImageDraw.Draw(printout)

    def label(x, y, s, size=17, colour="#deebea", strong=False):
        draw.text((x, y), s, font=font(size, strong), fill=colour)

    label(26, 18, f"Surface detail before denoising     /     {cfg['samples']} paths per pixel", 27, strong=True)
    label(26, 60, "Native pixel scale. The right column is the filtered 96-sample Cycles film. "
                  "Its sample count varies by pixel.", 18)
    y = 110
    for row, samples in zip(data["rows"], frames, strict=True):
        _, _, rw, rh = row["box"]
        label(26, y, f"F{row['index']:03}     {rw} × {rh}", 19, "#a2dad4", True)
        for k, name in enumerate(order):
            x = 26+k*(w+14)
            label(x, y+31, choices.get(name, name.removesuffix("-queue")), 17, strong=True)
            printout.paste(Image.fromarray(srgb8(samples[name])), (x, y+59))
            s = row["cases"][name]
            if name == "original":
                label(x, y+rh+66, "Comparison frame", 16)
                continue
            if name == "repeat":
                label(x, y+rh+66, f"Noise MAE {s['mae']:.3f}", 16)
                continue
            gain = "—" if s["slope"] is None else f"{s['slope']:.3f}"
            label(x, y+rh+66, f"MAE {s['mae']:.3f}    ·    detail {gain}", 16)
        y += rh+116
    printout.save(path, compress_level=3)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    cv.setNumThreads(1)
    data, frames = measure(args.reference, args.output)
    write(args.output/"detail.json", data)
    plot(data, frames, args.output/"detail.png")
    for row in data["rows"]:
        print("Frame", row["index"])
        for name, m in row["cases"].items():
            print(f"{name:28} {m['mae']:6.3f} {m['bias']:+7.3f} {m['smooth']:6.3f}   {m['slope']}")


if __name__ == "__main__":
    main()
