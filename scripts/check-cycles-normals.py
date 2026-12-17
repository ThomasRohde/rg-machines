"""Audit corner normals in Blender. Read a temporary stream from catalog-normals.mjs."""
from pathlib import Path
import json
import sys
import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'renderer' / 'blender'))
from geometry import Builder


class Palette:
    paint = bpy.data.materials.new('Sample stock')

    def coating(self, section):
        return section['finish']

    def __getitem__(self, _):
        return self.paint


class Probe(Builder):
    def mesh(self, *args, **kwargs):
        self.obj = super().mesh(*args, **kwargs)
        return self.obj


def measure(row, file):
    # Compare in Blender coordinates. Use the same binary data twice,
    # first as the reference and then via the actual production path.
    start = file.tell()
    count = row['vertices']
    points = np.frombuffer(file.read(32*count), '<f4').reshape((count, 8))
    want = points[:, [3, 5, 4]].copy()
    want[:, 1] *= -1
    file.seek(start)
    builder = Probe(Palette(), 2)
    builder.workshop(dict(sections=[dict(row, flex=False)]), file)
    obj = builder.obj
    data = obj.data
    try:
        n = len(data.loops)
        if n != 3*row['triangles']:
            raise ValueError(f'Incorrect triangle count for {row}')
        vi = np.empty(n, np.int32)
        data.loops.foreach_get('vertex_index', vi)
        actual = np.empty(n*3, np.float32)
        data.loops.foreach_get('normal', actual)
        area = np.empty(n//3, np.float32)
        data.polygons.foreach_get('area', area)
        # Repeated positions are intentional at some section breaks.
        # Check the adjacent faces, including both sides of sharp joins.
        live = area.repeat(3) > 1.e-14
        delta = np.linalg.norm(actual.reshape((-1, 3))-want[vi], axis=1)[live]
        if not np.all(np.isfinite(delta)):
            raise ValueError(f'Non-finite corner normal in {row}')
        return len(delta), float(delta.max(initial=0)), int(np.count_nonzero(delta > .05))
    finally:
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(data)


def check(path):
    corners = sections = bad = 0
    peak = 0
    keys = set()
    worst = None
    with open(path, 'rb') as file:
        while header := file.readline():
            section = json.loads(header)
            count, error, failures = measure(section, file)
            sections += 1
            if count:
                keys.add(section['key'])
            corners += count
            bad += failures
            if error > peak:
                peak, worst = error, section
    print(len(keys), 'choices,', sections, 'prototypes,', corners, 'visible corners')
    print('Largest unit normal difference', peak, worst)
    if bad or not corners:
        raise ValueError(f'{bad} excessive normal differences in {corners} visible corners')


if __name__ == '__main__':
    check(sys.argv[-1])
