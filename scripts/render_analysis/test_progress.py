"""Interrupt after one committed measurement and check the joining transition."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from .compare import compare
from .jobs import read
from .metrics import spatial
from .progress import file_hash, verify
from .test_metrics import ControlJob


class Source(ControlJob):
    def __init__(self, path):
        self.path = Path(path)
        self.receipts = {}
        for folder in ("frames", "linear"):
            (self.path / folder).mkdir(parents=True)
        for i in self.indices:
            row = super().receipt(i)
            for sub, ext in (("frames", "png"), ("linear", "exr")):
                p = self.path / sub / f"{i:06}.{ext}"
                p.write_bytes(f"{i:06}.{ext}".encode())
                row[ext] = dict(bytes=p.stat().st_size, sha256=file_hash(p))
            self.receipts[i] = row

    def receipt(self, frame):
        return self.receipts[frame]


class ProgressTest(unittest.TestCase):
    def test_partial(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            a, b = Source(root/"a"), Source(root/"b")
            out = root/"scores"
            args = (a, b, [0, 1, 2, 4], out, {0, 1}, {0, 1, 2, 4})
            with patch("scripts.render_analysis.compare.spatial",
                       side_effect=[spatial(self.field(), self.field(), True), RuntimeError("interrupt")]):
                with self.assertRaisesRegex(RuntimeError, "interrupt"):
                    compare(*args)
            self.assertFalse(read(out/"quality.json")["complete"])
            with patch("scripts.render_analysis.compare.spatial", wraps=spatial) as run:
                resumed = compare(*args, resume=True)
                self.assertEqual(run.call_count, 3)
                again = compare(*args, resume=True)
                self.assertEqual(run.call_count, 3)
            self.assertEqual(resumed, again)
            expected = compare(*args[:3], root/"fresh", *args[4:])
            self.assertEqual(resumed["rows"], expected["rows"])
            self.assertEqual(resumed["proofs"], expected["proofs"])
            self.assertIn("warpedMAE", resumed["rows"][1])
            self.assertNotIn("warpedMAE", resumed["rows"][2])
            self.assertNotIn("warpedMAE", resumed["rows"][3])
            self.assertFalse((out/"temporal-000002.png").exists())
            resumed["rows"][1]["ssim"] = 0.1
            with self.assertRaisesRegex(ValueError, "measurements changed"):
                verify(a, b, out, resumed, source_bytes=False)
            (b.path/"linear"/"000001.exr").write_bytes(b"000000.exr")
            with self.assertRaisesRegex(ValueError, "Source changed"):
                compare(*args, resume=True)
            (out/"flip-000000.png").write_bytes(b"damaged")
            with self.assertRaisesRegex(ValueError, "diagnostic images changed"):
                compare(*args, resume=True)

    @staticmethod
    def field():
        return ControlJob().pixels({})
