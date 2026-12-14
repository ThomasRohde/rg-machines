"""One local document. No CDNs, fetch(), service, or video files needed for playback."""
import base64
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from .jobs import require
from .media import checksum

TEMPLATE = Path(__file__).parent / 'report'


def viewing_copy(doc):
    """Just the original stills, the matched motion strips and the answer key."""
    source = next(f for f in doc["films"] if f["id"] == "bell4k")
    film = {k: source[k] for k in ("name", "id", "resolution", "width", "height", "source")}
    film["runs"] = [dict(id=r["id"]) for r in source["runs"]]
    film["crops"] = []
    for c in source["crops"]:
        region = {k: c[k] for k in ("x", "y", "width", "height", "frame", "label")}
        region["images"] = c["images"][:3]
        require(len(region["images"]) == 3, "Missing 4K detail")
        film["crops"].append(region)
    source = doc["matches"]["4k"]
    t = source["motion"]
    motion = {k: t[k] for k in ("ids", "names", "side")}
    motion["views"] = [{k: v[k] for k in ("title", "frames", "kept", "image")} for v in t["views"]]
    pairs = [dict(native=p["native"], cycles=p["cycles"]) for p in source["film"]["pairs"]]
    require(len(film["crops"]) == 5 and len(motion["views"]) == 6 and
            [r["id"] for r in film["runs"]] == motion["ids"][:3] and
            len(motion["names"]) == len(motion["ids"]) and
            [p["native"] for p in pairs] == [1, 2] and
            all(p["cycles"] == 0 or 3 <= p["cycles"] < len(motion["ids"]) for p in pairs),
            "Inconsistent viewing session")
    return dict(labels=doc["labels"], films=[film], matches={"4k": dict(film=dict(pairs=pairs), motion=motion)})


def audience(doc, target):
    text = (TEMPLATE / "audience.html").read_text(encoding="utf-8")
    style = "\n".join((TEMPLATE / f).read_text(encoding="utf-8") for f in ("report.css", "blind.css"))
    script = "\n".join((TEMPLATE / f).read_text(encoding="utf-8") for f in ("common.js", "blind.js"))
    _compose(text, style, script, viewing_copy(doc), None, target)


def pack(doc, reels, target):
    text = (TEMPLATE / "report.html").read_text(encoding="utf-8")
    style = (TEMPLATE / "report.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "surfaces.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "masters.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "blind.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "matched.css").read_text(encoding="utf-8")
    script = "\n".join((TEMPLATE / name).read_text(encoding="utf-8")
                        for name in ("common.js", "player.js", "charts.js", "controls.js", "tracks.js", "board.js", "errors.js", "surfaces.js", "masters.js", "experiments.js", "histories.js", "duration.js", "blind.js", "matched.js", "contents.js", "article.js"))
    _compose(text, style, script, doc, reels, target)


def _compose(text, style, script, doc, reels, target):
    dialog = (TEMPLATE / "ballot.html").read_text(encoding="utf-8")
    text = text.replace("<!-- INCLUDE BALLOT -->", dialog)
    # Keep the large RGB16 payloads in one-byte strings. Writing individual
    # JSON tokens also avoids duplicating the full document for each escape.
    encoder = json.JSONEncoder(ensure_ascii=True, allow_nan=False, separators=(",", ":"))
    text = text.replace("/* INCLUDE STYLE */", style).replace("/* INCLUDE SCRIPT */", script)
    start, end = text.split("<!-- INCLUDE REELS -->")
    before, after = start.split("/* INCLUDE DATA */")
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    file = NamedTemporaryFile("wb", dir=target.parent, suffix=".html.tmp", delete=False)
    tmp = Path(file.name)
    try:
        with file:
            _write(file, before, after, end, encoder, doc, reels)
        tmp.replace(target)
    finally:
        tmp.unlink(missing_ok=True)
    print(f"Offline report {target.resolve()}  {target.stat().st_size/1048576:.1f} MiB")


def _write(stream, before, after, end, encoder, doc, reels):
    names = set()
    stream.write(before.encode())
    for part in encoder.iterencode(doc):
        token = part.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
        stream.write(token.encode("ascii"))
    stream.write(after.encode())
    if reels is None:
        stream.write(end.encode())
        return
    for film in doc["films"]:
        key = film["id"]
        require(key.isascii() and key.isalnum() and key not in names, "Invalid or duplicate reel identifier")
        names.add(key)
        review = Path(reels[key])
        files = [("reel", review)]
        if film.get("errors"):
            error = review.with_name("differences.mp4")
            require(checksum(error) == film["errors"]["sha256"], "Diagnostic video changed")
            files.append(("error", error))
        for kind, path in files:
            stream.write(f'<script type="application/octet-stream" id="{kind}-{key}">'.encode())
            with path.open("rb") as media:
                while chunk := media.read(3 * 1024 * 1024):
                    stream.write(base64.b64encode(chunk))
            stream.write(b"</script>\n")
    stream.write(end.encode())
