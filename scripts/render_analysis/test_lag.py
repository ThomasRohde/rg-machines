from unittest import TestCase
import numpy as np
from .lag import centers, fit, moments


class LagTests(TestCase):
    def test_isolate_direction_and_symmetric_blur(self):
        p, r, f = np.random.default_rng(42).uniform(.05, .95, (3, 110, 75)).astype("f")
        keep = np.abs(p-f) > .05
        for a, b in [(0, 0), (.1, 0), (0, .1), (.05, .05), (.25, .05)]:
            v = .03 + (1.-a-b-.01)*r + a*p + b*f
            measured = fit(*moments(p, r, f, v, keep))
            self.assertAlmostEqual(measured["lag"], a-b, places=6)
            self.assertAlmostEqual(measured["symmetric"], a+b, places=6)
            self.assertAlmostEqual(measured["gain"], -.01, places=6)

    def test_skip_missing_neighbors_and_cuts(self):
        timeline = {0:0, 1:0, 2:0, 3:.15, 4:.15, 6:.15, 7:.15, 8:.15}
        self.assertEqual(centers(timeline), [1, 7])

    def test_skip_poorly_constrained(self):
        rng = np.random.default_rng(9)
        a, b = rng.random((2, 128, 128))
        keep = np.ones(a.shape, bool)
        for previous, following in [(a, a), (b, b), (a, b)]:
            self.assertIsNone(fit(*moments(previous, a, following, b, keep))["lag"])
        self.assertIsNone(fit(*moments(b, a, a, a, ~keep))["lag"])
