"""Cross-check substrate and masking choices on an isolated angular chart."""
from argparse import ArgumentParser
import math
from pathlib import Path
from statistics import mean

from .jobs import read, write, require
from .media import Image, ImageDraw, font, checksum

FINISHES = ("Maple", "Walnut", "Ivory", "Pip", "Gray", "Brass", "Bronze")
MODELS = ("layered", "pigment", "view", "balanced", "closed")
TITLES = ("Reciprocal", "Pigment", "View", "Balanced", "Closed")
TYPES = (("sun", 100), ("world", 8))


def stops(ref, test):
    require(len(ref) == len(test) == 3 and
            all(math.isfinite(x) and x >= 0 for x in ref + test), "Invalid linear values")
    return mean(abs(math.log2((x + .001) / (y + .001))) for x, y in zip(ref, test, strict=True))


def match(table):
    data = {}
    check = table["layered"]
    for key, trial in table.items():
        require(check["cycles"] == trial["cycles"], "Different Cycles builds")
        for a, b in zip(check["rows"], trial["rows"], strict=True):
            require(all(a[k] == b[k] for k in a if k not in ("native", "error")), "Patch changed")
            require(abs(b["error"]-stops(b["reference"], b["native"])) < 1e-10,
                    f"Invalid angular error in {key}")
    for kind, count in TYPES:
        result = {}
        for name in FINISHES:
            cells = {}
            for key, trial in table.items():
                sample = [r for r in trial["rows"] if r["name"] == name and
                          ((r["light"] is None) if kind == "world" else
                           (r["light"] is not None and r["incoming"][2] > .0001))]
                require(len(sample) == count and
                        len({(r["tilt"],str(r["light"])) for r in sample}) == count, "Missing patch")
                cells[key] = mean(r["error"] for r in sample)
            result[name] = cells
        result["Mean"] = {key: mean(x[key] for x in result.values()) for key in table}
        data[kind] = result
    return data


def figure(dest, data):
    canvas = Image.new("RGB", (1320, 616), "#f7f4ed")
    draw = ImageDraw.Draw(canvas)
    ink, sub, rule, accent = "#172f32", "#496466", "#d4d7cf", "#006e61"

    def label(x, y, msg, size=17, color=ink, bold=False, anchor="lm"):
        draw.text((x, y), msg, font=font(size, bold), fill=color, anchor=anchor)

    label(35, 44, "How does the surface respond away from the movie?", 32, bold=True)
    label(36, 90, "Mean absolute difference from Cycles in stops. Smaller is better. The best value in each row is marked.", 18, sub)
    for x, key, title in ((36, "sun", "Directional light"), (684, "world", "Uniform illumination")):
        label(x, 150, title, 23, bold=True)
        n = dict(TYPES)[key]
        label(x+590, 150, f"{n} patches per finish", 16, sub, anchor="rm")
        for i, name in enumerate(TITLES):
            label(x+143+98*i, 193, name, 15, sub, True, "mm")
        for row, name in enumerate((*FINISHES, "Mean")):
            y = 234+40*row
            draw.line((x, y-20, x+590, y-20), fill=ink if name == "Mean" else rule)
            label(x+2, y, name, bold=name == "Mean")
            scores = data[key][name]
            for i, k in enumerate(MODELS):
                v = scores[k]
                best = round(v,5) == round(min(scores.values()),5)
                cx = x+143+98*i
                if best:
                    draw.rounded_rectangle((cx-44, y-15, cx+44, y+15), radius=4, fill="#d7eae3")
                label(cx, y, f"{v:.5f}", 15, accent if best else ink, best, "mm")
    draw.line((655, 134, 655, 547), fill=rule)
    label(36, 574, "Seven finishes, eight viewing angles. Each channel uses log₂(linear RGB + 0.001). Surface colours are held fixed.", 16, sub)
    canvas.save(dest)


def run(folder):
    files = {k: folder / f"response-{k}.json" for k in MODELS}
    data = match({k: read(file) for k, file in files.items()})
    figure(folder / "layers-complete.png", data)
    digests = {file.name: checksum(file) for file in files.values()}
    digests["layers-complete.png"] = checksum(folder / "layers-complete.png")
    write(folder / "layers-complete.json", dict(schema="rg-layers/1", sha256=digests, scores=data))
    for kind, _ in TYPES:
        print(kind, data[kind]["Mean"])


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    run(parser.parse_args().folder)
