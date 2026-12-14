import unittest

from .jobs import np
from .motion_edges import pooled, statistics, summary, transitions
from .rigid import axis


class MotionErrors(unittest.TestCase):
    def setUp(self):
        self.labels = np.array([[0, 0, 3, 3, 3], [0, 0, 3, 3, 3]], dtype=np.uint8)
        self.valid = np.ones_like(self.labels, dtype=bool)
        self.x = axis(*self.labels.shape)
        self.y = self.x[:, :, 0].copy()

    def test_skip_gaps_and_cuts(self):
        self.assertEqual(transitions({11: 0, 12: 0, 14: 0, 15: 1, 16: 1}), [12, 16])

    def test_constant_exposure_offset_has_no_change_error(self):
        ref = self.y
        previous = ref + 3
        current = ref * 2 + 3
        errors = statistics(self.labels, self.valid, current - ref * 2, previous - ref, self.x)
        self.assertEqual(summary(errors)[3]["rms"], 0)

    def test_translation_reveals_disocclusion_separately(self):
        # The rightmost column is newly visible. Native and Cycles disagree
        # by a ramp moving one pixel left with the object.
        self.x[:, :, 0] += 1
        self.valid[:, -1] = False
        current = self.y + 1
        current[:, -1] += 9
        s = summary(statistics(self.labels, self.valid, current, self.y, self.x))
        self.assertEqual((s[3]["pixels"], s[3]["valid"]), (6, 4))
        self.assertEqual(s[3]["raw"], 4)
        self.assertEqual(s[3]["aligned"], 0)
        self.assertIsNone(s[2]["aligned"])

    def test_flicker_on_only_mixed_metal(self):
        delta = np.where(self.labels == 3, -8, 0)
        self.valid[self.labels == 0] = False
        s = summary(statistics(self.labels, self.valid, self.y + delta, self.y, self.x))
        self.assertIsNone(s[0]["aligned"])
        self.assertEqual(s[0]["raw"], 0)
        self.assertEqual(s[3]["rms"], 8)
        self.assertEqual(s[3]["aligned"], 8)

    def test_pooling_weights_pixels_and_checks_support(self):
        a = statistics(self.labels, self.valid, self.y + 3, self.y, self.x)
        self.valid[:, 3:] = False
        b = statistics(self.labels, self.valid, self.y + 11, self.y, self.x)
        s = pooled([{"sums": [a]}, {"sums": [b]}], 1, self.labels.shape)
        self.assertEqual(s[0][3]["raw"], 7)
        self.assertEqual(s[0][3]["aligned"], 5)
        with self.assertRaises(ValueError):
            pooled([{"sums": [a, b]}], 2, self.labels.shape)
        with self.assertRaises(ValueError):
            pooled([{"sums": [a, a]}], 2, (2, 4))

    def test_negative_and_nonfinite_totals_are_rejected(self):
        a = statistics(self.labels, self.valid, self.y, self.y, self.x)
        for key, value in [(0, 1.5), (1, -3), (2, np.inf), (3, np.nan)]:
            invalid = a.copy()
            invalid[0, key] = value
            with self.assertRaises(ValueError):
                summary(invalid)
