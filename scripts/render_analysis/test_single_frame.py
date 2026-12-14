import unittest

import numpy as np

from .single_frame import change


class SingleFrame(unittest.TestCase):
    def test_symmetric_difference_is_distinct_from_reference_error(self):
        ref = np.ones((2, 2, 3), dtype=np.float32)
        a = np.zeros_like(ref)
        b = a.copy()
        b[0, 1, 0] = 0.5
        row = change(ref, a, b)
        self.assertAlmostEqual(row["mean"], 127.5/12)
        self.assertEqual(row["maximum"], 127.5)
        self.assertEqual(row["single"], 255)
        self.assertEqual(row["altered"], 0.25)
        self.assertAlmostEqual(row["film"], 255-127.5/12)

    def test_require_shape_equality(self):
        a = np.zeros((2, 4, 3))
        with self.assertRaises(ValueError):
            change(a, a, a[:, :1])
