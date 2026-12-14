"""Blender-only, unfiltered full-float 4K camera borders. Outside the timers."""
from pathlib import Path
from shutil import disk_usage
import sys
import time

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_reflection import dump, read, sha, worker
from window_plan import WIDTH, HEIGHT, SOURCE, box, identity, scramble


def resume(path, value):
    if path.exists():
        if read(path) != value:
            raise ValueError(f"Different records at {path}")
    else:
        dump(path, value)


def expose(scene, root, spec):
    key = f"{spec['frame']:03}-{spec['variant']:02}"
    dest, receipt = root/(key+".exr"), root/(key+".json")
    if receipt.is_file():
        row = read(receipt)
        if any(row[k] != v for k, v in spec.items()) or sha(dest) != row["sha256"]:
            raise ValueError(f"Stale reference {key}")
        return row
    if dest.exists():
        raise FileExistsError(dest)
    x, y, w, h = spec["box"]
    # Blender truncates lower-left border coordinates. Set both bounds
    # strictly inside the same pixels rather than relying on float equality.
    r = scene.render
    r.border_min_x, r.border_max_x = (x+.125)/WIDTH, (x+w+.125)/WIDTH
    r.border_min_y, r.border_max_y = (HEIGHT-y-h+.125)/HEIGHT, (HEIGHT-y+.125)/HEIGHT
    scene.cycles.seed = spec["seed"]
    scene.cycles.samples = spec["samples"]
    print(f"Exposure {key} at {spec['box']}, {scene.cycles.samples} samples", flush=True)
    t = time.monotonic()
    if "FINISHED" not in bpy.ops.render.render():
        raise RuntimeError(f"Cycles render failed at {key}")
    temp = root/(key+".partial.exr")
    if temp.exists():
        raise FileExistsError(temp)
    bpy.data.images["Render Result"].save_render(filepath=str(temp), scene=scene)
    temp.rename(dest)
    result = dict(spec, sha256=sha(dest), seconds=time.monotonic()-t)
    dump(receipt, result)
    return result


def main(fixture, root):
    root.mkdir(exist_ok=True)
    job = read(fixture/"job.json")
    data = (fixture/"job.f32").read_bytes()
    if not (read(fixture/"control.json")["source"] == SOURCE and
            job["frames"] == [14, 50] and (job["width"], job["height"]) == (1920, 1080) and
            job["device"] == "OPTIX" and job["shutter"] == 90 and job["rate"] == 24 and
            job.get("exposure", 0) == 0 and job.get("at") is None and not job.get("preview")
            and job["scenery"]):
        raise ValueError("Expected a complete Breakfast Bell motion fixture")
    # Render the full-size lens at exactly the normal 4K pixel locations.
    job.update(width=WIDTH, height=HEIGHT)
    scene, cam, moving, device = worker.build(job)
    r = scene.render
    r.use_border = r.use_crop_to_border = True
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.exr_codec = "ZIP"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "32"
    c = scene.cycles
    c.use_denoising = c.use_adaptive_sampling = False
    if c.device != "GPU" or c.use_animated_seed or (r.resolution_x, r.resolution_y) != (WIDTH, HEIGHT):
        raise ValueError("Unexpected device, seed or resolution")
    info = dict(identity(fixture), build=bpy.app.build_hash.decode(), device=device,
                version=bpy.app.version_string)
    plan = root/"study.json"
    resume(plan, info)
    digest = sha(plan)
    count = sum((g["last"]-g["first"]+1)*len(g["seeds"]) for g in info["series"])
    if disk_usage(root).free < (1 << 30) + count*(256 << 10):
        raise OSError("Low free space for cropped references")
    print(f"Capturing {count} matched 4K windows on {device}", flush=True)
    rows = []
    for group in info["series"]:
        for frame in range(group["first"], group["last"]+1):
            t = frame * job["speed"] / job["rate"]
            shot = worker.pose(scene, cam, job, data, moving, t)
            pixel_box = box(group, worker.projection(scene, cam, moving, job["keys"]))
            for i in group["seeds"]:
                row = dict(frame=frame, cut=shot["t"], time=t, box=pixel_box,
                           seed=scramble(job["seed"], i), variant=i,
                           samples=group["samples"], study=digest)
                rows.append(expose(scene, root, row))
    resume(root/"exposures.json", rows)
    print(f"Verified {len(rows)} matched 4K exposures", flush=True)


if __name__ == "__main__":
    main(*(Path(x).resolve() for x in sys.argv[sys.argv.index("--")+1:]))
