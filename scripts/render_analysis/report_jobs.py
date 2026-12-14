"""Join the CLI archives to individual measurements by identity."""
from pathlib import Path
from statistics import mean

from .jobs import Job, read, require
from .duration import model as duration
from .solar import charge
from .board import collect as profile, preflight
from .progress import verify as verify_scores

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
            and [t["index"] for t in run["times"]] == stats["order"]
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
        solar = charge(stats["readyEvent"].get("startup", {}), times, job.settings)
        if solar:
            stage["solar"] = solar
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
