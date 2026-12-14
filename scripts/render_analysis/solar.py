"""Audit the extra camera rays and timing of separated solar reflections."""
import re
from math import isfinite

from .jobs import require


def charge(startup, times, settings):
    sample_limit = startup.get("solarSamples", 0)
    explicit = re.search(r"-solar(\d+)-", settings.get("experiment", ""))
    if explicit:
        require(sample_limit == int(explicit.group(1)), "Requested solar sample count not honoured")
    frames = [t["gpu"] for t in times]
    if not sample_limit:
        require(all("solar" not in t for t in frames), "Undeclared solar work")
        return None
    require(sample_limit in (128, 512, 2048) and frames and
            re.fullmatch("[0-9a-f]{64}", startup.get("solarSha256", "")),
            "Invalid direct reflection pass")
    pixels = settings["width"] * settings["height"]
    generated = total = covered = launches = 0
    seconds = 0.
    for t in frames:
        item = t.get("solar")
        require(item and all(type(item.get(key)) is int and item[key] >= 0
                             for key in ("pixels", "cameraSamples", "batches")),
                "Missing direct reflection measurement")
        count = len(t["temporal"]["generated"]) if "temporal" in t else 1
        require(item["pixels"] <= count*pixels and item["cameraSamples"] == item["pixels"]*sample_limit
                and (item["batches"] > 0) == (item["pixels"] > 0)
                and item["batches"] <= item["pixels"] and item["cameraSamples"] <= 2**24*item["batches"]
                and isfinite(item["seconds"]) and 0 <= item["seconds"] <= t["trace"],
                "Inconsistent coverage or cost of direct reflection")
        generated += count
        launches += item["batches"]
        seconds += item["seconds"]
        total += item["cameraSamples"]
        covered += item["pixels"]
    require(generated >= len(frames) and pixels > 0, "Incomplete exposure count")
    return dict(limit=sample_limit, shader=startup["solarSha256"], total=total,
                launches=launches, exposures=generated, selected=covered,
                coverage=covered/(generated*pixels), perFrame=total/len(frames),
                seconds=seconds/len(frames))
