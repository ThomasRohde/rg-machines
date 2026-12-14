"""Run a new, independent comparison without the historical development tree.

Use an empty local results root with exact copies of the input films in inputs/.
Default is a CPU-only preflight. Run the module from the repository root.
"""
import argparse
from copy import deepcopy
from pathlib import Path
import subprocess as sp
import sys
from .jobs import read, require, write

STUDY = Path(__file__).with_name("study.json")
ROOT = STUDY.resolve().parents[2]


def batches(plan):
    """Keep distinct selections and measurement order stable."""
    stages = {}
    for series in plan["films"]:
        for job in series["paths"]:
            stages[Path(job).parent.name] = None
    for series in plan["films"]:
        if ref := series.get("reference"):
            for key in ("convergenceCheck", None):
                item = ref.get(key) if key else ref
                if item:
                    stages[Path(item["job"]).parent.name] = None
    for row in plan["repeats"]:
        stages[row["path"]] = None
    for row in plan["trials"]["points"]:
        stages[Path(row["job"]).parent.name] = None
    return list(stages)


def fresh(source, pilot, neural):
    """Keep the original shot choices. Drop machine-specific prose and old scores."""
    settings = deepcopy(source)
    intro = ("Clocks in this run include process setup and output. Speedups compare the same "
             "requested frame indices and charge extra camera exposures to the renderer using them.")
    if pilot:
        film = next(s for s in settings["films"] if s["id"] == "bellhd")
        settings["films"] = [film]
        film.pop("reference", None)
        film.pop("comparison", None)
        film.update(id="motion", paths=["motion/"+n+"-01" for n in ("blender", "rust", "rust-production")],
                    metrics=["pilot-quality/rust", "pilot-quality/rust-production"],
                    shots=[[12, 14, "Release"], [36, 38, "Approach"], [39, 41, "Dominoes"],
                           [46, 50, "Lever"], [54, 56, "Bell"]],
                    caption="HD excerpts at 24 fps. Frames 12–16 and 36–58.",
                    maps=[14, 41, 50, 56])
    for film in settings["films"]:
        film.pop("surfaces", None)
        film.pop("aperture", None)
        film.pop("audit", None)
        film.pop("motionErrors", None)
        film.update(lag={}, notes=[], finding="A matched local replay",
                    abstract=intro + (" This selection excludes film encoding." if pilot or
                                      film["id"].startswith("room") else " Delivery includes both films."))
        if "reference" in film:
            ref = film["reference"]
            ref["convergence"] = ("The two higher sample caps share one material seed and use denoising."
                                   if "convergenceCheck" in ref else
                                   "A denoised high-sample render can still have bias.")
            if not neural:
                ref.pop("lpips", None)
    curve = settings["trials"]
    curve.update(observations=[], intro="Each point measures a fresh selection of four HD shots against the higher-sample Cycles reference.")
    if pilot:
        curve.update(ref="motion/blender-01", points=[],
                     intro="Use the complete protocol for the sampling curve and three repeated timings.")
    return dict(films=settings["films"], trials=curve, repeats=[] if pilot else settings["repeats"],
                method=settings["method"][:3], priorities=[
                    ["Review moving highlights", "Inspect the glass, brass and edges of falling dominoes at quarter speed."],
                    ["Check local performance", "Look at the clock, power and thermal traces before interpreting small timing differences."]],
                recommend=[["Performance", "Compare delivery time, throughput and warm frames separately."],
                           ["Image quality", "Use the comparison handle and unscaled details to judge the material response."],
                           ["Motion", "Check the frames immediately after a cut and the first few impacts."]],
                repeatNote=("No repeated trials in this excerpt." if pilot else
                    "Three fresh runs per engine, selection and resolution. Order rotates on each repetition. "
                    "Each engine renders the four stills and the 23 motion frames in separate jobs."))


def run(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--pilot", action="store_true", help="28 HD frames, no higher-sample or repeat tests")
    parser.add_argument("--without-lpips", action="store_true", help="Skip the optional neural comparison")
    parser.add_argument("--browser", choices=("chrome", "msedge"))
    parser.add_argument("--idle", action="store_true", help="Before each timed run, wait for an idle NVIDIA GPU 0")
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--run", action="store_true", help="Render, audit, score and assemble")
    action.add_argument("--collect", action="store_true", help="Audit finished batches and regenerate this replay")
    args = parser.parse_args(argv)
    if args.idle and not args.run:
        parser.error("--idle accompanies --run")
    node = ROOT / ".tools/node_modules/node/bin/node.exe"
    node = str(node) if node.is_file() else "node"
    root = args.root.resolve()
    require((root / "inputs").is_dir(), "Create a comparison directory with a populated inputs subfolder")
    plan = fresh(read(STUDY), args.pilot, not args.without_lpips)
    paths = batches(plan)
    review = "pilot-report" if args.pilot else "replay-report"
    config = root / review / "plan.json"

    def launch(*cmd):
        print(sp.list2cmdline(cmd), flush=True)
        sp.run(cmd, check=True, cwd=ROOT)

    if not args.collect:
        command = [node, "scripts/renderer-study.mjs", "--root", root, *paths]
        if not args.run:
            launch(*command)
            print("Preflight only. No timing data generated.")
            return
        require(not (root / review).exists(), "Use a fresh destination for new measurements")
        launch(*command, "--run", *(["--idle"] if args.idle else []))
    # Include every engine. If a render was interrupted, preserve its files
    # and require a complete new run for that batch. Never fill gaps using
    # a second job while retaining clocks from the interrupted one.
    for path in paths:
        doc = read(root / path / "results.json")
        require(doc["schema"] == "rg-benchmark/1" and doc["complete"] and
                len(doc["runs"]) == len(doc["plan"]) > 0, f"Incomplete timing manifest in {path}")
    for series in plan["films"]:
        series["audit"] = f"{review}/audit-{series['id']}.json"
    write(config, plan)
    for series in plan["films"]:
        batches_here = list(dict.fromkeys(root / Path(s).parent for s in series["paths"]))
        launch(node, "scripts/audit-render-study.mjs", root / series["film"],
               config.parent / ("audit-" + series["id"] + ".json"), *batches_here)
    launch(sys.executable, "-m", "scripts.render_analysis.assess", config, "--root", root, "--reuse")
    launch(sys.executable, "-m", "scripts.render_analysis.assemble", config, "--root", root, "--folder", review)
    if args.browser:
        launch(node, "scripts/verify-report.mjs", config.parent / "index.html",
               config.parent / ("check-" + args.browser), args.browser)


if __name__ == "__main__":
    run()
