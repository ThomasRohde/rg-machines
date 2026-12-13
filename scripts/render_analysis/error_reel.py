"""An offline, two-engine reel of the actual measured differences.

One frame contains five rows. Two native pictures are followed by their
matched heatmaps, on one clock. The display is resized only after scoring.
The player blanks both temporal rows at a cut or gap.
"""
from pathlib import Path
from .jobs import cv, np, read, require, write
from .media import checksum, resize, transcode

CHANNELS = ("absolute", "flip", "temporal", "warped")


def load_map(path, digest, width):
    require(checksum(path) == digest, f"Heatmap changed while muxing {path}")
    img = cv.imread(str(path), cv.IMREAD_COLOR)
    require(img is not None and img.shape[0]*16 == img.shape[1]*9, "Wrong heatmap dimensions")
    return cv.cvtColor(resize(img, width), cv.COLOR_BGR2RGB).astype(np.uint16) * 257


def tile_pair(jobs, folders, frame, images, width):
    """The diagnostics and source RGB of the same instant are inseparable."""
    h = width * 9 // 16
    require(len(jobs) == len(folders) == len(images) == 2, "Two native candidates required")
    result = np.zeros((5*h, 2*width, 3), dtype=np.uint16)
    for k, (job, folder, tiles) in enumerate(zip(jobs, folders, images, strict=True)):
        band = result[:, k*width:(k+1)*width]
        rgb = job.pixels(job.receipt(frame))
        band[:h] = np.rint(resize(rgb, width) * 65535).astype(np.uint16)
        del rgb
        for row, name in enumerate(CHANNELS, 1):
            if name in tiles:
                band[row*h:(row+1)*h] = load_map(folder / f"{name}-{frame:06}.png", tiles[name], width)
    return result


def error_reel(jobs, folders, frames, base, quality, starts, width=640):
    """Call after validating the source hashes and quality records."""
    require(width % 32 == 0 and jobs[0].shape[1] >= width, "Invalid diagnostic width")
    target = Path(base)
    output, stamp = target / "differences.mp4", target / "differences.json"
    rate = jobs[0].settings["rate"]
    cues = []
    require(len(quality) == 2 and all(q["frames"] == frames and len(q["proofs"]) == len(frames)
                                      for q in quality), "Wrong diagnostic timeline")
    for pos, frame in enumerate(frames):
        pair = [q["proofs"][pos]["images"] for q in quality]
        expected = set(CHANNELS[:2] if frame in starts else CHANNELS)
        require(len(pair) == 2 and all(set(x) == expected for x in pair),
                f"Incomplete diagnostics at {frame}. Run with --heatmaps all --flip all.")
        cues.append(pair)
    key = dict(version=1, ids=[j.id for j in jobs], frames=frames, rate=rate,
               width=width, starts=starts, scores=[q["checksum"] for q in quality])
    def info(digest):
        return dict(width=width, height=width*9//16, frames=len(frames), rate=rate,
                    media=output.name, sha256=digest, starts=starts, maps=list(CHANNELS))
    if stamp.is_file() and output.is_file():
        saved = read(stamp)
        if saved["input"] == key and checksum(output) == saved["sha256"]:
            return info(saved["sha256"])
    sequence = (tile_pair(jobs[1:], folders, frame, pair, width)
                for frame, pair in zip(frames, cues, strict=True))
    transcode(output, sequence, width*2, 5*(width*9//16), len(frames), rate, threads=1)
    digest = checksum(output)
    write(stamp, dict(input=key, sha256=digest))
    return info(digest)
