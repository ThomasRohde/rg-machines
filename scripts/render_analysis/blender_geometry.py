"""CPU ray queries of the actual evaluated Blender geometry.

Use from Blender's background Python host. No render operator, GPU device
setup, file loading from a .blend, or write to the source job occurs.
"""
from pathlib import Path
import json
import sys
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "renderer/blender"))
from worker import build, pose

# Shared identifiers only. Geometry, bevels, corners, material assignments
# and primary-ray projection are evaluated by Blender in its own world basis.
MATERIALS = ("miss maple walnut oak parquet ebony end brass brassRim bronze steel glass ivory red "
             "rubber pip cobalt aqua milk plaster paint linen leaf soil blue ochre wine terracotta sky").split()
W, H = 320, 180


def material_id(name):
    if name == "Frosted daylight":
        return MATERIALS.index("sky")
    return MATERIALS.index(name)


def bvh(objects, graph):
    points, faces, materials, coords_uv = [], [], [], []
    offset = 0
    for ob in objects:
        obj = ob.evaluated_get(graph)
        mesh = obj.data
        mesh.calc_loop_triangles()
        coords = np.empty(3*len(mesh.vertices), np.float32)
        mesh.vertices.foreach_get("co", coords)
        transform = np.asarray(obj.matrix_world, np.float32)
        world = coords.reshape((-1, 3)) @ transform[:3, :3].T + transform[:3, 3]
        points.append(world)
        corners = np.empty(3*len(mesh.loop_triangles), np.int32)
        mesh.loop_triangles.foreach_get("vertices", corners)
        faces.append(corners.reshape((-1, 3)) + offset)
        layer = mesh.uv_layers.active
        if layer:
            loops = np.empty(3*len(mesh.loop_triangles), np.int32)
            mesh.loop_triangles.foreach_get("loops", loops)
            tex = np.empty(2*len(layer.uv), np.float32)
            layer.uv.foreach_get("vector", tex)
            coords_uv.append(tex.reshape((-1, 2))[loops.reshape((-1, 3))])
        else:
            coords_uv.append(np.full((len(mesh.loop_triangles), 3, 2), np.nan, np.float32))
        slots = np.empty(len(mesh.loop_triangles), np.int32)
        mesh.loop_triangles.foreach_get("material_index", slots)
        ids = np.asarray([material_id(m.name) for m in mesh.materials], dtype=np.uint8)
        materials.append(ids[slots])
        offset += len(world)
    if not points:
        return None, [], [], [], []
    xyz = np.vstack(points)
    tris = np.vstack(faces)
    return (BVHTree.FromPolygons(xyz.tolist(), tris.tolist(), all_triangles=True),
            np.concatenate(materials), xyz, tris, np.vstack(coords_uv))


def interpolate(tree, indices, points):
    # Recover UVs at Blender-evaluated triangle hits, including face seams.
    _, _, vertices, triangles, uv = tree
    p, q, r = vertices[triangles[indices]].astype(np.float64).transpose(1, 0, 2)
    a, b, d = q-p, r-p, points.astype(np.float64)-p
    def dot(u,v):
        return np.sum(u*v, axis=1)
    aa, bb, ab, ad, bd = dot(a,a), dot(b,b), dot(a,b), dot(a,d), dot(b,d)
    inverse = 1/np.maximum(aa*bb-ab*ab, 1.e-30)
    s, t = (bb*ad-ab*bd)*inverse, (aa*bd-ab*ad)*inverse
    return np.einsum("ni,nij->nj", np.stack((1-s-t, s, t), axis=1), uv[indices])


def classify(scene, cam, static, dynamic):
    corners = cam.data.view_frame(scene=scene)
    hw, hh = max(abs(v.x/v.z) for v in corners), max(abs(v.y/v.z) for v in corners)
    origin = cam.matrix_world.translation
    r = cam.matrix_world.to_quaternion()
    forward = r @ Vector((0, 0, -1))
    right = (r @ Vector((1, 0, 0))) * hw
    up = (r @ Vector((0, 1, 0))) * hh
    row_x = [right*((x+0.5)*2/W-1) for x in range(W)]
    ids = np.zeros((H, W), np.uint8)
    depth = np.full((H, W), np.inf, np.float32)
    index = np.full((H, W), -1, np.int32)
    group = np.full((H, W), -1, np.int8)
    pos = np.empty((H, W, 3), np.float32)
    uv = np.full((H,W,2), np.nan, np.float32)
    for y in range(H):
        row = forward + up*(1-(y+0.5)*2/H)
        for x, delta in enumerate(row_x):
            direction = (row+delta).normalized()
            point = origin + direction*cam.data.clip_start
            distance = cam.data.clip_end
            for part, data in enumerate((static, dynamic)):
                tree, kinds = data[:2]
                if tree is None:
                    continue
                hit, _, idx, t = tree.ray_cast(point, direction, distance)
                if idx is not None:
                    distance = t
                    ids[y, x] = kinds[idx]
                    depth[y, x] = (t+cam.data.clip_start)*direction.dot(forward)
                    index[y, x] = idx
                    group[y, x] = part
                    pos[y, x] = hit
    for part, data in enumerate((static, dynamic)):
        match = group == part
        if match.any():
            uv[match] = interpolate(data, index[match], pos[match])
    return ids, depth, uv


def inspect(root, indices):
    clock = time.perf_counter()
    job = json.loads((root / "job.json").read_text(encoding="utf-8"))
    data = (root / "job.f32").read_bytes()
    if job["contract"] != "rg-scene/1" or not set(indices) <= set(job["frames"]):
        raise ValueError("Expected the reference scene compiled by match-visibility.mjs")
    folder = root / "blender-geometry"
    folder.mkdir(exist_ok=True)
    job.update(device="CPU", materials=str(ROOT / ".tools/rg-materials"))
    scene, cam, moving, label = build(job)
    if label != "CPU" or scene.cycles.device != "CPU":
        raise RuntimeError("The reference must be CPU-only")
    stationary, bodies = [], []
    parents = set(moving.values())
    for obj in scene.objects:
        if obj.type != "MESH" or not obj.visible_camera or obj.hide_render:
            continue
        ancestor = obj
        while ancestor.parent is not None:
            ancestor = ancestor.parent
        (bodies if ancestor in parents else stationary).append(obj)
    static = None
    for i in indices:
        pose(scene, cam, job, data, moving, i*job["speed"]/job["rate"])
        graph = bpy.context.evaluated_depsgraph_get()
        if static is None:
            static = bvh(stationary, graph)
        active = bvh(bodies, graph)
        ids, depth, uv = classify(scene, cam, static, active)
        np.savez_compressed(folder / f"{i:06}.npz", material=ids, depth=depth, uv=uv)
        print(f"CPU mesh F{i} static {len(static[1])} triangles, dynamic {len(active[1])}, "
              f"elapsed {time.perf_counter()-clock:.1f} s", flush=True)
    report = dict(frames=indices, staticObjects=len(stationary), dynamicObjects=len(bodies),
                  staticTriangles=len(static[1]), dynamicTriangles=len(active[1]),
                  width=W, height=H, version=bpy.app.version_string, build=bpy.app.build_hash.decode(),
                  materialIds=MATERIALS)
    (folder / "inventory.json").write_text(json.dumps(report, indent=2), encoding="utf-8")


if __name__ == "__main__":
    path, *frames = sys.argv[sys.argv.index("--")+1:]
    inspect(Path(path).resolve(), list(map(int, frames)))
