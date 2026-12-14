"""Prepare offline viewing assets directly from verified RGB16 output pairs.

One review stream contains all three images for every instant. A client cannot
drift across cuts by synchronizing three independent decoders. Native film
delivery, uncompressed image evaluation and these derivatives stay separate.
"""
import base64
import hashlib
import json
import os
import struct
import zlib
import subprocess as sp
from pathlib import Path
from tempfile import TemporaryDirectory

from .jobs import Job, paired, require, read, write

import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FFMPEG = os.environ.get("RG_FFMPEG", "ffmpeg")
FFPROBE = os.environ.get("RG_FFPROBE", "ffprobe")
ROOT = Path(__file__).resolve().parents[2]
LABELS = ["Blender Cycles", "Rust Cinematic", "Rust Production"]


def checksum(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def data_uri(path):
    path = Path(path)
    mime = {".png": "image/png", ".jpg": "image/jpeg", ".mp4": "video/mp4"}[path.suffix]
    return "data:" + mime + ";base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def rgb8(rgb):
    return np.clip(rgb * 255 + 0.5, 0, 255).astype(np.uint8)


def srgb8(display):
    """For untagged JPEG contact prints only. Source is full-range Rec.1886."""
    linear = np.clip(display, 0, 1) ** np.float32(2.4)
    return rgb8(np.where(linear <= .0031308, 12.92 * linear,
                         1.055 * linear ** np.float32(1 / 2.4) - .055))


def save_display_png(path, rgb):
    """Preserve native RGB code values, including the low byte of master details."""
    require(rgb.ndim == 3 and rgb.shape[2] == 3 and rgb.dtype in (np.uint8, np.uint16),
            "Expected RGB8 or RGB16")
    ok, buf = cv.imencode(".png", cv.cvtColor(rgb, cv.COLOR_RGB2BGR),
                           [cv.IMWRITE_PNG_COMPRESSION, 3])
    require(ok and bytes(buf[12:16]) == b"IHDR", "Invalid PNG header")
    # OpenCV writes no display profile. Supply only our known colour data.
    # cICP takes precedence. The remaining chunks support older readers.
    def chunk(name, *values):
        payload = struct.pack(">4B" if name == b"cICP" else f">{len(values)}I", *values)
        return (struct.pack(">I", len(payload)) + name + payload
                + struct.pack(">I", zlib.crc32(name + payload)))

    tags = (chunk(b"cICP", 1, 1, 0, 1) + chunk(b"gAMA", round(100000 / 2.4))
            + chunk(b"cHRM", 31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000))
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as stream:
        stream.write(buf[:33])
        stream.write(tags)
        stream.write(buf[33:])


def resize(rgb, width):
    if rgb.shape[1] == width:
        return rgb
    return cv.resize(rgb, (width, round(rgb.shape[0] * width / rgb.shape[1])), interpolation=cv.INTER_AREA)


def save(path, rgb):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    require(cv.imwrite(str(path), cv.cvtColor(rgb, cv.COLOR_RGB2BGR),
                       [cv.IMWRITE_JPEG_QUALITY, 96, cv.IMWRITE_PNG_COMPRESSION, 3]),
            f"Cannot write {path}")


def inspect_video(path, width, height, count, rate, sound):
    probe = json.loads(sp.check_output([FFPROBE, "-v", "error", "-count_frames", "-show_streams",
                                         "-of", "json", str(path)]))
    video = next(s for s in probe["streams"] if s["codec_type"] == "video")
    audio = next((s for s in probe["streams"] if s["codec_type"] == "audio"), None)
    a, b = map(int, video["avg_frame_rate"].split("/"))
    require((video["width"], video["height"]) == (width, height) and
            int(video["nb_read_frames"]) == count and a == rate * b and
            abs(float(video["duration"]) - count / rate) < 0.0001 and
            video["color_space"] == "bt709" and video["codec_name"] == "h264",
            f"Invalid review frames in {path}")
    require(bool(audio) == sound, f"Unexpected audio for {path}")
    if sound:
        require(audio["channels"] == 2 and audio["sample_rate"] == "48000"
                and abs(float(audio["duration"]) - count / rate) < 0.025, "Wrong review audio")


def transcode(path, source, width, height, frames, rate, mix=None, *, threads=4):
    """No frame interpolation. Source yields one RGB16 array per instant."""
    dest = Path(path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest.parent) as tmp:
        target = Path(tmp) / "encoded.mp4"
        cmd = [FFMPEG, "-hide_banner", "-loglevel", "error", "-nostdin", "-xerror",
               "-f", "rawvideo", "-pixel_format", "rgb48le", "-video_size", f"{width}x{height}",
               "-framerate", str(rate), "-i", "pipe:0"]
        if mix:
            cmd.extend(["-i", str(mix), "-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-b:a", "256k"])
        else:
            cmd.append("-an")
        cmd.extend(["-vf", "scale=out_color_matrix=bt709:in_range=pc:out_range=tv:flags=lanczos+accurate_rnd",
                    "-c:v", "libx264", "-threads", str(threads), "-filter_threads", str(threads),
                    "-preset", "medium", "-crf", "14",
                    "-g", str(rate // 2 or 1), "-pix_fmt", "yuv420p", "-color_range", "tv",
                    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                    "-movflags", "+faststart+write_colr", "-video_track_timescale", str(rate * 1000),
                    "-t", str(frames / rate), str(target)])
        with sp.Popen(cmd, stdin=sp.PIPE) as encoder:
            for image in source:
                require(image.shape == (height, width, 3) and image.dtype == np.uint16,
                        "Bad review buffer")
                encoder.stdin.write(np.ascontiguousarray(image).data)
            encoder.stdin.close()
            require(encoder.wait() == 0, "Review encoding failed")
        inspect_video(target, width, height, frames, rate, mix is not None)
        target.replace(dest)


def verify_trio(jobs, positions):
    require(len(jobs) == 3 and positions, "Expected three jobs and a non-empty selection")
    require([j.spec.get("backend") for j in jobs] == ["blender", "rust", "rust"], "Wrong backend order")
    require([j.settings.get("mode") for j in jobs[1:]] == ["cinematic", "production"],
            "Wrong mode order")
    for j in jobs:
        jobs[0].compatible(j)
        require(set(positions) <= j.indices, "Missing source frames")
    for index in positions:
        for j in jobs[1:]:
            paired(jobs[0], j, index)


def make_mix(path, film, digest, frames, rate):
    node = ROOT / ".tools/node_modules/node/bin/node.exe"
    output = sp.check_output([str(node) if node.is_file() else "node", str(ROOT / "scripts/clip-mix.mjs"),
                              str(film), digest, ",".join(map(str, frames)), str(rate), str(path)])
    require(json.loads(output)["sha256"] == checksum(path), "Review soundtrack mismatch")


def reel(jobs, film, frames, output, width=1920, clips=False):
    """Build the inlined synchronized playback and optional native-length excerpts."""
    verify_trio(jobs, frames)
    root = Path(output)
    root.mkdir(parents=True, exist_ok=True)
    rate = jobs[0].settings["rate"]
    width = min(width, jobs[0].shape[1])
    height = width * 9 // 16
    require(width % 32 == 0, "Review width must be a multiple of 32")
    path = root / "review.mp4"
    source = jobs[0].spec["input"]
    require(checksum(film) == source, "Movie changed before preview")
    key = dict(schema="rg-reel/1", source=source, jobs=[job.id for job in jobs], width=width,
               frames=frames, rate=rate, clips=clips,
               images=[[job.receipt(i)["png"]["sha256"] for i in frames] for job in jobs])
    stamp = root / "review.json"
    if stamp.exists():
        saved = read(stamp)
        if saved["input"] == key and all((root / p).is_file() and checksum(root / p) == sha
                                          for p, sha in saved["outputs"].items()):
            return path

    def images(group, size):
        for i in frames:
            rows = []
            for job in group:
                rgb = job.pixels(job.receipt(i))
                rows.append(np.rint(resize(rgb, size) * 65535).astype(np.uint16))
                del rgb
            yield np.concatenate(rows)

    with TemporaryDirectory(dir=root) as tmp:
        mix = Path(tmp) / "mix.wav"
        make_mix(mix, film, source, frames, rate)
        transcode(path, images(jobs, width), width, height * 3, len(frames), rate, mix)
        files = [path]
        if clips:
            for k, job in enumerate(jobs):
                dest = root / ("blender", "cinematic", "production")[k]
                w, h = job.shape[1], job.shape[0]
                transcode(dest.with_suffix(".mp4"), images([job], w), w, h, len(frames), rate, mix)
                files.append(dest.with_suffix(".mp4"))
    write(stamp, dict(input=key, outputs={p.name: checksum(p) for p in files}))
    return path


def crop(jobs, frame, xy, width, height, out):
    """Return exact pixel rectangles from the native master with no scaling."""
    w, h = jobs[0].shape[1], jobs[0].shape[0]
    x = max(0, min(w - width, round(xy[0] * w) - width // 2))
    y = max(0, min(h - height, round(xy[1] * h) - height // 2))
    require(width <= w and height <= h, "Crop exceeds source")
    paths = []
    for k, job in enumerate(jobs):
        pixels = job.pixels(job.receipt(frame))
        rect = pixels[y:y + height, x:x + width]
        path = Path(out) / f"{k}.png"
        save_display_png(path, np.rint(rect * 65535).astype(np.uint16))
        paths.append(path)
    return dict(x=x, y=y, width=width, height=height, frame=frame, images=paths)


def font(size, bold=False):
    names = (["C:/Windows/Fonts/seguisb.ttf", "DejaVuSans-Bold.ttf"] if bold else
             ["C:/Windows/Fonts/segoeui.ttf", "DejaVuSans.ttf"])
    for name in names:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


def sheet(jobs, frames, output, titles=LABELS, width=512, subtitle=None):
    """Full-frame contact print with aligned columns and zero-based frame numbers."""
    require(len(jobs) == len(titles), "A title is required for every column")
    gap, head, margin = 4, 54, 18
    height = width * 9 // 16
    canvas = Image.new("RGB", (len(jobs) * (width + gap) - gap + 2 * margin,
                              head + len(frames) * (height + gap) - gap + margin), "#19272c")
    draw = ImageDraw.Draw(canvas)
    label, num = font(18, True), font(14, True)
    for k, (job, title) in enumerate(zip(jobs, titles)):
        x = margin + k * (width + gap)
        draw.text((x, 14), title, fill="#ecf1f3", font=label)
        for row, i in enumerate(frames):
            y = head + row * (height + gap)
            if k:
                paired(jobs[0], job, i)
            pixels = job.pixels(job.receipt(i))
            canvas.paste(Image.fromarray(srgb8(resize(pixels, width))), (x, y))
            tag = f"F{i:03}" + ("   " + subtitle[i] if subtitle else "")
            tw = round(draw.textlength(tag, font=num))
            draw.rectangle((x, y, x + tw + 16, y + 26), "#19272c")
            draw.text((x + 7, y + 2), tag, fill="#f3ce88", font=num)
    Path(output).parent.mkdir(parents=True, exist_ok=True)
    canvas.save(output, quality=96, subsampling=0)
