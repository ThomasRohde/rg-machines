"""Did longer reflection searches remove the specks in finished images?"""
import argparse
from pathlib import Path
from statistics import mean
import numpy as np
from .flight import FRAMES, details
from .glints import LUMA
from .jobs import Job, paired, read, require, select, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .report_jobs import result
from .solar import charge

GROUPS = {"room": "195-206,348-359,571-585,594-605", "glass": "10-20,22-28,32-38,39-45,48,56"}
MODES = ("rust-01", "rust-production-01")


def exposure(job, index):
    cost = job.receipt(index-1)["gpu"]
    require(cost["temporal"]["generated"] == [index], "Expected one new exposure")
    return cost["solar"]


def compare_direct(first, second, ids, estimates, references, limit, pilot):
    """Use the unaltered camera seed and the high-sample estimate of direct reflection.

    At the shorter schedules we can infer the new reflection from the
    delivered difference, with half-float uncertainty.  At 1,024 samples
    we also have a direct measurement, so check that inference.
    """
    original = estimates[limit, "release", 0]
    a = first.reshape(-1, 3)[ids].astype(np.float64)
    b = second.reshape(-1, 3)[ids].astype(np.float64)
    require(a.shape == b.shape == original.shape == references.shape[1:]
            and len(a) > 0 and references.shape[0] == 6 and
            np.isfinite(b).all() and np.isfinite(a).all(), "Bad reflection pixels")
    delta = (b-a) @ LUMA
    target = references.mean(axis=0) @ LUMA
    old = original @ LUMA
    check = None
    if pilot == 1024:
        raw = estimates[limit, "search", 0] - original
        # The two delivered fields are quantized separately to half.
        # Allow one half-precision rounding step at each endpoint.
        discrepancy = abs(b-a-raw)
        ulp = (np.abs(a)+np.abs(b)) * 2**-10 + 3e-6
        check = dict(peak=float(discrepancy.max()), outside=int((discrepancy > ulp).sum()),
                     components=int(discrepancy.size))
    err = np.abs(np.stack([old-target, old+delta-target]))
    k = int(err[0].argmax())
    return dict(pilot=pilot, samples=len(ids), independent=check,
                mean=err.mean(axis=1).tolist(), peak=err.max(axis=1).tolist(),
                worstPixel=int(ids[k]), observedY=[float(p[k] @ LUMA) for p in (a, b)],
                oldReflection=float(old[k]), target=float(target[k]), change=float(delta[k]))


