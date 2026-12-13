"""Filter controls. The input is the native RGB field alone."""
import unittest
import numpy as np
from .temporal_filter import filtered, neighbors


class TemporalTests(unittest.TestCase):
    def setUp(self):
        yy, xx = np.indices((180, 320), np.float32)
        self.image = np.repeat((0.31 + 0.06*np.sin(0.18*xx+yy*0.2))[:, :, None], 3, 2)

    def test_seek_order_does_not_change_the_halo(self):
        keys = {37: 0, 38: 0, 39: 1.606, 40: 1.606, 41: 1.606, 43: 1.606}
        reverse = dict(reversed(list(keys.items())))
        self.assertEqual(neighbors(keys, 38), (37,))
        self.assertEqual(neighbors(keys, 39), (40,))
        self.assertEqual(neighbors(reverse, 40), (39, 41))
        self.assertEqual(neighbors(reverse, 43), ())
        x, coverage = filtered(self.image, [])
        self.assertTrue(np.array_equal(x, self.image))
        self.assertEqual(coverage, 0)

    def test_reject_bright_reflections_and_disocclusions(self):
        centre = self.image.copy()
        centre[40:100, 110:121] = 0.97
        prior = self.image.copy()
        prior[40:100, 115:126] = 0.99
        prior[120:140, 50:90] = 0.04
        x, _ = filtered(centre, [prior])
        for ys, xs in [(slice(40, 100), slice(110, 121)), (slice(121, 139), slice(51, 89))]:
            self.assertLess(float(np.max(np.abs(x[ys, xs]-centre[ys, xs]))), 1/65535)

    def test_reduce_small_pulses_and_preserve_constant_signal(self):
        x, fraction = filtered(self.image+0.006, [self.image-0.001, self.image-0.001])
        self.assertGreater(fraction, 0.8)
        self.assertLess(float(np.mean(abs(x-self.image))), 0.004)
        static, _ = filtered(self.image, [self.image, self.image])
        self.assertLess(float(np.max(abs(static-self.image))), 1/65535)
