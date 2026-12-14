"""Audit one-hertz adapter samples. These counters include other device activity."""
from math import isfinite
from statistics import median

from .jobs import read, require


def estimate(samples, seconds, frames):
    """Trapezoid between power reports with endpoints held for <= 2 seconds."""
    require(isfinite(seconds) and seconds > 0 and frames > 0, "Invalid worker window")
    times = [s["seconds"] for s in samples]
    require(all(isfinite(t) and 0 <= t <= seconds+0.1 for t in times)
            and all(a <= b for a, b in zip(times, times[1:])), "Nonmonotonic worker clock")
    rows = [(min(s["seconds"], seconds), s["watts"]) for s in samples if s.get("watts") is not None]
    require(all(isfinite(w) and w >= 0 for t, w in rows), "Invalid power measurement")
    result = dict(seconds=seconds, valid=len(rows), coverage=0., meanWatts=None,
                  boardWh=None, perFrameJ=None, sampledWh=None, sampledSeconds=0., gaps=0)
    if not rows:
        return result
    delta = [b[0]-a[0] for a, b in zip(rows, rows[1:])]
    before, after = rows[0][0], seconds-rows[-1][0]
    supported = sum(dt for dt in delta if dt <= 3.)
    # Keep a subtotal over the covered part even if a run is ineligible
    # for extrapolation. Do not connect samples on opposite sides of a gap.
    sampled = sum(.5 * (a[1] + b[1]) * (b[0] - a[0])
                  for a, b in zip(rows, rows[1:]) if b[0] - a[0] <= 3.)
    result.update(sampledSeconds=supported, sampledWh=sampled/3600. if supported else None,
                  gaps=sum(dt > 3. for dt in delta),
                  coverage=supported/seconds, longestGap=max(delta, default=0.),
                  medianPeriod=median(delta) if delta else None, lead=before, tail=after)
    if len(rows) < 10 or supported < 0.90*seconds or max(before, after) > 2. or max(delta) > 3.:
        return result
    joules = rows[0][1]*before + rows[-1][1]*after
    joules += sampled
    result.update(meanWatts=joules/seconds, boardWh=joules/3600., perFrameJ=joules/frames)
    return result


def preflight(run):
    """Keep waiting out of the measured worker window. No inference for older runs."""
    item = run.get("preflight")
    if item is None:
        return None
    last = item["priorPercent"]
    require(item["adapter"] == 0 and item["limit"] == 20 and len(last) == 3
            and all(type(v) is int and 0 <= v <= 20 for v in last)
            and max(last) <= item["peak"] <= 100 and item["samples"] >= len(last)
            and isfinite(item["seconds"]) and item["seconds"] > 0, "Invalid idle preflight")
    return item


def collect(job, stats):
    raw = read(job.path / "telemetry.json")
    samples = raw["samples"]
    require(raw["summary"] == stats["telemetry"] and len(samples) == raw["summary"]["samples"],
            "Adapter summary changed since render")
    require(not raw.get("conflicts"), "Competing background renderer during measurement")
    keys = ["seconds", "watts", "clock", "temperature", "memory", "utilization", "thermalLimit", "powerLimit"]
    return dict(energy=estimate(samples, stats["elapsedSeconds"], stats["completed"]),
                columns=keys, readings=[[s.get(key) for key in keys] for s in samples], errors=raw["errors"])
