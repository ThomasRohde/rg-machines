"""Noise measurements must not confuse systematic error and variance."""
import unittest
import numpy as np
from .glints import evaluate, measurements


class GlintTest(unittest.TestCase):
    def test_constant_bias(self):
        ref = np.ones((3, 5))
        stats = measurements(np.repeat([ref + .5], 4, axis=0), ref, ref > 0)
        self.assertEqual(stats["rmsNoise"], 0.)
        self.assertEqual(stats["rmsError"], .5)
        self.assertEqual(stats["bias"], .5)

    def test_equal_and_opposite(self):
        ref = np.array([[0., .1, 1.]])
        stats = measurements(np.stack([ref-.5, ref+.5]), ref, ref > .8)
        self.assertEqual(stats["pixels"], 1)
        self.assertAlmostEqual(stats["rmsNoise"]**2, .5)
        self.assertEqual(stats["meanMapRMSE"], 0.)
        self.assertAlmostEqual(stats["meanAE"], .5)
        with self.assertRaises(ValueError):
            measurements(np.stack([ref]), ref, ref > .5)

    def test_reference_not_candidate_sets_support(self):
        target = np.zeros((200, 200, 3), np.float32)
        target[92:108, 92:108] = 4.
        clean = np.stack([target, target])
        trials = np.roll(clean, 21, axis=2)
        a = evaluate(clean, target)
        b = evaluate(trials, target)
        for area in ("disk", "glints", "body"):
            self.assertEqual(a[area]["pixels"], b[area]["pixels"])
            self.assertEqual(a[area]["rmsError"], 0.)
            self.assertTrue(b[area]["rmsError"] > 0)
