"""Independent, fixed-sample Cycles windows with the normal film camera.

The beauty frames and all reference jobs remain unchanged. Two independent
schedules and one-change controls separate roughness, bump and light effects.
"""
import hashlib
import json
from pathlib import Path
import sys
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "renderer" / "blender"))
import worker


def main(root):
    job = json.loads((root / "job.json").read_text(encoding="utf-8"))
    cfg = json.loads((root / "control.json").read_text(encoding="utf-8"))
    poses = (root / "job.f32").read_bytes()
    assert cfg["poses"] == hashlib.sha256(poses).hexdigest()
    assert job["shutter"] == 90 and job["device"] == "OPTIX" and not job.get("preview")
    assert [w[0] for w in cfg["windows"]] == job["frames"]
    assert all(cfg[k] == job[k] for k in ("seed", "samples", "width", "height"))
    scene, cam, moving, device = worker.build(job)
    r, c = scene.render, scene.cycles
    assert c.device == "GPU" and not r.use_persistent_data and not c.use_animated_seed
    r.use_border = r.use_crop_to_border = True
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.exr_codec = "ZIP"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "32"
    c.use_denoising = False
    c.use_adaptive_sampling = False
    width, height = job["width"], job["height"]
    seed, blur = c.seed, c.blur_glossy
    # Change the strength only. Noise still drives the original roughness.
    bump = [n.inputs["Strength"] for m in bpy.data.materials if m.use_nodes
            for n in m.node_tree.nodes if n.type == "BUMP"]
    metal = [m.node_tree.nodes["Principled BSDF"].inputs["Anisotropic"]
             for m in bpy.data.materials if m.name in ("brass", "brassRim", "bronze", "steel")]
    assert len(bump) >= 3 and metal and all(abs(x.default_value - .38) < 1e-5 for x in metal)
    strengths = [x.default_value for x in bump]
    cases = []
    for frame, x, y, w, h in cfg["windows"]:
        worker.pose(scene, cam, job, poses, moving, frame * job["speed"] / job["rate"])
        assert 0 < x < x+w < width and 0 < y < y+h < height
        # Cycles takes a lower-left normalized border. Stay safely inside
        # the chosen integer boundary so the floor operation is stable.
        r.border_min_x, r.border_max_x = (x+.125)/width, (x+w+.125)/width
        r.border_min_y, r.border_max_y = (height-y-h+.125)/height, (height-y+.125)/height
        tests = ["original", "repeat", "no-bump", "unblurred"]
        if frame in (50, 56, 91):
            tests.append("isotropic")
        for name in tests:
            c.seed = seed ^ 0x57347913 if name == "repeat" else seed
            c.blur_glossy = 0 if name == "unblurred" else blur
            for field, value in zip(bump, strengths, strict=True):
                field.default_value = 0 if name == "no-bump" else value
            for field in metal:
                field.default_value = 0 if name == "isotropic" else .38
            path = root / f"{name}-{frame}.exr"
            if path.exists():
                raise FileExistsError(path)
            print(f"Detail study {frame} {name} on {device}", flush=True)
            if "FINISHED" not in bpy.ops.render.render():
                raise RuntimeError("Render failed")
            bpy.data.images["Render Result"].save_render(filepath=str(path), scene=scene)
            cases.append(dict(frame=frame, name=name, scramble=c.seed, samples=c.samples,
                              glossy=c.blur_glossy, bump=[x.default_value for x in bump],
                              anisotropy=metal[0].default_value,
                              sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
    report = dict(schema="rg-detail-cycles/1", version=bpy.app.version_string,
                  build=bpy.app.build_hash.decode(), device=device, windows=cfg["windows"], cases=cases)
    with (root / "cycles.json").open("x", encoding="utf-8") as file:
        json.dump(report, file, indent=2)


if __name__ == "__main__":
    main(Path(sys.argv[sys.argv.index("--") + 1]).resolve())
