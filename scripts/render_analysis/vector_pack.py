"""Store the independent CPU motion diagnostics losslessly between studies.

Every direction stands alone. The manifest always identifies the original
two floats and one flag word per pixel. Rendered frames and motion input
are outside this tool's scope.
"""
from argparse import ArgumentParser
import hashlib
from pathlib import Path
import re
from shutil import disk_usage
from tempfile import NamedTemporaryFile
import zlib

import numpy as np
from .jobs import require, read


MAGIC = b"RGVZ\x01"
STRIDE = 12
MAX_BYTES = 7680 * 4320 * STRIDE


def encode(data):
    require(0 < len(data) <= MAX_BYTES and len(data) % STRIDE == 0, "Invalid vector size")
    # Pixel-adjacent byte lanes are highly correlated even on camera moves.
    # Work in unsigned bytes so roundoff never changes a sign bit or a flag.
    lanes = np.frombuffer(data, np.uint8).reshape(-1, STRIDE).T.copy()
    lanes[:, 1:] -= lanes[:, :-1]
    return MAGIC + zlib.compress(lanes, level=1)


def decode(payload, size):
    require(0 < size <= MAX_BYTES and size % STRIDE == 0 and payload.startswith(MAGIC),
            "Wrong compressed vector format")
    stream = zlib.decompressobj()
    try:
        raw = stream.decompress(memoryview(payload)[len(MAGIC):], size+1)
    except zlib.error as exc:
        raise ValueError("Invalid vector stream") from exc
    require(len(raw) == size and stream.eof and not stream.unused_data and not stream.unconsumed_tail,
            "Incomplete or oversized vector stream")
    del stream
    lanes = np.frombuffer(raw, np.uint8).reshape(STRIDE, -1)
    restored = np.add.accumulate(lanes, axis=1, dtype=np.uint8)
    del raw, lanes
    return np.ascontiguousarray(restored.T).reshape(-1)


def checked(path, size, digest, packed):
    length = path.stat().st_size
    require(0 < size <= MAX_BYTES and (0 < length < size if packed else length == size),
            f"Wrong vector length for {path.name}")
    data = decode(path.read_bytes(), size) if packed else path.read_bytes()
    require(hashlib.sha256(data).hexdigest() == digest, f"Damaged motion vectors {path.name}")
    return data


def load_vector(path, size, digest):
    if path.exists():
        return checked(path, size, digest, False)
    return checked(path.with_suffix(".rgv.z"), size, digest, True)


def convert(path, size, digest, pack):
    alt = path.with_suffix(".rgv.z")
    require(path.suffix == ".rgv" and not path.is_symlink() and not alt.is_symlink(),
            "Invalid vector target")
    source, dest = (path, alt) if pack else (alt, path)
    if pack is None or not source.exists():
        load_vector(path, size, digest)
        if path.exists() and alt.exists():
            checked(alt, size, digest, True)
        return
    original = source.stat()
    data = checked(source, size, digest, not pack)
    if not dest.exists():
        result = encode(data) if pack else data
        if pack and len(result) >= size:
            return  # Keep the incompressible raw vector.
        require(disk_usage(source.parent).free > len(result)+(128 << 20), "Insufficient free space")
        out = NamedTemporaryFile(dir=source.parent, delete=False)
        tmp = Path(out.name)
        try:
            with out:
                out.write(result)
            del data, result
            checked(tmp, size, digest, pack)
            # Publish atomically and refuse to overwrite any existing destination.
            dest.hardlink_to(tmp)
        finally:
            tmp.unlink(missing_ok=True)
    # A previous interruption can leave two valid copies. Recheck both
    # before retiring the redundant one, even when resuming.
    checked(dest, size, digest, pack)
    current = source.stat()
    require((current.st_ino, current.st_mtime_ns, current.st_size) ==
            (original.st_ino, original.st_mtime_ns, original.st_size),
            "Source changed during conversion")
    source.unlink()


def process(folder, pack):
    folder = folder.resolve(strict=True)
    doc = read(folder/"guides.json")
    root = folder/"vectors"
    w, h = doc["width"], doc["height"]
    require(doc["schema"] == "rg-motion/1" and root.is_dir() and root.resolve() == root
            and not root.is_symlink() and type(w) is type(h) is int and 0 < w <= 7680 and 0 < h <= 4320
            and w*9 == h*16, "Invalid motion study")
    size = STRIDE*w*h
    entries = doc["files"]
    require(entries and set(entries) == {f"{i:06}-{j:06}.rgv" for i, j in doc["profile"]["pairs"]}
            and all(re.fullmatch(r"[0-9]{6}-[0-9]{6}\.rgv", name)
                    and re.fullmatch(r"[0-9a-f]{64}", digest) for name, digest in entries.items()),
            "Unexpected vector manifest")
    total = 0
    for i, (name, digest) in enumerate(entries.items(), 1):
        path = root/name
        convert(path, size, digest, pack)
        total += sum(p.stat().st_size for p in (path, path.with_suffix(".rgv.z")) if p.exists())
        if i % 20 == 0 or i == len(entries):
            print(f"{folder.name} {i}/{len(entries)} · {size*i/2**20:.1f} MiB in {total/2**20:.1f} MiB",
                  flush=True)
    return size*len(entries), total


def main():
    parser = ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--pack", action="store_true", help="Use verified lossless compression")
    mode.add_argument("--unpack", dest="pack", action="store_false", help="Restore the original vector bytes")
    parser.set_defaults(pack=None)
    parser.add_argument("folders", nargs="+", type=Path, help="Motion studies to check or convert")
    args = parser.parse_args()
    for folder in args.folders:
        process(folder, args.pack)


if __name__ == "__main__":
    main()
