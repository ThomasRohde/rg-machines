"""Join the CLI archives to individual measurements by identity."""
from pathlib import Path
from statistics import mean, median, stdev
from math import isclose, isfinite

from .jobs import Job, read, require
from .duration import model as duration
from .solar import charge
from .board import collect as profile, preflight
from .progress import verify as verify_scores

NAMES = ["blender", "rust", "rust-production"]


def check_distribution(summary, samples, context):
    """Match the CLI's observed nearest-rank p95 and sample deviation."""
    if not samples:
        require(summary is None, f"Unexpected empty distribution in {context}")
        return
    require(all(type(t) in (float,int) and isfinite(t) and t > 0 for t in samples),
            f"Invalid frame intervals in {context}")
    ordered = sorted(samples)
    n = len(ordered)
    expected = dict(count=n, mean=mean(ordered), min=ordered[0], max=ordered[-1],
                    sd=stdev(ordered) if n>1 else 0., median=median(ordered),
                    p95=ordered[(95*n+99)//100-1])
    require(isinstance(summary,dict) and all(type(summary.get(k)) in (float,int)
            and isclose(summary[k], v, rel_tol=1e-10, abs_tol=1e-10) for k,v in expected.items()),
            f"Summary does not match the recorded intervals in {context}")


def check_run(job, run):
    full, times = run["summary"], run["times"]
    require(full == read(job.path/"summary.json") and full["verified"] == len(times)
            and 0 < full["renderWallSeconds"] <= full["deliverySeconds"] <= run["deliverySeconds"]
            and isfinite(run["deliverySeconds"]), f"Delivery accounting mismatch in {job.path}")
    expected = "blender" if job.spec["backend"] == "blender" else (
        "rust-production" if job.settings.get("mode") == "production" else "rust")
    require(run["engine"] == expected, f"Unexpected worker in {job.path}")
    size = 0
    for t in times:
        frame = job.receipt(t["index"])
        fields = ("index","seconds","latencySeconds","motionSeconds","gpu","io")
        size += frame["exr"]["bytes"] + frame["png"]["bytes"]
        require(t["bytes"] == frame["exr"]["bytes"] + frame["png"]["bytes"] and
                all(t.get(k) == frame.get(k) for k in fields),
                f"Changed receipt for frame {t['index']} in {job.path}")
    require(size == full["stats"]["bytes"], f"Inconsistent frame byte total in {job.path}")
    values = [t["seconds"] for t in times]
    check_distribution(run["frameTimes"], values, job.path)
    check_distribution(run["warm"], values[1:], job.path)


def result(path):
    path = Path(path)
    benchmark = read(path.parent / "results.json")
    require(benchmark["schema"] == "rg-benchmark/1", "Unexpected timing format")
    matches = [r for r in benchmark["runs"] if r["dir"] == path.name]
    require(len(matches) == 1, f"Expected one finished timing record for {path}, found {len(matches)}")
    run = matches[0]
    job = Job(path)
    stats = run["summary"]["stats"]
    require(job.spec == run["spec"] and job.id == run["summary"]["id"]
            and job.spec["input"] == benchmark["source"]
            and len(run["times"]) == stats["completed"] == len(job.indices)
            and [t["index"] for t in run["times"]] == stats["order"]
            and sorted(stats["order"]) == sorted(job.indices) == benchmark["frames"],
            f"Missing or cached frame in {path}")
    check_run(job, run)
    return job, benchmark, run


def acceleration_counts(times):
    """Count top-level operations per new exposure, even during warm-up."""
    totals = dict(build=0, refit=0, reuse=0)
    for row in times:
        gpu = row["gpu"]
        last = gpu["operation"]
        window = gpu.get("temporal")
        if window is None:
            actions = [last]
        else:
            count = len(window["generated"])
            # From the first motion filter, every newly generated exposure
            # forced a build. Old receipts carry only the final operation.
            # An empty slot update said "reuse" but did no work on the IAS.
            actions = window.get("operations", ["build"]*count)
            require(actions == ["build"]*count and last == (actions[-1] if actions else "reuse"),
                    "Inconsistent acceleration history")
        for action in actions:
            require(action in totals, "Unexpected acceleration operation")
            totals[action] += 1
    return totals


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
        solar = charge(stats["readyEvent"].get("startup", {}), times, job.settings)
        if solar:
            stage["solar"] = solar
        stage["latency"] = mean(t["latencySeconds"] for t in times)
        stage["operations"] = acceleration_counts(times)
        travel = [t["gpu"]["temporal"] for t in times if "temporal" in t["gpu"]]
        if travel:
            require(len(travel) == len(times), "Missing temporal exposures")
            stage["neighbours"] = dict(extra=sum(len(row["generated"]) for row in travel) - len(travel),
                                       coverage=mean(row["coverage"] for row in travel),
                                       traced=mean(row["tracedSpp"] for row in travel),
                                       time=mean(row["filter"] + row["correspondence"] for row in travel))
    delivery = run["deliverySeconds"]
    fixed = full["firstFrameSeconds"]
    data = dict(native=native, engine=run["engine"], id=job.id, preflight=preflight(run),
                info=job.spec["native" if native else "blender"],
                commit=batch["hardware"]["git"], codeHash=job.spec["renderer"], start=run["startUtc"],
                localChanges=batch["hardware"].get("changed"), settings=job.settings, tools=full["tools"],
                times=[t["seconds"] for t in sorted(times, key=lambda x: x["index"])], order=stats["order"],
                first=fixed, warm=run["warm"]["mean"], wall=full["renderWallSeconds"], delivery=delivery,
                probe=full["probeSeconds"], validate=full["validationSeconds"], scene=stats["sceneSeconds"],
                ready=stats["readySeconds"], startup=stats["readyEvent"], stages=stage,
                verify=stats["verificationSeconds"], encode=full["encodingSeconds"], gpu=gpu, board=profile(job, stats),
                bytes=stats["bytes"], films=sum(f["bytes"] for f in full["films"]), outputs=full["films"],
                estimate30=None, estimate60=None, **run["frameTimes"])
    if full["complete"] and stats["order"] == list(range(len(times))) and len(full["films"]) == 2:
        data["duration"] = duration(data)
        data["estimate30"], data["estimate60"] = [x["deliverySeconds"] for x in data["duration"]["projections"]]
    return data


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
