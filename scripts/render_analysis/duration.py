"""One measured complete delivery, extended to a specified running time."""
from math import isclose, isfinite
from .jobs import require


def estimate(model, seconds):
    rate = model["rate"]
    require(type(seconds) is int and seconds > 0, "Invalid film duration")
    return estimate_frames(model, rate * seconds)


def estimate_frames(model, n):
    seconds = n/model["rate"]
    paired = round(model["pairBytes"] * n)
    videos = round(model["movieBytes"] * n)
    duration = (model["first"] + (n-1)*model["following"] +
                model["encode"]*n + model["overhead"])
    return dict(seconds=seconds, frames=n, deliverySeconds=duration,
                pairBytes=paired, movieBytes=videos, totalBytes=paired+videos)


def model(measurements):
    """Include the measured harness tail once, then extrapolate output throughput.

    The interval uses the time after the first verified pair through worker exit.
    This covers the pipeline drain, telemetry and any waits for the encoder thread.
    The printed warm mean is a different, worker-only statistic.
    """
    r = measurements
    n, rate = r["count"], r["settings"]["rate"]
    require(type(rate) is int and rate > 0 and n > 1 and r["order"] == list(range(n)),
            "Expect a complete chronological film")
    require(all(isfinite(r[k]) and r[k] > 0 for k in ("wall", "first", "encode", "delivery", "bytes", "films"))
            and r["wall"] > r["first"] and r["delivery"] >= r["wall"]+r["encode"],
            "Incomplete delivery accounting")
    m = dict(rate=rate, first=r["first"], overhead=r["delivery"]-r["wall"]-r["encode"],
             following=(r["wall"]-r["first"])/(n-1), encode=r["encode"]/n,
             pairBytes=r["bytes"]/n, movieBytes=r["films"]/n)
    observed = estimate_frames(m, n)
    require(isclose(observed["deliverySeconds"], r["delivery"], abs_tol=1e-8)
            and observed["totalBytes"] == r["bytes"] + r["films"], "Time or disk model does not close")
    return dict(schema="rg-duration/1", **m, observed=observed,
                projections=[estimate(m, seconds) for seconds in (30, 60)])


def resources(runs, jobs, whole):
    """Attach allocations only to measured comparisons. Preserve old exploratory records."""
    for r, job in zip(runs, jobs, strict=True):
        if r["native"]:
            initial = r["startup"]["peakAllocatedMiB"]
            peaks = [job.receipt(i)["peakAllocatedMiB"] for i in r["order"]]
            require(len(peaks) == r["count"] and 0 < initial <= min(peaks)
                    and peaks == sorted(peaks) and all(map(isfinite, peaks)),
                    "Missing peak working buffers")
            r["bufferMiB"] = peaks[-1]
        if whole:
            require(r["count"] == len(job.indices) == len(r["times"]) and len(r["outputs"]) == 2,
                    "Expected the complete film with both encodes")
            require(model(r) == r["duration"], "Mismatched duration estimates")
