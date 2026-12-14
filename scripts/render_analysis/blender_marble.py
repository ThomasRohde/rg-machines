"""Crop one moving marble from the real exposure for linear diagnostics.

The same job and light rig are used for each intervention. Keep all of
these outputs separate from render jobs and from benchmark timings.
"""
import json
from pathlib import Path
import sys
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "renderer" / "blender"))
import worker


def prepare(root):
    job = json.loads((root / "job.json").read_text(encoding="utf-8"))
    data = (root / "job.f32").read_bytes()
    assert job["frames"] == [14] and job["width"] == 1920 and job["height"] == 1080
    assert job["device"] == "OPTIX" and job["shutter"] == 90
    scene, cam, moving, device = worker.build(job)
    worker.pose(scene, cam, job, data, moving, 14 * job["speed"] / job["rate"])
    objects = [o for o in scene.objects if o.type == "MESH" and not o.hide_render]
    outer = [o for o in objects if o.name.startswith("Marble")]
    inlays = [o for o in objects if o.name.startswith("Fused glass")]
    assert len(outer) == len(inlays) == 1
    r = scene.render
    # Lower-left normalized border. Keep pixel centres fixed.
    r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = (840.125 / 1920, 1040.125 / 1920)
    r.border_min_y, r.border_max_y = (628.125 / 1080, 828.125 / 1080)
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.exr_codec = "ZIP"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "32"
    c = scene.cycles
    c.use_denoising = False
    c.use_adaptive_sampling = False
    return job, scene, device, objects, outer, inlays


def main(root):
    job, scene, device, objects, outer, inlays = prepare(root)
    cases = []
    c = scene.cycles
    blur, clamp = c.blur_glossy, c.sample_clamp_indirect

    control = json.loads((root / "control.json").read_text(encoding="utf-8"))
    seeds = control.get("seeds", 0)
    assert seeds == 0 or 8 <= seeds <= 64
    names = ("bare", "isolated", "shell", "full", "unclamped", "unblurred", "extended")
    if seeds:
        assert not c.use_animated_seed and job["seed"] == control["materialSeed"]
        names = [f"seed-{i:02}" for i in range(seeds)] + ["target"]
    for i, name in enumerate(names):
        if seeds:
            # XOR after scene construction, matching the native test.
            c.seed = (job["seed"] ^ (i * 0x9e3779b9)) & 0x7fffffff
            c.samples = 4096 if name == "target" else job["samples"]
        studio = name not in ("bare", "isolated")
        inlay = name not in ("bare", "shell")
        for obj in objects:
            visible = inlay if obj in inlays else studio or obj in outer
            obj.hide_render = not visible
        c.blur_glossy = 0 if name == "unblurred" else blur
        c.sample_clamp_indirect = 0 if name == "unclamped" else clamp
        if name == "extended":
            c.max_bounces, c.transmission_bounces = 20, 16
            c.diffuse_bounces, c.glossy_bounces = 8, 10
        path = root / (name + ".exr")
        if path.exists():
            raise FileExistsError(path)
        print(f"Marble study {name} on {device}", flush=True)
        if "FINISHED" not in bpy.ops.render.render():
            raise RuntimeError("Render failed")
        bpy.data.images["Render Result"].save_render(filepath=str(path), scene=scene)
        cases.append(dict(name=name, studio=studio, inlay=inlay, blur=c.blur_glossy,
                          clamp=c.sample_clamp_indirect, depth=c.max_bounces,
                          scramble=c.seed, samples=c.samples))
    report = dict(schema="rg-glass-workshop/1", version=bpy.app.version_string,
                  build=bpy.app.build_hash.decode(), device=device, sampleLimit=job["samples"],
                  frame=14, crop=[840, 252, 200, 200], cases=cases)
    with (root / "cycles.json").open("x", encoding="utf-8") as f:
        json.dump(report, f, indent=2)


if __name__ == "__main__":
    main(Path(sys.argv[sys.argv.index("--") + 1]).resolve())
