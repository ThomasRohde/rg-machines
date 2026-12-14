import unittest

from .turning_proof import RAY, compare, same_program
from .jobs import np


class TurningControl(unittest.TestCase):
    def test_require_the_same_physical_device_and_program(self):
        old = dict(smooth="meridian", renders=[dict(kernel=RAY, transport="program", triangles=7)],
                   seed=735, device=dict(uuid="unit", initialFreeMib=1024))
        new = dict(old, smooth="angle", device=dict(uuid="unit", initialFreeMib=768))
        same_program(old, new)
        for override in (dict(smooth="meridian"), dict(device=dict(uuid="other")), dict(seed=5),
                         dict(renders=[dict(kernel=RAY, transport="different", triangles=7)])):
            with self.assertRaises(ValueError):
                same_program(old, {**new, **override})

    def test_independent_comparison_and_coverage(self):
        a = np.zeros((64, 80, 3), np.float32)
        b = a + .2
        old, new = a+.1, a+.1
        old[:32] = 0.
        row, (copies, errors) = compare(a, b, old, new, [2, 2, 16, 16])
        self.assertAlmostEqual(row["knob"]["meridian"]["mae"], 25.5, places=4)
        self.assertAlmostEqual(row["whole"]["meridian"]["mae"], 12.75, places=4)
        self.assertAlmostEqual(row["knob"]["angle"]["mae"], 0., places=4)
        self.assertEqual(len(copies), 3)
        self.assertEqual(len(errors), 2)
        self.assertTrue(np.all(errors[0] < -25))
        with self.assertRaises(ValueError):
            compare(a, b, old, new, [0, 0, 96, 64])
