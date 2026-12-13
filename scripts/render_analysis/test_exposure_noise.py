from unittest import TestCase

import numpy as np

from .exposure_noise import windows, estimate


class TestExposureNoise(TestCase):
    def test_sliding_footprint(self):
        a = np.arange(2*3*6*5).reshape(2, 3, 6, 5)
        for side in [1, 2, 4]:
            actual = windows(a, side)
            expected = np.lib.stride_tricks.sliding_window_view(
                a, (side, side), axis=(2, 3)).mean(axis=(-2, -1))
            np.testing.assert_array_equal(actual, expected)

    def test_balanced_pairs(self):
        pattern = np.indices((6, 16)).sum(axis=0) % 2
        ref = np.full((1, 16), 0.5)
        grid = np.stack((pattern, 1 - pattern))[None]
        a = estimate(grid, ref)
        b = estimate(np.stack((pattern * 0, pattern * 0 + 1))[None], ref)
        self.assertAlmostEqual(a["sigma1"], 0.5**0.5)
        self.assertEqual(a["sigma1"], b["sigma1"])
        self.assertEqual(a["sigma4"], 0)
        self.assertEqual(b["sigma4"], b["sigma1"])
        self.assertEqual(a["meanProfileMAE"], 0)
