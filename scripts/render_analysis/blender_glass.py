"""Measure the workshop glass against a white emitter at six angles.

Runs inside Blender on a single CPU thread. Widths are in metres. Central
pixels stay clear of all lateral boundaries, even at the largest tilt.
"""
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "renderer/blender"))
from worker import configure
from look import Palette


MM = [None, 0, 1, 4, 8, 16, 24, 32]
ANGLES = (0, 15, 30, 45, 60, 72)
SIDE = 20
WIDTH, HEIGHT = len(MM) * SIDE, 16
SAMPLES = 512


def box(x, depth, width, material, start=0.):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 0., -start - .5 * depth))
    obj = bpy.context.active_object
    obj.scale = (width, 1.6, depth)
    obj.data.materials.append(material)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def measure(output):
    output.mkdir(exist_ok=False, parents=True)
    job = dict(device="CPU", samples=SAMPLES, threshold=0, seed=29,
               rate=24, shutter=0, width=WIDTH, height=HEIGHT)
    scene, label = configure(job)
    assert label == "CPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 1
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.world = bpy.data.worlds.new("Black")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0.
    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Orthographic"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = .8
    scene.collection.objects.link(cam)
    scene.camera = cam

    source = bpy.data.materials.new("White")
    source.use_nodes = True
    nt = source.node_tree
    emitter = nt.nodes.new("ShaderNodeEmission")
    emitter.inputs["Color"].default_value = (1., 1., 1., 1.)
    emitter.inputs["Strength"].default_value = 1.
    nt.links.new(emitter.outputs[0], nt.nodes.get("Material Output").inputs["Surface"])
    box(0., .005, 1.6, source, start=.055)
    glass = Palette(".")["glass"]
    dry = glass.copy()
    nt = dry.node_tree
    nt.links.remove(nt.nodes.get("Material Output").inputs["Volume"].links[0])
    for i, thickness in enumerate(MM):
        if thickness is None:
            continue
        x = (i - 3.5) * .1
        box(x, (thickness or 2) * .001, .098, glass if thickness else dry)
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.image_settings.color_mode = "RGB"
    rows = []
    for angle in ANGLES:
        a = math.radians(angle)
        cam.location = (0., -.6 * math.sin(a), .6 * math.cos(a))
        cam.rotation_euler = (a, 0., 0.)
        path = output / f"glass-{angle:02}.exr"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(str(path))
        assert tuple(image.size) == (WIDTH, HEIGHT)
        raw = np.empty(4 * WIDTH * HEIGHT, np.float32)
        image.pixels.foreach_get(raw)
        bpy.data.images.remove(image)
        raw = raw.reshape(HEIGHT, WIDTH, 4)[:, :, :3]
        assert np.isfinite(raw).all()
        for i, mm in enumerate(MM):
            values = raw[2:-2, i*SIDE+4:(i+1)*SIDE-4].reshape(-1, 3).astype(float)
            mean = np.mean(values, axis=0)
            if mm is None and np.max(np.abs(mean - 1.)) > 1e-5:
                raise RuntimeError(f"Incorrect white at {angle} degrees")
            rows.append(dict(angle=angle, thickness=mm, rgb=mean.tolist(), pixels=len(values),
                             se=(values.std(axis=0, ddof=1) / math.sqrt(len(values))).tolist()))
        print("Pane", angle, np.round([r["rgb"] for r in rows[-len(MM):]], 5).tolist(), flush=True)
    (output / "cycles.json").write_text(json.dumps(dict(
        version=bpy.app.version_string, build=bpy.app.build_hash.decode(), samples=SAMPLES,
        engine="Cycles CPU", rows=rows), indent=2), encoding="utf-8")


if __name__ == "__main__":
    measure(Path(sys.argv[-1]).resolve())
