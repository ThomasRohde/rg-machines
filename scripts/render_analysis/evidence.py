"""Cross-check full-film inventory and independent history controls."""
from pathlib import Path
from .jobs import Job, read, require
from .media import checksum
from .history_delta import lens, matched_programs, summary


def inventory(root, films, name):
    if not name:
        return None
    data = read(root / name)
    require(data["schema"] == "rg-inventory/1" and data["settings"]["rate"] == 24
            and data["settings"]["shutter"] == 90, "Unexpected scene inventory")
    for row in data["items"]:
        asset = row["film"]
        require(Path(asset).name == asset and checksum(root / "inputs" / asset) == row["source"],
                "Unexpected geometry source")
        require(0 < row["trianglesUnbound"] <= row["triangles"] and
                0 < row["uniqueMeshes"] <= row["instances"] and
                0 < row["distinctExposures"] <= row["frames"], "Invalid scene counts")
    for film in films:
        matched = [r for r in data["items"] if r["source"] == film["source"]]
        require(len(matched) == 1, "Missing geometry inventory")
        row = matched[0]
        if film["whole"]:
            require(row["frames"] == len(film["frames"]), "Incomplete inventory")
        for run in film["runs"][1:]:
            ready = run["startup"]
            require(row["triangles"] == ready["triangles"]
                    and row["instances"] == ready["startup"]["instances"]
                    and row["uniqueMeshes"] == ready["startup"]["meshes"],
                    "CPU geometry inventory disagrees with device startup")
            if "residency" in ready["startup"]:
                allocation = ready["startup"]["residency"]
                for key, source in [("structures", "uniqueShapes"),
                                    ("acceleratorTriangles", "trianglesGeometric"),
                                    ("vertexBuffers", "vertexStreams"),
                                    ("triangleBuffers", "triangleStreams"),
                                    ("attributeBytes", "attributeBytes")]:
                    require(allocation[key] == row[source], f"GPU geometry mismatch for {key}")
                require(allocation["accelerationBytes"] > 0, "Empty acceleration structures")
    return data


def adjustments(root, plan):
    rows = []
    for item in plan:
        data = read(root / item["result"])
        paths = [root / item[k] for k in ("reference", "base", "filtered")]
        jobs = [Job(p) for p in paths]
        ref, a, b = jobs
        ref.compatible(a)
        a.compatible(b)
        guides = read(root / item["guides"] / "guides.json")
        require(data["schema"] == "rg-temporal-adjustment/1"
                and guides["exe"] == data["guides"]
                and guides["source"] == data["source"] == ref.spec["input"]
                and [job.id for job in jobs] == [data["reference"], data["base"], data["filtered"]]
                and a.indices == b.indices and a.indices <= ref.indices
                and a.spec["native"] == b.spec["native"] and a.spec["renderer"] == b.spec["renderer"]
                and {**a.settings, "experiment": b.settings["experiment"]} == b.settings,
                "Invalid temporal control pair")
        require([v["index"] for v in data["rows"]] == sorted(a.indices)
                and summary(data["rows"]) == data["summary"], "Missing history measurements")
        matched_programs(a, b)
        aperture = root/item["aperture"] if "aperture" in item else None
        stamps = lens(aperture, a, a.indices) if aperture else None
        for v in data["rows"]:
            k = v["index"]
            t = b.receipt(k)
            if stamps:
                require(t["gpu"]["distribution"] == a.receipt(k)["gpu"]["distribution"]
                        and v["mask"] == stamps[k] == checksum(aperture/"cpu-variance"/f"{k:06}.png")
                        and v["images"] == [j.receipt(k)["png"]["sha256"] for j in jobs],
                        "Unmatched optical mask or timing pair")
            expected = [n for n in (k-1, k+1) if dict(guides["profile"]["frames"]).get(n) == t["cut"]]
            require(expected == v["guides"] and "temporal" not in a.receipt(k)["gpu"]
                    and t["gpu"]["temporal"]["coverage"] == v["coverage"], "Unexpected exposure set")
        rows.append(dict(title=item["title"], **data))
    return rows
