"""Exercise the transport isolation test without a GPU."""
import math
import unittest

import numpy as np

from .guide_check import compare


class GuideChecks(unittest.TestCase):
    def test_primary_motion_error_counts_pixels(self):
        x = np.zeros((3, 5, 3), dtype="f")
        self.assertEqual(compare(x, x), {"count": 0, "mean": 0., "peak": 0.})
        y = x.copy()
        y[2, 1, 0] = 0.5
        y[0, 0] = 1.
        y[0, 3] = 1e-6
        error = compare(x, y)
        self.assertEqual(error["count"], 2)
        self.assertEqual(error["peak"], 1.)
        self.assertTrue(math.isclose(error["mean"], (3.5 + 3e-6) / 45, abs_tol=1e-9))
