"""One-thread CPU Cycles validation of the real worker's shutter and lens.

The chart is a scripted, unlit test fixture. It never substitutes for the
film benchmarks. Generate a matching private input for the native exposure
code and keep the raw profile of each edge in scene-linear light.
"""
from pathlib import Path
import json
import math
import struct
import sys

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "renderer/blender"))
from worker import configure
from geometry import place
from motion import camera, pose

WIDTH = 512
HEIGHT = 288
FOV = 32.
FOCUS = .6
LAYERS = [
    ("Focus", .60, lambda t: 0.),
    ("Foreground", .15, lambda t: 0.),
    ("Background", 6., lambda t: 0.),
    ("Slide", .60, lambda t: 24.*t),
    ("Impact", .60, lambda t: 32.*max(t, 0.)),
    ("Reversal", .60, lambda t: -40.*abs(t)),
    ("Near slide", .15, lambda t: 32.*t),
    ("Acceleration", .60, lambda t: 28.*t+36.*t*t),
]


def pitch(depth):
    return depth*2*math.tan(math.radians(FOV/2))/HEIGHT


def view(x=0.):
    return dict(eye=[x*.18, 0., 0.], target=[x*1.18, 0., -1.], focus=FOCUS)


def fixture(name):
    shots = [dict(t=0., end=1., fov=FOV, frames=[view()])]
    if name == "cut":
        # A completely different optical axis precedes the cut.
        shots = [dict(t=0., end=.5, fov=65., frames=[view(-1.)]),
                 dict(t=.5, end=1., fov=FOV, frames=[view()])]
    if name == "pan":
        shots[0]["frames"] = [view(.75), view(), view(-.75)]
    objects, data, cards = [], bytearray(), []
    for i, (key, depth, _) in enumerate(LAYERS):
        scale = pitch(depth)
        cards.append(dict(name=key, width=24.5*scale, height=28.*scale))
        objects.append(dict(key=key, index=i, kind="domino", material="ivory",
                            pos=[0,0,0], rot=[0,0,0,1], shapes=[], profiles=[]))
    for j in range(241):
        for i, (_, depth, shift) in enumerate(LAYERS):
            scale = pitch(depth)
            dt = max(-1., min(1., (j-120)/2.5))
            x = (.25+shift(dt))*scale
            y = (HEIGHT/2-(i+.5)*36.)*scale
            data.extend(struct.pack("<7f", x, y, -depth, 0., 0., 0., 1.))
    job = dict(contract="rg-scene/1", mode="cinematic", materials=".", device="OPTIX",
               seed=17, frames=[12], fps=240, shots=shots, speed=1., duration=1.,
               width=WIDTH, height=HEIGHT, rate=24, shutter=90., exposure=0.,
               samples=512, threshold=0., keys=[row[0] for row in LAYERS],
               space="table", scenery=False, surfaces=[dict(pos=[0,0,0],size=[1,1,1])],
               objects=objects)
    return job, data, cards


def measure(job, data, cards, path):
    scene, label = configure(dict(job, device="CPU"))
    assert label == "CPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 1
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.world = bpy.data.worlds.new("Black")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0.
    cam = camera(scene)
    cam.cycles.motion_steps = 3
    mat = bpy.data.materials.new("White")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    emitter = nodes.new("ShaderNodeEmission")
    emitter.inputs["Color"].default_value = (1,1,1,1)
    mat.node_tree.links.new(emitter.outputs[0], nodes.get("Material Output").inputs[0])
    moving = {}
    for i, card in enumerate(cards):
        name = card["name"]
        moving[i] = place(name, None, None, (0,0,0))
        mesh = bpy.data.meshes.new(name)
        w, h = card["width"]/2, card["height"]/2
        mesh.from_pydata([(-w,0,-h), (w,0,-h), (w,0,h), (-w,0,h)], [], [(0,1,2,3)])
        mesh.update()
        mesh.materials.append(mat)
        obj = place(f"{name} target", mesh, moving[i], (0,0,0))
        obj.cycles.use_deform_motion = False
        obj.cycles.motion_steps = 3
    pose(scene, cam, job, data, moving, .5)
    scene.render.use_border = True
    scene.render.use_crop_to_border = True
    scene.render.border_min_x = .375
    scene.render.border_max_x = .625
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(path))
    assert tuple(image.size) == (128, HEIGHT)
    raw = np.empty(4*image.size[0]*image.size[1], np.float32)
    image.pixels.foreach_get(raw)
    pixels = raw.reshape(HEIGHT,128,4)[::-1, :, 0]
    bpy.data.images.remove(image)
    for i, card in enumerate(cards):
        y = 18+i*36
        profile = pixels[y-3:y+3].mean(axis=0, dtype=np.float64)
        if not (24.2 < profile.sum() < 24.8 and max(profile[:8])+max(profile[-8:]) == 0):
            raise RuntimeError(f"Failed control {card['name']} area {profile.sum()}")
        card["profile"] = profile.tolist()
        card["y"] = y


def run(folder):
    folder.mkdir(exist_ok=False, parents=True)
    for name in ("locked", "cut", "pan"):
        job, data, cards = fixture(name)
        measure(job, data, cards, folder/f"{name}.exr")
        (folder/f"{name}.f32").write_bytes(data)
        (folder/f"{name}.json").write_text(json.dumps(job, indent=2), encoding="utf-8")
        measurement = dict(blender=bpy.app.version_string, engine="Cycles CPU", cards=cards)
        (folder/f"{name}.ref.json").write_text(json.dumps(measurement, indent=2), encoding="utf-8")
        print(f"Exposure {name} control passed", flush=True)


if __name__ == "__main__":
    run(Path(sys.argv[sys.argv.index("--")+1]).resolve())
