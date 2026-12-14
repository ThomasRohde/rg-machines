"""Confirm how the workshop's light and caustic settings affect the raw ball."""
import hashlib
import json
from pathlib import Path
import sys
import bpy

sys.path.insert(0, str(Path(__file__).parent))
from blender_marble import prepare


def main(source, destination):
    destination.mkdir(parents=True, exist_ok=False)
    job, scene, device, _, outer, _ = prepare(source)
    lights = [o for o in scene.objects if o.type == "LIGHT" and not o.hide_render]
    sun, = [o for o in lights if o.data.type == "SUN"]
    fill, = [o for o in lights if o.data.type == "AREA" and o.location.x < -1.9]
    expected = (len(lights) == 4 and len(outer) == 1 and outer[0].cycles.is_caustics_caster and
               sun.data.cycles.is_caustics_light and job["samples"] == 512)
    if not expected:
        raise ValueError("Unexpected light or glass setup")
    c = scene.cycles
    blur = c.blur_glossy
    cases = []
    tests = [
        ("reference", lights, True, blur),
        ("caster-off", lights, False, blur),
        ("no-blur", lights, True, 0.),
        ("no-blur-caster-off", lights, False, 0.),
        ("no-fill", [o for o in lights if o != fill], True, blur),
        ("no-sun", [o for o in lights if o != sun], True, blur),
        ("sun-only", [sun], True, blur),
        ("sun-only-caster-off", [sun], False, blur),
        ("world-only", [], True, blur),
    ]
    for name, active, caster, rough in tests:
        c.blur_glossy = rough
        outer[0].cycles.is_caustics_caster = caster
        for lamp in lights:
            lamp.hide_render = lamp not in active
        print(f"Exposure {name} with {len(active)} direct lights on {device}", flush=True)
        if "FINISHED" not in bpy.ops.render.render():
            raise RuntimeError("Render failed")
        path = destination / (name + ".exr")
        bpy.data.images["Render Result"].save_render(filepath=str(path), scene=scene)
        cases.append(dict(name=name, caster=caster, blur=c.blur_glossy, samples=c.samples,
                          lights=[o.name for o in active], sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
    report = dict(schema="rg-light-paths/1", version=bpy.app.version_string,
                  build=bpy.app.build_hash.decode(), device=device, sampleLimit=job["samples"],
                  frame=14, crop=[840,252,200,200], cases=cases)
    with (destination / "study.json").open("x", encoding="utf-8") as f:
        json.dump(report, f, indent=2)


if __name__ == "__main__":
    ref, output = sys.argv[sys.argv.index("--") + 1:]
    main(Path(ref).resolve(), Path(output).resolve())
