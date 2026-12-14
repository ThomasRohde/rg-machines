"""Collect verified, fresh benchmark results and build the offline study."""
import argparse
import hashlib
import os
from pathlib import Path
from statistics import mean, stdev
from urllib.parse import quote

from .jobs import Job, read, require, select, write
from .tracks import tracks
from .board import collect as profile
from .progress import verify as verify_scores
from .lag import centers
from .media import LABELS, cv, crop, data_uri, reel, resize, srgb8, save, sheet, verify_trio
from .repeatability import consistency
from .preservation import verified as preservation
from .display_check import collect as display_check
from .template import pack
from .error_reel import error_reel
from .companion import for_series as companion
from .evidence import inventory, adjustments
from .regions import collect as regions
from .coverage import collect as coverage
from .shots import collect as shot_metrics
from .controls import collect as controls

NAMES = ["blender", "rust", "rust-production"]


def result(path):
    path = Path(path)
    benchmark = read(path.parent / "results.json")
    require(benchmark["schema"] == "rg-benchmark/1", "Unexpected timing format")
    run = next(r for r in benchmark["runs"] if r["dir"] == path.name)
    job = Job(path)
    stats = run["summary"]["stats"]
    require(job.spec == run["spec"] and job.id == run["summary"]["id"]
            and job.spec["input"] == benchmark["source"]
            and len(run["times"]) == stats["completed"] == len(job.indices)
            and sorted(stats["order"]) == sorted(job.indices) == benchmark["frames"],
            f"Missing or cached frame in {path}")
    require(all(abs(job.receipt(t["index"])["seconds"] - t["seconds"]) < 1e-8 for t in run["times"]),
            f"Frame receipts have changed in {path}")
    return job, benchmark, run


def record(job, batch, run):
    native = job.spec["backend"] == "rust"
    times = run["times"]
    full = run["summary"]
    stats = full["stats"]
    require(stats["completed"] >= 2 and stats["telemetry"], "Need a profiled sequence")
    gpu = stats["telemetry"]
    avg = lambda name, field: mean(t.get(name, {}).get(field, 0) for t in times)
    stage = dict(motion=mean(t["motionSeconds"] for t in times),
                 acceleration=avg("gpu", "acceleration"), denoise=avg("gpu", "denoise"),
                 trace=avg("gpu", "trace") if native else avg("io", "cyclesAndDenoise"),
                 readback=avg("gpu", "readback"), color=avg("io", "color"),
                 exr=avg("io", "exr"), png=avg("io", "png" if native else "displayAndPng"),
                 precompute=sum(t.get("gpu", {}).get("reuse", {}).get("precompute", 0) for t in times),
                 meanSamples=avg("gpu", "samplesPerPixel") if native else None)
    if native:
        stage["latency"] = mean(t["latencySeconds"] for t in times)
        stage["operations"] = {k: sum(t["gpu"]["operation"] == k for t in times)
                               for k in ("build", "refit", "reuse")}
        travel = [t["gpu"]["temporal"] for t in times if "temporal" in t["gpu"]]
        if travel:
            require(len(travel) == len(times), "Missing temporal exposures")
            stage["neighbours"] = dict(extra=sum(len(row["generated"]) for row in travel) - len(travel),
                                       coverage=mean(row["coverage"] for row in travel),
                                       traced=mean(row["tracedSpp"] for row in travel),
                                       time=mean(row["filter"] + row["correspondence"] for row in travel))
    delivery = run["deliverySeconds"]
    fixed = full["firstFrameSeconds"]
    warm = (full["renderWallSeconds"] - fixed) / (len(times) - 1)
    def predict(seconds):
        frames = seconds * job.settings["rate"]
        return fixed + warm * (frames - 1) + full["encodingSeconds"] * frames / len(times)
    return dict(native=native, engine=run["engine"], id=job.id, info=job.spec["native" if native else "blender"],
                commit=batch["hardware"]["git"], codeHash=job.spec["renderer"], start=run["startUtc"],
                localChanges=batch["hardware"].get("changed"), settings=job.settings, tools=full["tools"],
                times=[t["seconds"] for t in sorted(times, key=lambda x: x["index"])], order=stats["order"],
                first=fixed, warm=run["warm"]["mean"], wall=full["renderWallSeconds"], delivery=delivery,
                probe=full["probeSeconds"], validate=full["validationSeconds"], scene=stats["sceneSeconds"],
                ready=stats["readySeconds"], startup=stats["readyEvent"], stages=stage,
                verify=stats["verificationSeconds"], encode=full["encodingSeconds"], gpu=gpu, board=profile(job, stats),
                bytes=stats["bytes"], films=sum(f["bytes"] for f in full["films"]), outputs=full["films"],
                estimate30=predict(30) if full["complete"] else None,
                estimate60=predict(60) if full["complete"] else None, **run["frameTimes"])


