"""Measure sampling error for a small moving front-surface reflection.

Each marked glass pixel has six independent direct estimates at 65,536
samples, in addition to three scrambles per candidate. This is a variance
experiment with shared shading. It cannot validate the glass BSDF itself.
"""
from pathlib import Path
from statistics import mean
import numpy as np
from .display_check import processor
from .glints import LUMA
from .jobs import Job, cv, paired, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .moving_windows import grade

FRAMES = [200, 201, 202, 203, 354, 359]
LIMITS = [16384, 65536]
METHODS = {"release": (32, 128), "floor": (32, 2048), "search": (1024, 128), "full": (0, 0)}


def seed(i):
    return 41 ^ ((i * 0x9e3779b9) & 0x7fffffff)


def field(folder, filename, n, digest, *, support=False):
    path = folder / filename
    require(path.stat().st_size == n*(4 if support else 12) and checksum(path) == digest,
            f"Stale field {path}")
    if support:
        return np.fromfile(path, dtype="<u4")
    values = np.fromfile(path, dtype="<f4").reshape(n, 3)
    require(np.isfinite(values).all() and (values >= 0).all(), "Invalid direct estimate")
    return values.astype(np.float64)


def details(folder, row):
    n, w = row["pixels"], row["width"]
    require(0 < n <= 65536, "Unsupported coverage")
    ids = field(folder, "support.u32", n, row["support"], support=True)
    require(ids[-1] < w*(w*9//16) and (ids[1:] > ids[:-1]).all(), "Bad active pixel list")
    refs = []
    for i, record in zip(range(11, 17), row["reference"], strict=True):
        require(record["seed"] == seed(i) and record["file"] == f"ref-{i}.f32"
                and record["cameraSamples"] == n*65536 and record["seconds"] > 0, "Reference mismatch")
        refs.append(field(folder, record["file"], n, record["sha256"]))
    avg = np.stack(refs).mean(axis=0)
    d = {}
    for test in row["estimates"]:
        name, cap, i = (test[k] for k in ("name", "limit", "round"))
        focused = test["focused"]
        pilot, base = METHODS[name]
        require(cap in LIMITS and i in range(3) and test["file"] == f"{name}-{cap}-{i}.f32"
                and (test["pilot"], test["base"]) == (pilot, base) and 0 <= focused <= n
                and (pilot != 0 or focused == n)
                and test["cameraSamples"] == n*pilot + (n-focused)*base + focused*cap
                and test["seed"] == seed(i) and test["seconds"] > 0
                and (cap, name, i) not in d, "Mismatched or duplicate camera experiment")
        d[cap, name, i] = field(folder, test["file"], n, test["sha256"])
    require(len(d) == len(METHODS)*len(LIMITS)*3, "Missing candidate")
    return ids, np.stack(refs), avg, d


def statistics(test, refs):
    y = refs @ LUMA
    ideal = y.mean(axis=0)
    delta = test @ LUMA - ideal
    return dict(peak=float(abs(delta).max()),
                absolute=float(abs(delta).mean()), bias=float(delta.mean()),
                squared=float(np.square(delta).mean()),
                refMeanVariance=float(y.var(axis=0, ddof=1).mean() / len(y)))


def delivery(job, frame, row, limit, study):
    ready = read(job.path / "summary.json")["stats"]["readyEvent"]
    config = ready["startup"]
    require(ready["build"] == study["programs"] == job.spec["native"]["shader"]
            and ready["gpu"]["uuid"] == study["device"]["uuid"]
            and config["solarSha256"] == row["solar"] and config["solarSamples"] == limit
            and config["historyMask"] == "glass" and config["temporal"]
            and not config["varySeed"] and config["solarFocus"] == dict(base=128, pilot=32)
            and (limit != 65536 or config["transportSha256"] == row["transport"]),
            "Wrong glass program or device")
    gpu = job.receipt(frame-1)["gpu"]
    require(gpu["temporal"]["generated"] == [frame], "Unexpected prefetch boundary")
    actual = gpu["solar"]
    original = next(t for t in row["estimates"] if
                    t["limit"] == limit and t["name"] == "release" and t["round"] == 0)
    require(actual["pixels"] == row["pixels"] and
            all(actual[k] == original[k] for k in ("focused", "cameraSamples")),
            "Camera coverage differs from the film")
    return actual


def analyze(root):
    out = root / "checks/flight"
    fixture = root / "checks/cover-room4k"
    study = read(out / "study.json")
    source = read(fixture / "control.json")["source"]
    require(study["schema"] == "rg-glass-flight/1" and study["sceneSeed"] == 41
            and study["scene"] == checksum(fixture / "job.json")
            and study["motion"] == checksum(fixture / "job.f32")
            and (study["frameRate"], study["shutter"]) == (24, 90)
            and [(r["width"], r["frame"]) for r in study["rows"]] ==
            [(w, f) for w in (1920, 3840) for f in FRAMES], "Incomplete or stale cast")
    cpu, version = processor()
    images, results, jobs = {}, [], {}
    for w in (1920, 3840):
        batch = root / ("room-hd" if w == 1920 else "room-4k")
        trio = [Job(batch/p) for p in ("blender-01", "rust-01", "rust-production-01")]
        for job in trio:
            require(job.spec["input"] == source and job.settings["width"] == w, "Wrong film")
            trio[0].compatible(job)
        jobs[str(w)] = [j.id for j in trio]
        for row in study["rows"]:
            if row["width"] != w:
                continue
            frame = row["frame"]
            ids, refs, avg, d = details(out / f"{w}-{frame}", row)
            group = dict(width=w, frame=frame, pixels=len(ids), trials=[], films=[])
            for test in row["estimates"]:
                values = d[test["limit"], test["name"], test["round"]]
                group["trials"].append(dict(test, **statistics(values, refs)))
            for limit, job in zip(reversed(LIMITS), trio[1:], strict=True):
                base, r = paired(trio[0], job, frame)
                budget = delivery(job, frame, row, limit, study)
                point = dict(id=job.id, limit=limit, budget=budget, sha256=r["exr"]["sha256"])
                group["films"].append(point)
                original = d[limit, "release", 0]
                data = job.pixels(r, True)
                glass = data.reshape(-1, 3)[ids]
                residual = glass - original
                # These pixels never enter the history filter. Allow rounding
                # of the delivered half-float and small negative filter tails.
                require(residual.min() > -.06, "Inconsistent contribution at marked pixels")
                delta = (original-avg) @ LUMA
                k = int(abs(delta).argmax())
                point.update(pixel=[int(ids[k] % w), int(ids[k] // w)],
                             error=float(delta[k]), luminance=float(glass[k] @ LUMA),
                             reflection=float(original[k] @ LUMA), target=float(avg[k] @ LUMA))
                if limit == 65536 and frame in (201, 354):
                    size = w//40
                    x, y = base["projection"]["marble:0"][3:5]
                    x = round(w*x) - size//2
                    y = round(job.shape[0]*y) - size//2

                    def patch(arr):
                        return srgb8(grade(cpu, arr[y:y+size, x:x+size]))

                    plates = [patch(trio[0].pixels(base, True)), patch(data)]
                    for candidate in (d[limit, "floor", 0], d[limit, "search", 0], d[limit, "full", 0], avg):
                        data.reshape(-1, 3)[ids] = residual + candidate
                        plates.append(patch(data))
                    images[w, frame] = plates
            results.append(group)
    return dict(schema="rg-flight-review/1", study=checksum(out/"study.json"),
                source=source, jobs=jobs, ocio=version, views=results), images


def summarize(report, cap):
    for name in METHODS:
        rows = [t for v in report["views"] for t in v["trials"] if t["name"] == name and t["limit"] == cap]
        require(len(rows) == 36, "Expected 12 exposures and 3 scrambles")
        yield dict(name=name, peak=max(r["peak"] for r in rows),
                   absolute=mean(r["absolute"] for r in rows), ms=1000*mean(r["seconds"] for r in rows),
                   cost=mean(r["cameraSamples"] for r in rows),
                   corrected=mean(r["squared"]-r["refMeanVariance"] for r in rows))


def chart(path, report, images):
    sheet = Image.new("RGB", (1604, 1392), "#112528")
    ink, sand, faint, aqua = "#eff6ec", "#ffc589", "#b2ccc7", "#81e4d7"
    draw = ImageDraw.Draw(sheet)

    def label(x, y, msg, size=17, color=ink, bold=False):
        draw.text((x, y), msg, fill=color, font=font(size, bold))

    label(26, 19, "A fast reflection on a very small marble", 35, ink, True)
    label(26, 74, "Across the Room     /     First two columns from the films. Tests replace one direct reflection in Cinematic before grading.", 21, faint)
    captions = ["Cycles · 96", "Cinematic", "More base rays", "Longer search", "All at cap", "Six estimates"]
    for i, caption in enumerate(captions):
        label(254+i*222, 125, caption, 21, sand if i < 2 else aqua, True)
    for row, (w, frame) in enumerate([(1920, 201), (3840, 201), (1920, 354), (3840, 354)]):
        y = 172 + row*213
        point = next(v for v in report["views"] if v["width"] == w and v["frame"] == frame)
        f = point["films"][0]
        label(26, y+5, f"Frame {frame}", 24, ink, True)
        label(26, y+45, f"{w} × {w*9//16}", 20, sand)
        label(26, y+86, f"{point['pixels']:,} glass pixels", 17, faint)
        label(26, y+119, f"{f['budget']['focused']:,} selected", 17, faint)
        label(26, y+153, f"Peak error {abs(f['error']):.3f}", 17, ink)
        for k, image in enumerate(images[w, frame]):
            thumb = Image.fromarray(image).resize((192,192), Image.Resampling.NEAREST)
            sheet.paste(thumb, (254+k*222, y))
    draw.line((26, 1026, 1578, 1026), fill="#456766")
    label(26, 1045, "Twelve exposures    /    Three ray sequences    /    Equal weight per exposure and sequence", 21, ink, True)
    for i, cap in enumerate(reversed(LIMITS)):
        x = 26 + i*804
        for offset, title in zip([0, 294, 428, 546], [f"Cap {cap:,}", "Mean |ΔY|", "Peak |ΔY|", "List time"], strict=True):
            label(x+offset, 1094, title, 19, aqua if i else sand, True)
        for (j, v), name in zip(enumerate(summarize(report, cap)), ["Film settings", *captions[2:5]], strict=True):
            y = 1130 + j*35
            label(x, y, name, 18, ink)
            label(x+294, y, f"{v['absolute']:.6f}", 18, faint)
            label(x+428, y, f"{v['peak']:.4f}", 18, faint)
            label(x+546, y, f"{v['ms']:.2f} ms", 18, faint)
    label(26, 1286, "ΔY measures direct linear light against six fresh 65,536-ray estimates per marked pixel. The test shares the same optics and shading.", 19, faint)
    label(26, 1327, "List time covers the extra ray pass on an already classified image. It excludes the main render, the initial scan and output.", 19, faint)
    sheet.save(path)


def evidence(root, source):
    out = root / "checks/flight"
    report, _ = analyze(root)
    path = out / "flight.png"
    require(report["source"] == source and
            read(out/"review.json") == dict(report, image=checksum(path)), "Stale reflection study")
    return ("Glass in flight", "What caused the two bright points during the fall?",
            "Each native film spends 32 pilot rays to decide where to look for sunlight, then traces "
            "128 rays elsewhere on the marked glass. The two middle tests change just the 128-ray "
            "budget to 2,048 or the 32-ray search to 1,024. The last two columns spend the full cap "
            "on all marked pixels, once or six times with fresh seeds. These estimates isolate sampling "
            "noise in one reflected light. The other paths come from the delivered half-float image. "
            "This test covers the marked glass only. The table includes landing and gate frames at both resolutions.",
            path, report)


if __name__ == "__main__":
    base = Path("output/benchmark")
    output = base / "checks/flight"
    cv.setNumThreads(1)
    summary, plates = analyze(base)
    chart(output/"flight.png", summary, plates)
    write(output/"review.json", dict(summary, image=checksum(output/"flight.png")))
    for limit in LIMITS:
        for record in summarize(summary, limit):
            print(limit, record)
