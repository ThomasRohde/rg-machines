"""Shared recipe for the independent moving 4K Cycles windows.

Use the coordinates of the projected rigid body, plus a constant offset in
sensor pixels. The offsets were chosen on the ordinary Cycles film before
looking at any high-sample windows. There is no image matching or peak fit.
"""
from pathlib import Path
import hashlib

WIDTH, HEIGHT, HALF = 3840, 2160, 48
SOURCE = "591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19"


def series():
    # Keep one scramble for the whole run of a material, so differences
    # between frames retain the temporal covariance of a fixed seed.
    for title, start, end, key, dx, dy in (
        ("Sun on glass", 10, 20, "marble:0", 0, 0),
        ("Rail contact", 32, 38, "marble:0", -75, 107),
        ("Ivory and pips", 39, 45, "dominoes:2", -56, -14),
        ("Lever pivot", 46, 53, "lever:0", 97, 16),
        ("Bell knob", 54, 62, "striker:0", 585, 548),
        ("Wood and shadow", 88, 96, "lever:0", 900, 355),
    ):
        glass = start == 10
        yield dict(title=title, first=start, last=end, key=key, offset=[dx, dy],
                   samples=4096 if glass else 2048, seeds=[51, 52, 53] if glass else [51, 52])


def box(section, projection):
    x, y = projection[section["key"]][3:5]
    dx, dy = section["offset"]
    u, v = round(x*WIDTH)+dx, round(y*HEIGHT)+dy
    if not (HALF <= u <= WIDTH-HALF and HALF <= v <= HEIGHT-HALF):
        raise ValueError("Reference did not stay inside the intended camera")
    return [u-HALF, v-HALF, HALF*2, HALF*2]


def scramble(initial, variant):
    return (initial ^ (variant*0x9e3779b9)) & 0x7fffffff


def identity(fixture):
    def sha(p):
        return hashlib.sha256(p.read_bytes()).hexdigest()

    local = Path(__file__).parent
    worker = local.parents[1]/"renderer"/"blender"
    scripts = [local/k for k in ("window_plan.py", "blender_windows.py", "blender_reflection.py")]
    scripts.extend(worker/k for k in ("worker.py", "motion.py", "geometry.py", "look.py", "studio.py"))
    return dict(schema="rg-moving-windows/1", source=SOURCE, fixture=fixture.name,
                scene=sha(fixture/"job.json"), motion=sha(fixture/"job.f32"),
                scripts={p.name: sha(p) for p in scripts}, series=list(series()),
                width=WIDTH, height=HEIGHT, rate=24, shutter=90, exposure=0)