def scores(path, first, second, selection):
    doc = read(Path(path) / "quality.json")
    require(doc["schema"] == "rg-quality/1" and doc["complete"] and doc["reference"] == first.id
            and doc["test"] == second.id and doc["frames"] == selection
            and [r["index"] for r in doc["rows"]] == selection
            and doc["source"] == first.spec["input"], f"Wrong quality comparison in {path}")
    verify_scores(first, second, Path(path), doc, source_bytes=False)
    return doc


def averages(quality):
    return {key: value["mean"] for key, value in quality["aggregate"].items()}


def compile_maps(directory, ids, key):
    plots = []
    for frame, title in ids:
        item = {"frame": frame, "title": title}
        for kind in ("absolute", "flip", "temporal", "warped"):
            src = directory / f"{kind}-{frame:06}.png"
            if not src.is_file() and kind in ("temporal", "warped"):
                continue
            require(src.is_file(), f"Missing diagnostic {src}")
            target = key / f"{kind}-{frame:06}.jpg"
            target.parent.mkdir(exist_ok=True, parents=True)
            img = cv.imread(str(src))
            require(cv.imwrite(str(target), resize(img, 960), [cv.IMWRITE_JPEG_QUALITY, 93]),
                    "Unable to write chart")
            item[kind] = data_uri(target)
        plots.append(item)
    return plots


