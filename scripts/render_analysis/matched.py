"""Audit the fitted Cycles controls, then test them away from the fitting views."""
from argparse import ArgumentParser
import math
import os
from pathlib import Path
from statistics import mean
import subprocess
from urllib.parse import quote

from .assess import analyze
from .calibration import FRAMES, SIZES, batch_names, cycles, score_fields, verified
from .jobs import Job, cv, np, read, require, write
from .media import data_uri, save_display_png
from .moving_windows import SIDE, analyze as windows
from .report_jobs import NAMES, record, result, scores
from .verification import collect as audit


def sensitivity(selection):
    """Describe stability of a completed fit. Never change which jobs run."""
    fields = ("flip", "psnr", "ssim", "msSsim", "deltaE76", "edgeF1", "relativeYMAE")
    views = selection["frames"]
    points = selection["candidates"]
    require(views == FRAMES and len({p["cap"] for p in points}) == len(points) > 1,
            "Expected four named fitting frames and distinct candidate caps")
    for p in [*points, *selection["modes"]]:
        require(all(math.isfinite(p[k]) for k in fields) and len(p["perFrame"]) == len(views)
                and all(math.isfinite(v) and 0 <= v <= 1 for v in p["perFrame"])
                and math.isclose(mean(p["perFrame"]), p["flip"], rel_tol=1e-12),
                "Inconsistent fit values")
    rows = []
    for mode in selection["modes"]:
        options = {}
        for key in fields:
            target = mode[key]
            best = min(points, key=lambda p: (abs(p[key]-target), p["cap"]))
            bounds = [min(p[key] for p in points), max(p[key] for p in points)]
            options[key] = dict(cap=best["cap"], target=target, actual=best[key],
                                spanned=bounds[0] <= target <= bounds[1], bounds=bounds)
        require(options["flip"]["cap"] == mode["selected"], "Unexpected original choice")
        tests = []
        for j, index in enumerate(views):
            def train(row):
                return mean(x for i, x in enumerate(row["perFrame"]) if i != j)
            target = train(mode)
            chosen = min(points, key=lambda p: (abs(train(p)-target), p["cap"]))
            tests.append(dict(frame=index, cap=chosen["cap"], train=abs(train(chosen)-target),
                              native=mode["perFrame"][j], cycles=chosen["perFrame"][j]))
        rows.append(dict(mode=mode["mode"], options=options, omitted=tests,
                         heldOutMAE=mean(abs(t["native"]-t["cycles"]) for t in tests)))
    return rows


def holdout(frames, excluded=FRAMES):
    """Exclude any transition that touches an image used to select the cap."""
    require(frames and frames == sorted(set(frames)), "Expected a unique ordered sequence")
    keep = [i for i, frame in enumerate(frames) if frame not in excluded]
    steps = [i for i in keep if i+1 in keep and frames[i+1] == frames[i]+1]
    require(steps, "No held-out transitions")
    return keep, steps


def pool(views, fields):
    """One vote per window or step, regardless of how long its shot lasts."""
    result = []
    for i, name in enumerate(fields):
        rows = [v["rows"][i] for v in views]
        require(all(row["name"] == name for row in rows), "Window order changed")
        result.append(dict(name=name, error=mean(x for r in rows for x in r["error"]),
                           change=mean(x for r in rows for x in r["change"])))
    return result


def compare_motion(root, target, additional, limits=()):
    # Re-evaluate the independent scene-linear captures and grade all jobs
    # with a single OCIO processor. Do not mix in the screen-space video.
    paths = ["native-4k/rust-01", "native-4k/rust-production-01"]
    names = ["Cycles · 96", "Cinematic", "Production"]
    for cap, folder in additional:
        names.append(f"Cycles · {cap}")
        paths.append(folder+"/blender-01")
    for test in limits:
        names.append(test["label"])
        paths.append(test["path"])
    report, copies = windows(root, "trials", paths)
    require(len(report["views"]) == 6 and len(report["ids"]) == len(names)
            and all(len(Job(root/p).indices) == 120 for p in paths), "Expected six views and full films")
    views = []
    for index, (v, stack) in enumerate(zip(report["views"], copies, strict=True)):
        frames = v["frames"]
        keep, steps = holdout(frames)
        rows = []
        for label, src in zip(names, v["results"], strict=True):
            require(len(src["perFrame"]) == len(frames) == len(src["perStep"])+1,
                    "Bad window or transition count")
            rows.append(dict(name=label, error=[src["perFrame"][i] for i in keep],
                             change=[src["perStep"][i] for i in steps], hashes=src["hashes"]))
        # Use a single RGB16 strip. The player pans each engine by exactly
        # the same integer offset, including on the four calibration frames.
        tile = np.concatenate([np.concatenate(sequence, axis=1) for sequence in stack], axis=0)
        require(tile.shape == (SIDE*(len(names)+1), SIDE*len(frames), 3), "Unexpected film strip")
        out = target/"proofs"/"calibration"/f"window-{index}.png"
        rgb = np.rint(np.clip(tile, 0, 1)*65535).astype(np.uint16)
        save_display_png(out, rgb)
        check = cv.imread(str(out), cv.IMREAD_UNCHANGED)
        require(check is not None and np.array_equal(check[..., ::-1], rgb), "Window strip changed")
        views.append(dict(title=v["title"], frames=frames, samples=v["samples"], rows=rows,
                          kept=[frames[i] for i in keep], steps=[frames[i] for i in steps],
                          image=data_uri(out)))
    seen = [i for v in views for i in v["frames"]]
    require(sorted(set(seen).intersection(FRAMES)) == FRAMES, "Missing fitting frames")
    return dict(views=views, names=names, ids=report["ids"], side=SIDE, ocio=report["ocio"],
                pooled=pool(views, names), windows=sum(len(v["kept"]) for v in views),
                steps=sum(len(v["steps"]) for v in views))


