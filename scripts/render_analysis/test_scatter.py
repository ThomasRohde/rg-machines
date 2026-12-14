"""Signed controls on matched scrambles of the same exposed sensor."""
import unittest
import numpy as np
from .blender_scatter import DEPTHS, TWEAKS, cases
from .scatter import compare


class DepthTests(unittest.TestCase):
    def test_depths_and_switches_are_unique(self):
        plan = list(cases())
        self.assertEqual(len(set(n for n, _, _ in plan)), len(DEPTHS) + len(TWEAKS))
        self.assertEqual([d for _, d, knob in plan if not knob], sorted(set(DEPTHS)))
        self.assertTrue(all(0 < d < 10 if knob is None else d == 10 for _, d, knob in plan))

    def test_signed_changes_survive_pairing(self):
        a = np.ones((2, 2, 2, 3))
        b = a.copy()
        b[0, :, :, 0] += .5
        b[1, :, :, 2] -= .5
        values = compare(a, b)
        self.assertLess(values["paired"][0], 0.)
        self.assertGreater(values["paired"][1], 0.)
        self.assertAlmostEqual(values["delta"], values["meanOn"] - values["meanOff"])
        self.assertEqual(values["rgbChange"], [-.25, 0., .25])

    def test_incomplete_pairs_are_rejected(self):
        a = np.zeros((2, 2, 2, 3))
        b = np.full_like(a, np.nan)
        for k, v in ((a, b), (a, a[:1]), (a[:1], a[:1])):
            with self.assertRaises((ValueError, RuntimeError)):
                compare(k, v)