def collect(root, target, series):
    base = target / "proofs" / series["id"]
    batch = [result(root / path) for path in series["paths"]]
    jobs = [row[0] for row in batch]
    frames = sorted(jobs[0].indices)
    verify_trio(jobs, frames)
    require(all(f == frames for f in [sorted(j.indices) for j in jobs]), "Different schedules")
    require([r["engine"] for _, _, r in batch] == NAMES, "Unexpected benchmark order")
    require(len({tuple(r["summary"]["stats"]["order"]) for _, _, r in batch}) == 1, "Order mismatch")
    runs = [record(*row) for row in batch]
    require(len({r["info"]["name"] for r in runs}) == 1, "GPU changed in final runs")
    require(all(r["info"]["device"] == "OPTIX" for r in runs), "Unverified renderer")
    whole = all(row[2]["summary"]["complete"] for row in batch)
    media = reel(jobs, root / series["film"], frames, base, clips=not whole)
    shots = []
    sheet_ids = []
    for first, focus, title in series["shots"]:
        require(first in frames and focus in frames and first <= focus, "Invalid shot")
        require(jobs[0].receipt(first)["cut"] == jobs[0].receipt(focus)["cut"], "Shot key crosses cut")
        shot = base / f"shot-{first}.jpg"
        save(shot, srgb8(resize(jobs[0].pixels(jobs[0].receipt(focus)), 384)))
        shots.append(dict(name=title, frame=focus, pos=frames.index(first), image=data_uri(shot)))
        sheet_ids.append(focus)
    boundaries = [frames[0]] + [i for prev, i in zip(frames, frames[1:]) if
                    i != prev + 1 or jobs[0].receipt(i)["cut"] != jobs[0].receipt(prev)["cut"]]
    require(boundaries == [s[0] for s in series["shots"]], f"Shot mismatch, expected {boundaries}")
    sheet(jobs, sheet_ids, base / "contact.jpg")
    high = Job(root / series["reference"]["job"]) if "reference" in series else None
    if high:
        high.compatible(jobs[0])
    crops = []
    for n, (focus, x, y, label, comment) in enumerate(series["crops"]):
        group = [*jobs, high] if high and focus in high.indices else jobs
        c = crop(group, focus, (x, y), 512, 352, base / "detail" / str(n))
        c.update(label=label, comment=comment, images=[data_uri(f) for f in c["images"]])
        crops.append(c)
    qs, maps, raw = [], [], []
    for k in (1, 2):
        folder = root / series["metrics"][k-1]
        q = scores(folder, jobs[0], jobs[k], frames)
        raw.append(q)
        worst = max(q["rows"], key=lambda row: row["flip"])["index"]
        qs.append(dict(mean=averages(q), errors=[r["flip"] for r in q["rows"]], worst=worst,
                       pairs=q["aggregate"]["temporalMAE"]["count"], measurements=q["rows"]))
        if "lag" in series:
            direction = read(folder / "direction.json")
            config = series["lag"]
            selection = select(config["frames"]) if config.get("frames") else frames
            valid = centers({i: jobs[0].receipt(i)["cut"] for i in selection})
            require(direction["schema"] == "rg-temporal-direction/1" and direction["injected"] is None
                    and direction["reference"] == jobs[0].id and direction["test"] == jobs[k].id
                    and direction["source"] == jobs[0].spec["input"]
                    and direction["frames"] == selection and direction["centers"] == valid
                    and bool(direction["guides"]) == bool(config.get("guides")),
                    f"Directional test mismatch for {series['id']}")
            qs[-1]["direction"] = direction
        picks = [(i, f"F{i}") for i in series["maps"] if i != worst] + [(worst, f"Highest error · F{worst}")]
        maps.append(compile_maps(folder, picks, base / f"errors-{k}"))
    errors = error_reel(jobs, [root / f for f in series['metrics']], frames, base, raw, boundaries)
    worst = sorted({q["worst"] for q in qs})
    sheet(jobs, worst, base / "highest-error.jpg")
    if whole:
        urls = [j.path / "film.mp4" for j in jobs]
    else:
        urls = [base / f"{name}.mp4" for name in ("blender", "cinematic", "production")]
    require(all(path.is_file() for path in urls), "Missing video")
    print_link = None
    if series.get("companion"):
        print_link = quote(companion(root, series, jobs, base).relative_to(target).as_posix())
    refs = None
    if "reference" in series:
        ref = series["reference"]
        sample = sorted(high.indices)
        verify_trio(jobs, sample)
        high.compatible(jobs[0])
        require(high.spec["backend"] == "blender" and high.settings["samples"] > jobs[0].settings["samples"],
                "Expected a higher-sample Blender reference")
        values = [averages(scores(root / ref["metrics"][k], high, j, sample)) for k, j in enumerate(jobs)]
        refs = dict(cap=high.settings["samples"], description=ref["description"], convergence=ref["convergence"],
                    means=values, id=high.id, frames=sample, settings=high.settings)
        if check := ref.get("convergenceCheck"):
            other = Job(root / check["job"])
            high.compatible(other)
            require(high.indices == other.indices and high.settings["samples"] > other.settings["samples"]
                    > jobs[0].settings["samples"], "Expected two raised reference caps")
            refs["comparison"] = dict(id=other.id, settings=other.settings,
                means=averages(scores(root / check["metrics"], high, other, sample)))
        if "lpips" in ref:
            lpips = [read(root / name) for name in ref["lpips"]]
            require(len(lpips) == 3 and all(pack["reference"] == high.id and pack["test"] == job.id and
                    [s["index"] for s in pack["scores"]] == sample for pack, job in zip(lpips, jobs)),
                    "Mismatched LPIPS reference")
            refs["lpips"] = lpips
        sheet([high, *jobs], sample, base / "high-sample.jpg", ["Cycles reference", *LABELS], width=448)
    h, w, _ = jobs[0].shape
    return dict(id=series["id"], name=series["name"], resolution="4K" if w == 3840 else "1080p",
                source=jobs[0].spec["input"], assets=jobs[0].spec["assets"], width=w, height=h,
                rate=jobs[0].settings["rate"], frames=frames, whole=whole, favourite=series["favourite"],
                shots=shots, runs=runs, quality=qs, crops=crops, maps=maps, errors=errors, reference=refs,
                byShot=shot_metrics(frames, series['shots'], [r['times'] for _, _, r in batch],
                                    [q['rows'] for q in raw]),
                aperture=coverage(root, base, series.get('aperture'), jobs, high),
                surfaces=regions(root, base, series.get('surfaces'), jobs, high),
                tracks=tracks(root / series["film"], jobs, series.get("tracks"), base / "tracking"),
                images=[quote(Path(os.path.relpath(f.path / "frames", target)).as_posix())
                        for f in (jobs + ([high] if high else []))],
                links=[quote(Path(os.path.relpath(f, target)).as_posix()) for f in urls],
                companion=print_link,
                reviewCaption=series["caption"], notes=series["notes"], finding=series["finding"],
                abstract=series["abstract"]), media, batch[0][1]["hardware"]

