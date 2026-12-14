"""Identify the bounce and emitter behind the bright patch on the glass."""
import hashlib
from pathlib import Path
from shutil import disk_usage
import sys


DEPTHS = (1, 2, 3, 4, 5, 6, 8)
TWEAKS = ("caustic-light", "receiver", "caster", "bands", "tree")


def cases():
    for depth in DEPTHS:
        yield f"d{depth}", depth, None
    for name in TWEAKS:
        yield name, 10, name


def identity(fixture, name, solar):
    if __package__:
        from .blender_impact import identity as baseline
    else:
        from blender_impact import identity as baseline
    info = baseline(fixture, "sun")
    info["scripts"][Path(__file__).name] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    del info["omit"]
    depth, tweak = {a: (b, c) for a, b, c in cases()}[name]
    info.update(schema="rg-light-depth/1", limit=depth, disable=tweak, sun=solar)
    return info


def capture(fixture, target):
    import bpy
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from blender_windows import read, sha, worker, expose, resume
    from blender_impact import identity as baseline, isolate
    from window_plan import WIDTH, HEIGHT, box, scramble

    basis = read(fixture.parent / "impact-4k" / "study.json")
    job = read(fixture / "job.json")
    motion = (fixture / "job.f32").read_bytes()
    target.mkdir(exist_ok=True)
    if disk_usage(target).free < (1 << 30) + 60 * (256 << 10):
        raise OSError("Low free space for cropped references")
    job.update(width=WIDTH, height=HEIGHT)
    scene, cam, moving, device = worker.build(job)
    assembly = dict(build=bpy.app.build_hash.decode(), device=device, version=bpy.app.version_string)
    if basis != dict(baseline(fixture), **assembly):
        raise ValueError("Original glass controls or worker changed")
    apply = isolate(scene)
    r, c = scene.render, scene.cycles
    r.use_border = r.use_crop_to_border = True
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.exr_codec = "ZIP"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "32"
    c.use_denoising = c.use_adaptive_sampling = False
    if not (c.device == "GPU" and not c.use_animated_seed and c.max_bounces == 10 and
            c.use_light_tree and (r.resolution_x, r.resolution_y) == (WIDTH, HEIGHT)):
        raise ValueError("Unexpected device, lighting or lens")
    sun, = [o for o in scene.objects if o.type == "LIGHT" and o.data.type == "SUN" and not o.hide_render]
    receivers = [o for o in scene.objects if o.type == "MESH" and o.cycles.is_caustics_receiver]
    if not receivers:
        raise ValueError("No focus receivers")
    frame, t = 24, 24 * job["speed"] / job["rate"]
    shot = worker.pose(scene, cam, job, motion, moving, t)
    for name, depth, switch in cases():
        apply({"caster": "caustics", "bands": "inlay"}.get(switch))
        for obj in receivers:
            obj.cycles.is_caustics_receiver = switch != "receiver"
        sun.data.cycles.is_caustics_light = switch != "caustic-light"
        c.max_bounces = depth
        c.use_light_tree = switch != "tree"
        for solar in (True, False):
            sun.hide_render = not solar
            folder = target / (name if solar else name + "-off")
            folder.mkdir(exist_ok=True)
            plan = folder / "study.json"
            info = dict(identity(fixture, name, solar), **assembly)
            resume(plan, info)
            digest = sha(plan)
            group, = info["series"]
            rect = box(group, worker.projection(scene, cam, moving, job["keys"]))
            rows = []
            for i in group["seeds"]:
                spec = dict(frame=frame, cut=shot["t"], time=t, box=rect,
                            seed=scramble(job["seed"], i), variant=i,
                            samples=group["samples"], study=digest)
                rows.append(expose(scene, folder, spec))
            resume(folder / "exposures.json", rows)
            print(f"Verified F{frame}, depth {depth}, disable {switch}, solar {solar}", flush=True)


if __name__ == "__main__":
    capture(*(Path(p).resolve() for p in sys.argv[sys.argv.index("--") + 1:]))
