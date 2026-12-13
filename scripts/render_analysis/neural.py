"""LPIPS v0.1 on an exhaustive grid of 480x270 native display patches.

The reported patch mean is not a full-image LPIPS. Patch boundaries change
large receptive fields. Patches cap CPU memory use and avoid any resampling.
"""
import argparse
import hashlib
import importlib.metadata
import os
from pathlib import Path
from statistics import mean

from .jobs import Job, paired, require, select, write

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
os.environ["TORCH_HOME"] = str(ROOT / ".tools/models")
os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
os.environ["TORCH_FORCE_WEIGHTS_ONLY_LOAD"] = "1"

import lpips
import torch

MODEL = "b8a52dc049b60e4b6ab68ad0df457362afab8b6304b2febdc1650a5dab4d7e7b"
CALIBRATION = "4a5350f23600cb79923ce65bb07cbf57dca461329894153e05a1346bd531cf76"


def network():
    trunk = Path(os.environ["TORCH_HOME"]) / "hub/checkpoints/squeezenet1_1-b8a52dc0.pth"
    scale = Path(lpips.__file__).parent / "weights/v0.1/squeeze.pth"
    for path, digest in [(trunk, MODEL), (scale, CALIBRATION)]:
        require(path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == digest,
                f"Expected a pinned checkpoint at {path}")
    torch.set_num_threads(2)
    torch.set_num_interop_threads(1)
    return lpips.LPIPS(net="squeeze", version="0.1", verbose=False).cpu().eval()


def display(rgb):
    lin = rgb ** 2.4
    srgb = np.where(lin < 0.0031308, 12.92 * lin, 1.055 * lin ** (1 / 2.4) - 0.055)
    return torch.from_numpy(2 * srgb - 1).permute(2, 0, 1).unsqueeze(0).contiguous()


@torch.inference_mode()
def patches(net, a, b):
    h, w, _ = a.shape
    require(h % 270 == 0 and w % 480 == 0 and a.shape == b.shape, "Expected matching HD or UHD")
    values = []
    for y in range(0, h, 270):
        for x in range(0, w, 480):
            tile = np.s_[y:y+270, x:x+480]
            values.append(float(net(display(a[tile]), display(b[tile])).item()))
    return dict(patchMean=mean(values), patches=values)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("test", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--frames", type=select, required=True)
    args = parser.parse_args()
    a, b = Job(args.reference), Job(args.test)
    a.compatible(b)
    require(set(args.frames) <= a.indices & b.indices, "Frame unavailable")
    net = network()
    scores = []
    for i in args.frames:
        ra, rb = paired(a, b, i)
        score = patches(net, a.pixels(ra), b.pixels(rb))
        print(f"F{i}  LPIPS mean over {len(score['patches'])} patches = {score['patchMean']:.6f}", flush=True)
        scores.append(dict(index=i, **score))
    write(args.output, dict(schema="rg-patch-lpips/1", reference=a.id, test=b.id,
                            model="SqueezeNet 1.1 LPIPS v0.1", weights=[MODEL, CALIBRATION],
                            patchSize=[480, 270], device="cpu", torch=torch.__version__,
                            lpips=importlib.metadata.version("lpips"), scores=scores,
                            mean=mean(x["patchMean"] for x in scores)))


if __name__ == "__main__":
    main()
