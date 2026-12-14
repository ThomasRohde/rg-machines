"""Direct sunlight through glass in the second film, with and without the caster."""
import hashlib
from pathlib import Path
from shutil import disk_usage
import sys

ROOM = "260612615ccefc3c9d8a465ce21710f8146b2e87982e879af7eae183462a690d"


def identity(fixture, caster=True):
    if __package__:
        from .window_plan import identity as baseline
    else:
        from window_plan import identity as baseline
    info = baseline(fixture)
    info["scripts"][Path(__file__).name] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    series = [dict(title="Light on wood", first=578, last=583, key="marble:0",
                   offset=[258, 90], samples=2048, seeds=[78, 79, 80])]
    info.update(schema="rg-sun-on-wood/1", source=ROOM, caster=caster, series=series)
    return info


def capture(fixture, maps, target):
    import bpy
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from blender_windows import read, sha, worker, expose, resume
    from window_plan import WIDTH, HEIGHT, box, scramble

    job = read(fixture/"job.json")
    data = (fixture/"job.f32").read_bytes()
    if not (read(fixture/"control.json")["source"] == ROOM and job["device"] == "OPTIX" and
            job["scenery"] and job["shutter"] == 90 and job["rate"] == 24 and job["speed"] == 1 and
            job["exposure"] == 0 and not job["preview"] and job.get("at") is None and
            (job["width"], job["height"]) == (WIDTH, HEIGHT)):
        raise ValueError("Invalid Room fixture")
    target.mkdir(exist_ok=True)
    if disk_usage(target).free < (1 << 30) + 36*(256 << 10):
        raise OSError("Low free space for cropped references")
    job["materials"] = str(maps)
    scene, cam, moving, device = worker.build(job)
    assembly = dict(build=bpy.app.build_hash.decode(), version=bpy.app.version_string, device=device)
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
    for caster, folder in [(True, target), (False, target/"without")]:
        folder.mkdir(exist_ok=True)
        shell.cycles.is_caustics_caster = caster
        plan = dict(identity(fixture, caster), **assembly)
        resume(folder/"study.json", plan)
        digest = sha(folder/"study.json")
        group, = plan["series"]
        rows = []
        for f in range(group["first"], group["last"]+1):
            t = f/job["rate"]
            shot = worker.pose(scene, cam, job, data, moving, t)
            rect = box(group, worker.projection(scene, cam, moving, job["keys"]))
            for i in group["seeds"]:
                spec = dict(frame=f, cut=shot["t"], time=t, box=rect,
                            seed=scramble(job["seed"], i), variant=i,
                            samples=group["samples"], study=digest)
                rows.append(expose(scene, folder, spec))
        resume(folder/"exposures.json", rows)
        print(f"Verified {len(rows)} exposures, caster {caster}", flush=True)


if __name__ == "__main__":
    capture(*(Path(p).resolve() for p in sys.argv[sys.argv.index("--")+1:]))
