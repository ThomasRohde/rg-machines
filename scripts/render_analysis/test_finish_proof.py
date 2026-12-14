import unittest

from .finish_proof import contrast
from .jobs import np


class Finishes(unittest.TestCase):
    def test_isolate_control_and_repeat(self):
        image = np.full((24, 20, 3), 0.25, np.float32)
        row = contrast(image+.5, image, image+.125)
        self.assertAlmostEqual(row["paired"], 127.5, places=3)
        self.assertAlmostEqual(row["repeat"], 31.875, places=3)
        self.assertAlmostEqual(row["paired"], row["p99"], places=3)

    def test_disagree_even_if_both_exposures_have_same_mean(self):
        one = np.zeros((40, 50, 3), np.float32)
        one[:20] = .25
        row = contrast(one[::-1], one, one)
        self.assertGreater(row["paired"], 55.)
        self.assertEqual(row["repeatP99"], 0.)
