"""Lossless motion vector storage, including interrupted conversions."""
import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import numpy as np

from . import vector_pack as store
from .rigid import Guides
from .jobs import write


class VectorTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root/"vectors").mkdir()
        self.raw = bytes(range(96))*72
        self.sha = hashlib.sha256(self.raw).hexdigest()
        self.path = self.root/"vectors"/"000001-000002.rgv"
        self.path.write_bytes(self.raw)
        self.alt = self.path.with_suffix(".rgv.z")

    def exchange(self, pack):
        store.convert(self.path, len(self.raw), self.sha, pack)

    def test_roundtrip(self):
        self.exchange(None)
        self.assertTrue(self.path.exists())
        self.exchange(True)
        self.assertLess(self.alt.stat().st_size, len(self.raw))
        self.assertFalse(self.path.exists())
        self.exchange(True)
        self.assertEqual(bytes(store.load_vector(self.path, len(self.raw), self.sha)), self.raw)
        self.exchange(False)
        self.assertEqual(self.path.read_bytes(), self.raw)
        self.assertFalse(self.alt.exists())

    def test_corruption_and_trailing_data(self):
        valid = store.encode(self.raw)
        for payload in (b"???", valid[:-1], valid+b"!", valid[:-3]+b"123",
                        store.encode(self.raw*2), store.encode(self.raw[:48])):
            with self.assertRaises(ValueError):
                store.decode(payload, len(self.raw))
        self.alt.write_bytes(valid)
        self.path.write_bytes(self.raw[::-1])
        for operation in (None, True, False):
            with self.assertRaises(ValueError):
                self.exchange(operation)
        self.assertEqual(self.alt.read_bytes(), valid)
        self.assertEqual(self.path.read_bytes(), self.raw[::-1])

    def test_restart_after_failed_publication(self):
        with patch.object(Path, "hardlink_to", side_effect=OSError("interrupted")), self.assertRaises(OSError):
            self.exchange(True)
        self.assertEqual(list(self.path.parent.iterdir()), [self.path])
        self.alt.write_bytes(store.encode(self.raw))
        self.exchange(True)
        self.assertFalse(self.path.exists())
        self.exchange(False)
        self.assertEqual(self.path.read_bytes(), self.raw)

    def test_pipe_into_geometric_warp(self):
        raw = np.zeros((18, 32, 3), dtype="<u4")
        raw[:,:,0] = 0x80000000  # signed zero
        raw[:,:,2] = 0xffffffff  # flag bits that would otherwise be float NaNs
        raw = raw.tobytes()
        pairs = [(1, 2), (2, 1)]
        names = {f"{i:06}-{j:06}.rgv":hashlib.sha256(raw).hexdigest() for i, j in pairs}
        for name in names:
            (self.path.parent/name).write_bytes(raw)
        spec = dict(schema="rg-motion/1", width=32, height=18, files=names,
                    profile=dict(pairs=pairs, frames=[[1, 0], [2, 0]]))
        write(self.root/"guides.json", spec)
        for state in (None, True, None, False):
            logical, total = store.process(self.root, state)
            self.assertEqual(logical, len(raw)*2)
            self.assertLessEqual(total, logical)
            v, flags = Guides(self.root).load(1, 2)
            self.assertTrue(np.signbit(v[:,:,0]).all())
            self.assertTrue((flags == 0xffffffff).all())
        names["../../outside"] = self.sha
        write(self.root/"guides.json", spec)
        with self.assertRaises(ValueError):
            store.process(self.root, True)