def startup(folder, source):
    """Match the isolated empty-cache jobs with their repeat and original receipts."""
    d = read(folder / "startup.json")
    require(d["schema"] == "rg-startup/1" and d["completed"] and d["source"] == source,
            "Incomplete startup test")
    rows = d["rows"]
    require(len(rows) == 6 and [r["engine"] for r in rows[:3]] == [r["engine"] for r in rows[3:]][::-1],
            "Unexpected startup order")
    pairs = []
    for k, engine in enumerate(NAMES):
        a, b = [v for v in rows if v["engine"] == engine]
        require(a["state"] == "empty" and b["state"] == "populated" and a["job"] == b["job"]
                and a["after"] == b["before"] and not any(g["files"] for g in a["before"].values())
                and b["cacheObserved"] == (b["before"]["optix"]["bytes"] > 0),
                "Invalid cache history")
        for r in (a, b):
            job, manifest, run = result(folder / (r["state"] + "-" + engine) / (engine + "-01"))
            s = run["summary"]
            require(manifest["complete"] and manifest["source"] == source and manifest["frames"] == [14, 56]
                    and r["job"] == job.id and r["delivery"] == run["deliverySeconds"]
                    and r["probe"] == s["probeSeconds"] and r["first"] == s["firstFrameSeconds"]
                    and r["second"] == run["times"][1]["seconds"]
                    and r["workerReady"] == s["stats"]["readySeconds"], "Mismatched startup data")
            require([v["png"] for v in r["images"]] ==
                    [job.receipt(i)["png"]["sha256"] for i in manifest["frames"]], "Cache receipt changed")
        pairs.append(dict(engine=k, empty=a, populated=b))
    return pairs


def repeat_sets(root, groups):
    rows = []
    for group in groups:
        batch = read(root / group["path"] / "results.json")
        runs = batch["runs"]
        require(batch["complete"] and len(runs) == 9, "Need three complete repetitions per backend")
        require([r["engine"] for r in runs] == NAMES + NAMES[1:] + NAMES[:1] + NAMES[2:] + NAMES[:2],
                "Incorrect rotation")
        require(len({tuple(r["summary"]["stats"]["order"]) for r in runs}) == 1, "Repeated order mismatch")
        baseline = mean(r["deliverySeconds"] for r in runs if r["engine"] == NAMES[0])
        for i, engine in enumerate(NAMES):
            subset = [r for r in runs if r["engine"] == engine]
            require(len({r["summary"]["id"] for r in subset}) == 1, "Settings changed between repetitions")
            times = [r["deliverySeconds"] for r in subset]
            rows.append(dict(selection=group["label"], source=batch["source"], frames=batch["frames"],
                             engine=i, id=subset[0]["summary"]["id"], deliveries=times, mean=mean(times),
                             sd=stdev(times), speedup=baseline / mean(times),
                             consistency=consistency([result(root / group["path"] / r["dir"])[0]
                                                      for r in subset], batch["frames"]),
                             thermal=[r["summary"]["stats"]["telemetry"] for r in subset]))
    return rows


def trials(root, plan):
    points = []
    refs = Job(root / plan["ref"])
    sample = sorted(refs.indices)
    for entry in plan["points"]:
        candidate, _, run = result(root / entry["job"])
        refs.compatible(candidate)
        require(sample == sorted(candidate.indices), "Use precisely the reference frame set for the curve")
        stats = averages(scores(root / entry["metrics"], refs, candidate, sample))
        points.append(dict(engine=NAMES.index(run["engine"]), label=entry["label"], id=candidate.id,
                           samples=candidate.settings["samples"], error=stats["flip"], ssim=stats["ssim"],
                           seconds=run["frameTimes"]["mean"], delivery=run["deliverySeconds"],
                           frameTimes=run["times"]))
    return dict(points=points, intro=plan["intro"], observations=plan["observations"], reference=refs.id)



def ablations(root, plan):
    """Only compare runs within the same schedule. Charge all precompute."""
    groups = []
    for group in plan:
        ref = Job(root / group["reference"])
        tests = []
        order = None
        for line in group["points"]:
            job, manifest, run = result(root / line["job"])
            ref.compatible(job)
            require(run["engine"] != "blender", "Expected a native experiment")
            require(order is None or order == run["summary"]["stats"]["order"], "Different schedules")
            order = run["summary"]["stats"]["order"]
            q = scores(root / line["metrics"], ref, job, sorted(job.indices))
            r = record(job, manifest, run)
            reuse = [t["gpu"]["reuse"] for t in run["times"] if "reuse" in t["gpu"]]
            elapsed = sum(t["seconds"] for t in run["times"])
            tests.append(dict(label=line["label"], id=job.id, commit=r["commit"], engine=NAMES.index(r["engine"]),
                job=line["job"], seconds=r["mean"], warm=r["warm"], wall=r["delivery"], trace=r["stages"]["trace"],
                precompute=r["stages"]["precompute"], denoise=r["stages"]["denoise"], order=order,
                neighbours=r["stages"].get("neighbours"), shader=job.spec["native"]["shader"],
                spp=r["stages"]["meanSamples"], hits=mean(v["hitFraction"] for v in reuse) if reuse else None,
                built=sum(v["generated"] for v in reuse), settings=job.settings, adapter=r["gpu"],
                accel=r["stages"]["acceleration"], quality=averages(q),
                accelerationCounts=r["stages"]["operations"],
                rendering=elapsed, frameTimes=run["times"]))
        require(tests, "Missing ablation controls")
        groups.append(dict(name=group["name"], note=group["note"], reference=ref.id, points=tests,
                           historical=group.get("historical", False)))
    return groups


