"""Inspect the two largest single-channel changes in the Cycles audit."""
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from .jobs import Job, cv, paired, read, require, write
from .media import checksum, font, srgb8
from .preservation import confirm


def locate(error, channel_limit):
    """Report one maximum and count the affected *pixels* for a given limit."""
    y, x, c = np.unravel_index(error.argmax(), error.shape)
    return dict(x=int(x), y=int(y), channel="RGB"[c],
                peak=float(error[y, x, c]), limit=channel_limit,
                overLimit=int((error.max(axis=2) > channel_limit).sum()))


def details(old, fresh, audit, destination):
    before, after = Job(old), Job(fresh)
    confirm(before.spec, after.spec)
    require(audit["before"] == before.id and audit["after"] == after.id, "Different archive pair")
    rows = []
    w, h = 376, 200
    view = Image.new("RGB", (3 * (w + 8) + 32, 2 * (h + 64) + 64), "#0e2328")
    draw = ImageDraw.Draw(view)
    headings = ["Original Cycles", "Fresh Cycles", "Display difference  ×32"]
    for k, title in enumerate(headings):
        draw.text((20+k*(w+8), 13), title, fill="#ecf1e7", font=font(19, True))
    for k, ext in enumerate(("png", "exr")):
        worst = max(audit[ext]["rows"], key=lambda r: r["peak"])
        frame = worst["index"]
        a, b = paired(before, after, frame)
        raw = ext == "exr"
        va, vb = before.pixels(a, raw), after.pixels(b, raw)
        error = cv.absdiff(va, vb)
        if not raw:
            error *= 255
        row = dict(index=frame, source=ext, **locate(error, 1))
        require(abs(row["peak"] - worst["peak"]) < .00001, "Inconsistent maximum difference")
        x, y = row["x"], row["y"]
        row.update(original=va[y,x].tolist(), fresh=vb[y,x].tolist())
        if raw:
            del va, vb
            va, vb = before.pixels(a), after.pixels(b)
        row["displayPeakAtPoint"] = float(np.max(np.abs(va[y,x]-vb[y,x])) * 255.)
        left = max(0, min(x-w//2, va.shape[1]-w))
        top = max(0, min(y-h//2, va.shape[0]-h))
        u = va[top:top+h, left:left+w]
        v = vb[top:top+h, left:left+w]
        oz = 77 + k*(h+64)
        label = "Display RGB" if not raw else "Scene-linear RGB"
        draw.text((20, oz-29), "F%03d    %s peak    (%d, %d)    %s" %
                  (frame, label, x, y, row["channel"]), font=font(16, True), fill="#a5d7cf")
        for j, pixels in enumerate((u, v, np.abs(u-v)*32.)):
            ox = 20+j*(w+8)
            view.paste(Image.fromarray(srgb8(pixels)), (ox, oz))
            # Mark the maximum in the outer gutters, leaving the pixels intact.
            cx, cy = ox+x-left, oz+y-top
            draw.line((cx,oz+h,cx,oz+h+5), fill="#f3bb68", width=2)
            draw.line((ox-5,cy,ox-1,cy), fill="#f3bb68", width=2)
        unit = "display level" if not raw else "linear unit"
        note = f'{row["overLimit"]:,} of {error.shape[0]*error.shape[1]:,} pixels exceed one {unit}.'
        draw.text((20,oz+h+7), note, fill="#cfdfdb", font=font(14))
        rows.append(row)
        del error, va, vb, u, v
    out = destination.with_suffix(".png")
    out.parent.mkdir(parents=True, exist_ok=True)
    view.save(out)
    return dict(schema="rg-archive-crops/1", before=before.id, after=after.id, sha256=checksum(out), rows=rows)


def verified(path, audit):
    from .media import data_uri
    info = read(path)
    photo = Path(path).with_suffix(".png")
    require(info["schema"] == "rg-archive-crops/1" and info["before"] == audit["before"] and
            info["after"] == audit["after"] and checksum(photo) == info["sha256"] and
            len(info["rows"]) == 2, "Unverified archive crops")
    w, h = audit["settings"]["width"], audit["settings"]["height"]
    for row, ext in zip(info["rows"], ("png", "exr")):
        worst = max(audit[ext]["rows"], key=lambda r: r["peak"])
        require(row["index"] == worst["index"] and row["source"] == ext and
                0 <= row["x"] < w and 0 <= row["y"] < h and 0 <= row["overLimit"] <= w*h and
                abs(row["peak"] - worst["peak"]) < .00001, "Unrelated archive crop")
    return dict(info, image=data_uri(photo))


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    for key in ["old", "fresh", "audit", "destination"]:
        parser.add_argument(key, type=Path)
    args = parser.parse_args()
    cv.setNumThreads(1)
    result = details(args.old, args.fresh, read(args.audit), args.destination)
    write(args.destination, result)
    for row in result["rows"]:
        print(row)