def response(root, first, second, index, image1, image2):
    folder = root/"checks/flight"
    study = read(folder/"study.json")
    width = first.shape[1]
    row, = [r for r in study["rows"] if (r["frame"], r["width"]) == (index, width)]
    ids, refs, _, estimates = details(folder/f"{width}-{index}", row)
    n = len(ids)
    limit = 65536 if first.settings["mode"] == "cinematic" else 16384
    limit_by_area = min(1024, max(32, 2**22//n))
    pilot = 1 << (limit_by_area.bit_length()-1)
    first_cost, second_cost = [exposure(j, index) for j in (first, second)]
    require(first_cost["pixels"] == second_cost["pixels"] == row["pixels"] and
            second_cost["exposurePixels"] == [n], "Exposure coverage changed")
    for mode, cost in [("release", first_cost), ("search", second_cost)]:
        if mode == "search" and pilot != 1024:
            continue
        test, = [r for r in row["estimates"] if r["round"] == 0 and r["name"] == mode and r["limit"] == limit]
        require(all(cost[k] == test[k] for k in ("cameraSamples", "focused")), "Different pilot response")
    return compare_direct(image1, image2, ids, estimates, refs, limit, pilot)


def inputs(root, group, size, mode):
    base = "room" if group == "room" else "native"
    left = result(root/f"{base}-{size}"/mode)
    right = result(root/f"follow-{group}-{size}-xs"/mode)
    original, changed = left[0], right[0]
    spec = original.spec
    frames = select(GROUPS[group])
    require(sorted(changed.indices) == frames and changed.indices.issubset(original.indices)
            and changed.id != original.id and changed.spec == dict(spec, native=dict(spec["native"],
                binaryHash=changed.spec["native"]["binaryHash"])), "Unmatched extended release")
    runs = []
    for (job, batch, run), name in zip((left, right), ("release", "extended")):
        archive = root/"checks"/("worker-"+name)
        saved = read(archive/"identity.json")
        startup = run["summary"]["stats"]["readyEvent"]["startup"]
        require(job.spec["native"]["binaryHash"] == saved["exe"].lower() == checksum(archive/"rg-native.exe")
                and startup["temporal"] and startup["historyMask"] == "glass"
                and not startup["varySeed"] and not startup["research"]
                and job.settings["experiment"] == "default", "Different program or history")
        work = charge(startup, run["times"], job.settings)
        require(("search" in work["focus"]) == (name == "extended"), "Wrong pilot policy")
        runs.append(dict(id=job.id, build=saved, host=batch["hardware"]["git"], calibration=work,
                         timing=run["frameTimes"], delivery=run["deliverySeconds"],
                         transport=startup["transportSha256"], count=len(job.indices)))
    require(runs[0]["transport"] == runs[1]["transport"] and
            runs[0]["calibration"]["shader"] == runs[1]["calibration"]["shader"],
            "Ray programs differ")
    return original, changed, frames, runs


def pixel_difference(a, b):
    # Work in rows to limit scratch space at full 4K.
    require(a.shape == b.shape and a.ndim == 3 and a.shape[-1] == 3, "Image size changed")
    peak, pos, total, nonzero = 0., None, 0., 0
    for y in range(0, len(a), 128):
        d = np.abs(a[y:y+128]-b[y:y+128])
        total += float(d.sum(dtype=np.float64))
        nonzero += int(np.any(d != 0, axis=-1).sum())
        if d.max() > peak:
            row, x, _ = np.unravel_index(d.argmax(), d.shape)
            peak, pos = float(d.max()), [int(x), int(y+row)]
    return dict(peak=peak, location=pos, changed=nonzero, absolute=total/a.size)


def assess(root, group, size, mode):
    first, second, frames, runs = inputs(root, group, size, mode)
    rows = []
    for i in frames:
        a, b = paired(first, second, i)
        ma, mb = (r["gpu"]["temporal"] for r in (a, b))
        require(ma["frames"] == mb["frames"] and a["projection"] == b["projection"]
                and a["gpu"]["samplesPerPixel"] == b["gpu"]["samplesPerPixel"],
                "Different coverage, shutter or neighbours")
        entry = dict(frame=i, images=[{k: r[k]["sha256"] for k in ("png", "exr")} for r in (a, b)])
        for linear, key in [(False, "display"), (True, "linear")]:
            x = first.pixels(a, linear)
            y = second.pixels(b, linear)
            entry[key] = pixel_difference(x, y)
            if linear and group == "room" and i in FRAMES:
                entry["reflection"] = response(root, first, second, i, x, y)
            del x, y
        rows.append(entry)
    result = dict(group=group, size=size, mode=mode, source=first.spec["input"], runs=runs, rows=rows)
    print(group, size, mode, "frames", len(rows), "changed", sum(r["display"]["changed"] for r in rows),
          "peak levels", round(255*max(r["display"]["peak"] for r in rows), 4))
    return result


def verify(root, group, size, mode, result):
    first, second, frames, runs = inputs(root, group, size, mode)
    rows = result["rows"]
    require(dict(group=group, size=size, mode=mode, source=first.spec["input"], runs=runs, rows=rows) == result
            and frames == [t["frame"] for t in rows], "Stale reflection test")
    for item in rows:
        a, b = paired(first, second, item["frame"])
        require([{k: r[k]["sha256"] for k in ("png", "exr")} for r in (a, b)] == item["images"],
                "Changed image pair")
        if group == "room" and item["frame"] in FRAMES:
            require(item["reflection"] == response(root, first, second, item["frame"],
                    first.pixels(a, True), second.pixels(b, True)), "Stale reflection measurements")


def summary(records):
    out = {}
    for mode in MODES:
        groups = [g for g in records if g["mode"] == mode]
        require(len(groups) == 4, "Requires both sizes and films")
        rows = [r for g in groups for r in g["rows"]]
        tests = [r["reflection"] for r in rows if "reflection" in r]
        raw = [t["independent"] for t in tests if t["independent"] is not None]
        require(len(tests) == 12 and len(raw) == 10, "Incomplete exposure checks")
        out[mode] = dict(frames=len(rows), outside=sum(r["outside"] for r in raw),
                         components=sum(r["components"] for r in raw),
                         errors=[mean(t["mean"][i] for t in tests) for i in range(2)],
                         peaks=[max(t["peak"][i] for t in tests) for i in range(2)],
                         peakLevels=255*max(r["display"]["peak"] for r in rows),
                         altered=sum(r["display"]["changed"] for r in rows))
    return out


def chart(root, path):
    sheet = Image.new("RGB", (1488, 1184), "#112528")
    d = ImageDraw.Draw(sheet)
    ink, sand, faint = "#f4f6ed", "#ffd192", "#aec6c5"

    def label(x, y, msg, size=17, tone=ink):
        d.text((x, y), msg, font=font(size, size > 19), fill=tone)

    label(26, 17, "The reflection on a falling marble", 34)
    label(26, 72, "Across the Room    /    Pixels from the finished images    /    4× at HD and 2× at 4K", 20, faint)
    for k, title in enumerate(("Cycles 96", "Cycles 512", "Cinematic", "Longer search", "Production", "Longer search")):
        label(180+215*k, 125, title, 20, sand if k in (3, 5) else ink)
    for j, (size, f, high) in enumerate((("hd", 201, True), ("hd", 354, True),
                                          ("4k", 200, False), ("4k", 201, False), ("4k", 202, True))):
        y = 164+199*j
        label(26, y+64, "1080p" if size == "hd" else "4K", 23)
        label(26, y+99, f"Frame {f}", 18, sand)
        scopes = [f"room-{size}/blender-01", f"room-ref512-{size}/blender-01"]
        for mode in MODES:
            scopes += [f"room-{size}/{mode}", f"follow-room-{size}-xs/{mode}"]
        home = Job(root/scopes[0])
        x, v = home.receipt(f)["projection"]["marble:0"][3:5]
        h, w, _ = home.shape
        edge = w//40
        left, top = round(x*w)-edge//2, round(v*h)-edge//2
        for k, scope in enumerate(scopes):
            x0 = 170+215*k
            if k == 1 and not high:
                label(x0+48, y+87, "No still", 17, faint)
                continue
            job = Job(root/scope)
            home.compatible(job)
            _, r = paired(home, job, f)
            a = job.pixels(r)[top:top+edge, left:left+edge]
            require(a.shape == (edge, edge, 3), "Outside image")
            im = Image.fromarray(srgb8(a)).resize((192, 192), Image.Resampling.NEAREST)
            sheet.paste(im, (x0, y))
    sheet.save(path)


def order():
    for group in GROUPS:
        for size in ("4k", "hd"):
            for mode in MODES:
                yield group, size, mode


def evidence(root, sources):
    path = root/"checks/extended"
    doc = read(path/"measured.json")
    records, picture = doc["records"], path/"images.png"
    for (group, size, mode), result in zip(order(), records, strict=True):
        verify(root, group, size, mode, result)
        require(result["source"] == sources[{"room": "Across the Room", "glass": "Breakfast Bell"}[group]],
                "Extended study used another export")
    stats = summary(records)
    require(doc["schema"] == "rg-extended-search/1" and stats == doc["summary"] and
            checksum(picture) == doc["image"] and checksum(root/"checks/flight/study.json") == doc["flight"],
            "Unexpected reflection summary")
    first, second = [stats[k] for k in MODES]
    changed = first["altered"]+second["altered"]
    return ("Second pass", "Do the bright points survive a longer search?",
            "Each pair shows the original image, then a later build with more search rays on small "
            "marbles. All 14 shader programs match. The alternative was rendered afresh, with denoising "
            "and history. Only the original counts towards delivery speed. "
            f"The two Rust modes changed {changed:,} display pixels across {first['frames']+second['frames']} "
            "images. For the twelve raw controls, use the written EXR difference to estimate the change "
            "in reflected sunlight. Against the six independent estimates, the largest linear luminance "
            f"error goes from {first['peaks'][0]:.3f} to {first['peaks'][1]:.3f} in Cinematic and "
            f"from {second['peaks'][0]:.3f} to {second['peaks'][1]:.3f} in Production. "
            "The reference for this component is a much larger sample of the same model. It cannot "
            "rule out a shared material or lighting bias.", picture, doc)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--only", choices=tuple(GROUPS))
    args = parser.parse_args()
    root = args.root
    folder = root/"checks/extended"
    records = []
    for group, size, mode in order():
        target = folder/f"{group}-{size}-{mode}.json"
        if args.only and args.only != group:
            continue
        if not target.exists():
            write(target, assess(root, group, size, mode))
        result = read(target)
        verify(root, group, size, mode, result)
        records.append(result)
    if not args.only:
        chart(root, folder/"images.png")
        stats = summary(records)
        print(stats)
        write(folder/"measured.json", dict(schema="rg-extended-search/1", records=records,
              flight=checksum(root/"checks/flight/study.json"), summary=stats, image=checksum(folder/"images.png")))


if __name__ == "__main__":
    main()