def history_sets(root, groups):
    """The offline CPU filter does not contribute to any movie timer."""
    from .temporal_filter import aggregate, neighbors
    evidence = []
    for group in groups:
        ref, test = (Job(root / group[k]) for k in ("reference", "test"))
        ref.compatible(test)
        timeline = {i: test.receipt(i)["cut"] for i in sorted(test.indices)}
        frames = sorted(test.indices)
        require(frames == sorted(ref.indices), "Mismatched history sources")
        trials = []
        before = None
        for label, path in group["variants"]:
            raw = read(root / path / "temporal.json")
            require(raw["schema"] == "rg-temporal-study/1" and raw["complete"] and
                    (raw["reference"], raw["test"]) == (ref.id, test.id) and raw["frames"] == frames,
                    "Stale history analysis")
            rows = raw["stats"]
            for key in ("stats", "before", "after"):
                require([r["index"] for r in raw[key]] == frames, "Incorrect temporal order")
            require(all(r["neighbors"] == list(neighbors(timeline, r["index"])) for r in rows),
                    "History crosses a cut or a gap")
            prior = aggregate(raw["before"])
            require(before is None or before == prior, "Inconsistent history control")
            before = prior
            guides = raw["guideCost"]
            trials.append(dict(name=label, motion=raw["motion"], camera=raw["trackCamera"],
                               guideSeconds=0 if guides is None else guides["total"] / len(frames),
                               filterSeconds=mean(r["filterSeconds"] for r in rows),
                               coverage=mean(r["coverage"] for r in rows),
                               after=aggregate(raw["after"]), frames=rows))
        require(len(trials) > 0, "Empty history group")
        evidence.append(dict(title=group["title"], note=group["note"], reference=ref.id, test=test.id,
                             frames=frames, before=before, variants=trials))
    return evidence


def slim(data):
    if isinstance(data, dict):
        return {k: slim(v) for k, v in data.items() if not (isinstance(v, str) and v.startswith("data:"))}
    if isinstance(data, list):
        return [slim(v) for v in data if not (isinstance(v, str) and v.startswith("data:"))]
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--folder", choices=("report", "pilot-report", "replay-report"), default="report")
    args = parser.parse_args()
    config = read(args.plan)
    root = args.root.resolve()
    target = root / args.folder
    target.mkdir(exist_ok=True)
    reels, films = {}, []
    machine = None
    for series in config["films"]:
        film, video, info = collect(root, target, series)
        if machine is None:
            machine = info
        require(machine["cpu"] == info["cpu"] and machine["gpu"] == info["gpu"], "Different hosts")
        films.append(film)
        reels[film["id"]] = video
        print("Collected", film["id"], flush=True)
    doc = dict(schema="rg-study/1", labels=LABELS, hardware=machine, films=films, recommend=config["recommend"],
               inventory=inventory(root, films, config.get("inventory")),
               adjustments=adjustments(root, config.get("adjustments", [])),
               ablations=ablations(root, config.get("ablations", [])),
               history=history_sets(root, config.get("history", [])),
               trials=trials(root, config["trials"]), method=config["method"], priorities=config["priorities"],
               repeats=repeat_sets(root, config["repeats"]), repeatNote=config["repeatNote"])
    if config.get("colour"):
        doc["colour"] = display_check(root, config["colour"], films)
    if config.get("preservation"):
        doc["preservation"] = preservation(root, config["preservation"], films)
    if config.get("cache"):
        doc["cache"] = startup(root / config["cache"], films[0]["source"])
    if config.get("controls"):
        sources = {f["name"]: f["source"] for f in films}
        require(all(f["source"] == sources[f["name"]] for f in films), "Input changed between resolutions")
        doc["controls"] = controls(root, sources, **config["controls"])
    write(target / "measurements.json", slim(doc))
    pack(doc, reels, target / "index.html")
    for path in (target / "measurements.json", target / "index.html"):
        with path.open("rb") as f:
            print(hashlib.file_digest(f, "sha256").hexdigest(), path)


if __name__ == "__main__":
    main()
