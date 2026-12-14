"""Audit the extra camera rays and timing of separated solar reflections."""
import re
from math import isfinite

from .jobs import require


def charge(startup, times, settings):
    sample_limit = startup.get("solarSamples", 0)
    config = startup.get("solarFocus")
    require((sample_limit in (4096, 16384, 65536) and config == dict(base=128, pilot=32))
            or (sample_limit in (0, 128, 512, 2048) and config is None), "Unexpected solar schedule")
    explicit = re.search(r"-solar(\d+)-", settings.get("experiment", ""))
    if explicit:
        require(sample_limit == int(explicit.group(1)), "Requested solar sample count not honoured")
    frames = [t["gpu"] for t in times]
    if not sample_limit:
        require(all("solar" not in t for t in frames), "Undeclared solar work")
        return None
    require(frames and
            re.fullmatch("[0-9a-f]{64}", startup.get("solarSha256", "")),
            "Invalid direct reflection pass")
    pixels = settings["width"] * settings["height"]
    generated = total = covered = launches = refined = 0
    seconds = 0.
    for t in frames:
        item = t.get("solar")
        require(item and all(type(item.get(key)) is int and item[key] >= 0
                             for key in ("pixels", "cameraSamples", "batches")),
                "Missing direct reflection measurement")
        count = len(t["temporal"]["generated"]) if "temporal" in t else 1
        extent = item["pixels"]
        hot = item.get("focused", 0)
        require(type(hot) is int and 0 <= hot <= extent, "Invalid concentrated pixel count")
        expected = extent*sample_limit
        if config:
            require("focused" in item, "Missing concentrated pixel count")
            expected = config["pilot"]*extent + config["base"]*(extent-hot) + sample_limit*hot
            # Each exposure has its own final partial list. The sums are
            # aggregated across up to three exposures for a temporal delivery.
            batches = item.get("pilotBatches")
            minimum = (extent+65535)//65536
            require(type(batches) is int and minimum <= batches <= min(extent, minimum+max(0, count-1)),
                    "Invalid solar pilot count")
            # Each pilot list can contribute a final partial group to the
            # refinement pass. Each group needs two launches.
            pairs = item["batches"] - batches
            block = 2**24//sample_limit
            least = (hot+block-1)//block
            require(pairs % 2 == 0 and least <= pairs//2 <= min(hot, least+max(0, batches-1)),
                    "Invalid solar group count")
        else:
            require(hot == 0 and item.get("pilotBatches", 0) == 0 and item["batches"] <= extent, "Unexpected concentrated work")
        require(extent <= count*pixels and item["cameraSamples"] == expected
                and (item["batches"] > 0) == (extent > 0)
                and item["cameraSamples"] <= 2**24*item["batches"]
                and isfinite(item["seconds"]) and 0 <= item["seconds"] <= t["trace"],
                "Inconsistent coverage or cost of direct reflection")
        generated += count
        launches += item["batches"]
        seconds += item["seconds"]
        total += item["cameraSamples"]
        covered += extent
        refined += hot
    require(generated >= len(frames) and pixels > 0, "Incomplete exposure count")
    result = dict(limit=sample_limit, shader=startup["solarSha256"], total=total,
                  launches=launches, exposures=generated, selected=covered,
                  coverage=covered/(generated*pixels), perFrame=total/len(frames),
                  seconds=seconds/len(frames))
    if config:
        result["focus"] = dict(**config, pixels=refined, pilots=config["pilot"]*covered,
                               fraction=refined/covered if covered else None)
    return result
