"""Contract tests for the physical controls behind the comparison plate."""
import tempfile
import unittest
from pathlib import Path
import numpy as np
from .lens import plan_windows, pooled, sensor, SIDE
from .media import checksum


class TestLens(unittest.TestCase):
    def test_require_matched_seed_coordinates(self):
        rows = [dict(frame=f, box=[9, 20, SIDE, SIDE]) for f in (4, 1, 1)]
        self.assertEqual(plan_windows(rows), [[f, 9, 20, SIDE, SIDE] for f in (1, 4)])
        for p in ([10, 20, SIDE, SIDE], [9, 20, SIDE-1, SIDE], [3840, 20, SIDE, SIDE]):
            with self.assertRaises(ValueError):
                plan_windows(rows+[dict(frame=1, box=p)])

    def test_pool_by_frame_and_pair_without_crossing_sequences(self):
        groups = [dict(scores=dict(film=dict(perFrame=a, perStep=b)))
                  for a, b in (([0, 1, 2], [1, 2]), ([30, 2], [9]))]
        stats = pooled(groups, "film")
        self.assertEqual(stats, dict(rgbMAE=7., changeMAE=4., frames=5, steps=3))

    def test_sensor_dimensions_digest_and_finite_values(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d)/"sensor.f32"
            img = np.zeros((SIDE, SIDE, 3), "<f4")
            img[1, 4] = [8, 2, 1]
            img.tofile(f)
            digest = checksum(f)
            np.testing.assert_array_equal(sensor(f, digest), img)
            img[5, 6, 1] = 77
            img.tofile(f)
            with self.assertRaises(ValueError):
                sensor(f, digest)
            for data in [img[:-1], img*np.nan]:
                data.tofile(f)
                with self.assertRaises(ValueError):
                    sensor(f, checksum(f))
