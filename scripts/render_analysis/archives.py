"""Identify the executable separately from the checkout driving a study.

A frozen worker can run while unrelated code is being developed. The Git
revision in the host snapshot therefore need not be the worker snapshot.
Read bytes only. No archived executable is run by a report build.
"""
from pathlib import Path
import re
from .jobs import read, require
from .media import checksum


class Archives:
    def __init__(self, root, strict=False):
        self.by_hash = {}
        self.checked = {}
        self.strict = strict
        for path in sorted((Path(root)/"checks").glob("worker-*/identity.json")):
            data = read(path)
            digest = data["exe"].lower()
            require(re.fullmatch("[0-9a-f]{64}", digest) and
                    re.fullmatch("[0-9a-f]{40,64}", data["git"]) and
                    re.fullmatch(r"worker-[a-zA-Z0-9_-]+", path.parent.name),
                    "Invalid local worker archive identity")
            # A byte-identical rebuild can legitimately have more than one
            # archive date. Keep the oldest timestamp as the provenance.
            self.by_hash.setdefault(digest, []).append((data["date"], data["git"], path.parent))

    def identity(self, digest):
        digest = digest.lower()
        require(re.fullmatch("[0-9a-f]{64}", digest), "Invalid executable digest")
        if digest in self.checked:
            return self.checked[digest]
        entry = dict(binary=digest)
        if digest in self.by_hash:
            date, git, path = min(self.by_hash[digest])
            require(checksum(path/"rg-native.exe") == digest, f"Archived worker changed in {path}")
            entry.update(folder=path.name, archived=date, snapshot=git)
        else:
            require(not self.strict, f"No local worker for {digest}")
        self.checked[digest] = entry
        return entry


def versions(points, archives):
    by_binary = {}
    for item in points:
        binary = item["binary"]
        evidence = by_binary.setdefault(binary, dict(**archives.identity(binary), shader=item["shader"],
                                         hosts=[], rows=0, changed=0))
        require(evidence["shader"] == item["shader"], "One executable reported different shader sets")
        evidence["rows"] += 1
        if item["commit"] not in evidence["hosts"]:
            evidence["hosts"].append(item["commit"])
        if item["modified"]:
            evidence["changed"] += 1
    return list(by_binary.values())
