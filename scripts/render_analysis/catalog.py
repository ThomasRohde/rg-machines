"""Cross-check authored finishes against both meshes and the GPU shutter."""
from .jobs import read, require
from .media import data_uri
from .tracks import positions


def totals(rows, fields):
    return {name: sum(r[name] for r in rows) for name in fields}


def verify(schedule, mesh, motion, model):
    frames, source = schedule["frames"], schedule["source"]
    n = len(frames)
    parts = model["pairs"]
    require(n and model["frames"] > max(frames) and len(parts) > 0
            and model["parts"] == sum(x["count"] for x in parts)
            and model["bodies"] == sum(x["bodies"] for x in parts)
            and 0 < model["keys"] <= model["bodies"]
            and all(x["kind"] in model["kinds"] and x["material"] in model["materials"]
                    and 0 < x["count"] <= x["bodies"] for x in parts), "Invalid component counts")
    require(mesh["source"] == motion["source"] == source and
            motion["frames"] == mesh["info"]["frames"] == frames == [row["index"] for row in mesh["rows"]]
            and motion["shutter"] == 90 and motion["rate"] == 24,
            "The two meshes did not use the same exposure schedule")
    require([(r["index"], r["key"]) for r in motion["rows"]]
            == [(i, s) for i in frames for s in ("early", "visibility", "late")],
            "Unexpected GPU shutter keys")
    for doc, fields, size in ((mesh, ("pixels", "mismatches", "interiorDisagreements"), 320*180),
                              (motion, ("pixels", "errors", "awayFromEdge"), 960*540)):
        require(all(0 <= r[fields[2]] <= r[fields[1]] <= r["pixels"] == size for r in doc["rows"])
                and {k: doc[k] for k in fields} == totals(doc["rows"], fields), "Invalid ray counts")
    if schedule["name"] == "Eight finishes":
        require(len(parts) == len(model["kinds"]) == len(model["materials"]) == 8
                and {p["kind"] for p in parts} == set(model["kinds"])
                and {p["material"] for p in parts} == set(model["materials"]),
                "The full authored set is absent from Eight finishes")


def attach(root, cases, exports):
    for (slug, name, *_), entry in zip(cases, exports, strict=True):
        require(entry["name"] == name, "Misordered export")
        base = root / "checks" / ("ids-" + slug + "-catalog")
        mesh = read(base / "blender-geometry/silhouettes.json")
        motion = read(base / "agreement.json")
        model = positions(root / "inputs" / (name + ".rgfilm"), entry["source"], 24, "catalog")
        verify(entry, mesh, motion, model)
        entry["geometry"] = dict(model=model, mesh=mesh, motion=motion,
                                 meshImage=data_uri(base / "blender-geometry/agreement.png"),
                                 motionImage=data_uri(base / "motion.png"))
