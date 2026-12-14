import unittest

import numpy as np

from .focus import profile


class FocusProbe(unittest.TestCase):
    def test_equal_response_with_different_base_values(self):
        off = np.ones((2, 3, 5, 5, 3))
        base = np.full_like(off[:, 0], 0.3)
        delta = np.linspace(-0.2, 0.8, 25).reshape((1, 5, 5, 1))
        metrics = profile(off+delta, off, base+delta, base)
        self.assertAlmostEqual(metrics["observedRMSE"], 0)
        self.assertAlmostEqual(metrics["cosine"], 1)
        self.assertAlmostEqual(metrics["referenceRMSNoise"], 0)
        self.assertGreater(metrics["withoutRMSE"], 0)

    def test_no_response_or_wrong_shape(self):
        f = np.ones((2, 3, 5, 5, 3))
        value = f[:, 0]
        self.assertIsNone(profile(f+1, f, value, value)["cosine"])
        with self.assertRaises((ValueError, RuntimeError)):
            profile(f+1, f[:, :2], value, value)
