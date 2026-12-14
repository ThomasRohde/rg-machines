"""Does reusing adjacent exposures contribute to the observed local errors?

Each reference and each production image comes from a delivered film.
The independent jobs use the same release binary without temporal blending.
This is a post-hoc check, intentionally stressing regions of disagreement.
"""
from functools import lru_cache
from pathlib import Path
import numpy as np

from .jobs import Job, cv, paired, read, require, write
from .lag import centers, fit, masks, moments
from .local_peaks import manifest, search
from .media import Image, ImageDraw, checksum, font, srgb8
from .metrics import y709
from .rigid import Guides

BELL = [23, 24, 26, 43, 53, 113, 117, 118, 119]
ROOM = [200, 201, 202, 205, 354, 578, 582, 583, 600]
TITLES = ["Cinematic", "Production"]


def groups(root, series):
    bell = series["id"].startswith("bell")
    size = "hd" if series["id"].endswith("hd") else "4k"
    indices = BELL if bell else ROOM
    study = root / ("spatial-" + ("glass-" if bell else "room-") + size)
    ref, *released = [Job(root/p) for p in series["paths"]]
    jobs = [Job(study/m) for m in ("rust-01", "rust-production-01")]
    for a, b in zip(released, jobs, strict=True):
        ref.compatible(a)
        a.compatible(b)
        require(set(indices) == b.indices and b.indices <= a.indices and
                b.settings == dict(a.settings, experiment="independent") and
                b.spec["native"] == a.spec["native"], "Different release worker, schedule or settings")
        first, second = [read(j.path/"summary.json")["stats"]["readyEvent"]["startup"] for j in (a, b)]
        require(first["temporal"] and not second["temporal"] and
                all(first[k] == second[k] for k in ("solarFocus", "solarSamples", "solarSha256", "transportSha256")),
                "Different transport or reflection budget")
    peaks = read(root/"checks"/("peaks-"+series["id"]+".json"))
    require({k: v for k, v in peaks.items() if k != "rows"} == manifest([ref, *released]),
            "Peak locations are for another sequence")
    rows = {r["index"]: r for r in peaks["rows"]}
    ids = [ref.id]+[j.id for j in [*released, *jobs]]
    images = []
    for i in indices:
        base = ref.receipt(i)
        receipts = [paired(ref, j, i)[1] for j in [*released, *jobs]]
        values = [b["png"]["sha256"] for b in [base]+receipts]
        require(values[:3] == rows[i]["hashes"] and
                all(len(b["gpu"]["temporal"]["frames"]) > 1 for b in receipts[:2]) and
                not any(b["gpu"].get("temporal") for b in receipts[2:]), "Unexpected filter participation")
        images.append(values)
    info = dict(jobs=ids, frames=indices, hashes=images, series=series["id"],
                guides=checksum(root/series["lag"]["guides"]/"guides.json"))
    return ref, released, jobs, peaks["side"], rows, info


def change(ref, single, film):
    require(ref.shape == single.shape == film.shape and ref.shape[-1] == 3, "Wrong region shape")
    d = np.abs((film-single).astype(np.float64))*255
    return dict(single=float(np.abs(ref-single).mean(dtype=np.float64)*255),
                film=float(np.abs(ref-film).mean(dtype=np.float64)*255),
                altered=float(np.any(d > 0, axis=-1).mean()),
                mean=float(d.mean()), maximum=float(d.max()))


def analyze(root, series):
    ref, released, singles, side, peaks, info = groups(root, series)
    timeline = {i: ref.receipt(i)["cut"] for i in ref.indices}
    use = set(centers(timeline))
    guides = Guides(root/series["lag"]["guides"])
    guides.check(ref, timeline)
    rows, illustrations = [], {}

    @lru_cache(maxsize=3)
    def base(i):
        return y709(ref.pixels(ref.receipt(i)))

    for i in info["frames"]:
        baseline = ref.pixels(ref.receipt(i))
        p = max(peaks[i]["peaks"], key=lambda x: x["mae"])
        x, y = p["x"], p["y"]
        rect = np.s_[y:y+side, x:x+side]
        crops = [baseline[rect].copy()]
        results = []
        lumas = []
        for j, (a, b) in enumerate(zip(released, singles, strict=True)):
            single, film = b.pixels(b.receipt(i)), a.pixels(a.receipt(i))
            require(search(baseline, film, side) == peaks[i]["peaks"][j], "Peak location changed")
            results.append(dict(region=change(baseline[rect], single[rect], film[rect]),
                                whole=change(baseline, single, film), direction={}))
            crops.extend([single[rect].copy(), film[rect].copy()])
            if i in use:
                lumas.append([y709(single), y709(film)])
            del single, film
        if i in use:
            p, r, f = [base(v) for v in (i-1, i, i+1)]
            for label, region in masks(p, r, f, guides, i):
                for record, (single, film) in zip(results, lumas, strict=True):
                    record["direction"][label] = dict(single=fit(*moments(p, r, f, single, region)),
                                                      film=fit(*moments(p, r, f, film, region)))
        rows.append(dict(frame=i, x=x, y=y, side=side, metrics=results))
        illustrations[i] = crops
        print(series["id"], i, "change in local RGB", [round(k["region"]["mean"], 4) for k in results],
              flush=True)
    return dict(info, rows=rows), illustrations

