"""One local document. No CDNs, fetch(), service, or video files needed for playback."""
import base64
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from .jobs import require
from .media import checksum

TEMPLATE = Path(__file__).parent / 'report'


def pack(doc, reels, target):
    text = (TEMPLATE / "report.html").read_text(encoding="utf-8")
    style = (TEMPLATE / "report.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "surfaces.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "masters.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "blind.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "matched.css").read_text(encoding="utf-8")
    script = "\n".join((TEMPLATE / name).read_text(encoding="utf-8")
                        for name in ("player.js", "charts.js", "controls.js", "tracks.js", "board.js", "errors.js", "surfaces.js", "masters.js", "experiments.js", "histories.js", "duration.js", "blind.js", "matched.js", "article.js"))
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
