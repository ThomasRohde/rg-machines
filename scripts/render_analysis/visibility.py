"""Compare unfiltered CPU raster IDs with the actual OptiX shutter transforms."""
import argparse
from pathlib import Path
import hashlib

from .jobs import read, write, require
from .media import save, resize
import numpy as np
import cv2 as cv

# Use a readable palette for the proof, preserving the raw IDs separately.
CODES = [0x1d323e, 0xf2bd80, 0x854c34, 0xa9704b, 0x795438, 0x291e1a, 0xd78b47, 0xffbd36,
         0xffe59b, 0xc16221, 0xc0ccd6, 0x25a3ff, 0xfff2d9, 0xec4337, 0x423e41, 0x191320,
         0x3458e8, 0x4fe9ff, 0xd1e9fe, 0xd4cab3, 0x23665c, 0xe5d5a5, 0x459545, 0x433226,
         0x31648b, 0xcf791e, 0x912729, 0xbd4625, 0xdce9fe]
COLORS = np.asarray([[(code >> shift) & 255 for shift in (16, 8, 0)] for code in CODES], np.uint8)


def compare(root, saved=None):
    root = Path(root)
    manifest = read(root / "control.json")
    saved = root if saved is None else Path(saved)
    require(manifest == read(saved / "control.json"), "Different jobs or shutter times")
    rows = []
    motion = []
    sheet = []
    h, w = 540, 960
    for frame in manifest["frames"]:
        stacks = [[], []]
        for key in manifest["keys"]:
            f = f"{frame:06}"
            folder = saved / ("gpu-" + key)
            job = read(folder / "job.json")
            require(job["spec"]["input"] == manifest["source"], "Job digest mismatch")
            settings = job["spec"]["settings"]
            require(settings["diagnostic"] == key and settings["rate"] == manifest["rate"]
                    and settings["shutter"] == manifest["shutter"], "Wrong diagnostic")
            record = read(folder / "receipts" / (f + ".json"))
            require(record["id"] == job["id"] and record["index"] == frame, "Wrong receipt")
            cpu = cv.imread(str(root / ("cpu-" + key) / (f + ".png")), cv.IMREAD_UNCHANGED)
            raw = (folder / "frames" / (f + ".png")).read_bytes()
            require(hashlib.sha256(raw).hexdigest() == record["png"]["sha256"], "Bad frame checksum")
            gpu = cv.imdecode(np.frombuffer(raw, np.uint8), cv.IMREAD_UNCHANGED)
            require(cpu.dtype == np.uint8 and gpu.dtype == np.uint16 and
                    cpu.shape == gpu.shape == (h, w, 3), "Visibility shape mismatch")
            require(not np.any(gpu % 257), "Visibility pass is filtered or transformed")
            gpu = (gpu // 257).astype(np.uint8)
            stacks[0].append(cpu)
            stacks[1].append(gpu)
            diff = (cpu != gpu).any(axis=2)
            rings = cv.morphologyEx(cpu, cv.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
            outside = diff & ~rings.any(axis=2)
            rows.append(dict(index=frame, key=key, pixels=h*w,
                             errors=int(diff.sum()), awayFromEdge=int(outside.sum())))
            if key == "visibility":
                points = record["projection"]
        cpu, gpu = stacks
        sweep = [(ids[0] != ids[2]).any(axis=2) for ids in stacks]
        motion.append(dict(index=frame, cpu=int(sweep[0].sum()), gpu=int(sweep[1].sum()),
                           mismatch=int((sweep[0] != sweep[1]).sum())))
        rgb = COLORS[gpu[1][:, :, 2]].copy()
        for p in points.values():
            if p[5] > 0 and 0 <= p[3] < 1 and 0 <= p[4] < 1:
                xy = (round(p[3]*w), round(p[4]*h))
                for thick, color in [(5, (8, 25, 30)), (2, (112, 255, 237))]:
                    cv.drawMarker(rgb, xy, color, cv.MARKER_CROSS, 18, thick)
        proof = (rgb * 0.28).astype(np.uint8)
        proof[sweep[0]] = [245, 180, 90]
        proof[sweep[1] & sweep[0]] = [112, 255, 237]
        proof[sweep[1] & ~sweep[0]] = [230, 52, 120]
        save(root / "overlays" / (f + ".png"), np.hstack([rgb, proof]))
        if len(sheet) < 6:
            pair = np.hstack([resize(rgb, 512), resize(proof, 512)])
            cv.putText(pair, "F"+str(frame), (12, 24), cv.FONT_HERSHEY_DUPLEX, 0.6, (255, 255, 255), 1)
            sheet.append(pair)
    save(root / "motion.png", np.vstack(sheet))
    pixels = sum(r["pixels"] for r in rows)
    errors = sum(r["errors"] for r in rows)
    far = sum(r["awayFromEdge"] for r in rows)
    result = dict(**manifest, rows=rows, motion=motion, pixels=pixels, errors=errors,
                  errorRate=errors/pixels, awayFromEdge=far)
    write(root / "agreement.json", result)
    print(root.name, "visibility", len(rows), "frames x shutter times", errors,
          "disagreements in", pixels, "pixels,", far, "away from edges")
    require(errors < pixels*0.0002 and far < pixels*0.00002, "Investigate visibility mismatches")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--gpu", type=Path, help="Reuse previously verified GPU visibility images")
    args = parser.parse_args()
    compare(args.folder, args.gpu)