def draw(target, items):
    im = Image.new("RGB", (1488, 1548), "#102328")
    d = ImageDraw.Draw(im)
    def label(x, y, msg, px=17, tone="#f5f4ed"):
        d.text((x, y), msg, fill=tone, font=font(px, px > 19))

    label(26, 18, "Switch off neighbour reuse at difficult frames", 34)
    label(26, 72, "Largest local discrepancy in each selected frame   /   96 × 96 pixels at 4K   /   difference at 8×", 20, "#b2ccc7")
    for x, name in enumerate(("Cycles", "Cine single", "Cine film", "Change", "Prod single", "Prod film", "Change")):
        label(244+x*178, 126, name, 20, "#f7cb90")
    for row, (series, record, samples) in enumerate(items):
        y = 172+row*169
        label(26, y+15, series+" · F"+str(record["frame"]), 22)
        label(26, y+54, f'At {record["x"]}, {record["y"]}', 16, "#b2ccc7")
        for k, kind in enumerate(("Cine", "Prod")):
            value = record["metrics"][k]["region"]["mean"]
            label(26, y+84+k*23, f"{kind}   {value:.3f} / 255", 16, "#f7cb90")
        ref, a, b, c, e = samples
        for col, image in enumerate([ref, a, b, np.abs(a-b)*8, c, e, np.abs(c-e)*8]):
            rgb = Image.fromarray(srgb8(np.clip(image, 0, 1)))
            im.paste(rgb.resize((154, 154), Image.Resampling.NEAREST), (237+col*178, y))
    im.save(target)


def plans():
    spec = read(Path("scripts/render_analysis/study.json"))
    return {f["id"]: f for f in spec["films"]}


def evidence(root, sources):
    folder, specs = root/"checks", plans()
    report = read(folder/"single-frame.json")
    path = folder/"single-frame.png"
    require(report["schema"] == "rg-single-frames/1" and checksum(path) == report["image"]
            and set(report["studies"]) == set(specs), "Isolated frame study changed")
    for key, study in report["studies"].items():
        ref, *_, info = groups(root, specs[key])
        require(info == {k: v for k, v in study.items() if k != "rows"} and
                [r["frame"] for r in study["rows"]] == info["frames"] and
                ref.spec["input"] == sources[specs[key]["name"]], "Isolated sensor changed")
    return ("Single exposure", "What changes if the renderer cannot see neighbouring frames?",
            "Each row uses the worst square in either Rust film for that frame, measured against Cycles. "
            "Single keeps its denoiser and the solar pass. Film can also borrow nearby exposures. "
            "The two black columns show the absolute change from single to film, brightened eight times. "
            "The labels give the mean change in display levels. The data include 72 comparisons at two "
            "resolutions, with the signed motion test where both adjacent frames are available. "
            "These frames were chosen after looking for differences.", path, report)


def main():
    root = Path("output/benchmark")
    folder, studies, items = root/"checks", {}, []
    cv.setNumThreads(1)
    for key, series in plans().items():
        studies[key], crops = analyze(root, series)
        if key in ("bell4k", "room4k"):
            wanted = (24, 43, 53, 117) if key == "bell4k" else (201, 354, 583, 600)
            for record in studies[key]["rows"]:
                i = record["frame"]
                if i in wanted:
                    items.append(("Bell" if key == "bell4k" else "Room", record, crops[i]))
    require(len(items) == 8, "Unexpected scene or timeline")
    path = folder/"single-frame.png"
    draw(path, items)
    write(folder/"single-frame.json", dict(schema="rg-single-frames/1", studies=studies, image=checksum(path)))


if __name__ == "__main__":
    main()
