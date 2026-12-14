"""Store the repeated raw RGB, albedo and normal probes once per distinct field.

The five guide buffers are independent of the movie files and never serve
the renderer. Keep an index per diagnostic with no writable aliases across
observations. Check both the copy and original before removing duplication.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
from shutil import disk_usage
from tempfile import NamedTemporaryFile

from .jobs import read, require

SIZE = 1920*96*3*4
STORE = "raw-guide-fields"
CHANNELS = ("albedo", "normal", "beauty", "primary", "axis")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def data(path, expected=None):
    require(not path.is_symlink() and path.is_file() and path.stat().st_size == SIZE,
            f"Missing or incomplete guide field {path.name}")
    raw = path.read_bytes()
    require(len(raw) == SIZE and (expected is None or digest(raw) == expected),
            f"Guide contents changed for {path.name}")
    return raw


def folder(path):
    out = path / STORE
    require(not out.is_symlink() and out.resolve() == path.resolve() / STORE,
            "Guide store must stay beside the diagnostic")
    return out


def manifest(path):
    directory = folder(path)
    index = directory/"index.json"
    require(not index.is_symlink() and index.is_file(), "Missing guide store")
    doc = read(index)
    require(doc["schema"] == "rg-fields/1" and doc["size"] == SIZE
            and doc["study"] == digest((path/"guides.json").read_bytes()),
            "Guide metadata changed")
    return doc["files"]


def blob(directory, key):
    require(re.fullmatch(r"[a-f0-9]{64}", key), "Invalid guide digest")
    return directory/(key + ".rgb")


def read_packed(path, name):
    key = manifest(path)[name]
    return data(blob(folder(path), key), key)


def save(path, raw, expected):
    if not path.exists():
        require(disk_usage(path.parent).free > len(raw)+(128 << 20), "Insufficient probe storage")
        stream = NamedTemporaryFile(dir=path.parent, delete=False)
        tmp = Path(stream.name)
        try:
            with stream:
                stream.write(raw)
            data(tmp, expected)
            path.hardlink_to(tmp)
        finally:
            tmp.unlink(missing_ok=True)
    data(path, expected)


def inventory(path):
    doc = read(path/"guides.json")
    groups = doc["batches"]
    require(doc["schema"] == "rg-filter-input/1" and doc["width"] == 1920
            and 0 < len(groups) <= 8192, "Wrong guide study")
    names = []
    for group in groups:
        prefix = group["prefix"]
        require(group["rows"] == 96 and group["frame"] in (14, 50)
                and re.fullmatch(r"(14|50)-(full|still|camera|bodies)-[a-z0-9-]+-[0-9]+", prefix),
                "Unexpected field name")
        names.extend(f"{prefix}-{key}.f32" for key in CHANNELS)
    require(len(names) == len(set(names)), "Repeated probe name")
    return names


def process(path, action):
    path = path.resolve(strict=True)
    names = inventory(path)
    out = folder(path)
    index = out/"index.json"
    stamp = digest((path/"guides.json").read_bytes())
    if not index.exists():
        require(action == "pack", "Pack the original files first")
        out.mkdir(exist_ok=True)
        files = {}
        known = set()
        for name in names:
            content = data(path/name)
            key = digest(content)
            files[name] = key
            if key not in known:
                save(blob(out, key), content, key)
                known.add(key)
        require(not index.is_symlink() and not index.exists() and
                digest((path/"guides.json").read_bytes()) == stamp, "Concurrent guide update")
        doc = dict(schema="rg-fields/1", study=stamp, size=SIZE, files=files)
        out_file = NamedTemporaryFile(dir=out, mode="w", encoding="utf-8", delete=False)
        tmp = Path(out_file.name)
        try:
            with out_file:
                json.dump(doc, out_file, indent=2)
            require(read(tmp) == doc, "Failed to write diagnostic index")
            index.hardlink_to(tmp)
        finally:
            tmp.unlink(missing_ok=True)
    fields = manifest(path)
    require(list(fields) == names, "Incomplete guide index")
    copies = set(fields.values())
    for key in copies:
        data(blob(out, key), key)
    for name in names:
        key = fields[name]
        original = path/name
        if original.exists():
            before = original.stat()
            data(original, key)
            if action == "pack":
                data(blob(out, key), key)
                now = original.stat()
                require((before.st_ino, before.st_size, before.st_mtime_ns) ==
                        (now.st_ino, now.st_size, now.st_mtime_ns), "Guide modified during archival")
                original.unlink()
        elif action == "restore":
            save(original, data(blob(out, key), key), key)
    print(f"{path.name} · {len(names)} buffers · {len(copies)} distinct · "
          f"{SIZE*len(names)/2**20:.1f} MiB in {SIZE*len(copies)/2**20:.1f} MiB", flush=True)
    return len(names), len(copies)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("pack", "verify", "restore"))
    parser.add_argument("folders", nargs="+", type=Path)
    args = parser.parse_args()
    pairs = [process(path, args.action) for path in args.folders]
    initial, final = map(sum, zip(*pairs))
    print(f"{initial} fields · {final} unique within folders · {(initial-final)*SIZE/2**30:.3f} GiB duplicated")


if __name__ == "__main__":
    main()
