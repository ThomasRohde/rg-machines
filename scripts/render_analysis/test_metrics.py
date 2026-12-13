"""Synthetic controls for the measurements. No renderer or GPU needed."""
import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch

from .jobs import Job, select, paired
from .compare import compare
from .metrics import linear_scores, spatial, temporal

import numpy as np


class ControlJob:
    shape = 180, 320, 3
    id = "control"
    indices = {0, 1, 2, 4}
    spec = {"input": "test", "assets": "maps"}
    settings = dict(width=320, height=180, rate=24, shutter=90, exposure=0, preview=False)
    compatible = Job.compatible

    def receipt(self, frame):
        return dict(time=frame / 24, cut=0 if frame < 2 else 2 / 24, projection={},
                    exr={"sha256": "0"*64}, png={"sha256": "1"*64})

    def pixels(self, receipt, linear=False):
        return np.full(self.shape, 0.25, dtype=np.float32)


class MetricTests(unittest.TestCase):
    def setUp(self):
        self.x = np.full(ControlJob.shape, 0.25, dtype=np.float32)
        self.x[:, 160:] = 0.75

    def test_identity(self):
        values, field, *_ = spatial(self.x, self.x, True)
        self.assertTrue(values["exact"])
        self.assertIsNone(values["psnr"])
        self.assertAlmostEqual(values["ssim"], 1.0, places=5)
        self.assertAlmostEqual(values["msSsim"], 1.0, places=5)
        self.assertEqual(values["edgeF1"], 1)
        self.assertLess(float(field.max()), 0.0001)
        self.assertEqual(linear_scores(self.x, self.x)["linearMAE"], 0)

    def test_known_signal_and_displaced_edge(self):
        values, *_ = spatial(self.x, self.x + 0.125, True)
        self.assertAlmostEqual(values["psnr"], 18.0618, places=3)
        self.assertGreater(values["flip"], 0.01)
        self.assertGreater(values["deltaE76"], 5)
        self.assertLess(values["ssim"], 0.99)
        self.assertAlmostEqual(linear_scores(self.x, self.x * 2)["relativeYMAE"], 1)
        scores, *_ = spatial(self.x, np.roll(self.x, 6, 1), False)
        self.assertLess(scores["edgeF1"], 0.1)


    def test_repeat_drift_distinguishes_container_and_pixels(self):
        from .repeatability import consistency

        class Changed(ControlJob):
            def receipt(self, frame):
                r = super().receipt(frame)
                r["png"]["sha256"] = "2" * 64
                r["exr"]["sha256"] = "3" * 64
                return r

            def pixels(self, receipt, linear=False):
                return super().pixels(receipt, linear) + (0.25 if linear else 0.)

        result = consistency([ControlJob(), Changed(), ControlJob()], [0, 1, 4])
        self.assertEqual(result["png"]["pairs"], 6)
        self.assertEqual(result["png"]["sameBytes"], 3)
        self.assertEqual(result["png"]["samePixels"], 6)
        self.assertEqual(result["exr"]["samePixels"], 3)
        self.assertEqual(result["exr"]["mae"], 0.125)
        self.assertEqual(result["exr"]["peak"], 0.25)
        with self.assertRaises(ValueError):
            consistency([ControlJob(), ControlJob()], [3])

    def test_motion_and_flicker(self):
        prev = self.x[:, :, 0]
        cur = np.roll(prev, 3, 1)
        values, *_ = temporal(prev, prev, cur, cur)
        self.assertEqual(values["warpedMAE"], 0)
        self.assertEqual(values["temporalMAE"], 0)
        values, *_ = temporal(prev, prev, prev, prev + 0.125)
        self.assertAlmostEqual(values["warpedMAE"], 0.125, places=5)
        self.assertAlmostEqual(values["stableFlicker"], 0.125, places=5)

    def test_flat_region_mask_does_not_prefer_either_renderer(self):
        prev = self.x[:, :, 0]
        cur = np.full(prev.shape, 0.04, dtype=np.float32) + prev
        left, *_ = temporal(prev, prev, prev, cur)
        right, *_ = temporal(prev, prev, cur, prev)
        self.assertAlmostEqual(left["quietCoverage"], right["quietCoverage"], places=6)
        self.assertGreater(left["quietCoverage"], 0.8)
        self.assertEqual(right["quietFlicker"], 0)
        self.assertEqual(left["quietFlickerRef"], 0)
        self.assertAlmostEqual(left["quietFlicker"], 0.04, places=6)
        self.assertAlmostEqual(right["quietFlickerRef"], 0.04, places=6)

    def test_never_warp_cuts_or_gaps(self):
        with TemporaryDirectory() as output:
            result = compare(ControlJob(), ControlJob(), [0, 1, 2, 4], Path(output), set(), set())
            self.assertEqual([r["index"] for r in result["rows"] if "warpedMAE" in r], [1])
            self.assertEqual(result["aggregate"]["temporalMAE"]["count"], 1)

    def test_selection_and_mismatch(self):
        self.assertEqual(select("14,41-43,42"), [14, 41, 42, 43])
        a, b = ControlJob(), ControlJob()
        for key in ("rate", "width", "shutter", "exposure"):
            with patch.dict(b.__dict__, {"settings": {**b.settings, key: 12}}):
                with self.assertRaises(ValueError):
                    a.compatible(b)
        for key in ("input", "assets"):
            with patch.dict(b.__dict__, {"spec": {**b.spec, key: "other"}}):
                with self.assertRaises(ValueError):
                    a.compatible(b)
        with patch.object(b, "receipt", return_value={"time": 0, "cut": 1.0}):
            with self.assertRaises(ValueError):
                paired(a, b, 0)
