"""Isolate display encoding from the estimator and its denoiser.

Render no rays. The pinned Rust display example and a real OpenColorIO CPU
processor both receive the same verified half-float scene-linear RGB values.
Use a separate in-memory image payload test for decoder colour management.
"""
from argparse import ArgumentParser
import math
import os
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from .jobs import Job, read, require, write, cv, np
from .media import ROOT, checksum

COLOUR = ROOT / ".tools/native/color"
BINARY = ROOT / "renderer/native/target/release/examples/display.exe"


def processor():
    import PyOpenColorIO as ocio
    source = "Linear Rec.709"
    look = ocio.LookTransform(src=source, dst=source, looks="AgX - Medium High Contrast")
    view = ocio.DisplayViewTransform(src=source, display="Rec.1886", view="AgX")
    group = ocio.GroupTransform()
    group.appendTransform(look)
    group.appendTransform(view)
    config = ocio.Config.CreateFromFile(str(COLOUR / "config.ocio"))
    return config.getProcessor(group).getDefaultCPUProcessor(), ocio.__version__


def signature():
    return {f.name: checksum(f) for f in [COLOUR/"config.ocio", COLOUR/"luts/AgX_Base_sRGB.cube",
                                          COLOUR/"luts/luminance_compensation_bt2020.cube", BINARY]}


def error(first, other):
    require(first.dtype == other.dtype == np.uint16 and first.shape == other.shape
            and first.ndim == 3 and first.shape[2] == 3 and first.size > 0,
            "Expected matched RGB16")
    delta = cv.absdiff(first, other)
    mse = cv.norm(delta, cv.NORM_L2SQR) / delta.size
    return dict(channels=delta.size, mae=float(delta.mean(dtype=np.float64)), max=int(delta.max()),
                changed=int(np.count_nonzero(delta)),
                psnr=10 * math.log10(65535 ** 2 / mse) if mse else None)


def convert(cpu, job, frame, tmp):
    receipt = job.receipt(frame)
    linear = job.pixels(receipt, True)
    source = job.path / "linear" / f"{frame:06}.exr"
    stem = tmp / "output"
    # The Rust example refuses to overwrite a file and uses no GPU or Blender.
    sp.run([BINARY, source, COLOUR/"luts", stem], check=True, stdout=sp.DEVNULL,
           env=dict(os.environ, RAYON_NUM_THREADS="1"))
    require(checksum(source) == receipt["exr"]["sha256"], "EXR changed during conversion")
    saved = cv.imread(str(stem.with_suffix(".exr")), cv.IMREAD_UNCHANGED)
    require(saved is not None and np.array_equal(linear, saved[:, :, ::-1]),
            "Scene-linear half-float round trip failed")
    del saved
    cpu.applyRGB(linear)
    require(np.isfinite(linear).all(), "Nonfinite colour")
    np.clip(linear, 0, 1, out=linear)
    # The two processors use the same nearest-code quantization.
    expected = np.floor(linear * 65535 + .5).astype(np.uint16)
    del linear
    path = stem.with_suffix(".png")
    native = cv.cvtColor(cv.imread(str(path), cv.IMREAD_UNCHANGED), cv.COLOR_BGR2RGB)
    rendered = np.rint(job.pixels(receipt) * 65535).astype(np.uint16)
    result = dict(frame=frame, source=receipt["exr"]["sha256"], reference=receipt["png"]["sha256"],
                  candidate=checksum(path), processor=error(expected, native),
                  original=error(rendered, native), quantization=error(rendered, expected))
    require(result["processor"]["mae"] < 1 and result["original"]["mae"] < 8,
            f"Display discrepancy on frame {frame}: {result}")
    return result, path


def browser_test(channel, source, test, out):
    node = ROOT / ".tools/node_modules/node/bin/node.exe"
    sp.run([node if node.is_file() else "node", ROOT/"scripts/check-png-view.mjs",
            source, test, out, channel], check=True, stdout=sp.DEVNULL)
    return read(out)


