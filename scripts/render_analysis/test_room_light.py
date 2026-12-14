from unittest import TestCase
import numpy as np
from .room_light import CASES, CUTS, W, H, difference


class WorkshopChecks(TestCase):
    def test_signed_luminance_has_neutral_zero_and_clamps_at_twelve(self):
        grid = np.array([[-50, -12, -6, 0, 6, 12, 50]], dtype=np.float32)
        rows = difference(grid)
        self.assertEqual(rows.dtype, np.uint8)
        self.assertEqual(rows.shape, (1, 7, 3))
        self.assertEqual(rows[0, 3].tolist(), [18, 30, 37])
        self.assertTrue((rows[0, 0] == rows[0, 1]).all())
        self.assertTrue((rows[0, 5] == rows[0, 6]).all())
        self.assertGreater(rows[0, 2, 2], rows[0, 2, 0])
        self.assertGreater(rows[0, 4, 0], rows[0, 4, 2])

    def test_different_full_size_views_and_experiments(self):
        self.assertEqual(len({n for n, _ in CASES}), 4)
        self.assertEqual(len({k for _, k in CASES}), 4)
        self.assertEqual(len({i for i, _, _ in CUTS}), 3)
        for _, x, y in CUTS:
            self.assertTrue(0 <= x <= 960-W and 0 <= y <= 540-H)
