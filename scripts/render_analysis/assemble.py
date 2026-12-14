"""Collect verified, fresh benchmark results and build the offline study."""
import argparse
import hashlib
import os
from pathlib import Path
from statistics import mean, stdev
from urllib.parse import quote

from .jobs import Job, read, require, select, write
from .tracks import positions, tracks
from .report_jobs import NAMES, averages, record, result, scores
from .board import preflight
from .archives import Archives, versions
from .exports import collect as more_films
from .lag import centers
from .media import LABELS, cv, crop, data_uri, reel, resize, srgb8, save, sheet, verify_trio
from .repeatability import consistency, exposure_cost, schedule
from .preservation import verified as preservation
from .display_check import collect as display_check
from .template import audience, pack
from .duration import resources
from .error_reel import error_reel
from .companion import for_series as companion
from .evidence import inventory, adjustments
from .regions import collect as regions
from .coverage import collect as coverage
from .motion_edges import collect as motion_regions
from .verification import collect as verification
from .shots import collect as shot_metrics
from .controls import collect as controls
from . import local_peaks, trial_areas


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
    resources(runs, jobs, whole)
    windows = None
    if any("neighbours" in r["stages"] for r in runs):
        cuts = positions(root / series["film"], jobs[0].spec["input"], jobs[0].settings["rate"], "cuts")
        require(all(j.receipt(i)["cut"] == cuts[i] for j in jobs for i in frames),
                "Receipts disagree with the complete cut schedule")
        windows = schedule([r["times"] for _, _, r in batch[1:]], dict(enumerate(cuts)))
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
    compare = None
    if series.get("comparison"):
        from .triptych import for_series as triptych
        compare = triptych(root, base, series, jobs, frames)
        compare["url"] = quote((base / "compare.mp4").relative_to(target).as_posix())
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
            from .patch_scores import verified as lpips
            refs["lpips"] = [lpips(root / name, high, job, sample)
                             for name, job in zip(ref["lpips"], jobs, strict=True)]
        sheet([high, *jobs], sample, base / "high-sample.jpg", ["Cycles reference", *LABELS], width=448)
    h, w, _ = jobs[0].shape
    return dict(id=series["id"], name=series["name"], resolution="4K" if w == 3840 else "1080p",
                source=jobs[0].spec["input"], assets=jobs[0].spec["assets"], width=w, height=h,
                rate=jobs[0].settings["rate"], frames=frames, whole=whole, favourite=series["favourite"],
                shots=shots, runs=runs, quality=qs, crops=crops, maps=maps, errors=errors, reference=refs,
                peaks=local_peaks.collect(root, base, jobs, series),
                byShot=shot_metrics(frames, series['shots'], [r['times'] for _, _, r in batch],
                                    [q['rows'] for q in raw]),
                verification=verification(root, target, series.get('audit'), batch),
                aperture=coverage(root, base, series.get('aperture'), jobs, high),
                motionErrors=motion_regions(root, series.get("motionErrors"), jobs, frames),
                surfaces=regions(root, base, series.get('surfaces'), jobs, high),
                tracks=tracks(root / series["film"], jobs, series.get("tracks"), base / "tracking"),
                images=[quote(Path(os.path.relpath(f.path / "frames", target)).as_posix())
                        for f in (jobs + ([high] if high else []))],
                links=[quote(Path(os.path.relpath(f, target)).as_posix()) for f in urls],
                companion=print_link, windows=windows, comparison=compare,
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
        jobs = []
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
            jobs.append(job)
        changes = consistency(jobs, [14, 56])
        require(b["sameDisplay"] == (changes["png"]["sameBytes"] == 2) and
                b["sameLinear"] == (changes["exr"]["samePixels"] == 2),
                "Startup image fingerprints disagree with decoded results")
        pairs.append(dict(engine=k, empty=a, populated=b, changes=changes))
    return pairs


def repeat_sets(root, groups, films=()):
    by_id = {f['id']: f for f in films}
    rows = []
    for group in groups:
        batch = read(root / group["path"] / "results.json")
        runs = batch["runs"]
        require(batch["complete"] and len(runs) == 9, "Need three complete repetitions per backend")
        require([r["engine"] for r in runs] == NAMES + NAMES[1:] + NAMES[:1] + NAMES[2:] + NAMES[:2],
                "Incorrect rotation")
        require(len({tuple(r["summary"]["stats"]["order"]) for r in runs}) == 1, "Repeated order mismatch")
        baseline = mean(r["deliverySeconds"] for r in runs if r["engine"] == NAMES[0])
        full = []
        if "complete" in group:
            film = by_id[group["complete"]]
            full = [result(root / path)[0] for path in film["paths"]]
            require(len(full) == 3 and full[0].spec["input"] == batch["source"],
                    "Expected the three full-film comparison jobs")
            cuts = {i: full[0].receipt(i)["cut"] for i in full[0].indices}
        for i, engine in enumerate(NAMES):
            subset = [r for r in runs if r["engine"] == engine]
            require(len({r["summary"]["id"] for r in subset}) == 1, "Settings changed between repetitions")
            times = [r["deliverySeconds"] for r in subset]
            jobs = [result(root / group["path"] / r["dir"])[0] for r in subset]
            extra = {}
            if full:
                costs = [exposure_cost(r["times"], cuts) for r in subset]
                require(costs[0] == costs[1] == costs[2], "Inconsistent warm-up or seeking")
                extra = dict(exposures=costs[0], meanFirst=mean(r["summary"]["firstFrameSeconds"] for r in subset),
                             meanWarm=mean(r["warm"]["mean"] for r in subset),
                             fullFilm=consistency([jobs[0], full[i]], batch["frames"]))
            rows.append(dict(selection=group["label"], source=batch["source"], frames=batch["frames"],
                             engine=i, id=subset[0]["summary"]["id"], deliveries=times, mean=mean(times),
                             sd=stdev(times), speedup=baseline / mean(times),
                             consistency=consistency(jobs, batch["frames"]), **extra,
                             preflights=[preflight(r) for r in subset],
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
                           preflight=preflight(run), frameTimes=run["times"]))
    return dict(points=points, intro=plan["intro"], observations=plan["observations"], reference=refs.id)



def ablations(root, plan, *, strict=False):
    """Only compare runs within the same schedule. Charge all precompute."""
    groups = []
    archives = Archives(root, strict) if plan else None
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
            quality = averages(q)
            areas = (trial_areas.collect(root, root / line["metrics"], ref, job, run, quality)
                     if group.get("areas") else None)
            tests.append(dict(label=line["label"], id=job.id, commit=r["commit"], engine=NAMES.index(r["engine"]),
                job=line["job"], preflight=r["preflight"], seconds=r["mean"], warm=r["warm"],
                binary=r["info"]["binaryHash"], modified=bool(r["localChanges"]),
                hostCode=r["codeHash"], transport=r["startup"].get("startup", {}).get("transportSha256"),
                wall=r["delivery"], trace=r["stages"]["trace"],
                precompute=r["stages"]["precompute"], denoise=r["stages"]["denoise"], order=order,
                neighbours=r["stages"].get("neighbours"), shader=job.spec["native"]["shader"],
                solar=r["stages"].get("solar"),
                spp=r["stages"]["meanSamples"], hits=mean(v["hitFraction"] for v in reuse) if reuse else None,
                built=sum(v["generated"] for v in reuse), settings=job.settings, adapter=r["gpu"],
                accel=r["stages"]["acceleration"], quality=quality, areas=areas,
                accelerationCounts=r["stages"]["operations"],
                rendering=elapsed, frameTimes=run["times"]))
        require(tests, "Missing ablation controls")
        if group.get("areas"):
            trial_areas.matching([t["areas"] for t in tests])
        if spec := group.get("motionErrors"):
            from .motion_edges import Guides, verify
            jobs = [Job(root / row["job"]) for row in group["points"]]
            data = read(root / spec["path"])
            require(data["schema"] == "rg-motion-errors/1" and group.get("areas"),
                    "Expected motion errors with matching aperture regions")
            verify(data, ref, jobs, root / spec["masks"], Guides(root / spec["guides"]), sorted(order))
            for t, values in zip(tests, data["pooled"][1:], strict=True):
                t["areas"]["motion"] = values
                t["areas"]["motionReference"] = data["pooled"][0]
                t["areas"]["pairs"] = len(data["transitions"])
        evidence = None
        if windows := group.get("windows"):
            from .moving_windows import attach_trials
            attach_trials(root, windows, ref.id, tests)
        if paths := group.get("schedules"):
            from .scheduling import step_evidence
            evidence = step_evidence(root, paths, group["points"])
        scope = (f'{ref.settings["height"]}p · {len(order)} frames · '
                 f'Cycles cap {ref.settings["samples"]}')
        groups.append(dict(name=group["name"], note=group["note"], reference=ref.id, points=tests, scope=scope, schedules=evidence, versions=versions(tests, archives),
                           historical=group.get("historical", False)))
    return groups


def decisions(groups, entries):
    """Tie each short finding to two actual runs of one controlled experiment."""
    out = []
    for row in entries:
        name = row["group"]
        matches = [g for g in groups if not g["historical"] and g["name"] == name]
        require(len(matches) == 1, f"Missing or ambiguous experiment {name}")
        points = matches[0]["points"]
        jobs = [t["job"] for t in points]
        pair = [row["first"], row["last"]]
        require(pair[0] != pair[1] and all(jobs.count(key) == 1 for key in pair),
                f"Unmatched decision {name}")
        a, b = [points[jobs.index(key)] for key in pair]
        fields = ("engine", "binary", "hostCode", "shader", "order")
        require(all(a[key] == b[key] for key in fields), f"Confounded comparison {name}")
        out.append({**row, "ids": [a["id"], b["id"]]})
    return out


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
               ablations=ablations(root, config.get("ablations", []), strict=config.get("archives", False)),
               history=history_sets(root, config.get("history", [])),
               trials=trials(root, config["trials"]), method=config["method"], priorities=config["priorities"],
               repeats=repeat_sets(root, config["repeats"], config["films"]), repeatNote=config["repeatNote"])
    if config.get("answers"):
        doc["answers"] = config["answers"]
    if config.get("decisions"):
        doc["decisions"] = decisions(doc["ablations"], config["decisions"])
    if config.get("exports"):
        doc["exports"] = more_films(root, target)
        if config.get("catalog"):
            from .exports import CASES
            from .catalog import attach
            attach(root, CASES, doc["exports"])
        require(len({x["source"] for x in doc["exports"]} | {f["source"] for f in films}) == 8,
                "Expected eight distinct exports")
        builds = {r["info"]["binaryHash"] for f in films for r in f["runs"][1:]}
        require(len(builds) == 1 and all(v["build"] in builds for x in doc["exports"] for v in x["modes"]),
                "Export checks used a different renderer")
    if config.get("matches"):
        from .matched import collect as matched
        doc["matches"] = {size: matched(root, target, config, size) for size in ("4k", "hd")}
    if config.get("promotion"):
        from .promotion import collect as promotion
        doc["promotion"] = promotion(root, config["promotion"], config["films"])
    if config.get("packing"):
        from .packing import collect as packing
        doc["packing"] = packing(root, config["packing"], films[0]["source"], config["films"])
    if config.get("colour"):
        doc["colour"] = display_check(root, config["colour"], films)
    if config.get("preservation"):
        doc["preservation"] = preservation(root, config["preservation"], films)
        if config.get("archiveCrops"):
            from .archive_crops import verified as archive_crops
            doc["preservation"]["peaks"] = archive_crops(root / config["archiveCrops"], doc["preservation"])
    if config.get("cache"):
        doc["cache"] = startup(root / config["cache"], films[0]["source"])
    if config.get("controls"):
        sources = {f["name"]: f["source"] for f in films}
        require(all(f["source"] == sources[f["name"]] for f in films), "Input changed between resolutions")
        doc["controls"] = controls(root, sources, ablations=config.get("ablations", []), **config["controls"])
    if config.get("edgeReview"):
        from .edge_review import collect as edge_review
        doc["controls"]["plates"].append(edge_review(root, config["adjustments"], doc["adjustments"], target))
    write(target / "measurements.json", slim(doc))
    pack(doc, reels, target / "index.html")
    outputs = [target / "measurements.json", target / "index.html"]
    if doc.get("matches", {}).get("4k", {}).get("motion"):
        audience(doc, target / "viewing-room.html")
        outputs.append(target / "viewing-room.html")
    for path in outputs:
        with path.open("rb") as f:
            print(hashlib.file_digest(f, "sha256").hexdigest(), path)


if __name__ == "__main__":
    main()
