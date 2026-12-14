"""One local document. No CDNs, fetch(), service, or video files needed for playback."""
import base64
import json
from pathlib import Path
from .jobs import require
from .media import checksum

TEMPLATE = Path(__file__).parent / 'report'


def pack(doc, reels, target):
    text = (TEMPLATE / "report.html").read_text(encoding="utf-8")
    style = (TEMPLATE / "report.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "surfaces.css").read_text(encoding="utf-8")
    style += "\n" + (TEMPLATE / "masters.css").read_text(encoding="utf-8")
    script = "\n".join((TEMPLATE / name).read_text(encoding="utf-8")
                        for name in ("player.js", "charts.js", "controls.js", "tracks.js", "board.js", "errors.js", "surfaces.js", "masters.js", "article.js"))
    data = json.dumps(doc, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    data = data.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    text = text.replace("/* INCLUDE STYLE */", style).replace("/* INCLUDE SCRIPT */", script)
    start, end = text.split("<!-- INCLUDE REELS -->")
    start = start.replace("/* INCLUDE DATA */", data)
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".html.tmp")
    with tmp.open("wb") as stream:
        stream.write(start.encode())
        for film in doc["films"]:
            key = film["id"]
            require(key.isalnum(), "Invalid reel identifier")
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
    tmp.replace(target)
    print(f"Offline report {target.resolve()}  {target.stat().st_size/1048576:.1f} MiB")