def matched_review(root, target, name, batches, film, run):
    doc = "calibration/"+name+".json"
    if run:
        script = Path(__file__).resolve().parents[1]/"audit-render-study.mjs"
        subprocess.run(["node", str(script), str(root/film), str(root/doc),
                        *(str(j.path.parent) for j, _, _ in batches)], check=True,
                       env={**os.environ, "CUDA_VISIBLE_DEVICES": "-1"})
    return audit(root, target, doc, batches)


def applied(root, target, size, series, selection, room, *, run):
    """Measure delivered outputs and new views independently of the sweep."""
    ref = Job(root/series["reference"]["job"])
    indices = sorted(ref.indices)
    require(ref.shape == SIZES[size] and ref.settings["samples"] == 512 and
            ref.settings["threshold"] == .002, "Unexpected reference")
    original = [result(root/p) for p in series["paths"]]
    require([r["engine"] for _, _, r in original] == NAMES and
            (room or indices == FRAMES), "Missing reference views or modes")
    caps = sorted({m["selected"] for m in selection["modes"]})
    paths = [pair[int(room)] for pair in batch_names(size, caps)]
    extra = [result(root/p/"blender-01") for p in paths]
    docs = []
    for i, (job, batch, raw) in enumerate([*original, *extra]):
        ref.compatible(job)
        require(batch["complete"] and set(indices) <= job.indices, "Incomplete comparison")
        t = record(job, batch, raw)
        if not room:
            require(t["order"] == list(range(120)) and len(t["outputs"]) == 2,
                    "Full film with both encodes required")
        audit_data = None
        if i >= len(original):
            j = i-len(original)
            cycles(original[0][0].spec, job.spec, caps[j])
            require(len(batch["runs"]) == 1 and (not room or t["order"] == indices),
                    "Unexpected fitted sequence")
            file = paths[j]
            audit_data = matched_review(root, target, file, [(job, batch, raw)], series["film"], run)
            metrics = root/"calibration"/file
            if run:
                analyze(ref, job, indices, metrics, False, True)
        else:
            metrics = root/series["reference"]["metrics"][i]
        rating = score_fields(scores(metrics, ref, job, indices))
        folder = quote(Path(os.path.relpath(job.path/"frames", target)).as_posix())
        docs.append(dict(quality=rating, id=job.id, cap=job.settings["samples"], engine=t["engine"],
                         timing=t, audit=audit_data, folder=folder))
    pairs = []
    for i, choice in enumerate(selection["modes"], 1):
        chosen = docs[i]
        alternate = docs[3+caps.index(choice["selected"])]
        require(chosen["engine"] == choice["engine"] and
                (room or (chosen["id"] == choice["id"] and
                          chosen["quality"]["perFrame"] == choice["perFrame"])), "Wrong native target")
        pairs.append(dict(native=i, cycles=3+caps.index(choice["selected"]),
                          speedup=None if room else alternate["timing"]["delivery"]/chosen["timing"]["delivery"],
                          flipGap=chosen["quality"]["flip"]-alternate["quality"]["flip"]))
    return dict(frames=indices, jobs=docs, reference=ref.id, pairs=pairs)


def collect(root, target, plan, size, *, run=False):
    choices = verified(root, size)
    bell, room = (next(s for s in plan["films"] if s["id"] == name+size) for name in ("bell", "room"))
    samples = [result(root/p["name"]/"blender-01") for p in choices["candidates"]]
    sweep = matched_review(root, target, "fitting-"+size, samples, bell["film"], run)
    film = applied(root, target, size, bell, choices, False, run=run)
    transfer = applied(root, target, size, room, choices, True, run=run)
    data = dict(selection=choices, sensitivity=sensitivity(choices), sweepAudit=sweep, film=film, room=transfer)
    if plan.get("checkViews"):
        from .check_views import compare
        data["checks"] = compare(root, target, bell, size, film, matched_review, run)
    if size == "4k":
        caps = sorted({m["selected"] for m in choices["modes"]})
        more = [(c, f"matched-film-4k-{c}") for c in caps]
        if plan.get("stretch"):
            from .stretch import collect as stretch
            require("checks" in data, "Need the extra reference frames before the stretch tests")
            data["limits"] = stretch(root, target, bell)
        limits = data.get("limits", [])
        data["motion"] = compare_motion(root, target, more, limits)
        require(data["motion"]["ids"] == [j["id"] for j in film["jobs"]+limits], "Wrong exposure sources")
    return data


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("size", choices=SIZES)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--plan", type=Path, default=Path("scripts/render_analysis/study.json"))
    args = parser.parse_args()
    cv.setNumThreads(1)
    root = args.root.resolve()
    data = collect(root, root/"report", read(args.plan), args.size, run=True)
    for name in ("film", "room"):
        block = data[name]
        for pair in block["pairs"]:
            native, other = (block["jobs"][pair[k]] for k in ("native", "cycles"))
            print(name, native["engine"], other["cap"], "FLIP gap", pair["flipGap"], "speedup", pair["speedup"])
    if "checks" in data:
        for i, row in enumerate(data["checks"]["pairs"], 1):
            print(data["film"]["jobs"][i]["engine"], "held-out FLIP gap", row["uniform"],
                  "duration-weighted", row["byDuration"], "of 8 with lower error", row["lower"])
    if "motion" in data:
        for v in data["motion"]["views"]:
            v.pop("image")
        print(data["motion"]["pooled"])
    write(root/"calibration"/f"matched-{args.size}.json", data)


if __name__ == "__main__":
    main()
