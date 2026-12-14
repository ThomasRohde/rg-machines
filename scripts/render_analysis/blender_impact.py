"""Investigate two discrepancies in the rolling glass at 4K.

The offset was measured in the finished HD views. The 4K raw exposures
have a separate plan so previous studies and their identities remain intact.
"""
import hashlib
from pathlib import Path
from shutil import disk_usage
import sys


CASES = ("sun", "window", "rim", "fill", "caustics", "glossy", "clamp", "inlay", "motion")


def identity(fixture, omit=None):
    if __package__:
        from .window_plan import identity as original
    else:
        from window_plan import identity as original
    info = original(fixture)
    info["schema"] = "rg-impact-windows/1"
    info["scripts"][Path(__file__).name] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    turn = dict(title="Glass in the turn", first=22, last=28, key="marble:0",
                offset=[84, 20], samples=4096, seeds=[64, 65, 66])
    impact = dict(title="Marble at impact", first=39, last=45, key="marble:0",
                  offset=[0, -30], samples=8192, seeds=[64, 65, 66])
    if omit is not None and omit not in CASES:
        raise ValueError("Invalid omission")
    info["omit"] = omit
    info["series"] = ([dict(turn, first=24, last=24, seeds=[64, 65])]
                      if omit else [turn, impact])
    return info


def isolate(scene):
    lights = [o for o in scene.objects if o.type == "LIGHT" and not o.hide_render]
    areas = sorted((o for o in lights if o.data.type == "AREA"), key=lambda o: o.location.x)
    sun, = [o for o in lights if o.data.type == "SUN"]
    shell, = [o for o in scene.objects if o.type == "MESH" and o.name.startswith("Marble") and not o.hide_render]
    inlay, = [o for o in scene.objects if o.type == "MESH" and o.name.startswith("Fused glass") and not o.hide_render]
    if not (len(lights) == 4 and len(areas) == 3 and
            areas[0].location.x < -1.9 < areas[1].location.x < 0 < areas[2].location.x and
            sun.data.cycles.is_caustics_light and shell.cycles.is_caustics_caster):
        raise ValueError("Different object or lamp layout")
    sources = {"sun": sun, "window": areas[1], "rim": areas[2], "fill": areas[0], "inlay": inlay}
    c = scene.cycles
    blur, clamp = c.blur_glossy, c.sample_clamp_indirect
    if not (blur == 1 and clamp == 4 and scene.render.use_motion_blur):
        raise ValueError("Different regularization settings")

    def apply(omit):
        for name, obj in sources.items():
            obj.hide_render = omit == name
        shell.cycles.is_caustics_caster = omit != "caustics"
        c.blur_glossy = 0 if omit == "glossy" else blur
        c.sample_clamp_indirect = 0 if omit == "clamp" else clamp
        scene.render.use_motion_blur = omit != "motion"

    return apply


def capture(fixture, target):
    import bpy
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from blender_windows import read, sha, worker, expose, resume
    from window_plan import WIDTH, HEIGHT, box, identity as original, scramble

    basis = read(fixture.parent/"windows-4k"/"study.json")
    job = read(fixture/"job.json")
    motion = (fixture/"job.f32").read_bytes()
    if not (read(fixture/"control.json")["source"] == basis["source"] and
            job["device"] == "OPTIX" and job["scenery"] and job["shutter"] == 90 and
            job["rate"] == 24 and not job.get("preview") and job.get("at") is None):
        raise ValueError("Invalid impact fixture")
    target.mkdir(exist_ok=True)
    if disk_usage(target).free < (1 << 30) + 60*(256 << 10):
        raise OSError("Low free space for cropped references")
    job.update(width=WIDTH, height=HEIGHT)
    scene, cam, moving, device = worker.build(job)
    assembly = dict(build=bpy.app.build_hash.decode(), device=device, version=bpy.app.version_string)
    if basis != dict(original(fixture), **assembly):
        raise ValueError("Original 4K sample plan or worker changed")
    r, c = scene.render, scene.cycles
    r.use_border = r.use_crop_to_border = True
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.exr_codec = "ZIP"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "32"
    c.use_denoising = c.use_adaptive_sampling = False
    if c.device != "GPU" or c.use_animated_seed or (r.resolution_x, r.resolution_y) != (WIDTH, HEIGHT):
        raise ValueError("Unexpected device or lens")
    count = 0
    apply = isolate(scene)
    for omit in (None, *CASES):
        folder = target/omit if omit else target
        folder.mkdir(exist_ok=True)
        plan = folder/"study.json"
        info = dict(identity(fixture, omit), **assembly)
        resume(plan, info)
        digest = sha(plan)
        rows = []
        apply(omit)
        for group in info["series"]:
            for frame in range(group["first"], group["last"]+1):
                t = frame*job["speed"]/job["rate"]
                shot = worker.pose(scene, cam, job, motion, moving, t)
                rect = box(group, worker.projection(scene, cam, moving, job["keys"]))
                for i in group["seeds"]:
                    spec = dict(frame=frame, cut=shot["t"], time=t, box=rect,
                                seed=scramble(job["seed"], i), variant=i,
                                samples=group["samples"], study=digest)
                    rows.append(expose(scene, folder, spec))
        resume(folder/"exposures.json", rows)
        count += len(rows)
        print(f"Verified {len(rows)} exposures, omitted {omit}", flush=True)
    print(f"Verified {count} glass exposures", flush=True)


if __name__ == "__main__":
    capture(*(Path(p).resolve() for p in sys.argv[sys.argv.index("--")+1:]))
