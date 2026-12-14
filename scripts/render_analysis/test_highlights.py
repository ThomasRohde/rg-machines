import unittest

from .highlights import disk, integrate, regions
from .jobs import np
from .marble_lab import central_disk


class TestLight(unittest.TestCase):
    def test_disjoint_regions(self):
        r = regions()
        self.assertTrue(np.all(r["body"] <= central_disk()))
        self.assertEqual(sum(m.sum() for m in r.values()), np.logical_or.reduce(list(r.values())).sum())
        self.assertFalse(disk(50, 37, 5)[37, 55])
        self.assertTrue(disk(50, 37, 5)[37, 54])

    def test_linear_mean_of_trials(self):
        w = np.zeros((2, 200, 200, 3), np.float32)
        w[0, 98, 96] = 100.
        w[1, 98, 96] = 200.
        data = integrate(w)
        a = data["core"]
        self.assertAlmostEqual(a["mean"]*a["pixels"], 150.)
        self.assertAlmostEqual(a["sampleSD"]*a["pixels"], np.sqrt(5000))
        self.assertEqual(data["body"]["mean"], 0.)
        self.assertEqual(data["top"]["mean"], 0.)
        self.assertIsNone(integrate(w[:1])["core"]["sampleSD"])

    def test_invalid_images(self):
        with self.assertRaises(ValueError):
            integrate(np.zeros((1, 200, 200, 3), np.uint8))
        with self.assertRaises(ValueError):
            integrate(np.full((1, 200, 200, 3), np.inf))
