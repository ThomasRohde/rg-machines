"""Read the actual smooth mesh normals on the lathed profiles. No rendering."""
from pathlib import Path
import math
import sys
import json
import hashlib

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "renderer" / "blender"))
from geometry import Builder


class Plain:
    # Wood gets its own UV mapping in the renderer. Only the positions,
    # corner normals and triangle indices enter this check.
    wood = set()

    def __init__(self):
        self.plain = bpy.data.materials.new("Unshaded normal probe")

    def __getitem__(self, _name):
        return self.plain


def measure(builder, key, points, steps):
    obj = builder.turn(points, "brass", steps=steps)
    mesh = obj.data
    mesh.calc_loop_triangles()
    rows, off = [], 0
    for radius, y in points:
        count = steps if radius > 1e-10 else 1
        table = []
        for j in range(count):
            angle = 2*math.pi*j/steps
            c, s = math.cos(angle), math.sin(angle)
            v = mesh.vertices[j+off]
            assert max(abs(a-b) for a,b in zip(v.co, (c*radius, s*radius, y))) < 1.e-6
            n = v.normal
            table.append([c*n.x+s*n.y, n.z, -s*n.x+c*n.y])
        rows.append(table)
        off += count
    assert off == len(mesh.vertices)
    offsets = []
    for face in mesh.loop_triangles:
        polygon = mesh.polygons[face.polygon_index]
        if len(polygon.vertices) == 4:
            ids = [list(polygon.vertices).index(v) for v in face.vertices]
            offsets.append(0 if 0 in ids and 2 in ids else 1)
    return dict(name=key, profile=points, steps=steps, normals=rows,
                quads=[offsets.count(0)//2, offsets.count(1)//2])


def main(folder):
    film = (folder/"job.json").read_bytes()
    doc = json.loads(film)
    control = json.loads((folder/"control.json").read_bytes())
    builder = Builder(Plain(), doc["seed"])
    cases = []
    for body in doc["objects"]:
        if body["kind"] != "bell":
            continue
        for num, profile in enumerate(body["profiles"]):
            points = profile["points"]
            if len(points) > 20:
                points = points[:7]+builder.dome(points[7:-1])+points[-1:]
            key = body["key"] + "-" + str(num) + "-" + profile["finish"]
            cases.append(measure(builder, key, points, 256))
    assert cases
    r, h = .0185, .067
    e = min(r*.11, h*.29)
    pin = [(0,-h), (r-e,-h), (r,-h+e), (r,h-e), (r-e,h), (0,h)]
    for steps in (32, 40, 96, 256):
        cases.append(measure(builder, "pin-"+str(steps), pin, steps))
    for case in cases:
        print(case["name"], len(case["profile"]), case["steps"], case["quads"])
    data = dict(schema="rg-turning/1", version=bpy.app.version_string, build=bpy.app.build_hash.decode(),
                source=control["source"], job=hashlib.sha256(film).hexdigest(), cases=cases)
    with (folder/"turnings.json").open("x", encoding="utf-8") as file:
        json.dump(data, file, separators=(",",":"))


if __name__ == "__main__":
    main(Path(sys.argv[sys.argv.index("--") + 1]).resolve())
