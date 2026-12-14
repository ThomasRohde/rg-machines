import math
import unittest

from .coverage import accumulate, decode_counts, describe, groups
from .jobs import np


class CoverageTests(unittest.TestCase):
    def test_strata(self):
        raw = np.array([[[1, 0, 0], [1, 1, 0], [2, 1, 2], [2, 10, 0], [3, 10, 6],
                         [3, 2, 1], [4, 11, 0], [4, 1, 5]]], np.uint8)
        np.testing.assert_array_equal(groups(raw), [[0, 0, 1, 2, 3, 3, 4, 4]])
        for label in [(0, 1, 0), (1, 11, 0), (2, 3, 0), (2, 7, 1), (3, 7, 0), (4, 11, 8)]:
            with self.assertRaises(ValueError):
                groups(np.array([[label]], np.uint8))

    def test_variance_diagnostic_is_exact(self):
        x = np.array([[16384, 32768, 49151, 65535]], np.uint16)
        image = np.repeat(x[:, :, None], 3, axis=2)
        np.testing.assert_array_equal(decode_counts(image), [[1, 2, 3, 4]])
        image[0, 0, 0] = 0
        with self.assertRaises(ValueError):
            decode_counts(image)
        image[0, 0, :] = 0
        with self.assertRaises(ValueError):
            decode_counts(image)

    def test_rgb_weights_and_empty_regions(self):
        classes = np.zeros((129, 2), np.uint8)
        classes[-1, 0] = 4
        a = np.zeros((129, 2, 3), np.float32)
        b = a.copy()
        b[0, 0, :] = 1.
        b[-1, 0, 2] = 1.
        known = describe(accumulate(classes, a, b))
        self.assertAlmostEqual(sum(g["coverage"] for g in known), 1)
        self.assertEqual(known[0]["pixels"], 257)
        self.assertEqual(known[0]["energy"], .75)
        self.assertEqual(known[4]["mae"], 85.)
        self.assertAlmostEqual(known[4]["rmse"], 255 / math.sqrt(3))
        self.assertIsNone(known[3]["rmse"])
        for region in describe(accumulate(classes, a, a)):
            self.assertEqual(region["energy"], 0)


if __name__ == "__main__":
    unittest.main()
