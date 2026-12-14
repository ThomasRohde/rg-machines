"""Lossless RGB8 motion details at source resolution for the offline viewer."""
import json
import subprocess as sp
from argparse import ArgumentParser
from pathlib import Path

from .jobs import Job, read, require, write
from .media import ROOT, cv, np, data_uri, rgb8, save_display_png, verify_trio


def positions(film, digest, rate, plan):
    node = ROOT / ".tools/node_modules/node/bin/node.exe"
    raw = sp.check_output([str(node) if node.is_file() else "node", str(ROOT / "scripts/track-detail.mjs"),
                           str(film), digest, str(rate)], input=json.dumps(plan).encode())
    return json.loads(raw)


def origin(u, extent, width):
    require(0 <= u <= 1 and 0 < width <= extent, "Invalid source area")
    return min(extent-width, max(0, round(u*extent-width/2)))


def tracks(film, jobs, plan, directory, *, control=False):
    """Integer window translations only. Recheck each source point in all receipts."""
    if not plan:
        return []
    ref = jobs[0]
    sy, sx, _ = ref.shape
    w, h = (352, 352) if sx >= 3840 else (352, 224)
    require(ref.settings.get("at") is None, "Tracking requires scheduled frames")
    if control:
        require(jobs == [ref, ref, ref], "Player calibration needs a single source")
    else:
        verify_trio(jobs, sorted({i for _, a, b, *_ in plan for i in range(a, b+1)}))
    paths = positions(film, ref.spec["input"], ref.settings["rate"], plan)
    for n, track in enumerate(paths):
        frames = track["frames"]
        montage, error = [], 0.
        for point in frames:
            i = point["index"]
            x, y = point["anchor"]
            left, top = origin(x, sx, w), origin(y, sy, h)
            point["origin"] = [left, top]
            crops = []
            for job in jobs[:1] if control else jobs:
                r = job.receipt(i)
                require(abs(r["time"] - point["time"]) < 1e-10 and r["cut"] == point["cut"],
                        "Tracking crossed an edit or changed shot time")
                worker = r["projection"][track["key"]]
                delta = (np.array(point["root"]) - worker[3:5]) * [sx, sy]
                current = float(np.linalg.norm(delta))
                require(current < 0.1, f"Tracking misregistration at {i} by {current:.4f} px")
                error = max(error, current)
                crops.append(rgb8(job.pixels(r)[top:top+h, left:left+w]))
            montage.append(np.concatenate(crops * 3 if control else crops, axis=1))
        dst = Path(directory) / f"track-{n:02}.png"
        rgb = np.concatenate(montage, axis=0)
        save_display_png(dst, rgb)
        require(np.array_equal(cv.imread(str(dst), cv.IMREAD_COLOR)[:, :, ::-1], rgb),
                "Lossless track failed verification")
        print(f"{track['title']:<16} F{frames[0]['index']}–{frames[-1]['index']} · "
              f"{error:.5f} px · {dst.stat().st_size/1048576:.2f} MiB", flush=True)
        track.update(width=w, height=h, error=error, image=data_uri(dst))
    return paths


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("series")
    parser.add_argument("jobs", nargs=3, type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    args = parser.parse_args()
    settings = next(p for p in read(args.plan)["films"] if p["id"] == args.series)
    data = tracks(args.root / settings["film"], list(map(Job, args.jobs)), settings["tracks"], args.out)
    write(args.out / "points.json", [{k: v for k, v in t.items() if k != "image"} for t in data])


if __name__ == "__main__":
    main()
