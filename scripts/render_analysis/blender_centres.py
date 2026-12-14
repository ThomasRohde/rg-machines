"""New 4K light measurements, with coordinates defined before the optional film comparison.

All crops follow the projected centre of the moving sphere. The sensor
rectangles must be disjoint from all crops used to choose the attenuation.
Use each exposure in the existing selection, except partial or out-of-view
shots and windows that overlap the selection set.
"""
import hashlib
from pathlib import Path
from shutil import disk_usage
import sys

if __package__:
    from .blender_focus import ROOM
    from .window_plan import HEIGHT, WIDTH, SOURCE, box, identity as original, scramble
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from blender_focus import ROOM
    from window_plan import HEIGHT, WIDTH, SOURCE, box, identity as original, scramble


def regions(source):
    if source == ROOM:
        return [("First descent", 195, 206), ("Crossing", 348, 359),
                ("Near camera", 572, 583), ("After cut", 584, 585)]
    if source == SOURCE:
        return [("Above the rail", 32, 38)]
    raise ValueError("Unknown film")


def identity(fixture):
    source = {"inputs-11s": SOURCE, "cover-room4k": ROOM}[fixture.name]
    info = original(fixture)
    for name in (__file__, Path(__file__).with_name("blender_focus.py")):
        path = Path(name)
        info["scripts"][path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
    series = [dict(title=name, first=first, last=last, key="marble:0", offset=[0, 0],
                   samples=4096, seeds=[91, 92, 93]) for name, first, last in regions(source)]
    info.update(schema="rg-glass-centres/1", source=source, series=series)
    return info


def capture(fixture, maps, target):
    import bpy
    from blender_windows import read, sha, worker, expose, resume

    plan = identity(fixture)
    job = read(fixture/"job.json")
    data = (fixture/"job.f32").read_bytes()
    if not (read(fixture/"control.json")["source"] == plan["source"] and
            job["device"] == "OPTIX" and job["shutter"] == plan["shutter"] and
            job["rate"] == plan["rate"] and job["speed"] == 1 and job["scenery"]
            and job["seed"] == 41 and job["exposure"] == 0 and not job["preview"]
            and job.get("at") is None):
        raise ValueError("Invalid fixture")
    target.mkdir(exist_ok=True)
    total = sum((g["last"]-g["first"]+1)*len(g["seeds"]) for g in plan["series"])
    if disk_usage(target).free < (1 << 30) + total*(256 << 10):
        raise OSError("Low free space for cropped references")
    job.update(width=WIDTH, height=HEIGHT, materials=str(maps))
    scene, cam, moving, device = worker.build(job)
    plan.update(build=bpy.app.build_hash.decode(), version=bpy.app.version_string, device=device)
    shell, = [o for o in scene.objects if o.type == "MESH" and o.cycles.is_caustics_caster]
    sun, = [o for o in scene.objects if o.type == "LIGHT" and o.data.type == "SUN" and not o.hide_render]
    r, c = scene.render, scene.cycles
    r.use_border = r.use_crop_to_border = True
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.exr_codec = "ZIP"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "32"
    c.use_denoising = c.use_adaptive_sampling = False
    if not (c.device == "GPU" and not c.use_animated_seed and sun.data.cycles.is_caustics_light
            and shell.name.startswith("Marble") and not shell.hide_render and r.use_motion_blur
            and (r.resolution_x, r.resolution_y) == (WIDTH, HEIGHT)):
        raise ValueError("Unexpected device, emitter, caster or lens")
    resume(target/"study.json", plan)
    digest = sha(target/"study.json")
    rows = []
    for group in plan["series"]:
        for f in range(group["first"], group["last"]+1):
            t = f/job["rate"]
            shot = worker.pose(scene, cam, job, data, moving, t)
            rect = box(group, worker.projection(scene, cam, moving, job["keys"]))
            for i in group["seeds"]:
                spec = dict(frame=f, cut=shot["t"], time=t, box=rect,
                            seed=scramble(job["seed"], i), variant=i,
                            samples=group["samples"], study=digest)
                rows.append(expose(scene, target, spec))
    resume(target/"exposures.json", rows)
    print(f"Verified {len(rows)} exposures through the centre of the marble", flush=True)


if __name__ == "__main__":
    capture(*(Path(p).resolve() for p in sys.argv[sys.argv.index("--")+1:]))
