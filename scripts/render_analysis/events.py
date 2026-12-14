"""Audit selected, independently rendered stills between the 24 Hz output samples."""
from pathlib import Path
from collections import Counter
import numpy as np

from .jobs import Job, paired, read, require
from .media import Image, ImageDraw, LABELS, checksum, font, resize, srgb8

ORDER = ("return", "slow", "return-blur", "slow-blur", "before", "boundary", "camera", "strike")


def verify_plan(doc):
    checks, tests = doc["checks"], doc["tests"]
    events = {t["slug"]: t for t in tests}
    require(len(checks) == 3 and len(tests) == 8 and set(events) == set(ORDER),
            "Incomplete still schedule")
    require(Counter(t["source"] for t in tests)
            == {c["source"]: c["frames"] / 3 for c in checks}
            and all(c["poses"] and c["visible"] and c["worstPixels"] <= 1
                    and c["worstMetres"] <= 1e-5 and c["worstAngle"] <= 2e-5
                    for c in checks), "Camera checks do not match stills")
    for key in ORDER:
        e = events[key]
        slow = key.startswith("slow")
        require(e["speed"] == (.25 if slow else 1)
                and e["shutter"] == (90 if key.endswith("blur") or key in ("before", "boundary") else 0)
                and e["name"] == ("Return landing 0.25x" if slow else
                                  "Breakfast Bell" if key == "strike" else "Across the Room"),
                "Unexpected input, speed or shutter")
    cut = events["boundary"]["time"]
    require(all(events[k]["time"] == 2018 / 240 for k in ORDER[:4])
            and events["before"]["cut"] < events["before"]["time"] == cut - 1 / 24000
            and events["boundary"]["cut"] == cut == events["camera"]["cut"]
            and cut < events["camera"]["time"] == 23.8167
            and abs(events["strike"]["time"] - 556 / 240) < 1e-10,
            "Contact or camera cut changed")
    return events


def evidence(root, sources):
    folder = root / "checks/events"
    doc = read(folder / "events.json")
    events = verify_plan(doc)
    for name in ("Breakfast Bell", "Across the Room", "Return landing 0.25x"):
        digest = checksum(root / "inputs" / (name + ".rgfilm"))
        require(sources.get(name, digest) == digest
                and all(v["source"] == digest for v in events.values() if v["name"] == name),
                "Still and programme used different sources")
    # Keep a consistent row order, including both speeds at the very same take time.
    width, header, row = 448, 42, 286
    plate = Image.new("RGB", (3 * (width + 4) + 32, header + row * len(events) + 14), "#19272c")
    draw = ImageDraw.Draw(plate)
    for col, label in enumerate(LABELS):
        draw.text((18 + col * (width + 4), 12), label, fill="#ecf1f3", font=font(18, True))
    reference = [Job(root / v) for v in ("baseline-hd/blender-01", "native-hd/rust-01",
                                          "native-hd/rust-production-01")]
    pixels = {}
    for i, key in enumerate(ORDER):
        e = events[key]
        y = header + i * row
        draw.text((18, y + 3), f'{e["title"]}    /    {e["time"]:.7f} s    /    {e["shutter"]}°',
                  fill="#f3ce88", font=font(16, True))
        jobs = [Job(folder / key / k) for k in ("blender", "cinematic", "production")]
        require([j.id for j in jobs] == e["jobs"], "Unverified stills")
        rgb, linear = [], []
        for col, job in enumerate(jobs):
            expected = reference[col].spec
            require(job.spec == {**expected, "input": e["source"],
                                 "settings": {**expected["settings"], "preset": "still",
                                              "at": e["time"], "shutter": e["shutter"]}},
                    "Still worker, setting or assets differ from HD film")
            job.compatible(jobs[0])
            r, _ = paired(job, jobs[0], 0)
            require(job.spec["input"] == e["source"] and job.indices == {0}
                    and job.shape == (1080, 1920, 3) and r["time"] == job.settings["at"] == e["time"]
                    and r["cut"] == e["cut"] and job.settings["shutter"] == e["shutter"]
                    and "temporal" not in r.get("gpu", {}), "Mismatched instant or unexpected neighbour")
            rgb.append(job.pixels(r))
            linear.append(job.pixels(r, linear=True))
            plate.paste(Image.fromarray(srgb8(resize(rgb[-1], width))), (18 + col * (width + 4), y + 28))
        if key == "return":
            clear = rgb, linear
        if key == "slow":
            for k, samples, previous in zip(("display", "linear"), (rgb, linear), clear):
                pixels[k] = [float(np.abs(a - b).max()) for a, b in zip(samples, previous)]
                require(pixels[k][1:] == [0, 0], "Speed changed an instantaneous native still")
            del clear, samples, previous
        e["meanLevels"] = [round(float(np.abs(v - rgb[0]).mean()) * 255, 6) for v in rgb[1:]]
        del rgb, linear
    doc["maxChangeAtZeroShutter"] = pixels
    output = folder / "events.jpg"
    plate.save(output, quality=96, subsampling=0)
    worst = max(c["worstPixels"] for c in doc["checks"])
    return ("Instants", "Do the camera and shutter follow the take between frames?",
            f"24 HD stills. The largest visible centre error against Three.js was {worst:.5f} px. "
            "At tick 2018 the two playback speeds produced identical native pixels with the shutter closed. "
            "A 90° shutter then samples four times as much motion at normal speed. "
            "The cut test steps from 1/24,000 s before the edit to the exact boundary. "
            "The last still catches the striker at its recorded bell event. No adjacent frames are used.",
            output, doc)


if __name__ == "__main__":
    print(evidence(Path("output/benchmark"), {})[2])
