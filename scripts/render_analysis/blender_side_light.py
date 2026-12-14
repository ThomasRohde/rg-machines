"""An orthographic white floor separates visibility from surface appearance.

Run with Blender in CPU mode. The receiver is horizontal. The dark wall
blocks continuation rays and can optionally pass shadow rays. The lights,
including the side panel outside this wall, are in studio.py coordinates.
"""
import json
from pathlib import Path
import sys

import bpy

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "renderer/blender"))
sys.path.insert(0, str(Path(__file__).parent))
from geometry import vec
from studio import light
from blender_photometry import attach, finish, PATCHES


def square(s, name, corners, albedo):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([vec(p) for p in corners], [], [(0, 1, 2, 3)])
    mesh.update()
    mat = finish(PATCHES[0])
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_DIFFUSE":
            node.inputs["Color"].default_value = (*([albedo]*3), 1)
    mesh.materials.append(mat)
    return attach(s, name, mesh, (0, 0, 0))


def main(folder, table):
    folder.mkdir(exist_ok=False, parents=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.world = bpy.data.worlds.new("Dark")
    s.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0.
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.render.threads_mode = "FIXED"
    s.render.threads = 1
    s.cycles.samples = 512
    s.cycles.seed = 83
    s.cycles.use_adaptive_sampling = False
    s.cycles.use_denoising = False
    s.cycles.max_bounces = 3
    s.cycles.sample_clamp_indirect = 0.
    s.cycles.sample_clamp_direct = 0.
    s.render.resolution_x = 96
    s.render.resolution_y = 64
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_depth = "32"
    s.render.image_settings.color_mode = "RGB"
    cam = bpy.data.cameras.new("Receiver")
    cam.type = "ORTHO"
    cam.ortho_scale = 2.88 if table else 9.
    s.camera = attach(s, "Camera", cam, (0, 0, 5))
    # Order the corners for an upward normal in the Y-up film coordinates.
    edge = 1.34 if table else 4.31
    z0, z1, height = (-1.47, 1.48, 3.1) if table else (-2.62, 4.05, 5.4)
    square(s, "White", [(-edge,0,-3.3),(-edge,0,3.3),(edge,0,3.3),(edge,0,-3.3)], 1.)
    wall = square(s, "Dark wall", [(-edge,0,z0),(-edge,height,z0),
                                    (-edge,height,z1),(-edge,0,z1)], 0.)
    if table:
        fill = light("AREA", (-2.05,.87,.12), (2,.87,.12), 40, (.667,.795,1), 1.49, 1.72)
        key = light("AREA", (-.48,1.2,1.67), (-.48,1.2,-2), 87, (.616,.783,1), 4.3, 2.88)
        strip = light("AREA", (.79,1.26,-.79), (0,.16,0), 19, (.88,.94,1), .16, .85)
    else:
        fill = light("AREA", (-4.4,2.37,.12), (2,2.37,.12), 184, (.667,.795,1), 2.75, 3.3)
        key = light("AREA", (-.4,2.76,4.24), (-.4,2.76,-2), 670, (.616,.783,1), 10, 5.2)
        strip = light("AREA", (2.09,3.8,-1.7), (0,.94,0), 87, (.88,.94,1), .29, 1.09)
    sun = light("SUN", (-.81,.80 if table else .57,1), (0,0,0), 6.7, (1,.797,.588), .024)
    info = dict(version=bpy.app.version_string, device=s.cycles.device,
                layout="table" if table else "room", wall=edge, field=cam.ortho_scale,
                samples=s.cycles.samples, tree=s.cycles.use_light_tree, files=[])
    for together in (False, True):
        for obj in [sun, key, strip]:
            obj.hide_render = not together
        for mode in ("open", "pass", "direct", "solid"):
            if together and mode == "solid":
                continue
            wall.hide_render = mode == "open"
            wall.visible_shadow = mode == "solid"
            fill.data.cycles.use_multiple_importance_sampling = mode != "direct"
            stem = ("all-" if together else "side-") + mode
            s.render.filepath = str(folder / (stem + ".exr"))
            bpy.ops.render.render(write_still=True)
            info["files"].append(stem)
    (folder / "control.json").write_text(json.dumps(info, indent=2), encoding="utf-8")


if __name__ == "__main__":
    options = sys.argv[sys.argv.index("--") + 1:]
    if len(options) != 2 or options[1] not in ("room", "table"):
        raise ValueError("Use -- <folder> room|table")
    main(Path(options[0]).resolve(), options[1] == "table")
