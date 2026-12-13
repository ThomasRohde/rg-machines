"""Cross-engine error video tiles preserve orientation and temporal discontinuities."""
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from . import error_reel as er


class ErrorProofTests(unittest.TestCase):
    def setUp(self):
        cache = TemporaryDirectory()
        self.addCleanup(cache.cleanup)
        self.root = Path(cache.name)
        self.jobs, self.folders, self.scores = [], [], []
        self.frames = [7, 8, 24]
        for j in range(3):
            engine = SimpleNamespace(shape=(18, 32, 3), settings={"rate": 24}, id=str(j),
                                     receipt=lambda i: i,
                                     pixels=lambda i, k=j: er.np.full((18, 32, 3), (10*k+i)/255))
            self.jobs.append(engine)
            if j == 0:
                continue
            folder = self.root / str(j)
            folder.mkdir()
            self.folders.append(folder)
            proofs = []
            for i in self.frames:
                proof = {}
                for p, name in enumerate(er.CHANNELS if i == 8 else er.CHANNELS[:2]):
                    output = folder / f"{name}-{i:06}.png"
                    er.cv.imwrite(str(output), er.np.full((18, 32, 3), [p, i, 10*j], er.np.uint8))
                    proof[name] = er.checksum(output)
                proofs.append({"images": proof})
            self.scores.append(dict(frames=self.frames, checksum=str(j), proofs=proofs))

    def make(self):
        return er.error_reel(self.jobs, self.folders, self.frames, self.root,
                             self.scores, [7, 24], width=32)

    def test_matched_bands(self):
        def check(path, source, width, height, count, rate, threads):
            self.assertEqual((width, height, count, rate), (64, 90, 3, 24))
            for i, t in zip(self.frames, source, strict=True):
                for j, x in enumerate([8, 47], start=1):
                    self.assertEqual(t[1, x, 0], (10*j+i)*257)
                    for p in range(4):
                        values = [10*j, i, p] if p < 2 or i == 8 else [0]*3
                        self.assertEqual(t[18*(p+1), x].tolist(), [v*257 for v in values])
            path.write_bytes(b"fixture")
        with patch.object(er, "transcode", side_effect=check) as encode:
            self.assertEqual(self.make(), self.make())
            self.assertEqual(encode.call_count, 1)
            (self.root / "differences.mp4").write_bytes(b"changed")
            self.make()
            self.assertEqual(encode.call_count, 2)

    def test_reject_gap(self):
        self.scores[1]["proofs"][2]["images"]["warped"] = "stale"
        with self.assertRaisesRegex(ValueError, "Incomplete diagnostics"):
            self.make()

    def test_reject_changed_data(self):
        (self.folders[0] / "flip-000007.png").write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "Heatmap changed"):
            er.tile_pair(self.jobs[1:], self.folders, 7,
                         [s["proofs"][0]["images"] for s in self.scores], 32)