def validate(data, root):
    require(data["schema"] == "rg-display/1" and data["runs"], "Incomplete display check")
    require(len({v["id"] for v in data["runs"]}) == len(data["runs"]), "Repeated display input")
    for run in data["runs"]:
        job = Job(root / run["path"])
        require(job.id == run["id"] and job.spec["input"] == run["source"]
                and job.settings["exposure"] == 0 and job.spec["backend"] == "blender"
                and job.settings["width"] == run["width"], "Display input mismatch")
        require([r["frame"] for r in run["frames"]] == sorted(job.indices), "Colour coverage")
        for r in run["frames"]:
            receipt = job.receipt(r["frame"])
            require(r["source"] == receipt["exr"]["sha256"]
                    and r["reference"] == receipt["png"]["sha256"], "Stale display measurement")
            for key in ("processor", "original", "quantization"):
                d = r[key]
                require(d["channels"] == math.prod(job.shape) and 0 <= d["mae"] <= d["max"]
                        and 0 <= d["changed"] <= d["channels"], "Bad channel counts")
        require(len({b["channel"] for b in run["browsers"]}) == len(run["browsers"]),
                "Duplicate browser result")
        for test in run["browsers"]:
            r = run["frames"][0]
            require(test["reference"] == r["reference"] and test["candidate"] == r["candidate"]
                    and test["schema"] == "rg-display-tags/1", "Unmatched browser test")
            for key in ("native", "nativeIcc"):
                d = test["comparisons"][key]
                require(d["samples"] == math.prod(job.shape) and 0 <= d["mae"] < .01
                        and 0 <= d["different"] <= d["samples"] and d["mae"] <= d["peak"] <= 255,
                        "Display check mismatch")
    return data


def collect(root, path, films):
    """Match the colour controls to the exact reference jobs used in this report."""
    data = validate(read(root / path), root)
    references = {f["reference"]["id"]: f for f in films if f.get("reference")}
    require(set(references) == {r["id"] for r in data["runs"]}, "Missing colour reference")
    for run in data["runs"]:
        f = references[run["id"]]
        require(run["width"] == f["width"] and run["source"] == f["source"]
                and [r["frame"] for r in run["frames"]] == f["reference"]["frames"],
                "Display measurement belongs to a different study")
        run["name"] = f["name"]
        run["resolution"] = f["resolution"]
    return data


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("jobs", nargs="+")
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--browser", choices=("msedge", "chrome"), action="append", default=[])
    args = parser.parse_args()
    require(not args.out.exists(), "Use a fresh output file")
    cv.setNumThreads(1)
    cpu, version = processor()
    data = dict(schema="rg-display/1", ocio=version, tools=signature(), runs=[])
    args.out.parent.mkdir(parents=True, exist_ok=True)
    for name in args.jobs:
        job = Job(args.root / name)
        require(job.spec["backend"] == "blender" and job.settings["exposure"] == 0,
                "This check needs the original Cycles view at zero exposure")
        run = dict(path=name, id=job.id, source=job.spec["input"], width=job.shape[1], frames=[], browsers=[])
        for i in sorted(job.indices):
            with TemporaryDirectory(dir=args.out.parent) as temp:
                row, target = convert(cpu, job, i, Path(temp))
                print(name, i, f"OCIO {row['processor']['mae']:.4f}",
                      f"peak {row['processor']['max']}, original {row['original']['mae']:.4f}", flush=True)
                if not run["frames"]:
                    for channel in args.browser:
                        result = browser_test(channel, job.path/"frames"/f"{i:06}.png",
                                              target, Path(temp)/f"{channel}.json")
                        run["browsers"].append(result)
                run["frames"].append(row)
        data["runs"].append(run)
    require(data["tools"] == signature(), "Processor or display tables changed during analysis")
    write(args.out, validate(data, args.root))


if __name__ == "__main__":
    main()
