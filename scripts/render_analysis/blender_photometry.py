"""Measure controlled reflection patches in CPU Cycles, independently of any film.

The orthographic squares all have the same projected area. Only camera rays
can hit them. A delta sun or a uniform world illuminates the patches. Neither
visibility nor exposure nor a display transform can hide a BSDF difference.
"""
from pathlib import Path
import json
import math
import sys

import bpy
import numpy as np
from mathutils import Vector

# Each material is a single constant patch representing a surface in look.py.
# White Lambert is an analytic control for emission, pose and EXR readback.
PATCHES = [
    ("Lambert", (1., 1., 1.), 0., 0., 0., False),
    ("Gray", (.18, .18, .18), .5, 0., 0., False),
    ("Maple", (.6, .341, .15), .4, .085, .3, False),
    ("Walnut", (.16, .06, .025), .4, .085, .3, False),
    ("Ivory", (.86, .79, .60), .295, .16, .23, False),
    ("Pip", (.009, .008, .006), .42, 0., 0., False),
    ("Brass", (.87, .505, .158), .141, 0., 0., True),
    ("Bronze", (.48, .23, .09), .34, 0., 0., True),
]
TILTS = [0., 5., 12., 22.5, 35., 50., 65., 75.]
GRID = 8
PX = 16


def attach(scene, name, data, position):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = position
    return obj


def finish(item):
    name, color, roughness, coat, clear, metal = item
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    if name == "Lambert":
        bsdf = tree.nodes.new("ShaderNodeBsdfDiffuse")
        bsdf.inputs["Color"].default_value = (*color, 1)
        tree.links.new(bsdf.outputs[0], tree.nodes.get("Material Output").inputs[0])
    else:
        bsdf = tree.nodes.get("Principled BSDF")
        for key, value in [("Base Color", (*color, 1)), ("Roughness", roughness),
                           ("Coat Weight", coat), ("Coat Roughness", clear),
                           ("IOR", 1.5), ("Metallic", float(metal)),
                           ("Anisotropic", .38 if metal else 0.)]:
            bsdf.inputs[key].default_value = value
        if metal:
            tangent = tree.nodes.new("ShaderNodeTangent")
            tangent.direction_type = "UV_MAP"
            tangent.uv_map = "grain"
            tree.links.new(tangent.outputs[0], bsdf.inputs["Tangent"])
    return mat


def chart():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.world = bpy.data.worlds.new("Uniform")
    s.world.use_nodes = True
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.render.threads_mode = "FIXED"
    s.render.threads = 1
    s.cycles.seed = 83
    s.cycles.use_adaptive_sampling = False
    s.cycles.use_denoising = False
    s.cycles.max_bounces = 2
    s.cycles.sample_clamp_indirect = 0.
    s.cycles.sample_clamp_direct = 0.
    s.cycles.blur_glossy = 0.
    s.render.resolution_x = s.render.resolution_y = GRID * PX
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_depth = "32"
    s.render.image_settings.color_mode = "RGB"
    cam = bpy.data.cameras.new("Viewer")
    cam.type = "ORTHO"
    cam.ortho_scale = GRID
    s.camera = attach(s, "Camera", cam, (0, 0, 10))
    sun = bpy.data.lights.new("Unit sun", "SUN")
    sun.angle = 0.
    light = attach(s, "Sun", sun, (0, 0, 6))

    for x, patch in enumerate(PATCHES):
        mat = finish(patch)
        for y, tilt in enumerate(TILTS):
            name = f"{mat.name} {tilt}"
            theta = math.radians(tilt)
            data = bpy.data.meshes.new(name)
            corners = [(-1,-1),(1,-1),(1,1),(-1,1)]
            data.from_pydata([(.45*i, .45*j, -.45*i*math.tan(theta)) for i,j in corners],
                             [], [(0,1,2,3)])
            data.update()
            uv = data.uv_layers.new(name="grain")
            uv.uv.foreach_set("vector", [0.,0.,1.,0.,1.,1.,0.,1.])
            data.materials.append(mat)
            obj = attach(s, name, data, (x-3.5, 3.5-y, 0))
            obj.visible_shadow = obj.visible_glossy = obj.visible_diffuse = False
            obj.visible_volume_scatter = obj.visible_transmission = False
    return s, light


def sample(scene, file):
    scene.render.filepath = str(file)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(file))
    raw = np.empty(4*image.size[0]*image.size[1], np.float32)
    image.pixels.foreach_get(raw)
    pixels = raw.reshape(GRID*PX, GRID*PX, 4)[::-1, :, :3]
    values = pixels.reshape(GRID,PX,GRID,PX,3)[:,4:12,:,4:12].mean(axis=(1,3), dtype=np.float64)
    bpy.data.images.remove(image)
    if not np.isfinite(values).all():
        raise RuntimeError("Invalid reference pixels")
    return values


def run(folder):
    folder.mkdir(exist_ok=False, parents=True)
    scene, light = chart()
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (1,1,1,1)
    results = []
    # Include near mirror highlights, off-axis falloff and a held-out azimuth.
    for i, angle in enumerate([(-38, 0), (0,0), (10,0), (24,0), (38,0), (45,0),
                               (46,0), (50,0), (70,0), (77,0), (42,15), (74,140),
                               (100,0), (130,0), (150,0), None]):
        scene.cycles.samples = 4 if angle else 192
        light.data.energy = 1. if angle else 0.
        bg.inputs["Strength"].default_value = 0. if angle else 1.
        polar, azimuth = map(math.radians, angle or (0, 0))
        c = math.cos(polar)
        a, b = math.sin(polar)*math.cos(azimuth), math.sin(polar)*math.sin(azimuth)
        light.rotation_euler = Vector((a,b,c)).to_track_quat("Z", "Y").to_euler()
        values = sample(scene, folder / f"{i:02}.exr")
        record = dict(light=angle, samples=scene.cycles.samples, patches=[])
        for row, tilt in enumerate(TILTS):
            st, ct = math.sin(math.radians(tilt)), math.cos(math.radians(tilt))
            local = [a*ct-c*st, b, a*st+c*ct]
            expected = max(0., local[2])/math.pi if angle else 1.
            tolerance = .00001 if angle else .025
            error = np.max(np.abs(values[row,0]-expected))
            if error > tolerance:
                raise RuntimeError(f"Bad Lambert control {angle} {tilt} {expected} {values[row,0]}")
            for col, patch in enumerate(PATCHES[1:], 1):
                name, color, roughness, coat, _, metal = patch
                record["patches"].append(dict(name=name, tilt=tilt, color=color, coat=coat,
                    roughness=roughness, metal=metal, view=[-st, 0., ct], incoming=local,
                    reference=values[row,col].tolist()))
        results.append(record)
        print(f"Light {angle} verified Lambert controls, measurement {i+1}", flush=True)
    (folder/"observations.json").write_text(json.dumps(dict(version=bpy.app.version_string,
        engine="Cycles CPU", sequence=results), indent=2), encoding="utf-8")


if __name__ == "__main__":
    run(Path(sys.argv[sys.argv.index("--")+1]).resolve())
