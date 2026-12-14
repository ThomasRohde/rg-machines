"""Recheck the chosen caps on two further whole frames per shot."""
import os
from pathlib import Path
from statistics import mean
import subprocess
import sys
from urllib.parse import quote

from .assess import analyze
from .calibration import FRAMES, SIZES, batch_names, score_fields
from .jobs import Job, require
from .patch_scores import verified as lpips
from .report_jobs import record, result, scores

CHECK = [9, 29, 40, 44, 48, 52, 70, 103]


def selection(cuts):
    """The first and third quarter of each shot, rounded down, fixed before the sweep."""
    require(len(cuts) == 120, "Expected the complete Breakfast Bell timeline")
    starts = [i for i in range(len(cuts)) if not i or cuts[i] != cuts[i-1]]
    require(starts == [0, 39, 46, 54], "Unexpected Breakfast Bell cut list")
    stops = starts[1:]+[len(cuts)]
    counts = [b-a for a, b in zip(starts, stops)]
    frames = [a+n*q//4 for a, n in zip(starts, counts) for q in (1, 3)]
    require(frames == CHECK and set(frames).isdisjoint(FRAMES), "Independent views required")
    return counts


def combine(values, counts):
    """Equal-shot and approximate duration-weighted means from the same eight views."""
    require(len(values) == 2*len(counts) == 8 and min(counts) > 0, "Invalid sampling weights")
    per_shot = [mean(values[i:i+2]) for i in range(0, len(values), 2)]
    weighted = sum(v*n for v, n in zip(per_shot, counts))/sum(counts)
    return dict(byShot=per_shot, uniform=mean(values), byDuration=weighted)


def compare(root, target, series, size, film, audit, run):
    name = "check512-"+size
    reference = result(root/name/"blender-01")
    ref, batch, raw = reference
    require(ref.id == film["reference"] and ref.shape == SIZES[size] and batch["complete"] and
            len(batch["runs"]) == 1 and raw["summary"]["stats"]["order"] == CHECK and
            sorted(ref.indices) == CHECK, "Different reference renderer or sample")
    review = audit(root, target, name, [reference], series["film"], run)
    caps = [j["cap"] for j in film["jobs"][3:]]
    paths = [root/p for p in series["paths"]]+[root/p/"blender-01" for p, _ in batch_names(size, caps)]
    jobs = [Job(p) for p in paths]
    require([j.id for j in jobs] == [d["id"] for d in film["jobs"]] and
            all(j.indices == set(range(120)) for j in jobs), "Expected actual delivery frames")
    counts = selection([jobs[0].receipt(i)["cut"] for i in range(120)])
    rows = []
    for path, job in zip(paths, jobs):
        folder = root/"calibration"/name/path.parent.name/path.name
        model = folder/"lpips.json"
        if run:
            analyze(ref, job, CHECK, folder, False, True)
            subprocess.run([sys.executable, "-m", "scripts.render_analysis.neural",
                            str(ref.path), str(path), str(model), "--frames", ",".join(map(str, CHECK))],
                           check=True)
        measurements = score_fields(scores(folder, ref, job, CHECK))
        neural = lpips(model, ref, job, CHECK)
        rows.append(dict(id=job.id, metrics=measurements, neural=neural,
                         flip=combine(measurements["perFrame"], counts)))
    comparisons = []
    for pair in film["pairs"]:
        a, b = [rows[pair[k]]["metrics"]["perFrame"] for k in ("native", "cycles")]
        gaps = [x-y for x, y in zip(a, b)]
        comparisons.append(dict(native=pair["native"], cycles=pair["cycles"], gaps=gaps,
                                lower=sum(x < 0 for x in gaps), **combine(gaps, counts)))
    folder = quote(Path(os.path.relpath(ref.path/"frames", target)).as_posix())
    return dict(frames=CHECK, counts=counts, reference=ref.id, jobs=rows,
                pairs=comparisons, audit=review, folder=folder, timing=record(*reference))
