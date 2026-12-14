"""Recreate optical controls from the source checkout. Lists work unless --run is given."""
from argparse import ArgumentParser
import os
from pathlib import Path
import subprocess as sp
import sys
import shutil
import json

from .controls import collect
from .jobs import require, write
from .media import ROOT, checksum

PANELS = ("photometry", "shutter", "stocks", "glass", "lights")
GROUPS = ("camera", *PANELS, "meshes", "guides", "gpu", "audit")
CASES = (
    ("Breakfast Bell", "bell", "exact", [14, 38, 39, 41, 45, 46, 50, 53, 54, 55, 56, 94],
     "12-16,36-58", "14,41,50,56"),
    ("Across the Room", "room", "room", [201, 348, 354, 571, 572, 584, 595, 596, 601],
     "195-206,348-359,571-585,594-605", "202,354,578,601"),
)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--groups", nargs="+", choices=GROUPS, default=GROUPS)
    parser.add_argument("--run", action="store_true")
    parser.add_argument("--cpu-only", action="store_true", help="Omit GPU visibility from this run and audit")
    args = parser.parse_args()
    base = args.root.resolve()
    folder = base / "checks"
    inputs = base / "inputs"
    require(inputs.is_dir(), "Create a benchmark root with the exported inputs first")
    require(not folder.is_symlink() and (not folder.exists() or folder.is_dir()), "Bad checks directory")
    groups = set(args.groups)
    if args.cpu_only:
        groups.discard("gpu")
    node = ROOT / ".tools/node_modules/node/bin/node.exe"
    if not node.exists():
        node = "node"
    local = ROOT / ".tools/blender-5.2.5-windows-x64/blender.exe"
    blender = os.getenv("RG_BLENDER") or (local if local.exists() else "blender")
    examples = ROOT / "renderer/native/target/release/examples"
    env = dict(os.environ, OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1")
    env["PATH"] = str(Path(sys.executable).parent) + os.pathsep + env["PATH"]

    def call(*args_, capture=False, cpu=False):
        command = list(map(str, args_))
        print(sp.list2cmdline(command), flush=True)
        if args.run:
            result = sp.run(command, cwd=ROOT, env=dict(env, CUDA_VISIBLE_DEVICES="-1") if cpu else env,
                            stdout=sp.PIPE if capture else None, check=True)
            return result.stdout

    def chart(name, out, *frames):
        call(blender, "--background", "--factory-startup", "--disable-autoexec", "--threads", 1,
             "--python-exit-code", 1, "--python", f"scripts/render_analysis/blender_{name}.py",
             "--", out, *frames, cpu=True)

    def evaluate(module, *params):
        call(sys.executable, "-m", "scripts.render_analysis." + module, *params, cpu=True)

    # Dry-run the named schedule to check the pinned movie hashes and validate each export.
    call(node, "scripts/renderer-study.mjs", "first", "room-look", "finishes", "free",
         "mute", "slow", "edited", "missing", "--root", base)
    if args.run:
        folder.mkdir(exist_ok=True)
        if "guides" in groups:
            require(shutil.disk_usage(base).free > 5 * 1024**3, "Reserve 5 GiB for full motion guides")
    if groups & set(PANELS + ("camera", "meshes", "guides")):
        call("cargo", "build", "--release", "--locked", "--manifest-path", "renderer/native/Cargo.toml",
             "--examples", "--bins", "--jobs", 2)
    if "camera" in groups:
        movies = sorted(inputs.glob("*.rgfilm"))
        require(len(movies) == 8, "Supply the eight input films in a separate inputs folder")
        for film in movies:
            p = folder / (film.stem + "-cpu.json")
            require(not (args.run and p.exists()), "Camera result already exists")
            data = call(node, "scripts/check-projections.mjs", film, "--native-cpu", capture=True, cpu=True)
            if args.run:
                write(p, json.loads(data))

    if "photometry" in groups:
        p = folder / "photometry"
        chart("photometry", p)
        call(examples/"photometry.exe", p/"observations.json", p/"base.json", "--original")
        call(examples/"photometry.exe", p/"observations.json", p/"glaze.json")
        evaluate("plot_surface", p/"base.json", p/"glaze.json", p/"reflection.png")
        for model in ("layered", "pigment", "view", "balanced", "closed"):
            option = [] if model == "layered" else ["--"+model]
            call(examples/"photometry.exe", p/"observations.json", p/f"response-{model}.json", *option)
        evaluate("plot_layers", p)
    if "shutter" in groups:
        p = folder / "exposure"
        chart("shutter", p)
        call(examples/"sensor.exe", p, p/"sensor.json", "--original")
        call(examples/"sensor.exe", p, p/"matched.json", p/"matched.f32", 16)
        evaluate("plot_exposure", p/"matched.json", p/"matched.png")
        evaluate("exposure_noise", p/"matched.json", p/"noise.json", "--show", 7)
    if "stocks" in groups:
        p = folder / "stock-v2"
        chart("stocks", p)
        call(examples/"stocks.exe", p, p/"verified", ".tools/rg-materials")
        evaluate("stock_quality", p, p/"verified")
    if "glass" in groups:
        p = folder / "glass"
        chart("glass", p)
        call(examples/"glass.exe", p)
        evaluate("plot_glass", p)
    if "lights" in groups:
        p = folder / "panels.json"
        call(examples/"panels.exe", p)
        evaluate("plot_panels", p)

    for name, key, guide, frames, selection, show in CASES:
        film = inputs / (name + ".rgfilm")
        mesh = folder / f"ids-{key}-exact"
        compare = [node, "scripts/match-visibility.mjs", film, mesh, ",".join(map(str, frames))]
        if "meshes" in groups:
            call(*compare, "cpu", cpu=True)
            chart("geometry", mesh, *frames)
            call(examples/"geometry.exe", mesh/"job.json", mesh/"stock", "--attributes", *frames)
            evaluate("silhouettes", mesh)
        if "guides" in groups:
            p = folder / ("flow-" + guide)
            call(node, "scripts/motion-guides.mjs", film, p, selection, 1920, cpu=True)
            evaluate("rigid", p, "--track-camera", "--show", show)
        if "gpu" in groups:
            call(*compare, "gpu")

    if "audit" in groups and args.run:
        sources = {f.stem: checksum(f) for f in inputs.glob("*.rgfilm")}
        doc = collect(base, sources, gpu=not args.cpu_only)
        print(doc["intro"])
        for p in doc["plates"]:
            print(p["name"], p["width"], p["height"], p["sha256"])


if __name__ == "__main__":
    main()
