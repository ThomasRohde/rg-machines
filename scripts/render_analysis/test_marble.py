import unittest

from .marble_lab import central_disk, stats, np


class TestMarble(unittest.TestCase):
    def test_linear_ratios_and_margin(self):
        mask = central_disk()
        self.assertTrue(9400 < mask.sum() < 9600)
        ref = np.ones((200, 200, 3), np.float32)
        test = ref.copy()
        test[:, :, 2] *= 1.25
        test[:12] = 100
        report = stats(ref, test, mask)
        np.testing.assert_allclose(report["ratioSmooth"], [1, 1, 1.251/1.001], atol=1e-6)
        np.testing.assert_allclose(report["rgbMAE"], [0, 0, .25])
        test[90, 90, 0] = np.nan
        with self.assertRaises(ValueError):
            stats(ref, test, mask)
