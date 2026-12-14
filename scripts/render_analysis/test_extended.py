"""An estimator for the reflection change in a delivered half-float image."""
import unittest
import numpy as np
from .extended import pixel_difference, compare_direct


class ReflectionTest(unittest.TestCase):
    def test_difference_keeps_absolute_locations(self):
        image = np.zeros((160, 12, 3), np.float32)
        self.assertEqual(pixel_difference(image, image), dict(peak=0, changed=0, absolute=0, location=None))
        other = image.copy()
        other[132, 9] = [-1, 2, 1]
        other[11, 0] = 1
        self.assertEqual(pixel_difference(image, other), dict(location=[9, 132], peak=2,
                         changed=2, absolute=7/image.size))

    def test_recover_direct_change(self):
        before = np.ones((3, 5, 3))
        after = before.copy()
        ids = np.array([4, 7])
        refs = np.full((6, 2, 3), .05)
        old, new = np.array([[.02]*3, [2.]*3]), np.array([[.02]*3, [.07]*3])
        data = {(16, "release", 0): old, (16, "search", 0): new}
        before.reshape(-1, 3)[ids] += old
        after.reshape(-1, 3)[ids] += new
        a, b = [m.astype(np.float16).astype(np.float32) for m in (before, after)]
        def observe(pilot):
            return compare_direct(a, b, ids, data, refs, 16, pilot)
        result = observe(1024)
        self.assertEqual(result["worstPixel"], 7)
        self.assertAlmostEqual(result["peak"][0], 1.95, places=5)
        self.assertAlmostEqual(result["peak"][1], .03, places=5)
        self.assertEqual(result["independent"]["outside"], 0)
        self.assertIsNone(observe(256)["independent"])
        b.reshape(-1, 3)[7] += .1
        self.assertEqual(observe(1024)["independent"]["outside"], 3)

    def test_rejects_missing_references(self):
        image, ids = np.ones((2, 3, 3)), np.array([2])
        with self.assertRaises(ValueError):
            compare_direct(image, image, ids, {(1, "release", 0): image[0, :1]},
                           np.ones((5, 1, 3)), 1, 256)
