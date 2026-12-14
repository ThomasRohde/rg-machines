"""Independent, fixed-sample Cycles windows following the recorded marble.

Run in the pinned Blender. Each crop is a border on the full 1080p camera.
These reference exposures are separate from all timed deliveries.
"""
import hashlib
import json
from pathlib import Path
import sys
import time

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "renderer" / "blender"))
import worker

SOURCE = "591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19"


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump(path, values):
    with path.open("x", encoding="utf-8") as out:
        json.dump(values, out, indent=2, allow_nan=False)


def main(fixture, root):
    root.mkdir(exist_ok=True)
    job = read(fixture/"job.json")
    data = (fixture/"job.f32").read_bytes()
    if not (read(fixture/"control.json")["source"] == SOURCE and
            job["frames"] == [14, 50] and job["width"] == 1920 and job["height"] == 1080
            and job["device"] == "OPTIX" and job["shutter"] == 90 and job["rate"] == 24
            and job.get("at") is None and not job.get("preview") and job["scenery"]):
        raise ValueError("Expected the Breakfast Bell motion fixture")
    scene, cam, moving, device = worker.build(job)
    r = scene.render
    r.use_border = r.use_crop_to_border = True
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.exr_codec = "ZIP"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "32"
    c = scene.cycles
    c.use_denoising = False
    c.use_adaptive_sampling = False
    c.samples = 4096
    if c.device != "GPU" or c.use_animated_seed or c.samples != 4096:
        raise RuntimeError("Unexpected Cycles configuration")
    info = dict(schema="rg-solar-reference/1", source=SOURCE, fixture=fixture.name,
                scene=sha(fixture/"job.json"), poses=sha(fixture/"job.f32"),
                script=sha(Path(__file__)), version=bpy.app.version_string,
                build=bpy.app.build_hash.decode(), device=device, samples=c.samples,
                width=1920, height=1080, shutter=90, radius=48, seeds=[37, 38, 39])
    descriptor = root/"study.json"
    if descriptor.is_file():
        if read(descriptor) != info:
            raise ValueError("The study identity changed")
    else:
        dump(descriptor, info)
    rows = []
    for frame in range(10, 21):
        t = frame * job["speed"] / job["rate"]
        shot = worker.pose(scene, cam, job, data, moving, t)
        p = worker.projection(scene, cam, moving, job["keys"])["marble:0"]
        x, y = round(1920*p[3]), round(1080*p[4])
        # Cycles rounds the lower-left image border down to whole pixels.
        # Stay clear of integer boundaries, preserving the sensor samples.
        r.border_min_x, r.border_max_x = ((x-48+.125)/1920, (x+48+.125)/1920)
        r.border_min_y, r.border_max_y = ((1080-y-48+.125)/1080, (1080-y+48+.125)/1080)
        for i in info["seeds"]:
            c.seed = (job["seed"] ^ (i*0x9e3779b9)) & 0x7fffffff
            key = f"{frame:03}-{i:02}"
            image, receipt = root/(key+".exr"), root/(key+".json")
            settings = dict(index=frame, cut=shot["t"], time=t, center=[x, y],
                            seed=c.seed, variant=i, file=image.name, study=sha(descriptor))
            if receipt.exists():
                checked = read(receipt)
                if not all(checked[k] == v for k, v in settings.items()) or checked["sha256"] != sha(image):
                    raise ValueError("Stale reflection receipt for "+key)
            else:
                if image.exists():
                    raise FileExistsError(image)
                print(f"Solar witness {key} on {device} at ({x}, {y})", flush=True)
                start = time.monotonic()
                if "FINISHED" not in bpy.ops.render.render():
                    raise RuntimeError("Exposure failed")
                bpy.data.images["Render Result"].save_render(filepath=str(image), scene=scene)
                checked = dict(settings, sha256=sha(image), seconds=time.monotonic()-start)
                dump(receipt, checked)
            rows.append(checked)
    index = root/"exposures.json"
    if index.exists():
        if read(index) != rows:
            raise ValueError("Stale reflection index")
    else:
        dump(index, rows)
    print(f"Verified {len(rows)} unfiltered windows", flush=True)


if __name__ == "__main__":
    main(*(Path(x).resolve() for x in sys.argv[sys.argv.index("--")+1:]))
